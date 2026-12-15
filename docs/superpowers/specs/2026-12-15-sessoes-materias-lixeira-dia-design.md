# Sessões/Matérias, lixeira em modal, frase e dia do registro

Data: 2026-12-15 · Status: aprovado

## Intenção

Quatro ajustes pedidos pelo usuário:

1. Lixeira do histórico como um painel pequeno (modal), no estilo da imagem de
   referência (`Lixeira/Screenshot 2026-12-15 141251.png`).
2. Vocabulário: a aba "Histórico" passa a se chamar "Sessões" e a aba "Sessões"
   passa a se chamar "Matérias".
3. Frase do cronômetro: "Com foco e determinação, não há objetivo que não possa
   ser alcançado".
4. Um estudo que começa num dia e termina no seguinte pode ser guardado no dia
   que o usuário escolher.

## Decisões

### 1. Lixeira em modal
- O botão "Lixeira" (com contador) continua no topo da página de Sessões. Ao
  clicar, ele abre um `<dialog>` modal centralizado, com fundo escurecido e
  desfocado, no visual Painel (cantos retos, filete de 2px, acento azul).
- Conteúdo: título "Lixeira", o texto "O que você exclui fica aqui por 15 dias.",
  o botão fechar (X) e uma lista com rolagem própria (altura máxima de cerca de
  80vh).
- Cada item mostra o nome, uma linha de detalhe (tipo · assunto/duração ·
  "excluído em 15 de dez." · expiração) e dois botões: **Restaurar**
  (secundário) e **Excluir para sempre** (texto vermelho).
- **Excluir para sempre** (novo; minha decisão, segue a referência) pede
  confirmação, pois não tem volta, e remove o item da lixeira.
- O modal fecha com X, Escape ou clique no fundo. Ao fechar, o foco volta ao
  botão "Lixeira". A seção larga que ficava inline deixa de existir.
- No celular, o modal ocupa quase a tela inteira e os botões quebram para baixo
  do texto.

### 2. Vocabulário
- Menu: 01 Cronômetro, 02 Sessões (`historico.html`), 03 Matérias
  (`pastas.html`), 04 Estatísticas. Os endereços não mudam.
- Todo texto visível em que "sessão" significa uma matéria passa a dizer
  "matéria", com o gênero feminino mantido: seletor do cronômetro, modais de
  criar, editar e excluir, filtros do histórico e das estatísticas, lixeira,
  toasts, estados vazios, aria-labels, título da página de Matérias e README.
- "Registro"/"estudo" continuam como estão. O título da página de histórico
  passa a ser "Suas sessões". O indicador do cabeçalho ("Sessão em andamento")
  já significa uma sessão de estudo e fica como está.
- A chave de armazenamento e os nomes internos (`folders`, `sessions`) não mudam.

### 3. Frase
Troca direta do texto em `views.js`.

### 4. Dia do registro
- Campo opcional novo no registro: `day: "AAAA-MM-DD"` (dia local).
  `recordDay(s) = s.day ?? diaLocal(startedAt)`. Registros antigos continuam
  válidos e se comportam como antes.
- Ao clicar em **Encerrar**: se o dia local de início for diferente do dia
  atual, um modal pergunta: "Este estudo começou em 14/12 e terminou em 15/12.
  Em qual dia guardar?", com as opções dia de início (marcada por padrão) e dia
  de término. Se não houver virada de dia, nada muda. Quando o estudo passa por
  mais de uma meia-noite, a escolha fica entre o dia de início e o de término.
- O registro guarda os horários reais (`startedAt`, `duration`), e `day` só é
  salvo quando difere do dia de início.
- Passam a usar `recordDay`: o filtro de data do histórico, os totais de
  hoje/semana (`periodTotals`), o agrupamento e o filtro de dias das
  estatísticas, e a coluna de data local do CSV. A ordenação continua por
  `startedAt`.
- Modal de edição: quando início + duração atravessam a meia-noite, aparece um
  seletor "Guardar no dia" com as mesmas duas opções. Caso contrário, `day` é
  removido.
- `validState` aceita `day` ausente ou como uma string `AAAA-MM-DD` válida.

## Abordagens consideradas (item 4)
- **Campo `day` separado (escolhida):** preserva os horários reais e muda pouco
  o código.
- Reescrever `startedAt` para o dia escolhido: falsifica o horário de início.
- Dividir o registro em dois na meia-noite: o usuário não pediu isso e o
  histórico ficaria duplicado.

## Fora do escopo
Mudar os endereços, a retenção de 15 dias e a chave de armazenamento.
