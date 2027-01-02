// The shopping app for the phone. It reads the files that Stitch Quick makes (sections/whole-quilt/ui/shopping.mjs) and works out nothing by itself but the rounding.
// Quilts and ticks stay on the phone, in its own database. Where the page has a store of its own (window.claude), they are kept there too, for every device of that person.
{
const $ = (id) => document.getElementById(id), KIND = 'Stitch Quick shopping list';
const el = (tag, attrs = {}, ...inside) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) if (k === 'on') e.onclick = v; else e.setAttribute(k, v); e.append(...inside); return e; };

/* ---- amounts: up to the next 10 cm and the next 1/8 yard, as in the booklets of Stitch Quick ---- */
const up = (mm) => Math.ceil(mm / 100 - 1e-6) * 100, metres = (mm) => `${(up(mm) / 1000).toFixed(1)} m`;
function yards(mm) { const e = Math.ceil(mm / 114.3 - 1e-6), w = Math.floor(e / 8); return `${[w || '', ['', '1/8', '1/4', '3/8', '1/2', '5/8', '3/4', '7/8'][e % 8]].filter(Boolean).join(' ')} yd`; }
const inch = (mm) => { const e = Math.round(mm / 25.4 * 2) / 2; return `${Math.floor(e) || ''}${e % 1 ? '½' : ''}`; }, cm = (mm) => Math.round(mm / 10);
const WIDTH = (w) => (w < 1200 ? '110 cm' : `${cm(w)} cm`);

/* ---- keeping ---- */
let quilts = [], open = null, cloud = null;
const db = new Promise((done) => {
  try { const r = indexedDB.open('quilt-shopping', 1); r.onupgradeneeded = () => r.result.createObjectStore('quilts', { keyPath: 'id' }); r.onsuccess = () => done(r.result); r.onerror = () => done(null); } catch { done(null); }
});
const ask = (mode, work) => db.then((d) => (d ? new Promise((done, no) => { const t = d.transaction('quilts', mode), r = work(t.objectStore('quilts')); t.oncomplete = () => done(r.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }) : null));
const waiting = new Map(); let sending = false;
async function send() {
  if (sending || !cloud) return; sending = true;
  while (waiting.size) { const [id, q] = waiting.entries().next().value; waiting.delete(id); try { if (q) await cloud.doc(`quilts/${id}`).set(JSON.parse(JSON.stringify(q))); else await cloud.doc(`quilts/${id}`).delete(); } catch (e) { console.warn(e); } }
  sending = false;
}
async function keep(q) { q.at = Date.now(); waiting.set(q.id, q); send(); try { await ask('readwrite', (s) => s.put(q)); return true; } catch (e) { console.warn(e); return false; } }

/* ---- a file from Stitch Quick: only what the app knows, so that a wrong file does no harm ---- */
const number = (v) => (Number.isFinite(v) && v >= 0 && v < 1e6 ? v : 0), words = (v, n = 120) => String(v ?? '').slice(0, n), image = (v) => (/^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(v || '') ? v : '');
function read(text) {
  let o; try { o = JSON.parse(text); } catch { /* told below */ }
  if (o?.kind !== KIND || !Array.isArray(o.sizes) || !o.sizes.length || !Array.isArray(o.fabs)) throw new Error('This is not a shopping list from Stitch Quick.');
  if (o.v > 1) throw new Error('This list was made with a newer Stitch Quick. Close the app, open it again with internet, and try once more.');
  const widths = o.widths.map(number), each = (L) => widths.map((_, i) => number(L?.[i]));
  const fabs = o.fabs.filter((f) => /^#[0-9a-f]{6}$/.test(f.c)).map((f) => ({ id: words(f.id, 4), name: words(f.name), c: f.c, use: words(f.use), pic: image(f.pic) }));
  const sizes = o.sizes.map((s) => ({ b: words(s.b, 20), n: number(s.n), w: number(s.w), h: number(s.h), fabs: Object.fromEntries(fabs.map((f) => [f.c, { sew: each(s.fabs?.[f.c]?.sew), hoop: each(s.fabs?.[f.c]?.hoop) }])), back: widths.map((_, i) => (s.back?.[i] || []).map(number)), bat: (s.bat || []).map(number), web: number(s.web), hoopBat: each(s.hoopBat), stab: number(s.stab) }));
  return { name: words(o.name) || 'My quilt', pic: image(o.pic), widths, fabs, sizes, now: Math.min(number(o.now), sizes.length - 1) };
}
async function add(text) {
  const list = read(text), old = quilts.find((q) => q.list.name === list.name);
  // The same quilt again: its new amounts, and the ticks stay.
  const q = old || { id: `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, got: {}, own: [], w: 0, k: 'hoop' };
  q.s = old ? Math.max(0, list.sizes.findIndex((s) => s.b === old.list.sizes[old.s]?.b)) : list.now; q.list = list; if (!old) quilts.push(q);
  const ok = await keep(q); return { q, ok, old: !!old };
}

/* ---- what to buy ---- */
function items(q) {
  const { list } = q, s = list.sizes[q.s] || list.sizes[0], w = Math.min(q.w, list.widths.length - 1), hoop = q.k === 'hoop', [len, joins] = s.back[w];
  const L = [['Fabric', list.fabs.map((f) => ({ key: f.c, n: f.name, x: f.use, f, v: s.fabs[f.c][q.k][w] })).filter((i) => i.v)]];
  L.push(['Backing and batting', [
    { key: 'back', n: 'Backing fabric', v: len, x: `Any colour. ${joins > 1 ? `${joins} lengths, sewn together side by side` : 'One width covers it'}` },
    hoop && { key: 'thin', n: 'Thin batting for the hoop', v: s.hoopBat[w], x: `Estimate, ${WIDTH(list.widths[w])} wide. A piece goes under every block` },
    { key: 'bat', n: 'Batting for the whole quilt', t: `${inch(s.bat[0])} × ${inch(s.bat[1])} in`, t2: `${cm(s.bat[0])} × ${cm(s.bat[1])} cm`, x: hoop ? 'Only if you put no batting under the blocks in the hoop' : 'One piece, or joined to this size' },
    hoop && { key: 'stab', n: 'Cut-away stabilizer', v: s.stab, x: 'Estimate, 110 cm wide. The least you need: it must fill your whole hoop' },
    s.web && { key: 'web', n: 'Fusible web', v: s.web, x: '17 in (43 cm) wide, for the shapes that are laid on' },
  ].filter(Boolean)]);
  L.push(['Other things, look at home first', [['thread', 'Sewing thread', 'For the seams, cream or light grey'], ['quilting', 'Quilting thread', ''], hoop && ['bobbin', 'Bobbin thread', ''], ['needles', 'Machine needles', hoop ? 'Embroidery or quilting, 75/11 or 90/14' : 'Quilting, 80/12 or 90/14'], ['blade', 'Rotary cutter blade', ''], ['pins', 'Pins or clips', ''], ['pen', 'Washable marking pen', '']].filter(Boolean).map(([key, n, x]) => ({ key, n, x }))]);
  if (q.own.length) L.push(['Your own', q.own.map((n, i) => ({ key: `own ${n}`, n, own: i }))]);
  return L;
}
const has = (q, i) => { const g = q.got[i.key]; return i.v ? g >= up(i.v) : !!g; };

/* ---- the screens ---- */
function home(say = '') {
  open = null; $('home').hidden = false; $('quilt').hidden = $('back').hidden = true; $('title').textContent = 'Quilt shopping list'; $('size').textContent = ''; $('said').textContent = say; $('said').className = 'note';
  $('none').hidden = !!quilts.length;
  $('cards').replaceChildren(...quilts.toSorted((a, b) => b.at - a.at).map((q) => {
    const all = items(q).flatMap(([, l]) => l), c = el('button', { class: 'card', on: () => { show(q); scrollTo(0, 0); } });
    if (q.list.pic) c.append(el('img', { alt: '', src: q.list.pic })); c.append(el('b', {}, q.list.name), el('small', {}, `${all.filter((i) => has(q, i)).length} of ${all.length} done`)); return c;
  }));
}
function choice(place, name, L, now, take) {
  $(place).hidden = L.length < 2;
  $(place).replaceChildren(el('span', {}, name), ...L.map(([v, t]) => el('button', { 'aria-pressed': String(v === now), on: () => { take(v); keep(open); show(open); [...$(place).querySelectorAll('button')].find((b) => b.textContent === t)?.focus({ preventScroll: true }); } }, t)));
}
function show(q) {
  const fresh = open !== q, { list } = q; open = q; const s = list.sizes[q.s];
  $('home').hidden = true; $('quilt').hidden = $('back').hidden = false; $('title').textContent = list.name;
  $('size').textContent = `${inch(s.w)} × ${inch(s.h)} in (${cm(s.w)} × ${cm(s.h)} cm), ${s.n ? `${s.n} blocks` : 'blocks'} of ${s.b} in`;
  if (fresh) { $('pic').hidden = !list.pic; $('pic').src = list.pic; $('pic').alt = `The quilt ${list.name}`; $('gone').textContent = 'Take this quilt off my phone'; $('gone').dataset.sure = ''; }
  choice('sz', 'Blocks', list.sizes.map((z, i) => [i, `${z.b} in`]), q.s, (v) => { q.s = v; });
  choice('wd', 'Fabric', list.widths.map((w, i) => [i, WIDTH(w)]), q.w, (v) => { q.w = v; });
  choice('kd', 'Sewn', [['hoop', 'In the hoop'], ['sew', 'Sewing machine']], q.k, (v) => { q.k = v; });
  let done = 0, all = 0, left = 0;
  $('list').replaceChildren(...items(q).flatMap(([t, l]) => [el('h2', {}, t), ...l.map((i) => {
    const ok = has(q, i), part = i.v && !ok && q.got[i.key] > 0 ? q.got[i.key] : 0, need = i.v ? up(i.v) - part : 0; all++; if (ok) done++; else if (i.f) left += need;
    const nm = el('div', { class: 'nm' }, el('b', {}, i.f ? `${i.f.id} · ${i.n}` : i.n)), am = el('div', { class: 'am' });
    if (i.x) nm.append(el('small', {}, i.x)); if (part) nm.append(el('small', { class: 'x' }, `You have ${metres(part)}, this needs ${metres(i.v)}`));
    if (i.v) am.append(el('b', {}, `${part ? '+ ' : ''}${metres(ok ? i.v : need)}`), el('small', {}, yards(part ? need : i.v))); else if (i.t) am.append(el('b', {}, i.t), el('small', {}, i.t2));
    const tick = el('button', { class: 'tk', 'data-key': i.key, 'aria-label': `Bought: ${i.n}`, 'aria-pressed': String(ok), on: () => { if (ok) { delete q.got[i.key]; if (i.own !== undefined) q.own.splice(i.own, 1); } else q.got[i.key] = i.v ? up(i.v) : 1; keep(q); show(q); [...document.querySelectorAll('.tk')].find((b) => b.dataset.key === i.key)?.focus({ preventScroll: true }); } }, '✓');
    const row = el('div', { class: `it${i.f ? '' : ' no'}${ok ? ' done' : ''}` });
    if (i.f) { const c = el('button', { class: 'sw', 'aria-label': `Show ${i.n} on the whole screen`, on: () => full(i) }); cloth(c, i.f, 'cover'); row.append(c); }
    row.append(nm, am, tick); return row;
  })]));
  $('count').textContent = `${done} of ${all} done · fabric still to buy: ${(left / 1000).toFixed(1)} m`;
}
function cloth(e, f, size) { e.style.backgroundColor = f.c; if (f.pic) { e.style.backgroundImage = `url(${f.pic})`; e.style.backgroundSize = size; } else e.style.backgroundImage = 'none'; }
function full(i) { const d = $('big'); cloth(d, i.f, 'cover'); d.querySelector('span').replaceChildren(`${i.n} · ${metres(i.v)}`, el('small', {}, 'Tap to go back')); d.showModal(); }

$('big').firstElementChild.onclick = () => $('big').close();
$('back').onclick = () => { home(); scrollTo(0, 0); };
$('file').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { if (f.size > 2e7) throw new Error('This is not a shopping list from Stitch Quick.'); const { q, ok, old } = await add(await f.text()); home(!ok && !cloud ? 'The list is here now, but this phone does not let the app keep it.' : `${q.list.name} ${old ? 'has its new amounts. Your ticks stayed.' : 'is added.'}`); } catch (x) { $('said').textContent = x.message; $('said').className = 'bad'; }
  e.target.value = '';
};
$('own').onsubmit = (e) => { e.preventDefault(); const t = $('ownText').value.trim(); if (!t || open.own.includes(t)) return; open.own.push(t); $('ownText').value = ''; keep(open); show(open); };
$('gone').onclick = async () => {
  const b = $('gone'); if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Really take it off, with its ticks?'; return; }
  const q = open; quilts = quilts.filter((x) => x !== q); waiting.set(q.id, null); send(); try { await ask('readwrite', (s) => s.delete(q.id)); } catch (e) { console.warn(e); } home(`${q.list.name} is taken off.`); scrollTo(0, 0);
};
$('copy').onclick = async () => {
  const text = `${$('title').textContent}\n${$('size').textContent}\nFabric ${WIDTH(open.list.widths[open.w])} wide\n${items(open).map(([t, l]) => `\n${t}\n${l.map((i) => `${has(open, i) ? '✓' : '-'} ${i.n}${i.v ? `: ${metres(i.v)} (${yards(i.v)})` : i.t ? `: ${i.t} (${i.t2})` : ''}`).join('\n')}`).join('\n')}`;
  try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied. Paste it in a message or a note'; } catch { $('copy').textContent = 'Copying did not work here'; } setTimeout(() => { $('copy').textContent = 'Copy the list as text'; }, 3000);
};

/* ---- start ---- */
const good = (q) => q && q.list && Array.isArray(q.list.sizes) && q.list.sizes[q.s] && q.got && Array.isArray(q.own);
(async () => {
  try { quilts = ((await ask('readonly', (s) => s.getAll())) || []).filter(good); } catch (e) { console.warn(e); }
  home(); navigator.storage?.persist?.().catch(() => {});
  try {
    const c = await window.claude?.use?.('db'); if (!c) return;
    const snap = await c.collection('quilts').get(); if (snap.metadata?.fromCache) return;
    const there = new Map(snap.docs.map((d) => [d.id, JSON.parse(JSON.stringify(d.data()))]).filter(([, q]) => good(q)));
    cloud = c;
    for (const [id, q] of there) { const i = quilts.findIndex((x) => x.id === id); if (i < 0) quilts.push(q); else if (q.at > quilts[i].at) { if (open === quilts[i]) open = null; quilts[i] = q; } }
    for (const q of quilts) if (!there.has(q.id) || q.at > there.get(q.id).at) waiting.set(q.id, q);
    send(); if (!open) home();
  } catch (e) { console.warn(e); }
})();
// On an iPhone the app on the Home Screen keeps things apart from Safari, so that comes first.
$('first').hidden = !(window.top === window && navigator.standalone === false);
if ('serviceWorker' in navigator && window.top === window && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
