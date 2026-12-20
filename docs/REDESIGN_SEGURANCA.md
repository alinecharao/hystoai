# Etapa 5 — revisão e reforço da segurança (redesign)

Escopo: revisão estática de autenticação, rotas, APIs, armazenamento, acesso ao banco,
credenciais, respostas de IA, logs e isolamento de conta. Alterações exclusivamente em
redesign; nenhuma consulta ao banco real ou chamada a um provedor de IA.

## Evidências e correções

| Gravidade | Achado antes da correção | Correção e caminho |
|---|---|---|
| Alta | Buckets de fotos públicos e leitura de retratos de outros usuários por política ampla; foto de personagem assinada por dez anos. | `supabase/migrations/20261221_security_hardening.sql`: buckets privados, política de leitura por pasta do proprietário, limite de 5 MB e MIME permitido. `src/lib/private-portraits.ts`, formulários, catálogo, chat e rail: referências de arquivo e assinatura de cinco minutos; URLs históricas do backend atual são interpretadas sem reutilizar o token antigo. |
| Alta | Cache de personagens e detalhe sem conta na chave; sessão alterada em outra aba não limpava a interface. | `src/lib/characters.ts`, rotas autenticadas e `route.tsx`: chaves por conta, filtro de proprietário/preset, cancelamento e limpeza de cache, bloqueio da tela e redirecionamento quando a sessão muda. A edição de presets de outro proprietário é bloqueada também na interface. RLS existente permanece a autoridade. |
| Alta | API lia JSON inteiro antes de validar tamanho; o parser de Authorization aceitava valores sem Bearer. | `src/lib/server/request-security.ts`, quatro rotas de API e `chat-handlers.ts`: leitura limitada por bytes, inclusive sem Content-Length ou com valor falso; Bearer estrito, JSON e configuração verificados. Limites 400 KB para chat (50.000 caracteres de texto continuam), 16 KB para exclusão, memória e imagem. |
| Alta | Geração de chat e memória sem limites duráveis por conta; throttle de memória apenas por processo e história. | `reserve_ai_request`: 120 solicitações de chat e 12 de memória manual por hora UTC/conta, contador transacional e tabela inacessível ao cliente. Falha fechada antes de gravar nova mensagem ou chamar modelo. Não é limite de faturamento: cada solicitação pode envolver fallback e contas múltiplas ainda precisam de proteção global. |
| Alta | Cota global visual podia ser consumida por RPC diretamente de sessões comuns. | RPC original revogado para usuários; `reserve_visual_generation_for_user` executável apenas pela role de serviço após validação de sessão, personagem e mensagem. Geração visual permanece desativada por padrão, passa a exigir credencial de serviço no servidor. |
| Média | Falhas de provedor/banco/log global registravam objetos e textos brutos, risco de conteúdo privado e detalhes internos. | Rotas devolvem mensagens públicas, logs categóricos, global de erro removido, telemetria de boundary sem texto/stack/URL brutos. Não é garantia sobre logs do serviço externo. |
| Média | Respostas dinâmicas sem política uniforme de cache e framing; Markdown de narrativa podia disparar carregamento de mídia externa. | `src/server.ts`, `request-security.ts`, `ai-elements/message.tsx`: no-store, no-referrer, nosniff, bloqueio de objetos e frames não confiáveis, exceção de preview Lovable, HTML e imagens remotas de narrativa desativados; links explícitos http/https continuam disponíveis. |
| Média | Arquivo .env versionado contém somente identificadores/URL e chave publicável; build não bloqueava substituição acidental por credencial privilegiada. | `scripts/check-public-env.mjs` verifica configuração pública durante o build; teste proposital com chave de serviço fictícia rejeitado. Nenhuma chave privada encontrada no .env atual; não se revoga a chave publicável só por estar versionada. |

Outros pontos conferidos: rotas privadas com getUser, RLS de histórias/mensagens, donos de notas e versões, funções security definer com search_path vazio e permissões explícitas nas migrações recentes, restauração por cópias, idempotência e isolamento. Não executar migrações sobre produção sem homologação.

## Testes

- 152 testes Vitest em 35 arquivos; TypeScript com noUnusedLocals/noUnusedParameters e build de produção concluídos.
- Banco PostgreSQL descartável: fixture legada anterior, instalação canônica limpa, testes de restauração/memória, isolamento, permissões por pasta e leitura anônima negada, quotas por usuário, execução visual exclusiva do servidor e prevenção de replay. Teste SQL não substitui a validação do serviço de Storage e URLs reais.
- Bundle de cliente inspecionado: sem os identificadores SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY e reserve_visual_generation_for_user.
- Sem chamadas externas de IA ou banco de produção, sem scan remoto de CVEs e sem teste de intrusão em ambiente publicado.

## Homologação obrigatória

1. Instalar a migração `20261221_security_hardening.sql` depois das anteriores no banco de teste. Não ativar código novo sem migração: chat/memória retornam indisponibilidade deliberadamente se a RPC de quota faltar.
2. Conferir acesso e renderização de fotos existentes, inclusive URLs de backend antigo/presets. A mudança de bucket não invalida links assinados anteriormente (alguns podem ter duração de dez anos); revogação exige estratégia de rotação/movimentação de objetos e validação de links no Storage real. Não excluir ou mover mídia nesta etapa. Links HTTPS externos deliberados permanecem possíveis e podem expor IP ao servidor de imagens; recomendação é upload privado.
3. Validar login, refresh, troca de conta em abas, Google OAuth e preview de Lovable no ambiente real; nenhum token de produção foi usado nesta bateria. Validar os cabeçalhos reais no proxy/CDN.
4. Criptografia de aplicação, estratégia de chaves, backups de mídia, MFA/controle de cadastro, rate limiting por IP/global de custo, auditoria atualizada de dependências/CVEs e pentest são pendências. Não existe declaração de E2EE ou de segurança absoluta.
