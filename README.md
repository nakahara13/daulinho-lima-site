# Daulinho Lima — Escola de Música

O site e os artigos são páginas estáticas. A função `/api/publish` recebe as publicações do editor. O código do site fica no Git, os novos artigos ficam em um [Vercel Blob privado](https://vercel.com/docs/vercel-blob/private-storage). Quem escreve precisa apenas da senha do blog.

## Ativar a publicação na Vercel

1. Confirme que o projeto da escola está conectado ao repositório no Git e verifique qual é a branch de produção. O projeto usa o diretório raiz, framework **Other**, comando `npm run build`, saída `public` e Node.js 22 ou superior. Mantenha a pasta `api/` na raiz.
2. Em **Storage**, crie um Blob **Private** exclusivo do blog e conecte ao projeto em **Production**. Confira se a integração definiu `BLOB_STORE_ID` com OIDC ou `BLOB_READ_WRITE_TOKEN` sem prefixo extra. Não compartilhe o armazenamento de produção com deployments de teste.
3. Em **Settings → Git → Deploy Hooks**, crie um [Deploy Hook](https://vercel.com/docs/deploy-hooks) para a branch de produção. Copie a URL completa.
4. Em [Settings → Environment Variables](https://vercel.com/docs/environment-variables/managing-environment-variables), cadastre estas variáveis somente em **Production**. Marque como sensíveis quando disponível.
   - `BLOG_DEPLOY_HOOK` recebe a URL do passo 3.
   - `BLOG_PASSWORD` recebe uma senha aleatória exclusiva com pelo menos 24 caracteres. Gere 32 caracteres com um gerenciador de senhas. O comando abaixo também gera uma senha no seu terminal.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"
   ```

5. Envie o código atualizado para a branch de produção e aguarde o deploy. Se o código já estiver na Vercel, faça um novo deploy depois de definir as variáveis. Confira se os artigos originais ainda estão disponíveis.
6. Abra `https://SEU-DOMINIO/editor.html` e publique o primeiro artigo. A confirmação do editor indica que o post foi salvo e que a atualização foi solicitada. Acompanhe o resultado em **Deployments** e abra o artigo quando o deploy estiver pronto.

Compartilhe com a pessoa responsável apenas o endereço HTTPS do editor e a senha, por um canal seguro. Nunca cole o link do hook, as credenciais do Blob ou a senha em arquivos públicos, no Git ou em mensagens de suporte. A senha permite criar e substituir artigos. A prévia e o download são públicos. A proteção contra tentativas repetidas é por instância. Para proteção conjunta, configure um limite para POST em `/api/publish` no firewall da Vercel.

Ao revogar o acesso, troque `BLOG_PASSWORD`, faça um novo deploy e proteja ou remova os deployments antigos que ainda tenham acesso ao Blob. As variáveis antigas continuam ativas nos deployments anteriores.

## Escrever e editar

- Abra `/editor.html`, preencha os campos e escolha a capa por HTTPS ou envie uma imagem de até 3 MB.
- Use **Ver prévia**. **Baixar HTML** guarda uma cópia editável no seu dispositivo, sem publicar.
- Digite a senha e clique em **Publicar**. Se outro post usar o mesmo endereço, confira antes de confirmar a substituição. Um endereço diferente cria outro artigo.
- Para revisar uma publicação, escolha **Editar artigo publicado** ou abra o HTML que baixou. A lista reflete o último deploy concluído. Atualize o editor depois da publicação.
- Se a atualização do site falhar depois de salvar, confira **Deployments** e o hook. Envie o mesmo post novamente para solicitar outra atualização.

## Testar localmente

Com Node.js 22 ou superior e npm, execute na raiz do projeto

```sh
npm ci
npm run dev
```

Abra [o editor local](http://localhost:4180/editor.html). O servidor cria uma senha de teste em `data/senha-local.txt` e salva as publicações locais em `data/blog/`. Essa pasta fica fora do Git e de `public/`. O modo local não envia artigos para a Vercel. Use **Baixar HTML** e importe o arquivo no editor de produção para transferir um rascunho.

## Como funciona

- `scripts/build.mjs` lê os HTML originais de `blog/` e as publicações em `blog/posts/<endereço>.json` do Blob. Uma publicação com o mesmo endereço substitui a original no site gerado, preservando o arquivo no Git.
- O site gera páginas, cartões, recomendações, imagens de capa e `assets/posts.json` dentro de `public/`. Os dados publicados são públicos. Guarde cópias dos artigos, pois o Git não contém as atualizações do Blob.
- `npm test` exercita o servidor, a autorização, a edição e o build com arquivos temporários. `npm run build` sem as variáveis da Vercel gera somente os artigos do repositório. O servidor local usa sua própria pasta de testes.

Edite os cursos, a apresentação e a seção de contato (endereço, horários, telefone e mapa) em `index.html`. Para mudar o telefone ou configurar o WhatsApp dos botões de contato, edite `assets/config.js`.
