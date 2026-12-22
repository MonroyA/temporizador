// Autocorrector de los «Apuntes»: al terminar una palabra corrige solo lo que no deja duda (tildes,
// letras cambiadas, mayúscula al empezar, «Dios») y subraya en rojo lo demás; tocar lo subrayado da
// opciones. Ctrl + Z deshace una corrección y esa palabra ya no se toca. Los versículos no se revisan.
// No cambia la hoja para subrayar (CSS Highlights): lo guardado y el PDF quedan limpios.
(() => {
  const E = window.MDApuntes && window.MDApuntes.editor;
  const hoja = document.getElementById('apTexto'), barra = document.getElementById('apBarra');
  if (!E || !hoja || !barra || !window.Worker || !window.CSS || !CSS.highlights) return;
  const KEY = 'medios-corrector';
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { cfg = {}; }
  const guardar = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* sin almacenamiento */ } };
  const prendido = () => cfg.on !== false;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---- El diccionario, aparte ----
  let w = null, n = 0;
  const esperan = new Map();
  function arrancar() {
    if (w) return;
    w = new Worker('ortografia.js');
    w.onmessage = ({ data: m }) => { if (m.listo) { pronto(0); return; } const f = esperan.get(m.id); esperan.delete(m.id); if (f) f(m); };
    w.onerror = () => { hoja.spellcheck = true; };
    w.postMessage({ propias: cfg.propias || [] });
    hoja.spellcheck = false; // el subrayado es el de aquí
  }
  const pedir = (m) => new Promise((ok) => { const id = ++n; esperan.set(id, ok); w.postMessage({ id, ...m }); });

  // ---- Subrayar ----
  const MAL = new Highlight(), BIEN = new Highlight();
  CSS.highlights.set('orto-mal', MAL);
  CSS.highlights.set('orto-bien', BIEN);
  const sabidas = new Map(); // palabra → true (mal escrita)
  const ignoradas = new Set();
  const noTocar = new Set(); // correcciones que se deshicieron
  let t = 0, vuelta = 0, pendiente = false;
  const pronto = (ms = 350) => { clearTimeout(t); t = setTimeout(revisar, ms); };
  function palabras() {
    const out = [], tw = document.createTreeWalker(hoja, NodeFilter.SHOW_TEXT);
    for (let nodo = tw.nextNode(); nodo; nodo = tw.nextNode()) {
      if (nodo.parentElement.closest('blockquote')) continue;
      for (const k of nodo.data.matchAll(/[^\s\u00a0]+/g)) {
        if (/[@\\_]|:\/\/|www\.|\p{L}\.\p{L}|\d\p{L}|\p{L}\d/u.test(k[0])) continue; // correos, enlaces, códigos
        for (const m of k[0].matchAll(/\p{L}+/gu)) if (m[0].length > 1) out.push({ nodo, i: k.index + m.index, p: m[0] });
      }
    }
    return out;
  }
  async function revisar() {
    clearTimeout(t);
    if (!prendido() || !w) return;
    const mia = ++vuelta, l = palabras();
    const faltan = [...new Set(l.map((x) => x.p))].filter((p) => !sabidas.has(p));
    if (faltan.length) {
      const r = await pedir({ revisar: faltan });
      const m = new Set(r.malas);
      if (sabidas.size > 20000) sabidas.clear();
      faltan.forEach((p) => sabidas.set(p, m.has(p)));
      if (mia !== vuelta || !prendido()) return;
    }
    const s = getSelection(), c = document.activeElement === hoja && s.isCollapsed ? s.anchorNode : null;
    pendiente = false;
    MAL.clear();
    for (const x of l) {
      if (!sabidas.get(x.p) || ignoradas.has(x.p.toLowerCase()) || !x.nodo.isConnected || x.nodo.data.substr(x.i, x.p.length) !== x.p) continue;
      if (c === x.nodo && s.anchorOffset === x.i + x.p.length && escribiendo) { pendiente = true; continue; } // aún la está escribiendo
      const r = document.createRange();
      r.setStart(x.nodo, x.i); r.setEnd(x.nodo, x.i + x.p.length);
      MAL.add(r);
    }
  }
  let escribiendo = false;
  new MutationObserver(() => pronto()).observe(hoja, { childList: true, subtree: true, characterData: true });
  hoja.addEventListener('blur', () => { escribiendo = false; if (pendiente) pronto(0); });
  document.addEventListener('selectionchange', () => { if (pendiente) pronto(); });

  // ---- Corregir al terminar cada palabra ----
  const CORTA = /^[\s\u00a0.,;:!?)»"”…]$/;
  const ABREV = /(^|\s)(cap|caps|vers|ver|vs|v|vv|p|pág|págs|ej|etc|sr|sra|dr|dra|art|núm|no|hno|hna|hnos|a|d|c|n|s|prof|lic|ing|tel)\.\s*$/i;
  let ultima = null; // palabra que se acaba de terminar
  hoja.addEventListener('beforeinput', (e) => {
    ultima = null;
    escribiendo = true;
    if (!prendido() || !w || e.isComposing) return;
    const fin = e.inputType === 'insertText' && CORTA.test(e.data || '') ? e.data : /^insert(Paragraph|LineBreak)$/.test(e.inputType) ? '\n' : '';
    const s = getSelection();
    if (!fin || !s.isCollapsed || !s.anchorNode || s.anchorNode.nodeType !== 3 || !hoja.contains(s.anchorNode)) return;
    const nodo = s.anchorNode, hasta = s.anchorOffset, txt = nodo.data.slice(0, hasta);
    if (nodo.parentElement.closest('blockquote') || /^\p{L}/u.test(nodo.data.slice(hasta))) return;
    const trozo = (/[^\s\u00a0]+$/.exec(txt) || [''])[0], m = /\p{L}+$/u.exec(txt);
    if (!m || /[@\\_/]|www\.|\p{L}\.\p{L}|\d/u.test(trozo)) return;
    const b = nodo.parentElement.closest('p, h1, h2, li, div');
    const r = document.createRange();
    r.setStart(b && hoja.contains(b) ? b : hoja, 0); r.setEnd(nodo, m.index);
    const antes = r.toString().replace(/\u00a0/g, ' ');
    if (/\p{L}$/u.test(antes)) return; // la palabra empieza en otro formato
    const v = document.createRange(); // sigue a la palabra aunque lo de antes se corrija mientras tanto
    v.setStart(nodo, m.index); v.setEnd(nodo, hasta);
    ultima = { v, p: m[0], antes, fin };
  });
  hoja.addEventListener('input', () => { const u = ultima; ultima = null; if (u) corregir(u); });
  async function corregir(u) {
    const k = u.p.toLowerCase();
    if (noTocar.has(k) || ignoradas.has(k)) return;
    let p = u.p, queda = p;
    if (!(k === 'dios' && /(^|\s)(un|otro|ningún|algún|cualquier|falso|cada)\s$/i.test(u.antes))) queda = (await pedir({ sola: p })).sola || p;
    const nodo = u.v.startContainer;
    let i = u.v.startOffset;
    if (nodo.nodeType !== 3) return;
    // «Espíritu Santo»
    const es = p === 'santo' && /espíritu[ \u00a0]$/i.exec(nodo.data.slice(0, i));
    if (es) { i -= 9; p = nodo.data.substr(i, 14); queda = 'Espíritu Santo'; }
    // Mayúscula al empezar un renglón o después de un punto
    const previo = u.antes.trimEnd();
    const empieza = !/\p{L}|\d/u.test(u.antes) || (/[.!?]["”»)]?\s+[¿¡"“«(]*$/.test(u.antes) && !/\.\.\.["”»)]?\s+[¿¡"“«(]*$/.test(u.antes) && !ABREV.test(previo + ' ') && !/\d\.$/.test(previo));
    if (empieza && !es && !(u.p.length === 1 && /[.)]/.test(u.fin))) queda = queda[0].toUpperCase() + queda.slice(1);
    if (queda === p || !prendido()) return;
    poner(nodo, i, p, queda, true);
  }
  function poner(nodo, i, p, queda, sola) {
    if (!nodo.isConnected || nodo.data.substr(i, p.length) !== p) return false; // ya cambió
    E.anotar();
    nodo.replaceData(i, p.length, queda);
    E.cambio(false);
    E.anotar();
    if (sola) hechas.push({ p: p.toLowerCase().split(/\s/).pop(), paso: E.paso() });
    if (hechas.length > 50) hechas.shift();
    const r = document.createRange();
    r.setStart(nodo, i); r.setEnd(nodo, i + queda.length);
    BIEN.add(r);
    setTimeout(() => BIEN.delete(r), 1100);
    return true;
  }
  const hechas = [];
  E.alMover = (d, paso) => { // se deshizo una corrección: se respeta lo que escribió
    const u = hechas[hechas.length - 1];
    if (d < 0 && u && u.paso === paso + 1) { noTocar.add(u.p); hechas.pop(); }
  };

  // ---- Opciones al tocar lo subrayado ----
  const menu = document.createElement('div');
  menu.className = 'ap-menu orto';
  menu.hidden = true;
  document.body.appendChild(menu);
  let abierta = null;
  const cerrar = () => { menu.hidden = true; abierta = null; };
  function cual(e) {
    for (const r of MAL) for (const c of r.getClientRects()) if (e.clientX >= c.left - 2 && e.clientX <= c.right + 2 && e.clientY >= c.top && e.clientY <= c.bottom + 3) return r;
    return null;
  }
  async function opciones(r) {
    const p = r.toString(), mia = abierta = { nodo: r.startContainer, i: r.startOffset, p };
    const { lista } = await pedir({ proponer: p });
    if (abierta !== mia) return;
    menu.innerHTML = (lista.length ? lista.map((x) => `<div class="fila"><button type="button" data-va="${esc(x)}"><b>${esc(x)}</b></button></div>`).join('') : '<small class="nada">Sin sugerencias</small>')
      + `<hr><div class="fila"><button type="button" data-hace="agregar">Agregar «${esc(p)}» al diccionario</button></div><div class="fila"><button type="button" data-hace="ignorar">Dejarla así</button></div>`;
    menu.hidden = false;
    const c = r.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(c.left, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = (c.bottom + 6 + menu.offsetHeight < innerHeight - 8 ? c.bottom + 6 : Math.max(8, c.top - menu.offsetHeight - 6)) + 'px';
  }
  hoja.addEventListener('click', (e) => { if (!getSelection().isCollapsed) return; const r = cual(e); if (r) opciones(r); });
  hoja.addEventListener('contextmenu', (e) => { const r = cual(e); if (r) { e.preventDefault(); opciones(r); } });
  hoja.addEventListener('mousemove', (e) => { const r = !e.buttons && cual(e); hoja.style.cursor = r ? 'pointer' : ''; });
  menu.addEventListener('mousedown', (e) => e.preventDefault());
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button'), a = abierta;
    if (!b || !a) return;
    cerrar();
    if (b.dataset.va) {
      if (poner(a.nodo, a.i, a.p, b.dataset.va)) { const s = getSelection(); if (document.activeElement === hoja) s.collapse(a.nodo, a.i + b.dataset.va.length); }
    } else if (b.dataset.hace === 'ignorar') ignoradas.add(a.p.toLowerCase());
    else {
      cfg.propias = [...new Set([...(cfg.propias || []), a.p.toLowerCase()])].slice(-2000);
      guardar();
      w.postMessage({ propias: cfg.propias });
      sabidas.clear();
    }
    escribiendo = false;
    pronto(0);
  });
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) cerrar(); }, true);
  hoja.addEventListener('keydown', cerrar, true);
  hoja.parentElement.addEventListener('scroll', cerrar);
  window.addEventListener('resize', cerrar);

  // ---- El botón de la barra ----
  (barra.querySelector('.ap-tema') || barra.lastElementChild).insertAdjacentHTML('beforebegin', '<hr><button type="button" id="apOrto"><svg viewBox="0 0 24 24"><path d="M4 13l3.5-9L11 13M5.2 10h4.6M14 17l3 3 5-6"/></svg></button>');
  const boton = document.getElementById('apOrto');
  const pintar = () => {
    boton.classList.toggle('on', prendido());
    boton.setAttribute('aria-pressed', String(prendido()));
    boton.title = prendido() ? 'Autocorrector encendido: corrige al escribir y subraya los errores' : 'Autocorrector apagado';
    boton.setAttribute('aria-label', 'Autocorrector');
  };
  boton.addEventListener('click', () => {
    cfg.on = !prendido();
    guardar(); pintar(); cerrar();
    if (prendido()) { arrancar(); pronto(0); } else { vuelta++; MAL.clear(); BIEN.clear(); }
    if (window.toast) window.toast(prendido() ? 'Autocorrector encendido' : 'Autocorrector apagado');
  });
  hoja.spellcheck = false;
  pintar();
  if (prendido()) setTimeout(arrancar, 1500); // primero abre MeDios
})();
