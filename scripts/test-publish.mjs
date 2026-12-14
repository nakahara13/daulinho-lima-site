import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {buildSite} from './build.mjs';
import {localBlog} from './local-blog.mjs';
import {publisher} from './publish.mjs';
import {createStaticServer} from './dev.mjs';
import {blobStore} from './blog-store.mjs';
import {school} from '../assets/config.js';

const sample = {
  title:'Ensaio de sábado <script>alert(1)</script>', slug:'ensaio-de-sabado',
  author:'Escola', category:'Música', excerpt:'Nosso primeiro ensaio.', date:'2026-12-13',
  content:'Primeira parte da apresentação.\n\n## Repertório\nTexto do artigo.',
  cover:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
};
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'blog-teste-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const {store,password} = await localBlog(join(root,'data'));
  const outDir = join(root, 'public');
  const build = () => buildSite({store, outDir, quiet:true});
  const send = (publish, input = {}) => publish(new Request('http://localhost/api/publish', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password, post:sample, ...input}),
  }));
  return {store,password,outDir,build,send};
}

test('sem configuração, senha incorreta ou campos inválidos não gravam arquivos', async t => {
  const f = await fixture(t);
  const publish = publisher({...f, deploy:async () => {}});
  assert.equal((await f.send(publisher({}))).status,503);
  assert.equal((await f.send(publish,{password:'errada'})).status,401);
  for (const change of [{slug:'../editor'}, {slug:'index'}, {date:'2026-02-30'}, {cover:'javascript:alert(1)'}, {cover:'data:image/svg+xml;base64,YQ=='}, {content:'curto'}]) {
    assert.equal((await f.send(publish,{post:{...sample,...change}})).status,400);
  }
  assert.equal(await f.store.read(sample.slug),null);
  for (let i=0; i<8; i++) await f.send(publish,{password:'errada'});
  assert.equal((await f.send(publish)).status,429);
});

test('publicação local atualiza capas, página inicial, blog e recomendações sem expor a senha', async t => {
  const f = await fixture(t);
  const publish = publisher({...f, local:true, deploy:f.build});
  const server = createStaticServer({directory:f.outDir, publish});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  const result = await fetch(base + '/api/publish', {method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password:f.password,post:{...sample, extra:f.password}})});
  assert.equal(result.status,200,await result.text());
  for (const path of ['/', '/blog/', '/blog/musica-em-qualquer-idade.html', '/blog/ensaio-de-sabado.html']) {
    const html = await (await fetch(base+path)).text();
    assert.match(html,/Ensaio de sábado &lt;script&gt;/);
    assert.ok(!html.includes(f.password) && !html.includes('<script>alert(1)'));
  }
  const list = await (await fetch(base+'/assets/posts.json')).json();
  const entry = list.find(post => post.slug === sample.slug);
  assert.match(entry.cover,/^\/assets\/blog-covers\/[a-f0-9]{64}\.png$/);
  assert.equal((await fetch(base+entry.cover)).headers.get('content-type'),'image/png');
  const article = await (await fetch(base+entry.url)).text();
  const sharingCover = new URL(entry.cover, school.siteUrl).href;
  assert.ok(article.includes(`<meta property="og:image" content="${sharingCover}">`));
  assert.ok(article.includes(`<meta name="twitter:image" content="${sharingCover}">`));
  assert.ok(article.includes(`<img src="${entry.cover}"`));
  assert.doesNotMatch(article, /<meta[^>]+content="data:/);
  for (const path of ['/', '/blog/']) {
    const html = await (await fetch(base+path)).text();
    const siteCover = new URL('/assets/turma-daulinho-lima.png', school.siteUrl).href;
    assert.ok(html.includes(`<meta property="og:image" content="${siteCover}">`));
    assert.ok(html.includes(`<meta name="twitter:image" content="${siteCover}">`));
  }
  assert.equal((await fetch(base+'/data/senha-local.txt')).status,404);
  assert.ok(list.some(post => post.slug === 'seus-primeiros-acordes'));
  assert.ok(!(await readFile(join(f.outDir,'assets/editor.js'),'utf8')).includes('api.github.com'));
});

test('edição exige confirmação e não substitui versões mais recentes', async t => {
  const f = await fixture(t);
  const publish = publisher({...f, deploy:async () => {}});
  const post = {...sample, slug:'musica-em-qualquer-idade'};
  const original = await f.send(publish,{post});
  assert.equal(original.status,409);
  const revision = (await original.json()).revision;
  assert.equal((await f.send(publish,{post,revision})).status,202);
  const changed = {...post,title:'Nova versão'};
  const response = await f.send(publish,{post:changed});
  assert.equal(response.status,409);
  const latest = (await response.json()).revision;
  assert.equal((await f.send(publish,{post:changed,revision:latest})).status,202);
  assert.equal((await f.send(publish,{post,revision:latest})).status,409);
  const {posts} = await f.build();
  assert.deepEqual(posts.filter(p=>p.slug===post.slug).map(p=>p.title),[changed.title]);
});

test('falha no deploy mantém o post salvo e permite repetir a solicitação', async t => {
  const f = await fixture(t);
  let count = 0;
  const publish = publisher({...f,deploy:async () => { if (!count++) throw new Error(f.password); }});
  const result = await f.send(publish);
  assert.equal(result.status,502);
  assert.equal((await result.json()).saved,true);
  assert.equal((await f.send(publish)).status,202);
  assert.equal(count,2);
});

test('a função da Vercel só aciona o hook após salvar e não repassa credenciais', async t => {
  const f = await fixture(t);
  const hook = 'https://api.vercel.com/v1/integrations/deploy/prj_example/only_a_test';
  const env = {BLOG_DEPLOY_HOOK:hook, BLOG_PASSWORD:f.password, BLOB_STORE_ID:'test-store'};
  for (const [key,value] of Object.entries(env)) {
    const before = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (before === undefined) delete process.env[key];
      else process.env[key] = before;
    });
  }
  const {default:api} = await import('../api/publish.js');
  t.mock.method(blobStore, 'read', slug => f.store.read(slug));
  t.mock.method(blobStore, 'save', (post,etag) => f.store.save(post,etag));
  const calls = t.mock.method(globalThis, 'fetch', async (url,options) => {
    assert.equal(url,hook);
    assert.equal(options.method,'POST');
    assert.equal(options.body,undefined);
    assert.ok(await f.store.read(sample.slug));
    return Response.json({job:{id:'test',state:'PENDING'}});
  });
  assert.equal((await f.send(api.fetch,{password:'incorreta'})).status,401);
  assert.equal(calls.mock.callCount(),0);
  const result = await f.send(api.fetch);
  assert.equal(result.status,202);
  assert.equal(calls.mock.callCount(),1);
  const text = await result.text();
  assert.ok(!text.includes(hook) && !text.includes(f.password));
});
