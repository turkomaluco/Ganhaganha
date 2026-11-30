/** Evidência de vantagem líquida. A ordem temporal das observações deve ser preservada. */
export type NetTradeOutcome = { timestamp: number; netR: number };
export type EdgeEvaluation = {
  approved: boolean;
  status: "EDGE_DEMONSTRATED" | "AGUARDAR";
  samples: number;
  meanNetR: number;
  lowerConfidenceBoundNetR: number;
  upperConfidenceBoundNetR: number;
  bootstrapReplicates: number;
  reasons: string[];
};

export type EdgeOptions = {
  minimumSamples?: number;
  blockLength?: number;
  bootstrapReplicates?: number;
  confidence?: number;
  seed?: number;
  calibrationPassed: boolean;
  outOfSample: boolean;
  costsIncluded: boolean;
};

function quantile(values: number[], q: number): number {
  const a = [...values].sort((x, y) => x - y);
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos); const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}
function mean(a: number[]): number { return a.reduce((s, x) => s + x, 0) / a.length; }
function rng(seed: number): () => number {
  let x = seed >>> 0;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
}

/** Moving-block bootstrap conserva parte da dependência temporal entre trades. */
export function evaluateNetEdge(outcomes: NetTradeOutcome[], options: EdgeOptions): EdgeEvaluation {
  const reasons: string[] = [];
  const min = options.minimumSamples ?? 200;
  const block = options.blockLength ?? 5;
  const reps = options.bootstrapReplicates ?? 4000;
  const confidence = options.confidence ?? 0.95;
  if (!options.outOfSample) reasons.push("Resultados não foram identificados como fora da amostra.");
  if (!options.costsIncluded) reasons.push("Custos e slippage não foram incluídos nos resultados.");
  if (!options.calibrationPassed) reasons.push("Calibração probabilística não foi aprovada em holdout.");
  if (outcomes.length < min) reasons.push(`Amostra insuficiente: ${outcomes.length}/${min} operações.`);
  if (!Number.isInteger(block) || block < 1 || !Number.isInteger(reps) || reps < 1000) reasons.push("Parâmetros de bootstrap inválidos; use bloco >= 1 e pelo menos 1.000 replicações.");
  if (!Number.isFinite(confidence) || confidence < 0.8 || confidence >= 0.999) reasons.push("Nível de confiança inválido; use valor entre 0,80 e 0,999.");
  if (outcomes.some((o) => !Number.isFinite(o.netR) || !Number.isFinite(o.timestamp) || o.timestamp <= 0)) reasons.push("Resultados contêm valores inválidos.");
  if (outcomes.some((o, i) => i > 0 && o.timestamp <= outcomes[i - 1].timestamp)) reasons.push("Operações devem estar em ordem cronológica estritamente crescente.");
  const vals = outcomes.map((o) => o.netR);
  const avg = vals.length ? mean(vals) : 0;
  let lower = -Infinity; let upper = Infinity;
  if (vals.length >= min && Number.isInteger(block) && block >= 1 && Number.isInteger(reps) && reps >= 1000) {
    const random = rng(options.seed ?? 20261130);
    const boot: number[] = [];
    for (let r = 0; r < reps; r++) {
      const sample: number[] = [];
      while (sample.length < vals.length) {
        const start = Math.floor(random() * vals.length);
        for (let j = 0; j < block && sample.length < vals.length; j++) sample.push(vals[(start + j) % vals.length]);
      }
      boot.push(mean(sample));
    }
    const alpha = 1 - confidence;
    lower = quantile(boot, alpha / 2);
    upper = quantile(boot, 1 - alpha / 2);
    if (!(lower > 0)) reasons.push(`Limite inferior do intervalo bootstrap não é positivo (${lower.toFixed(4)}R).`);
  }
  const approved = reasons.length === 0 && lower > 0;
  return { approved, status: approved ? "EDGE_DEMONSTRATED" : "AGUARDAR", samples: vals.length, meanNetR: avg,
    lowerConfidenceBoundNetR: lower, upperConfidenceBoundNetR: upper, bootstrapReplicates: vals.length >= min ? reps : 0, reasons };
}
