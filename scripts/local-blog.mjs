import {createHash, randomBytes} from 'node:crypto';
import {mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Conflict, validatePost} from './blog-store.mjs';

// Não usa as credenciais nem o armazenamento de produção.
export async function localBlog(directory) {
  const folder = join(directory, 'blog');
  await mkdir(folder, {recursive:true});
  const key = join(directory, 'senha-local.txt');
  try { await writeFile(key, randomBytes(24).toString('base64url'), {flag:'wx', mode:0o600}); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const busy = new Set();
  const store = {
    async read(slug) {
      try {
        const data = await readFile(join(folder, slug + '.json'), 'utf8');
        const post = validatePost(JSON.parse(data));
        if (post.slug !== slug) throw new Error('Nome de arquivo inválido.');
        return {post, etag:createHash('sha256').update(data).digest('hex')};
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async save(post, etag) {
      const {slug} = post;
      if (busy.has(slug)) throw new Conflict();
      busy.add(slug);
      try {
        if ((await this.read(slug))?.etag !== etag) throw new Conflict();
        await writeFile(join(folder, slug + '.json'), JSON.stringify(post));
      } finally { busy.delete(slug); }
    },
    async *posts() {
      for (const file of await readdir(folder)) {
        if (/^[a-z0-9-]+\.json$/.test(file)) yield (await this.read(file.slice(0,-5))).post;
      }
    },
  };
  return {store, password:(await readFile(key, 'utf8')).trim()};
}
