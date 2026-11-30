import type { CalibratedEstimate } from "./calibration.ts";
import type { EdgeEvaluation } from "./edge.ts";

export type OpportunityInput = {
  calibrated: CalibratedEstimate | null;
  calibrationHoldoutPassed: boolean;
  edge: EdgeEvaluation;
  feedHealthy: boolean;
  riskAllowed: boolean;
  score: number; // score técnico, exibido separadamente; não é probabilidade
  minimumScore: number;
  averageWinNetR: number;
  averageLossNetR: number; // magnitude positiva da perda líquida
};
export type OpportunityDecision = {
  state: "AGUARDAR" | "CANDIDATO" | "CONFIRMADO" | "BLOQUEADO";
  probability: number | null;
  probabilityLower95: number | null;
  technicalScore: number;
  conservativeExpectedNetR: number | null;
  reasons: string[];
};

/**
 * Gate final de oportunidade. Usa limite inferior da probabilidade calibrada
 * para calcular EV conservador. Score nunca é convertido em probabilidade.
 */
export function evaluateOpportunity(input: OpportunityInput): OpportunityDecision {
  const reasons: string[] = [];
  if (!input.feedHealthy) reasons.push("Feed não está saudável.");
  if (!input.riskAllowed) reasons.push("Gestão de risco bloqueou a oportunidade.");
  if (!input.calibrationHoldoutPassed || !input.calibrated) reasons.push("Probabilidade calibrada indisponível ou holdout reprovado.");
  if (!input.edge.approved) reasons.push("Vantagem líquida da estratégia não foi demonstrada.");
  if (!Number.isFinite(input.score) || input.score < input.minimumScore) reasons.push("Score técnico abaixo do mínimo; score não representa probabilidade.");
  if (!Number.isFinite(input.averageWinNetR) || input.averageWinNetR <= 0 || !Number.isFinite(input.averageLossNetR) || input.averageLossNetR <= 0) reasons.push("Distribuição de ganhos/perdas líquidos inválida.");
  const pLower = input.calibrated?.lower95 ?? null;
  const expected = pLower == null || !(input.averageWinNetR > 0) || !(input.averageLossNetR > 0)
    ? null : pLower * input.averageWinNetR - (1 - pLower) * input.averageLossNetR;
  if (expected != null && expected <= 0) reasons.push(`Expectativa conservadora não positiva (${expected.toFixed(4)}R).`);
  const blocked = !input.feedHealthy || !input.riskAllowed;
  const ready = reasons.length === 0 && expected != null && expected > 0;
  return {
    state: blocked ? "BLOQUEADO" : ready ? "CONFIRMADO" : "AGUARDAR",
    probability: input.calibrated?.probability ?? null,
    probabilityLower95: pLower,
    technicalScore: input.score,
    conservativeExpectedNetR: expected,
    reasons,
  };
}
