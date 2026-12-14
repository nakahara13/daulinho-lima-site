import { renderArticle, safeImage, slugify, readingMinutes } from './post-template.js';

const form = document.querySelector('#post-form');
const publishForm = document.querySelector('#publish-form');
const status = document.querySelector('#editor-status');
const publishStatus = document.querySelector('#publish-status');
const previewSection = document.querySelector('#editor-preview');
const preview = document.querySelector('#post-preview');
const coverPreview = document.querySelector('#cover-preview');
const coverNote = document.querySelector('#cover-note');
const upload = document.querySelector('#cover-upload');
const publishButton = document.querySelector('#publish-button');
let embeddedCover = '';
let manualSlug = false;
let loadingCover = false;
let pendingUpdate = null;
let previewTimer;

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
form.elements.date.value = localDate();

function message(element, text, error = false) {
  element.textContent = text;
  element.classList.toggle('error', error);
  element.classList.toggle('success', Boolean(text) && !error);
}
function clearUpdate() {
  pendingUpdate = null;
  publishButton.textContent = 'Publicar ↗';
  message(publishStatus, '');
}
function updatePath() {
  const slug = slugify(form.elements.slug.value || form.elements.title.value);
  document.querySelector('#post-path').textContent = `blog/${slug || 'seu-post'}.html`;
  document.querySelector('#reading-time').textContent = `${readingMinutes(form.elements.content.value)} min de leitura`;
}
function updateCover() {
  const value = embeddedCover || form.elements.cover.value.trim();
  coverPreview.hidden = !value;
  if (value) coverPreview.src = safeImage(value);
  else coverPreview.removeAttribute('src');
  coverNote.textContent = embeddedCover ? 'A imagem está incorporada no HTML. Você não precisa enviar outro arquivo de capa.' : value ? 'A capa usará este endereço. Mantenha a imagem disponível nessa URL.' : 'Escolha uma imagem ou informe uma URL de capa.';
}
function readPost(validate = true) {
  if (loadingCover) throw new Error('Aguarde a leitura da imagem de capa.');
  if (validate && !form.reportValidity()) return null;
  const data = Object.fromEntries(new FormData(form));
  const post = {
    title:data.title.trim(), excerpt:data.excerpt.trim(), author:data.author.trim(), category:data.category.trim(),
    date:data.date, slug:slugify(data.slug || data.title), content:data.content.trim(), cover:embeddedCover || data.cover.trim(),
  };
  if (!post.slug) throw new Error('Informe um endereço para o post com letras e números.');
  if (post.slug === 'index') throw new Error('O endereço “index” é reservado para a lista do blog. Escolha outro endereço para o post.');
  if (!post.cover || safeImage(post.cover) !== post.cover) throw new Error('Use uma URL de imagem que comece com https:// ou escolha um arquivo JPG, PNG, WebP, GIF ou AVIF.');
  if (!post.title || !post.author || !post.category || !post.excerpt || !post.content || !post.date) throw new Error('Preencha os dados do post antes de continuar.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date) || Number.isNaN(Date.parse(`${post.date}T12:00:00Z`))) throw new Error('Informe uma data válida.');
  return post;
}
function showPreview(post, scroll = false) {
  clearTimeout(previewTimer);
  const html = renderArticle(post);
  const policy = `default-src 'none'; style-src 'unsafe-inline' ${location.origin} https://fonts.googleapis.com; img-src https: data: ${location.origin}; font-src https://fonts.gstatic.com; script-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'`;
  preview.srcdoc = html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${policy}">`);
  previewSection.hidden = false;
  if (scroll) previewSection.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block:'start'});
}
form.elements.title.addEventListener('input', () => {
  if (!manualSlug) form.elements.slug.value = slugify(form.elements.title.value);
});
form.elements.slug.addEventListener('input', () => { manualSlug = Boolean(form.elements.slug.value); });
form.elements.slug.addEventListener('change', () => { form.elements.slug.value = slugify(form.elements.slug.value); updatePath(); });
form.elements.cover.addEventListener('input', () => { embeddedCover = ''; upload.value = ''; updateCover(); });
form.addEventListener('input', () => {
  clearUpdate();
  updatePath();
  clearTimeout(previewTimer);
  if (!previewSection.hidden) previewTimer = setTimeout(() => {
    try { const post = readPost(false); if (post) showPreview(post); } catch { /* Keep the last valid preview while the author types. */ }
  }, 400);
});
form.addEventListener('submit', event => {
  event.preventDefault();
  try { const post = readPost(); if (post) { showPreview(post, true); message(status, 'Prévia atualizada. Confira o texto antes de baixar ou publicar.'); } }
  catch (error) { message(status, error.message, true); }
});
document.querySelector('#close-preview').addEventListener('click', () => { previewSection.hidden = true; });
coverPreview.addEventListener('error', () => { coverPreview.hidden = true; coverNote.textContent = 'Não foi possível carregar a capa. Confira a URL ou escolha outro arquivo.'; });
function imageData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem de capa.'));
    reader.readAsDataURL(file);
  });
}
upload.addEventListener('change', async () => {
  const file = upload.files[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type)) { upload.value = ''; message(status, 'Escolha uma imagem JPG, PNG, WebP, GIF ou AVIF.', true); return; }
  if (file.size > 3 * 1024 * 1024) { upload.value = ''; message(status, 'Escolha uma imagem de até 3 MB.', true); return; }
  loadingCover = true;
  message(status, 'Preparando a imagem de capa…');
  try {
    embeddedCover = await imageData(file);
    form.elements.cover.value = '';
    clearUpdate();
    updateCover();
    message(status, 'Capa pronta. A imagem será salva dentro do próprio HTML.');
  } catch (error) { message(status, error.message, true); }
  finally { loadingCover = false; }
});
document.querySelector('#download-post').addEventListener('click', () => {
  try {
    const post = readPost();
    if (!post) return;
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([renderArticle(post)], {type:'text/html;charset=utf-8'}));
    link.href = url;
    link.download = `${post.slug}.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    message(status, `HTML gerado: ${post.slug}.html. Abra o arquivo neste editor para continuar depois.`);
  } catch (error) { message(status, error.message, true); }
});
const published = document.querySelector('#published-posts');
const password = document.querySelector('#blog-password');
const local = ['127.0.0.1','localhost'].includes(location.hostname);
if (local) document.querySelector('#publish-help').textContent =
  'Modo local. As alterações ficam neste computador. A senha de teste está em data/senha-local.txt.';

async function listPublished() {
  try {
    const result = await fetch('/assets/posts.json', {cache:'no-store'});
    if (!result.ok) throw new Error();
    const posts = await result.json();
    published.options.length = 1;
    for (const entry of posts) published.add(new Option(entry.title, entry.slug));
  } catch { published.options[0].text = 'Lista indisponível'; }
}

async function openArticle(html, label) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const source = parsed.querySelector('#post-source');
  if (!source) throw new Error('Este arquivo não foi criado pelo editor.');
  const post = JSON.parse(source.textContent);
  let cover = String(post.cover || '');
  if (/^\/assets\/blog-covers\/[a-f0-9]{64}\.(jpeg|png|gif|webp|avif)$/.test(cover)) {
    const response = await fetch(cover);
    if (!response.ok) throw new Error('Não foi possível abrir a capa do artigo.');
    const file = await response.blob();
    cover = await imageData(file);
  }
  for (const field of ['title', 'excerpt', 'author', 'category', 'date', 'slug', 'content']) form.elements[field].value = String(post[field] ?? '');
  embeddedCover = cover.startsWith('data:') ? cover : '';
  form.elements.cover.value = embeddedCover ? '' : cover;
  upload.value = '';
  manualSlug = true;
  clearUpdate();
  updatePath();
  updateCover();
  showPreview(readPost(false));
  message(status, 'Artigo aberto: ' + label + '. Mantenha o endereço para atualizar ou escolha outro para criar uma cópia.');
}

published.addEventListener('change', async () => {
  const slug = published.value;
  published.value = '';
  if (!slug || (form.elements.content.value && !confirm('Substituir o texto em edição pelo artigo selecionado?'))) return;
  published.disabled = true;
  try {
    const result = await fetch('/blog/' + encodeURIComponent(slug) + '.html', {cache:'no-store'});
    if (!result.ok) throw new Error('Não foi possível abrir o artigo.');
    await openArticle(await result.text(), slug);
  } catch (error) { message(status, error.message, true); }
  finally { published.disabled = false; }
});
document.querySelector('#import-post').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 16 * 1024 * 1024) throw new Error('Abra um arquivo de até 16 MB.');
    await openArticle(await file.text(), file.name);
  } catch (error) { message(status, error.message, true); }
  finally { event.target.value = ''; }
});

publishForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (publishButton.disabled) return;
  try {
    const post = readPost();
    if (!post) return;
    if (!local && location.protocol !== 'https:') throw new Error('Abra o editor por HTTPS para publicar.');
    publishButton.disabled = true;
    const body = JSON.stringify({password:password.value, post, revision:pendingUpdate});
    if (new Blob([body]).size > 4450000) throw new Error('Reduza o tamanho da imagem de capa.');
    message(publishStatus, 'Enviando o artigo…');
    const result = await fetch('/api/publish', {
      method:'POST', headers:{'Content-Type':'application/json'}, body, redirect:'error', credentials:'omit',
    });
    const data = await result.json().catch(() => null);
    clearUpdate();
    if (result.status === 409 && data?.revision && JSON.stringify(readPost(false)) === JSON.stringify(post)) {
      pendingUpdate = data.revision;
      publishButton.textContent = 'Confirmar substituição ↗';
      message(publishStatus, data.message, true);
      return;
    }
    if (!result.ok || !data) throw new Error(data?.message || 'Não foi possível publicar. Verifique a configuração do editor.');
    password.value = '';
    message(publishStatus, data.message + ' ');
    const link = document.createElement('a');
    link.href = '/blog/' + post.slug + '.html';
    link.textContent = 'Abrir artigo ↗';
    link.target = '_blank';
    link.rel = 'noopener';
    publishStatus.append(link);
    if (local) await listPublished();
  } catch (error) {
    clearUpdate();
    message(publishStatus, error instanceof TypeError ? 'Falha de conexão. Baixe uma cópia e tente novamente.' : error.message, true);
  } finally { publishButton.disabled = false; }
});

listPublished();
updatePath();
updateCover();
