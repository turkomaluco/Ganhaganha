# Entrega incremental Prumo Quant v4 — 30/11/2026

## Implementado nesta etapa
- Calibração isotônica PAV segmentada, com limite inferior/superior de Wilson por bloco.
- Validação em holdout temporal intocado: Brier bruto/calibrado, ECE em 10 bins e taxa observada.
- Gate de vantagem líquida com moving-block bootstrap e exigência de resultados OOS líquidos de custos.
- Gate de oportunidade que usa limite inferior da probabilidade calibrada para expectativa conservadora; score não vira probabilidade.
- Gate fail-closed para ordens reais, contrato de integração de corretora e adaptador padrão desabilitado.
- Remoção da conversão heurística score->probabilidade na análise existente.
- Interface identifica candidatos como simulação e deixa explícito que a probabilidade está indisponível sem holdout real.

## Testes executados
Com Node.js 22:

```bash
node --experimental-strip-types --test tests-v4/quant-v4.test.mjs
```

Resultado nesta entrega: 10 testes passaram, 0 falharam.

## Não executado / não comprovado
- Build completo do frontend: o ZIP-base não contém `package.json`, lockfile ou `tsconfig.json`.
- Testes Vitest originais: dependências e manifesto ausentes.
- Calibração empírica WIN/WDO: não foram fornecidos dados históricos reais rotulados e auditáveis.
- Feed ProfitDLL: não há SDK, DLL, licença ou credenciais no material entregue.
- Envio de ordens reais: não implementado; adaptador padrão rejeita qualquer ordem.

## Condição operacional atual
`AGUARDAR`. A calibração e o edge não foram demonstrados em dados reais. Os testes sintéticos comprovam apenas o comportamento dos gates e cálculos, não vantagem de mercado.
