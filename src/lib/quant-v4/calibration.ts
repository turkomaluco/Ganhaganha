/**
 * Calibração isotônica por segmento. Treino da calibração e avaliação final
 * precisam ser conjuntos cronologicamente separados e fora da amostra do modelo.
 * Não mistura WIN/WDO, lados, timeframes ou regimes.
 */
export type BinaryPrediction = {
  probability: number;
  outcome: 0 | 1; // 1 = operação líquida positiva após custos; 0 = não positiva
  timestamp: number;
  segment: string;
};

export type IsotonicBlock = { upper: number; probability: number; weight: number; lower95: number; upper95: number };
export type CalibratedEstimate = { probability: number; lower95: number; upper95: number };
export type IsotonicCalibrator = {
  segment: string;
  blocks: IsotonicBlock[];
  calibrationSamples: number;
  trainedThrough: number;
  status: "fit" | "unavailable";
  reason: string | null;
};
export type CalibrationReport = {
  segment: string;
  samples: number;
  brierRaw: number;
  brierCalibrated: number;
  ece: number;
  bins: Array<{ count: number; meanPrediction: number; observedRate: number }>;
  passed: boolean;
  reasons: string[];
};

export const MIN_CALIBRATION_SAMPLES = 200;
export const MIN_HOLDOUT_SAMPLES = 200;

function validateSamples(samples: BinaryPrediction[], segment: string): string[] {
  const errors: string[] = [];
  const seen = new Set<number>();
  for (const [i, s] of samples.entries()) {
    if (s.segment !== segment) errors.push(`Amostra ${i}: segmento divergente.`);
    if (!Number.isFinite(s.probability) || s.probability < 0 || s.probability > 1) errors.push(`Amostra ${i}: probabilidade inválida.`);
    if (s.outcome !== 0 && s.outcome !== 1) errors.push(`Amostra ${i}: resultado inválido.`);
    if (!Number.isFinite(s.timestamp) || s.timestamp <= 0) errors.push(`Amostra ${i}: timestamp inválido.`);
    if (seen.has(s.timestamp)) errors.push(`Amostra ${i}: timestamp duplicado.`);
    seen.add(s.timestamp);
    if (i > 0 && s.timestamp <= samples[i - 1].timestamp) errors.push(`Amostra ${i}: dados fora de ordem cronológica.`);
  }
  return errors;
}

/** Pool Adjacent Violators (PAV), com limites superiores para aplicação determinística. */
export function fitIsotonicCalibrator(samples: BinaryPrediction[], segment: string): IsotonicCalibrator {
  const invalid = validateSamples(samples, segment);
  if (invalid.length) return { segment, blocks: [], calibrationSamples: 0, trainedThrough: 0, status: "unavailable", reason: invalid[0] };
  if (samples.length < MIN_CALIBRATION_SAMPLES) {
    return { segment, blocks: [], calibrationSamples: samples.length, trainedThrough: 0, status: "unavailable", reason: `A calibração exige pelo menos ${MIN_CALIBRATION_SAMPLES} observações; recebidas ${samples.length}.` };
  }
  const sorted = [...samples].sort((a, b) => a.probability - b.probability || a.timestamp - b.timestamp);
  const groups: Array<{ upper: number; sum: number; weight: number }> = [];
  for (const s of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.upper === s.probability) { last.sum += s.outcome; last.weight++; }
    else groups.push({ upper: s.probability, sum: s.outcome, weight: 1 });
  }
  const pooled: Array<{ upper: number; sum: number; weight: number }> = [];
  for (const g of groups) {
    pooled.push({ ...g });
    while (pooled.length >= 2) {
      const b = pooled[pooled.length - 1];
      const a = pooled[pooled.length - 2];
      if (a.sum / a.weight <= b.sum / b.weight) break;
      pooled.splice(pooled.length - 2, 2, { upper: b.upper, sum: a.sum + b.sum, weight: a.weight + b.weight });
    }
  }
  return {
    segment,
    blocks: pooled.map((b) => {
      const p = b.sum / b.weight;
      const z = 1.96;
      const den = 1 + (z * z) / b.weight;
      const center = (p + (z * z) / (2 * b.weight)) / den;
      const half = (z * Math.sqrt((p * (1 - p) / b.weight) + (z * z) / (4 * b.weight * b.weight))) / den;
      return { upper: b.upper, probability: p, weight: b.weight, lower95: Math.max(0, center - half), upper95: Math.min(1, center + half) };
    }),
    calibrationSamples: samples.length,
    trainedThrough: Math.max(...samples.map((s) => s.timestamp)),
    status: "fit",
    reason: null,
  };
}

export function applyCalibrator(calibrator: IsotonicCalibrator, probability: number, segment: string): number | null {
  if (calibrator.status !== "fit" || calibrator.segment !== segment || !Number.isFinite(probability) || probability < 0 || probability > 1) return null;
  const block = calibrator.blocks.find((b) => probability <= b.upper) ?? calibrator.blocks[calibrator.blocks.length - 1];
  return block ? Math.max(0, Math.min(1, block.probability)) : null;
}

/** Estimativa calibrada com intervalo de Wilson de 95% do bloco isotônico. */
export function applyCalibratedEstimate(calibrator: IsotonicCalibrator, probability: number, segment: string): CalibratedEstimate | null {
  if (calibrator.status !== "fit" || calibrator.segment !== segment || !Number.isFinite(probability) || probability < 0 || probability > 1) return null;
  const block = calibrator.blocks.find((b) => probability <= b.upper) ?? calibrator.blocks[calibrator.blocks.length - 1];
  return block ? { probability: block.probability, lower95: block.lower95, upper95: block.upper95 } : null;
}

/** Avaliação em holdout intocado. ECE usa 10 bins de largura igual. */
export function evaluateCalibration(calibrator: IsotonicCalibrator, holdout: BinaryPrediction[]): CalibrationReport {
  const segment = calibrator.segment;
  const errors = validateSamples(holdout, segment);
  const reasons = [...errors];
  if (calibrator.status !== "fit") reasons.push("Calibrador indisponível.");
  if (holdout.length < MIN_HOLDOUT_SAMPLES) reasons.push(`Holdout exige pelo menos ${MIN_HOLDOUT_SAMPLES} observações.`);
  if (holdout.some((s) => s.timestamp <= calibrator.trainedThrough)) reasons.push("Holdout contém observações anteriores ou iguais ao fim do conjunto de calibração.");
  const bins = Array.from({ length: 10 }, () => ({ count: 0, sumP: 0, sumY: 0 }));
  let raw = 0; let calibrated = 0;
  if (calibrator.status === "fit" && errors.length === 0) {
    for (const s of holdout) {
      const p = applyCalibrator(calibrator, s.probability, segment);
      if (p == null) { reasons.push("Falha ao aplicar calibrador."); continue; }
      raw += (s.probability - s.outcome) ** 2;
      calibrated += (p - s.outcome) ** 2;
      const idx = Math.min(9, Math.floor(p * 10));
      bins[idx].count++; bins[idx].sumP += p; bins[idx].sumY += s.outcome;
    }
  }
  const n = holdout.length;
  const reportBins = bins.filter((b) => b.count > 0).map((b) => ({ count: b.count, meanPrediction: b.sumP / b.count, observedRate: b.sumY / b.count }));
  const ece = n ? bins.reduce((acc, b) => acc + (b.count / n) * (b.count ? Math.abs(b.sumP / b.count - b.sumY / b.count) : 0), 0) : 1;
  const brierRaw = n ? raw / n : 1;
  const brierCalibrated = n ? calibrated / n : 1;
  if (brierCalibrated > brierRaw + 1e-9) reasons.push("Brier calibrado pior que o Brier bruto no holdout.");
  if (ece > 0.05) reasons.push(`Erro de calibração esperado (ECE=${ece.toFixed(4)}) acima de 0,05.`);
  return { segment, samples: n, brierRaw, brierCalibrated, ece, bins: reportBins, passed: reasons.length === 0, reasons };
}
