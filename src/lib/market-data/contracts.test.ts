import { describe, expect, it } from "vitest";
import { estimateContractRisk, INSTRUMENTS, isTickAligned, validateMarketEvent } from "./contracts.ts";
import { evaluateTradingGuards } from "./guardrails.ts";

describe("Prumo v4 instrument contracts", () => {
  it("uses the B3 point and tick values for WIN and WDO", () => {
    expect(INSTRUMENTS.WIN.tickValueBrl).toBe(1);
    expect(INSTRUMENTS.WDO.tickValueBrl).toBe(5);
  });
  it("estimates stop, two-sided slippage and fees in BRL", () => {
    const risk = estimateContractRisk({ instrument: "WIN", entryPrice: 130000, stopPrice: 129900,
      contracts: 2, slippageTicksPerSide: 1, roundTripFeesBrlPerContract: 1.5 });
    expect(risk.stopRiskBrl).toBe(40);
    expect(risk.slippageRiskBrl).toBe(4);
    expect(risk.feesBrl).toBe(3);
    expect(risk.estimatedTotalRiskBrl).toBe(47);
    expect(risk.tickAligned).toBe(true);
  });
  it("rejects malformed or off-tick prices for validation purposes", () => {
    expect(isTickAligned(130002, INSTRUMENTS.WIN)).toBe(false);
    expect(validateMarketEvent({ type: "trade", instrument: "WIN", symbol: "WINZ26", timestamp: 1, price: -1, quantity: 1 })).toBe(false);
  });
  it("fails closed when feed is stale or real orders are not explicitly enabled", () => {
    const result = evaluateTradingGuards({ mode: "live", liveOrdersExplicitlyEnabled: false,
      maxFeedAgeMs: 1000, maxDailyLossBrl: 100, maxConsecutiveLosses: 3, maxOpenPositions: 1 }, {
      instrument: "WDO", now: 5000, dailyNetPnlBrl: 0, consecutiveLosses: 0, openPositions: 0,
      feed: { state: "connected", provider: "test", connectedAt: 1, lastMessageAt: 1,
        lastTradeAt: 1, latencyMs: 1, reconnectAttempts: 0, message: null },
    });
    expect(result.allowed).toBe(false);
    expect(result.reasons.length).toBeGreaterThanOrEqual(2);
  });
});
