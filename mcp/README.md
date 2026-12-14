# DraftLab MCP

Servidor MCP remoto e stateless para conectar uma IA compatível com MCP ao catálogo/exportador Roblox do DraftLab. Ele não lê nem grava os projetos privados do navegador: a IA envia uma descrição JSON a cada chamada e recebe RBXMX de volta. Nenhum projeto ou chave de modelo é armazenado pelo servidor.

## Ferramentas MCP

- `draftlab_class_catalog`: lista classes UI Roblox suportadas.
- `draftlab_project_schema`: apresenta formato, limites e exemplo.
- `draftlab_export_rbxmx`: valida o JSON e retorna um `.rbxmx` para importar no Roblox Studio.

O endpoint Vercel é `/api/mcp` e usa Streamable HTTP. Em produção, o handler falha fechado com HTTP 503 até `MCP_BEARER_TOKEN` ser configurado. Depois que a variável existe, toda chamada POST exige `Authorization: Bearer <token>` (comparação em tempo constante); requisições OPTIONS para preflight CORS não precisam de token. Em desenvolvimento local, a autorização é opcional se não houver variável definida.

## Conectar um cliente MCP

Antes de publicar, crie um segredo aleatório forte (pelo menos 32 bytes) e salve-o como variável de ambiente Vercel `MCP_BEARER_TOKEN`, apenas para Production e Preview. Nunca coloque o token no Git, no bundle da interface, em logs ou em parâmetros de URL. Configure o cliente MCP remoto para a URL `https://<domínio-vercel>/api/mcp` e use a mesma credencial como header HTTP `Authorization: Bearer <token>`. Se o cliente não permitir headers de autorização personalizados, não desative a proteção: conecte-o a uma camada OAuth/gateway autenticado em vez de tornar o endpoint público. O servidor ainda não implementa OAuth.

### Conectar pela IA do DraftLab

No Editor, abra **IA** → **Conectar servidor MCP**, informe a URL HTTPS e o token Bearer, toque em **Conectar e testar** e habilite **Permitir que a IA use as ferramentas MCP nesta conversa**. A conexão usa Streamable HTTP direto do navegador e exige que o servidor MCP aceite CORS para o domínio do DraftLab e para o header `Authorization`. O token fica no armazenamento local do navegador. Ferramentas sem a anotação MCP `readOnlyHint: true` pedem confirmação antes da execução. A IA usa as ferramentas informativas durante a criação da interface; a ferramenta RBXMX fica disponível quando o pedido menciona exportação/arquivo.

As ferramentas só transformam o conteúdo JSON enviado pelo cliente e não leem/gravam projetos, contas ou dados persistentes. Mesmo assim, o conteúdo submetido passa pelo provedor de hospedagem; não envie dados confidenciais sem avaliar a política de retenção do provedor.

## Desenvolvimento e teste

```sh
npm install
npm test
```

O diretório `mcp/` é a raiz do projeto Vercel, configurado como Next.js para que Vercel reconheça a primeira implantação; o endpoint MCP fica em `pages/api/mcp.js`. A interface web local do DraftLab usa `mobile/index.html` e permanece independente deste serviço.
