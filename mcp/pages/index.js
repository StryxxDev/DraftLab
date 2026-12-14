export default function Home() {
  return (
    <main style={{ maxWidth: 720, margin: '12vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', color: '#18202b' }}>
      <p style={{ color: '#5868d8', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase' }}>DraftLab · MCP</p>
      <h1>Conector MCP do DraftLab</h1>
      <p>Servidor remoto para clientes de IA compatíveis com MCP. Além de exportar RBXMX, a IA pode listar e editar projetos do DraftLab que você compartilhar explicitamente no app; o editor informa a presença e o estado da sincronização.</p>
      <p><strong>Endpoint MCP:</strong> <code>/api/mcp</code></p>
      <p>As chamadas exigem o header Bearer configurado pelo administrador. Esta página não expõe nem armazena o token.</p>
    </main>
  );
}
