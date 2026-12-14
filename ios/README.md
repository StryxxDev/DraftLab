# DraftLab para iOS

Este projeto empacota `mobile/index.html` e `mobile/draftlab-logo.png` em um app iOS com `WKWebView`. A interface continua local no pacote e mantém o salvamento dos projetos no armazenamento do WebKit. Exportações por download Blob são encaminhadas ao seletor **Arquivos** do iOS.

## IPA para instalação por sideload

O workflow `.github/workflows/ios.yml` compila o app iOS sem certificado de distribuição Apple nem perfil de provisionamento e anexa `DraftLab-Unsigned.ipa` ao release estável mais recente do DraftLab. Não são necessários secrets de assinatura Apple para gerar o pacote.

**O IPA não pode ser instalado diretamente enquanto estiver sem assinatura.** Baixe-o do GitHub Release e importe-o em um instalador de sideload confiável, como KSign ou ESign, para que esse método faça a assinatura necessária antes da instalação. O certificado/perfil usado, a confiança do dispositivo, a validade e a possibilidade de revogação dependem do método de assinatura escolhido. O pacote não é uma versão da App Store nem contém certificados privados do DraftLab.

Para uma execução manual do workflow, o campo `release_tag` aceita uma tag existente (por exemplo, `v52`); `latest` usa o release estável mais recente. A ação substitui o asset `DraftLab-Unsigned.ipa` se já existir naquele release.

O projeto usa `ios/DraftLab.xcodeproj` e a scheme compartilhada `DraftLab`. O editor HTML e o logo são referenciados diretamente de `mobile/` para evitar manter cópias divergentes.
