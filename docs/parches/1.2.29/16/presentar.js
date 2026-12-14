// «Presentar con MeDios»: por si la presentación de PowerPoint no llega a las pantallas (se abrió en
// otro monitor, Windows + P quedó en «Duplicar»…). PowerPoint solo saca cada diapositiva como imagen
// (main.js › ppt-preparar) y MeDios las pone él mismo en las salidas, como un archivo más: van a las
// salidas marcadas en «Va a» (las mismas que «Los archivos van a») y «Quitar» las devuelve a lo que
// tenían. Se abre con clic derecho en Fuentes › PowerPoint. Con la ventana cerrada, los botones quedan en el espacio libre de Archivos.
(function presentar() {
  const bridge = window.desktop;
  if (!bridge || !bridge.pptPreparar) return; // solo en la app de escritorio
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);
  const AR = () => window.MDArchivos;

  // La presentación de ahora: { id, nombre, total, n, listo }
  let P = null;
  let prep = null; // { timer } mientras PowerPoint saca las diapositivas
  let lastTake = 0;
  const centrada = {}; // «id:n» de la última diapositiva centrada en cada tira (ventana y Biblia)
  const NEGRO = (() => { const c = document.createElement('canvas'); c.width = 16; c.height = 9; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 16, 9); return c.toDataURL('image/png'); })();
  const url = (n) => `/ppt/${P.id}/${n}.jpg`;

  // Transición de PowerPoint (EntryEffect y segundos) → la que hacen las pantallas (pantalla.html ›
  // pptCambio). Las que no se pueden copiar igual se hacen con la más parecida (o un fundido).
  const DIR4 = ['izq', 'arriba', 'der', 'abajo'];
  function transicion(e, seg) {
    const d = Math.min(5, Math.max(0.1, Number(seg) || 0.7));
    const en = (a, b) => e >= a && e <= b;
    if (e === 0 || e === 257 || e === 3844) return { t: 'corte' };
    if (e === 258 || en(3896, 3897)) return { t: 'negro', d };
    if (en(3852, 3855)) return { t: 'empujar', dir: ['abajo', 'izq', 'der', 'arriba'][e - 3852], d };
    if (en(1281, 1288)) return { t: 'cubrir', dir: ['izq', 'arriba', 'der', 'abajo', 'izq', 'der', 'izq', 'der'][e - 1281], d };
    if (en(2049, 2056)) return { t: 'descubrir', dir: ['izq', 'arriba', 'der', 'abajo', 'izq', 'der', 'izq', 'der'][e - 2049], d };
    if (en(2817, 2820)) return { t: 'barrido', dir: DIR4[e - 2817], d };
    if (en(3585, 3586) || e === 3885 || e === 3887) return { t: 'dividir', dir: 'h', d };
    if (en(3587, 3588) || e === 3884 || e === 3886) return { t: 'dividir', dir: 'v', d };
    if (en(3073, 3074)) return { t: 'caja', d };
    if (en(3845, 3846) || e === 3851) return { t: 'circulo', d };
    if (en(3345, 3350) || en(3890, 3893)) return { t: 'zoom', d };
    // Las que mueven la diapositiva (Desplazar, Cambiar, Voltear, Cubo, Girar, Cuadro, Órbita…)
    for (const [a, b] of [[3930, 3933], [3901, 3904], [3905, 3908], [3914, 3917], [3918, 3921], [3922, 3925], [3926, 3929]]) if (en(a, b)) return { t: 'empujar', dir: DIR4[e - a], d };
    if (e === 3880 || e === 3882 || e === 3899) return { t: 'empujar', dir: 'izq', d };
    if (e === 3881 || e === 3883 || e === 3900) return { t: 'empujar', dir: 'der', d };
    return { t: 'fundido', d };
  }

  // ¿Qué muestran las salidas? (lo que manda es el estado: si alguien pone otra cosa, ya no está en vivo)
  function enVivo() {
    if (!P) return { slots: [], negro: false };
    const s = Timer.state;
    const slots = outputSlots(s).filter((i) => { const x = slotsOf(s)[i]; return x && x.source === 'media' && x.media && String(x.media.id || '').startsWith('ppt-' + P.id + '-'); });
    const m = slots.length ? slotsOf(s)[slots[0]].media : null;
    return { slots, negro: !!(m && m.negro) };
  }
  // Salidas donde un versículo está encima de la presentación (debajo sigue ella).
  function tapada() {
    if (!P) return [];
    const g = Timer.actions.bibliaDebajo();
    const slots = slotsOf(Timer.state);
    return outputSlots(Timer.state).filter((i) => g[i] && slots[i].source === 'lyrics' && g[i].media && String(g[i].media.id || '').startsWith('ppt-' + P.id + '-'));
  }
  function media(negro) {
    lastTake = Math.max(lastTake + 1, Date.now());
    // Al poner o quitar el negro: un fundido corto (como la tecla B de PowerPoint).
    const deNegro = enVivo().negro;
    const tr = P.trans && P.trans[P.n] ? P.trans[P.n] : [1793, 0.7];
    return {
      ppt: negro || deNegro ? { t: 'fundido', d: 0.3 } : transicion(Number(tr[0]) || 0, tr[1]),
      pre: !negro && P.n < P.total ? url(P.n + 1) : '', // las pantallas la van cargando

      id: `ppt-${P.id}-${negro ? 'negro' : P.n}`, take: lastTake, url: negro ? NEGRO : url(P.n), kind: 'image', negro: !!negro,
      name: negro ? 'Pantalla negra' : `${P.nombre} · ${P.n} de ${P.total}`, fit: 'contain', loop: false, playing: false,
      startedAt: Timer.now(), offset: 0, duration: 0,
    };
  }
  // Si ya está en pantalla (o detrás de un versículo), sigue en esas mismas salidas.
  function enviar(negro, nuevas) {
    if (!P || !P.listo) return;
    const ya = [...enVivo().slots, ...tapada()];
    Timer.actions.anuncio(ya.length && !nuevas ? ya : AR().fileDests(), media(negro));
  }
  function quitar() {
    const v = enVivo();
    if (v.slots.length || tapada().length) Timer.actions.quitarAnuncio();
  }
  function ir(n) {
    if (!P || !P.listo) return;
    n = Math.max(1, Math.min(P.total, n));
    const v = enVivo();
    const tapa = tapada().length > 0;
    if (n === P.n && !v.negro && !tapa) return;
    P.n = n;
    // Detrás de un versículo: tocar una diapositiva la trae de vuelta y el versículo se quita.
    if (v.slots.length || tapa) enviar(false);
    render();
  }
  function negro() {
    if (!P || !P.listo) return;
    const v = enVivo();
    if (!v.slots.length) { toastMsg('Primero envía la presentación a las pantallas'); return; }
    enviar(!v.negro);
  }
  function terminar() {
    quitar();
    P = null;
    cerrarVentana();
    render();
  }

  // ---- Preparar (PowerPoint saca las diapositivas) ----
  async function preparar(origen) {
    if (prep) return;
    const r = await bridge.pptPreparar(origen).catch((e) => ({ error: e.message }));
    if (!r || r.cancelado || r.error) { if (r && r.error) toastMsg(r.error); return; }
    quitar(); // la anterior sale de las pantallas
    P = { id: r.id, nombre: '', total: 0, n: 1, listo: false, n0: 0 };
    prep = { timer: setInterval(revisar, 300) };
    render();
  }
  async function revisar() {
    const t = await bridge.pptTarea().catch(() => null);
    if (!t || !P || t.id !== P.id) return;
    P.nombre = t.nombre || P.nombre;
    P.total = t.total || 0;
    P.listos = t.n || 0;
    P.trans = t.trans || {};
    if (t.fase === 'error') {
      clearInterval(prep.timer); prep = null;
      toastMsg('No se pudo: ' + (t.error || 'PowerPoint no respondió'));
      P = null;
    } else if (t.fase === 'listo') {
      clearInterval(prep.timer); prep = null;
      P.listo = true;
      P.n = Math.max(1, Math.min(P.total, t.actual || 1)); // donde iba la presentación de PowerPoint
      renderStrip();
    }
    render();
  }

  // ---- Ventana ----
  const abierta = () => $('pptModal').classList.contains('open');
  function abrirVentana() {
    $('pptMenu').hidden = true;
    $('pptModal').classList.add('open');
    centrada.ppStrip = '';
    render();
    renderStrip();
  }
  function cerrarVentana() { $('pptModal').classList.remove('open'); render(); }

  function renderDests() {
    const sel = new Set(AR().fileDests());
    const html = outputSlots(Timer.state).map((i) => `<button type="button" data-pdest="${i}" class="${sel.has(i) ? 'on' : ''}">${esc(SLOT_NAMES[i])}</button>`).join('');
    [$('ppDests'), $('bpDests')].forEach((d) => { if (d.dataset.html !== html) { d.innerHTML = html; d.dataset.html = html; } });
  }
  function renderStrip() { tira($('ppStrip')); tira($('bpStrip')); }
  function tira(s) {
    if (!P || !P.listo) { s.innerHTML = ''; s.dataset.id = ''; return; }
    if (s.dataset.id !== P.id) {
      s.dataset.id = P.id;
      s.innerHTML = Array.from({ length: P.total }, (_, k) => `<button type="button" class="pp-th" data-n="${k + 1}"><img loading="lazy" src="${url(k + 1)}" alt=""><span>${k + 1}</span></button>`).join('');
    }
    s.querySelectorAll('.pp-th').forEach((b) => b.classList.toggle('on', Number(b.dataset.n) === P.n));
    // Centra la diapositiva actual solo cuando cambia (o al abrir). Entre cambios la tira queda
    // libre: se puede recorrer para ver las demás sin que vuelva sola al centro.
    const on = s.querySelector('.pp-th.on');
    const clave = `${P.id}:${P.n}`;
    if (on && !s.hidden && s.clientWidth && clave !== centrada[s.id]) {
      const x = s.scrollLeft + on.getBoundingClientRect().left - s.getBoundingClientRect().left - s.clientWidth / 2 + on.offsetWidth / 2;
      s.scrollTo({ left: x, behavior: centrada[s.id] ? 'smooth' : 'instant' });
      centrada[s.id] = clave;
    }
  }
  const setSrc = (img, src) => { if (src) { if (img.getAttribute('src') !== src) img.src = src; img.style.visibility = ''; } else { img.removeAttribute('src'); img.style.visibility = 'hidden'; } };
  function render() {
    const v = enVivo();
    const vivo = v.slots.length > 0;
    const listo = !!(P && P.listo);
    // Ventana
    $('ppLive').hidden = !vivo;
    $('ppLiveTxt').textContent = vivo ? `En vivo en ${v.slots.length === 1 ? AR().destNames(v.slots) : v.slots.length + ' pantallas'}` : '';
    $('ppName').textContent = P ? (P.nombre || 'Preparando…') : 'Ninguna presentación';
    $('ppInfo').textContent = !P ? 'Elige cuál mostrar' : listo ? `${P.total} diapositiva${P.total === 1 ? '' : 's'}` : 'Preparando…';
    $('ppEmpty').hidden = !!P;
    $('ppPrep').hidden = !P || listo;
    $('ppMain').hidden = !listo;
    $('ppStrip').hidden = !listo;
    $('ppAbierto').disabled = $('ppElegir').disabled = !!prep;
    if (P && !listo) {
      $('ppPrepTxt').textContent = P.total ? `Preparando las diapositivas… ${P.listos || 0} de ${P.total}` : 'Abriendo la presentación en PowerPoint…';
      $('ppBar').style.width = P.total ? Math.round(100 * (P.listos || 0) / P.total) + '%' : '6%';
    }
    if (listo) {
      $('ppNowLbl').textContent = vivo ? (v.negro ? 'En las pantallas: negro' : 'Ahora en las pantallas') : 'Vista previa (aún no sale)';
      $('ppCount').textContent = `Diapositiva ${P.n} de ${P.total}`;
      setSrc($('ppCur'), url(P.n));
      setSrc($('ppNext'), P.n < P.total ? url(P.n + 1) : '');
      $('ppCurBox').classList.toggle('vivo', vivo);
      $('ppCurBox').classList.toggle('negro', vivo && v.negro);
      $('ppNext').parentElement.classList.toggle('fin', P.n >= P.total);
      renderStrip();
    }
    document.querySelectorAll('[data-ppt="ant"]').forEach((b) => { b.disabled = !listo || (P.n <= 1 && !v.negro); });
    document.querySelectorAll('[data-ppt="sig"]').forEach((b) => { b.disabled = !listo || (P.n >= P.total && !v.negro); });
    document.querySelectorAll('[data-ppt="negro"]').forEach((b) => { b.disabled = !vivo; b.classList.toggle('on', vivo && v.negro); });
    const n = AR().fileDests().length;
    $('ppEnviar').disabled = !listo || (vivo && !v.negro && sameDests(v.slots));
    $('ppEnviar').textContent = vivo && !sameDests(v.slots) ? 'Enviar a las salidas marcadas' : `Enviar a ${n === 1 ? AR().destNames(AR().fileDests()) : n + ' pantallas'}`;
    $('ppQuitar').disabled = !vivo;
    renderDests();
    renderBiblia(v, vivo, listo);
    // Controles en Archivos: con la ventana cerrada y una presentación cargada
    const dock = $('pptDock');
    dock.hidden = !P || abierta();
    if (!dock.hidden) {
      dock.classList.toggle('vivo', vivo);
      dock.classList.toggle('negro', vivo && v.negro);
      $('pdTag').textContent = vivo ? (v.negro ? 'Negro' : 'En vivo') : listo ? 'Vista previa' : 'Preparando…';
      $('pdName').textContent = P.nombre || 'Presentación';
      $('pdCount').textContent = listo ? `${P.n} de ${P.total}` : (P.total ? `${P.listos || 0} de ${P.total}` : '');
      setSrc($('pdCur'), listo ? url(P.n) : '');
      setSrc($('pdNext'), listo && P.n < P.total ? url(P.n + 1) : '');
      $('pdEnviar').hidden = vivo;
      $('pdEnviar').disabled = !listo;
      $('pdEnviar').title = `Enviar a ${AR().destNames(AR().fileDests())}`;
      $('pdNegro').hidden = !vivo;
    }
  }
  // La misma presentación, en Biblia (abajo a la derecha).
  function renderBiblia(v, vivo, listo) {
    const tapa = listo && !vivo && tapada().length > 0;
    $('bpLive').hidden = !vivo && !tapa;
    $('bpLive').classList.toggle('detras', tapa);
    $('bpLiveTxt').textContent = tapa ? 'Detrás del versículo' : $('ppLiveTxt').textContent;
    $('bpName').textContent = P ? P.nombre.replace(/\.(pptx?|ppsx?|pptm|ppsm|odp)$/i, '') : '';
    $('bpTit').hidden = !!P;
    $('bibPpt').querySelectorAll('.bp-cab [data-bp]').forEach((b) => { b.hidden = listo; });
    $('bpCambiar').hidden = !listo;
    if (!listo) cerrarCambiar();
    document.querySelectorAll('[data-bp="abierto"], [data-bp="elegir"]').forEach((b) => { b.disabled = !!prep; });
    $('bpVacio').hidden = listo;
    $('bpCuerpo').hidden = $('bpStrip').hidden = $('bpPie').hidden = !listo;
    $('bpBarra').hidden = !P;
    if (!listo) {
      $('bpVacioTit').textContent = P ? (P.nombre || 'Preparando…') : '¿Qué presentación quieres mostrar?';
      $('bpVacioTxt').textContent = P ? $('ppPrepTxt').textContent : 'Usa la que está abierta en PowerPoint o elige el archivo.';
      $('bpBar').style.width = $('ppBar').style.width;
      return;
    }
    $('bpLbl').textContent = vivo ? (v.negro ? 'En negro' : 'En las pantallas') : 'Vista previa';
    $('bpAvance').style.width = (100 * P.n) / P.total + '%';
    $('bpCurBox').classList.toggle('tapada', tapa);
    $('bpVolver').tabIndex = tapa ? 0 : -1;
    $('bpCount').textContent = `${P.n} de ${P.total}`;
    setSrc($('bpCur'), url(P.n));
    setSrc($('bpNext'), P.n < P.total ? url(P.n + 1) : '');
    $('bpCurBox').classList.toggle('vivo', vivo);
    $('bpCurBox').classList.toggle('negro', vivo && v.negro);
    $('bpNextBox').classList.toggle('fin', P.n >= P.total);
    $('bpEnviar').disabled = $('ppEnviar').disabled;
    $('bpEnviar').textContent = tapa ? 'Volver a la presentación' : $('ppEnviar').textContent;
    $('bpEnviar').title = $('bpEnviar').textContent;
    $('bpQuitar').disabled = !vivo && !tapa;
    orillas();
  }
  const sameDests = (slots) => { const d = AR().fileDests(); return d.length === slots.length && d.every((i) => slots.includes(i)); };

  // ---- Botones ----
  function accion(a) {
    const v = enVivo();
    if (a === 'sig') { if (v.negro) enviar(false); else ir(P.n + 1); }
    else if (a === 'ant') { if (v.negro) enviar(false); else ir(P.n - 1); }
    else if (a === 'negro') negro();
    else if (a === 'enviar') enviar(false);
    else if (a === 'terminar') terminar();
    else if (a === 'abrir') abrirVentana();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ppt]');
    if (b && !b.disabled) { accion(b.dataset.ppt); b.blur(); }
  });
  $('ppClose').addEventListener('click', cerrarVentana);
  $('pptModal').addEventListener('click', (e) => { if (e.target === $('pptModal')) cerrarVentana(); });
  $('ppAbierto').addEventListener('click', () => preparar('abierto'));
  $('ppElegir').addEventListener('click', () => preparar('elegir'));
  const enviarBoton = () => {
    const v = enVivo();
    // Si cambió «Va a» con la presentación en vivo: se quita de donde estaba y va a las nuevas.
    const ya = [...v.slots, ...tapada()];
    if (v.slots.length && !sameDests(ya)) quitar();
    enviar(false, !tapada().length);
  };
  $('ppEnviar').addEventListener('click', enviarBoton);
  $('ppQuitar').addEventListener('click', quitar);
  [$('ppStrip'), $('bpStrip')].forEach((s) => s.addEventListener('click', (e) => { const b = e.target.closest('.pp-th'); if (b) { ir(Number(b.dataset.n)); b.blur(); } }));
  // «Cambiar ▾» (con una presentación cargada): usar la abierta o elegir otro archivo.
  function cerrarCambiar() { $('bpMenu').hidden = true; $('bpCambiar').setAttribute('aria-expanded', 'false'); }
  $('bpCambiar').addEventListener('click', () => {
    const m = $('bpMenu');
    if (!m.hidden) { cerrarCambiar(); return; }
    m.hidden = false;
    const r = $('bpCambiar').getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - m.offsetHeight - 8)) + 'px';
    $('bpCambiar').setAttribute('aria-expanded', 'true');
  });
  document.addEventListener('pointerdown', (e) => { if (!$('bpMenu').hidden && !e.target.closest('#bpMenu, #bpCambiar')) cerrarCambiar(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('bpMenu').hidden) { cerrarCambiar(); e.stopImmediatePropagation(); } }, true);
  $('bpMenu').addEventListener('click', (e) => { const b = e.target.closest('[data-bp]'); if (b) { cerrarCambiar(); preparar(b.dataset.bp); } });
  $('bpVolver').addEventListener('click', () => { enviar(false); $('bpVolver').blur(); });
  // La rueda del ratón mueve el carrusel hacia los lados, con un deslizamiento suave.
  [$('ppStrip'), $('bpStrip')].forEach((s) => {
    let meta = 0, cuadro = 0;
    const parar = () => { cancelAnimationFrame(cuadro); cuadro = 0; };
    const paso = () => {
      const falta = meta - s.scrollLeft;
      if (Math.abs(falta) < 1.5) { s.scrollTo({ left: meta, behavior: 'instant' }); cuadro = 0; return; }
      s.scrollTo({ left: s.scrollLeft + (falta > 0 ? Math.max(1, falta * 0.2) : Math.min(-1, falta * 0.2)), behavior: 'instant' });
      cuadro = requestAnimationFrame(paso);
    };
    s.addEventListener('wheel', (e) => {
      const max = s.scrollWidth - s.clientWidth;
      if (max <= 0 || e.ctrlKey) return;
      e.preventDefault();
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 34 : 1);
      meta = Math.max(0, Math.min(max, (cuadro ? meta : s.scrollLeft) + d * 1.6));
      if (!cuadro) cuadro = requestAnimationFrame(paso);
    }, { passive: false });
    s.addEventListener('pointerdown', parar);
  });
  // Las orillas del carrusel se desvanecen solo del lado donde hay más diapositivas.
  function orillas() {
    const s = $('bpStrip');
    s.style.setProperty('--izq', s.scrollLeft > 4 ? '28px' : '0px');
    s.style.setProperty('--der', s.scrollLeft < s.scrollWidth - s.clientWidth - 4 ? '28px' : '0px');
  }
  $('bpStrip').addEventListener('scroll', orillas, { passive: true });
  $('bibPpt').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bp]');
    if (!b || b.disabled) return;
    b.blur();
    if (b.dataset.bp === 'enviar') enviarBoton();
    else if (b.dataset.bp === 'quitar') quitar();
    else preparar(b.dataset.bp);
  });
  // Al abrir Biblia (o cambiar el tamaño) la tira se acomoda en la diapositiva de ahora.
  new ResizeObserver(() => { centrada.bpStrip = ''; if (P && P.listo) { tira($('bpStrip')); orillas(); } }).observe($('bpStrip'));
  [$('ppDests'), $('bpDests')].forEach((d) => d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pdest]');
    if (!b) return;
    const i = Number(b.dataset.pdest);
    const cur = AR().fileDests();
    const next = cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort((a, z) => outputSlots(Timer.state).indexOf(a) - outputSlots(Timer.state).indexOf(z));
    if (!next.length) { toastMsg('Deja marcada al menos una salida'); return; }
    Timer.actions.setFileDests(next);
    b.blur();
  }));

  // ---- Teclado: con la presentación en vivo (o la ventana abierta), las flechas y el control
  // remoto (Re Pág / Av Pág) pasan las diapositivas; B o «.» ponen negro (como en PowerPoint).
  window.addEventListener('keydown', (e) => {
    if (!P || !P.listo || e.ctrlKey || e.metaKey || e.altKey) return;
    // Escribiendo no se pasan diapositivas; solo el control remoto (Re Pág / Av Pág) sigue funcionando
    // mientras se escriben los apuntes de Biblia.
    const enApuntes = e.target.id === 'apTexto' && (e.key === 'PageDown' || e.key === 'PageUp') && enVivo().slots.length > 0;
    if (!enApuntes && e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const otra = document.querySelector('.modal.open:not(#pptModal)');
    if (otra) return;
    const vivo = enVivo().slots.length > 0;
    if (!abierta() && !vivo) return;
    // Las flechas solo desde Output (en Letras y Biblia siguen siendo de la letra y los versículos).
    const enOutput = !document.querySelector('[data-section="anuncios"]') || !document.querySelector('[data-section="anuncios"]').hidden;
    const k = e.key;
    let a = '';
    if (k === 'PageDown') a = 'sig';
    else if (k === 'PageUp') a = 'ant';
    else if ((abierta() || enOutput) && (k === 'ArrowRight' || k === 'ArrowDown')) a = 'sig';
    else if ((abierta() || enOutput) && (k === 'ArrowLeft' || k === 'ArrowUp')) a = 'ant';
    else if ((abierta() || enOutput) && (k === 'b' || k === 'B' || k === '.') && vivo) a = 'negro';
    else if (abierta() && k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrarVentana(); return; }
    if (!a) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    accion(a);
  }, true);

  // ---- Clic derecho en Fuentes › PowerPoint ----
  document.addEventListener('contextmenu', (e) => {
    const row = e.target.closest && e.target.closest('#liveSources [data-scene="cam:' + PPT_ID + '"], #liveSources [data-tab="cam:' + PPT_ID + '"]');
    if (!row) return;
    e.preventDefault();
    const m = $('pptMenu');
    m.hidden = false;
    m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 8) + 'px';
    m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 8) + 'px';
  });
  document.addEventListener('pointerdown', (e) => { if (!$('pptMenu').hidden && !e.target.closest('#pptMenu')) $('pptMenu').hidden = true; }, true);
  $('pptMenuBtn').addEventListener('click', () => { $('pptMenu').hidden = true; abrirVentana(); });

  Timer.onChange(() => render());
  render();
}());
