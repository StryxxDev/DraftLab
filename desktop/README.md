# DraftLab para Windows e Linux

O aplicativo desktop reaproveita a interface oficial de `mobile/index.html`, mantendo as mesmas ferramentas de edição, projetos locais e exportação RBXMX. A janela Electron usa isolamento de contexto, sandbox, integração Node desativada e navegação externa restrita a HTTPS.

## Downloads gerados

- **Windows x64:** instalador NSIS `.exe`, com atalhos e opção de escolher a pasta de instalação.
- **Linux x64:** `.AppImage` portátil e pacote `.deb`.

Os builds são produzidos pelo workflow **Build DraftLab for Windows and Linux**. Em pull requests ele executa testes e publica artefatos temporários de CI. Para anexar os três instaladores a um release já existente, execute o workflow manualmente, informe a tag (por exemplo `v52`) e habilite `publish`; a publicação só acontece depois que os dois builds passam.

## Build e testes locais

Requer Node.js 22. Na pasta `desktop/`:

```sh
npm ci
npm test
npm run dist:linux # Linux x64: AppImage e .deb
npm run dist:win   # Windows x64: NSIS .exe (executar no Windows)
```

No Linux, rode também o smoke test com uma sessão X virtual:

```sh
xvfb-run -a npm run smoke
```

O smoke test abre a interface real em Electron, verifica que o editor iniciou e testa o armazenamento local. O workflow executa esse teste e compila os instaladores em runners nativos separados (Windows e Linux). A assinatura de código do Windows não está configurada; o SmartScreen pode exibir um aviso ao abrir o instalador.
