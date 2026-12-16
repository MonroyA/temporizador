// Macros: un botón que hace varias cosas de MeDios seguidas (Output, Letras, Biblia, Temporizador,
// audio, ATEM, OBS…), con esperas entre pasos para que las transiciones se vean suaves.
// state.macros = [{ id, nombre, color, atajo, pasos: [{ t, … }] }]
// Una macro es solo esta lista: al ejecutarla, MeDios hace lo mismo que con clics.
// Si un paso no se puede hacer (no hay ese canto, el ATEM no está conectado…) se salta, se
// siguen los demás y al final se avisa qué faltó.
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('macWrap')) return;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
  const COLORES = ['#3fb8ad', '#0a84ff', '#bf5af2', '#ff9f0a', '#ff375f', '#30d158', '#ffd60a', '#98989d'];
  // Teclas F libres para las macros nuevas (F5, F11 y F12 son de la PC).
  const TECLAS = ['F1', 'F2', 'F3', 'F4', 'F6', 'F7', 'F8', 'F9', 'F10'];
  const MAX = 24;

  const macros = () => (Array.isArray(Timer.state.macros) ? Timer.state.macros.filter((m) => m && m.id && Array.isArray(m.pasos)) : []);
  const guardar = (lista) => Timer.actions.setMacros(lista);

  // ---- Los pasos ----
  // nombre (en el menú), grupo, valores nuevos y cómo se describe.
  const TIPOS = {
    boton: { nombre: 'Usar un botón de Output', grupo: 'Output', nuevo: () => ({ id: (out().botones()[0] || {}).id || '' }) },
    salida: { nombre: 'Poner algo en una salida', grupo: 'Output', nuevo: () => ({ slot: (out().salidas()[0] || {}).i ?? 1, v: 'lyrics' }) },
    anuncioQuitar: { nombre: 'Quitar el anuncio', grupo: 'Output', nuevo: () => ({}) },
    audio: { nombre: 'De dónde sale el sonido', grupo: 'Output', nuevo: () => ({ ref: 'auto' }) },
    atem: { nombre: 'ATEM: cambiar la cámara al aire', grupo: 'Output', nuevo: () => ({ n: (out().atem().entradas[0] || {}).id || 1 }) },
    ppt: { nombre: 'Presentación (PowerPoint)', grupo: 'Output', nuevo: () => ({ a: 'enviar', slots: [] }) },
    canto: { nombre: 'Mostrar un canto del servicio', grupo: 'Letras', nuevo: () => ({ n: 1 }) },
    letraQuitar: { nombre: 'Quitar la letra', grupo: 'Letras', nuevo: () => ({}) },
    fondo: { nombre: 'Cambiar el fondo de la letra', grupo: 'Letras', nuevo: () => ({ bg: 'motion:0' }) },
    bibliaQuitar: { nombre: 'Quitar el versículo', grupo: 'Biblia', nuevo: () => ({}) },
    estudio: { nombre: 'Poner en vivo una escena guardada', grupo: 'Estudio', nuevo: () => ({ id: (estudio().escenas()[0] || {}).id || '' }) },
    tiempo: { nombre: 'Temporizador', grupo: 'Estudio', nuevo: () => ({ a: 'iniciar', min: 40 }) },
    mensaje: { nombre: 'Mensaje en pantalla', grupo: 'Estudio', nuevo: () => ({ texto: '' }) },
    obs: { nombre: 'OBS: transmisión o grabación', grupo: 'OBS', nuevo: () => ({ a: 'StartStream' }) },
    esperar: { nombre: 'Esperar', grupo: 'Pausa', nuevo: () => ({ s: 2 }) },
  };
  const PPT_ACC = { enviar: 'Enviar (donde iba)', inicio: 'Enviar desde la primera', sig: 'Diapositiva siguiente', ant: 'Diapositiva anterior', quitar: 'Quitar de las pantallas' };
  const OBS_ACC = { StartStream: 'Iniciar la transmisión', StopStream: 'Detener la transmisión', StartRecord: 'Iniciar la grabación', StopRecord: 'Detener la grabación' };
  const TIEMPO_ACC = { iniciar: 'Iniciar con un tiempo', escena: 'Iniciar una escena guardada', pausar: 'Pausar', seguir: 'Seguir', reiniciar: 'Reiniciar' };
  const out = () => window.MDOutput || { botones: () => [], salidas: () => [], opciones: () => '', atem: () => ({ entradas: [] }) };
  const estudio = () => (window.Estudio && window.Estudio.escenas ? window.Estudio : { escenas: () => [] });
  const letras = () => window.MDLetras || { servicio: () => [] };

  // Fondos para la letra: los propios, los animados y los colores.
  function fondos() {
    const s = Timer.state;
    const l = [];
    (Array.isArray(s.userBgs) ? s.userBgs : []).filter((b) => b && b.id && b.file).forEach((b) => l.push(['file:' + b.id, b.name || 'Fondo propio', 'Mis fondos']));
    MOTION_DEFAULTS.forEach((d, i) => { if (motionListed(s, i, '')) l.push(['motion:' + i, d.name, 'Animados']); });
    Object.entries(BACKGROUNDS).filter(([, b]) => !b.transparent).forEach(([k, b]) => l.push([k, b.name, 'Colores']));
    return l;
  }
  const nombreSalida = (i) => SLOT_NAMES[i] || 'Salida ' + i;
  function nombreValor(v) {
    const tmp = document.createElement('select');
    tmp.innerHTML = out().opciones(v, -1);
    const o = [...tmp.options].find((x) => x.value === v);
    return o ? o.textContent : v;
  }
  // Texto corto de un paso (para la lista y para los avisos).
  function describir(p) {
    switch (p.t) {
      case 'boton': { const b = out().botones().find((x) => x.id === p.id); return `Botón «${b ? b.nombre : '¿borrado?'}»`; }
      case 'salida': return `${nombreSalida(p.slot)}: ${nombreValor(p.v)}`;
      case 'anuncioQuitar': return 'Quitar el anuncio';
      case 'audio': return p.ref === 'auto' ? 'Sonido: automático' : `Sonido desde ${nombreSalida(Number(String(p.ref).slice(4)))}`;
      case 'atem': { const e = out().atem().entradas.find((x) => x.id === Number(p.n)); return `ATEM al aire: ${e ? e.name : 'entrada ' + p.n}`; }
      case 'ppt': return 'Presentación: ' + (PPT_ACC[p.a] || '').toLowerCase() + ((p.a === 'enviar' || p.a === 'inicio') && p.slots && p.slots.length ? ' → ' + p.slots.map(nombreSalida).join(', ') : '');
      case 'canto': return `Canto ${p.n} del servicio`;
      case 'letraQuitar': return 'Quitar la letra';
      case 'fondo': { const f = fondos().find((x) => x[0] === p.bg); return `Fondo: ${f ? f[1] : p.bg}`; }
      case 'bibliaQuitar': return 'Quitar el versículo';
      case 'estudio': { const e = estudio().escenas().find((x) => x.id === p.id); return `Estudio en vivo: «${e ? e.nombre : '¿borrada?'}»`; }
      case 'tiempo': return p.a === 'iniciar' ? `Temporizador: ${p.min} min` : p.a === 'escena' ? `Temporizador: «${((Timer.state.scenes || []).find((x) => x.id === p.escena) || {}).name || '¿borrada?'}»` : `Temporizador: ${TIEMPO_ACC[p.a].toLowerCase()}`;
      case 'mensaje': return p.texto ? `Mensaje: «${p.texto}»` : 'Quitar el mensaje';
      case 'obs': return 'OBS: ' + (OBS_ACC[p.a] || '').toLowerCase();
      case 'esperar': return `Esperar ${p.s} s`;
      default: return 'Paso';
    }
  }

  // Fases del temporizador (verde, naranja, rojo) para «Iniciar con un tiempo».
  function fases(min) {
    const t = Math.max(1, Math.round(Number(min) * 60));
    if (t > 360) return [t - 300, 240, 60];
    const a = Math.round(t * 0.6), b = Math.round(t * 0.3);
    return [a, b, t - a - b];
  }

  // Hace un paso. Devuelve un texto si no se pudo (y por qué).
  async function hacer(p, takes) {
    switch (p.t) {
      case 'boton': { const f = out().aplicarBoton(p.id) || []; return f.length ? `no se encontró ${f.join(', ')}` : ''; }
      case 'salida': { const f = out().aplicarMapa({ [p.slot]: p.v }, takes) || []; return f.length ? `no se encontró ${f.join(', ')}` : ''; }
      case 'anuncioQuitar': Timer.actions.quitarAnuncio(); return '';
      case 'audio': Timer.actions.setAudioRef(p.ref || 'auto'); return '';
      case 'atem': return out().atemEntrada(p.n) ? '' : 'el ATEM no está conectado';
      case 'ppt': {
        const pr = window.MDPresentar;
        if (!pr) return 'solo en la app del PC';
        if (p.a === 'quitar') { pr.quitar(); return ''; }
        if (p.a === 'sig' || p.a === 'ant') return pr.pasar(p.a === 'sig' ? 1 : -1) ? '' : 'la presentación no está en las pantallas';
        return await pr.enviar(p.slots || [], p.a === 'inicio');
      }
      case 'canto': return letras().mostrar && letras().mostrar(p.n) ? '' : `no hay canto ${p.n} en el servicio`;
      case 'letraQuitar': if (letras().quitar) letras().quitar(); return '';
      case 'fondo': if (!fondos().some((x) => x[0] === p.bg)) return 'ese fondo ya no está'; Timer.actions.setLyricLayout(0, { bg: p.bg }); return '';
      case 'bibliaQuitar': Timer.actions.bibliaQuitar(); return '';
      case 'estudio': return estudio().escenaEnVivo && estudio().escenaEnVivo(p.id) ? '' : 'esa escena del Estudio ya no está';
      case 'tiempo':
        if (p.a === 'iniciar') Timer.actions.start('down', fases(p.min));
        else if (p.a === 'escena') { if (!(Timer.state.scenes || []).some((x) => x.id === p.escena)) return 'la escena del temporizador ya no está'; Timer.actions.startScene(p.escena); }
        else if (p.a === 'pausar') Timer.actions.pause();
        else if (p.a === 'seguir') Timer.actions.resume();
        else if (p.a === 'reiniciar') Timer.actions.reset();
        return '';
      case 'mensaje': Timer.actions.setMessage(p.texto || ''); return '';
      case 'obs': {
        if (!window.MDObs || !window.MDObs.conectado()) return 'OBS no está conectado';
        try { await window.MDObs.pedir(p.a); return ''; } catch (e) { return /500|activ|already/i.test(String(e && e.message)) ? '' : 'OBS no respondió'; }
      }
      case 'esperar': {
        // En pedacitos: así «detener» no espera a que termine la pausa.
        const fin = Date.now() + Math.max(0, Math.min(600, Number(p.s) || 0)) * 1000;
        while (Date.now() < fin && !detener.has(quien)) await dormir(Math.min(100, fin - Date.now()));
        return '';
      }
      default: return 'paso desconocido';
    }
  }

  // ---- Ejecutar ----
  // Como un interruptor: la primera vez se pone (F1); otra vez F1 la quita y todo vuelve a como
  // estaba antes (las salidas, la letra, el mensaje, el temporizador y el sonido). Si se pulsa
  // mientras corre, se detiene ahí y también se quita. El ATEM y OBS no se devuelven solos.
  const CLAVES = ['slots', 'links', 'mirror12', 'screen', 'anuncioPrev', 'bibliaPrev', 'lyricLayouts', 'message', 'mode', 'phases', 'status', 'startedAt', 'accumulated', 'audioRef', 'audioFrom'];
  const foto = () => { const s = Timer.state; const f = {}; CLAVES.forEach((k) => { f[k] = s[k] === undefined ? null : JSON.parse(JSON.stringify(s[k])); }); return f; };
  const corriendo = new Set();
  const detener = new Set(); // macros a las que se les pidió parar
  const relevo = new Set(); // detenidas porque se puso otra macro (esa las apaga sin parpadeo)
  let activa = null; // { id, foto, externos }: la última que se puso (la que se puede quitar)
  let quien = null; // la macro del paso que se está haciendo
  const botonDe = (id) => document.querySelector(`#macList [data-mac="${CSS.escape(id)}"]`);
  function quitar(m) {
    const a = activa;
    activa = null;
    Timer.actions.restaurarMacro(a.foto);
    const b = botonDe(m.id);
    if (b) { b.classList.remove('activa', 'corre'); void b.offsetWidth; b.classList.add('sale'); setTimeout(() => b.classList.remove('sale'), 700); }
    toastMsg(`«${m.nombre}» quitada${a.externos ? ' (el ATEM y OBS quedan como están)' : ''}`);
  }
  // Salidas y partes que una macro va a cambiar (para pasar de otra macro a esta sin parpadeo).
  function loQueCambia(m) {
    const slots = new Set();
    let pantalla = false;
    (m.pasos || []).forEach((p) => {
      if (p.t === 'salida') slots.add(Number(p.slot));
      else if (p.t === 'boton') { const mapa = out().mapaBoton ? out().mapaBoton(p.id) : {}; Object.entries(mapa || {}).forEach(([i, v]) => { if (v) slots.add(Number(i)); }); }
      else if (p.t === 'ppt' && (p.a === 'enviar' || p.a === 'inicio')) {
        const l = p.slots && p.slots.length ? p.slots : (window.MDArchivos ? window.MDArchivos.fileDests() : []);
        l.forEach((i) => slots.add(Number(i)));
        pantalla = true;
      } else if (['canto', 'letraQuitar', 'bibliaQuitar', 'estudio', 'ppt'].includes(p.t)) pantalla = true;
    });
    return { slots, pantalla };
  }
  // Lo de antes de la macro vieja, pero con las salidas que la nueva va a cambiar como están ahora.
  function fotoParaCambio(vieja, m) {
    const { slots, pantalla } = loQueCambia(m);
    const s = Timer.state;
    const f = JSON.parse(JSON.stringify(vieja));
    if (Array.isArray(f.slots) && Array.isArray(s.slots)) f.slots = f.slots.map((x, i) => (slots.has(i) && s.slots[i] ? JSON.parse(JSON.stringify(s.slots[i])) : x));
    if (pantalla) delete f.screen;
    return f;
  }
  async function ejecutar(id) {
    const m = macros().find((x) => x.id === id);
    if (!m) return;
    // Otra vez mientras corre: se detiene y se quita lo que alcanzó a hacer.
    if (corriendo.has(id)) { detener.add(id); return; }
    // Otra vez estando puesta: se quita.
    if (activa && activa.id === id) { quitar(m); return; }
    // Otra macro que aún corre: se detiene primero (antes las dos seguían a la vez y se pisaban).
    // (Esa no se quita sola: aquí abajo se apaga sin parpadeo.)
    const otras = [...corriendo];
    corriendo.add(id);
    otras.forEach((o) => { detener.add(o); relevo.add(o); });
    for (let n = 0; otras.some((o) => corriendo.has(o)) && n < 60; n++) await dormir(50);
    otras.forEach((o) => relevo.delete(o));
    // Otra macro estaba puesta: se apaga antes de poner esta. Lo que hizo vuelve a como estaba
    // antes de ella, menos las salidas que esta va a cambiar enseguida (así no parpadean a lo de
    // antes por un instante: pasan directo de una macro a la otra). Al quitar esta, todo vuelve a
    // como estaba antes de la primera.
    let antes = foto();
    if (activa && activa.id !== id) {
      const vieja = activa;
      activa = null;
      const b = botonDe(vieja.id);
      if (b) b.classList.remove('activa', 'corre');
      antes = vieja.foto;
      Timer.actions.restaurarMacro(fotoParaCambio(vieja.foto, m));
    }
    activa = { id, foto: antes, externos: false };
    const btn = botonDe(id);
    if (btn) { btn.classList.remove('hecho', 'aviso', 'activa'); btn.classList.add('corre'); }
    const fallas = [];
    const takes = {}; // un mismo video en varios pasos va sincronizado
    const total = m.pasos.length || 1;
    let parada = false;
    for (let k = 0; k < m.pasos.length; k++) {
      if (detener.has(id)) { parada = true; break; }
      const p = m.pasos[k];
      if (btn) btn.style.setProperty('--avance', String(k / total));
      if (p.t === 'atem' || p.t === 'obs') activa.externos = true;
      let f = '';
      quien = id;
      try { f = await hacer(p, takes); } catch (e) { f = 'algo falló'; }
      if (f) fallas.push(`${describir(p)} (${f})`);
      // Un respiro para que cada cambio llegue a las salidas antes del siguiente.
      if (p.t !== 'esperar') await dormir(90);
    }
    corriendo.delete(id);
    detener.delete(id);
    // En el registro también queda qué puso en cada salida (y de qué apartado tomó el archivo).
    const puso = m.pasos.filter((p) => p.t === 'salida').map(describir);
    try { if (window.desktop && window.desktop.registro) window.desktop.registro(`Macro «${m.nombre}»${parada ? ' detenida y quitada' : fallas.length ? ' · se saltó: ' + fallas.join('; ') : ' lista'}${puso.length && !parada ? ' · puso: ' + puso.join('; ') : ''}`); } catch { /* sin registro */ }
    if (parada) { if (relevo.delete(id)) return; if (activa && activa.id === id) quitar(m); return; }
    const b2 = botonDe(id);
    if (b2) { b2.style.setProperty('--avance', '1'); b2.classList.remove('corre'); void b2.offsetWidth; b2.classList.add('activa', fallas.length ? 'aviso' : 'hecho'); setTimeout(() => b2.classList.remove('hecho', 'aviso'), 1600); }
    const tecla = m.atajo ? ` · otra vez ${m.atajo} la quita` : ' · otro clic la quita';
    toastMsg(fallas.length ? `«${m.nombre}»: se saltó ${fallas.length === 1 ? '1 paso' : fallas.length + ' pasos'} · ${fallas[0]}` : `«${m.nombre}» puesta${tecla}`);
  }
  window.MDMacros = { ejecutar, activa: () => (activa ? activa.id : null) };

  // ---- La barra (debajo de las pestañas) ----
  function pintarBarra() {
    const l = macros();
    const html = l.map((m) => `<button type="button" class="mac-b" data-mac="${esc(m.id)}" style="--c:${esc(m.color || COLORES[0])}" title="${esc((m.pasos.map(describir).join(' → ') || 'Sin pasos') + ' · Otra vez la quita')}"><i class="mac-dot"></i><span>${esc(m.nombre)}</span>${m.atajo ? `<kbd>${esc(m.atajo)}</kbd>` : ''}<b class="mac-prog"></b></button>`).join('')
      || '<span class="mac-vacio">Un botón que hace varias cosas a la vez: crea tu primera macro</span>';
    const lista = $('macList');
    if (lista.dataset.html !== html) {
      // No se repinta mientras una corre (perdería su barra de avance).
      if (!corriendo.size) { lista.innerHTML = html; lista.dataset.html = html; if (activa) { const b = botonDe(activa.id); if (b) b.classList.add('activa'); } }
    }
    $('macEditar').innerHTML = l.length ? '✎ Editar' : '+ Crear macro';
  }
  $('macList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mac]');
    if (b) ejecutar(b.dataset.mac);
  });
  $('macList').addEventListener('contextmenu', (e) => {
    const b = e.target.closest('[data-mac]');
    if (!b) return;
    e.preventDefault();
    abrirEditor(b.dataset.mac);
  });
  $('macEditar').addEventListener('click', () => abrirEditor(macros()[0] ? macros()[0].id : null, !macros().length));

  // Atajos (F1, F2…): funcionan en todas las pestañas, menos al escribir o al grabar otro atajo.
  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || window.grabandoAtajo || macGrab) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if ($('macModal').classList.contains('open')) return;
    const c = atajoCombo(e);
    if (!c) return;
    const m = macros().find((x) => x.atajo === c);
    if (!m) return;
    e.preventDefault();
    e.stopPropagation();
    ejecutar(m.id);
  });

  // ---- El editor ----
  let borrador = null; // copia de la lista mientras se edita
  let sel = null; // id de la macro elegida
  let macGrab = false; // grabando el atajo
  const actual = () => borrador.find((m) => m.id === sel) || null;
  const nuevaMacro = () => {
    const usadas = new Set(borrador.map((m) => m.atajo));
    return { id: 'm' + Date.now().toString(36), nombre: 'Macro nueva', color: COLORES[borrador.length % COLORES.length], atajo: TECLAS.find((k) => !usadas.has(k)) || '', pasos: [] };
  };
  function abrirEditor(id, crear) {
    borrador = JSON.parse(JSON.stringify(macros()));
    sel = id;
    if (crear || !borrador.length) { const m = nuevaMacro(); m.nombre = ''; borrador.push(m); sel = m.id; }
    pintarEditor();
    $('macModal').classList.add('open');
    if (crear || !actual().nombre) setTimeout(() => $('macNombre').focus(), 250);
  }
  function cerrarEditor() { $('macModal').classList.remove('open'); macGrab = false; borrador = null; }

  function opcionesDe(lista, cur) { return lista.map(([v, t]) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join(''); }
  function opcionesAgrupadas(lista, cur) {
    const g = {};
    lista.forEach(([v, t, grupo]) => { (g[grupo] = g[grupo] || []).push([v, t]); });
    return Object.entries(g).map(([n, l]) => `<optgroup label="${esc(n)}">${opcionesDe(l, cur)}</optgroup>`).join('');
  }
  const selectTipo = (t) => {
    const g = {};
    Object.entries(TIPOS).forEach(([k, v]) => { (g[v.grupo] = g[v.grupo] || []).push([k, v.nombre]); });
    return `<select data-k="t">${Object.entries(g).map(([n, l]) => `<optgroup label="${esc(n)}">${opcionesDe(l, t)}</optgroup>`).join('')}</select>`;
  };
  // Los campos de cada paso.
  function campos(p) {
    switch (p.t) {
      case 'boton': { const l = out().botones(); return l.length ? `<select data-k="id">${opcionesDe(l.map((b) => [b.id, b.nombre]), p.id)}</select>` : '<em>Aún no hay botones en Output</em>'; }
      case 'salida': return `<select data-k="slot" data-num>${opcionesDe(out().salidas().map((x) => [x.i, x.nombre]), p.slot)}</select><select data-k="v">${out().opciones(p.v, Number(p.slot)).replace('<option value="">No cambiar</option>', '')}</select>`;
      case 'audio': return `<select data-k="ref">${opcionesDe([['auto', 'Automático (la salida del video)'], ...out().salidas().map((x) => ['slot' + x.i, 'Desde ' + x.nombre])], p.ref)}</select>`;
      case 'atem': { const a = out().atem(); return a.entradas.length ? `<select data-k="n" data-num>${opcionesDe(a.entradas.map((x) => [x.id, x.name]), p.n)}</select>` : `<input data-k="n" data-num type="number" min="1" max="20" value="${esc(p.n)}" title="Número de la entrada del ATEM"><em>El ATEM no está conectado ahora</em>`; }
      case 'ppt': {
        const va = p.a === 'enviar' || p.a === 'inicio';
        const sl = p.slots || [];
        return `<select data-k="a">${opcionesDe(Object.entries(PPT_ACC), p.a)}</select>` + (va ? `<div class="mac-chips" data-chips>${out().salidas().map((x) => `<button type="button" class="${sl.includes(x.i) ? 'on' : ''}" data-slot="${x.i}">${esc(x.nombre)}</button>`).join('')}</div><em>${sl.length ? 'Solo a las marcadas' : 'Sin marcar: a las de «Va a» de la presentación'}. Si no está cargada, toma la que está abierta en PowerPoint.</em>` : '');
      }
      case 'canto': { const l = letras().servicio(); return `<select data-k="n" data-num>${opcionesDe(Array.from({ length: Math.max(8, l.length) }, (_, i) => [i + 1, `Canto ${i + 1}${l[i] ? ' · hoy: ' + l[i].titulo : ''}`]), p.n)}</select>`; }
      case 'fondo': return `<select data-k="bg">${opcionesAgrupadas(fondos(), p.bg)}</select>`;
      case 'estudio': { const l = estudio().escenas(); return l.length ? `<select data-k="id">${opcionesDe(l.map((x) => [x.id, x.nombre]), p.id)}</select><em>Las salidas con «Estudio» la muestran</em>` : '<em>Aún no hay escenas guardadas en el Estudio</em>'; }
      case 'tiempo': {
        const sc = Timer.state.scenes || [];
        let extra = '';
        if (p.a === 'iniciar') extra = `<label class="mac-num"><input data-k="min" data-num type="number" min="1" max="600" value="${esc(p.min)}"> min</label>`;
        if (p.a === 'escena') extra = sc.length ? `<select data-k="escena">${opcionesDe(sc.map((x) => [x.id, x.name]), p.escena)}</select>` : '<em>No hay escenas guardadas</em>';
        return `<select data-k="a">${opcionesDe(Object.entries(TIEMPO_ACC), p.a)}</select>${extra}`;
      }
      case 'mensaje': return `<input data-k="texto" maxlength="200" placeholder="Vacío = quitar el mensaje" value="${esc(p.texto)}">`;
      case 'obs': return `<select data-k="a">${opcionesDe(Object.entries(OBS_ACC), p.a)}</select>`;
      case 'esperar': return `<label class="mac-num"><input data-k="s" data-num type="number" min="0" max="600" step="0.5" value="${esc(p.s)}"> segundos</label>`;
      default: return '';
    }
  }
  function pintarEditor() {
    if (!borrador) return;
    $('macLista').innerHTML = borrador.map((m) => `<button type="button" class="mac-li${m.id === sel ? ' on' : ''}" data-sel="${esc(m.id)}" style="--c:${esc(m.color)}"><i class="mac-dot"></i><span>${esc(m.nombre || 'Sin nombre')}</span>${m.atajo ? `<kbd>${esc(m.atajo)}</kbd>` : ''}</button>`).join('')
      + (borrador.length < MAX ? '<button type="button" class="mac-li mac-nueva" data-nueva>+ Macro nueva</button>' : '');
    const m = actual();
    $('macDer').hidden = !m;
    if (!m) return;
    if (document.activeElement !== $('macNombre')) $('macNombre').value = m.nombre;
    $('macColores').innerHTML = COLORES.map((c) => `<button type="button" data-color="${c}" class="${c === m.color ? 'on' : ''}" style="background:${c}" aria-label="Color ${c}"></button>`).join('');
    $('macAtajo').innerHTML = macGrab ? '<span class="mac-wait">Pulsa una tecla… (Esc cancela)</span>' : m.atajo ? `<kbd>${esc(m.atajo)}</kbd>` : '<span class="mac-sin">Sin atajo</span>';
    $('macAtajo').classList.toggle('grabando', macGrab);
    $('macAtajoQuitar').hidden = !m.atajo || macGrab;
    $('macPasos').innerHTML = m.pasos.length ? m.pasos.map((p, k) => `<div class="mac-paso${p.t === 'esperar' ? ' espera' : ''}" data-k="${k}" style="--i:${k}">
        <span class="mac-n">${k + 1}</span>
        <div class="mac-campos">${selectTipo(p.t)}${campos(p)}</div>
        <button type="button" class="mac-x" data-borrar="${k}" title="Quitar este paso" aria-label="Quitar este paso">✕</button>
      </div>`).join('') : '<div class="mac-sinpasos">Agrega los pasos en el orden en que quieres que pasen.<br>Usa <b>Esperar</b> entre pasos para que las transiciones se vean suaves.</div>';
  }
  $('macLista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sel],[data-nueva]');
    if (!b) return;
    macGrab = false;
    if (b.hasAttribute('data-nueva')) { const m = nuevaMacro(); m.nombre = ''; borrador.push(m); sel = m.id; pintarEditor(); $('macNombre').focus(); return; }
    sel = b.dataset.sel;
    pintarEditor();
  });
  $('macNombre').addEventListener('input', () => { const m = actual(); if (!m) return; m.nombre = $('macNombre').value.slice(0, 28); pintarEditor(); });
  $('macColores').addEventListener('click', (e) => { const b = e.target.closest('[data-color]'); const m = actual(); if (!b || !m) return; m.color = b.dataset.color; pintarEditor(); });
  $('macAgregar').addEventListener('change', () => {
    const t = $('macAgregar').value;
    $('macAgregar').value = '';
    const m = actual();
    if (!m || !TIPOS[t]) return;
    m.pasos.push({ t, ...TIPOS[t].nuevo() });
    pintarEditor();
    const ult = $('macPasos').lastElementChild;
    if (ult) { ult.classList.add('nuevo'); ult.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
  $('macAgregar').innerHTML = '<option value="">+ Agregar paso…</option>' + (() => {
    const g = {};
    Object.entries(TIPOS).forEach(([k, v]) => { (g[v.grupo] = g[v.grupo] || []).push([k, v.nombre]); });
    return Object.entries(g).map(([n, l]) => `<optgroup label="${esc(n)}">${opcionesDe(l, '')}</optgroup>`).join('');
  })();
  // Cambiar un campo de un paso.
  $('macPasos').addEventListener('change', (e) => {
    const f = e.target.closest('[data-k]');
    const fila = e.target.closest('.mac-paso');
    const m = actual();
    if (!f || !fila || !m || f === fila) return;
    const k = Number(fila.dataset.k);
    const clave = f.dataset.k;
    let v = f.value;
    if (f.hasAttribute('data-num')) v = Number(v) || 0;
    if (clave === 't') m.pasos[k] = { t: v, ...TIPOS[v].nuevo() };
    else {
      m.pasos[k][clave] = v;
      // Escena guardada: se elige la primera si aún no hay una.
      if (clave === 'a' && v === 'escena' && !m.pasos[k].escena) m.pasos[k].escena = ((Timer.state.scenes || [])[0] || {}).id || '';
    }
    pintarEditor();
  });
  $('macPasos').addEventListener('input', (e) => {
    const f = e.target;
    const fila = f.closest('.mac-paso');
    const m = actual();
    if (!fila || !m || f.tagName !== 'INPUT') return;
    const k = Number(fila.dataset.k);
    m.pasos[k][f.dataset.k] = f.hasAttribute('data-num') ? Number(f.value) || 0 : f.value;
  });
  $('macPasos').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-chips] [data-slot]');
    if (chip) {
      const m = actual();
      const p = m && m.pasos[Number(chip.closest('.mac-paso').dataset.k)];
      if (!p) return;
      const i = Number(chip.dataset.slot);
      p.slots = (p.slots || []).includes(i) ? p.slots.filter((x) => x !== i) : [...(p.slots || []), i].sort((a, b) => a - b);
      pintarEditor();
      return;
    }
    const b = e.target.closest('[data-borrar]');
    const m = actual();
    if (!b || !m) return;
    const fila = b.closest('.mac-paso');
    fila.classList.add('sale');
    setTimeout(() => { m.pasos.splice(Number(b.dataset.borrar), 1); pintarEditor(); }, 220);
  });
  if (window.makeSortable) {
    window.makeSortable($('macPasos'), { item: '.mac-paso', ignore: 'input, select, textarea, button', onEnd(desde, hasta) { const m = actual(); if (!m || desde === hasta) return; m.pasos = window.moveItem(m.pasos, desde, hasta); pintarEditor(); } });
    window.makeSortable($('macLista'), { item: '.mac-li:not(.mac-nueva)', onEnd(desde, hasta) { if (desde === hasta) return; borrador = window.moveItem(borrador, desde, hasta); pintarEditor(); } });
  }

  // Grabar el atajo: una tecla F o una combinación que no use otra cosa de MeDios.
  $('macAtajo').addEventListener('click', () => { macGrab = !macGrab; pintarEditor(); });
  $('macAtajoQuitar').addEventListener('click', () => { const m = actual(); if (m) m.atajo = ''; pintarEditor(); });
  window.addEventListener('keydown', (e) => {
    if (!macGrab || !$('macModal').classList.contains('open')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') { macGrab = false; pintarEditor(); return; }
    const c = atajoCombo(e);
    if (!c) return;
    const NO = ['Tab', 'Shift+Tab', 'Alt+F4', 'Ctrl+W', 'Ctrl+R', 'F5', 'F11', 'F12', 'Ctrl+Shift+I', 'Enter', 'Espacio', 'Backspace', 'Delete'];
    if (NO.includes(c) || (/^[A-Z0-9]$/.test(c))) { toastMsg(`${c} no se puede usar: usa una tecla F (F1, F2…) o una combinación con Ctrl o Alt`); return; }
    const otro = ATAJOS.find((a) => atajoCombos(a.id).includes(c));
    if (otro) { toastMsg(`${c} ya lo usa «${otro.nombre}» (${otro.grupo})`); return; }
    const m = actual();
    const dueño = borrador.find((x) => x !== m && x.atajo === c);
    if (dueño) { dueño.atajo = ''; toastMsg(`${c} se quitó de «${dueño.nombre}»`); }
    m.atajo = c;
    macGrab = false;
    pintarEditor();
  }, true);

  $('macProbar').addEventListener('click', () => {
    const m = actual();
    if (!m || !m.pasos.length) { toastMsg('Agrega al menos un paso'); return; }
    if (!m.nombre.trim()) m.nombre = 'Macro nueva';
    // Se guarda y se ejecuta (así se ve en la barra cómo avanza).
    guardarBorrador();
    setTimeout(() => ejecutar(m.id), 120);
  });
  $('macBorrar').addEventListener('click', () => {
    const m = actual();
    if (!m || !confirm(`¿Borrar la macro «${m.nombre || 'Sin nombre'}»?`)) return;
    borrador = borrador.filter((x) => x !== m);
    sel = borrador[0] ? borrador[0].id : null;
    pintarEditor();
  });
  $('macDuplicar').addEventListener('click', () => {
    const m = actual();
    if (!m || borrador.length >= MAX) return;
    const c = { ...JSON.parse(JSON.stringify(m)), id: 'm' + Date.now().toString(36), nombre: (m.nombre + ' (copia)').slice(0, 28), atajo: '' };
    borrador.splice(borrador.indexOf(m) + 1, 0, c);
    sel = c.id;
    pintarEditor();
  });
  function guardarBorrador() {
    const l = borrador.filter((m) => m.nombre.trim() || m.pasos.length).map((m) => ({ ...m, nombre: m.nombre.trim() || 'Macro nueva' }));
    guardar(l);
    borrador = JSON.parse(JSON.stringify(l));
    if (!borrador.some((m) => m.id === sel)) sel = borrador[0] ? borrador[0].id : null;
  }
  $('macGuardar').addEventListener('click', () => { guardarBorrador(); cerrarEditor(); toastMsg('Macros guardadas'); });
  $('macCancelar').addEventListener('click', cerrarEditor);
  $('macModal').addEventListener('click', (e) => { if (e.target === $('macModal')) cerrarEditor(); });
  $('macModal').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !macGrab) { e.stopPropagation(); cerrarEditor(); } });

  Timer.subscribe(() => { pintarBarra(); });
  pintarBarra();
  $('macWrap').classList.add('on');
})();
