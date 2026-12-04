# Estatísticas: períodos do calendário + resumo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar os atalhos de janela móvel por escala (Semana/Mês/Ano/Tudo/Personalizado) com navegação ‹ ›, e substituir *Onde seu tempo vai* + *O que os dados mostram* por um bloco "Resumo do período" sessão → assunto.

**Architecture:** Toda a regra de período, comparação, agrupamento mensal e resumo fica em funções puras de `dist/analytics.js`, testadas com `node --test`. `dist/dashboard.js` só monta o HTML, guarda o estado (`filters`, `selected`, sessões expandidas) e chama `analyze`/`summarize`.

**Tech Stack:** JavaScript ES modules sem build, `node:test`, Playwright (`scripts/verify-dashboard.mjs`), CSS puro.

**Spec:** `docs/superpowers/specs/2026-12-04-estatisticas-periodos-resumo-design.md`

## Global Constraints

- A semana começa na **segunda-feira**.
- Padrão ao abrir e em *Limpar filtros*: `{scale:'month', anchor: hoje}`.
- Período em andamento: `end = min(fim da unidade, hoje)`; comparação com os **mesmos dias** da unidade anterior, com o fim limitado ao último dia dela.
- Escala Ano: **uma barra por mês**, até o mês de `end`.
- Assuntos agrupados por `description.trim()` sem diferenciar maiúsculas/minúsculas; exibe a grafia do registro mais recente; vazio → `Sem assunto`.
- Até **5** assuntos por sessão; o restante fica em `mais N assuntos`.
- A soma do resumo é igual ao total dos registros exibidos (período + sessão + `selected`).
- Sem overflow horizontal em 320/390/1024/1440 px.
- Textos da interface em pt-BR.

## Review Focus

1. Virada de ano: semana de 28/dez/2026 a 3/jan/2027 e ‹ em janeiro → dezembro do ano anterior (teste na Task 1).
2. Mês com dia 31: em 31/mar, a comparação vai até 28/fev, sem transbordar para março (teste na Task 1).
3. Anchor inválido ou no futuro (URL/estado antigo, `period:'7'`) cai no período atual, sem lançar erro (teste na Task 1).
4. Assunto com grafia variada (`" Álgebra"`, `"álgebra"`) vira uma linha só; nomes muito longos não estouram em 320 px (testes nas Tasks 2 e 3).
5. Barra mensal clicada na escala Ano filtra resumo **e** tabela, e as somas batem (teste na Task 3).

---

### Task 1: Escalas de período, navegação e comparação em `analyze`

**Files:**
- Modify: `dist/analytics.js` (função `analyze`, linhas 22–74)
- Test: `analytics.test.js`

**Interfaces:**
- Consumes: nada novo.
- Produces:
  - `analyze(sessions, folders, filters, now)` com `filters = {scale:'week'|'month'|'year'|'all'|'custom', anchor?:'YYYY-MM-DD', from?, to?, folderId?}`. Escala desconhecida → `'month'`; anchor ausente, inválido ou futuro → hoje.
  - `result.range` ganha `scale` e `unitEnd` (dayKey do fim da unidade; igual a `to` em all/custom).
  - `result.previous` = `{total, count, from, to, partial:boolean}` ou `null` (só em `all`). `partial` é true quando `end < fim da unidade`. Custom mantém a regra atual (mesma quantidade de dias imediatamente antes).
  - `result.nav` = `{prevAnchor:string|null, nextAnchor:string|null}`, só em week/month/year (`null` nas outras). Anchors são o dayKey do **primeiro dia** da unidade vizinha. `prevAnchor` é null quando a unidade anterior termina antes do primeiro registro válido (em pastas conhecidas, ignorando `folderId`) ou quando não há registros. `nextAnchor` é null quando a próxima unidade começa depois de hoje.
  - `result.bucketUnit` = `'month'` na escala Ano, senão `'day'` ou o agrupamento atual. Na escala Ano, `buckets[i]` vai de 1º ao último dia do mês i (o último limitado a `end`). Mantém `bucketSize` para os outros casos.
  - **Remove** `distribution` do retorno (substituído por `summarize`, Task 2).

- [ ] **Step 1: Reescrever os testes de período em `analytics.test.js`**

Trocar `period:'7'|'30'|'custom'|'all'` por `scale`. `now = new Date(2026,10,5,12)` é quinta-feira. Mudanças nos testes existentes: o teste "últimos 7 dias" vira o teste de semana abaixo; o teste de filtro por sessão usa `{scale:'week',folderId:'code'}` e para de verificar `distribution`; o de dia da semana usa `{scale:'custom',from:'2026-10-07',to:'2026-11-05'}` (continua `occurrences === 4`); os de custom/all só trocam `period` por `scale`. Novos testes:

```js
test('semana começa na segunda e compara com os mesmos dias da semana anterior',()=>{
  const r=analytics.analyze([record(2),record(5),record(-6,30),record(-3,45)],folders,{scale:'week'},now);
  assert.equal(r.range.from,'2026-11-02');assert.equal(r.range.to,'2026-11-05');assert.equal(r.range.unitEnd,'2026-11-08');
  assert.equal(r.range.days,4);assert.equal(r.total,2*hour);
  assert.deepEqual([r.previous.from,r.previous.to,r.previous.partial],['2026-10-26','2026-10-29',true]);
  assert.equal(r.previous.total,45*60000); // record(-3)=28/out entra; record(-6)=25/out fica fora
});
```

```js
test('mês em andamento vai até hoje e mês completo compara com o mês anterior inteiro',()=>{
  const cur=analytics.analyze([],folders,{scale:'month'},now);
  assert.deepEqual([cur.range.from,cur.range.to,cur.range.days],['2026-11-01','2026-11-05',5]);
  assert.deepEqual([cur.previous.from,cur.previous.to,cur.previous.partial],['2026-10-01','2026-10-05',true]);
  const oct=analytics.analyze([],folders,{scale:'month',anchor:'2026-10-15'},now);
  assert.deepEqual([oct.range.from,oct.range.to,oct.range.days],['2026-10-01','2026-10-31',31]);
  assert.deepEqual([oct.previous.from,oct.previous.to,oct.previous.partial],['2026-09-01','2026-09-30',false]);
  assert.equal(oct.buckets.length,31);
});
test('31 de março compara com fevereiro até o dia 28',()=>{
  const r=analytics.analyze([],folders,{scale:'month'},new Date(2026,2,31,12));
  assert.deepEqual([r.previous.from,r.previous.to],['2026-02-01','2026-02-28']);
});
test('ano agrupa por mês até o mês atual',()=>{
  const r=analytics.analyze([record(5,60),record(-2,30)],folders,{scale:'year'},now);
  assert.equal(r.bucketUnit,'month');assert.equal(r.buckets.length,11);
  assert.deepEqual([r.buckets[9].from,r.buckets[9].to,r.buckets[9].total],['2026-10-01','2026-10-31',30*60000]);
  assert.deepEqual([r.buckets[10].from,r.buckets[10].to],['2026-11-01','2026-11-05']);
  assert.deepEqual([r.previous.from,r.previous.to],['2025-01-01','2025-11-05']);
});
test('semana atravessa a virada do ano',()=>{
  const r=analytics.analyze([],folders,{scale:'week',anchor:'2026-12-31'},new Date(2027,0,10,12));
  assert.deepEqual([r.range.from,r.range.to],['2026-12-28','2027-01-03']);
  assert.equal(r.nav.nextAnchor,'2027-01-04');
});
test('navegação para no primeiro registro e em hoje',()=>{
  const sessions=[record(-2),record(5)]; // 29/out e 5/nov
  const nov=analytics.analyze(sessions,folders,{scale:'month'},now);
  assert.deepEqual([nov.nav.prevAnchor,nov.nav.nextAnchor],['2026-10-01',null]);
  const oct=analytics.analyze(sessions,folders,{scale:'month',anchor:'2026-10-01'},now);
  assert.deepEqual([oct.nav.prevAnchor,oct.nav.nextAnchor],[null,'2026-11-01']);
  const jan=analytics.analyze([{...record(5),startedAt:new Date(2025,11,3,10).toISOString()}],folders,{scale:'month',anchor:'2026-01-31'},now);
  assert.equal(jan.nav.prevAnchor,'2025-12-01');
  assert.equal(analytics.analyze([],folders,{scale:'month'},now).nav.prevAnchor,null);
  assert.equal(analytics.analyze([],folders,{scale:'all'},now).nav,null);
});
test('escala desconhecida, anchor inválido ou futuro caem no mês atual',()=>{
  for(const f of [{period:'7'},{scale:'month',anchor:'2026-02-30'},{scale:'month',anchor:'2027-01-01'},{scale:'x'}]) {
    const r=analytics.analyze([],folders,f,now);
    assert.deepEqual([r.range.scale,r.range.from,r.range.to],['month','2026-11-01','2026-11-05']);
  }
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test`
Expected: FAIL nos testes novos (`range.unitEnd` undefined, `nav` undefined etc.).

- [ ] **Step 3: Implementar em `dist/analytics.js`**

Funções internas, todas em ordinais (dia local, sem horário de verão): `unitStart(scale, day)`, `unitEnd(scale, day)` e `shiftUnit(scale, startDay, ±1)`. Para mês e ano, converta `ordinal → {ano, mês}` via `new Date(day*DAY)` em UTC e volte com `ordinal`. Use `parseDay` em modo tolerante para `anchor`: se ele lançar erro ou o anchor for maior que `today`, use `today`. Para `previous` partial: `prevEnd = min(prevStart + (end - start), prevUnitEnd)`. Buckets mensais: um por mês de `start` até `end`. `calendar`, `weekdays` e as sequências continuam iguais, sobre `[start, end]`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npm run check`
Expected: todos os testes PASS; `check` sem erros.

- [ ] **Step 5: Commit**

```bash
git add dist/analytics.js analytics.test.js
git commit -m "Adiciona escalas de calendário e navegação às estatísticas"
```

---

### Task 2: `summarize` — resumo sessão → assunto

**Files:**
- Modify: `dist/analytics.js` (nova função exportada)
- Test: `analytics.test.js`

**Interfaces:**
- Consumes: registros no formato de `result.records` (têm `folderId`, `description`, `duration`, `startedAt`).
- Produces: `summarize(records, folders) → Array<{id, name, color, total, count, share, subjects: Array<{name, total, count}>}>`. Sessões ordenadas por `total` desc. e depois `name` (`localeCompare`); assuntos por `total` desc. e depois `name`. Registros de pastas desconhecidas são ignorados, inclusive no total. `share` = % do total dos registros considerados (0 quando o total é 0).

- [ ] **Step 1: Escrever os testes**

```js
test('resumo agrupa sessão e assunto, unifica grafias e soma o total',()=>{
  const at=(d,h)=>new Date(2026,10,d,h).toISOString();
  const recs=[
    {...record(1,30),description:' álgebra ',startedAt:at(1,9)},
    {...record(2,60),description:'Álgebra',startedAt:at(2,9)},
    {...record(3,15),description:'',startedAt:at(3,9)},
    {...record(3,90,'code'),description:'Testes',startedAt:at(3,10)},
    {...record(3,10,'ghost'),description:'x',startedAt:at(3,11)},
  ];
  const s=analytics.summarize(recs,folders);
  assert.deepEqual(s.map(f=>[f.id,f.total,f.count]),[['math',105*60000,3],['code',90*60000,1]]);
  assert.deepEqual(s[0].subjects.map(x=>[x.name,x.total,x.count]),[['Álgebra',90*60000,2],['Sem assunto',15*60000,1]]);
  assert.equal(Math.round(s[0].share*10)/10,53.8);
  assert.equal(s.reduce((a,f)=>a+f.total,0),195*60000);
  assert.deepEqual(analytics.summarize([],folders),[]);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test`
Expected: FAIL com `analytics.summarize is not a function`.

- [ ] **Step 3: Implementar `summarize` em `dist/analytics.js`**

Chave do assunto: `description.trim().toLocaleLowerCase('pt-BR')`. O nome exibido é o `trim()` do registro com o `startedAt` mais recente da chave. Chave vazia → `'Sem assunto'`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add dist/analytics.js analytics.test.js
git commit -m "Adiciona resumo por sessão e assunto nas estatísticas"
```

---

### Task 3: Interface — controles de período, resumo e remoção de painéis

**Files:**
- Modify: `dist/dashboard.js` (markup `statsMarkup` e `createDashboard`)
- Modify: `dist/dashboard.css` (remover `.allocation`/`.session-ranking`/`.ranking-*`/`#stats-insights`; `.analytics-main-grid` com uma coluna; estilos novos)
- Modify: `scripts/verify-dashboard.mjs`, `scripts/verify-interface.mjs:95`, `verify-ritmo-ui.mjs:95`

**Interfaces:**
- Consumes: `analyze` (Task 1: `range.scale`, `range.unitEnd`, `previous.partial`, `nav`, `bucketUnit`) e `summarize` (Task 2).
- Produces (IDs/atributos usados pelos testes de navegador):
  - Botões de escala `[data-scale="week|month|year|all|custom"]` (rótulos: Semana, Mês, Ano, Tudo, Personalizado) dentro de `.period-presets` com `aria-label="Escala do período"`; `aria-pressed` na escala ativa.
  - `#period-nav` com `#period-prev` (`aria-label="Período anterior"`, texto ‹), `#period-label` e `#period-next` (`aria-label="Próximo período"`, texto ›). Botões `disabled` quando o anchor correspondente é null; `#period-nav` fica `hidden` em all/custom.
  - `#period-summary` (section, título `Resumo do período`), com `#summary-total` (`"33h 45min em 30 estudos"`, usando `duration` e singular/plural). Cada sessão é um `button[data-stats-folder]` (reaproveita o handler atual: alterna o filtro de sessão). Assuntos em `ul.summary-subjects`; `button[data-expand-folder]` com texto `mais N assuntos` quando há mais de 5.
  - Removidos: `#distribution`, `.allocation-panel`, `.analytics-insights`/`#stats-insights`.

- [ ] **Step 1: Atualizar `scripts/verify-dashboard.mjs`**

Trocar `data-period` por `data-scale` e ajustar as contagens: ao abrir, `[data-bucket]` = `new Date().getDate()`; em `week`, = `(new Date().getDay()+6)%7+1`; em `year`, = `new Date().getMonth()+1`. Novos checks:
- ‹ na escala Mês: `#period-next` habilitado, `#period-label` com o mês anterior (`toLocaleDateString('pt-BR',{month:'long'})`, ignorando maiúsculas), `[data-bucket]` = dias daquele mês. Na abertura, `#period-next` fica `disabled`.
- `#period-nav` oculto em `all` e `custom`.
- Resumo: a soma dos tempos por sessão bate com `#all-total` (comparar `#summary-total` com `#all-total` no texto da duração). Em `#stats-folder` = `math`, só um `[data-stats-folder]`.
- Escala Ano, clicar na barra do mês anterior: `#summary-total` passa a mostrar o número de registros de `#records-description`.
- Os checks de barra/dia que usam `nth(28)`: antes, ir para `[data-scale="month"]` + `#period-prev` (mês completo) e usar `nth(27)`; recalcular o dia esperado a partir de `#period-label`/`data-day` em vez de `date(1)`.
- Overflow em 320/390/1024/1440 com `[data-scale="year"]` e com uma sessão-semente cujo `description` tem 120 caracteres sem espaço.

Em `scripts/verify-interface.mjs:95` e `verify-ritmo-ui.mjs:95`: `#distribution` → `#period-summary`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm start` (em outro terminal) e `npm run test:dashboard`
Expected: FAIL em `[data-scale=…]` não encontrado.

- [ ] **Step 3: Implementar em `dist/dashboard.js` e `dist/dashboard.css`**

- Estado: `filters = {scale:'month', anchor:localDayKey(), folderId:''}` e `expanded = new Set()`; `expanded`, `selected` e `limit` são zerados ao trocar escala/anchor/sessão. *Limpar filtros* aparece quando `scale !== 'month'`, o anchor não está no mês atual, há sessão ou há `selected`.
- `#period-label`: semana → `spanLabel(from, unitEnd)`; mês → `"Novembro de 2026"` (inicial maiúscula); ano → `"2026"`. Em all/custom, a linha `#stats-range-label` continua como hoje.
- Texto de comparação: período completo → `vs. outubro` / `vs. semana anterior` / `vs. 2025`; partial → `vs. ${spanLabel(previous.from, previous.to)}`. Mantém sinal, classes `delta-*` e tooltip.
- `#trend-granularity`: `bucketUnit==='month'` → `Por mês`; datas do eixo continuam como estão.
- Resumo: `summarize(selectedRecords(), folders)`. Re-renderizar em `render()` **e** em `renderRecords()`, para que a seleção de barra/dia atualize o resumo. Estado vazio: `<p class="chart-empty">Os estudos deste recorte aparecerão aqui.</p>`.
- Layout: `.analytics-main-grid` com só `.evolution-panel` (uma coluna). `#period-summary` fica entre `.analytics-kpis` e `.analytics-main-grid`. Nomes longos usam `overflow-wrap:anywhere`.
- Atualizar o 2º parágrafo de `.analytics-method` para: períodos em andamento são comparados com os mesmos dias do período anterior; períodos completos, com o período anterior inteiro; Personalizado, com a mesma quantidade de dias imediatamente antes.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test && npm run check && npm run test:ui && npm run test:dashboard`
Expected: tudo PASS, sem `pageerror`. Abrir as capturas em `artifacts/stats/` (1440 e 390) e conferir que o resumo está no topo e os painéis removidos sumiram.

- [ ] **Step 5: Commit**

```bash
git add dist/dashboard.js dist/dashboard.css scripts/verify-dashboard.mjs scripts/verify-interface.mjs verify-ritmo-ui.mjs artifacts/stats
git commit -m "Reorganiza estatísticas com períodos do calendário e resumo do período"
```
