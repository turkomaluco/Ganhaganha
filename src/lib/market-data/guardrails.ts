import type { ExecutionMode, FeedHealth, InstrumentId } from "./contracts.ts";

export type TradingGuardConfig = {
  mode: ExecutionMode;
  liveOrdersExplicitlyEnabled: boolean;
  maxFeedAgeMs: number;
  maxDailyLossBrl: number;
  maxConsecutiveLosses: number;
  maxOpenPositions: number;
};

export type TradingGuardContext = {
  instrument: InstrumentId;
  feed: FeedHealth;
  now: number;
  dailyNetPnlBrl: number;
  consecutiveLosses: number;
  openPositions: number;
};

export type TradingGuardDecision = { allowed: boolean; reasons: string[] };

/** Fail-closed: qualquer condição crítica impede envio/abertura de ordem. */
export function evaluateTradingGuards(config: TradingGuardConfig, context: TradingGuardContext): TradingGuardDecision {
  const reasons: string[] = [];
  if (config.mode === "live" && !config.liveOrdersExplicitlyEnabled) reasons.push("Ordens reais não foram habilitadas explicitamente.");
  if (context.feed.state !== "connected") reasons.push("Feed de mercado não está conectado e saudável.");
  if (context.feed.lastMessageAt == null || context.now - context.feed.lastMessageAt > config.maxFeedAgeMs) reasons.push("Dados de mercado desatualizados.");
  if (context.dailyNetPnlBrl <= -Math.abs(config.maxDailyLossBrl)) reasons.push("Limite de perda diária atingido.");
  if (context.consecutiveLosses >= config.maxConsecutiveLosses) reasons.push("Limite de perdas consecutivas atingido.");
  if (context.openPositions >= config.maxOpenPositions) reasons.push("Limite de posições abertas atingido.");
  return { allowed: reasons.length === 0, reasons };
}
