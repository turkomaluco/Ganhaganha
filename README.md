# Prumo Quant v4

Aplicação de análise quantitativa (TypeScript/React) com calibração de probabilidade, validação de vantagem líquida e travas de segurança para execução.

> **Condição operacional atual: `AGUARDAR`.** Calibração e edge ainda não foram demonstrados em dados reais. O envio de ordens reais está desabilitado (fail-closed).

## Estrutura

```
docs/                     Plano técnico, probabilidade/execução e nota de entrega v4
server/                   Middleware do servidor (PWA) e tipos virtuais
src/
  components/prumo/       Desk (mesa), CandleChart e QuantLab
  lib/prumo/              Motor: indicadores, backtest, risco, ML, estatística, tributos
  lib/quant-v4/           Calibração isotônica (PAV + Wilson), edge (block bootstrap), gate de oportunidade
  lib/execution-v4/       Contrato de corretora e trava de segurança para ordens reais
  lib/market-data/        Contratos e guardrails de dados de mercado
  lib/auth/               Autenticação e gates de sessão
  lib/app-data/           Cliente de dados e readiness de conectores
  lib/multiplayer/        Sincronização P2P
  routes/                 Rotas (TanStack Router)
tests-v4/                 Testes dos módulos v4 (node:test)
```

## Testes

Requer Node.js 22+:

```bash
node --experimental-strip-types --test tests-v4/quant-v4.test.mjs
```

Resultado atual: 10 testes passando.

## Pendências conhecidas

- Falta `package.json`, lockfile e `tsconfig.json` — o build completo e os testes Vitest ainda não rodam.
- Sem dados históricos reais rotulados de WIN/WDO para calibração empírica.
- Sem integração com ProfitDLL (SDK, licença e credenciais não incluídos).
- Envio de ordens reais não implementado; o adaptador padrão rejeita qualquer ordem.

Detalhes em [`docs/PRUMO_V4_ENTREGA_2026-11-30.md`](docs/PRUMO_V4_ENTREGA_2026-11-30.md).
