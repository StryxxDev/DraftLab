# DraftLab para iOS

Este projeto empacota `mobile/index.html` e `mobile/draftlab-logo.png` em um app iOS com `WKWebView`. A interface continua local no pacote e mantém o salvamento dos projetos no armazenamento do WebKit. Exportações por download Blob são encaminhadas ao seletor **Arquivos** do iOS.

## IPA no GitHub Release

O workflow `.github/workflows/ios.yml` cria uma prerelease do GitHub (`ios-v1.0.N`) com um IPA assinado para distribuição **Ad Hoc**. O fluxo usa macOS/Xcode e exige uma conta Apple Developer. A assinatura é diferente da assinatura Android e não pode ser criada automaticamente pelo GitHub.

Antes de executar `Build and publish DraftLab iOS IPA`, configure estes secrets no repositório:

- `IOS_CERTIFICATE_BASE64`: certificado Apple Distribution exportado como `.p12`, codificado em Base64.
- `IOS_CERTIFICATE_PASSWORD`: senha usada ao exportar o `.p12`.
- `IOS_PROVISIONING_PROFILE_BASE64`: perfil **Ad Hoc** `.mobileprovision`, codificado em Base64.
- `IOS_TEAM_ID`: Team ID da conta Apple Developer.

Opcionalmente, configure a variável `IOS_BUNDLE_ID`. O valor padrão é `com.draftlab.app.ios`; ele precisa estar registrado na conta Apple e corresponder ao perfil Ad Hoc.

O perfil Ad Hoc precisa conter os UDIDs dos iPhones/iPads que poderão instalar esse IPA. Registre os dispositivos no Apple Developer e gere/baixe novamente o perfil depois de adicioná-los. Sem certificado, perfil, Team ID e dispositivo autorizado, o workflow falha antes de publicar qualquer IPA.

Para criar os valores Base64 em um Mac, sem colocar certificados ou senhas no chat:

```sh
base64 -i AppleDistribution.p12 | tr -d '\n'
base64 -i DraftLab-AdHoc.mobileprovision | tr -d '\n'
```

O projeto usa `ios/DraftLab.xcodeproj` e a scheme compartilhada `DraftLab`. O editor HTML e o logo são referenciados diretamente de `mobile/` para evitar manter cópias divergentes.
