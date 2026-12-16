// Estudio de Temporizador (como el modo estudio de OBS): a la izquierda el Preview, donde se arma
// una composición por capas (temporizador, letra, fondo, cámara, archivos, mensaje, negro) que se
// mueven y cambian de tamaño con el mouse; a la derecha lo que está En vivo en la tablet.
// «Pasar en vivo» manda el Preview a la tablet (state.screen = { mode: 'comp', comp }).
// El Preview es de este equipo (se guarda aquí); las escenas guardadas se comparten (state.compScenes).
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('pvEdit')) return;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const TEXT_COLORS = ['#ffffff', '#ffd60a', '#ff9f0a', '#30d158', '#64d2ff', '#ff453a', '#000000'];
  const ICONS = { timer: '⏱', timerfull: '⏲', lyrics: 'Aa', fondo: '🎨', file: '🖼', camera: '🎥', msg: '✎', black: '■' };
  // Tamaño inicial de cada tipo de capa (en % de la pantalla).
  const DEFAULT_BOX = {
    timer: { x: 15, y: 12, w: 70, h: 42 },
    lyrics: { x: 5, y: 58, w: 90, h: 36 },
    msg: { x: 10, y: 3, w: 80, h: 11 },
    camera: { x: 56, y: 8, w: 40, h: 40 },
    timerfull: { x: 0, y: 0, w: 100, h: 100 },
    fondo: { x: 0, y: 0, w: 100, h: 100 },
    black: { x: 0, y: 0, w: 100, h: 100 },
    file: { x: 0, y: 0, w: 100, h: 100 },
  };

  // ---- Composición del Preview ----
  let comp = { layers: [] };
  try { const saved = JSON.parse(localStorage.getItem('estudio-preview') || 'null'); if (saved && Array.isArray(saved.layers)) comp = saved; } catch { /* sin almacenamiento */ }
  if (!comp.layers.length) comp.layers = [{ id: newId(), kind: 'fondo', name: 'Fondo', bg: 'motion:0', ...DEFAULT_BOX.fondo }, { id: newId(), kind: 'timer', name: 'Temporizador', ...DEFAULT_BOX.timer }];
  let selId = null;
  let trans = 'fundido';
  let saveTimer = null;
  const sel = () => comp.layers.find((l) => l.id === selId) || null;
  const round = (v) => Math.round(v * 10) / 10;

  // Capas de un apartado (Anuncio, Mosaico…): usan el archivo que tenga ahora. Si cambió, se cambia
  // (si no, la capa queda igual y el video sigue sin reiniciarse).
  function refrescarAp(layers) {
    let cambio = false;
    const MO = window.MDOutput;
    if (!MO || !MO.apartado) return false;
    layers.forEach((l) => {
      if (!l.ap) return;
      const a = MO.apartado(l.ap);
      if (!a || !a.file || (l.media && l.media.id === a.file)) return;
      l.media = a.media();
      cambio = true;
    });
    return cambio;
  }
  // Capas de PowerPoint: con una presentación cargada en MeDios (Biblia › Presentación) muestran
  // su diapositiva actual (l.slide); sin ella, capturan la ventana de PowerPoint (F5).
  function pptActual() {
    const pr = window.MDPresentar;
    return pr && pr.diapositiva ? pr.diapositiva() : '';
  }
  function aplicarPpt(layers, slide = pptActual()) {
    let cambio = false;
    layers.forEach((l) => {
      if (!l || l.kind !== 'camera' || l.deviceId !== 'ppt') return;
      if (slide) { if (l.slide !== slide) { l.slide = slide; cambio = true; } }
      else if (l.slide) { delete l.slide; cambio = true; }
    });
    return cambio;
  }
  function push() {
    refrescarAp(comp.layers);
    aplicarPpt(comp.layers);
    // La vista del Preview lee window.compPreview en cada cuadro.
    try { $('pvFrame').contentWindow.compPreview = comp; } catch { /* aún cargando */ }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem('estudio-preview', JSON.stringify(comp)); } catch { /* sin almacenamiento */ } }, 300);
  }
  $('pvFrame').addEventListener('load', push);

  function render() {
    push();
    renderBoxes();
    renderList();
    renderProps();
  }

  // ---- Cajas editables sobre el Preview ----
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const HPOS = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
  const HCUR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
  function renderBoxes() {
    $('pvEdit').innerHTML = comp.layers.map((l) => (l.hidden ? '' :
      `<div class="pv-box${l.id === selId ? ' sel' : ''}" data-id="${l.id}" style="left:${l.x}%;top:${l.y}%;width:${l.w}%;height:${l.h}%">` +
      `<span class="tag">${esc(l.name || l.kind)}</span>` +
      HANDLES.map((h) => `<span class="hd" data-h="${h}" style="left:${HPOS[h][0]}%;top:${HPOS[h][1]}%;cursor:${HCUR[h]}"></span>`).join('') + '</div>')).join('');
  }
  // Arrastrar: mover (cuerpo) o cambiar tamaño (asas). Se pega a los bordes y al centro.
  let drag = null;
  const SNAP = 1.2;
  function snap(v, targets) { for (const t of targets) if (Math.abs(v - t) < SNAP) return { v: t, hit: t }; return { v, hit: null }; }
  function showGuides(gx, gy) {
    $('pvEdit').querySelectorAll('.pv-guide').forEach((g) => g.remove());
    gx.forEach((x) => { const g = document.createElement('div'); g.className = 'pv-guide'; Object.assign(g.style, { left: x + '%', top: 0, bottom: 0, width: '1px' }); $('pvEdit').appendChild(g); });
    gy.forEach((y) => { const g = document.createElement('div'); g.className = 'pv-guide'; Object.assign(g.style, { top: y + '%', left: 0, right: 0, height: '1px' }); $('pvEdit').appendChild(g); });
  }
  $('pvEdit').addEventListener('pointerdown', (e) => {
    const box = e.target.closest('.pv-box');
    if (!box) { selId = null; render(); return; }
    selId = box.dataset.id;
    const l = sel();
    const r = $('pvEdit').getBoundingClientRect();
    drag = { id: l.id, h: e.target.dataset.h || null, sx: e.clientX, sy: e.clientY, W: r.width, H: r.height, start: { x: l.x, y: l.y, w: l.w, h: l.h }, ratio: l.w / Math.max(0.1, l.h) };
    $('pvEdit').setPointerCapture(e.pointerId);
    renderBoxes(); renderList(); renderProps();
    e.preventDefault();
  });
  $('pvEdit').addEventListener('pointermove', (e) => {
    if (!drag) return;
    const l = comp.layers.find((x) => x.id === drag.id);
    if (!l) return;
    const dx = ((e.clientX - drag.sx) / drag.W) * 100;
    const dy = ((e.clientY - drag.sy) / drag.H) * 100;
    const s = drag.start;
    let { x, y, w, h } = s;
    const gx = [], gy = [];
    if (!drag.h) {
      x = s.x + dx; y = s.y + dy;
      // Imán: bordes de la pantalla, centro y bordes opuestos.
      let k = snap(x, [0, 50 - w / 2, 100 - w]); if (k.hit != null) { x = k.v; gx.push(k.v === 50 - w / 2 ? 50 : k.v === 0 ? 0 : 100); }
      k = snap(y, [0, 50 - h / 2, 100 - h]); if (k.hit != null) { y = k.v; gy.push(k.v === 50 - h / 2 ? 50 : k.v === 0 ? 0 : 100); }
    } else {
      const H = drag.h;
      if (H.includes('e')) w = s.w + dx;
      if (H.includes('s')) h = s.h + dy;
      if (H.includes('w')) { w = s.w - dx; x = s.x + dx; }
      if (H.includes('n')) { h = s.h - dy; y = s.y + dy; }
      // Esquina con Shift: mantiene la proporción.
      if (e.shiftKey && H.length === 2) {
        const nh = w / drag.ratio;
        if (H.includes('n')) y = s.y + s.h - nh;
        h = nh;
      }
      if (w < 3) { if (H.includes('w')) x -= 3 - w; w = 3; }
      if (h < 3) { if (H.includes('n')) y -= 3 - h; h = 3; }
      if (H.includes('e')) { const k = snap(x + w, [100, 50]); if (k.hit != null) { w = k.v - x; gx.push(k.v); } }
      if (H.includes('s')) { const k = snap(y + h, [100, 50]); if (k.hit != null) { h = k.v - y; gy.push(k.v); } }
      if (H.includes('w')) { const k = snap(x, [0, 50]); if (k.hit != null) { w += x - k.v; x = k.v; gx.push(k.v); } }
      if (H.includes('n')) { const k = snap(y, [0, 50]); if (k.hit != null) { h += y - k.v; y = k.v; gy.push(k.v); } }
    }
    Object.assign(l, { x: round(x), y: round(y), w: round(w), h: round(h) });
    const el = $('pvEdit').querySelector(`[data-id="${l.id}"]`);
    if (el) Object.assign(el.style, { left: l.x + '%', top: l.y + '%', width: l.w + '%', height: l.h + '%' });
    showGuides(gx, gy);
    push();
    renderProps(true);
  });
  const endDrag = () => { if (!drag) return; drag = null; showGuides([], []); render(); };
  $('pvEdit').addEventListener('pointerup', endDrag);
  $('pvEdit').addEventListener('pointercancel', endDrag);

  // ---- Lista de capas (arriba = al frente) ----
  function renderList() {
    const list = comp.layers.slice().reverse();
    $('lyList').innerHTML = list.length ? list.map((l) =>
      `<div class="ly-row${l.id === selId ? ' sel' : ''}${l.hidden ? ' off' : ''}" data-id="${l.id}">` +
      `<button type="button" data-a="eye" title="${l.hidden ? 'Mostrar' : 'Ocultar'}">${l.hidden ? '◌' : '👁'}</button>` +
      `<span class="ic">${ICONS[l.kind] || '•'}</span><span class="nm">${esc(l.name || l.kind)}</span>` +
      '<button type="button" data-a="up" title="Al frente">↑</button><button type="button" data-a="down" title="Atrás">↓</button>' +
      '<button type="button" data-a="dup" title="Duplicar">⧉</button><button type="button" data-a="del" title="Quitar capa">✕</button></div>').join('')
      : '<div class="ly-empty">Sin capas. Toca una fuente para agregarla al Preview.</div>';
  }
  $('lyList').addEventListener('click', (e) => {
    const row = e.target.closest('[data-id]');
    if (!row) return;
    const i = comp.layers.findIndex((l) => l.id === row.dataset.id);
    const l = comp.layers[i];
    const a = e.target.closest('[data-a]') && e.target.closest('[data-a]').dataset.a;
    if (a === 'eye') l.hidden = !l.hidden;
    else if (a === 'up' && i < comp.layers.length - 1) comp.layers.splice(i + 1, 0, comp.layers.splice(i, 1)[0]);
    else if (a === 'down' && i > 0) comp.layers.splice(i - 1, 0, comp.layers.splice(i, 1)[0]);
    else if (a === 'dup') { const c = { ...clone(l), id: newId(), x: Math.min(90, l.x + 3), y: Math.min(90, l.y + 3) }; comp.layers.splice(i + 1, 0, c); selId = c.id; }
    else if (a === 'del') { comp.layers.splice(i, 1); if (selId === l.id) selId = null; }
    else selId = l.id;
    render();
  });
  // Mantener el clic y arrastrar una capa: cambia su orden (arriba = al frente).
  window.makeSortable($('lyList'), {
    item: '.ly-row',
    ignore: '[data-a]',
    onEnd(from, to) {
      const shown = comp.layers.slice().reverse();
      comp.layers = window.moveItem(shown, from, to).reverse();
      render();
    },
  });
  $('pvClear').addEventListener('click', () => {
    if (!comp.layers.length || !confirm('¿Quitar todas las capas del Preview? (Lo que está en vivo no cambia)')) return;
    comp.layers = []; selId = null; editar(null); renderScenes(); render();
  });

  // ---- Propiedades de la capa elegida ----
  function bgOptions(cur) {
    return MOTION_GROUPS.map(([g, label]) => `<optgroup label="Animados · ${esc(label)}">` +
      MOTION_DEFAULTS.map((m, i) => ((m.group || 'general') === g && motionListed(Timer.state, i, cur) ?`<option value="motion:${i}"${cur === 'motion:' + i ? ' selected' : ''}>${esc(motionBg(Timer.state, i).name)}</option>` : '')).join('') + '</optgroup>').join('') +
      '<optgroup label="Colores">' + Object.entries(BACKGROUNDS).filter(([, b]) => !b.transparent).map(([k, b]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${esc(b.name)}</option>`).join('') + '</optgroup>';
  }
  function renderProps(onlyNumbers) {
    const l = sel();
    const box = $('lyProps');
    if (!l) { box.innerHTML = ''; return; }
    if (onlyNumbers && box.dataset.id === l.id) {
      ['x', 'y', 'w', 'h'].forEach((k) => { const inp = box.querySelector(`[data-k="${k}"]`); if (inp && document.activeElement !== inp) inp.value = l[k]; });
      return;
    }
    box.dataset.id = l.id;
    const isText = l.kind === 'timer' || l.kind === 'lyrics' || l.kind === 'msg';
    // Color y legibilidad del texto: para que el temporizador (o la letra) no se pierda en el fondo.
    const colorRow = isText ? '<div class="ly-color">' +
      TEXT_COLORS.map((c) => `<button type="button" class="sw${(l.color || '#ffffff').toLowerCase() === c ? ' on' : ''}" data-color="${c}" style="--c:${c}" title="${c}"></button>`).join('') +
      `<input type="color" data-k="color" value="${esc(l.color || '#ffffff')}" title="Otro color">` +
      `<button class="mini${l.outline ? ' on' : ''}" type="button" data-tog="outline" title="Contorno oscuro alrededor de las letras">Contorno</button>` +
      `<button class="mini${l.boxed ? ' on' : ''}" type="button" data-tog="boxed" title="Recuadro oscuro detrás del texto">Recuadro</button></div>` : '';
    const extra = (l.kind === 'fondo' ? `<select data-k="bg">${bgOptions(l.bg || 'motion:0')}</select>`
      : l.kind === 'msg' ? `<input type="text" data-k="text" maxlength="160" value="${esc(l.text || '')}" placeholder="Texto del mensaje">`
        : l.kind === 'file' || l.kind === 'camera' ? `<div class="seg2" data-k="fit"><button type="button" data-fit="cover" class="${l.fit !== 'contain' ? 'on' : ''}">Llenar</button><button type="button" data-fit="contain" class="${l.fit === 'contain' ? 'on' : ''}">Encajar</button></div>` : '') + colorRow;
    box.innerHTML = extra +
      `<div class="ly-xywh">${[['x', 'X'], ['y', 'Y'], ['w', 'Ancho'], ['h', 'Alto']].map(([k, t]) => `<label>${t} %<input type="number" step="0.5" data-k="${k}" value="${l[k]}"></label>`).join('')}</div>` +
      '<div class="ly-btns"><button class="mini" type="button" data-do="full">Pantalla completa</button><button class="mini" type="button" data-do="center">Centrar</button></div>';
  }
  $('lyProps').addEventListener('input', (e) => {
    const l = sel();
    const k = e.target.dataset.k;
    if (!l || !k) return;
    if (['x', 'y', 'w', 'h'].includes(k)) { const v = Number(e.target.value); if (!Number.isFinite(v)) return; l[k] = Math.max(k === 'w' || k === 'h' ? 3 : -100, Math.min(k === 'w' || k === 'h' ? 200 : 100, v)); }
    else l[k] = e.target.value;
    push(); renderBoxes();
  });
  $('lyProps').addEventListener('change', (e) => {
    const l = sel();
    if (!l) return;
    if (e.target.dataset.k === 'bg') { l.bg = e.target.value; render(); }
    if (e.target.dataset.k === 'color') render();
  });
  $('lyProps').addEventListener('click', (e) => {
    const l = sel();
    if (!l) return;
    const fit = e.target.closest('[data-fit]');
    if (fit) { l.fit = fit.dataset.fit; render(); return; }
    const col = e.target.closest('[data-color]');
    if (col) { l.color = col.dataset.color; render(); return; }
    const tog = e.target.closest('[data-tog]');
    if (tog) { l[tog.dataset.tog] = !l[tog.dataset.tog]; render(); return; }
    const d = e.target.closest('[data-do]');
    if (!d) return;
    if (d.dataset.do === 'full') Object.assign(l, { x: 0, y: 0, w: 100, h: 100 });
    if (d.dataset.do === 'center') Object.assign(l, { x: round((100 - l.w) / 2), y: round((100 - l.h) / 2) });
    render();
  });
  // Flechas del teclado: mueven la capa elegida (Shift = más rápido). Supr: la quita.
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('[data-section="timer"]').hidden || !sel() || (e.target.closest && e.target.closest('input, textarea, select'))) return;
    const l = sel();
    const step = e.shiftKey ? 5 : 0.5;
    const mv = { ArrowLeft: ['x', -step], ArrowRight: ['x', step], ArrowUp: ['y', -step], ArrowDown: ['y', step] }[e.key];
    if (mv) { e.preventDefault(); e.stopPropagation(); l[mv[0]] = round(l[mv[0]] + mv[1]); render(); return; }
    if (e.key === 'Delete') { comp.layers = comp.layers.filter((x) => x !== l); selId = null; render(); }
  }, true);

  // ---- Agregar una fuente como capa (desde Fuentes) ----
  function addLayer(spec) {
    const box = DEFAULT_BOX[spec.kind] || DEFAULT_BOX.timer;
    // Si el Preview está vacío, la primera imagen o cámara ocupa toda la pantalla.
    const full = !comp.layers.length && (spec.kind === 'camera' || spec.kind === 'file');
    const l = { id: newId(), ...spec, ...(full ? DEFAULT_BOX.fondo : box) };
    if (spec.kind === 'camera') l.take = Date.now();
    // El reloj y la letra empiezan con contorno para que no se pierdan sobre el fondo.
    if (spec.kind === 'timer' || spec.kind === 'lyrics') l.outline = true;
    // Fondos y negro van detrás de todo; lo demás, al frente.
    if (spec.kind === 'fondo' || spec.kind === 'black') comp.layers.unshift(l); else comp.layers.push(l);
    selId = l.id;
    render();
    toastMsg(`Preview: ${l.name} agregado`);
  }

  // ---- Pasar en vivo ----
  function take() {
    aplicarPpt(comp.layers);
    const layers = clone(comp.layers);
    layers.forEach((l) => { if (l.kind === 'camera') l.take = Date.now(); });
    Timer.actions.setScreen({ mode: 'comp', comp: { layers, trans, at: Date.now() } });
    toastMsg(layers.length ? '🔴 Preview en vivo en las salidas con el Estudio' : 'En vivo: pantalla negra (Preview vacío)');
  }
  $('takeBtn').addEventListener('click', (e) => { e.currentTarget.blur(); take(); });
  $('takeTrans').addEventListener('click', (e) => {
    const b = e.target.closest('[data-trans]');
    if (!b) return;
    trans = b.dataset.trans;
    $('takeTrans').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  });
  document.addEventListener('keydown', (e) => {
    if (!window.grabandoAtajo && atajoEs(e, 'estudio-envivo') && !document.querySelector('[data-section="timer"]').hidden) { e.preventDefault(); take(); }
  });
  $('pvFromLive').addEventListener('click', () => {
    const scr = Timer.state.screen || {};
    if (scr.mode !== 'comp' || !scr.comp || !Array.isArray(scr.comp.layers)) { toastMsg('Lo que está en vivo no es una composición del estudio'); return; }
    comp = { layers: clone(scr.comp.layers).map((l) => ({ ...l, id: newId() })) };
    selId = null;
    editar(null);
    renderScenes();
    render();
    toastMsg('Preview igual que el en vivo');
  });

  // ---- Escenas guardadas (compartidas, en el estado) ----
  let naming = false;
  const scenes = () => (Array.isArray(Timer.state.compScenes) ? Timer.state.compScenes : []);
  // La escena guardada que se cargó en el Preview: se puede actualizar con lo que tiene ahora
  // (misma escena, mismo lugar en la lista; las macros que la usan siguen funcionando).
  let editando = null;
  try { editando = localStorage.getItem('estudio-editando') || null; } catch { /* sin almacenamiento */ }
  function editar(id) {
    editando = id || null;
    try { if (editando) localStorage.setItem('estudio-editando', editando); else localStorage.removeItem('estudio-editando'); } catch { /* sin almacenamiento */ }
  }
  const enEdicion = () => (editando ? scenes().find((s) => s.id === editando) || null : null);
  // Lo que se guarda de las capas: sin la diapositiva de PowerPoint del momento (se pone al usarla).
  const capasParaGuardar = () => clone(comp.layers).map((l) => { const c = { ...l }; delete c.slide; return c; });
  function renderScenes() {
    const box = $('compScenes');
    // No se rehace mientras se escribe el nombre (el botón con foco no cuenta: antes eso
    // impedía que «Guardar escena» mostrara el campo del nombre).
    if (document.activeElement && document.activeElement.id === 'sceneName' && naming) return;
    const liveAt = (Timer.state.screen || {}).comp;
    // Cada escena muestra qué tiene (íconos de sus capas) para reconocerla de un vistazo.
    // En cascada: solo el nombre de cada escena.
    const ed = enEdicion();
    box.innerHTML = scenes().map((sc, n) => `<span class="ly-scene${ed && ed.id === sc.id ? ' editando' : ''}" style="--i:${Math.min(n, 14)}"><button class="mini" type="button" data-scene="${sc.id}" title="Cargar «${esc(sc.name)}» en el Preview">${esc(sc.name)}</button><i data-delscene="${sc.id}" title="Borrar escena">✕</i></span>`).join('') +
      (scenes().length || naming ? '' : '<span class="ly-scene-empty">Arma el Preview y guárdalo aquí para usarlo con un toque →</span>') +
      (naming ? '<span class="ly-scene-new"><input type="text" id="sceneName" maxlength="30" placeholder="Nombre de la escena"><button class="mini" type="button" id="sceneOk">Guardar</button></span>'
        : (ed ? `<button class="mini" type="button" id="sceneUpd" title="Guarda lo que tiene el Preview en la escena «${esc(ed.name)}»">↻ Actualizar «${esc(ed.name)}»</button>` : '') +
          '<button class="mini" type="button" id="sceneNew" title="Guarda el Preview como escena">＋ Guardar escena</button>');
    if (naming) setTimeout(() => $('sceneName') && $('sceneName').focus(), 0);
    void liveAt;
  }
  function saveScene() {
    const name = ($('sceneName').value || '').trim();
    if (!name) { $('sceneName').focus(); return; }
    // Con el nombre de una escena que ya existe, se actualiza esa (conserva su lugar y sus macros).
    const igual = scenes().find((s) => s.name === name);
    const id = igual ? igual.id : newId();
    Timer.actions.setCompScenes(igual ? scenes().map((s) => (s === igual ? { ...s, layers: capasParaGuardar() } : s)) : [...scenes(), { id, name, layers: capasParaGuardar() }]);
    editar(id);
    naming = false;
    if (document.activeElement) document.activeElement.blur();
    renderScenes();
    toastMsg(`Escena «${name}» guardada`);
  }
  function actualizarEscena() {
    const ed = enEdicion();
    if (!ed) { editar(null); renderScenes(); return; }
    Timer.actions.setCompScenes(scenes().map((s) => (s.id === ed.id ? { ...s, layers: capasParaGuardar() } : s)));
    renderScenes();
    toastMsg(`Escena «${ed.name}» actualizada`);
  }
  $('compScenes').addEventListener('click', (e) => {
    if (e.target.closest('#sceneNew')) { naming = true; renderScenes(); return; }
    if (e.target.closest('#sceneOk')) { saveScene(); return; }
    if (e.target.closest('#sceneUpd')) { actualizarEscena(); return; }
    const del = e.target.closest('[data-delscene]');
    if (del) {
      const sc = scenes().find((s) => s.id === del.dataset.delscene);
      if (sc && confirm(`¿Borrar la escena «${sc.name}»?`)) { if (sc.id === editando) editar(null); Timer.actions.setCompScenes(scenes().filter((s) => s !== sc)); }
      return;
    }
    const b = e.target.closest('[data-scene]');
    if (!b) return;
    const sc = scenes().find((s) => s.id === b.dataset.scene);
    if (!sc) return;
    comp = { layers: clone(sc.layers).map((l) => ({ ...l, id: newId() })) };
    selId = null;
    editar(sc.id);
    render();
    renderScenes();
    toastMsg(`Escena «${sc.name}» en el Preview: edítala y usa «Actualizar» para guardar los cambios`);
  });
  // Mantener el clic y arrastrar una escena: cambia su orden (se guarda para todos los equipos).
  window.makeSortable($('compScenes'), {
    item: '.ly-scene',
    ignore: '[data-delscene], input',
    onEnd(from, to) {
      Timer.actions.setCompScenes(window.moveItem(scenes(), from, to));
      lastScenes = '';
    },
  });
  $('compScenes').addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') saveScene();
    if (e.key === 'Escape') { naming = false; document.activeElement.blur(); renderScenes(); }
  });

  // ---- A qué salidas va el En vivo ----
  // La tablet siempre lo recibe; cada salida HDMI de Output se enciende o apaga aquí (escena «Estudio»).
  function renderOuts() {
    const s = Timer.state;
    const slots = slotsOf(s);
    // Ya no hay tablet: solo las salidas de Output que reciben el Estudio.
    const html = '<span class="lbl">Sale en:</span>' +
      outputSlots(s).map((i) => {
        const L = linkedTo(s, i);
        const on = slots[i].source === 'estudio' || (L != null && slots[L].source === 'estudio');
        return `<button type="button" class="out-chip${on ? ' on' : ''}" data-out="${i}" title="${L != null ? `${SLOT_NAMES[i]} está unida a ${SLOT_NAMES[L]} (🔗 en Output)` : on ? 'Quitar el estudio de esta salida' : 'Mandar el En vivo a esta salida'}"><i></i>${esc(SLOT_NAMES[i])}${slots[i].dest ? '' : ' <small>(sin pantalla)</small>'}${L != null ? ` <small>🔗 ${esc(SLOT_NAMES[L])}</small>` : ''}</button>`;
      }).join('');
    if ($('studioOuts').dataset.html !== html) { $('studioOuts').innerHTML = html; $('studioOuts').dataset.html = html; }
  }
  $('studioOuts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-out]');
    if (!b) return;
    const i = Number(b.dataset.out);
    const s = Timer.state;
    const L = linkedTo(s, i);
    if (L != null) { toastMsg(`${SLOT_NAMES[i]} está unida a ${SLOT_NAMES[L]}: sepáralas en Output (🔗)`); return; }
    const slot = slotsOf(s)[i];
    const on = slot.source === 'estudio';
    Timer.actions.setSlot(i, { source: on ? 'none' : 'estudio', media: null });
    toastMsg(on ? `${SLOT_NAMES[i]}: sin señal` : slot.dest ? `${SLOT_NAMES[i]}: muestra el En vivo del estudio` : `${SLOT_NAMES[i]} recibe el estudio: elige su pantalla HDMI en Output`);
  });

  let lastScenes = '';
  Timer.onChange((s) => {
    renderOuts();
    if (refrescarAp(comp.layers)) render(); // cambió el archivo de un apartado
    const sig = JSON.stringify(s.compScenes || []);
    if (sig !== lastScenes) { lastScenes = sig; renderScenes(); }
    const scr = s.screen || {};
    $('liveName').textContent = scr.mode === 'comp' ? `Composición · ${(scr.comp && scr.comp.layers || []).filter((l) => !l.hidden).length} capas` : '';
  });

  // Para las macros: carga una escena guardada en el Preview y la pasa en vivo (con la transición elegida).
  function escenaEnVivo(id) {
    const sc = scenes().find((s) => s.id === id);
    if (!sc) return false;
    comp = { layers: clone(sc.layers).map((l) => ({ ...l, id: newId() })) };
    selId = null;
    editar(sc.id);
    render();
    renderScenes();
    const layers = clone(comp.layers);
    layers.forEach((l) => { if (l.kind === 'camera') l.take = Date.now(); });
    Timer.actions.setScreen({ mode: 'comp', comp: { layers, trans, at: Date.now() } });
    return true;
  }
  // presentar.js avisa cuando cambia la diapositiva (o se carga o se cierra la presentación):
  // el Preview la muestra al momento.
  function pptCambio() { if (comp.layers.some((l) => l.kind === 'camera' && l.deviceId === 'ppt')) push(); }
  window.Estudio = { addLayer, take, escenaEnVivo, escenas: () => scenes().map((s) => ({ id: s.id, nombre: s.name })), aplicarPpt, pptCambio };
  render();
  renderScenes();
  renderOuts();

  // ---- Tamaños de las secciones (como en Output): se arrastran las líneas entre ellas ----
  // Entre Estudio y Control, entre los monitores y los paneles de abajo, y entre los tres paneles.
  // Se recuerda en este equipo; doble clic en una línea la deja como venía.
  (function tamanos() {
    const main = document.querySelector('.main[data-section="timer"]');
    if (!main) return;
    const left = main.querySelector('.left'), side = main.querySelector('.side');
    const studio = main.querySelector('.studio'), bottom = main.querySelector('.studio-bottom');
    if (!left || !side || !studio || !bottom) return;
    const cols = () => [...bottom.children];
    const KEY = 'medios-estudio-tam';
    let t = {};
    try { t = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { t = {}; }
    const guardar = () => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* sin almacenamiento */ } };
    const VARS = { side: '--w-side', mon: '--mon-h', b1: '--w-b1', b2: '--w-b2' };
    const aplicar = () => Object.entries(VARS).forEach(([k, v]) => { if (t[k]) main.style.setProperty(v, t[k] + 'px'); else main.style.removeProperty(v); });
    const mk = (cls, key) => { const el = document.createElement('div'); el.className = 'split ' + cls; el.dataset.key = key; el.title = 'Arrastra para cambiar el tamaño · doble clic: como venía'; main.appendChild(el); return el; };
    const lineas = { side: mk('v', 'side'), mon: mk('h', 'mon'), b1: mk('v', 'b1'), b2: mk('v', 'b2') };
    function colocar() {
      if (!main.offsetParent) return; // Estudio no está a la vista
      const o = main.getBoundingClientRect(), l = left.getBoundingClientRect(), sd = side.getBoundingClientRect();
      const st = studio.getBoundingClientRect(), b = bottom.getBoundingClientRect();
      const [c1, c2, c3] = cols().map((c) => c.getBoundingClientRect());
      Object.assign(lineas.side.style, { left: (l.right + sd.left) / 2 - o.left - 7 + 'px', top: sd.top - o.top + 'px', height: sd.height + 'px' });
      Object.assign(lineas.mon.style, { left: l.left - o.left + 'px', width: l.width + 'px', top: (st.bottom + b.top) / 2 - o.top - 7 + 'px' });
      const vis = b.top < l.bottom; // los paneles de abajo pueden quedar fuera si Estudio se desplazó
      [['b1', c1, c2], ['b2', c2, c3]].forEach(([k, a, z]) => {
        Object.assign(lineas[k].style, { left: (a.right + z.left) / 2 - o.left - 7 + 'px', top: Math.max(b.top, l.top) - o.top + 'px', height: Math.max(0, Math.min(b.bottom, l.bottom) - Math.max(b.top, l.top)) + 'px', display: vis ? '' : 'none' });
      });
    }
    const ro = new ResizeObserver(() => requestAnimationFrame(colocar));
    [main, left, studio, bottom].forEach((el) => ro.observe(el));
    left.addEventListener('scroll', colocar, { passive: true });
    aplicar();
    let drag = null, inicio = null, ultimo = null, cuadro = 0;
    main.addEventListener('pointerdown', (e) => {
      const s = e.target.closest('.split');
      if (!s || s.parentElement !== main) return;
      e.preventDefault();
      drag = s;
      // Medidas al empezar: el tamaño cambia lo mismo que se mueve el mouse.
      const [c1, c2] = cols().map((c) => c.getBoundingClientRect());
      inicio = { x: e.clientX, y: e.clientY, side: side.getBoundingClientRect().width, mon: $('pvFit').getBoundingClientRect().height, b1: c1.width, b2: c2.width, b: bottom.getBoundingClientRect(), l: left.getBoundingClientRect() };
      s.classList.add('drag');
      document.body.classList.add('resizing');
      try { s.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
    });
    function mover() {
      cuadro = 0;
      if (!drag || !ultimo) return;
      const i = inicio, dx = ultimo.clientX - i.x, dy = ultimo.clientY - i.y;
      const k = drag.dataset.key;
      if (k === 'side') t.side = Math.round(Math.max(340, Math.min(700, i.side - dx)));
      if (k === 'mon') t.mon = Math.round(Math.max(140, Math.min(i.l.height - 380, i.mon + dy)));
      if (k === 'b1') t.b1 = Math.round(Math.max(260, Math.min(i.b.width - i.b2 - 260, i.b1 + dx)));
      if (k === 'b2') t.b2 = Math.round(Math.max(200, Math.min(i.b.width - i.b1 - 260, i.b2 + dx)));
      if (k === 'b1' && !t.b2) t.b2 = Math.round(i.b2); // la del medio queda como estaba
      aplicar();
      colocar();
    }
    main.addEventListener('pointermove', (e) => { if (!drag) return; ultimo = e; if (!cuadro) cuadro = requestAnimationFrame(mover); });
    const fin = () => {
      if (!drag) return;
      if (cuadro) { cancelAnimationFrame(cuadro); mover(); }
      drag.classList.remove('drag'); drag = null; ultimo = null; inicio = null;
      document.body.classList.remove('resizing');
      requestAnimationFrame(colocar);
      guardar();
    };
    main.addEventListener('pointerup', fin);
    main.addEventListener('pointercancel', fin);
    main.addEventListener('dblclick', (e) => {
      const s = e.target.closest('.split');
      if (!s || s.parentElement !== main) return;
      delete t[s.dataset.key];
      if (s.dataset.key === 'b1') delete t.b2; // la del medio depende de la primera
      aplicar(); colocar(); guardar();
    });
    window.addEventListener('resize', () => requestAnimationFrame(colocar));
    document.addEventListener('click', (e) => { if (e.target.closest('#tabs [data-view]')) setTimeout(colocar, 60); });
    setTimeout(colocar, 300);
  }());
})();
