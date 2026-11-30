# Prumo v4 — Probabilidade, evidência e segurança de execução

## Regra central
O estado padrão é `AGUARDAR`. O sistema não transforma score técnico em probabilidade e não envia ordens reais. Sem calibração em holdout temporal, vantagem líquida demonstrada e todos os gates operacionais, nenhuma entrada é elegível.

## Calibração
`src/lib/quant-v4/calibration.ts` implementa calibração isotônica PAV. A segmentação é exata e deve incluir instrumento, lado, timeframe, setup e regime (por exemplo `WIN|buy|1m|pullback|trend`). Não misturar WIN e WDO nem juntar segmentos por conveniência.

- Conjunto de calibração: mínimo 200 exemplos rotulados, fora da amostra do modelo.
- Holdout de calibração: mínimo 200 exemplos posteriores ao conjunto de calibração e intocados durante o ajuste.
- Resultado positivo: trade líquido > 0 após custos; resultado zero/perda deve ser rotulado 0.
- Métricas: Brier bruto/calibrado, ECE em 10 bins e taxa observada por bin.
- Aprovação: holdout válido, Brier calibrado não pior que o bruto e ECE <= 0,05.
- Se não aprovado, probabilidade indisponível; nunca usar score como substituto.

Os mínimos são gates iniciais de engenharia, não garantia de poder estatístico universal. Aumentar amostras e rever por instrumento/timeframe conforme frequência e estabilidade.

## Vantagem líquida
`src/lib/quant-v4/edge.ts` exige resultados cronológicos OOS, custos incluídos, calibração aprovada e pelo menos 200 operações. Calcula expectativa líquida em R e intervalo por moving-block bootstrap (padrão: 4.000 replicações, blocos de 5 operações). Só retorna `EDGE_DEMONSTRATED` quando o limite inferior de 95% é positivo. Caso contrário: `AGUARDAR`.

A amostra precisa vir de walk-forward/holdout que não foi usado para selecionar estratégia, parâmetros ou calibrador. Para dependência temporal mais longa, aumentar o tamanho dos blocos e fazer análise de sensibilidade.

## Preparação para ordens reais
`src/lib/execution-v4/live-safety.ts` implementa somente o gate pré-ordem. Não contém API, endpoint, credencial ou envio de ordem. Exige armação manual na sessão, frase de confirmação, feed saudável, reconciliação de conta/posições, vencimento confirmado, kill switch inativo, limites de perda/posição/quantidade/risco, idempotência e vantagem estatística aprovada.

Antes de adicionar adaptador de corretora: homologação do provedor, teste em ambiente simulado/homologação, consulta e reconciliação de ordens, proteção contra duplicidade, cancelamento de ordens abertas, limites no servidor, auditoria e confirmação explícita do usuário. Credenciais devem ficar no serviço local/servidor em cofre seguro, nunca no browser, localStorage ou logs.

## Limite desta entrega
Não há histórico tick/bar rotulado de WIN/WDO anexado nesta execução. Portanto nenhuma probabilidade real foi calibrada e nenhuma estratégia foi declarada lucrativa. Os módulos criam o processo verificável para fazê-lo quando houver dados reais. Os testes sintéticos validam o comportamento do código, não a rentabilidade do mercado.

## Integração com a interface existente
A heurística que convertia score em uma faixa de probabilidade foi removida de `analyze.ts`. O campo legado `minProbability` permanece temporariamente com valor 0 por compatibilidade, significando indisponível. A interface agora rotula leituras como candidatos de simulação, não como entradas reais, e exibe o estado `AGUARDAR` enquanto não existir feed B3 e validação OOS.

## Contrato de corretora
`src/lib/execution-v4/broker-contract.ts` define o contrato tipado para snapshot/reconciliação de conta, envio idempotente e cancelamento. A implementação entregue (`DisabledBrokerExecutionAdapter`) rejeita todas as operações e `LIVE_EXECUTION_DEFAULTS.enabled` é `false`. Isso prepara a integração sem expor endpoint ou permitir envio prematuro. O serviço definitivo deve residir fora do navegador, com credenciais protegidas e trilha de auditoria.
