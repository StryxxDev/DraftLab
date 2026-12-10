# Interface mobile atualizável

`index.html` é a interface web que o APK consulta ao iniciar. Alterações nela podem chegar aos APKs já instalados que incluam o cliente remoto, sem publicar outro APK. O app mantém o HTML empacotado e o último cache para continuar funcionando sem conexão.

A página é carregada sob a origem local `appassets.androidplatform.net`, preservando o armazenamento local existente. A imagem `draftlab-logo.png` também é copiada para os assets do APK no build.

A interface de atualização comunica com o Android apenas por `DraftLabAndroid.downloadUpdate()` e `DraftLabAndroid.dismissUpdate()`; os URLs de APK continuam validados no código nativo. O APK usa barras de sistema ocultas em modo imersivo, viewport responsivo e zoom de texto padrão. Mudanças no código Java, tela cheia nativa, permissões ou recursos Android exigem um novo APK; mudanças apenas em `mobile/index.html` não.
