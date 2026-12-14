# DraftLab MCP

Servidor MCP remoto em Streamable HTTP para usar ferramentas do DraftLab em clientes de IA compatíveis. O acesso aos projetos do editor exige compartilhamento explícito pelo usuário: projetos não são descobertos nem enviados até a pessoa abrir o painel MCP e permitir o compartilhamento. Como projetos do editor vivem no armazenamento local do navegador, o servidor não os consegue ler diretamente; a interface do DraftLab faz a ponte autenticada quando está aberta.

## Ferramentas MCP

- `draftlab_class_catalog`: lista classes UI Roblox suportadas.
- `draftlab_project_schema`: descreve apenas o formato de exportação RBXMX (`className`, `properties`, `children`); não é o JSON do editor.
- `draftlab_editor_project_schema`: descreve o formato nativo do editor (`id`, `type`, geometria e propriedades DraftLab) e traz exemplos válidos de `shape`, `frame`, `rect`, `ellipse`, `text`, `image` e `art`.
- `draftlab_export_rbxmx`: valida JSON de UI Roblox e retorna um `.rbxmx` para importar no Roblox Studio.
- `draftlab_editor_projects`: lista apenas os projetos compartilhados com a chave pessoal MCP autenticada, incluindo última batida de polling (intervalo de 2,5 s), último ack e estado de sincronização.
- `draftlab_editor_read_project`: lê o projeto compartilhado e informa revisão, presença recente do editor, horário do último polling e ack, intervalo de polling de 2,5 s, última sincronização/aplicação, idade da fila pendente e último erro reportado.
- `draftlab_editor_replace_project`: exige a revisão lida, valida o formato nativo e enfileira a edição. O DraftLab aplica e salva no armazenamento local quando o projeto está aberto e o app pode sincronizar.

Edits são enfileirados no Supabase até a interface os confirmar. Não é possível editar o armazenamento local enquanto o DraftLab está fechado; quando o projeto for aberto novamente, a ponte busca a alteração, salva localmente e confirma sua aplicação. Há limite de 900 KB e até 1.000 elementos; campos, tipos, IDs, hierarquia e imagens são validados antes da escrita. Cada edição exige a revisão obtida na leitura e falha com conflito se o projeto mudou desde então, evitando sobrescrever alterações recentes. Edição pendente bloqueia uma segunda solicitação até o app sincronizar. O usuário pode interromper o compartilhamento no painel MCP, que apaga a cópia remota.

## Autenticação, dados e privacidade

O endpoint MCP é `/api/mcp`. Em produção, o handler falha fechado com HTTP 503 até `MCP_BEARER_TOKEN` estar configurado. Essa chave administrativa fica exclusivamente no servidor e também assina tokens OAuth; ela não concede acesso a projetos. Cada usuário usa uma chave pessoal individual revogável, ou OAuth vinculado a essa chave. A chave pessoal é validada antes de cada chamada e somente seu hash SHA-256 é usado para associar os projetos.

O usuário escolhe o projeto e confirma o compartilhamento no painel MCP. O projeto e as edições pendentes são armazenados no Supabase `DraftLab MCP` para que o servidor remoto e o navegador consigam sincronizar. O banco associa cada cópia a uma chave pessoal; a revogação da chave remove as cópias associadas, e o botão **Parar compartilhamento** remove o projeto individualmente. Os dados passam pelo provedor Supabase/Vercel e pelas ferramentas/cliente de IA usados pelo usuário; não compartilhe conteúdo confidencial sem avaliar as políticas desses serviços.

No app DraftLab, a pessoa pode criar uma chave individual, copiar, rotacionar ou revogar. O registro é aberto: qualquer pessoa pode gerar sua própria chave. Isso separa credenciais e permite revogação individual, mas não é um sistema de convites. A geração tem limite de cinco por IP a cada 24 horas e as chaves expiram após 365 dias. Supabase guarda hash, sufixo e metadados da chave, nunca o valor em texto puro.

A aplicação Vercel precisa das variáveis `MCP_BEARER_TOKEN`, `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. A chave publicável Supabase é usada pelo servidor para chamar funções RPC com `SECURITY DEFINER`; não use uma chave Supabase secreta/service-role no bundle do app.

### Conectar Claude, ChatGPT ou outro cliente MCP

No app DraftLab, abra o painel **MCP**, gere sua chave pessoal e copie `https://draftlab-mcp.vercel.app/api/mcp`. No Claude, adicione o endereço como servidor MCP remoto via Streamable HTTP, inicie o login OAuth e autorize com sua chave pessoal na página segura do DraftLab. Em clientes que aceitam Bearer manual, configure `Authorization: Bearer <sua chave pessoal>`. Não cole a chave em conversas. Depois de conectar, abra um projeto, entre no painel MCP e toque em **Permitir IA editar este projeto** para habilitar acesso a esse projeto. Para desconectar/remover seus dados, use **Parar compartilhamento** ou revogue a chave.

## Desenvolvimento, migração e testes

As migrations `supabase/migrations/20261210000000_mcp_editor_projects.sql`, `20261210010000_mcp_editor_revision_check.sql` e `20261214054101_mcp_editor_sync_diagnostics.sql` criam o armazenamento, as verificações de revisão e o diagnóstico de presença/fila. As três migrations estão aplicadas ao projeto Supabase DraftLab MCP; o código MCP atualizado depende de publicar esta versão. Para desenvolvimento local:

```sh
npm install
npm test
npm run build
```

O diretório `mcp/` é a raiz do projeto Vercel Next.js. A interface do editor continua em `mobile/index.html` e usa o armazenamento local do navegador; somente projetos explicitamente compartilhados são sincronizados ao Supabase.
