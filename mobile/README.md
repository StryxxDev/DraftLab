# Interface mobile atualizável

`index.html` é a interface web que o APK consulta ao iniciar. Alterações nela podem chegar aos APKs já instalados que incluam o cliente remoto, sem publicar outro APK. O app mantém o HTML empacotado e o último cache para continuar funcionando sem conexão.

A página é carregada sob a origem local `appassets.androidplatform.net`, preservando o armazenamento local existente. A imagem `draftlab-logo.png` também é copiada para os assets do APK no build.

A interface de atualização comunica com o Android por `DraftLabAndroid.downloadUpdate()` e `DraftLabAndroid.dismissUpdate()`; os URLs são validados no código nativo. O APK baixa a atualização no cache privado e, quando necessário, abre a configuração do Android para permitir instalações desta fonte; não pede acesso amplo aos arquivos. O APK também usa modo imersivo iniciado após a criação da janela, com fallback quando o controlador de insets não está disponível em alguns aparelhos Android/MIUI, além de viewport responsivo e zoom de texto padrão. Mudanças no código Java, tela cheia nativa, permissões ou recursos Android exigem um novo APK; mudanças apenas em `mobile/index.html` não.
