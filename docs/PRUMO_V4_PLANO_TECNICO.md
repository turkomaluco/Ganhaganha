# Prumo Quant v4 — Plano técnico e critérios de aceite

**Data:** 30/11/2026  
**Base:** `Prumo-evoluido-quant-v3-scanner.zip`  
**Objetivo:** scanner contínuo para WIN/WDO, simulador em tempo real e integração futura de ordens reais com bloqueios de segurança.

## 1. Decisão de arquitetura

### Provedor primário: ProfitDLL (Nelogica)

Usar ProfitDLL como adaptador de mercado no Windows, condicionado à contratação/licença e credenciais válidas. A documentação oficial descreve cotações tick a tick, livro de ofertas, negócios, histórico e integração de roteamento. O primeiro marco usará somente o modo Market Data. O modo de roteamento permanecerá desligado.

A aplicação web não carregará diretamente DLL nativa. Um serviço local Windows será responsável por carregar a DLL e traduzir callbacks para um protocolo interno versionado (WebSocket local autenticado). A interface e o motor TypeScript receberão eventos normalizados, sem dependência direta da ABI da DLL.

### Fallback: RTD/DDE do Profit

Fallback para validação visual e fluxo simplificado. Não será considerado equivalente à DLL: a documentação da Nelogica informa limitação de uma exportação em tempo real por vez e restrições próprias de RTD/DDE. O produto deverá exibir claramente a profundidade e a qualidade dos dados disponíveis.

### Fonte direta B3

Não adotar UMDF direto como primeira opção. A política B3 restringe acesso direto a participantes/usuários com infraestrutura elegível (por exemplo, co-location/RCB) e contratação específica. É uma rota enterprise, não a escolha inicial para este projeto.

## 2. Componentes

1. **Windows Market Gateway:** ProfitDLL, callbacks, autenticação local, reconexão, heartbeat, logs e health status.
2. **Market Event Bus:** eventos versionados de trade, quote, book e heartbeat; timestamps de origem e recepção; sequência e detecção de lacunas/duplicatas.
3. **Market Normalizer:** validação de símbolo/vencimento, tick, preço, quantidade, timezone e calendário de negociação.
4. **Bar Builder:** candles 1s/5s/15s/1m/2m/5m/15m, por negócio, com política explícita para candle em formação versus fechado.
5. **Feature Engine:** indicadores e microestrutura calculados apenas com dados disponíveis naquele instante.
6. **Strategy Ensemble:** estratégias existentes isoladas por instrumento, timeframe e regime; cada sinal mantém trilha de auditoria dos fatores favoráveis e contrários.
7. **Probability Calibration:** probabilidades derivadas exclusivamente de validação fora da amostra, segmentadas por WIN/WDO, lado, setup, timeframe e regime; sem converter score arbitrariamente em probabilidade.
8. **Risk Engine:** risco em reais, ticks válidos, custos configuráveis, limites diários, limite de posições e kill switch.
9. **Paper Execution:** simulador com bid/ask, fila/slippage configurável, latência, rejeição, gaps, stop/target e taxas; não usar fechamento do candle como fill automático em modo tick.
10. **Live Execution Adapter:** fase posterior, separado do scanner e do simulador, com confirmação explícita, reconciliação de ordens/posições e botão de emergência.
11. **Journal & Replay:** persistência de eventos e decisões para reproduzir cada alerta exatamente como foi visto.

## 3. Especificações de contrato usadas no código inicial

| Campo | WIN | WDO |
|---|---:|---:|
| Valor do ponto | R$ 0,20 | R$ 10,00 |
| Tick | 5 pontos | 0,5 ponto |
| Valor do tick | R$ 1,00 | R$ 5,00 |
| Lote mínimo | 1 | 1 |

Fonte: fichas oficiais dos produtos B3. Conferir novamente a especificação e o vencimento ativo antes de cada implantação. Custos, margem e limites de corretora não são fixados no código; devem vir de configuração versionada e revisável.

## 4. Regras obrigatórias do scanner

- Não abrir operação por obrigação ou por intervalo fixo.
- Avaliar continuamente; publicar oportunidade somente quando todos os gates obrigatórios forem satisfeitos.
- Separar sinal preliminar intrabar de sinal confirmado no fechamento.
- Impedir sinal se feed estiver desconectado, atrasado, com sequência quebrada ou candle inválido.
- Impedir operação em preço fora do tick ou contrato vencido/indefinido.
- Não usar candle futuro, pivô ainda não confirmado ou dado revisado como se estivesse disponível no instante do sinal.
- Mostrar razões de bloqueio e evidências contrárias; estado padrão é **AGUARDAR**.
- Probabilidade é taxa calibrada com intervalo de confiança e tamanho de amostra; score de confluência é apresentado separadamente.
- Exibir contagem da amostra, período, regime, timeframe, custos e versão do modelo junto da probabilidade.

## 5. Política de execução e segurança

### Fase inicial

- `paper` como modo padrão e único modo habilitado na interface.
- Nenhuma ordem real pode ser enviada pelo scanner ou pelo Paper Execution.
- O adaptador de execução real fica ausente/desabilitado até aprovação de testes, licença, credenciais e configuração.

### Fase futura de ordens reais

Exigir simultaneamente: modo LIVE escolhido manualmente; habilitação explícita; feed saudável; instrumento/vencimento conferido; limites de risco configurados; reconciliação de conta/posição; confirmação prévia; e kill switch funcional. Qualquer incerteza bloqueia a ordem (fail-closed). Não armazenar senha ou token em código, logs ou localStorage.

## 6. Risco financeiro

O risco por contrato será calculado como:

`distância_stop_em_pontos × valor_do_ponto × contratos`

Somar slippage adverso de entrada e saída em ticks e custos de ida e volta por contrato. Arredondar preços ao tick válido e rejeitar stops inválidos. Margem da corretora é um requisito adicional, não substitui o cálculo de perda potencial.

Os valores de corretagem, emolumentos, ISS, margem intraday, slippage e limites diários serão parâmetros externos; nunca assumir custo zero.

## 7. Fases de implementação

### Fase 0 — Baseline e reprodutibilidade
- Recuperar `package.json`, lockfile e configuração TypeScript/build originais (não vieram no ZIP recebido).
- Fixar versões de dependências, comandos de lint/typecheck/test/build e CI.
- Executar testes existentes e registrar falhas antes de alterar o motor.

### Fase 1 — Contratos de mercado e risco
- Criar interfaces de eventos e especificações WIN/WDO.
- Validar tick, valor do ponto, risco em BRL e guardrails fail-closed.
- Testes unitários determinísticos.

### Fase 2 — Gateway ProfitDLL
- Implementar serviço Windows x64 conforme SDK/documentação e licença fornecidos pela Nelogica.
- Começar em Market Data only; não implementar roteamento nessa fase.
- Testar desconexão, reconexão, dados duplicados, atraso, sequência perdida e troca de vencimento.

### Fase 3 — Scanner de mercado contínuo
- Construir candles multi-timeframe e features sem look-ahead.
- Executar WIN e WDO em paralelo, sem compartilhar parâmetros financeiros ou modelos sem validação.
- Scanner em estado contínuo: AGUARDAR / OBSERVAR / CANDIDATO / CONFIRMADO / BLOQUEADO.

### Fase 4 — Paper trading realista
- Simular fills por bid/ask, slippage, latência, rejeições, gaps, custos e execução parcial.
- Registrar sinal, preço visto, preço simulado, stop, alvo, risco em reais e motivo de saída.

### Fase 5 — Probabilidade e validação
- Walk-forward por tempo, purging/embargo quando aplicável, holdout intocado e análise por regime.
- Métricas: Brier, log loss, calibração por bins, precision/recall, expectancy líquida, drawdown, profit factor e intervalos de confiança.
- Comparar contra baselines simples e estratégia sem sinal; corrigir múltiplos testes.
- Não aprovar modelo por percentual de acerto isolado.

### Fase 6 — Preparação para execução real
- Somente depois de paper trading suficiente e estável, auditoria independente, validação da corretora e confirmação do usuário.
- Primeiro liberar consulta/reconciliação; depois ordens limitadas em ambiente de teste, se disponível; por último execução real com limites conservadores.

## 8. Critérios de aceite mínimos

- Feed: reconexão testada; heartbeat; idade máxima de dados; duplicatas e gaps detectados; sem uso silencioso de dado antigo.
- Dados: timestamp de origem e recepção; candles reproduzíveis; fechamento e intrabar distintos.
- Risco: WIN e WDO testados com casos conhecidos; preços alinhados ao tick; custos não nulos por configuração; limites diários bloqueiam novas entradas.
- Scanner: sem entrada forçada; cada alerta reproduzível; explicação de confluências e contraindicações; ausência de look-ahead demonstrada.
- Paper: resultados reproduzíveis com replay; fills não otimistas; custos e slippage aplicados.
- Probabilidade: calibração demonstrada em holdout intocado; amostra e intervalo de confiança exibidos; caso contrário, mostrar “probabilidade indisponível”.
- Live: impossível habilitar acidentalmente; kill switch e reconciliação testados; credenciais fora do cliente e dos logs.

## 9. Limitações conhecidas do ZIP v3

- O ZIP recebido contém código-fonte, mas não contém `package.json`, lockfile, tsconfig nem configuração completa de build. Portanto não há como reproduzir build/teste de ponta a ponta sem recuperar esses arquivos.
- `Desk.tsx` avança candles de cenas carregadas com temporizador; isso é replay/simulação, não feed B3.
- `store.ts` persiste diário/configuração no `localStorage`, não um diário de trading durável e auditável.
- `tax.ts` descreve estimativa fiscal para ações brasileiras; não deve ser tratada como cálculo fiscal definitivo de contratos futuros WIN/WDO.
- O modelo financeiro genérico de backtest v3 não substitui o perfil específico dos minicontratos.

## 10. Fontes oficiais consultadas

- Nelogica — Ecossistema ProfitDLL e primeiros passos: https://ajuda.nelogica.com.br/hc/pt-br/articles/22396517026203-Ecossistema-ProfitDLL-e-primeiros-passos
- Nelogica — Introdução ao Produto DLL Real Time: https://ajuda.nelogica.com.br/hc/pt-br/articles/11166353435035-Introdu%C3%A7%C3%A3o-ao-Produto-DLL-Real-Time
- Nelogica — Configurar RTD/DDE: https://ajuda.nelogica.com.br/hc/pt-br/articles/360044293432-Como-configurar-RTD-DDE-no-Profit
- B3 — Futuro Mini de Ibovespa: https://www.b3.com.br/pt_br/produtos-e-servicos/negociacao/renda-variavel/futuro-mini-de-ibovespa.htm
- B3 — Futuro Mini de Dólar: https://www.b3.com.br/pt_br/produtos-e-servicos/negociacao/moedas/futuro-mini-de-taxa-de-cambio-de-reais-por-dolar-comercial.htm
- B3 — Política de consumo de Market Data: https://www.b3.com.br/data/files/A0/D0/A2/FD/F441B9105B12E5A9AC094EA8/Politica%20de%20Consumo%20Market%20Data%20B3.pdf
