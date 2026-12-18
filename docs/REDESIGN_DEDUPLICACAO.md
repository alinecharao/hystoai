# Redesign — deduplicação

As rotas de conversa por personagem e por história continuam disponíveis,
com seus carregadores, redirecionamentos, permissões e procedimentos SQL
específicos. A interface fica em `src/components/chat-window.tsx` e a geração
em `src/lib/server/chat-handlers.ts`. Os filtros e identificadores de história
são explícitos. As diferenças existentes entre os prompts foram preservadas.

O catálogo e a barra de conversas usam a mesma consulta de atividade recente
por conta e conjunto de personagens, em `src/lib/recent-characters.ts`.
Os retratos padrão são resolvidos em `src/lib/character-portraits.ts`.

## Histórico SQL

As migrações existentes de Supabase e Drizzle não foram alteradas, renomeadas
ou excluídas. Elas fazem parte de trilhas históricas distintas e sua remoção
pode impedir a reconstrução de uma instalação. A definição da trilha oficial
para instalações futuras e a validação de equivalência e pré-requisitos ficam
na revisão de instalação e migrações, separada da deduplicação TypeScript.
