# DraftLab MCP

Servidor MCP remoto e stateless para conectar uma IA compatível com MCP ao catálogo/exportador Roblox do DraftLab. Ele não lê nem grava os projetos privados do navegador: a IA envia uma descrição JSON a cada chamada e recebe RBXMX de volta. Nenhum projeto ou chave de modelo é armazenado pelo servidor.

## Ferramentas MCP

- `draftlab_class_catalog`: lista classes UI Roblox suportadas.
- `draftlab_project_schema`: apresenta formato, limites e exemplo.
- `draftlab_export_rbxmx`: valida o JSON e retorna um `.rbxmx` para importar no Roblox Studio.

O endpoint Vercel é `/api/mcp` e usa Streamable HTTP. Em produção, o handler falha fechado com HTTP 503 até `MCP_BEARER_TOKEN` ser configurado. Depois que a variável existe, toda chamada MCP exige `Authorization: Bearer <token>` (comparação em tempo constante); requisições OPTIONS para preflight CORS não precisam de token. Além de aceitar o Bearer manual em clientes compatíveis, o servidor implementa OAuth 2.0 Authorization Code com PKCE S256 para clientes que iniciam login OAuth. Em desenvolvimento local, a autorização é opcional se não houver variável definida.

## Conectar um cliente MCP

Crie um segredo aleatório forte (pelo menos 32 bytes) e salve-o como variável de ambiente Vercel `MCP_BEARER_TOKEN` no ambiente Production (e Preview somente se for usar os previews). Nunca coloque o token no Git, no bundle da interface, em logs ou em parâmetros de URL. Configure o cliente MCP remoto para `https://draftlab-mcp.vercel.app/api/mcp`. Clientes com suporte a Bearer podem enviar diretamente `Authorization: Bearer <token>`. Clientes OAuth podem descobrir os metadados no endpoint protegido e concluir o fluxo usando os endpoints OAuth do mesmo domínio. A página de autorização valida a chave no servidor; o segredo não é incluído na configuração do cliente, no APK ou na resposta OAuth.

### Conectar Claude, ChatGPT ou outro cliente MCP

No app DraftLab, abra **IA** para copiar o endpoint oficial `https://draftlab-mcp.vercel.app/api/mcp`. No Claude, adicione esse endpoint como servidor MCP remoto via Streamable HTTP e inicie o login OAuth apresentado pelo próprio Claude. Na página de autorização do DraftLab, confirme a conexão com o segredo `MCP_BEARER_TOKEN` mantido nas variáveis Vercel; não o cole em uma conversa com Claude nem em uma interface pública do DraftLab. Para clientes que aceitam Bearer manual, configure esse valor como header `Authorization: Bearer`. O DraftLab nunca publica nem embute o segredo no APK.

As ferramentas são acessadas pelo cliente de IA externo e não pelo chat interno do DraftLab. A integração fornece catálogo de classes Roblox, formato de projeto e exportação RBXMX.

As ferramentas só transformam o conteúdo JSON enviado pelo cliente e não leem/gravam projetos, contas ou dados persistentes. Mesmo assim, o conteúdo submetido passa pelo provedor de hospedagem; não envie dados confidenciais sem avaliar a política de retenção do provedor.

## Desenvolvimento e teste

```sh
npm install
npm test
```

O diretório `mcp/` é a raiz do projeto Vercel, configurado como Next.js para que Vercel reconheça a primeira implantação; o endpoint MCP fica em `pages/api/mcp.js`. A interface web local do DraftLab usa `mobile/index.html` e permanece independente deste serviço.
