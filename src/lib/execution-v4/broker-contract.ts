import type { InstrumentId } from "../market-data/contracts.ts";

export type BrokerOrderRequest = {
  clientOrderId: string; // idempotency key generated before request
  instrument: InstrumentId;
  symbol: string; // contrato/vencimento exato, ex.: WINZ26
  side: "buy" | "sell";
  quantity: number;
  limitPrice: number;
  stopLossPrice: number;
  takeProfitPrice: number;
};
export type BrokerAccountSnapshot = {
  accountId: string;
  capturedAt: number;
  netLiquidationBrl: number;
  dailyNetPnlBrl: number;
  openPositions: Array<{ symbol: string; quantity: number; averagePrice: number }>;
  openOrders: Array<{ brokerOrderId: string; clientOrderId: string; symbol: string; status: string }>;
};
export type BrokerOrderAck = {
  brokerOrderId: string;
  clientOrderId: string;
  status: "accepted" | "rejected" | "pending";
  message: string;
};

/** Contrato futuro para serviço Windows/servidor privado; nunca implementar no browser. */
export interface BrokerExecutionAdapter {
  getAccountSnapshot(): Promise<BrokerAccountSnapshot>;
  placeOrder(request: BrokerOrderRequest): Promise<BrokerOrderAck>;
  cancelAllOpenOrders(): Promise<void>;
}

/** Implementação padrão fail-closed até homologação, credenciais e aprovação formal. */
export class DisabledBrokerExecutionAdapter implements BrokerExecutionAdapter {
  async getAccountSnapshot(): Promise<BrokerAccountSnapshot> {
    throw new Error("Integração de corretora desabilitada: reconciliação indisponível.");
  }
  async placeOrder(_request: BrokerOrderRequest): Promise<BrokerOrderAck> {
    throw new Error("ENVIO DE ORDENS REAIS DESABILITADO. Nenhuma ordem foi enviada.");
  }
  async cancelAllOpenOrders(): Promise<void> {
    throw new Error("Integração de corretora desabilitada: cancelamento indisponível. Use a plataforma da corretora.");
  }
}

export const LIVE_EXECUTION_DEFAULTS = Object.freeze({ enabled: false, requireManualArmPerSession: true, requireExplicitOrderConfirmation: true });
