import test from 'node:test';
import assert from 'node:assert/strict';
import { fitIsotonicCalibrator, applyCalibrator, applyCalibratedEstimate, evaluateCalibration } from '../src/lib/quant-v4/calibration.ts';
import { evaluateNetEdge } from '../src/lib/quant-v4/edge.ts';
import { evaluateOpportunity } from '../src/lib/quant-v4/opportunity.ts';
import { evaluateLiveOrderSafety } from '../src/lib/execution-v4/live-safety.ts';
import { DisabledBrokerExecutionAdapter, LIVE_EXECUTION_DEFAULTS } from '../src/lib/execution-v4/broker-contract.ts';

function samples(n, segment, start = 1, p = 0.7, rate = 0.75) {
  return Array.from({ length: n }, (_, i) => ({ probability: p, outcome: (i % 100) < rate * 100 ? 1 : 0, timestamp: start + i, segment }));
}
test('calibrador recusa amostra insuficiente e segmento cruzado', () => {
  assert.equal(fitIsotonicCalibrator(samples(50, 'WIN|buy|1m|trend'), 'WIN|buy|1m|trend').status, 'unavailable');
  assert.equal(fitIsotonicCalibrator(samples(250, 'WDO|buy|1m|trend'), 'WIN|buy|1m|trend').status, 'unavailable');
});
test('calibrador isotônico aplica probabilidade apenas no segmento correto', () => {
  const seg = 'WIN|buy|1m|trend';
  const fit = fitIsotonicCalibrator(samples(300, seg, 1, 0.7, 0.75), seg);
  assert.equal(fit.status, 'fit');
  assert.equal(applyCalibrator(fit, 0.7, seg), 0.75);
  assert.equal(applyCalibrator(fit, 0.7, 'WDO|buy|1m|trend'), null);
});
test('holdout temporal separado avalia calibração e tamanho mínimo', () => {
  const seg = 'WIN|sell|5m|range';
  const fit = fitIsotonicCalibrator(samples(300, seg, 1000, 0.6, 0.6), seg);
  const report = evaluateCalibration(fit, samples(250, seg, 2000, 0.6, 0.6));
  assert.equal(report.samples, 250);
  assert.ok(Number.isFinite(report.ece));
  assert.equal(evaluateCalibration(fit, samples(100, seg, 2000)).passed, false);
});
test('edge não aprova sem calibração, custos ou OOS', () => {
  const outcomes = Array.from({ length: 250 }, (_, i) => ({ timestamp: i + 1, netR: i % 4 === 0 ? -1 : 0.8 }));
  const r = evaluateNetEdge(outcomes, { calibrationPassed: false, outOfSample: true, costsIncluded: true, bootstrapReplicates: 1000 });
  assert.equal(r.status, 'AGUARDAR');
  assert.ok(r.reasons.some(x => x.includes('Calibração')));
});
test('edge demonstra vantagem somente com limite inferior positivo e pré-requisitos', () => {
  const outcomes = Array.from({ length: 300 }, (_, i) => ({ timestamp: i + 1, netR: i % 10 === 0 ? -0.3 : 0.7 }));
  const r = evaluateNetEdge(outcomes, { calibrationPassed: true, outOfSample: true, costsIncluded: true, bootstrapReplicates: 1000, seed: 42 });
  assert.equal(r.status, 'EDGE_DEMONSTRATED');
  assert.ok(r.lowerConfidenceBoundNetR > 0);
});
test('live order fails closed without every explicit safeguard', () => {
  const r = evaluateLiveOrderSafety({ manuallyArmed: false, confirmationPhrase: '', feed: { state: 'stale', provider: 'x', connectedAt: 1, lastMessageAt: 1, lastTradeAt: 1, latencyMs: 1, reconnectAttempts: 0, message: null }, now: 10, maxFeedAgeMs: 1000, accountReconciled: false, instrument: 'WIN', contractExpiryVerified: false, killSwitchActive: true, dailyNetPnlBrl: 0, maxDailyLossBrl: 100, openPositions: 0, maxOpenPositions: 1, orderQuantity: 1, maxOrderQuantity: 1, riskBrl: 10, maxRiskPerOrderBrl: 20, idempotencyKey: '', duplicateOrderDetected: false, statisticalEdgeApproved: false });
  assert.equal(r.allowed, false);
  assert.ok(r.reasons.length >= 8);
});

test('oportunidade permanece AGUARDAR sem probabilidade calibrada e edge', () => {
  const edge = { approved: false, status: 'AGUARDAR', samples: 0, meanNetR: 0, lowerConfidenceBoundNetR: -Infinity, upperConfidenceBoundNetR: Infinity, bootstrapReplicates: 0, reasons: ['sem dados'] };
  const d = evaluateOpportunity({ calibrated: null, calibrationHoldoutPassed: false, edge, feedHealthy: true, riskAllowed: true, score: 99, minimumScore: 60, averageWinNetR: 2, averageLossNetR: 1 });
  assert.equal(d.state, 'AGUARDAR');
  assert.equal(d.probability, null);
});
test('oportunidade só confirma com probabilidade calibrada, EV conservador positivo e edge aprovado', () => {
  const d = evaluateOpportunity({ calibrated: { probability: 0.8, lower95: 0.72, upper95: 0.87 }, calibrationHoldoutPassed: true, edge: { approved: true, status: 'EDGE_DEMONSTRATED', samples: 300, meanNetR: 0.4, lowerConfidenceBoundNetR: 0.2, upperConfidenceBoundNetR: 0.6, bootstrapReplicates: 4000, reasons: [] }, feedHealthy: true, riskAllowed: true, score: 80, minimumScore: 60, averageWinNetR: 2, averageLossNetR: 1 });
  assert.equal(d.state, 'CONFIRMADO');
  assert.ok(d.conservativeExpectedNetR > 0);
});
test('limite inferior da probabilidade é obtido do bloco de calibração', () => {
  const seg = 'WDO|buy|5m|breakout';
  const fit = fitIsotonicCalibrator(samples(300, seg, 10, 0.7, 0.75), seg);
  const estimate = applyCalibratedEstimate(fit, 0.7, seg);
  assert.ok(estimate.lower95 < estimate.probability);
  assert.ok(estimate.probability < estimate.upper95);
});

test('adaptador de corretora permanece desabilitado e rejeita envio real', async () => {
  assert.equal(LIVE_EXECUTION_DEFAULTS.enabled, false);
  const broker = new DisabledBrokerExecutionAdapter();
  await assert.rejects(() => broker.placeOrder({ clientOrderId: 'x', instrument: 'WIN', symbol: 'WINZ26', side: 'buy', quantity: 1, limitPrice: 130000, stopLossPrice: 129900, takeProfitPrice: 130200 }), /DESABILITADO/);
});
