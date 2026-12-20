# Etapa 7 — auditoria final e regressão integrada (20/12/2026)

Base revisada: árvore `94a3e386d24116a93fe3df38986caf9bb39851ac`, correspondente ao commit remoto `9359faf616da30343b720ba232e729bbb7b41700` da redesign. Comparação com a main `97aa412089b7f3987e0d49aa4aa9ae943af29f86`: 7 commits à frente, 0 atrás, 132 caminhos alterados antes desta etapa. Não houve merge, deploy, consulta à produção ou chamadas de IA externas.

## Verificação integrada

| Verificação | Resultado / evidência |
|---|---|
| Vitest | 161/161 testes, 36 arquivos, após ajustes desta etapa |
| TypeScript | `tsc --noEmit --noUnusedLocals --noUnusedParameters`: saída 0 |
| Build | `npm run build`: saída 0; alertas de configuração de bundling e fallback WASM não impeditivos |
| PostgreSQL 16.16 descartável | Fixture legada, preflight, cutover repetido sem RPC opcional, instalação canônica limpa; oito smoke tests SQL aprovados |
| Upgrade com registros | Terceiro banco com esquema completo anterior à etapa de backup/segurança/desempenho, personagem, persona e mensagem pré-existentes; aplicadas as três migrações aditivas e conferida retenção da mensagem e persona |
| Chromium com backend simulado, multi-histórias | Login, catálogo e uma RPC de atividade; arquivo de histórias, visualização de arquivadas, redirecionamento de história arquivada, versão selecionada, rascunhos separados, um rail em desktop/mobile, viewport 390 px sem overflow, validação da idade e liberação da prévia da persona |
| Chromium com backend simulado, legado | Chat por personagem, versão selecionada, Enter preservando quebra de linha, rascunhos isolados e bloqueio explícito da restauração de conta enquanto multi-histórias desativadas |
| ESLint em src | Saída 1: 3708 ocorrências de Prettier (formatação), 9 avisos de Fast Refresh; nenhum erro de regra funcional nem aviso de dependências de hooks restante. 107 arquivos têm mensagens. Não reformatados em massa. |
| Git | `git diff --check` sem erros; conferência da árvore de código e referência remota antes de registrar |

Os smoke tests SQL executados cobrem isolamento, exclusão, restauração, criptografia preparatória (não E2EE), quotas visuais, backup/memória, segurança e leituras de desempenho. As telas testadas usaram mocks, sem validar serviços externos reais. A fonte remota foi bloqueada intencionalmente nos testes do navegador. A suíte local usa as dependências já instaladas; não foi possível repetir o install Bun congelado nem confirmar os checks remotos (API de runs retornou erro de argumentos; status combinado vazio).

## Ajustes pontuais nesta etapa

- `src/routes/_authenticated/personas.tsx:47-55,124-126,181-184`: dependência do efeito de recarga estabilizada; URLs temporárias de fotos são revogadas ao trocar, cancelar, salvar ou desmontar. Teste Chromium comprovou revogação ao fechar o diálogo. A validação de idade (121 anos) continuou impedindo o envio.
- `src/components/CharacterForm.tsx:80`, `src/components/chat-window.tsx:294`, `src/routes/_authenticated/personas.tsx:143`: logs não imprimem objetos/descrições brutas de falha no carregamento de personas e limpeza de foto.

## Pendências e riscos residuais

| Gravidade | Evidência / limitação | Encaminhamento |
|---|---|---|
| Baixa (manutenibilidade) | ESLint/Prettier: 3708 apontamentos de formatação e 9 avisos Fast Refresh | Formatação em commit separado antes ou junto da reorganização visual; revisão do HMR. Não confundir com erro de execução. |
| Média (armazenamento) | `src/components/CharacterForm.tsx:60-99`: upload antes de salvar personagem; abandono ou falha de gravação pode deixar foto sem referência. Constatação estática, não reproduzida contra Storage real. | Adiar upload/limpeza transacional, testar com Storage de homologação. Não excluir objetos reais sem inventário. |
| Média (consistência) | `src/routes/_authenticated/personas.tsx:112-139`: alteração de persona padrão ocorre em duas requisições e compensação; índice único evita dois padrões, mas queda entre requisições pode deixar nenhum. Constatação estática. | Considerar RPC transacional de gravação e teste concorrente. |
| Alta (liberação de produção) | Migrações, permissões de Storage, autenticação/OAuth, flags de histórias independentes e quotas requerem homologação real | Seguir sequência dos relatórios anteriores; não promover a branch antes da validação. |
| Fora da implementação atual | Vídeo, galeria persistente de mídia, criptografia integral, sincronização offline/PWA, comparação real de modelos, segurança de infraestrutura | Decisões de produto e integrações; não são consideradas completas. |
| Validação externa | CVEs atuais, latência/custos reais, links antigos de Storage, checks GitHub Actions e testes em dispositivos físicos não comprovados | Validar em ambiente autorizado, sem usar chaves de produção ou gastar créditos nesta etapa. |

Conclusão: a branch passou na regressão local de build, tipagem, testes automatizados, SQL e cenários simulados de interface. A base pode seguir para planejamento visual sem necessidade de alterar a main; não constitui autorização para publicar ou afirmar que toda funcionalidade está livre de defeitos. Preservar os contratos de dados e os testes durante o redesign.
