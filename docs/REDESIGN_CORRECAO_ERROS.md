# Redesign — correção de erros (2026-12-17)

Somente revisão de código e testes sintéticos; nenhuma migração ou mudança de configuração aplicada ao banco real. Não é uma autorização para o corte da API legada ou deploy.

- A API legada agora exige um único registro ativo legado por usuário/personagem; se coexistirem outras histórias, recusa o acesso em vez de agregar o histórico. Os endpoints e leituras da interface usam `story_id` explícito.
- A migração aditiva `20261217_story_isolation_deletion_integrity.sql` exige as etapas 1 e 2. Na exclusão de uma mensagem, as anotações ancoradas nela são reancoradas na primeira mensagem sobrevivente da mesma história e a referência à mensagem deletada é removida. A exclusão de uma conversa remove suas notas e memórias derivadas. Resumos derivados invalidados precisam ser reconstruídos, não reaproveitados. Se nenhuma mensagem sobrevive à exclusão individual, a anotação fica sem âncora visível até uma limpeza explícita; não é importada numa conversa nova.
- Recuperação de mensagem pendente utiliza o RPC de claim autenticado já exigido pela geração normal, independentemente dos antigos flags de rollout de recuperação/append. RPC indisponível, modo de chat inativo ou mensagem fora do estado pendente ainda bloqueiam a operação. Versões alternativas continuam protegidas pelos flags próprios.
- Para testar instalação vazia, use uma base descartável Supabase compatível, com `auth` e `storage`, e execute `psql -X -v ON_ERROR_STOP=1 -f supabase/verification/fresh_install.sql`. O manifesto ordena as migrações antigas, inclui a compatibilidade Drizzle necessária e não executa a etapa 3. Não use este manifesto para atualizar instalações existentes; os históricos de migração anteriores foram preservados.
- Os workflows da branch redesign executam validações de código e testes descartáveis do banco. Não fazem deploy.

Limites: sem teste contra contas reais, provedores de IA ou storage de produção. Privacidade dos retratos, políticas de orçamento, ativação efetiva de criptografia e demais funcionalidades incompletas não foram alteradas.
