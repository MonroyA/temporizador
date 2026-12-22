// Biblia: libros, versiones, capítulos y versículos (como Proyektor). Un clic en un versículo lo
// pone en pantalla por las mismas salidas que la letra de los cantos («Letra con fondo» y
// «Solo letra»), con la cita debajo y el siguiente versículo en el carrusel.
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);
  const section = document.querySelector('[data-section="biblia"]');
  if (!section) return;
  const isOpen = () => !section.hidden;

  // ---- Libros: nombres en español y abreviaturas para buscar «jn 3 16», «1 cor 13», etc. ----
  const BOOKS = ['Génesis', 'Éxodo', 'Levítico', 'Números', 'Deuteronomio', 'Josué', 'Jueces', 'Rut', '1 Samuel', '2 Samuel', '1 Reyes', '2 Reyes', '1 Crónicas', '2 Crónicas', 'Esdras', 'Nehemías', 'Ester', 'Job', 'Salmos', 'Proverbios', 'Eclesiastés', 'Cantares', 'Isaías', 'Jeremías', 'Lamentaciones', 'Ezequiel', 'Daniel', 'Oseas', 'Joel', 'Amós', 'Abdías', 'Jonás', 'Miqueas', 'Nahúm', 'Habacuc', 'Sofonías', 'Hageo', 'Zacarías', 'Malaquías', 'Mateo', 'Marcos', 'Lucas', 'Juan', 'Hechos', 'Romanos', '1 Corintios', '2 Corintios', 'Gálatas', 'Efesios', 'Filipenses', 'Colosenses', '1 Tesalonicenses', '2 Tesalonicenses', '1 Timoteo', '2 Timoteo', 'Tito', 'Filemón', 'Hebreos', 'Santiago', '1 Pedro', '2 Pedro', '1 Juan', '2 Juan', '3 Juan', 'Judas', 'Apocalipsis'];
  const EXTRA = {
    gn: 1, gen: 1, ex: 2, exo: 2, lv: 3, lev: 3, nm: 4, num: 4, dt: 5, deut: 5, jos: 6, jue: 7, jc: 7, rt: 8, sal: 19, slm: 19, sl: 19, ps: 19, psalm: 19, prov: 20, pr: 20, ecl: 21, ec: 21, cnt: 22, cant: 22, is: 23, isa: 23,
    jr: 24, jer: 24, lam: 25, ez: 26, eze: 26, dn: 27, os: 28, jl: 29, am: 30, abd: 31, jon: 32, mi: 33, miq: 33, nah: 34, hab: 35, sof: 36, hag: 37, zac: 38, mal: 39,
    mt: 40, mat: 40, mr: 41, mc: 41, mar: 41, lc: 42, luc: 42, jn: 43, jua: 43, hch: 44, hech: 44, ro: 45, rom: 45, '1co': 46, '1cor': 46, '2co': 47, '2cor': 47, ga: 48, gal: 48, ef: 49, efe: 49,
    fil: 50, flp: 50, col: 51, '1ts': 52, '1tes': 52, '2ts': 53, '2tes': 53, '1ti': 54, '1tim': 54, '2ti': 55, '2tim': 55, tit: 56, flm: 57, heb: 58, stg: 59, sant: 59, '1p': 60, '1pe': 60, '1ped': 60, '2p': 61, '2pe': 61, '2ped': 61,
    '1jn': 62, '2jn': 63, '3jn': 64, jud: 65, ap: 66, apoc: 66, rev: 66,
  };
  const norm = (t) => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]/g, '');
  const OT = 39;

  // ---- Versiones ----
  let versions = [];
  const cache = new Map(); // id -> datos de la versión
  let bible = null; // versión abierta
  let bookN = 43; // libro abierto (número 1–66)
  let chap = 1;
  let selVerse = 0; // versículo elegido en la lista (1…)
  let testament = 'all';
  let leftTab = 'libros';

  const settings = () => (Timer.state && Timer.state.bible) || {};
  const saveSettings = (patch) => Timer.actions.setBible(patch);

  async function loadList() {
    try { versions = (await (await fetch('/api/biblias', { cache: 'no-store' })).json()).list || []; } catch { versions = []; }
    sortVersions();
    const want = settings().version;
    const v = versions.find((x) => x.id === want) || versions.find((x) => x.id === 'rv1909') || versions[0];
    renderVersions();
    if (v) await openVersion(v.id);
  }
  // Primero las versiones en español (las importadas, que suelen ser las más usadas, al frente).
  function sortVersions() {
    const es = (v) => v.lang === 'es' || (!v.lang && v.imported);
    const rank = (v) => (es(v) ? (v.imported ? 0 : 1) : v.imported ? 3 : 2);
    versions.sort((a, b) => rank(a) - rank(b) || (a.id === 'rv1909' ? -1 : b.id === 'rv1909' ? 1 : 0) || a.abbr.localeCompare(b.abbr));
  }
  async function getVersion(id) {
    if (!cache.has(id)) cache.set(id, fetch('/api/biblias/' + id).then((r) => r.json()));
    return cache.get(id);
  }
  async function openVersion(id) {
    try { bible = await getVersion(id); } catch { toastMsg('No se pudo abrir esa versión'); return; }
    if (settings().version !== id) saveSettings({ version: id });
    if (!bookOf(bookN)) bookN = bible.books[0].n;
    if (!bookOf(bookN).ch[chap - 1] || !bookOf(bookN).ch[chap - 1].length) { chap = 1; selVerse = 0; }
    renderVersions();
    renderBooks();
    renderChapters();
    renderChapter();
  }
  const bookOf = (n) => bible && bible.books.find((b) => b.n === n);
  const bookName = (n) => (bookOf(n) || {}).name || BOOKS[n - 1] || '';
  const verseText = (n, c, v) => { const b = bookOf(n); return (b && b.ch[c - 1] && b.ch[c - 1][v - 1]) || ''; };
  const refOf = (n, c, v) => `${bookName(n)} ${c}:${v}`;

  function renderVersions() {
    const cur = bible && bible.id;
    $('bibVersions').innerHTML = versions.map((v) =>
      `<button type="button" data-ver="${esc(v.id)}" class="${v.id === cur ? 'on' : ''}" title="${esc(v.name)} · ${esc(v.license)}">${esc(v.abbr || v.id.toUpperCase())}${v.imported ? `<i data-del="${esc(v.id)}" title="Quitar esta versión">✕</i>` : ''}</button>`).join('') +
      '<button type="button" class="bib-import" id="bibImportBtn" title="Cargar una versión que tengas en un archivo (.json, .xml o de e-Sword: .bbli, .bblx)">+ Importar</button>' +
      '<button type="button" class="bib-import" id="bibOnlineBtn" title="Descargar más versiones libres por internet">🌐 Más versiones</button>';
  }

  // ---- Más versiones por internet (getBible.net): solo las libres ----
  const CATALOG_URL = 'https://api.getbible.net/v2/translations.json';
  // Dominio público, Creative Commons o licencias libres (GPL/GFDL). Las de derechos de pago, no.
  const FREE = /public domain|creative commons|^gpl|gfdl/i;
  // Ya incluidas en la app (mismo texto con otro nombre).
  const SKIP = new Set(['valera', 'sse', 'rv1858', 'kjv', 'web', 'asv']);
  let catalog = null;
  async function openOnline() {
    $('bibOnline').classList.add('open');
    $('bibOnlineFilter').value = '';
    if (!catalog) {
      $('bibOnlineList').innerHTML = '<div class="bib-none">Cargando la lista…</div>';
      try {
        const all = Object.values(await (await fetch(CATALOG_URL, { cache: 'no-store' })).json());
        catalog = all.filter((t) => FREE.test(t.distribution_license || '') && !SKIP.has(t.abbreviation))
          .sort((a, b) => (a.lang === 'es' ? -1 : b.lang === 'es' ? 1 : 0) || a.language.localeCompare(b.language) || a.translation.localeCompare(b.translation));
      } catch {
        $('bibOnlineList').innerHTML = '<div class="bib-none">No se pudo cargar la lista. Revisa que esta PC tenga internet.</div>';
        return;
      }
    }
    renderOnline();
    $('bibOnlineFilter').focus();
  }
  const onlineId = (t) => norm(t.abbreviation).slice(0, 20);
  function renderOnline() {
    if (!catalog) return;
    const f = norm($('bibOnlineFilter').value);
    const have = new Set(versions.map((v) => v.id));
    let lang = '';
    const rows = [];
    for (const t of catalog) {
      if (f && !norm(`${t.language} ${t.translation} ${t.abbreviation}`).includes(f)) continue;
      if (t.language !== lang) { lang = t.language; rows.push(`<div class="bib-online-lang">${esc(lang)}</div>`); }
      const got = have.has(onlineId(t));
      rows.push(`<div class="bib-online-item"><div><b>${esc(t.translation)} <span style="color:var(--muted)">· ${esc(t.abbreviation.toUpperCase())}</span></b><small>${esc(t.distribution_license)}</small></div>` +
        `<button class="mini" type="button" data-get="${esc(t.abbreviation)}" ${got ? 'disabled' : ''}>${got ? '✓ Instalada' : 'Descargar'}</button></div>`);
    }
    $('bibOnlineList').innerHTML = rows.join('') || '<div class="bib-none">No hay versiones con ese nombre.</div>';
  }
  async function downloadOnline(btn) {
    const t = catalog.find((x) => x.abbreviation === btn.dataset.get);
    if (!t) return;
    btn.disabled = true;
    btn.textContent = 'Descargando…';
    try {
      const data = parseBibleFile(await (await fetch(t.url)).text(), t.abbreviation + '.json');
      if (!data || !data.books.length) throw new Error('formato');
      data.id = onlineId(t);
      data.abbr = t.abbreviation.toUpperCase().slice(0, 10);
      data.name = t.translation;
      data.lang = t.lang || '';
      data.license = `${t.distribution_license} · getBible.net`;
      btn.textContent = 'Guardando…';
      const res = await fetch('/api/biblias', { method: 'POST', body: JSON.stringify(data) });
      if (!res.ok) throw new Error(await res.text());
      versions = (await res.json()).list || [];
      sortVersions();
      cache.delete(data.id);
      renderVersions();
      btn.textContent = '✓ Instalada';
      toastMsg(`«${t.translation}» descargada`);
    } catch {
      btn.disabled = false;
      btn.textContent = 'Reintentar';
      toastMsg('No se pudo descargar. Revisa la conexión a internet.');
    }
  }
  $('bibOnlineFilter').addEventListener('input', renderOnline);
  $('bibOnlineFilter').addEventListener('keydown', (e) => e.stopPropagation());
  $('bibOnlineList').addEventListener('click', (e) => { const b = e.target.closest('[data-get]'); if (b && !b.disabled) downloadOnline(b); });
  $('bibOnlineClose').addEventListener('click', () => $('bibOnline').classList.remove('open'));
  $('bibOnline').addEventListener('click', (e) => { if (e.target === $('bibOnline')) $('bibOnline').classList.remove('open'); });
  $('bibVersions').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      if (!confirm('¿Quitar esta versión importada?')) return;
      const r = await (await fetch('/api/biblias/' + del.dataset.del, { method: 'DELETE' })).json();
      versions = r.list || [];
      sortVersions();
      cache.delete(del.dataset.del);
      if (bible && bible.id === del.dataset.del) { bible = null; loadList(); } else renderVersions();
      return;
    }
    if (e.target.closest('#bibImportBtn')) { $('bibFile').click(); return; }
    if (e.target.closest('#bibOnlineBtn')) { openOnline(); return; }
    const b = e.target.closest('[data-ver]');
    if (b) { await openVersion(b.dataset.ver); b.blur(); }
  });

  // ---- Libros (con filtro), favoritos e historial ----
  function renderBooks() {
    if (!bible) return;
    const f = norm($('bibFilter').value);
    const item = (b) => `<button type="button" data-book="${b.n}" class="${b.n === bookN ? 'on' : ''}">${esc(b.name)}</button>`;
    const pass = (b) => !f || norm(b.name).includes(f) || norm(BOOKS[b.n - 1] || '').includes(f);
    const ot = bible.books.filter((b) => b.n <= OT && pass(b));
    const nt = bible.books.filter((b) => b.n > OT && pass(b));
    $('bibBooks').innerHTML =
      `<div class="bib-col"><div class="bib-colhead">Antiguo Testamento</div>${ot.map(item).join('') || '<div class="bib-none">—</div>'}</div>` +
      `<div class="bib-col"><div class="bib-colhead">Nuevo Testamento</div>${nt.map(item).join('') || '<div class="bib-none">—</div>'}</div>`;
  }
  $('bibFilter').addEventListener('input', renderBooks);
  $('bibFilterClear').addEventListener('click', () => { $('bibFilter').value = ''; renderBooks(); $('bibFilter').focus(); });
  $('bibBooks').addEventListener('click', (e) => {
    const b = e.target.closest('[data-book]');
    if (!b) return;
    bookN = Number(b.dataset.book);
    chap = 1;
    selVerse = 0;
    renderBooks();
    renderChapters();
    renderChapter();
  });
  function renderRefs(list, empty) {
    const what = leftTab === 'favs' ? 'favoritos' : 'historial';
    $('bibRefs').innerHTML = list.length
      ? `<div class="bib-refhead"><span>${list.length} en ${what}</span><button type="button" class="bib-clearall" data-clearall>Borrar todo</button></div>` +
        list.map((r, i) => `<div class="bib-ref"><button type="button" data-ref="${i}"><b>${esc(refLabel(r))}</b><span>${esc(verseText(r.b, r.c, r.v).slice(0, 90))}</span></button>` +
          `<button type="button" class="bib-x" data-delref="${i}" title="Quitar del ${what}" aria-label="Quitar del ${what}">✕</button></div>`).join('')
      : `<div class="bib-none">${empty}</div>`;
    $('bibRefs').dataset.kind = leftTab;
  }
  const refLabel = (r) => refOf(r.b, r.c, r.v);
  const favs = () => (Array.isArray(settings().favs) ? settings().favs : []);
  const history = () => (Array.isArray(settings().history) ? settings().history : []);
  function renderLeft() {
    document.querySelectorAll('#bibLeftTabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === leftTab));
    $('bibBookBox').hidden = leftTab !== 'libros';
    $('bibRefs').hidden = leftTab === 'libros';
    if (leftTab === 'favs') renderRefs(favs(), 'Aún no hay favoritos. Elige un versículo y pulsa ★.');
    if (leftTab === 'hist') renderRefs(history(), 'Aquí aparecen los versículos que pongas en pantalla.');
  }
  $('bibLeftTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) { leftTab = b.dataset.tab; renderLeft(); }
  });
  $('bibRefs').addEventListener('click', (e) => {
    const key = leftTab === 'favs' ? 'favs' : 'history';
    const list = leftTab === 'favs' ? favs() : history();
    const del = e.target.closest('[data-delref]');
    if (del) {
      const i = Number(del.dataset.delref);
      saveSettings({ [key]: list.filter((_, j) => j !== i) });
      return;
    }
    if (e.target.closest('[data-clearall]')) {
      if (!confirm(leftTab === 'favs' ? '¿Borrar todos los favoritos?' : '¿Borrar todo el historial de versículos?')) return;
      saveSettings({ [key]: [] });
      return;
    }
    const b = e.target.closest('[data-ref]');
    if (!b) return;
    const r = (leftTab === 'favs' ? favs() : history())[Number(b.dataset.ref)];
    if (r) goTo(r.b, r.c, r.v, true);
  });

  // ---- Capítulos ----
  function renderChapters() {
    const b = bookOf(bookN);
    $('bibChapTitle').textContent = b ? `Capítulos de: ${b.name}` : '';
    $('bibChapters').innerHTML = b ? b.ch.map((_, i) => `<button type="button" data-ch="${i + 1}" class="${i + 1 === chap ? 'on' : ''}">${i + 1}</button>`).join('') : '';
  }
  $('bibChapters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ch]');
    if (!b) return;
    chap = Number(b.dataset.ch);
    selVerse = 0;
    renderChapters();
    renderChapter();
  });

  // ---- Texto del capítulo (o resultados de búsqueda) ----
  const live = () => { const s = (Timer.state && Timer.state.screen) || {}; return s.songId === 'biblia' && s.text ? s : null; };
  function renderChapter() {
    const b = bookOf(bookN);
    $('bibResults').hidden = true;
    $('bibText').hidden = false;
    if (!b) { $('bibText').innerHTML = ''; return; }
    const verses = b.ch[chap - 1] || [];
    const lv = live();
    $('bibTitulo').textContent = `${b.name} ${chap}`;
    $('bibText').innerHTML = verses.map((t, i) => (!t ? '' :
      `<button type="button" class="bib-v${lv && lv.bib && lv.bib.b === bookN && lv.bib.c === chap && lv.bib.v === i + 1 ? ' on-air' : ''}${selVerse === i + 1 ? ' bib-sel' : ''}" data-v="${i + 1}"><span class="n">${i + 1}</span><span class="t">${esc(t)}</span><span class="bib-mas" data-mas title="Agregar en apuntes">＋</span></button>`)).join('');
    const cual = lv && lv.bib ? lv.bib : selVerse ? { b: bookN, c: chap, v: selVerse } : null;
    $('bibFav').classList.toggle('on', !!cual && favs().some((f) => f.b === cual.b && f.c === cual.c && f.v === cual.v));
    const target = $('bibText').querySelector('.on-air') || $('bibText').querySelector('.bib-sel');
    if (target) target.scrollIntoView({ block: 'nearest' });
    else $('bibText').scrollTop = 0;
  }
  $('bibText').addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (b && e.target.closest('[data-mas]')) { alApunte({ b: bookN, c: chap, v: Number(b.dataset.v) }); b.blur(); return; }
    if (b) goLive(bookN, chap, Number(b.dataset.v));
  });

  // ---- En pantalla ----
  // Siguiente versículo: el que sigue en el capítulo o el primero del capítulo siguiente.
  function after(n, c, v) {
    const b = bookOf(n);
    if (!b) return null;
    if (verseText(n, c, v + 1)) return { b: n, c, v: v + 1 };
    if (b.ch[c]) return { b: n, c: c + 1, v: 1 };
    return null;
  }
  function before(n, c, v) {
    if (v > 1) return { b: n, c, v: v - 1 };
    const b = bookOf(n);
    if (b && c > 1) return { b: n, c: c - 1, v: b.ch[c - 2].length };
    return null;
  }
  // Lo que se pone en pantalla para un versículo.
  function versePatch(n, c, v) {
    const text = verseText(n, c, v);
    if (!text) return null;
    const ref = `${refOf(n, c, v)} · ${bible.abbr || bible.id.toUpperCase()}`;
    // Con versículos no se muestra el siguiente debajo (eso queda solo para los cantos).
    return { songId: 'biblia', index: v, text, next: '', title: ref, ref, group: '', bib: { b: n, c, v, ver: bible.id } };
  }
  function goLive(n, c, v, enviar) {
    const patch = versePatch(n, c, v);
    if (!patch) return;
    // «Enviar»: además, las pantallas pasan a mostrar el versículo encima de la presentación.
    // Con la presentación en las pantallas basta tocar el versículo: se pone encima de ella.
    if (!enviar && slotsOf(Timer.state).some((x) => x.source === 'media' && x.media && (x.media.ppt || x.media.deviceId === PPT_ID))) enviar = envioDests();
    if (enviar) Timer.actions.bibliaEnviar(enviar, patch);
    else Timer.actions.setScreen(patch);
    bookN = n; chap = c; selVerse = v;
    // Historial: los últimos 30, sin repetir.
    const h = [{ b: n, c, v }, ...history().filter((r) => !(r.b === n && r.c === c && r.v === v))].slice(0, 30);
    saveSettings({ history: h });
  }
  function goTo(n, c, v, liveToo) {
    bookN = n; chap = c; selVerse = v || 0;
    renderBooks(); renderChapters(); renderChapter();
    if (liveToo && v) goLive(n, c, v);
  }
  function step(dir) {
    const lv = live();
    const cur = lv && lv.bib ? lv.bib : selVerse ? { b: bookN, c: chap, v: selVerse } : null;
    if (!cur) { if (dir > 0) goLive(bookN, chap, 1); return; }
    const t = dir > 0 ? after(cur.b, cur.c, cur.v) : before(cur.b, cur.c, cur.v);
    if (t) goTo(t.b, t.c, t.v, true);
  }
  $('bibPrev').addEventListener('click', () => step(-1));
  $('bibNext').addEventListener('click', () => step(1));
  // Copiar versículo: el que está en pantalla o, si no hay, el elegido en la lista.
  async function copyVerse() {
    const lv = live();
    const r = lv && lv.bib ? lv.bib : selVerse ? { b: bookN, c: chap, v: selVerse } : null;
    const text = r && verseText(r.b, r.c, r.v);
    if (!text) { toastMsg('Elige un versículo primero'); return; }
    const out = `${text}\n${refOf(r.b, r.c, r.v)} (${bible.abbr || bible.id.toUpperCase()})`;
    try { await navigator.clipboard.writeText(out); } catch {
      const t = document.createElement('textarea');
      t.value = out; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    toastMsg(`Copiado: ${refOf(r.b, r.c, r.v)}`);
  }
  // El versículo sale hacia la derecha (solo el texto: el resaltado del renglón no se mueve) y en los apuntes entra de izquierda a derecha.
  function saleVersiculo(r) {
    if (r.b !== bookN || r.c !== chap || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const fila = $('bibText').querySelector(`.bib-v[data-v="${r.v}"]`);
    if (!fila) return;
    const f = fila.getBoundingClientRect(), z = $('bibText').getBoundingClientRect();
    if (!f.width || f.bottom < z.top + 8 || f.top > z.bottom - 8) return; // no está a la vista
    const marco = document.createElement('div'); // recorta en los bordes de la lista
    marco.className = 'bib-vuelo';
    Object.assign(marco.style, { left: z.left + 'px', width: z.width + 'px', top: z.top + 'px', height: z.height + 'px' });
    const copia = fila.cloneNode(true);
    copia.removeAttribute('data-v'); copia.tabIndex = -1;
    Object.assign(copia.style, { left: f.left - z.left + 'px', top: f.top - z.top + 'px', width: f.width + 'px', height: f.height + 'px' });
    marco.appendChild(copia);
    document.body.appendChild(marco);
    const suave = 'cubic-bezier(.5,0,.3,1)';
    copia.animate([{ transform: 'none', opacity: 1 }, { opacity: .9, offset: .35 }, { transform: `translateX(${Math.round(Math.min(320, f.width * .55))}px)`, opacity: 0 }], { duration: 560, easing: suave, fill: 'forwards' });
    fila.querySelector('.t').animate([{ opacity: 0 }, { opacity: 0, offset: .4 }, { opacity: 1 }], { duration: 760, easing: 'ease-out' });
    setTimeout(() => marco.remove(), 600);
  }
  // «Agregar en apuntes»: el versículo (el que está en pantalla o el elegido) va al escritor de abajo.
  function alApunte(r) {
    const text = r && verseText(r.b, r.c, r.v);
    if (!text) { toastMsg('Elige un versículo primero'); return; }
    if (!window.MDApuntes) return;
    saleVersiculo(r);
    window.MDApuntes.versiculo(refOf(r.b, r.c, r.v), bible.abbr || bible.id.toUpperCase(), text);
    toastMsg(`${refOf(r.b, r.c, r.v)} en tus apuntes`);
  }
  $('bibNota').addEventListener('click', () => {
    const lv = live();
    alApunte(lv && lv.bib ? lv.bib : selVerse ? { b: bookN, c: chap, v: selVerse } : null);
  });
  // «Enviar»: el versículo (el que está en pantalla o el elegido) a las salidas elegidas con ▾
  // (sin elegir: las de «Los archivos van a», o Pantalla 1 y 2), encima de la presentación de
  // PowerPoint aunque esas salidas estén en otra escena. «Quitar» (o Esc) las regresa.
  const envioDests = () => {
    const outs = outputSlots(Timer.state);
    const own = Array.isArray(Timer.state.bibliaDests) ? Timer.state.bibliaDests : null;
    const base = own || (Array.isArray(Timer.state.fileDests) ? Timer.state.fileDests : [1, 2]);
    const d = base.filter((i) => outs.includes(i));
    return d.length ? d : [outs[0]];
  };
  const SOURCE_LBL = { none: 'Sin señal', lyrics: 'Letra con fondo', lyrics2: 'Solo letra', estudio: 'Estudio', timer: 'Temporizador', fondo: 'Fondo', black: 'Negro', media: 'Archivo', nombres: 'Nombres' };
  function renderDests() {
    const s = Timer.state;
    const outs = outputSlots(s);
    const sel = new Set(envioDests());
    const slots = slotsOf(s);
    const html = outs.map((i) => `<label class="${sel.has(i) ? 'on' : ''}"><input type="checkbox" data-bdest="${i}"${sel.has(i) ? ' checked' : ''}><span>${esc(SLOT_NAMES[i])}</span><span class="scn">${esc(SOURCE_LBL[(slots[i] || {}).source] || '')}</span></label>`).join('');
    if ($('bibDestsList').dataset.html !== html) { $('bibDestsList').innerHTML = html; $('bibDestsList').dataset.html = html; }
    $('bibSendTo').textContent = '→ ' + nombres(envioDests());
  }
  const closeDests = () => { $('bibDests').hidden = true; $('bibSendPick').setAttribute('aria-expanded', 'false'); };
  $('bibSendPick').addEventListener('click', (e) => {
    e.stopPropagation();
    const open = $('bibDests').hidden;
    renderDests();
    $('bibDests').hidden = !open;
    if (open) { // junto al botón, sin salirse de la ventana
      const b = $('bibSendPick').getBoundingClientRect(), d = $('bibDests');
      d.style.left = Math.max(8, Math.min(b.right - d.offsetWidth, innerWidth - d.offsetWidth - 8)) + 'px';
      d.style.top = Math.max(8, Math.min(b.bottom + 8, innerHeight - d.offsetHeight - 8)) + 'px';
    }
    $('bibSendPick').setAttribute('aria-expanded', String(open));
  });
  $('bibDests').addEventListener('click', (e) => e.stopPropagation());
  $('bibDests').addEventListener('change', (e) => {
    const box = e.target.closest('[data-bdest]');
    if (!box) return;
    const i = Number(box.dataset.bdest);
    const outs = outputSlots(Timer.state);
    const cur = envioDests();
    const next = (box.checked ? [...cur, i] : cur.filter((x) => x !== i)).sort((a, z) => outs.indexOf(a) - outs.indexOf(z));
    if (!next.length) { box.checked = true; toastMsg('Deja marcada al menos una salida'); return; }
    Timer.actions.setBibliaDests(next);
    if (Timer.state.bibliaPrev) toastMsg(`Versículo → ${nombres(next)}`);
  });
  document.addEventListener('click', () => { if (!$('bibDests').hidden) closeDests(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('bibDests').hidden) { closeDests(); e.stopPropagation(); } }, true);
  Timer.onChange(() => { try { renderDests(); } catch {} });
  const nombres = (list) => (list.length <= 1 ? SLOT_NAMES[list[0]] : list.slice(0, -1).map((i) => SLOT_NAMES[i]).join(', ') + ' y ' + SLOT_NAMES[list[list.length - 1]]);
  function enviar() {
    const lv = live();
    const dests = envioDests();
    if (lv && lv.bib) Timer.actions.bibliaEnviar(dests);
    else if (selVerse) goLive(bookN, chap, selVerse, dests);
    else { toastMsg('Elige un versículo primero'); return; }
    toastMsg(`Versículo → ${nombres(dests)} (Quitar regresa a la presentación)`);
  }
  $('bibSend').addEventListener('click', enviar);
  $('bibClear').addEventListener('click', () => Timer.actions.bibliaQuitar());
  Timer.onChange((s) => { $('bibSend').classList.toggle('on', !!s.bibliaPrev); });
  $('bibFav').addEventListener('click', () => {
    const lv = live();
    const r = lv && lv.bib ? { b: lv.bib.b, c: lv.bib.c, v: lv.bib.v } : selVerse ? { b: bookN, c: chap, v: selVerse } : null;
    if (!r) { toastMsg('Elige un versículo primero'); return; }
    const has = favs().some((x) => x.b === r.b && x.c === r.c && x.v === r.v);
    saveSettings({ favs: has ? favs().filter((x) => !(x.b === r.b && x.c === r.c && x.v === r.v)) : [r, ...favs()].slice(0, 100) });
    toastMsg(has ? 'Quitado de favoritos' : `★ ${refLabel(r)} en favoritos`);
  });

  // ---- Buscar: una cita («Juan 3:16», «jn 3 16», «1 cor 13:4-7») o palabras ----
  // Aunque no se escriba exacto: entiende errores al escribir el libro («jaun», «genesis»),
  // «primera de corintios», «san juan», libros sin número («corintios 13» → 1 y 2 Corintios),
  // y con palabras muestra primero los versículos más parecidos aunque falte o cambie alguna.
  const plainOf = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const wordsOf = (t) => plainOf(t).split(/[^a-z0-9ñ]+/).filter(Boolean);
  // Distancia entre dos palabras (cuántas letras hay que cambiar), con tope para ir rápido.
  function lev(a, b, max = 3) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    let pp = prev;
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let best = cur[0];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        // Dos letras al revés («jaun» por «juan») cuentan como un solo error.
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      pp = prev;
      prev = cur;
    }
    return prev[b.length];
  }
  const ORDINAL = { primera: '1', primero: '1', primer: '1', '1ra': '1', '1ro': '1', '1a': '1', i: '1', segunda: '2', segundo: '2', '2da': '2', '2do': '2', '2a': '2', ii: '2', tercera: '3', tercero: '3', '3ra': '3', '3ro': '3', '3a': '3', iii: '3' };
  const BOOK_FILLER = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'libro', 'san', 'santo', 'carta', 'epistola', 'evangelio', 'segun', 'a']);
  // «Primera de Corintios» → «1corintios»; «San Juan» → «juan»; «1 cor» → «1cor».
  function bookKey(q) {
    const w = wordsOf(q).map((x) => ORDINAL[x] || x).filter((x) => !BOOK_FILLER.has(x));
    return w.join('');
  }
  // Libros que podrían ser lo que se escribió, del más probable al menos.
  function bookCandidates(q) {
    const k = bookKey(q);
    if (!k) return [];
    const names = BOOKS.map((name, i) => [norm(name), i + 1]);
    if (bible) bible.books.forEach((b) => names.push([norm(b.name), b.n]));
    const best = new Map();
    const add = (n, s) => { if (s > (best.get(n) || 0)) best.set(n, s); };
    if (EXTRA[k]) add(EXTRA[k], 100);
    const num = /^[1-3]/.test(k);
    for (const [name, n] of names) {
      if (!name) continue;
      if (name === k) add(n, 100);
      else if (k.length >= 2 && name.startsWith(k)) add(n, 85 - (name.length - k.length) * 0.4);
      // Sin el número («corintios» → 1 y 2 Corintios).
      if (!num && /^[1-3]/.test(name) && k.length >= 3 && name.slice(1).startsWith(k)) add(n, 72);
      // Con errores al escribir («jaun», «genesis», «apocalisis»).
      if (k.length >= 3) {
        const d = Math.min(lev(k, name, 2), lev(k, name.slice(0, k.length), 2), !num && /^[1-3]/.test(name) ? lev(k, name.slice(1), 2) : 9);
        const limit = k.length >= 6 ? 2 : 1;
        if (d <= limit) add(n, 62 - d * 12);
      }
    }
    return [...best.entries()].sort((a, b) => b[1] - a[1]).map(([n, score]) => ({ n, score }));
  }
  // «juan 3 16», «1 corintios 13:4-7», «salmo 23», «genesis» (solo el libro).
  function parseQuery(q) {
    const m = /^\s*((?:[1-3]\s*)?[^\d]*?[a-zñáéíóúü][^\d]*?)\s*(?:(\d+)(?:\s*[:.,\s]\s*(\d+)(?:\s*[-–]\s*\d+)?)?)?\s*$/i.exec(q);
    if (!m) return null;
    return { book: m[1], c: m[2] ? Number(m[2]) : 0, v: m[3] ? Number(m[3]) : 0 };
  }
  // Referencias posibles (que existan en la versión abierta), con el texto para reconocerlas.
  function refSuggestions(q) {
    const p = parseQuery(q);
    if (!p || !bible) return { list: [], sure: null };
    const cands = bookCandidates(p.book).filter((x) => bookOf(x.n));
    const list = [];
    for (const { n, score } of cands.slice(0, 6)) {
      const bk = bookOf(n);
      const c = p.c || 1;
      if (!bk.ch[c - 1]) continue;
      const v = p.v && bk.ch[c - 1][p.v - 1] ? p.v : 0;
      list.push({ b: n, c, v, score, wantV: p.v, t: v ? bk.ch[c - 1][v - 1] : bk.ch[c - 1][0] || '' });
    }
    // Seguro: el mejor es claro (nombre exacto, abreviatura o inicio único) y el versículo existe.
    const top = list[0];
    const clear = top && top.score >= 80 && (!list[1] || list[1].score < top.score - 10) && (!p.v || top.v) && p.c;
    return { list, sure: clear ? top : null, hadNumbers: !!p.c };
  }
  // Índice de palabras de la versión abierta (se arma una vez por versión).
  let wordIndex = null;
  function indexOfBible() {
    if (wordIndex && wordIndex.id === bible.id) return wordIndex.rows;
    const rows = [];
    for (const b of bible.books) b.ch.forEach((verses, ci) => verses.forEach((t, vi) => { if (t) { const p = plainOf(t); rows.push({ b: b.n, c: ci + 1, v: vi + 1, t, p, w: p.split(/[^a-z0-9ñ]+/).filter(Boolean) }); } }));
    wordIndex = { id: bible.id, rows };
    return rows;
  }
  const STOP = new Set(['de', 'la', 'el', 'los', 'las', 'y', 'a', 'en', 'que', 'un', 'una', 'por', 'con', 'para', 'su', 'sus', 'al', 'del', 'se', 'lo', 'mi', 'tu', 'es', 'no', 'me', 'te', 'le', 'o']);
  // Qué tan parecida es una palabra del versículo a una buscada: 3 igual, 2.2 empieza igual,
  // 1.6 la contiene, 1.4 un error de letra, 0 nada.
  // Palabras que cambian según la versión (la Reina-Valera antigua dice «Jehová», «caridad»…).
  const SYN = { senor: ['jehova'], jehova: ['senor'], amor: ['caridad'], caridad: ['amor'], ustedes: ['vosotros', 'os'], vosotros: ['ustedes'], misericordia: ['piedad'], fiel: ['fidelidad'], salvacion: ['salud'], bendito: ['bendecido'] };
  function termHit(term, words, plain) {
    const s = termHit1(term, words, plain);
    if (s >= 3) return s;
    const alt = SYN[term.replace(/ñ/g, 'n')];
    return alt ? Math.max(s, ...alt.map((x) => termHit1(x, words, plain) * 0.9)) : s;
  }
  function termHit1(term, words, plain) {
    let best = 0;
    for (const w of words) {
      if (w === term) return 3;
      if (term.length >= 3 && w.startsWith(term)) best = Math.max(best, 2.2);
      else if (term.length >= 4 && w.length >= 4 && term.startsWith(w) && term.length - w.length <= 2) best = Math.max(best, 2);
      else if (term.length >= 4 && w[0] === term[0] && Math.abs(w.length - term.length) <= 1 && lev(w, term, 1) <= 1) best = Math.max(best, 1.4);
    }
    if (!best && term.length >= 4 && plain.includes(term)) best = 1.6;
    return best;
  }
  // ¿Es la misma palabra? (igual, que empieza igual, la del sinónimo o con un error de letra)
  function sameWord(q, w) {
    if (q === w) return true;
    const alt = SYN[q.replace(/ñ/g, 'n')];
    if (alt && alt.includes(w.replace(/ñ/g, 'n'))) return true;
    if (q.length >= 4 && w.startsWith(q)) return true;
    return q.length >= 5 && w[0] === q[0] && Math.abs(w.length - q.length) <= 1 && lev(w, q, 1) <= 1;
  }
  function wordSearch(q) {
    const all = wordsOf(q);
    let terms = all.filter((w) => !STOP.has(w) && w.length > 1);
    if (!terms.length) terms = all;
    if (!terms.length) return { found: [], exact: 0 };
    const phrase = all.join(' ');
    const need = Math.max(1, Math.ceil(terms.length * 0.6));
    const found = [];
    for (const r of indexOfBible()) {
      if ((testament === 'ot' && r.b > OT) || (testament === 'nt' && r.b <= OT)) continue;
      let sum = 0, hit = 0;
      for (const term of terms) { const s = termHit(term, r.w, r.p); if (s) { sum += s; hit++; } }
      if (hit < need) continue;
      const allIn = hit === terms.length;
      // Palabras seguidas en el mismo orden («es mi pastor»): así se recuerdan los versículos.
      let pairs = 0;
      for (let i = 0; i + 1 < all.length; i++) {
        const x = all[i], y = all[i + 1];
        for (let j = 0; j + 1 < r.w.length; j++) if (sameWord(x, r.w[j]) && sameWord(y, r.w[j + 1])) { pairs++; break; }
      }
      const score = sum + (allIn ? 4 : 0) + pairs * 1.6 + (all.length > 1 && r.p.includes(phrase) ? 8 : 0) - r.w.length * 0.01;
      found.push({ b: r.b, c: r.c, v: r.v, t: r.t, score, allIn });
    }
    found.sort((x, y) => y.score - x.score || x.b - y.b || x.c - y.c || x.v - y.v);
    return { found: found.slice(0, 150), exact: found.filter((x) => x.allIn).length, terms };
  }
  // Resalta en el texto las palabras que coinciden con lo buscado.
  function highlight(text, terms) {
    if (!terms || !terms.length) return esc(text);
    return String(text).split(/(\s+)/).map((part) => {
      const w = wordsOf(part)[0];
      const hit = w && terms.some((t) => sameWord(t, w) || (t.length >= 3 && w.startsWith(t)) || (t.length >= 4 && w[0] === t[0] && Math.abs(w.length - t.length) <= 1 && lev(w, t, 1) <= 1));
      return hit ? `<mark>${esc(part)}</mark>` : esc(part);
    }).join('');
  }
  // ---- Búsqueda tipo Google: temas y versículos más conocidos (datos de OpenBible.info, CC BY 4.0) ----
  let extra = null;
  const popMap = new Map();
  {
    const s = document.createElement('script');
    s.src = '/biblia-busqueda.js';
    s.onload = () => {
      extra = window.BIBLIA_BUSQUEDA || null;
      ((extra && extra.popular) || []).forEach((p) => popMap.set(p[0] + ':' + p[1] + ':' + p[2], p[3]));
    };
    document.head.appendChild(s);
  }
  const NUMW = { uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100 };
  // «juan tres dieciséis» → «juan 3 16»; «salmo ciento diecinueve» → «salmo 119». Las palabras
  // antes del primer número se dejan (así «primera de juan» sigue siendo el libro).
  function numberWords(q) {
    const w = wordsOf(q);
    const out = [];
    let n = null, seen = false;
    for (let i = 0; i < w.length; i++) {
      const v = NUMW[w[i]];
      if (v != null && (seen || out.length)) {
        seen = true;
        if (n != null && (n % 10 === 0 || n >= 100) && v < (n >= 100 ? 100 : 10)) n += v;
        else { if (n != null) out.push(String(n)); n = v; }
      } else if (w[i] === 'y' && n != null && NUMW[w[i + 1]] != null) continue;
      else { if (n != null) { out.push(String(n)); n = null; } out.push(w[i]); }
    }
    if (n != null) out.push(String(n));
    return seen ? out.join(' ') : q;
  }
  // «versículos de fe», «qué dice la biblia sobre la ansiedad», «perdón» → el tema.
  function topicOf(q) {
    if (!extra) return null;
    let k = wordsOf(q).join(' ')
      .replace(/^(que dice la biblia (sobre|de|acerca de)|versiculos?|textos?|citas?|pasajes?|biblia|palabras?)\s*(biblicos?|biblicas?)?\s*(de|del|sobre|para|acerca de|con)?\s*/, '')
      .replace(/^(la|el|los|las)\s+/, '').trim();
    if (!k) return null;
    const exact = extra.temas.find((t) => t.k.includes(k)) ||
      (k.length >= 4 ? extra.temas.find((t) => t.k.some((x) => x.length >= 4 && (x === k.replace(/s$/, '') || x.replace(/s$/, '') === k))) : null);
    if (exact) return exact;
    // Solo si se pidieron versículos/temas («versículos para dar ánimo»): la palabra clave más larga que aparezca.
    if (k === wordsOf(q).join(' ')) return null;
    const pad = ' ' + k + ' ';
    let best = null, len = 0;
    for (const t of extra.temas) for (const x of t.k) if (x.length > len && x.length >= 4 && pad.includes(' ' + x + ' ')) { best = t; len = x.length; }
    return best;
  }
  function search() {
    const q0 = $('bibSearch').value.trim();
    if (!q0 || !bible) return;
    const q = numberWords(q0);
    const tema = topicOf(q0);
    const refs = tema ? { list: [], sure: null } : refSuggestions(q);
    // Cita clara: va directo (como siempre).
    if (refs.sure) {
      goTo(refs.sure.b, refs.sure.c, refs.sure.v, !!refs.sure.v);
      if (!refs.sure.v) toastMsg(`${bookName(refs.sure.b)} ${refs.sure.c}`);
      return;
    }
    // Con números («jaun 3 16») son casi seguro referencias; sin números también se buscan palabras.
    const words = refs.hadNumbers && refs.list.length ? { found: [], exact: 0, terms: [] } : wordSearch(q);
    const refRows = refs.list.map((r, i) => `<button type="button" class="bib-v bib-ref" data-ref="${i}"><span class="n">${esc(r.v ? refOf(r.b, r.c, r.v) : `${bookName(r.b)} ${r.c}`)}</span><span class="t">${r.wantV && !r.v ? '<i>Ese versículo no existe en este capítulo · </i>' : ''}${esc(r.t)}</span></button>`).join('');
    // Los versículos más conocidos suben primero (a igual coincidencia).
    if (popMap.size && words.found.length) {
      words.found.forEach((r) => { r.score += (popMap.get(r.b + ':' + r.c + ':' + r.v) || 0) * 0.06; });
      words.found.sort((x, y) => y.score - x.score);
    }
    const temaList = tema ? tema.p.filter((p) => bookOf(p[0]) && verseText(p[0], p[1], p[2])) : [];
    const temaRows = temaList.map((p, i) => `<button type="button" class="bib-v" data-tema="${i}"><span class="n">${esc(refOf(p[0], p[1], p[2]))}${p[3] ? '-' + p[3] : ''}</span><span class="t">${esc(verseText(p[0], p[1], p[2]))}${p[3] ? ' …' : ''}</span></button>`).join('');
    const n = words.found.length;
    $('bibText').hidden = true;
    $('bibTitulo').textContent = 'Resultados';
    $('bibResults').hidden = false;
    $('bibResults').innerHTML =
      (temaRows ? `<h2>Tema: ${esc(tema.es)} · los más usados</h2>${temaRows}<p class="bib-none" style="font-size:11px">Temas: OpenBible.info (CC BY 4.0)</p>` : '') +
      (refRows ? `<h2>¿Buscabas…?</h2>${refRows}` : '') +
      ((refs.hadNumbers && refs.list.length) || (temaRows && !n) ? '' : `<h2>${n ? (words.exact ? `${n >= 150 ? 'Más de 150' : n} resultado${n === 1 ? '' : 's'} para «${esc(q)}»` : `No está exacto «${esc(q)}» · los más parecidos`) : `Sin resultados para «${esc(q)}»`}</h2>` +
        words.found.map((r, i) => `<button type="button" class="bib-v${r.allIn ? '' : ' near'}" data-res="${i}"><span class="n">${esc(refOf(r.b, r.c, r.v))}</span><span class="t">${highlight(r.t, words.terms)}</span></button>`).join('')) +
      (!refRows && !n ? '<p class="bib-none">Prueba con otras palabras o con una cita, por ejemplo «Juan 3:16» o «salmo 23».</p>' : '');
    $('bibResults').onclick = (e) => {
      const tb = e.target.closest('[data-tema]');
      if (tb) { const p = temaList[Number(tb.dataset.tema)]; goTo(p[0], p[1], p[2], true); return; }
      const rb = e.target.closest('[data-ref]');
      if (rb) { const r = refs.list[Number(rb.dataset.ref)]; goTo(r.b, r.c, r.v, !!r.v); return; }
      const b = e.target.closest('[data-res]');
      if (b) { const r = words.found[Number(b.dataset.res)]; goTo(r.b, r.c, r.v, true); }
    };
  }
  // La lupa: se abre para escribir y se cierra con ✕, Esc o al salir sin haber escrito nada.
  function lupa(abrir) {
    $('bibBusca').classList.toggle('abierta', abrir);
    $('bibLupa').setAttribute('aria-expanded', String(abrir));
    $('bibSearch').tabIndex = $('bibTestament').tabIndex = $('bibSearchX').tabIndex = abrir ? 0 : -1;
    if (abrir) { $('bibSearch').focus({ preventScroll: true }); $('bibSearch').select(); return; }
    $('bibSearch').value = '';
    $('bibSearch').blur();
    if (!$('bibResults').hidden) renderChapter();
  }
  window.MDLupaBiblia = () => lupa(true); // el recorrido la abre solo
  $('bibSearch').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); search(); }
    else if (e.key === 'Escape') { e.preventDefault(); lupa(false); }
    e.stopPropagation();
  });
  $('bibLupa').addEventListener('click', () => { if ($('bibBusca').classList.contains('abierta') && $('bibSearch').value.trim()) search(); else lupa(true); });
  $('bibSearchX').addEventListener('click', () => lupa(false));
  $('bibBusca').addEventListener('focusout', (e) => { if (!$('bibBusca').contains(e.relatedTarget) && !$('bibSearch').value.trim() && document.hasFocus()) lupa(false); });
  $('bibTestament').addEventListener('change', (e) => { testament = e.target.value; });

  // ---- Importar una versión desde un archivo (getBible .json, formato de la app o Zefania .xml) ----
  $('bibFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    toastMsg('Leyendo la versión…');
    let data = null;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    try {
      data = ext === 'bbli' || ext === 'bblx' ? bibliaESword(await file.arrayBuffer(), file.name) : parseBibleFile(await file.text(), file.name);
    } catch (err) {
      if (err && err.message === 'protegida') { toastMsg('Esa Biblia de e-Sword está protegida (su texto viene cifrado) y no se puede importar.'); return; }
      data = null;
    }
    if (!data || !data.books.length) { toastMsg('No se reconoce el archivo. Usa una Biblia en .json (getBible), .xml (Zefania) o de e-Sword (.bbli, .bblx).'); return; }
    const res = await fetch('/api/biblias', { method: 'POST', body: JSON.stringify(data) });
    if (!res.ok) { toastMsg('No se pudo importar: ' + (await res.text())); return; }
    versions = (await res.json()).list || [];
    sortVersions();
    cache.delete(data.id);
    toastMsg(`Versión «${data.abbr}» importada`);
    await openVersion(data.id);
  });
  function parseBibleFile(text, fileName) {
    const base = fileName.replace(/\.[^.]+$/, '');
    const id = norm(base).slice(0, 20) || 'importada';
    if (/^\s*</.test(text)) {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      const root = doc.querySelector('XMLBIBLE, xmlbible');
      const books = [...doc.querySelectorAll('BIBLEBOOK, biblebook')].map((bk) => {
        const ch = [];
        bk.querySelectorAll('CHAPTER, chapter').forEach((c) => {
          const list = [];
          c.querySelectorAll('VERS, vers').forEach((v) => { list[Number(v.getAttribute('vnumber')) - 1] = v.textContent.replace(/\s+/g, ' ').trim(); });
          ch[Number(c.getAttribute('cnumber')) - 1] = Array.from(list, (t) => t || '');
        });
        return { n: Number(bk.getAttribute('bnumber')), name: bk.getAttribute('bname') || BOOKS[Number(bk.getAttribute('bnumber')) - 1] || '', ch: Array.from(ch, (c) => c || []) };
      }).filter((b) => b.n >= 1 && b.n <= 66);
      return { id, abbr: base.toUpperCase().slice(0, 10), name: (root && root.getAttribute('biblename')) || base, lang: '', license: 'Importada', books };
    }
    const j = JSON.parse(text);
    if (Array.isArray(j.books) && j.books[0] && j.books[0].ch) return { ...j, id: BIBLE_OK(j.id) ? j.id : id };
    if (Array.isArray(j.books) && j.books[0] && j.books[0].chapters) {
      const books = j.books.map((b) => {
        const ch = [];
        b.chapters.forEach((c) => {
          const list = [];
          (c.verses || []).forEach((v) => { list[v.verse - 1] = String(v.text || '').replace(/\s+/g, ' ').trim(); });
          ch[c.chapter - 1] = Array.from(list, (t) => t || '');
        });
        return { n: b.nr, name: b.name, ch: Array.from(ch, (c) => c || []) };
      });
      return { id: norm(j.abbreviation || '').slice(0, 20) || id, abbr: String(j.abbreviation || base).toUpperCase().slice(0, 10), name: j.translation || base, lang: j.lang || '', license: 'Importada', books };
    }
    return null;
  }
  const BIBLE_OK = (s) => /^[a-z0-9-]{2,24}$/.test(s || '');

  // ---- Lector de archivos SQLite (solo lectura) para las Biblias de e-Sword (.bbli, .bblx) ----
  // Lee las tablas directo del archivo, sin programas extra: páginas del árbol B, registros y
  // páginas de desborde. Devuelve leerSqlite(buf).tabla('Bible') → filas con sus columnas.
  function leerSqlite(buf) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    if (new TextDecoder().decode(u8.subarray(0, 15)) !== 'SQLite format 3') throw new Error('no es SQLite');
    let tam = dv.getUint16(16); if (tam === 1) tam = 65536;
    const util = tam - u8[20];
    const cod = dv.getUint32(56);
    const txt = new TextDecoder(cod === 2 ? 'utf-16le' : cod === 3 ? 'utf-16be' : 'utf-8');
    const varint = (p) => {
      let v = 0;
      for (let i = 0; i < 8; i++) { const b = u8[p + i]; v = v * 128 + (b & 0x7f); if (b < 0x80) return [v, p + i + 1]; }
      return [v * 256 + u8[p + 8], p + 9];
    };
    const inicio = (n) => (n - 1) * tam;
    // Los datos de una celda (con sus páginas de desborde si no caben en la página).
    function datos(p, largo) {
      const X = util - 35;
      if (largo <= X) return u8.subarray(p, p + largo);
      const M = Math.floor(((util - 12) * 32) / 255) - 23;
      const K = M + ((largo - M) % (util - 4));
      const local = K <= X ? K : M;
      const out = new Uint8Array(largo);
      out.set(u8.subarray(p, p + local));
      let hecho = local, sig = dv.getUint32(p + local), vueltas = 0;
      while (sig && hecho < largo && vueltas++ < 1e6) {
        const o = inicio(sig);
        const n = Math.min(util - 4, largo - hecho);
        out.set(u8.subarray(o + 4, o + 4 + n), hecho);
        hecho += n; sig = dv.getUint32(o);
      }
      return out;
    }
    function registro(r) {
      const rv = new DataView(r.buffer, r.byteOffset, r.byteLength);
      let [h, p] = varintDe(r, 0);
      const tipos = [];
      while (p < h) { const [t, q] = varintDe(r, p); tipos.push(t); p = q; }
      let d = h;
      return tipos.map((t) => {
        if (t === 0 || t === 10 || t === 11) return null;
        if (t === 8) return 0;
        if (t === 9) return 1;
        if (t >= 1 && t <= 6) {
          const n = [0, 1, 2, 3, 4, 6, 8][t];
          let v = 0;
          for (let i = 0; i < n; i++) v = v * 256 + r[d + i];
          if (r[d] & 0x80) v -= 2 ** (8 * n);
          d += n; return v;
        }
        if (t === 7) { const v = rv.getFloat64(d); d += 8; return v; }
        const n = (t - (t % 2 ? 13 : 12)) / 2;
        const s = r.subarray(d, d + n); d += n;
        return t % 2 ? txt.decode(s) : s;
      });
    }
    function varintDe(a, p) {
      let v = 0;
      for (let i = 0; i < 8; i++) { const b = a[p + i]; v = v * 128 + (b & 0x7f); if (b < 0x80) return [v, p + i + 1]; }
      return [v * 256 + a[p + 8], p + 9];
    }
    // Recorre la tabla que empieza en la página «raiz» (en orden).
    function filas(raiz) {
      const res = [];
      const pila = [raiz];
      let vueltas = 0;
      while (pila.length && vueltas++ < 5e6) {
        const n = pila.pop();
        const o = n === 1 ? 100 : inicio(n);
        const tipo = u8[o];
        const celdas = dv.getUint16(o + 3);
        const cab = tipo === 0x05 ? 12 : 8;
        const base = inicio(n);
        if (tipo === 0x05) {
          const hijos = [];
          for (let i = 0; i < celdas; i++) hijos.push(dv.getUint32(base + dv.getUint16(o + cab + 2 * i)));
          hijos.push(dv.getUint32(o + 8));
          for (let i = hijos.length - 1; i >= 0; i--) pila.push(hijos[i]);
        } else if (tipo === 0x0d) {
          for (let i = 0; i < celdas; i++) {
            let p = base + dv.getUint16(o + cab + 2 * i);
            let largo, id;
            [largo, p] = varint(p);
            [id, p] = varint(p);
            res.push([id, registro(datos(p, largo))]);
          }
        }
      }
      return res;
    }
    const maestro = filas(1).map(([, r]) => ({ tipo: r[0], nombre: r[1], raiz: r[3], sql: r[4] || '' }));
    function columnas(sql) {
      const m = /\(([\s\S]*)\)/.exec(sql);
      if (!m) return [];
      const partes = []; let prof = 0, act = '';
      for (const c of m[1]) { if (c === '(') prof++; if (c === ')') prof--; if (c === ',' && !prof) { partes.push(act); act = ''; } else act += c; }
      partes.push(act);
      return partes.map((x) => x.trim()).filter((x) => x && !/^(primary|unique|check|foreign|constraint)\b/i.test(x))
        .map((x) => ({ nombre: x.split(/\s+/)[0].replace(/^["'`[]|["'`\]]$/g, ''), esId: /integer\s+primary\s+key/i.test(x) }));
    }
    return {
      tablas: maestro.filter((t) => t.tipo === 'table').map((t) => t.nombre),
      tabla(nombre) {
        const t = maestro.find((x) => x.tipo === 'table' && String(x.nombre).toLowerCase() === nombre.toLowerCase());
        if (!t) return null;
        const cols = columnas(t.sql);
        return filas(t.raiz).map(([id, r]) => {
          const o = {};
          cols.forEach((c, i) => { o[c.nombre] = c.esId && r[i] == null ? id : r[i]; });
          return o;
        });
      },
    };
  }
  // Texto de un versículo de e-Sword (en RTF en las .bblx, en HTML en las .bbli): deja solo las
  // palabras del versículo. Quita los títulos de sección (centrados), las llamadas a notas
  // (superíndices), los rangos «(1-3)» y las referencias de otra numeración «(1:15)».
  const CP1252 = new TextDecoder('windows-1252');
  function rtfATexto(s) {
    const pila = [{ t: '', fuera: false }];
    let i = 0;
    const g = () => pila[pila.length - 1];
    while (i < s.length) {
      const c = s[i];
      if (c === '{') { pila.push({ t: '', fuera: g().fuera }); i++; continue; }
      if (c === '}') {
        if (pila.length > 1) {
          const x = pila.pop();
          // Título de salmo en cursiva seguido de salto («Himno de David»): se le pone punto para
          // que no se junte con el versículo («Himno de David Tú, Dios mío…»).
          if (x.cursiva && /[A-Za-zÁÉÍÓÚáéíóúñÑ]\s*$/.test(x.t) && /^\s*\\par\b/.test(s.slice(i + 1))) x.t = x.t.replace(/\s*$/, '.');
          if (!x.fuera && !/^\s*\([\d\s\-–—,.:;ab]+\)\s*$/.test(x.t)) g().t += x.t;
        }
        i++; continue;
      }
      if (c === '\\') {
        const n = s[i + 1];
        if (n === '\\' || n === '{' || n === '}') { g().t += n; i += 2; continue; }
        if (n === "'") { g().t += CP1252.decode(new Uint8Array([parseInt(s.substr(i + 2, 2), 16) || 32])); i += 4; continue; }
        // \tab y \line a veces vienen pegados a la palabra siguiente («\tabSera»): se separan.
        const pegado = /^(tab|line)/.exec(s.slice(i + 1));
        const m = pegado && !/^(tab|line)(-?\d| |\\|\{|\}|$)/.test(s.slice(i + 1)) ? [pegado[0], pegado[0], ''] : /^([a-zA-Z]+)(-?\d*) ?/.exec(s.slice(i + 1));
        if (!m) { i += 2; continue; }
        i += 1 + m[0].length;
        const w = m[1].toLowerCase();
        if (w === 'par' || w === 'line' || w === 'tab') g().t += ' ';
        else if (w === 'u') { g().t += String.fromCharCode((Number(m[2]) + 65536) % 65536); if (s[i] === '?') i++; }
        else if (w === 'i' && m[2] !== '0') g().cursiva = true;
        else if (w === 'qc' || w === 'qr' || w === 'super' || (w === 'cf' && m[2] === '10')) g().fuera = true;
        continue;
      }
      if (c !== '\r' && c !== '\n') g().t += c;
      i++;
    }
    while (pila.length > 1) { const x = pila.pop(); if (!x.fuera) g().t += x.t; }
    return pila[0].t;
  }
  function limpiarESword(s) {
    let t = String(s == null ? '' : s);
    if (/[\\{}]/.test(t)) t = rtfATexto(t);
    return t
      .replace(/<(sup|num|n)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&([a-z])(acute|tilde|uml|grave|circ);/gi, (_, l, m) => (l + { acute: '\u0301', tilde: '\u0303', uml: '\u0308', grave: '\u0300', circ: '\u0302' }[m]).normalize('NFC'))
      // Rangos de versículos que la TLA deja dentro del texto: «(1-2) David compuso…».
      .replace(/(^|\s)\(\d+[-–]\d+\)(?=\s)/g, ' ')
      // La LBLA marca con * el «presente histórico» (dijo*): en pantalla no se muestra.
      .replace(/([A-Za-zÁÉÍÓÚáéíóúÑñü])\*/g, '$1')
      .replace(/\s+/g, ' ').replace(/ ([,.;:!?»”)])/g, '$1').trim();
  }
  // Una Biblia de e-Sword (.bbli de e-Sword HD, .bblx de e-Sword para PC) al formato de MeDios.
  function bibliaESword(buf, fileName) {
    const db = leerSqlite(buf);
    const filasB = db.tabla('Bible');
    if (!filasB || !filasB.length) return null;
    const det = (db.tabla('Details') || [])[0] || {};
    const titulo = det.Title || det.Description;
    const libros = new Map();
    let raros = 0, total = 0;
    for (const f of filasB) {
      const b = Number(f.Book), c = Number(f.Chapter), v = Number(f.Verse);
      if (!(b >= 1 && b <= 66 && c >= 1 && v >= 1)) continue;
      const crudo = f.Scripture;
      // Los módulos protegidos guardan el texto cifrado (bytes, no letras): esos no se pueden usar.
      if (crudo instanceof Uint8Array) { raros++; total++; continue; }
      const t = limpiarESword(crudo);
      total++;
      if (/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(t)) raros++;
      if (!libros.has(b)) libros.set(b, []);
      const ch = libros.get(b);
      (ch[c - 1] = ch[c - 1] || [])[v - 1] = t;
    }
    if (!total || raros / total > 0.2) throw new Error('protegida');
    const base = fileName.replace(/\.[^.]+$/, '');
    const abbr = String(det.Abbreviation || base).trim();
    const books = [...libros.keys()].sort((a, b) => a - b).map((n) => ({
      n, name: BOOKS[n - 1] || '', ch: Array.from(libros.get(n), (c) => Array.from(c || [], (t) => t || '')),
    }));
    const aId = (t) => norm(t).replace(/ñ/g, 'n').slice(0, 20);
    return { id: aId(abbr).length >= 2 ? aId(abbr) : aId(base) || 'importada', abbr: abbr.toUpperCase().slice(0, 10), name: String(titulo || base).trim().slice(0, 80), lang: '', license: 'Importada', books };
  }


  // ---- Atajos: ← → anterior/siguiente versículo con Biblia abierta ----
  document.addEventListener('keydown', (e) => {
    if (!isOpen() || document.querySelector('.modal.open') || (e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]'))) return;
    if (window.grabandoAtajo) return;
    if (atajoEs(e, 'biblia-copiar') && !String(getSelection())) { e.preventDefault(); copyVerse(); return; }
    if (atajoEs(e, 'biblia-sig')) { e.preventDefault(); step(1); }
    else if (atajoEs(e, 'biblia-ant')) { e.preventDefault(); step(-1); }
    else if (atajoEs(e, 'biblia-quitar')) { e.preventDefault(); $('bibClear').click(); }
    else if (atajoEs(e, 'biblia-enviar')) { e.preventDefault(); enviar(); }
  });

  let lastKey = '';
  Timer.onChange((s) => {
    const scr = s.screen || {};
    const key = JSON.stringify([scr.songId, scr.text, scr.bib, s.bible]);
    if (key === lastKey) return;
    lastKey = key;
    const lv = live();
    $('bibVivo').hidden = !lv;
    $('bibLiveRef').textContent = lv ? lv.ref || '' : '';
    $('bibVivo').title = lv ? 'En vivo: ' + (lv.ref || '') : '';
    if (bible) { renderChapter(); renderLeft(); }
  });

  // ---- Extender: Libros y Capítulos crecen hacia abajo al poner el cursor encima (si no caben) ----
  // La sección no se mueve de su lugar ni empuja a las demás: solo se hace más alta, por encima de
  // los apuntes, hasta donde llegue su lista (o hasta el borde de abajo).
  function extender(sec, lista) {
    const bib = sec.closest('.bib');
    const padres = [];
    for (let p = sec.parentElement; p && p !== bib; p = p.parentElement) padres.push(p);
    let base = 0, t = 0, fin = 0, abierto = false, porAbrir = false;
    const alto = () => {
      const l = lista();
      if (!l) return base;
      const r = l.getBoundingClientRect();
      const abajo = Math.max(0, ...[...l.children].map((x) => x.getBoundingClientRect().bottom - r.top + l.scrollTop));
      const pide = Math.ceil(sec.offsetHeight - l.clientHeight + abajo) + 2;
      const tope = Math.floor(bib.getBoundingClientRect().bottom - sec.getBoundingClientRect().top);
      return Math.max(base, Math.min(pide, tope));
    };
    function abrir() {
      if (document.body.classList.contains('resizing') || sec.classList.contains('plegada')) return;
      const nueva = !sec.classList.contains('bib-ext');
      if (nueva) base = sec.offsetHeight;
      const h = alto();
      if (h <= base + 4) return; // todo cabe: se queda como está
      clearTimeout(fin);
      abierto = true;
      if (nueva) { sec.style.height = base + 'px'; padres.forEach((p) => p.classList.add('bib-extiende')); sec.classList.add('bib-ext'); void sec.offsetWidth; }
      sec.classList.remove('cerrando');
      sec.classList.add('abierto');
      sec.style.height = h + 'px';
    }
    function cerrar(ya) {
      clearTimeout(t);
      porAbrir = false;
      if (!sec.classList.contains('bib-ext')) return;
      abierto = false;
      sec.classList.remove('abierto');
      sec.classList.add('cerrando');
      sec.style.height = base + 'px';
      clearTimeout(fin);
      const listo = () => {
        sec.classList.remove('bib-ext', 'cerrando');
        sec.style.height = '';
        padres.forEach((p) => { if (!p.querySelector('.bib-ext')) p.classList.remove('bib-extiende'); });
        // Lo elegido queda a la vista al volver a su tamaño.
        const l = lista(), on = l && l.querySelector('.on');
        if (on) {
          const a = on.getBoundingClientRect(), b = l.getBoundingClientRect();
          if (a.bottom > b.bottom || a.top < b.top + 30) l.scrollTo({ top: l.scrollTop + a.top - b.top - b.height / 2, behavior: 'smooth' });
        }
      };
      if (ya) listo(); else fin = setTimeout(listo, 340);
    }

    const entra = (e) => {
      if (e.pointerType !== 'mouse' || e.buttons || porAbrir) return;
      clearTimeout(t); // si se estaba por cerrar, sigue abierta
      if (abierto) return;
      porAbrir = true;
      t = setTimeout(() => { porAbrir = false; abrir(); }, 130);
    };
    sec.addEventListener('pointerenter', entra);
    sec.addEventListener('pointermove', entra);
    sec.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(t); porAbrir = false; t = setTimeout(cerrar, 200); });
    // Al filtrar, cambiar de pestaña o de libro, se acomoda a lo que hay ahora.
    new MutationObserver(() => { if (abierto) requestAnimationFrame(() => { if (abierto) sec.style.height = alto() + 'px'; }); }).observe(sec, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    addEventListener('resize', () => cerrar(true));
    document.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('.linea')) cerrar(true); }, true);
  }
  extender(section.querySelector('.bib-left'), () => ($('bibBookBox').hidden ? $('bibRefs') : $('bibBooks')));
  extender($('bibChapters').closest('.bib-caja'), () => $('bibChapters'));

  // ---- Tamaño de las secciones: se arrastran las líneas entre ellas, sin límites ----
  // Cada [data-div] reparte su espacio entre las secciones de adentro según su «peso» (lo que mide
  // cada una, guardado en este equipo por data-clave). Al arrastrar, una sección puede llegar a
  // desaparecer y empuja a la siguiente; su línea queda a la vista para volver a abrirla.
  // Doble clic en una línea: las secciones de ese grupo quedan como venían.
  (function tamanos() {
    const KEY = 'medios-biblia-secciones', LINEA = 12;
    const DEF = {
      mitades: () => [1, 1],
      biblia: (w) => { const a = Math.min(190, w * 0.17), l = Math.min(300, w * 0.2), c = Math.min(320, w * 0.21); return [l, c, w - a - l - c, a]; },
      versiones: () => [40, 60],
      abajo: () => [1, 1],
      presentacion: () => [64, 36],
    };
    let t = {};
    try { t = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { t = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* sin almacenamiento */ } };

    section.querySelectorAll('[data-div]').forEach((cont) => {
      const col = cont.dataset.div === 'columnas', clave = cont.dataset.clave;
      const secs = [...cont.children];
      const lineas = secs.slice(1).map((s) => {
        const l = document.createElement('div');
        l.className = 'linea';
        l.title = 'Arrastra para cambiar el tamaño · doble clic: como venía';
        cont.insertBefore(l, s);
        return l;
      });
      const total = () => (col ? cont.clientWidth : cont.clientHeight) - LINEA * lineas.length;
      const mide = (s) => { const r = s.getBoundingClientRect(); return col ? r.width : r.height; };
      const pesos = () => { const p = t[clave]; return Array.isArray(p) && p.length === secs.length && p.every((x) => x >= 0) && p.some((x) => x > 0) ? p : DEF[clave](Math.max(1, total())); };
      function aplicar() {
        const W = total();
        if (W <= 0) return;
        const p = pesos(), suma = p.reduce((a, b) => a + b, 0);
        const cerrada = p.map((x) => (x / suma) * W < 24);
        const pistas = p.map((x, i) => `minmax(0, ${cerrada[i] ? 0 : Math.max(1, Math.round((x / suma) * 1e5) / 100)}fr)`).join(` ${LINEA}px `);
        cont.style[col ? 'gridTemplateColumns' : 'gridTemplateRows'] = pistas;
        secs.forEach((s, i) => s.classList.toggle('plegada', cerrada[i]));
        lineas.forEach((l, i) => l.classList.toggle('borde', cerrada[i] || cerrada[i + 1]));
      }
      new ResizeObserver(aplicar).observe(cont);
      aplicar();

      lineas.forEach((l, n) => {
        let ini = null, ult = 0, cuadro = 0;
        const mover = () => {
          cuadro = 0;
          if (!ini) return;
          const p = ini.p.slice();
          let d = ult - ini.x;
          // Crece la de un lado y se van cerrando las del otro, de la más cercana a la más lejana.
          const crece = d > 0 ? n : n + 1, paso = d > 0 ? 1 : -1;
          let falta = Math.abs(d), dado = 0;
          for (let i = d > 0 ? n + 1 : n; i >= 0 && i < p.length && falta > 0; i += paso) { const q = Math.min(p[i], falta); p[i] -= q; falta -= q; dado += q; }
          p[crece] += dado;
          const s = p.reduce((a, b) => a + b, 0);
          t[clave] = p.map((x) => Math.round((x / s) * 100000) / 1000);
          aplicar();
        };
        l.addEventListener('pointerdown', (e) => {
          if (e.button) return;
          e.preventDefault();
          e.stopPropagation();
          ini = { id: e.pointerId, x: col ? e.clientX : e.clientY, p: secs.map(mide) };
          ult = ini.x;
          l.classList.add('drag');
          document.body.classList.add('resizing', cont.dataset.div);
          try { l.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
        });
        l.addEventListener('pointermove', (e) => {
          if (!ini || e.pointerId !== ini.id) return;
          ult = col ? e.clientX : e.clientY;
          if (!cuadro) cuadro = requestAnimationFrame(mover);
        });
        const fin = (e) => {
          if (!ini || e.pointerId !== ini.id) return;
          if (cuadro) { cancelAnimationFrame(cuadro); mover(); }
          ini = null;
          l.classList.remove('drag');
          document.body.classList.remove('resizing', cont.dataset.div);
          save();
        };
        l.addEventListener('pointerup', fin);
        l.addEventListener('pointercancel', fin);
        l.addEventListener('dblclick', () => { delete t[clave]; aplicar(); save(); });
      });
    });
  }());

  // Se carga al abrir la pestaña por primera vez (son varios MB).
  let started = false;
  new MutationObserver(() => { if (isOpen() && !started) { started = true; loadList(); renderLeft(); } }).observe(section, { attributes: true, attributeFilter: ['hidden'] });
})();
