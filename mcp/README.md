# DraftLab MCP

Servidor MCP remoto e stateless para conectar uma IA compatível com MCP ao catálogo/exportador Roblox do DraftLab. Ele não lê nem grava os projetos privados do navegador: a IA envia uma descrição JSON a cada chamada e recebe RBXMX de volta. Nenhum projeto ou chave de modelo é armazenado pelo servidor.

## Ferramentas MCP

- `draftlab_class_catalog`: lista classes UI Roblox suportadas.
- `draftlab_project_schema`: apresenta formato, limites e exemplo.
- `draftlab_export_rbxmx`: valida o JSON e retorna um `.rbxmx` para importar no Roblox Studio.

O endpoint Vercel é `/api/mcp` e usa Streamable HTTP. Em produção, o handler falha fechado com HTTP 503 até `MCP_BEARER_TOKEN` estar configurado; essa chave mestre fica exclusivamente no servidor e também assina os tokens OAuth. Toda chamada MCP exige `Authorization: Bearer <token>`. O servidor aceita chaves pessoais individuais, a chave mestre para compatibilidade administrativa e tokens OAuth de curta duração vinculados a uma chave pessoal.

## Chaves pessoais e acesso

No painel MCP do DraftLab, qualquer visitante pode gerar uma chave individual, copiá-la, rotacioná-la ou revogá-la. O registro é aberto: qualquer pessoa na internet pode gerar a própria chave e usar as ferramentas. Isso separa as credenciais e permite revogar uma chave sem trocar as outras, mas não é um sistema de convites nem restringe quem pode se cadastrar. A geração tem limite de cinco por IP a cada 24 horas e as chaves expiram após 365 dias.

A chave pessoal é exibida uma vez e fica salva no armazenamento local daquele navegador para permitir copiar ou rotacionar depois. O banco Supabase `DraftLab MCP` guarda apenas o hash SHA-256, o sufixo e metadados, nunca o valor em texto puro. A tabela não tem acesso direto por clientes; só RPCs estreitas controlam emissão, validação, rotação e revogação. A rotação substitui a chave imediatamente e também invalida os tokens OAuth vinculados. A chave mestre `MCP_BEARER_TOKEN` não é mostrada nem embutida no app ou no APK.

A aplicação MCP em Vercel precisa das variáveis de produção `MCP_BEARER_TOKEN`, `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`. A chave publicável Supabase é usada pelo servidor para chamar apenas as funções de token; nunca use uma chave Supabase `secret`/service-role no bundle do app.

### Conectar Claude, ChatGPT ou outro cliente MCP

No app DraftLab, abra o painel **MCP**, gere sua chave pessoal e copie o endpoint `https://draftlab-mcp.vercel.app/api/mcp`. No Claude, adicione o endereço como servidor MCP remoto via Streamable HTTP, inicie o login OAuth e cole a chave pessoal na página de autorização segura do DraftLab. Em clientes que aceitam Bearer manual, configure `Authorization: Bearer <sua chave pessoal>`. Não cole a chave em conversas. Se rotacionar ou revogar a chave, atualize ou remova a credencial nos clientes conectados.

As ferramentas são acessadas pelo cliente de IA externo e não pelo chat interno do DraftLab. A integração fornece catálogo de classes Roblox, formato de projeto e exportação RBXMX.

As ferramentas só transformam o conteúdo JSON enviado pelo cliente e não leem/gravam projetos, contas ou dados persistentes. Mesmo assim, o conteúdo submetido passa pelo provedor de hospedagem; não envie dados confidenciais sem avaliar a política de retenção do provedor.

## Desenvolvimento e teste

```sh
npm install
npm test
```

O diretório `mcp/` é a raiz do projeto Vercel, configurado como Next.js para que Vercel reconheça a primeira implantação; o endpoint MCP fica em `pages/api/mcp.js`. A interface web local do DraftLab usa `mobile/index.html` e permanece independente deste serviço.
