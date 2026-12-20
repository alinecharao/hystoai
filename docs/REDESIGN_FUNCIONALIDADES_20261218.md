# Etapa 4 — funcionalidades incompletas

## Implementadas na branch redesign (teste isolado)

- Importação de JSON v1/v2 na biblioteca de histórias independentes. O RPC autenticado cria uma nova história do mesmo personagem, remapeia todos os IDs, mantém os vínculos de resposta, alternativas e suas seleções, notas e checkpoint válido. A mesma solicitação, com conteúdo e título iguais, é idempotente. O arquivo fica na sessão da interface até confirmar; nenhum modelo é chamado. Limites declarados: 10 MB no navegador, 10.000 mensagens, 10.000 alternativas e 24 notas. Datas de mensagens são preservadas salvo ajustes de microssegundos para ordenar empates; IDs e correlações importados são novos, não são sobrescritas. A exportação original é a referência dos identificadores antigos. Não é um backup integral da conta: personagens, personas, mídias, configurações, rascunhos e credenciais não são importados.
- Geração manual de resumo em histórias independentes, incluindo alternativa selecionada como origem. A API exige autenticação, propriedade, história ativa, uma última resposta persistida e confirmação explícita da pessoa no painel. O RPC compara as últimas 36 mensagens e IDs das alternativas selecionadas sob a trava da história. Mudanças invalidam a gravação; trocar uma versão invalida o checkpoint derivado. O painel e o exportador verificam a proveniência. Resumo parcial tem aviso; notas manuais permanecem sem custo de IA.
- No modo legado permanece a restrição do RPC antigo para resumo cuja última resposta seja alternativa. Não alterar os contratos e campos históricos do banco de produção implicitamente.

## Integração e validação
Migração aditiva `20261218_story_restore_and_memory.sql`: requer etapas de isolamento 1/2 e correção de exclusão. Não habilita o cutover, não altera dados antigos por conta própria e não executa chamadas de IA. A instalação limpa e o workflow de PostgreSQL incluem a migração e os casos de restauração, isolamento, rejeição atômica, idempotência e mudança de versões. Nenhuma migração foi executada no banco real, nenhum deploy ou alteração na main.

## Pendências deliberadamente não ativadas
- Vídeo: provedor, orçamento, fila assíncrona, armazenamento e falhas/cancelamentos exigem escolha de infraestrutura e teste faturável autorizado.
- Imagens: geração existente permanece opt-in/desativada por padrão. Galeria persistente e arquivos privados exigem política de privacidade, decisão de retenção/armazenamento e integração externa.
- Criptografia de aplicação: ainda preparatória; não ativar sem gateway completo, estratégia de chave/backup, migração e verificação de recuperação. Não declarar E2EE.
- Multi-histórias: código preparado, ativação coordenada de flags e migrações em ambiente real ainda depende de homologação.
- Backup da conta inteira, personas/configurações, avaliação de modelos de IA e PWA/mobile: fora da restauração de história; requerem implementação/validação específica.

Nenhum serviço novo contratado e nenhum crédito de IA gasto nos testes.

## Complemento de 20/12 — pendências resolvidas no código

- Memória do modo legado: a migração aditiva `20261220_legacy_memory_and_account_backup.sql` introduz a gravação transacional do snapshot com as versões selecionadas. A troca da versão invalida a memória derivada, não as notas manuais. O wrapper não permite retomar escrita legada após revogação de permissões no cutover.
- Perfil: exportação JSON textual da conta, incluindo personagens, personas, histórias, alternativas, notas e checkpoints válidos. A restauração cria cópias de personagens/personas/histórias, remapeia os vínculos e deixa os originais intactos. Repetir a mesma solicitação não duplica cópias; preservar persona padrão e preferências existentes. Limite de restauração: 10 MB na interface, 500 itens por categoria e limites anteriores por história. Arquivos maiores podem ser exportados, mas não restaurados pela interface. Fotos, mídia, credenciais e envios com confirmação pendente não fazem parte do arquivo. Preferências/rascunhos são apenas os presentes neste navegador; não são sincronizados entre dispositivos automaticamente. A restauração exige modo de histórias independentes habilitado.
- Chat: preferências e rascunhos separados por conta e conversa; armazenamento indisponível tem fallback em memória durante a sessão. Se o envio falhar, mantém cópia com UUID original até conferir o registro do servidor, permite repetir com o mesmo UUID ou descartar a cópia local. Sem cache offline de conteúdo privado via service worker. Validação real em dispositivos e instalação PWA ainda não realizadas.
- Validação isolada: 144 testes Vitest em 32 arquivos, TypeScript sem erros inclusive noUnusedLocals/noUnusedParameters, build de produção e verificações PostgreSQL sintéticas com instalação limpa, backup/restauração, idempotência, rollback, isolamento e revogação de acesso legado. Não executa chamadas pagas; não aplica migrações reais.
- Continua necessário homologar as migrações e flags no ambiente de teste antes de produção. Criptografia/gateway/chaves, geração e armazenamento persistente de mídias, vídeo e teste comparativo dos modelos reais permanecem fora da ativação.
