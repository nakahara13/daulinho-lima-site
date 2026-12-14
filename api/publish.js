import {blobConfigured, blobStore} from '../scripts/blog-store.mjs';
import {publisher} from '../scripts/publish.mjs';

const hook = process.env.BLOG_DEPLOY_HOOK;
const validHook = /^https:\/\/api\.vercel\.com\/v1\/integrations\/deploy\/[\w-]+\/[\w-]+(?:\?buildCache=false)?$/.test(hook);

export default {
  fetch: publisher({
    password: process.env.BLOG_PASSWORD,
    store: blobConfigured() && blobStore,
    deploy: validHook && (async () => {
      const result = await fetch(hook, {method:'POST', redirect:'error', signal:AbortSignal.timeout(10000)});
      if (!result.ok || !(await result.json()).job?.id) throw new Error('Deploy não confirmado.');
    }),
  }),
};
