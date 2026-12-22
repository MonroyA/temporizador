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
  // ¿PowerPoint ya sacó esa diapositiva? Se puede presentar en cuanto está lista la primera que se
  // necesita: las demás se siguen preparando mientras tanto (antes había que esperar a todas).
  const hecha = (n) => !!P && (P.completa || n <= (P.listos || 0));
  // Las que conviene tener listas en las pantallas: la anterior y las dos siguientes (así pasar
  // hacia adelante o hacia atrás no espera a cargar la imagen).
  const vecinas = () => [P.n + 1, P.n + 2, P.n - 1].filter((k) => k >= 1 && k <= P.total && hecha(k)).map(url);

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
      pre: !negro && P.n < P.total && hecha(P.n + 1) ? url(P.n + 1) : '', // las pantallas la van cargando
      pres: negro ? [] : vecinas(),
      // Todas las pantallas empiezan la transición en el mismo instante (si ya tienen la imagen lista).
      pptAt: Timer.now() + 90,

      id: `ppt-${P.id}-${negro ? 'negro' : P.n}`, take: lastTake, url: negro ? NEGRO : url(P.n), kind: 'image', negro: !!negro,
      name: negro ? 'Pantalla negra' : `${P.nombre} · ${P.n} de ${P.total}`, fit: 'contain', loop: false, playing: false,
      startedAt: Timer.now(), offset: 0, duration: 0,
    };
  }
  // Una salida unida a otra (🔗 en Output) muestra lo de aquella y no lo suyo: si la presentación
  // va a ella, se separa (si no, esa pantalla se quedaba en negro o con lo de la otra). Si la que
  // copia también recibe la presentación, se dejan unidas (las dos la muestran igual).
  function soltarUniones(dest) {
    const s = Timer.state;
    const unidas = dest.filter((i) => { const L = linkedTo(s, i); return L != null && !dest.includes(L); });
    if (unidas.length) Timer.actions.clearLinks(unidas);
    return unidas;
  }
  // Si ya está en pantalla (o detrás de un versículo), sigue en esas mismas salidas.
  function enviar(negro, nuevas) {
    if (!P || !P.listo) return;
    const ya = [...enVivo().slots, ...tapada()];
    const dest = ya.length && !nuevas ? ya : AR().fileDests();
    soltarUniones(dest);
    Timer.actions.anuncio(dest, media(negro));
  }
  function quitar() {
    const v = enVivo();
    if (v.slots.length || tapada().length) Timer.actions.quitarAnuncio();
  }
  function ir(n) {
    if (!P || !P.listo) return;
    n = Math.max(1, Math.min(P.total, n));
    if (!hecha(n)) { toastMsg(`La diapositiva ${n} todavía se está preparando…`); return; }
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
    P = { id: r.id, nombre: '', total: 0, n: 1, listo: false, completa: false, listos: 0, n0: 0 };
    prep = { timer: setInterval(revisar, 200) };
    render();
  }
  async function revisar() {
    const t = await bridge.pptTarea().catch(() => null);
    if (!t || !P || t.id !== P.id) return;
    P.nombre = t.nombre || P.nombre;
    P.total = t.total || 0;
    const antes = P.listos || 0;
    P.listos = t.n || 0;
    P.trans = t.trans || {};
    calentar(antes, P.listos);
    if (t.fase === 'error') {
      clearInterval(prep.timer); prep = null;
      toastMsg('No se pudo: ' + (t.error || 'PowerPoint no respondió'));
      P = null;
    } else if (t.fase === 'listo') {
      clearInterval(prep.timer); prep = null;
      if (!P.listo) P.n = Math.max(1, Math.min(P.total, t.actual || 1)); // donde iba la presentación de PowerPoint
      P.listo = true;
      P.completa = true;
      renderStrip();
    } else if (!P.listo && P.total && P.listos >= Math.max(1, Math.min(P.total, t.actual || 1))) {
      // Ya está la diapositiva por donde empieza: se puede presentar mientras salen las demás.
      P.listo = true;
      P.n = Math.max(1, Math.min(P.total, t.actual || 1));
      renderStrip();
    } else if (P.listo) renderStrip();
    render();
  }

  // Cada diapositiva nueva se lee una vez aquí: así queda en la memoria de MeDios y las pantallas
  // la toman de ahí al instante (no la vuelve a leer del disco cada una).
  function calentar(de, a) {
    if (!P || a <= de) return;
    for (let k = de + 1; k <= a; k++) { try { fetch(url(k), { priority: 'low' }).catch(() => {}); } catch { /* sin fetch */ } }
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
      s.innerHTML = Array.from({ length: P.total }, (_, k) => `<button type="button" class="pp-th" data-n="${k + 1}"><img loading="lazy" decoding="async" alt=""><span>${k + 1}</span></button>`).join('');
    }
    s.querySelectorAll('.pp-th').forEach((b) => {
      const n = Number(b.dataset.n);
      b.classList.toggle('on', n === P.n);
      // Las que aún se preparan se ven como un hueco que late; al estar lista aparece la imagen.
      const ok = hecha(n);
      b.classList.toggle('pend', !ok);
      const img = b.firstElementChild;
      if (ok && img && !img.getAttribute('src')) img.src = url(n);
    });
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
    $('ppInfo').textContent = !P ? 'Elige cuál mostrar' : listo ? (P.completa ? `${P.total} diapositiva${P.total === 1 ? '' : 's'}` : `Preparando… ${P.listos} de ${P.total}`) : 'Preparando…';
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
      setSrc($('ppNext'), P.n < P.total && hecha(P.n + 1) ? url(P.n + 1) : '');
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
    sincronizarEstudio();
    // Controles en Archivos: con la ventana cerrada y una presentación cargada
    const dock = $('pptDock');
    // Ya no se muestra en Output: la presentación se maneja desde Biblia.
    dock.hidden = true;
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
  // ---- Fuente PowerPoint del Estudio ----
  // Las capas de PowerPoint del Preview y del En vivo muestran la diapositiva de esta presentación
  // y la siguen al pasarla (también con Negro). Al cerrarla vuelven a capturar la ventana de
  // PowerPoint. Solo lo hace el equipo que tiene la presentación (no Letras en otra PC).
  let syncT = 0, conPresentacion = false;
  function sincronizarEstudio() {
    if (syncT) return;
    syncT = setTimeout(() => {
      syncT = 0;
      if (window.Estudio && window.Estudio.pptCambio) window.Estudio.pptCambio();
      const d = window.MDPresentar && window.MDPresentar.diapositiva ? window.MDPresentar.diapositiva() : '';
      if (!d && !conPresentacion) return;
      conPresentacion = !!d;
      const scr = Timer.state.screen || {};
      const capas = scr.mode === 'comp' && scr.comp && Array.isArray(scr.comp.layers) ? scr.comp.layers : null;
      const esPpt = (l) => l && l.kind === 'camera' && l.deviceId === PPT_ID;
      if (!capas || !capas.some((l) => esPpt(l) && (l.slide || '') !== d)) return;
      const nuevas = capas.map((l) => {
        if (!esPpt(l)) return l;
        const c = { ...l };
        if (d) c.slide = d; else delete c.slide;
        return c;
      });
      Timer.actions.setScreen({ comp: { ...scr.comp, layers: nuevas } });
    }, 0);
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
    $('bpCambiar').hidden = $('bpTodas').hidden = !listo;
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
    $('bpCount').textContent = P.completa ? `${P.n} de ${P.total}` : `${P.n} de ${P.total} · preparando ${P.listos}`;
    setSrc($('bpCur'), url(P.n));
    setSrc($('bpNext'), P.n < P.total && hecha(P.n + 1) ? url(P.n + 1) : '');
    $('bpCurBox').classList.toggle('vivo', vivo);
    $('bpCurBox').classList.toggle('negro', vivo && v.negro);
    $('bpNextBox').classList.toggle('fin', P.n >= P.total);
    $('bpEnviar').disabled = $('ppEnviar').disabled;
    $('bpEnviar').textContent = tapa ? 'Volver a la presentación' : $('ppEnviar').textContent;
    $('bpEnviar').title = $('bpEnviar').textContent;
    $('bpQuitar').disabled = !vivo && !tapa;
    // Ya en las pantallas (a mano o desde una macro): solo «Quitar»; «Va a» y «Enviar» vuelven al quitarla.
    $('bpPie').classList.toggle('en-vivo', vivo);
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

  // Para las macros (macros.js): enviar la presentación sin abrir la ventana. Si aún no está
  // cargada, se toma la que está abierta en PowerPoint y se espera a que esté lista.
  async function enviarDesdeMacro(slots, desdeInicio) {
    if (!P || (!P.listo && !prep)) {
      await preparar('abierto');
      if (!P) return 'no hay una presentación abierta en PowerPoint';
    }
    const fin = Date.now() + 90000;
    while (P && !P.listo && Date.now() < fin) await new Promise((r) => setTimeout(r, 300));
    if (!P || !P.listo) return P ? 'la presentación no terminó de cargar' : 'no se pudo cargar la presentación de PowerPoint';
    if (desdeInicio) P.n = 1;
    // Las salidas pueden venir como texto (macros guardadas en otra versión): se comparan como números.
    const dest = [...new Set((slots || []).map(Number))].filter((i) => outputSlots(Timer.state).includes(i));
    const registro = (t) => { try { if (bridge.registro) bridge.registro('Macro · Presentación: ' + t); } catch { /* sin registro */ } };
    if (!dest.length) {
      if ((slots || []).length) registro('las salidas marcadas ya no existen; va a las de «Va a»');
      enviarBoton(); render(); return '';
    }
    // A las salidas elegidas en la macro: si estaba en otras, sale de ahí.
    const v = enVivo();
    if (v.slots.some((i) => !dest.includes(i))) quitar();
    const unidas = soltarUniones(dest);
    Timer.actions.anuncio(dest, media(false));
    render();
    // Comprobación: cada salida elegida debe quedar mostrando la diapositiva.
    const s = Timer.state;
    const faltan = dest.filter((i) => { const x = slotsOf(s)[i]; return !x || x.source !== 'media' || !x.media || !String(x.media.id || '').startsWith('ppt-' + P.id + '-'); });
    const sinPantalla = dest.filter((i) => { const x = slotsOf(s)[i]; return x && !x.dest; });
    registro(`diapositiva ${P.n} de ${P.total} → ${dest.map((i) => SLOT_NAMES[i]).join(', ')}` +
      (unidas.length ? ` · se separó ${unidas.map((i) => SLOT_NAMES[i]).join(', ')} (estaba unida a otra)` : '') +
      (faltan.length ? ` · no quedó en ${faltan.map((i) => SLOT_NAMES[i]).join(', ')}` : '') +
      (sinPantalla.length ? ` · sin pantalla HDMI: ${sinPantalla.map((i) => SLOT_NAMES[i]).join(', ')}` : ''));
    if (faltan.length) return `no quedó en ${faltan.map((i) => SLOT_NAMES[i]).join(', ')}`;
    if (sinPantalla.length) return `${sinPantalla.map((i) => SLOT_NAMES[i]).join(', ')} no tiene pantalla elegida en Output`;
    return '';
  }
  // La diapositiva que muestra ahora la presentación (para la fuente PowerPoint del Estudio).
  const diapositiva = () => (P && P.listo ? (enVivo().negro ? NEGRO : url(P.n)) : '');
  window.MDPresentar = {
    diapositiva,
    enviar: enviarDesdeMacro,
    // La fuente «PowerPoint» elegida en Output para unas salidas: con la presentación cargada en
    // MeDios, esas salidas muestran su diapositiva y la siguen al pasarla (igual que con «Enviar»).
    // Devuelve false si no hay presentación lista (entonces se usa la captura de la ventana F5).
    aSalidas: (indices) => {
      if (!P || !P.listo) return false;
      const dest = [...new Set((indices || []).map(Number))].filter((i) => outputSlots(Timer.state).includes(i));
      if (!dest.length) return false;
      Timer.actions.anuncio(dest, media(enVivo().negro));
      render();
      return true;
    },
    quitar: () => { quitar(); render(); },
    pasar: (d) => { if (!P || !P.listo || !enVivo().slots.length) return false; ir(P.n + d); return true; },
  };
  $('ppQuitar').addEventListener('click', quitar);
  [$('ppStrip'), $('bpStrip')].forEach((s) => s.addEventListener('click', (e) => { const b = e.target.closest('.pp-th'); if (b) { ir(Number(b.dataset.n)); b.blur(); } }));
  // «Cambiar ▾» (con una presentación cargada): usar la abierta o elegir otro archivo.
  // ---- Editar (botón dentro de la diapositiva): la misma ventana de Imagen web para ampliar,
  // marcar, usar el puntero o escribir encima. Si no está en las pantallas, primero la envía.
  $('bpEditar').addEventListener('click', () => {
    if (!P || !P.listo) return;
    if (!enVivo().slots.length) enviarBoton();
    setTimeout(() => {
      const v = enVivo();
      const m = v.slots.length ? slotsOf(Timer.state)[v.slots[0]].media : null;
      if (m && window.abrirMarcar) window.abrirMarcar(m.take);
    }, 150);
  });

  // ---- Ver todas: las diapositivas en orden y en grande; al tocar una, va a las pantallas ----
  function pintarTodas() {
    if (!P || !P.listo) return;
    const vivo = enVivo().slots.length > 0;
    $('ptSub').textContent = `${P.nombre.replace(/\.(pptx?|ppsx?|pptm|ppsm|odp)$/i, '')} · ${P.total} diapositivas`;
    $('ptGrid').innerHTML = Array.from({ length: P.total }, (_, k) => `<button type="button" class="pt-d${k + 1 === P.n ? ' on' : ''}${hecha(k + 1) ? '' : ' pend'}" data-n="${k + 1}" style="--i:${k}"><img loading="lazy" decoding="async" ${hecha(k + 1) ? `src="${url(k + 1)}"` : ''} alt="Diapositiva ${k + 1}"><b>${k + 1}</b>${k + 1 === P.n && vivo ? '<em>EN VIVO</em>' : ''}</button>`).join('');
  }
  function abrirTodas() {
    if (!P || !P.listo) return;
    pintarTodas();
    $('pptTodas').classList.add('open');
    setTimeout(() => { const on = $('ptGrid').querySelector('.pt-d.on'); if (on) on.scrollIntoView({ block: 'center' }); }, 30);
  }
  const cerrarTodas = () => $('pptTodas').classList.remove('open');
  $('bpTodas').addEventListener('click', abrirTodas);
  $('ptGrid').addEventListener('click', (e) => {
    const b = e.target.closest('.pt-d');
    if (!b) return;
    const n = Number(b.dataset.n);
    if (enVivo().slots.length || tapada().length) ir(n);
    else { P.n = n; enviarBoton(); }
    render();
    $('ptGrid').querySelectorAll('.pt-d').forEach((x) => x.classList.toggle('on', x === b));
    setTimeout(cerrarTodas, 220);
  });
  $('ptCerrar').addEventListener('click', cerrarTodas);
  $('pptTodas').addEventListener('click', (e) => { if (e.target === $('pptTodas')) cerrarTodas(); });
  $('pptTodas').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrarTodas(); } });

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
