// Apuntes (Biblia, abajo a la izquierda): un escritor sencillo, como lo básico de Word, para tomar
// notas o preparar la predicación. Se guarda solo en esta PC y se descarga en PDF. El PDF lo arma esta
// misma página (letra Helvetica/Arial, hoja carta) leyendo cómo se ve la hoja: sin internet ni programas.
(() => {
  const $ = (id) => document.getElementById(id);
  const hoja = $('apTexto');
  if (!hoja) return;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);

  // ---- Los apuntes guardados: [{ id, titulo, html, fecha }] ----
  const KEY = 'medios-apuntes';
  let todos = [], actual = null;
  try {
    const g = JSON.parse(localStorage.getItem(KEY) || '{}');
    todos = Array.isArray(g.lista) ? g.lista : [];
    actual = todos.find((x) => x.id === g.actual) || todos[0] || null;
  } catch { todos = []; }
  const nuevo = () => ({ id: Date.now().toString(36), titulo: '', html: '', fecha: Date.now() });
  if (!actual) { actual = nuevo(); todos.unshift(actual); }
  let tGuardar = 0;
  function guardar() {
    clearTimeout(tGuardar); tGuardar = 0;
    const html = hoja.innerHTML.replace(/ class="llega"/g, '');
    if (html !== actual.html || $('apTitulo').value !== actual.titulo) { actual.html = html; actual.titulo = $('apTitulo').value; actual.fecha = Date.now(); }
    try { localStorage.setItem(KEY, JSON.stringify({ actual: actual.id, lista: todos })); $('apEstado').textContent = 'Guardado'; } catch { $('apEstado').textContent = 'No se pudo guardar'; }
  }
  const pronto = () => { $('apEstado').textContent = 'Guardando…'; clearTimeout(tGuardar); tGuardar = setTimeout(guardar, 500); };
  window.addEventListener('beforeunload', () => { if (tGuardar) guardar(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && tGuardar) guardar(); });

  const vacia = () => !hoja.textContent.trim() && !hoja.querySelector('li');
  const pintarVacio = () => hoja.classList.toggle('vacio', vacia());
  function abrir(x) {
    actual = x;
    hoja.innerHTML = x.html || '<p><br></p>';
    $('apTitulo').value = x.titulo || '';
    rango = null;
    clearTimeout(tHist); tHist = 0;
    hist = [{ html: hoja.innerHTML, pos: 0 }]; paso = 0;
    pintarVacio();
    hoja.parentElement.scrollTop = 0;
  }

  // ---- Deshacer / rehacer (propio: también deshace los versículos agregados) ----
  let hist = [], paso = 0, tHist = 0;
  function posicion() {
    const r = rangoVivo() || rango;
    if (!r || !hoja.contains(r.startContainer)) return 0;
    const p = document.createRange();
    p.selectNodeContents(hoja); p.setEnd(r.startContainer, r.startOffset);
    return p.toString().length;
  }
  function anotar() {
    clearTimeout(tHist); tHist = 0;
    const html = hoja.innerHTML.replace(/ class="llega"/g, '');
    if (hist[paso] && hist[paso].html === html) return;
    hist = hist.slice(Math.max(0, paso - 150), paso + 1);
    hist.push({ html, pos: posicion() });
    paso = hist.length - 1;
  }
  function mover(d) {
    anotar();
    const h = hist[paso + d];
    if (!h) return;
    paso += d;
    hoja.innerHTML = h.html;
    let n = h.pos;
    const w = document.createTreeWalker(hoja, NodeFilter.SHOW_TEXT);
    const r = document.createRange();
    r.selectNodeContents(hoja); r.collapse(false);
    for (let t = w.nextNode(); t; t = w.nextNode()) {
      if (n <= t.length) { r.setStart(t, n); r.collapse(true); break; }
      n -= t.length;
    }
    rango = r;
    enfocar(true);
    cambio(false);
    if (editor.alMover) editor.alMover(d, paso);
  }
  function cambio(conHist = true) {
    pintarVacio();
    pronto();
    if (conHist) { clearTimeout(tHist); tHist = setTimeout(anotar, 350); }
    estado();
  }

  // ---- La selección se recuerda para que la barra actúe donde se estaba escribiendo ----
  let rango = null;
  function rangoVivo() { const s = getSelection(); return s.rangeCount && hoja.contains(s.anchorNode) ? s.getRangeAt(0) : null; }
  document.addEventListener('selectionchange', () => { const r = rangoVivo(); if (r) { rango = r.cloneRange(); estado(); } });
  function enfocar(forzar) {
    if (!forzar && document.activeElement === hoja && rangoVivo()) return; // ya está donde se escribe
    const r = rango;
    hoja.focus({ preventScroll: true });
    if (r && hoja.contains(r.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  }
  function orden(cmd, val, css) {
    enfocar();
    document.execCommand('defaultParagraphSeparator', false, 'p');
    document.execCommand('styleWithCSS', false, !!css);
    document.execCommand(cmd, false, val);
    ordenar();
    cambio();
  }
  // El navegador a veces deja una lista dentro de un párrafo: se saca, sin mover el cursor.
  function ordenar() {
    const malos = hoja.querySelectorAll('p:has(> ul, > ol, > p, > h1, > h2, > blockquote)');
    if (!malos.length) return;
    const r = rangoVivo(), a = r && [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
    malos.forEach((p) => p.replaceWith(...p.childNodes));
    if (a && hoja.contains(a[0]) && hoja.contains(a[2])) { const n = document.createRange(); n.setStart(a[0], a[1]); n.setEnd(a[2], a[3]); rango = n; enfocar(true); }
  }

  // ---- Barra de formato ----
  const svg = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const BOTONES = [
    ['undo', svg('M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6'), 'Deshacer (Ctrl + Z)'],
    ['redo', svg('M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6'), 'Rehacer (Ctrl + Y)'], 0,
    ['h1', 'Título', 'Título grande'], ['h2', 'Subtítulo', 'Título de una parte'], ['p', 'Texto', 'Texto normal'], ['tam'], 0,
    ['bold', '<b>N</b>', 'Negrita (Ctrl + B)'],
    ['italic', '<i style="font-family:Georgia,serif">K</i>', 'Cursiva (Ctrl + I)'],
    ['underline', '<u>S</u>', 'Subrayado (Ctrl + U)'],
    ['strikeThrough', '<s>ab</s>', 'Tachado'],
    ['color', 'A', 'Color de la letra', '#d63a3a'],
    ['fondo', 'ab', 'Resaltador', '#ffe169'], 0,
    ['insertUnorderedList', svg('M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01'), 'Viñetas'],
    ['insertOrderedList', svg('M10 6h10M10 12h10M10 18h10M4 4.5l1.5-.8V9M3.8 14.6c.6-1.4 2.8-1 2.4.5L3.8 19h2.8'), 'Lista con números'],
    ['outdent', svg('M4 5h16M11 10h9M11 14h9M4 19h16M7 9l-3 3 3 3'), 'Menos sangría (Shift + Tab)'],
    ['indent', svg('M4 5h16M11 10h9M11 14h9M4 19h16M4 9l3 3-3 3'), 'Más sangría (Tab)'], 0,
    ['justifyLeft', svg('M4 6h16M4 10h10M4 14h16M4 18h10'), 'A la izquierda'],
    ['justifyCenter', svg('M4 6h16M7 10h10M4 14h16M7 18h10'), 'Centrado'],
    ['justifyRight', svg('M4 6h16M10 10h10M4 14h16M10 18h10'), 'A la derecha'],
    ['justifyFull', svg('M4 6h16M4 10h16M4 14h16M4 18h16'), 'Justificado'], 0,
    ['removeFormat', svg('M6 5h13M12 5l-3 14M15 15l5 5M20 15l-5 5'), 'Quitar el formato'],
  ];
  $('apBarra').innerHTML = BOTONES.map((b) => {
    if (!b) return '<hr>';
    if (b[0] === 'tam') return '<select id="apTam" title="Tamaño de la letra" aria-label="Tamaño de la letra">' + [8, 10, 12, 14, 18, 24, 36].map((n, i) => `<option value="${i + 1}"${i === 2 ? ' selected' : ''}>${n}</option>`).join('') + '</select>';
    return `<button type="button" data-ap="${b[0]}" title="${b[2]}" aria-label="${b[2]}"${b[3] ? ` class="ap-c" style="--c:${b[3]}"` : ''}>${b[1]}</button>`;
  }).join('');
  // Sol: hoja blanca · Luna: hoja oscura. Solo cambia cómo se ve aquí; se recuerda en esta PC.
  $('apBarra').insertAdjacentHTML('beforeend', '<div class="ap-tema" role="group" aria-label="Color de la hoja">'
    + '<button type="button" data-tema="clara" title="Hoja blanca" aria-label="Hoja blanca">' + svg('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4') + '</button>'
    + '<button type="button" data-tema="oscura" title="Hoja oscura" aria-label="Hoja oscura">' + svg('M20 14.2A8 8 0 0 1 9.8 4 8 8 0 1 0 20 14.2z') + '</button></div>');
  const caraTema = $('apBarra').querySelector('.ap-tema');
  function tema(t) {
    const o = t === 'oscura';
    hoja.parentElement.classList.toggle('oscura', o);
    caraTema.classList.toggle('oscura', o);
    caraTema.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.tema === 'oscura') === o)));
  }
  try { tema(localStorage.getItem('medios-apuntes-tema')); } catch { tema(''); }
  caraTema.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tema]');
    if (!b) return;
    tema(b.dataset.tema);
    try { localStorage.setItem('medios-apuntes-tema', b.dataset.tema); } catch { /* sin almacenamiento */ }
  });
  $('apBarra').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); }); // no se pierde lo seleccionado
  $('apBarra').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ap]');
    if (!b) return;
    const a = b.dataset.ap;
    if (a === 'undo') mover(-1);
    else if (a === 'redo') mover(1);
    else if (a === 'color' || a === 'fondo') menuColor(b, a);
    else if (['h1', 'h2', 'p'].includes(a)) orden('formatBlock', b.classList.contains('on') ? '<p>' : `<${a}>`);
    else orden(a);
  });
  $('apTam').addEventListener('change', (e) => orden('fontSize', e.target.value));
  function estado() {
    const r = rangoVivo();
    if (!r) return;
    const n = r.startContainer;
    const el = n.nodeType === 1 ? n : n.parentElement;
    const bloque = el.closest('h1, h2, li, p, blockquote, div');
    const tag = bloque && hoja.contains(bloque) && bloque !== hoja ? bloque.tagName.toLowerCase() : 'p';
    $('apBarra').querySelectorAll('[data-ap]').forEach((b) => {
      const a = b.dataset.ap;
      let on = false;
      if (['h1', 'h2', 'p'].includes(a)) on = a === tag;
      else if (!['undo', 'redo', 'color', 'fondo', 'indent', 'outdent', 'removeFormat'].includes(a)) { try { on = document.queryCommandState(a); } catch { on = false; } }
      b.classList.toggle('on', on);
    });
    const px = parseFloat(getComputedStyle(el).fontSize) * 0.75;
    const PUNTOS = [7.5, 9.75, 12, 13.5, 18, 24, 36];
    let mejor = 2;
    PUNTOS.forEach((v, i) => { if (Math.abs(v - px) < Math.abs(PUNTOS[mejor] - px)) mejor = i; });
    $('apTam').value = String(mejor + 1);
  }

  // ---- Menús: colores y «Mis apuntes» ----
  const menu = $('apMenu');
  let dueno = null;
  function mostrar(b, html) {
    if (!menu.hidden && dueno === b) { cerrar(); return; }
    cerrar();
    dueno = b;
    menu.innerHTML = html;
    menu.hidden = false;
    b.setAttribute('aria-expanded', 'true');
    const r = b.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + 'px';
    const abajo = r.bottom + 6 + menu.offsetHeight < innerHeight - 8;
    menu.style.top = (abajo ? r.bottom + 6 : Math.max(8, r.top - menu.offsetHeight - 6)) + 'px';
  }
  function cerrar() { menu.hidden = true; if (dueno) dueno.setAttribute('aria-expanded', 'false'); dueno = null; }
  const COLOR = ['#1b1b1d', '#6b6b70', '#d63a3a', '#c8641b', '#a87b00', '#2c8a3d', '#1f6f68', '#1f6fd0', '#26408f', '#7a3bb0', '#c02f7c', '#7a4a2a'];
  const FONDO = ['#ffe169', '#ffc78a', '#ffb3b3', '#f7bde0', '#d9c8ff', '#b9d9ff', '#a9ece4', '#b9eeb0', '#e3e3e3'];
  function menuColor(b, a) {
    const l = a === 'color' ? COLOR : FONDO;
    mostrar(b, '<div class="ap-sw">' + l.map((c) => `<button type="button" data-${a}="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')
      + (a === 'fondo' ? '<button type="button" class="nada" data-fondo="transparent" title="Sin resaltar">✕</button>' : '') + '</div>');
  }
  const fecha = (f) => new Date(f).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
  const textoDe = (html) => new DOMParser().parseFromString(html.replace(/<(br|\/p|\/h\d|\/li)/g, ' $&'), 'text/html').body.textContent.trim().slice(0, 50);
  const nombre = (x) => x.titulo.trim() || textoDe(x.html) || 'Sin nombre';
  $('apLista').addEventListener('click', (e) => {
    e.currentTarget.blur();
    guardar();
    mostrar($('apLista'), '<div class="fila"><button type="button" data-nuevo>＋ Nuevos apuntes</button></div>' + todos.map((x) =>
      `<div class="fila${x === actual ? ' on' : ''}"><button type="button" data-abrir="${x.id}"><b>${esc(nombre(x))}</b><small>${fecha(x.fecha)}</small></button>`
      + `<button type="button" class="x" data-borrar="${x.id}" title="Borrar estos apuntes" aria-label="Borrar estos apuntes">✕</button></div>`).join(''));
  });
  menu.addEventListener('mousedown', (e) => e.preventDefault());
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.color) { orden('foreColor', d.color, true); $('apBarra').querySelector('[data-ap="color"]').style.setProperty('--c', d.color); }
    else if (d.fondo) orden('hiliteColor', d.fondo, true);
    else if (d.borrar) {
      const x = todos.find((y) => y.id === d.borrar);
      if (!x || !confirm(`¿Borrar «${nombre(x)}»? No se puede recuperar.`)) return;
      todos = todos.filter((y) => y !== x);
      if (!todos.length) todos = [nuevo()];
      if (x === actual) abrir(todos[0]);
      guardar();
    } else {
      guardar();
      if ('nuevo' in d) {
        if (!vacia() || actual.titulo) { const n = nuevo(); todos.unshift(n); abrir(n); }
        $('apTitulo').focus();
      } else { const x = todos.find((y) => y.id === d.abrir); if (x) abrir(x); }
      guardar();
    }
    cerrar();
  });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && !(dueno && dueno.contains(e.target))) cerrar(); }, true);
  window.addEventListener('resize', cerrar);

  // ---- Escribir ----
  hoja.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
  hoja.addEventListener('input', () => cambio());
  hoja.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'historyUndo') { e.preventDefault(); mover(-1); }
    else if (e.inputType === 'historyRedo') { e.preventDefault(); mover(1); }
  });
  hoja.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (e.key === 'Tab' && !e.ctrlKey) { e.preventDefault(); orden(e.shiftKey ? 'outdent' : 'indent'); }
    else if (e.ctrlKey && !e.altKey && k === 'z') { e.preventDefault(); mover(e.shiftKey ? 1 : -1); }
    else if (e.ctrlKey && !e.altKey && k === 'y') { e.preventDefault(); mover(1); }
    else if (e.key === 'Escape') hoja.blur();
    else if (e.key === 'Enter' && !e.shiftKey) {
      // Al final de un versículo, Enter sigue con texto normal debajo.
      const r = rangoVivo();
      const n = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement);
      const q = n && n.closest('blockquote:not([style])');
      if (q && hoja.contains(q) && r.collapsed) {
        const f = document.createRange();
        f.selectNodeContents(q); f.setStart(r.endContainer, r.endOffset);
        if (!f.toString().trim()) { e.preventDefault(); q.after(parrafoVacio()); caret(q.nextElementSibling); cambio(); }
      }
    }
    e.stopPropagation(); // los atajos de MeDios no actúan mientras se escribe
  });
  const parrafoVacio = () => { const p = document.createElement('p'); p.innerHTML = '<br>'; return p; };
  function caret(el) {
    const r = document.createRange();
    r.setStart(el, 0); r.collapse(true);
    rango = r;
    if (document.activeElement === hoja && hoja.contains(el)) { const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    return el;
  }
  // Lo que se pega (o se arrastra) entra como texto limpio, sin los estilos de otras páginas.
  const limpio = (e, d) => {
    e.preventDefault();
    const t = d && d.getData('text/plain');
    if (t) { document.execCommand('insertText', false, t.replace(/\r/g, '')); cambio(); }
  };
  hoja.addEventListener('paste', (e) => limpio(e, e.clipboardData));
  hoja.addEventListener('drop', (e) => {
    const r = document.caretRangeFromPoint(e.clientX, e.clientY);
    if (r) { rango = r; enfocar(true); }
    limpio(e, e.dataTransfer);
  });
  $('apTitulo').addEventListener('input', pronto);
  $('apTitulo').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); enfocar(); } else if (e.key === 'Escape') e.target.blur(); });
  hoja.parentElement.addEventListener('click', (e) => { if (e.target === hoja.parentElement) enfocar(); });

  // ---- «Agregar en apuntes»: el versículo queda debajo de donde se estaba escribiendo ----
  function versiculo(ref, abbr, texto) {
    anotar();
    let donde = rango && hoja.contains(rango.startContainer) ? rango.startContainer : null;
    while (donde && donde !== hoja && donde.parentNode !== hoja) donde = donde.parentNode;
    if (!donde || donde === hoja) donde = hoja.lastChild;
    const q = document.createElement('blockquote');
    q.className = 'llega';
    q.innerHTML = `<b>${esc(ref)}</b> (${esc(abbr)})<br>${esc(texto)}`;
    if (!donde) hoja.append(q);
    else if (donde.textContent.trim() || donde.nodeName === 'UL' || donde.nodeName === 'OL') donde.after(q);
    else donde.replaceWith(q);
    const p = q.nextElementSibling;
    if (!p || p.tagName !== 'P' || p.textContent.trim()) q.after(parrafoVacio());
    caret(q.nextElementSibling); // el siguiente va después de este
    q.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    setTimeout(() => q.removeAttribute('class'), 1900);
    cambio();
  }

  // ---- PDF ----
  const PT = 0.75, ANCHO = 612, ALTO = 792, MARGEN = 64; // hoja carta
  // 0x80–0x9f de Windows-1252 (lo demás coincide con Latin-1)
  const WIN = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, 'ˆ': 136, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '˜': 152, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159 };
  const codigo = (c) => { const n = c.codePointAt(0); return (n >= 32 && n < 127) || (n >= 160 && n < 256) ? n : WIN[c] || 0; };
  const cabe = (t) => [...t].every(codigo);
  const pdfTexto = (t) => '(' + [...t].map((c) => { const n = codigo(c); return n === 40 || n === 41 || n === 92 ? '\\' + c : n < 127 ? c : '\\' + n.toString(8); }).join('') + ')';
  const num = (n) => String(Math.round(n * 100) / 100);
  const lienzo = document.createElement('canvas').getContext('2d');
  lienzo.fontKerning = 'none'; // el PDF no junta pares de letras: así miden lo mismo
  const fuente = (s, k) => `${s.i ? 'italic ' : ''}${s.b ? 'bold ' : ''}${s.t * k}px Arial, Helvetica, sans-serif`;
  const medir = (t, s) => { lienzo.font = fuente(s, 10); return lienzo.measureText(t).width / 10; };
  const rgb = (c) => { const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/.exec(c); return !m || m[4] === '0' ? null : [m[1], m[2], m[3]].map((x) => num(x / 255)).join(' '); };

  // La hoja → párrafos: { trozos: [{ x, s }] (x '\n' = salto), alinea, sangria, marca, cita, antes, despues }
  const BLOQUES = /^(P|DIV|H1|H2|H3|LI|UL|OL|BLOCKQUOTE)$/;
  function parrafos() {
    const out = [];
    let p = null;
    const abrirP = (ctx, el) => {
      const cs = getComputedStyle(el);
      p = { trozos: [], alinea: cs.textAlign, sangria: ctx.sangria, cita: ctx.cita, marca: ctx.marca, tam: parseFloat(cs.fontSize) * PT, antes: 0, despues: 0 };
      p.marcaEstilo = { t: p.tam, b: false, i: false, c: rgb(cs.color) };
      ctx.marca = null;
      out.push(p);
    };
    const estilo = (el) => {
      const cs = getComputedStyle(el);
      const s = { t: parseFloat(cs.fontSize) * PT, b: Number(cs.fontWeight) >= 600, i: cs.fontStyle === 'italic', c: rgb(cs.color), u: false, x: false, f: null };
      for (let e = el; e && e !== hoja; e = e.parentElement) {
        const c = getComputedStyle(e), d = c.textDecorationLine;
        if (d.includes('underline')) s.u = true;
        if (d.includes('line-through')) s.x = true;
        if (!s.f && !BLOQUES.test(e.tagName)) s.f = rgb(c.backgroundColor);
      }
      return s;
    };
    const leer = (nodo, ctx) => {
      for (const n of nodo.childNodes) {
        if (n.nodeType === 3) {
          const t = n.data.replace(/[ \t\r\n]+/g, ' ').replace(/ /g, ' ');
          if (!t || (!p && !t.trim())) continue;
          if (!p) abrirP(ctx, n.parentElement.closest('p,div,h1,h2,h3,li,blockquote'));
          p.trozos.push({ x: t, s: estilo(n.parentElement) });
        } else if (n.nodeName === 'BR') {
          if (!p) abrirP(ctx, nodo);
          p.trozos.push({ x: '\n' });
        } else if (n.nodeType === 1 && BLOQUES.test(n.tagName)) {
          p = null;
          const c = { ...ctx, marca: null }, antes = out.length, cs = getComputedStyle(n);
          if (n.tagName === 'LI') {
            const pa = n.parentElement;
            c.marca = pa.tagName === 'OL' ? ([...pa.children].filter((x) => x.tagName === 'LI').indexOf(n) + 1) + '.' : '•';
          } else if (n.tagName === 'UL' || n.tagName === 'OL') c.sangria += 21;
          else if (n.tagName === 'BLOCKQUOTE') {
            // «Más sangría» también usa blockquote (con estilo propio y sin línea): solo suma espacio.
            if (n.hasAttribute('style') && /margin|border/.test(n.getAttribute('style'))) c.sangria += 30;
            else { c.cita = c.sangria; c.sangria += 13; }
          }
          leer(n, c);
          if (c.marca) abrirP(c, n); // viñeta sin texto
          if (out.length > antes) {
            const a = out[antes], u = out[out.length - 1];
            a.antes = Math.max(a.antes, parseFloat(cs.marginTop) * PT);
            u.despues = Math.max(u.despues, parseFloat(cs.marginBottom) * PT);
          }
          p = null;
        } else if (n.nodeType === 1) leer(n, ctx);
      }
    };
    leer(hoja, { sangria: 0, cita: null, marca: null });
    out.forEach((x) => { if (x.trozos.length && x.trozos[x.trozos.length - 1].x === '\n') x.trozos.pop(); });
    while (out.length && !out[out.length - 1].trozos.some((t) => t.x.trim())) out.pop();
    return out;
  }

  // Reparte las palabras de un párrafo en renglones.
  function renglones(p, ancho) {
    const lineas = [], pal = [];
    let l = { t: [], w: 0 };
    const cerrarL = (fin) => {
      while (l.t.length && l.t[l.t.length - 1].x === ' ') l.w -= l.t.pop().w;
      l.fin = fin; lineas.push(l); l = { t: [], w: 0 };
    };
    for (const z of p.trozos) {
      if (z.x === '\n') pal.push(z);
      else for (const q of z.x.match(/ |[^ ]+/g)) pal.push({ x: q, s: z.s, w: medir(q, z.s) });
    }
    const espacio = (q) => !q || q.x === ' ' || q.x === '\n';
    for (let i = 0; i < pal.length; i++) {
      const q = pal[i];
      if (q.x === '\n') { cerrarL(true); continue; }
      if (q.x === ' ') {
        if (l.t.length || !lineas.length || lineas[lineas.length - 1].fin) { l.t.push(q); l.w += q.w; }
        continue;
      }
      // Una palabra puede venir en varios trozos (media en negrita): no se parte entre ellos.
      let w = q.w;
      for (let j = i + 1; !espacio(pal[j]); j++) w += pal[j].w;
      if (espacio(pal[i - 1]) && l.t.length && l.w + w > ancho) cerrarL(false);
      if (q.w > ancho) { // una palabra más larga que la hoja
        let t = '';
        for (const c of q.x) {
          if (t && l.w + medir(t + c, q.s) > ancho) { l.t.push({ x: t, s: q.s, w: medir(t, q.s) }); cerrarL(false); t = ''; }
          t += c;
        }
        q.x = t; q.w = medir(t, q.s);
      }
      l.t.push(q); l.w += q.w;
    }
    cerrarL(true);
    return lineas;
  }

  function pdf() {
    const paginas = [], fotos = [];
    let pag = null, y = 0;
    const hojaNueva = () => { pag = []; paginas.push(pag); y = ALTO - MARGEN; };
    hojaNueva();
    const caja = (color, x, yy, w, h) => pag.push(`${color} rg ${num(x)} ${num(yy)} ${num(w)} ${num(h)} re f`);
    const css = (v) => 'rgb(' + v.split(' ').map((n) => Math.round(n * 255)).join(',') + ')';
    function escribir(t, s, x, base, w) {
      const c = s.c || '0 0 0';
      if (s.f) caja(s.f, x, base - s.t * 0.24, w, s.t * 1.15);
      if (t.trim() && cabe(t)) pag.push(`BT ${c} rg /F${1 + (s.b ? 1 : 0) + (s.i ? 2 : 0)} ${num(s.t)} Tf ${num(x)} ${num(base)} Td ${pdfTexto(t)} Tj ET`);
      else if (t.trim()) {
        // Signos que la letra del PDF no tiene (emojis, flechas, griego…): van como una imagen pequeña.
        const cv = document.createElement('canvas'), K = 5;
        cv.width = Math.max(1, Math.ceil(w * K)); cv.height = Math.ceil(s.t * 1.4 * K);
        const g = cv.getContext('2d');
        g.fillStyle = s.f ? css(s.f) : '#fff'; g.fillRect(0, 0, cv.width, cv.height);
        g.fillStyle = css(c); g.font = fuente(s, K); g.fillText(t, 0, s.t * 1.08 * K);
        fotos.push({ w: cv.width, h: cv.height, d: atob(cv.toDataURL('image/jpeg', 0.95).split(',')[1]) });
        pag.push(`q ${num(w)} 0 0 ${num(s.t * 1.4)} ${num(x)} ${num(base - s.t * 0.32)} cm /I${fotos.length} Do Q`);
      }
      if (s.u) caja(c, x, base - s.t * 0.13, w, s.t * 0.06);
      if (s.x) caja(c, x, base + s.t * 0.28, w, s.t * 0.06);
    }
    for (const p of parrafos()) {
      const x0 = MARGEN + p.sangria, ancho = Math.max(40, ANCHO - MARGEN - x0);
      if (pag.length) y -= p.antes;
      renglones(p, ancho).forEach((r, n) => {
        const tam = Math.max(...r.t.map((q) => q.s.t), 0) || p.tam, alto = tam * 1.42;
        if (y - alto < MARGEN) hojaNueva();
        y -= alto;
        const base = y + tam * 0.36;
        if (p.cita != null) caja('0.25 0.72 0.68', MARGEN + p.cita, y, 2.2, alto);
        if (!n && p.marca) { const w = medir(p.marca, p.marcaEstilo); escribir(p.marca, p.marcaEstilo, x0 - 6 - w, base, w); }
        const libre = ancho - r.w, esp = r.t.filter((q) => q.x === ' ').length;
        let x = x0 + (p.alinea === 'center' ? libre / 2 : p.alinea === 'right' || p.alinea === 'end' ? libre : 0);
        const extra = p.alinea === 'justify' && !r.fin && esp ? libre / esp : 0;
        // Se juntan los trozos iguales para que el texto se pueda copiar y buscar en el PDF.
        for (let i = 0; i < r.t.length;) {
          const s = r.t[i].s;
          let t = r.t[i].x, w = r.t[i].w + (t === ' ' ? extra : 0);
          i++;
          if (!extra && cabe(t)) while (i < r.t.length && r.t[i].s === s && cabe(r.t[i].x)) { t += r.t[i].x; w += r.t[i].w; i++; }
          escribir(t, s, x, base, w);
          x += w;
        }
      });
      y -= p.despues;
    }
    if (paginas.length > 1) {
      paginas.forEach((g, i) => {
        pag = g;
        const s = { t: 9, c: '0.5 0.5 0.52' }, t = `${i + 1} / ${paginas.length}`, w = medir(t, s);
        escribir(t, s, (ANCHO - w) / 2, 34, w);
      });
    }

    // Archivo: catálogo, páginas, 4 letras, imágenes, el contenido de cada página y el nombre
    const obj = [], F = 3, I = 7, C = I + fotos.length;
    const flujo = (dic, d) => `<< ${dic}/Length ${d.length} >>\nstream\n${d}\nendstream`;
    obj.push('<< /Type /Catalog /Pages 2 0 R /Lang (es) >>');
    obj.push(`<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${C + i * 2} 0 R`).join(' ')}] >>`);
    ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'].forEach((f) => obj.push(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`));
    fotos.forEach((f) => obj.push(flujo(`/Type /XObject /Subtype /Image /Width ${f.w} /Height ${f.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode `, f.d)));
    const rec = `<< /Font << ${[0, 1, 2, 3].map((i) => `/F${i + 1} ${F + i} 0 R`).join(' ')} >>`
      + (fotos.length ? ` /XObject << ${fotos.map((_, i) => `/I${i + 1} ${I + i} 0 R`).join(' ')} >>` : '') + ' >>';
    paginas.forEach((g, i) => {
      obj.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO} ${ALTO}] /Resources ${rec} /Contents ${C + i * 2 + 1} 0 R >>`);
      obj.push(flujo('', g.join('\n')));
    });
    obj.push(`<< /Title <FEFF${titulo().split('').map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}> /Creator (MeDios) >>`);
    let s = '%PDF-1.4\n%âãÏÓ\n';
    const pos = obj.map((o, i) => { const n = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
    const xref = s.length;
    s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}`
      + `trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info ${obj.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  }
  const titulo = () => $('apTitulo').value.trim() || ((hoja.querySelector('h1') || {}).textContent || '').trim().slice(0, 80) || 'Apuntes';
  const archivo = () => (titulo().replace(/[\\/:*?"<>|]+/g, ' ').replace(/[. ]+$/, '').trim() || 'Apuntes') + '.pdf';
  $('apPdf').addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (vacia()) { toastMsg('Escribe algo primero'); return; }
    guardar();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([pdf()], { type: 'application/pdf' }));
    a.download = archivo();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  });

  abrir(actual);
  const editor = { anotar, cambio, paso: () => paso, alMover: null }; // lo usa apuntes-corrector.js
  window.MDApuntes = { versiculo, pdf, archivo, vacia, editor };
})();
