import {get, list, put, BlobPreconditionFailedError} from '@vercel/blob';
import {slugify} from '../assets/post-template.js';

const prefix = 'blog/posts/';
const pathFor = slug => prefix + slug + '.json';
export const blobConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

// Apenas estes campos entram no armazenamento e no HTML público.
export function validatePost(input) {
  const post = {};
  for (const [field, limit] of Object.entries({
    title:160, author:80, category:50, excerpt:300, content:60000,
    slug:100, date:10, cover:4194400,
  })) {
    const value = input?.[field];
    if (typeof value !== 'string' || !value.trim() || value.length > limit) {
      throw new Error('Confira os campos obrigatórios e o tamanho da capa.');
    }
    post[field] = value.trim();
  }
  if (post.slug !== slugify(post.slug) || post.slug === 'index' ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(post.slug)) {
    throw new Error('Escolha outro endereço para o post.');
  }
  if (post.content.length < 20) throw new Error('Escreva pelo menos 20 caracteres.');
  const day = new Date(post.date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0,10) !== post.date) throw new Error('Data inválida.');
  if (post.cover.startsWith('data:')) {
    if (!/^data:image\/(?:jpeg|png|webp|gif|avif);base64,[a-zA-Z0-9+/]+={0,2}$/.test(post.cover) ||
        post.cover.split(',')[1].length > 4194304) throw new Error('Capa inválida ou maior que 3 MB.');
  } else {
    const url = URL.parse(post.cover);
    if (!/^https:\/\//i.test(post.cover) || !url || url.username || url.password || post.cover.length > 4096) {
      throw new Error('Use uma imagem por HTTPS ou envie um arquivo de capa.');
    }
  }
  return post;
}

export class Conflict extends Error {}

export const blobStore = {
  async read(slug) {
    const result = await get(pathFor(slug), {access:'private', useCache:false});
    if (!result) return null;
    const post = validatePost(await new Response(result.stream).json());
    if (post.slug !== slug) throw new Error('Endereço inconsistente no Blob.');
    return {post, etag:result.blob.etag};
  },
  async save(post, etag) {
    try {
      await put(pathFor(post.slug), JSON.stringify(post), {
        access:'private', addRandomSuffix:false, contentType:'application/json',
        ...(etag ? {allowOverwrite:true, ifMatch:etag} : {allowOverwrite:false}),
      });
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError || (!etag && await this.read(post.slug))) {
        throw new Conflict();
      }
      throw error;
    }
  },
  async *posts() {
    let cursor;
    do {
      const page = await list({prefix, cursor});
      for (const {pathname} of page.blobs) {
        const slug = pathname.slice(prefix.length, -5);
        if (!slug || slugify(slug) !== slug || pathname !== pathFor(slug)) continue;
        const entry = await this.read(slug);
        if (!entry) throw new Error('Publicação indisponível: ' + slug);
        yield entry.post;
      }
      cursor = page.cursor;
    } while (cursor);
  },
};
