# Etapa 6 — desempenho e estabilidade (redesign)

Escopo: otimizar as leituras e a renderização sem alterar a narrativa, o modelo de IA,
o layout visual ou o banco de produção. Medições locais de build e consultas; não são
medidas de latência do site publicado.

| Componente | Antes | Depois |
|---|---|---|
| Atividade recente de 100 personagens | 100 consultas individuais | 1 RPC, até 200 personagens por lote |
| Versões das mensagens recentes | Todos os textos alternativos | Contagem, texto selecionado e IDs da última resposta; demais textos sob demanda |
| Catálogo | Lista completa de detalhes e cartões | Campos de resumo, páginas de 200 registros e exibição progressiva de 24 cartões |
| Navegação | Dois rails montados e invalidação geral de queries por mudança de rota | Um rail por viewport, cache com invalidação específica |
| Streaming | Atualizações sem throttle e trabalho repetido de busca/ordenação | Throttle de 50 ms, mapas por ID, ordinais lineares, bolhas memoizadas |
| Retratos padrão (4) | 394.098 bytes (JPG) | 263.058 bytes (WebP), redução de 33,25%; dimensões 768×1024 mantidas |
| Chunk principal do chat | ~940 KB (~286 KB gzip) | ~483 KB (~145 KB gzip), código e fórmulas carregados sob demanda |

Caminhos: `src/lib/recent-characters.ts`, `src/lib/characters.ts`,
`src/lib/chat-performance.ts`, `src/components/chat-window.tsx`,
`src/components/character-catalog.tsx`, `src/components/chat-rail.tsx`,
`src/components/ai-elements/message.tsx`, `src/routes/_authenticated/route.tsx`.
Os quatro JPGs padrão foram substituídos por WebP com compressão com perdas
(qualidade 86); retratos enviados pelos usuários não foram alterados.

## Banco e compatibilidade

A migração aditiva `20261222_performance_reads.sql` cria índices de atividade e
duas RPCs de leitura com direitos do invocador e escopo explícito do proprietário.
Sem alteração de linhas existentes. Se as RPCs ainda não existirem, o cliente
mantém o caminho anterior, com paginação e escopo por conta; erros de permissão
não são mascarados pelo fallback. Homologar a migração após as anteriores.

## Verificação

- Testes Vitest de batching, fallback, propagação de erros, índices e seleção de
  versões, comparação de snapshots, renderização de Markdown/código/fórmula.
- TypeScript e build de produção local.
- PostgreSQL descartável: instalações limpa e legada, smoke tests anteriores e
  novo smoke test de isolamento e projeção das versões.
- Chromium local com dados simulados: catálogo, consulta única de atividade,
  história normal e arquivada, versão selecionada, rascunhos separados e viewport
  de 390 px sem overflow horizontal.

Limites: não foi medido o desempenho em dados de produção, rede real, dispositivo
físico ou provedor de IA. Os ganhos de tamanho referem-se aos arquivos indicados,
não ao tempo total de carregamento. Não houve deploy nem aplicação da migração
no banco real nesta etapa.
