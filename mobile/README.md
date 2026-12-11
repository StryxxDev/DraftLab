# Interface mobile atualizável

`index.html` é a interface web que o APK consulta ao iniciar. Alterações nela podem chegar aos APKs já instalados que incluam o cliente remoto, sem publicar outro APK. O app mantém o HTML empacotado e o último cache para continuar funcionando sem conexão; ao baixar um HTML novo, recarrega automaticamente apenas na tela inicial e preserva edições abertas.

A página é carregada sob a origem local `appassets.androidplatform.net`, preservando o armazenamento local existente. A imagem `draftlab-logo.png` também é copiada para os assets do APK no build.

A interface de atualização comunica com o Android por `DraftLabAndroid.downloadUpdate()` e `DraftLabAndroid.dismissUpdate()`; os URLs são validados no código nativo. O APK baixa a atualização no cache privado e, quando necessário, abre a configuração do Android para permitir instalações desta fonte; não pede acesso amplo aos arquivos. O APK também usa modo imersivo edge-to-edge, aproveitando a área das bordas e do recorte quando disponível, com safe areas para manter os controles fora da câmera e da navegação do sistema. Essa mudança nativa exige um novo APK. Mudanças no código Java, atualização/cache nativo, tela cheia, permissões ou recursos Android exigem um novo APK; mudanças apenas em `mobile/index.html` não.


No celular, o UI Editor pede a orientação horizontal. O Draw Mode é a única tela liberada para uso em orientação vertical; para acessá-lo, entre no Draw Mode e então vire o aparelho.


As releases also include `DraftLab-arm64-v8a.apk`, `DraftLab-armeabi-v7a.apk`, `DraftLab-x86_64.apk`, and `DraftLab-x86.apk` alongside the universal `DraftLab.apk`. Since this app currently contains no native `.so` libraries, ABI variants are for matching device architecture and do not by themselves improve performance or reduce app code.
