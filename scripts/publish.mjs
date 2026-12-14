import {createHash, timingSafeEqual} from 'node:crypto';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {Conflict, validatePost} from './blog-store.mjs';

const digest = text => createHash('sha256').update(text).digest();
const reply = (status, message, extra = {}) => Response.json({message, ...extra}, {
  status, headers:{'Cache-Control':'no-store'},
});

export function publisher({store, password, deploy, local = false,
  hasOriginal = slug => existsSync(join(process.cwd(), 'blog', slug + '.html'))}) {
  const failures = new Map();
  return async request => {
    if (request.method !== 'POST') return reply(405, 'Use POST.');
    if (!password || password.length < 24 || !deploy || !store) {
      return reply(503, 'A publicação ainda não foi configurada. Baixe o HTML para guardar o texto.');
    }
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) {
      return reply(415, 'Formato inválido.');
    }
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return reply(403, 'Use o editor deste site.');
    if (Number(request.headers.get('content-length')) > 4450000) return reply(413, 'Reduza o tamanho da capa.');
    const ip = request.headers.get('x-vercel-forwarded-for') || 'local';
    const now = Date.now();
    for (const [key, item] of failures) if (item.until <= now) failures.delete(key);
    const attempts = failures.get(ip) || {count:0, until:now + 60000};
    if (attempts.count >= 8) return reply(429, 'Muitas tentativas. Aguarde um minuto.');
    const body = await request.json().catch(() => null);
    if (!body || typeof body.password !== 'string' || !timingSafeEqual(digest(body.password), digest(password))) {
      attempts.count++;
      failures.set(ip, attempts);
      return reply(401, 'Senha de publicação incorreta.');
    }
    failures.delete(ip);
    let post;
    try { post = validatePost(body.post); }
    catch (error) { return reply(400, error.message); }
    try {
      const previous = await store.read(post.slug);
      const revision = previous?.etag ?? (hasOriginal(post.slug) ? 'original' : null);
      // Um reenvio após falha do deploy não sobrescreve o conteúdo já salvo.
      if (JSON.stringify(previous?.post) !== JSON.stringify(post)) {
        if (revision !== (body.revision ?? null)) {
          return reply(409, 'Já existe um artigo nesse endereço. Confirme a substituição ou escolha outro endereço.', {revision});
        }
        await store.save(post, previous?.etag);
      }
    } catch (error) {
      if (error instanceof Conflict) return reply(409, 'O post mudou. Confira o artigo e tente novamente.');
      return reply(502, 'Não foi possível salvar o post. Baixe uma cópia e tente novamente.');
    }
    try { await deploy(); }
    catch {
      return reply(502, 'O post foi salvo, mas a atualização do site não foi confirmada. Clique em Publicar novamente para repetir.', {saved:true});
    }
    return reply(local ? 200 : 202, local
      ? 'Publicado apenas neste computador.'
      : 'Post salvo. A atualização do site foi solicitada e pode levar alguns minutos.');
  };
}
