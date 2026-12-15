# Sessões/Matérias, lixeira em modal e dia do registro — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lixeira vira modal com restaurar/excluir para sempre; abas renomeadas (Histórico→Sessões, Sessões→Matérias); nova frase; estudo que vira o dia pode ser guardado no dia de início ou de término.

**Architecture:** Site estático em `dist/` (módulos ES nativos, sem build). Novo campo opcional `day` no registro, resolvido por `recordDay()` em `core.js`, consumido por histórico, totais e `analytics.js`. Lixeira reaproveita o padrão `<dialog>` já usado em `#modal`, num segundo dialog `#trash-dialog`.

**Tech Stack:** HTML/CSS/JS puro; testes `node --test`; testes de interface com jsdom (fora do repo).

**Spec:** `docs/superpowers/specs/2026-12-15-sessoes-materias-lixeira-dia-design.md`

## Global Constraints

- Sem dependências em execução; chave `ritmo.study.v1` e nomes internos (`folders`, `sessions`, `historico.html`, `pastas.html`) inalterados.
- Retenção da lixeira continua 15 dias.
- Frase exata: `Com foco e determinação, não há objetivo que não possa ser alcançado.`
- Navegação: `Cronômetro`, `Sessões` (historico.html), `Matérias` (pastas.html), `Estatísticas`.
- `day` só é gravado quando difere do dia local de início; formato `AAAA-MM-DD`.
- Testes de UI: `npm i --prefix "$SCRATCH/jsdom" jsdom` e rodar com `RITMO_JSDOM_MODULE="$SCRATCH/jsdom/node_modules/jsdom"` (jsdom não entra no repo).

## Review Focus

- Estudo que atravessa duas meias-noites (ex.: 40h): o modal oferece só início e término, sem quebrar. → teste na Task 2.
- Registro antigo sem `day` e estado com `day` inválido (`"2026-13-40"`, número): antigo continua válido; inválido é rejeitado por `validState`. → Task 1.
- Editar um registro com `day` que deixa de atravessar a meia-noite: `day` é removido. → Task 2.
- Restaurar da lixeira um registro com `day`: o campo é preservado (structuredClone já cobre; teste na Task 3).
- Fechar o modal de escolha de dia sem confirmar (Escape/Cancelar): o cronômetro continua ativo, nada é salvo. → Task 2.

---

### Task 1: `recordDay` e validação

**Files:**
- Modify: `dist/core.js`, `dist/analytics.js`, `dist/app.js` (filtro do histórico), `dist/dashboard.js` (data na tabela)
- Test: `core.test.js`, `analytics.test.js`

**Interfaces:**
- Produces: `recordDay(record): string` em `core.js` → `record.day` se válido, senão dia local de `startedAt` (`AAAA-MM-DD`). `localKey(date: Date): string` interno ao core (mesma saída de `analytics.localDayKey`). `validDay(value): boolean` exportado.

- [ ] **Step 1: testes que falham** (em `core.test.js`)
  - `recordDay({startedAt: new Date(2026,11,14,23).toISOString()})` === `'2026-12-14'`; com `day:'2026-12-15'` === `'2026-12-15'`.
  - `periodTotals` com registro iniciado 14/12 23h, `day:'2026-12-15'`, `now = new Date(2026,11,15,12)` → `today` inclui a duração.
  - `validState` aceita registro sem `day` e com `day:'2026-12-15'`; rejeita `day:'2026-13-40'` e `day:5`.
  - Em `analytics.test.js`: `analyze` com esse registro e filtro custom `from=to='2026-12-15'` conta a duração; com `'2026-12-14'` não conta.
- [ ] **Step 2:** `npm test` → FAIL (`recordDay` não exportado).
- [ ] **Step 3:** implementar `recordDay`, `validDay` (regex + data real), usar em `validRecord`, `periodTotals` (comparar a chave do dia com hoje/semana), `analyze` (`day: parseDay(recordDay(s))` — usar o `ordinal` a partir da chave), coluna data local do CSV, `renderHistory` em `app.js` e data exibida em `dashboard.js:71`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** commit `Adiciona dia do registro (recordDay)`.

### Task 2: Escolha do dia ao encerrar e na edição

**Files:**
- Modify: `dist/app.js`
- Test: `scripts/verify-interface.mjs`

**Interfaces:**
- Consumes: `recordDay`, `localKey` via `analytics.localDayKey`.
- Produces: helper `dayChoice(startIso, endMs): [string,string] | null` em `app.js` (null se mesmo dia).

- [ ] **Step 1: testes de UI que falham**
  - `encerrar após virar o dia pergunta o dia e grava a escolha`: `active.startedAt` = ontem 23:00 local, `runningSince` tal que agora seja hoje 01:00; clicar `#finish-timer` → `#modal` aberto com radios `name="record-day"` (2 opções, 1ª marcada = início); marcar a 2ª e `submit` → `sessions[0].day` === hoje, `active` null. Repetir aceitando o padrão → `day` ausente.
  - `cancelar escolha mantém cronômetro`: abre, `#cancel-modal` click → `active` presente, 0 sessões.
  - `estudo de 40h oferece só início e término`: 2 radios.
  - `editar registro que deixa de atravessar a meia-noite remove day`.
- [ ] **Step 2:** rodar `npm run test:ui` (com env do jsdom) → FAIL.
- [ ] **Step 3:** em `#finish-timer`: extrair o salvamento para `saveActive(day)`; se `dayChoice` não for null, abrir `modal('Em qual dia guardar?', <p>Este estudo começou em DD/MM e terminou em DD/MM.</p> + 2 radios, () => saveActive(...), 'Salvar')`. No modal de edição, adicionar o fieldset `record-day` quando início+duração atravessa a meia-noite (recalcular em `input` de data/duração); ao salvar, gravar `day` ou `delete`.
- [ ] **Step 4:** `npm run test:ui` → PASS; `npm test` → PASS.
- [ ] **Step 5:** commit `Permite escolher o dia de estudos que viram a meia-noite`.

### Task 3: Lixeira em modal com exclusão definitiva

**Files:**
- Modify: `dist/trash.js`, `dist/views.js` (substituir `#trash-panel` por `<dialog id="trash-dialog">`), `dist/app.js`, `dist/style.css`
- Test: `features.test.js`, `scripts/verify-interface.mjs`

**Interfaces:**
- Produces: `purgeItem(state, id): boolean` em `trash.js` (remove da lixeira; false se não existir).

- [ ] **Step 1: testes que falham**
  - `features.test.js`: `purgeItem` remove só o item indicado, retorna false para id desconhecido; `restoreItem` preserva `day`.
  - UI: clicar `#toggle-trash` abre `#trash-dialog` (`open` true, `aria-expanded="true"`); cada item tem `[data-restore]` e `[data-purge]`; `[data-purge]` → confirmação em `#modal` com botão `Excluir para sempre`; `submit` → `state().trash` sem o item; `#close-trash` fecha e foco volta a `#toggle-trash`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar. Markup do dialog: cabeçalho `Lixeira` + `O que você exclui fica aqui por 15 dias.` + botão `#close-trash` (ícone close), `#trash-list`, `#empty-trash`. Item: nome, detalhe (`Matéria · N registros` ou `assunto · duração · data`), `excluído em 15 de dez. · expira em N dias`, botões `Restaurar` (secondary) e `Excluir para sempre` (`text-button danger`). CSS: `max-width: 640px`, lista com `max-height: min(70vh, 640px); overflow:auto`, `::backdrop` com `backdrop-filter: blur(4px)`; no ≤600px botões quebram abaixo do texto. Clique no backdrop fecha (`e.target === dialog`). Abrir `#modal` de confirmação por cima do dialog da lixeira e reabrir/reenderizar a lista ao concluir.
- [ ] **Step 4:** testes → PASS.
- [ ] **Step 5:** commit `Transforma a lixeira em modal com exclusão definitiva`.

### Task 4: Vocabulário Sessões/Matérias e nova frase

**Files:**
- Modify: `dist/views.js`, `dist/app.js`, `dist/dashboard.js`, `dist/*.html` (títulos/descrições), `README.md`
- Test: `scripts/verify-interface.mjs`

- [ ] **Step 1: testes que falham**: rótulos de `nav a` = `['Cronômetro','Sessões','Matérias','Estatísticas']` (texto sem numeração); `.timer-intro p` = frase exata; `label[for=timer-folder]` = `Matéria`; `#history-filter` primeira opção `Todas as matérias`. Atualizar o teste existente que procura `/Encerre a sessão/` para `/Encerre o estudo/`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** trocar textos: `pages.history.label='Sessões'`, `pages.folders.label='Matérias'`; h1 do histórico `Suas sessões`; h1 de pastas `Suas matérias`; botão `Nova matéria`; modais `Nova matéria`/`Editar matéria`/`Nome da matéria`/`Ícone da matéria`/`Cor da matéria`/`Excluir esta matéria…`/`Mover matéria para a lixeira?`; erros `Digite um nome para a matéria.`/`Já existe uma matéria com esse nome.`/`Encerre o estudo em andamento antes de excluí-la.`; toasts e estados vazios (`Nenhum registro nesta matéria.`, `Encerre o estudo atual para escolher outra matéria.`, `Nenhuma matéria criada`, `Criar minha primeira matéria`); filtros `Matéria` / `Todas as matérias` (histórico e estatísticas); lixeira `Matéria · N registros`; aria-labels `Editar matéria X`. Revisar com `grep -n -i "sess"` em `dist/` e decidir caso a caso pelo sentido. Atualizar README (seção Páginas).
- [ ] **Step 4:** `npm test`, `npm run test:ui`, `npm run check` → PASS.
- [ ] **Step 5:** commit `Renomeia abas para Sessões e Matérias e atualiza a frase do cronômetro`.

### Task 5: Verificação visual

- [ ] Subir `npm start`, abrir histórico com itens na lixeira em 1440px e 390px, claro e escuro (via `scripts/verify-browser.mjs` se rodar; senão Chrome). Conferir modal, rolagem e quebras. Corrigir e commitar se necessário.
