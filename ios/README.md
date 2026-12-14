# DraftLab para iOS

O DraftLab é um estúdio visual para criar e editar interfaces, telas e elementos gráficos destinados ao Roblox. No iPhone e no iPad, o app reúne o editor em um WebView local e mantém os projetos no armazenamento do dispositivo. A exportação de interfaces para o Roblox Studio é feita no formato RBXMX.

## Release para iOS

O release inclui `DraftLab-iOS-Sideload.ipa`, compilado sem certificado de distribuição Apple ou perfil de provisionamento. O pacote é preparado para sideload: **não pode ser instalado diretamente enquanto não for assinado**. Baixe o IPA, importe-o em um método confiável como KSign ou ESign e conclua a assinatura antes de instalar.

O certificado e o perfil usados, a confiança no desenvolvedor, a validade e a possibilidade de revogação dependem do método escolhido. O IPA não é uma distribuição da App Store e não contém certificados privados do DraftLab.

O workflow `.github/workflows/ios.yml` valida o app e o pacote IPA no macOS e publica o arquivo no release estável mais recente. Não são necessários secrets de assinatura Apple. Para uma execução manual, `release_tag` pode apontar para uma tag existente, como `v52`; `latest` seleciona o release estável mais recente.

O projeto usa `ios/DraftLab.xcodeproj` e a scheme compartilhada `DraftLab`. O editor HTML e o logo são referenciados diretamente de `mobile/` para evitar cópias divergentes.
