# Redesign visual (branch `new-visual`)

Alterações só de apresentação. Nenhuma regra de ciclo, sessão, sincronização offline, schema ou migração foi modificada.

## O que mudou

- **Tema escuro**: fundo `#0f1017`, superfícies `#181a24` e bordas `#2a2c3b`, com mais separação entre fundo e cards. Índigo mais vivo (`91 94 232`) e textos secundários mais legíveis. O fundo do tema claro foi mantido.
- **Cor por matéria** (`src/lib/discipline-color.ts`): cada matéria recebe uma cor fixa, com um tom para o tema claro e outro para o escuro. As classes `.sf-disc`, `.sf-disc-dot`, `.sf-disc-tag` e `.sf-disc-badge` ficam em `globals.css`. A cor é usada no painel, no mapa e na sequência do ciclo, no histórico e na tela de estudo.
- **Painel**:
  - O card do próximo estudo ficou sem a borda lateral e sem o degradê.
  - Nova trilha do ciclo, com as posições da volta coloridas por matéria. "Concluída" vem das conclusões da programação, quando ela existe.
  - A semana virou barras por dia, em vez de bolinhas.
  - Atividade recente e desempenho usam a cor da matéria.
- **Menu lateral**:
  - O item ativo agora usa um fundo suave.
  - Nova contagem regressiva para a prova, exibida só quando o guia tem data da prova. O layout faz uma leitura simples, sem criar registros.
- **Ciclo**:
  - O mapa usa a cor da matéria. A posição atual ganha contorno, e a próxima, borda tracejada.
  - Cada linha da sequência mostra a cor da matéria.
- **Histórico**: cards sem borda lateral, com o ícone na cor da matéria.
- **Correções**:
  - "1 dia seguido" (antes: "1 dias seguidos").
  - Classe `text-ink` definida no Tailwind (o `StatCard` usava uma cor inexistente).

## Testes visuais

`e2e/stitch-palette.spec.ts` e `e2e/visual-fidelity.spec.ts` comparam cores exatas do tema escuro antigo. Elas já divergiam da `main` antes desta branch. Atualize os valores esperados se a nova paleta for aprovada.

## Segunda rodada (branch `visual-verde`)

- **Cor da marca verde-esmeralda no lugar do índigo.** Claro: `4 120 87` (#047857). Escuro: `52 211 153` (#34d399), com `--on-primary` escuro para os botões continuarem legíveis.
- **Paleta das matérias sem roxo.** O violeta virou rosa-salmão, e o fúcsia virou areia.
- **Nova tela Semana (`/semana`), um planner só de leitura.** Mostra:
  - as sessões registradas em cada dia da semana;
  - o estudo atual no dia de hoje;
  - os próximos estudos do ciclo como sugestão para os dias seguintes, com N por dia, onde N é a meta diária dividida pelas questões por sessão.

  Nada é gravado: o ciclo e as metas não mudam. Ela aparece no menu lateral e em "Mais recursos". A barra do celular não mudou.
- **Para voltar:**
  - `visual-v1` guarda a primeira versão do redesign;
  - `visual-antigo` guarda o visual anterior a ele.

## Terceira rodada: Agora e Semana

Só apresentação e leitura. Nenhuma migração, e nada novo é gravado.

- **Agora:** faixa de dias clicável no topo, card do próximo estudo na cor da matéria, anel da volta com um arco por posição, fila das próximas posições, matérias mais fracas contra a meta e revisões vencidas com "Revisei".
- **Semana:** une o planner e o resumo em `/semana`, com as visões Semana, Dia, Lista e Resumo, mais o calendário do mês. `/semana/agenda` redireciona para lá.
- **Sugestões da semana** (`src/lib/week-plan.ts`): dias de folga não recebem estudo, e cada dia respeita o tempo da meta (`Metas`) além da meta de questões.
- **Desempenho:** Agora e Semana carregam a programação do ciclo uma vez, em vez de uma por consulta.
- **Menu:** contador de revisões vencidas. Fonte única (Plus Jakarta Sans).
