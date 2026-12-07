# Edital Verticalizado

Em **Editais → Edital Verticalizado**, importe um edital e escolha o ciclo de qualquer guia da sua conta. Cada edital tem cadastro, data da prova, versão, arquivo original, conteúdo editável e ordem personalizada próprios. Para cadastrar uma retificação separadamente, importe outro edital. Os editais podem compartilhar o mesmo guia.

Abra uma disciplina e expanda a linha para conferir o trecho de origem, corrigir a hierarquia ou editar vínculos. Use **O que falta estudar?** para priorizar lacunas e registrar propostas de posição ou sessão. As propostas ficam no edital. A gestão do ciclo continua na tela de Ciclo.

## Importação

- PDF e DOCX até 4 MB. Para texto colado, até 240 mil caracteres. Um edital admite até 800 linhas verticalizadas.
- PDF usa a camada de texto de até 250 páginas. Páginas sem texto ou com erro aparecem nos avisos. O PDF de origem fica disponível para download.
- DOCX usa o texto de parágrafos e células do documento principal. O limite do XML descompactado é de 8 MB. A paginação do Word, imagens, cabeçalhos e notas de rodapé exigem conferência no original.
- Cabeçalhos de disciplinas, listas numeradas e separadores comuns orientam a hierarquia sugerida. Layouts em colunas, tabelas complexas e documentos digitalizados exigem revisão manual. A extração roda no servidor, sem OCR ou chamadas a IA e sem custo externo por documento.
- Pesos e questões são preenchidos quando a extração reconhece valores explícitos. Use os campos de disciplina ou de item para transcrever os demais valores publicados. Um valor de disciplina tem precedência sobre a soma dos itens naquela métrica.

## Comparação e métricas

No ciclo ponderado, cada posição elegível pode receber os assuntos ativos da sua disciplina. No programado, os vínculos usam os assuntos registrados por posição nas voltas da programação. Cada sugestão mostra a posição e o assunto associado.

O comparador considera equivalências de nomes cadastradas no código, correspondência normalizada e componentes de assuntos compostos. Similaridade ou contexto ambíguo geram **A confirmar**. Quando todas as partes de um item composto têm vínculo inequívoco, o item completo pode ficar **Coberto**. Cada item pode manter múltiplos vínculos. Uma posição pode participar de múltiplos itens. Uma mudança de guia só recalcula a comparação depois de salvar e limpa as decisões manuais do guia anterior para aquele edital.

- **Cobertura** divide os itens integralmente cobertos pelo total de itens. Itens parciais, ausentes e a confirmar aparecem em contagens próprias.
- **Progresso de estudo** divide pelo mesmo total os itens cobertos ou parciais com ao menos um registro de sessão de um assunto associado por vínculo confirmado ou inequívoco no guia comparado. O histórico de ambos os modos, ciclo e avulso, pode contribuir.
- **Aproveitamento** divide os acertos pelo total de questões registradas nos assuntos associados e estudados. Um assunto do ciclo entra na soma uma única vez, mesmo que apareça em várias posições ou em mais de um item. O painel exige questões registradas para apresentar esse percentual.
- A prioridade sugerida começa por ausentes, segue por parciais e pendentes, e termina por cobertos. Prioridades manuais prevalecem.

## Persistência e testes

Use Node.js 20.19 ou posterior para a leitura de PDF.

As migrações `20261207120000_vertical_syllabus` e `20261207123000_vertical_syllabus_importance` criam tabelas próprias e uma coluna de importância. A comparação consulta o ciclo, as voltas e as sessões. As rotas de edição escrevem nas tabelas de editais. Para reverter o esquema após exportar os editais, faça backup das duas tabelas e remova primeiro `VerticalSyllabusItem`, depois `VerticalSyllabus`, em uma migração compensatória.

O backup da conta inclui os registros e anexos dos editais. Arquivos são codificados em Base64 no JSON, somando ao limite existente de 10 MB para restauração.

```powershell
npm ci
npx prisma migrate deploy
npx prisma generate
npm run dev
npm run test:unit
```

Para executar o teste de navegador, aponte `DATABASE_URL` para um PostgreSQL descartável em `127.0.0.1` com banco chamado `studyflow_program_test`. Aplique as migrações, configure `NEXTAUTH_SECRET` e execute o teste abaixo.

```powershell
$env:VERTICAL_SYLLABUS_E2E = "true"
npm run test:e2e -- e2e/vertical-syllabus.spec.ts --project desktop --project mobile
```

## Arquivos da implementação

- Interface e navegação. `src/app/(app)/editais/page.tsx`, `src/app/(app)/editais/posicao/page.tsx`, `src/app/(app)/mais/page.tsx`, `src/components/app-shell.tsx`, `src/components/vertical-syllabus.tsx`, `src/components/vertical-syllabus-item.tsx` e `src/components/vertical-syllabus.module.css`.
- API e regras. `src/app/api/editais/route.ts`, `src/lib/vertical-syllabus.ts`, `src/lib/vertical-syllabus-import.ts`, `src/lib/vertical-syllabus-parser.ts` e `src/lib/vertical-syllabus-service.ts`.
- Banco e backup. `prisma/schema.prisma`, as duas migrações acima, `src/app/api/backup/route.ts`, `src/lib/backup.ts` e `docs/backup.md`.
- Dependências e empacotamento. `package.json`, `package-lock.json` e `next.config.mjs`.
- Testes. `tests/vertical-syllabus.test.ts`, `tests/vertical-syllabus-fixture.ts`, `tests/backup.test.ts`, `tests/programmed-cycle-19.integration.test.ts` e `e2e/vertical-syllabus.spec.ts`.
