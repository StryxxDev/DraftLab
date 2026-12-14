# DraftLab MCP

Servidor MCP remoto e stateless para conectar uma IA compatível com MCP ao catálogo/exportador Roblox do DraftLab. Ele não lê nem grava os projetos privados do navegador: a IA envia uma descrição JSON a cada chamada e recebe RBXMX de volta. Nenhum projeto ou chave de modelo é armazenado pelo servidor.

## Ferramentas MCP

- `draftlab_class_catalog`: lista classes UI Roblox suportadas.
- `draftlab_project_schema`: apresenta formato, limites e exemplo.
- `draftlab_export_rbxmx`: valida o JSON e retorna um `.rbxmx` para importar no Roblox Studio.

O endpoint Vercel é `/api/mcp` e usa Streamable HTTP. Como as ferramentas só transformam o conteúdo fornecido pelo cliente e não acessam dados de conta ou projetos, o endpoint não exige token por padrão. Não envie dados privados em projetos JSON para conectores públicos.

## Conectar um cliente MCP

Depois de implantar, adicione a URL pública `https://<domínio-vercel>/api/mcp` como servidor/conector MCP remoto no cliente de IA. Se o cliente pedir autorização OAuth, use uma opção de conexão sem autenticação para endpoints MCP públicos; este servidor ainda não implementa OAuth.

## Desenvolvimento e teste

```sh
npm install
npm test
```

O diretório `mcp/` é a raiz do projeto Vercel. A interface web local do DraftLab usa `mobile/index.html` e permanece independente deste serviço.
