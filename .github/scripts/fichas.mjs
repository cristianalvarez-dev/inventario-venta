// Genera páginas estáticas con vista previa (Open Graph) para cada escaparate y cada artículo publicado,
// para que al compartir el enlace por WhatsApp o redes se vea la foto, el título y el precio.
// Solo lee datos públicos (los mismos que ve cualquier visitante del escaparate).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';

const cfg = readFileSync('config.js', 'utf8');
const URL_ = (cfg.match(/supabaseUrl:\s*'([^']+)'/) || [])[1]?.replace(/\/+$/, '');
const KEY = (cfg.match(/supabaseKey:\s*'([^']+)'/) || [])[1];
if (!URL_ || !KEY) { console.log('config.js sin datos de Supabase'); process.exit(0); }
const SITE = (process.env.SITE_URL || '').replace(/\/+$/, '') + '/';

const api = async (path) => {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { headers: { apikey: KEY, accept: 'application/json' } });
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
};
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = (n) => (n == null || isNaN(n) ? '' : Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' €');
const img = (owner, p) => `${URL_}/storage/v1/object/public/publico/${encodeURIComponent(owner)}/${encodeURIComponent(p)}.jpg`;
const okSlug = (s) => /^[a-z0-9][a-z0-9-]{2,39}$/.test(s || '');
const okId = (s) => /^[a-z0-9]{1,40}$/i.test(s || '');

// Plantillas: las páginas dinámicas, con rutas ajustadas a una carpeta más abajo
const fix = (html) => html
  .replace('href="estilo.css"', 'href="../estilo.css"')
  .replace('src="tienda.js"', 'src="../tienda.js"')
  .replace('src="../config.js"', 'src="../../config.js"')
  .replace(/href="\.\.\/icon-192\.png"/g, 'href="../../icon-192.png"')
  .replace('href="../">Gestionar inventario', 'href="../../">Gestionar inventario');
const tItem = fix(readFileSync('tienda/p.html', 'utf8'));
const tShop = fix(readFileSync('tienda/index.html', 'utf8'));

const meta = ({ title, desc, image, url, type, ld }) => {
  let m = `<title>${esc(title)}</title>\n<meta name="description" content="${esc(desc)}">\n`
    + `<meta property="og:type" content="${type}">\n<meta property="og:site_name" content="Escaparate de segunda mano">\n`
    + `<meta property="og:title" content="${esc(title)}">\n<meta property="og:description" content="${esc(desc)}">\n`
    + `<meta property="og:url" content="${esc(url)}">\n<link rel="canonical" href="${esc(url)}">\n<meta property="og:locale" content="es_ES">\n`;
  if (image) m += `<meta property="og:image" content="${esc(image)}">\n<meta property="og:image:alt" content="${esc(title)}">\n<meta name="twitter:card" content="summary_large_image">\n`;
  if (ld) m += `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n`;
  return m;
};
// Sustituye title/description/og del <head> de la plantilla por los propios
const inject = (tpl, m, attrs) => tpl
  .replace(/<title>[\s\S]*?<\/title>\n?/, '')
  .replace(/<meta name="description"[^>]*>\n?/, '')
  .replace(/<meta property="og:[^>]*>\n?/g, '')
  .replace('<link rel="icon"', m + '<link rel="icon"')
  .replace('<body>', `<body ${attrs}>`);

const escaparates = (await api('escaparates?select=owner,slug,nombre,descripcion,ciudad&limit=1000')).filter((e) => okSlug(e.slug));
const want = new Set();
mkdirSync('tienda/f', { recursive: true });
mkdirSync('tienda/e', { recursive: true });

for (const e of escaparates) {
  const rows = await api(`publicados?select=id,data&owner=eq.${encodeURIComponent(e.owner)}&order=actualizado.desc&limit=1000`);
  const items = rows.map((r) => r.data).filter((d) => d && okId(d.id));
  const shopUrl = `${SITE}tienda/e/${e.slug}.html`;
  const first = items.find((i) => i.photos && i.photos[0]);
  const sdesc = [e.descripcion, e.ciudad, items.length ? `${items.length} artículos a la venta` : ''].filter(Boolean).join(' · ');
  const fe = `tienda/e/${e.slug}.html`; want.add(fe);
  writeFileSync(fe, inject(tShop, meta({ title: e.nombre || 'Escaparate de segunda mano', desc: sdesc || 'Artículos de segunda mano', image: first ? img(e.owner, first.photos[0]) : '', url: shopUrl, type: 'website' }), `data-u="${esc(e.slug)}"`));

  for (const p of items) {
    const url = `${SITE}tienda/f/${e.slug}--${p.id}.html`;
    const desc = [p.cond, p.zone, String(p.desc || '').replace(/\s+/g, ' ').slice(0, 140)].filter(Boolean).join(' · ');
    const images = (p.photos || []).slice(0, 5).map((x) => img(e.owner, x));
    const ld = {
      '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: p.desc || undefined, image: images, sku: p.ref,
      brand: p.brand ? { '@type': 'Brand', name: p.brand } : undefined, category: p.cat,
      itemCondition: /^Nuevo/.test(p.cond || '') ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition',
      offers: { '@type': 'Offer', price: Number(p.price || 0).toFixed(2), priceCurrency: 'EUR', url,
        availability: p.status === 'reservado' ? 'https://schema.org/LimitedAvailability' : 'https://schema.org/InStock',
        seller: { '@type': 'Person', name: e.nombre || e.slug } },
    };
    const f = `tienda/f/${e.slug}--${p.id}.html`; want.add(f);
    writeFileSync(f, inject(tItem, meta({ title: `${p.title} · ${eur(p.price)}`, desc: desc || p.title, image: images[0], url, type: 'product', ld }), `data-u="${esc(e.slug)}" data-id="${esc(p.id)}"`));
  }
}
// Borra páginas de artículos o escaparates que ya no están publicados
for (const dir of ['tienda/f', 'tienda/e']) {
  if (!existsSync(dir)) continue;
  for (const n of readdirSync(dir)) { const f = `${dir}/${n}`; if (n.endsWith('.html') && !want.has(f)) rmSync(f); }
}
console.log(`Páginas generadas: ${want.size}`);
