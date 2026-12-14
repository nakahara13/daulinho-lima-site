import {createServer} from 'node:http';
import {watch} from 'node:fs';
import {readFile, realpath, stat} from 'node:fs/promises';
import {extname, isAbsolute, relative, resolve, sep} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {buildSite} from './build.mjs';
import {localBlog} from './local-blog.mjs';
import {publisher} from './publish.mjs';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const types = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2'};

function isInside(parent, child) {
  const path = relative(parent, child);
  return path === '' || (!path.startsWith(`..${sep}`) && path !== '..' && !isAbsolute(path));
}

export function createStaticServer({directory = resolve(projectRoot, 'public'), publish} = {}) {
  directory = resolve(directory);
  return createServer(async (request, response) => {
    const respond = (status, body, headers = {}) => {
      const content = Buffer.isBuffer(body) ? body : Buffer.from(body);
      response.writeHead(status, {'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': content.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers});
      response.end(request.method === 'HEAD' ? undefined : content);
    };
    if (publish && request.url === '/api/publish' && request.method === 'POST') {
      try {
        const chunks = [];
        let total = 0;
        for await (const chunk of request) {
          total += chunk.length;
          if (total > 4450000) return respond(413, 'Reduza o tamanho da capa.');
          chunks.push(chunk);
        }
        const result = await publish(new Request('http://localhost/api/publish', {
          method:'POST', headers:request.headers, body:Buffer.concat(chunks),
        }));
        return respond(result.status, await result.text(), {'Content-Type':'application/json; charset=utf-8'});
      } catch { return respond(500, 'Falha no editor local.'); }
    }
    if (!['GET', 'HEAD'].includes(request.method)) return respond(405, 'Método não permitido.', {Allow: 'GET, HEAD'});
    let pathname;
    try { pathname = decodeURIComponent((request.url ?? '/').split(/[?#]/, 1)[0]); }
    catch { return respond(400, 'Endereço inválido.'); }
    if (!pathname.startsWith('/') || pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').some(part => part === '..' || part.startsWith('.'))) return respond(403, 'Acesso não permitido.');
    let file = resolve(directory, `.${pathname}`);
    if (!isInside(directory, file)) return respond(403, 'Acesso não permitido.');
    try {
      let info;
      try { info = await stat(file); }
      catch (error) {
        if (error.code !== 'ENOENT' || extname(file)) throw error;
        file += '.html';
        info = await stat(file);
      }
      if (info.isDirectory()) { file = resolve(file, 'index.html'); info = await stat(file); }
      if (!info.isFile() || !isInside(await realpath(directory), await realpath(file))) return respond(403, 'Acesso não permitido.');
      return respond(200, await readFile(file), {'Content-Type': types[extname(file).toLowerCase()] ?? 'application/octet-stream'});
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return respond(404, 'Página não encontrada.');
      console.error(error);
      return respond(500, 'Não foi possível abrir a página.');
    }
  });
}

async function start() {
  const {store, password} = await localBlog(resolve(projectRoot, 'data'));
  const {outDir} = await buildSite({store});
  const port = Number(process.env.PORT ?? 4180);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT precisa estar entre 1 e 65535.');
  let lastBuild = Promise.resolve();
  const rebuild = () => {
    lastBuild = lastBuild.catch(() => {}).then(() => buildSite({store}));
    return lastBuild;
  };
  const publish = publisher({store, password, deploy:rebuild, local:true});
  const server = createStaticServer({directory: outDir, publish});
  await new Promise((accept, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', accept); });
  console.log(`Daulinho Lima: http://localhost:${port} · Editor: http://localhost:${port}/editor.html · Ctrl+C para encerrar`);
  console.log('Publicação apenas local. Senha de teste em data/senha-local.txt.');
  let timer;
  const watcher = watch(projectRoot, {recursive: true}, (_event, filename) => {
    const changed = String(filename ?? '').split(sep).join('/');
    if (!['index.html', 'editor.html', '404.html', 'robots.txt'].includes(changed) && !changed.startsWith('assets/') && !changed.startsWith('blog/')) return;
    clearTimeout(timer);
    timer = setTimeout(() => rebuild().catch(error => console.error('Erro ao atualizar o site:', error.message)), 120);
  });
  const stop = () => { clearTimeout(timer); watcher.close(); server.close(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) start().catch(error => { console.error(`Não foi possível abrir o site: ${error.message}`); process.exitCode = 1; });
