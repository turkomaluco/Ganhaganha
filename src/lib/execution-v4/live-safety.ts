import type { FeedHealth, InstrumentId } from "../market-data/contracts.ts";

export type LiveSafetyContext = {
  manuallyArmed: boolean;
  confirmationPhrase: string;
  feed: FeedHealth;
  now: number;
  maxFeedAgeMs: number;
  accountReconciled: boolean;
  instrument: InstrumentId;
  contractExpiryVerified: boolean;
  killSwitchActive: boolean;
  dailyNetPnlBrl: number;
  maxDailyLossBrl: number;
  openPositions: number;
  maxOpenPositions: number;
  orderQuantity: number;
  maxOrderQuantity: number;
  riskBrl: number;
  maxRiskPerOrderBrl: number;
  idempotencyKey: string;
  duplicateOrderDetected: boolean;
  statisticalEdgeApproved: boolean;
};
export type LiveSafetyDecision = { allowed: boolean; reasons: string[] };

/** Gate de pré-ordem; não envia ordens nem contém credenciais/endpoint de corretora. */
export function evaluateLiveOrderSafety(c: LiveSafetyContext): LiveSafetyDecision {
  const reasons: string[] = [];
  if (!c.manuallyArmed) reasons.push("Modo real não foi armado manualmente nesta sessão.");
  if (c.confirmationPhrase !== "CONFIRMO ORDEM REAL") reasons.push("Confirmação explícita da ordem real ausente.");
  if (c.feed.state !== "connected" || c.feed.lastMessageAt == null || c.now - c.feed.lastMessageAt < 0 || c.now - c.feed.lastMessageAt > c.maxFeedAgeMs) reasons.push("Feed desconectado, inválido ou desatualizado.");
  if (!c.accountReconciled) reasons.push("Conta, ordens e posições não foram reconciliadas.");
  if (!c.contractExpiryVerified) reasons.push("Vencimento/contrato não foi confirmado.");
  if (c.killSwitchActive) reasons.push("Kill switch está ativo.");
  if (!Number.isFinite(c.dailyNetPnlBrl) || c.dailyNetPnlBrl <= -Math.abs(c.maxDailyLossBrl)) reasons.push("Limite de perda diária atingido ou PnL inválido.");
  if (!Number.isInteger(c.openPositions) || c.openPositions < 0 || c.openPositions >= c.maxOpenPositions) reasons.push("Limite de posições abertas atingido ou inválido.");
  if (!Number.isInteger(c.orderQuantity) || c.orderQuantity < 1 || c.orderQuantity > c.maxOrderQuantity) reasons.push("Quantidade solicitada excede o limite permitido.");
  if (!Number.isFinite(c.riskBrl) || c.riskBrl <= 0 || c.riskBrl > c.maxRiskPerOrderBrl) reasons.push("Risco financeiro da ordem excede o limite ou é inválido.");
  if (!c.idempotencyKey.trim() || c.duplicateOrderDetected) reasons.push("Chave de idempotência ausente ou ordem duplicada detectada.");
  if (!c.statisticalEdgeApproved) reasons.push("Vantagem estatística não demonstrada; estado obrigatório: AGUARDAR.");
  return { allowed: reasons.length === 0, reasons };
}

export function assertLiveOrderAllowed(decision: LiveSafetyDecision): void {
  if (!decision.allowed) throw new Error(`ORDEM BLOQUEADA: ${decision.reasons.join(" | ")}`);
}
