/**
 * Contratos e limites comuns da camada de dados do Prumo v4.
 * Não implementa conexão com corretora/provedor: é o contrato interno
 * entre o adaptador Windows (ProfitDLL) e o motor TypeScript.
 */

export type InstrumentId = "WIN" | "WDO";
export type FeedState = "disconnected" | "connecting" | "connected" | "stale" | "error";
export type ExecutionMode = "paper" | "live";

export type InstrumentSpec = {
  id: InstrumentId;
  description: string;
  pointValueBrl: number;
  tickSize: number;
  tickValueBrl: number;
  minimumContracts: number;
  priceDecimals: number;
  /** Identifica a fonte e a data de validação das especificações. */
  specificationSource: string;
};

/** Valores de contrato conforme fichas de produto da B3 consultadas em 30/11/2026. */
export const INSTRUMENTS: Readonly<Record<InstrumentId, InstrumentSpec>> = {
  WIN: {
    id: "WIN",
    description: "Futuro mini de Ibovespa",
    pointValueBrl: 0.2,
    tickSize: 5,
    tickValueBrl: 1,
    minimumContracts: 1,
    priceDecimals: 0,
    specificationSource: "B3 — Futuro Mini de Ibovespa",
  },
  WDO: {
    id: "WDO",
    description: "Futuro mini de taxa de câmbio BRL/USD",
    pointValueBrl: 10,
    tickSize: 0.5,
    tickValueBrl: 5,
    minimumContracts: 1,
    priceDecimals: 1,
    specificationSource: "B3 — Futuro Mini de Dólar",
  },
};

export type MarketTrade = {
  type: "trade";
  instrument: InstrumentId;
  symbol: string;
  timestamp: number;
  sequence?: number;
  price: number;
  quantity: number;
  aggressor?: "buy" | "sell" | "unknown";
};

export type BestBidAsk = {
  type: "quote";
  instrument: InstrumentId;
  symbol: string;
  timestamp: number;
  sequence?: number;
  bidPrice: number | null;
  bidQuantity: number | null;
  askPrice: number | null;
  askQuantity: number | null;
};

export type MarketDepthLevel = { price: number; quantity: number; orders?: number };
export type OrderBookSnapshot = {
  type: "book";
  instrument: InstrumentId;
  symbol: string;
  timestamp: number;
  sequence?: number;
  bids: MarketDepthLevel[];
  asks: MarketDepthLevel[];
  depth: 1 | 2;
};

export type FeedHeartbeat = {
  type: "heartbeat";
  provider: string;
  timestamp: number;
  state: FeedState;
  message?: string;
};

export type MarketEvent = MarketTrade | BestBidAsk | OrderBookSnapshot | FeedHeartbeat;

export type FeedHealth = {
  state: FeedState;
  provider: string;
  connectedAt: number | null;
  lastMessageAt: number | null;
  lastTradeAt: number | null;
  latencyMs: number | null;
  reconnectAttempts: number;
  message: string | null;
};

export type PaperFill = {
  instrument: InstrumentId;
  side: "buy" | "sell";
  quantity: number;
  referencePrice: number;
  fillPrice: number;
  slippageTicks: number;
  timestamp: number;
  simulated: true;
};

export type RiskInput = {
  instrument: InstrumentId;
  entryPrice: number;
  stopPrice: number;
  contracts: number;
  slippageTicksPerSide: number;
  roundTripFeesBrlPerContract: number;
};

export type RiskEstimate = {
  stopDistancePoints: number;
  stopRiskBrl: number;
  slippageRiskBrl: number;
  feesBrl: number;
  estimatedTotalRiskBrl: number;
  tickAligned: boolean;
};

export function isTickAligned(price: number, spec: InstrumentSpec): boolean {
  if (!Number.isFinite(price) || price <= 0) return false;
  const ticks = price / spec.tickSize;
  return Math.abs(ticks - Math.round(ticks)) < 1e-7;
}

/** Calcula risco monetário estimado sem presumir corretagem ou slippage gratuitos. */
export function estimateContractRisk(input: RiskInput): RiskEstimate {
  const spec = INSTRUMENTS[input.instrument];
  const values = [input.entryPrice, input.stopPrice, input.contracts,
    input.slippageTicksPerSide, input.roundTripFeesBrlPerContract];
  if (!values.every(Number.isFinite) || input.entryPrice <= 0 || input.stopPrice <= 0
    || !Number.isInteger(input.contracts) || input.contracts < spec.minimumContracts
    || input.slippageTicksPerSide < 0 || input.roundTripFeesBrlPerContract < 0) {
    throw new Error("Parâmetros inválidos para estimativa de risco.");
  }
  const stopDistancePoints = Math.abs(input.entryPrice - input.stopPrice);
  const stopRiskBrl = stopDistancePoints * spec.pointValueBrl * input.contracts;
  const slippageRiskBrl = input.slippageTicksPerSide * spec.tickValueBrl * 2 * input.contracts;
  const feesBrl = input.roundTripFeesBrlPerContract * input.contracts;
  return {
    stopDistancePoints,
    stopRiskBrl,
    slippageRiskBrl,
    feesBrl,
    estimatedTotalRiskBrl: stopRiskBrl + slippageRiskBrl + feesBrl,
    tickAligned: isTickAligned(input.entryPrice, spec) && isTickAligned(input.stopPrice, spec),
  };
}

/** Validação de entrada recebida do adaptador: descarta dados malformados. */
export function validateMarketEvent(value: unknown): value is MarketEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Record<string, unknown>;
  if (typeof event.timestamp !== "number" || !Number.isFinite(event.timestamp) || event.timestamp <= 0) return false;
  if (event.type === "heartbeat") return typeof event.provider === "string" && typeof event.state === "string";
  if (!(event.instrument === "WIN" || event.instrument === "WDO")) return false;
  if (typeof event.symbol !== "string" || event.symbol.length === 0) return false;
  if (event.type === "trade") {
    return typeof event.price === "number" && Number.isFinite(event.price) && event.price > 0
      && typeof event.quantity === "number" && Number.isFinite(event.quantity) && event.quantity > 0;
  }
  if (event.type === "quote") {
    const validSide = (p: unknown, q: unknown) => (p === null || (typeof p === "number" && Number.isFinite(p) && p > 0))
      && (q === null || (typeof q === "number" && Number.isFinite(q) && q >= 0));
    return validSide(event.bidPrice, event.bidQuantity) && validSide(event.askPrice, event.askQuantity);
  }
  if (event.type === "book") {
    const levels = (v: unknown) => Array.isArray(v) && v.every((level) => !!level && typeof level === "object"
      && typeof (level as MarketDepthLevel).price === "number" && Number.isFinite((level as MarketDepthLevel).price)
      && typeof (level as MarketDepthLevel).quantity === "number" && Number.isFinite((level as MarketDepthLevel).quantity)
      && (level as MarketDepthLevel).quantity >= 0);
    return levels(event.bids) && levels(event.asks) && (event.depth === 1 || event.depth === 2);
  }
  return false;
}
