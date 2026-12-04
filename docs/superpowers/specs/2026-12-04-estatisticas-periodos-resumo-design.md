# Estatísticas: períodos do calendário + resumo do período

Data: 2026-12-04 · Status: aprovado

## Intenção

Ao abrir a aba de estatísticas, a pergunta principal do usuário é:
**"quanto eu estudei em determinado período, o que estudei e por quanto tempo"**.

Hoje a aba responde bem ao "quanto" (card *Tempo de foco*) e, em parte, ao
"o que" por sessão (*Onde seu tempo vai*). Mas:

- **o que estudei por assunto** só aparece na tabela cronológica
  *Por trás dos números*, de 8 em 8 registros, sem nenhuma soma;
- **"determinado período"** significa período do calendário (esta semana,
  outubro, 2025). Os atalhos atuais são janelas móveis (7/30/90 dias), e um
  mês específico exige digitar duas datas no *Personalizado*.

## Objetivos

1. Escolher qualquer semana, mês ou ano em poucos cliques, sem digitar datas.
2. Ver no topo da página, numa leitura só, o total do período e a divisão
   sessão → assunto com tempo, número de estudos e percentual.

## Fora do escopo

- Frases automáticas de destaque/comparação (Sugestão 1 original). A
  comparação continua só no card *Tempo de foco*.
- Delta por sessão/assunto em relação ao período anterior.
- Mapa dia da semana × hora (Sugestão 2).
- Lembrar o período escolhido entre visitas.
- Clicar num assunto para filtrar a tabela de registros.

## Anti-objetivos (seria um fracasso mesmo funcionando)

- O período em andamento parecer sempre "pior" porque é comparado com um
  período inteiro.
- O resumo ficar diferente do total do card (as somas precisam bater).
- Quebrar o layout em 320 px.

## Abordagens consideradas

- **A) Atalhos fixos** (Esta semana · Este mês · Mês passado · Este ano ·
  Tudo · Personalizado). É mais simples, mas setembro ou "três semanas
  atrás" voltam a depender do Personalizado.
- **B) Escala + navegação** — **escolhida pelo usuário.**
  `[Semana] [Mês] [Ano] [Tudo] [Personalizado]   ‹ Outubro de 2026 ›`.
  Qualquer período fica a poucos cliques e a comparação com o período
  anterior é natural. Custo: um controle a mais na tela e mais mudanças em
  `analyze()`.
- Descartada: `<input type="month">`, porque só cobre meses e tem aparência
  inconsistente entre navegadores.

## Design

### 1. Filtros de período (`dist/analytics.js`, `dist/dashboard.js`)

Novo formato dos filtros:

```js
{ scale: 'week'|'month'|'year'|'all'|'custom', anchor: 'YYYY-MM-DD', from, to, folderId }
```

- `anchor` é qualquer dia dentro do período; a navegação ‹ › desloca o
  anchor em uma unidade (−7 dias, −1 mês, −1 ano).
- Padrão ao abrir e ao *Limpar filtros*: `scale: 'month'`, anchor = hoje.
- A semana começa na **segunda-feira**, como em *Seu ritmo na semana*.
- Intervalo: `start` = início da unidade; `end` = `min(fim da unidade, hoje)`.
  Num período em andamento, a média diária, os "dias ativos / N" e o
  calendário consideram só os dias já decorridos.
- Rótulo do navegador: semana `30 nov – 6 dez de 2026`; mês
  `Novembro de 2026`; ano `2026`.
- `›` desabilitado quando o próximo período começa depois de hoje.
  `‹` desabilitado quando o período anterior termina antes do primeiro
  registro válido (com nenhum registro, só o período atual).
- `Tudo` e `Personalizado` escondem o navegador. O Personalizado mantém o
  formulário de datas e as validações atuais.
- Valores de `period` antigos ('7', '30', '90') deixam de existir; valor
  desconhecido cai no padrão (mês atual).

### 2. Comparação com o período anterior

- Período **completo**: compara com a unidade anterior inteira
  (outubro vs. setembro).
- Período **em andamento**: compara com os mesmos dias da unidade anterior.
  Ex.: 1–4/dez vs. 1–4/nov; 31/mar vs. 1–28/fev (o fim é limitado ao último
  dia da unidade anterior).
- Personalizado: mantém a regra atual (mesmo número de dias imediatamente
  antes). Tudo: sem comparação.
- Texto do card: `+12% vs. novembro` / `+12% vs. 1–4 de nov.`, com o
  tooltip atual mostrando o intervalo e o total anteriores.

### 3. Barras do gráfico *Evolução do foco*

- Semana e Mês: uma barra por dia (como hoje).
- Ano: **uma barra por mês**, só até o mês atual quando o ano está em
  andamento. Clicar numa barra seleciona o mês inteiro.
- Tudo e Personalizado: mantêm a regra atual de agrupamento.

### 4. Bloco "Resumo do período" (novo)

Fica logo abaixo dos KPIs, em largura total. **Substitui** os painéis
*Onde seu tempo vai* e *O que os dados mostram*, que viram redundantes
(remoção confirmada pelo usuário; "seu maior dia" deixa de ser exibido e a
maior sequência continua no selo do calendário). Com isso, *Evolução do
foco* passa a ocupar a largura inteira.

```
Resumo do período · 33h45 em 30 estudos

● Programação                 16h55   15 estudos   50%
    Exercícios e prática      12h10   11
    Revisão de algoritmos      4h45    4
● Inglês                      11h25   10 estudos   34%
    Leitura e anotações       11h25   10
```

- Ordem: sessões por tempo (desc.), depois por nome; dentro de cada sessão,
  assuntos por tempo (desc.).
- Agrupamento de assunto: `description` sem espaços nas pontas e sem
  diferenciar maiúsculas/minúsculas. Exibe a grafia do registro mais
  recente. Vazio → "Sem assunto".
- Cada sessão mostra até 5 assuntos; os demais ficam atrás de
  "mais N assuntos" (expansível).
- Respeita todos os filtros: período, sessão e intervalo clicado no gráfico
  ou no calendário (`selected`). Assim, clicar numa barra atualiza o resumo
  e a tabela juntos.
- Clicar no nome da sessão filtra o painel por ela, como hoje faz
  *Onde seu tempo vai*. Com uma sessão filtrada, o bloco mostra só ela e
  seus assuntos.
- A soma das sessões é igual a `result.total` (ou ao total do intervalo
  selecionado).
- Vazio: segue o estado vazio atual da página.
- Acessível: botões reais para as sessões e para "mais N assuntos"; ordem
  de leitura sessão → assuntos.

O cálculo fica numa função pura em `analytics.js`
(ex.: `summarize(records, folders)` → `[{folder, total, count, share, subjects:[{name,total,count}]}]`)
e é testado em `analytics.test.js`.

### 5. O que não muda

KPIs (exceto o texto da comparação), calendário de foco, ritmo na semana,
tabela *Por trás dos números*, exportação CSV (exporta o recorte exibido),
nota *Como os números são calculados* (atualizar o texto sobre
comparação).

## Testes

- `analytics.test.js`: trocar os testes de `period:'7'/'30'` por escalas;
  cobrir início de semana na segunda, mês em andamento vs. mesmos dias,
  31/mar → fevereiro, ano com barras mensais, limites de ‹ ›, e
  `summarize` (agrupamento de assunto, "Sem assunto", soma = total).
- `scripts/verify-dashboard.mjs`: trocar `data-period="7|90"` pelos novos
  controles; verificar navegação ‹ › e o resumo; manter a checagem de
  overflow em 320/390/1024/1440.

## Deixado para quem implementar

Classes CSS e espaçamento, seguindo `dashboard.css`; nomes internos das
funções; como desabilitar visualmente ‹ ›.
