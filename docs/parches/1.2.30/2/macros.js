// Macros: un botón que hace varias cosas de MeDios seguidas (Output, Letras, Biblia, Temporizador,
// audio, ATEM, OBS…), con esperas entre pasos para que las transiciones se vean suaves.
// state.macros = [{ id, nombre, color, atajo, pasos: [{ t, … }], fin: [{ t, … }] }]
// «fin» son los pasos que se hacen al quitarla (por ejemplo usar un botón o bajar el volumen).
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
    volumen: { nombre: 'Volumen poco a poco', grupo: 'Sonido', nuevo: () => (fase === 'fin' ? { a: 'bajar', hasta: 0, s: 3, cuando: 'ahora' } : { a: 'subir', hasta: 100, s: 3, cuando: 'inicio' }) },
    macro: { nombre: 'Activar otra macro al terminar', grupo: 'Macros', nuevo: () => ({ id: ((borrador || []).find((x) => x.id !== sel) || {}).id || '' }) },
    esperar: { nombre: 'Esperar', grupo: 'Pausa', nuevo: () => ({ s: 2 }) },
  };
  const VOL_ACC = { subir: 'Subir poco a poco', bajar: 'Bajar poco a poco' };
  const VOL_CUANDO = { inicio: 'al iniciar el video', final: 'al finalizar el video', ahora: 'en este paso' };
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
      case 'volumen': return `Volumen: ${p.a === 'bajar' ? 'bajar' : 'subir'} a ${Number(p.hasta) || 0} % en ${Number(p.s) || 0} s${p.cuando === 'inicio' || p.cuando === 'final' ? ' ' + VOL_CUANDO[p.cuando] : ''}`;
      case 'macro': { const x = macros().find((y) => y.id === p.id); return `Al terminar, activar «${x ? x.nombre : '¿borrada?'}»`; }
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
      case 'salida': {
        if (!outputSlots(Timer.state).includes(Number(p.slot))) return 'esa salida no está abierta';
        const f = out().aplicarMapa({ [p.slot]: p.v }, takes) || [];
        if (f.length) return `no se encontró ${f.join(', ')}`;
        // Se pone igual, pero si esa salida no tiene pantalla elegida en Output no se ve en ningún monitor.
        const x = slotsOf(Timer.state)[Number(p.slot)];
        if (x && !x.dest) return `!${nombreSalida(p.slot)} no tiene monitor elegido en Output («Sin enviar»): no se ve en ningún monitor`;
        return '';
      }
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
      case 'volumen': {
        // Subir: empieza en 0 % y sube mientras siguen los demás pasos (ponlo antes del video).
        // Bajar: desde el volumen de ahora; el paso siguiente espera a que termine.
        const hasta = Math.max(0, Math.min(100, Number(p.hasta) || 0)) / 100;
        const sube = p.a !== 'bajar';
        const seg = Number(p.s) || 0;
        // Atado al video (solo «Al ponerla»): no detiene los pasos siguientes.
        if (p.cuando === 'inicio' && !saliendo.has(quien)) { volumenAlIniciar(sube, hasta, seg, quien); return ''; }
        if (p.cuando === 'final' && !saliendo.has(quien)) { volumenAlFinalizar(hasta, seg, quien); return ''; }
        const va = volumenPocoAPoco(sube ? 0 : volumenAhora(), hasta, seg, quien);
        if (!sube) await va;
        return '';
      }
      case 'macro': {
        // Se anota y se activa cuando esta termina (después de sus videos).
        if (!macros().some((x) => x.id === p.id)) return 'esa macro ya no está';
        if (p.id === quien) return 'una macro no puede activarse a sí misma';
        encadenar.set(quien, p.id);
        return '';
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

  // Varios pasos «Poner algo en una salida» en un solo cambio. Devuelve [[paso, falla o aviso]].
  function ponerSalidas(grupo, takes) {
    const mapa = {};
    const res = [];
    const abiertas = outputSlots(Timer.state);
    for (const p of grupo) {
      if (!abiertas.includes(Number(p.slot))) { res.push([p, 'esa salida no está abierta']); continue; }
      mapa[p.slot] = p.v;
    }
    const falta = Object.keys(mapa).length ? out().aplicarMapa(mapa, takes) || [] : [];
    const sl = slotsOf(Timer.state);
    for (const p of grupo) {
      if (!(p.slot in mapa)) continue;
      if (falta.length && mapa[p.slot] === p.v) {
        // aplicarMapa no dice cuál faltó: se marca el paso cuya salida no cambió.
        const x = sl[Number(p.slot)];
        const puesto = x && (x.source === 'media' ? !!x.media : x.source === p.v);
        if (!puesto) { res.push([p, `no se encontró ${falta.join(', ')}`]); continue; }
      }
      const x = sl[Number(p.slot)];
      res.push([p, x && !x.dest ? `!${nombreSalida(p.slot)} no tiene monitor elegido en Output («Sin enviar»): no se ve en ningún monitor` : '']);
    }
    return res;
  }

  // ---- Ejecutar ----
  // Como un interruptor: la primera vez se pone (F1); otra vez F1 la quita y todo vuelve a como
  // estaba antes (las salidas, la letra, el mensaje, el temporizador y el sonido). Si se pulsa
  // mientras corre, se detiene ahí y también se quita. El ATEM y OBS no se devuelven solos.
  const CLAVES = ['slots', 'links', 'mirror12', 'screen', 'anuncioPrev', 'bibliaPrev', 'lyricLayouts', 'message', 'mode', 'phases', 'status', 'startedAt', 'accumulated', 'audioRef', 'audioFrom'];
  // Cada macro anota lo que cambia (toco) y al quitarla se devuelve solo eso, si sigue como ella lo
  // dejó: lo que se puso a mano después (una salida, un versículo, el temporizador) se respeta, y el
  // monitor elegido de cada salida nunca se toca.
  const TIEMPO = ['mode', 'phases', 'status', 'startedAt', 'accumulated'];
  const SUELTAS = ['links', 'mirror12', 'anuncioPrev', 'bibliaPrev', 'lyricLayouts', 'message', 'audioRef', 'audioFrom'];
  const igual = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const copia = (x) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
  // Qué hay en una salida (la presentación cuenta igual aunque se pase de diapositiva).
  const firma = (x) => { const m = x && x.source === 'media' ? x.media : null; return ((x && x.source) || '') + '|' + (m ? (m.ppt ? 'ppt' : m.take || m.id || m.url || '') : ''); };
  const sinTocar = () => ({ slots: {}, sueltas: {}, screen: {}, vol: false, tiempo: null });
  function anotarCambios(toco, pre, p) {
    const s = Timer.state;
    slotsOf(s).forEach((x, i) => { if (firma(x) !== firma((pre.slots || [])[i])) toco.slots[i] = firma(x); });
    SUELTAS.forEach((k) => { if (!igual(copia(s[k]), pre[k])) toco.sueltas[k] = copia(s[k]); });
    const a = pre.screen || {}, b = s.screen || {};
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach((k) => { if (k !== 'audio' && !igual(copia(a[k]), copia(b[k]))) toco.screen[k] = copia(b[k]); });
    if (p.t === 'volumen') toco.vol = true;
    if (p.t === 'tiempo') toco.tiempo = { mode: copia(s.mode), phases: copia(s.phases) };
  }
  // Cómo queda todo sin lo que hizo esa macro. «cambio»: se pasa a otra (una letra que ya cambiaste
  // a mano se queda); si no, se está quitando.
  function sinMacro(a, cambio) {
    const f = foto(), v = a.foto, t = a.toco;
    const vuelve = (i, x) => t.slots[i] !== undefined && firma(x) === t.slots[i] && (v.slots || [])[i];
    f.slots = (f.slots || []).map((x, i) => (vuelve(i, x) ? { ...copia(v.slots[i]), dest: x.dest } : x));
    // Lo que quedó recordado debajo de un archivo o de un versículo tampoco debe traer de vuelta lo de la macro.
    ['anuncioPrev', 'bibliaPrev'].forEach((k) => { if (f[k] && f[k].slots) Object.entries(f[k].slots).forEach(([i, x]) => { if (vuelve(i, x)) f[k].slots[i] = { source: v.slots[i].source, media: copia(v.slots[i].media) }; }); });
    const ahora = Timer.state;
    Object.entries(t.sueltas).forEach(([k, x]) => { if (igual(copia(ahora[k]), x)) f[k] = copia(v[k]); });
    // Un archivo recordado que ya no está en ninguna salida (p. ej. otra diapositiva) no sirve.
    if ('anuncioPrev' in t.sueltas && f.anuncioPrev && !f.slots.some((x) => x && x.media && x.media.take === f.anuncioPrev.take)) f.anuncioPrev = copia(v.anuncioPrev);
    if (f.screen) {
      const suya = Object.entries(t.screen).every(([k, x]) => igual(copia(f.screen[k]), x));
      if (!cambio || suya) Object.keys(t.screen).forEach((k) => { if (v.screen && v.screen[k] !== undefined) f.screen[k] = copia(v.screen[k]); else delete f.screen[k]; });
      if (t.vol) { const va = v.screen && v.screen.audio; f.screen.audio = { ...(f.screen.audio || {}), volume: va && va.volume != null ? va.volume : 1 }; }
    }
    if (t.tiempo && igual(copia(ahora.mode), t.tiempo.mode) && igual(copia(ahora.phases), t.tiempo.phases)) TIEMPO.forEach((k) => { f[k] = copia(v[k]); });
    return f;
  }
  // Se guarda solo lo que de verdad cambia.
  function restaurar(f) {
    const patch = {};
    Object.keys(f).forEach((k) => { if (!igual(f[k], copia(Timer.state[k]))) patch[k] = f[k]; });
    if (Object.keys(patch).length) Timer.actions.restaurarMacro(patch);
  }
  const foto = () => { const s = Timer.state; const f = {}; CLAVES.forEach((k) => { f[k] = s[k] === undefined ? null : JSON.parse(JSON.stringify(s[k])); }); return f; };
  const corriendo = new Set();
  const detener = new Set(); // macros a las que se les pidió parar
  const relevo = new Set(); // detenidas porque se puso otra macro (esa las apaga sin parpadeo)
  let activa = null; // { id, foto, toco, externos }: la última que se puso (la que se puede quitar)
  let quien = null; // la macro del paso que se está haciendo
  const botonDe = (id) => document.querySelector(`#macList [data-mac="${CSS.escape(id)}"]`);
  // ---- Volumen poco a poco (el volumen general de Output) ----
  let fundido = 0; // el que está en curso (uno nuevo o quitar la macro corta el anterior)
  const volumenAhora = () => { const a = Timer.state.screen && Timer.state.screen.audio; return a && a.volume != null ? Number(a.volume) : 1; };
  const ponerVolumen = (v) => { const a = (Timer.state.screen && Timer.state.screen.audio) || {}; Timer.actions.setScreen({ audio: { ...a, volume: Math.round(v * 1000) / 1000 } }); };
  function volumenPocoAPoco(de, a, s, dueño) {
    const id = ++fundido;
    const dur = Math.max(0, Math.min(60, s)) * 1000;
    ponerVolumen(de);
    if (!dur) { ponerVolumen(a); return Promise.resolve(); }
    // El oído siente el volumen como raíz: así sube y baja parejo (no de golpe al principio).
    const r0 = Math.sqrt(de), r1 = Math.sqrt(a);
    const ini = performance.now();
    return new Promise((listo) => {
      const paso = () => {
        if (id !== fundido || (dueño && detener.has(dueño))) { listo(); return; }
        const x = Math.min(1, (performance.now() - ini) / dur);
        const t = x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; // suave al empezar y al llegar
        const r = r0 + (r1 - r0) * t;
        ponerVolumen(r * r);
        if (x >= 1) { listo(); return; }
        setTimeout(paso, 70);
      };
      setTimeout(paso, 70);
    });
  }
  // ---- Volumen atado al video ----
  // El video al aire: el de la salida de donde sale el sonido o, si no, el de la primera salida.
  // Un video que ya terminó (sin repetir) no cuenta, aunque siga en la salida.
  const vivo = (m) => !!m && m.kind === 'video' && (m.loop || !m.duration || mediaPosition(m) < m.duration - 0.05);
  function videoAlAire(viejos) {
    const st = Timer.state;
    const sl = slotsOf(st);
    const ref = String(st.audioFrom || '');
    const orden = [ref.startsWith('slot') ? Number(ref.slice(4)) : -1, ...outputSlots(st), ...sl.map((_, i) => i)].filter((i) => i >= 0);
    for (const i of orden) { const x = sl[i]; if (x && x.source === 'media' && vivo(x.media) && !(viejos && viejos.has(x.media.take))) return x.media; }
    return null;
  }
  const corre = (v) => !!v && v.playing && Timer.now() >= (Number(v.startedAt) || 0);
  let vigia = 0; // al quitar la macro o ponerse otra, los que esperan al video se olvidan
  const sigue = (id, dueño) => id === vigia && activa && activa.id === dueño;
  // Al iniciar el video: si sube, queda en silencio y sube en cuanto el video empieza a correr
  // (todas las salidas arrancan juntas, así que el sonido entra con la imagen).
  // Los videos que ya estaban al aire al llegar al paso (se espera al que pone la macro).
  const yaAlAire = () => new Set(slotsOf(Timer.state).map((x) => x && x.source === 'media' && x.media && x.media.kind === 'video' && x.media.take).filter(Boolean));
  async function volumenAlIniciar(sube, hasta, seg, dueño) {
    const id = vigia;
    const viejos = yaAlAire();
    if (sube) { fundido++; ponerVolumen(0); }
    const lim = Date.now() + 20000;
    while (sigue(id, dueño) && Date.now() < lim && !corre(videoAlAire(viejos))) await dormir(40);
    if (!sigue(id, dueño)) return;
    volumenPocoAPoco(sube ? 0 : volumenAhora(), hasta, seg, dueño);
  }
  // Al finalizar el video: cuando le faltan esos segundos, baja (o sube) hasta el %. Cuando el
  // video termina o se cambia, el volumen vuelve al de antes (así lo siguiente no queda mudo).
  async function volumenAlFinalizar(hasta, seg, dueño) {
    const id = vigia;
    const viejos = yaAlAire();
    const lim = Date.now() + 20000;
    let v = null;
    // Primero el video nuevo de la macro; si en unos segundos no pone ninguno, el que ya corría.
    while (sigue(id, dueño) && Date.now() < lim && !(corre(v = videoAlAire(Date.now() < lim - 16000 ? viejos : null)))) await dormir(100);
    if (!sigue(id, dueño) || !v) return;
    const take = v.take;
    const actual = () => { const x = videoAlAire(); return x && x.take === take ? x : null; };
    let antes = null;
    for (;;) {
      await dormir(100);
      if (!sigue(id, dueño)) return;
      const x = actual();
      if (!x || !x.duration) break; // se cambió o se quitó (con «Repetir» cuenta la primera vuelta)
      const falta = x.duration - mediaPosition(x);
      if (antes == null && x.playing && falta <= Math.max(0.2, seg)) {
        antes = volumenAhora();
        volumenPocoAPoco(antes, hasta, Math.max(0, falta), dueño);
      }
      if (falta <= 0.05 && x.playing) break;
    }
    if (antes == null) return;
    // Al terminar vuelve enseguida: así lo que sigue (otro video, un botón) no empieza mudo.
    await dormir(150);
    if (sigue(id, dueño)) { fundido++; ponerVolumen(antes); }
  }
  // ---- Esperar a que termine el video ----
  // Un video (o el archivo de un apartado) que pone la macro se reproduce completo antes del paso
  // siguiente. Con él van, sin esperar, los otros «Poner algo en una salida» (varias salidas a la
  // vez), «De dónde sale el sonido» y el volumen. Un video con «Repetir» se espera una vuelta completa.
  const VAN_CON_EL_VIDEO = ['salida', 'audio', 'volumen'];
  const videosEnSalidas = () => {
    const l = new Map();
    slotsOf(Timer.state).forEach((x) => { if (x && x.source === 'media' && x.media && esVideo(x.media) && x.media.take) l.set(x.media.take, x.media); });
    return l;
  };
  // Los videos que puso un paso: los nuevos y los de las salidas que tocó (aunque se hayan unido a
  // un video que ya corría en otra salida). De cada uno se anota en qué segundo termina su vuelta:
  // si ya iba por la segunda vuelta (con «Repetir»), se espera a que termine esa.
  function salidasDelPaso(p) {
    if (p.t === 'salida') return [Number(p.slot)];
    if (p.t === 'boton') { const mapa = out().mapaBoton ? out().mapaBoton(p.id) : {}; return Object.keys(mapa || {}).map(Number); }
    return [];
  }
  // Un video que ya estaba y que este paso no puso (porque lo suyo no se encontró) no se espera.
  function anotarVideos(pend, antes, p, takes) {
    const suyos = new Set(Object.values(takes || {}).map((m) => m.take));
    const sl = slotsOf(Timer.state);
    const tocadas = new Set(salidasDelPaso(p).map((i) => sl[i] && sl[i].source === 'media' && sl[i].media && sl[i].media.take).filter(Boolean));
    videosEnSalidas().forEach((v, t) => {
      if (pend.has(t) || !(Number(v.duration) > 0) || (antes.has(t) && !(tocadas.has(t) && suyos.has(t)))) return;
      const pos = mediaPosition(v);
      const d = Number(v.duration);
      const fin = v.loop ? pos + (d - (pos % d)) : d;
      if (!v.loop && pos >= d - 0.08) return; // ya terminó
      pend.set(t, { fin, nombre: v.name || 'video' });
    });
  }
  // Espera a que terminen. Devuelve cuánto esperó (para el registro).
  async function esperarVideos(pend, id, btn) {
    const t0 = Date.now();
    const nombres = [...pend.values()].map((x) => x.nombre);
    if (btn) btn.classList.add('espera-video');
    for (;;) {
      if (detener.has(id)) break;
      const ahora = videosEnSalidas();
      const siguen = [...pend].filter(([t, x]) => { const v = ahora.get(t); return v && mediaPosition(v) < x.fin - 0.08; });
      if (!siguen.length) break;
      await dormir(80);
    }
    pend.clear();
    if (btn) btn.classList.remove('espera-video');
    return { s: Math.round((Date.now() - t0) / 100) / 10, nombres };
  }
  const esperas = new Map(); // macro → lo que esperó (para el registro)
  const anotarEspera = (id, e) => { if (e && e.nombres.length) esperas.set(id, [...(esperas.get(id) || []), `«${e.nombres.join('», «')}» ${e.s} s`]); };
  // ---- Una macro que activa otra al terminar ----
  const encadenar = new Map(); // macro → la que se activa al terminar
  const saltos = []; // cuándo se encadenó (para cortar un círculo de macros que no esperan nada)
  function activarSiguiente(desde, sig) {
    const ahora = Date.now();
    saltos.push(ahora);
    while (saltos.length && ahora - saltos[0] > 8000) saltos.shift();
    if (saltos.length > 6) { saltos.length = 0; toastMsg('Se detuvo la cadena de macros: se activaban en círculo sin parar'); return; }
    const x = macros().find((y) => y.id === sig);
    if (!x) return;
    const e = esperas.get(desde.id);
    esperas.delete(desde.id);
    try { if (window.desktop && window.desktop.registro) window.desktop.registro(`Macro «${desde.nombre}» terminó (${e ? 'esperó ' + e.join(', ') : 'sin video que esperar'}) → activa «${x.nombre}»`); } catch { /* sin registro */ }
    setTimeout(() => ejecutar(sig), 60);
  }
  const saliendo = new Set(); // macros que están haciendo sus pasos «Al quitarla»
  async function quitar(m) {
    const a = activa;
    activa = null;
    fundido++; // si aún subía el volumen, para
    vigia++;
    const b = botonDe(m.id);
    const fin = (Array.isArray(m.fin) ? m.fin : []).filter((p) => p && TIPOS[p.t]);
    if (fin.length) {
      // Primero los pasos «Al quitarla»; después vuelve lo que cambió la macro, menos lo que
      // pusieron esos pasos (un botón, el temporizador…), que se queda. El volumen sí vuelve.
      saliendo.add(m.id);
      if (b) { b.classList.remove('corre'); b.classList.add('saliendo'); }
      const fallas = [];
      const delFin = sinTocar();
      for (const p of fin) {
        const pre = foto();
        // Otro clic mientras sale: las esperas y el volumen terminan ya, lo demás se hace igual.
        if (detener.has(m.id)) {
          if (p.t === 'esperar') continue;
          if (p.t === 'volumen') { fundido++; ponerVolumen(Math.max(0, Math.min(100, Number(p.hasta) || 0)) / 100); continue; }
        }
        quien = m.id;
        let f = '';
        try { f = await hacer(p, {}); } catch { f = 'algo falló'; }
        if (f) fallas.push(`${describir(p)} (${f})`);
        if (p.t !== 'esperar' && !detener.has(m.id)) await dormir(90);
        anotarCambios(delFin, pre, p);
      }
      detener.delete(m.id);
      saliendo.delete(m.id);
      [...Object.keys(delFin.slots), ...loQueCambia({ pasos: fin }).slots].forEach((i) => delete a.toco.slots[i]);
      Object.keys(delFin.sueltas).forEach((k) => delete a.toco.sueltas[k]);
      Object.keys(delFin.screen).forEach((k) => delete a.toco.screen[k]);
      if (delFin.tiempo) a.toco.tiempo = null;
      if (delFin.vol) a.toco.vol = true;
      if (fallas.length) toastMsg(`«${m.nombre}»: al quitarla se saltó ${fallas[0]}`);
      try { if (window.desktop && window.desktop.registro) window.desktop.registro(`Macro «${m.nombre}» · al quitarla${fallas.length ? ' se saltó: ' + fallas.join('; ') : ': lista'}`); } catch { /* sin registro */ }
    }
    restaurar(sinMacro(a, false));
    const sigFin = encadenar.get(m.id);
    encadenar.delete(m.id);
    if (sigFin && sigFin !== m.id) activarSiguiente(m, sigFin);
    if (b) { b.classList.remove('activa', 'corre', 'saliendo'); void b.offsetWidth; b.classList.add('sale'); setTimeout(() => b.classList.remove('sale'), 700); }
    toastMsg(`«${m.nombre}» quitada${a.externos ? ' (el ATEM y OBS quedan como están)' : ''}`);
  }
  // Salidas y partes que una macro va a cambiar (para pasar de otra macro a esta sin parpadeo).
  function loQueCambia(m) {
    const slots = new Set();
    let pantalla = false;
    (m.pasos || []).forEach((p) => {
      // Lo que no se puede poner (un apartado vacío, el ATEM sin conectar) no cambia esa salida.
      if (p.t === 'salida') { if (out().disponible(p.v)) slots.add(Number(p.slot)); }
      else if (p.t === 'boton') { const mapa = out().mapaBoton ? out().mapaBoton(p.id) : {}; Object.entries(mapa || {}).forEach(([i, v]) => { if (out().disponible(v)) slots.add(Number(i)); }); }
      else if (p.t === 'ppt' && (p.a === 'enviar' || p.a === 'inicio')) {
        const l = p.slots && p.slots.length ? p.slots : (window.MDArchivos ? window.MDArchivos.fileDests() : []);
        l.forEach((i) => slots.add(Number(i)));
        pantalla = true;
      } else if (['canto', 'letraQuitar', 'bibliaQuitar', 'estudio', 'ppt'].includes(p.t)) pantalla = true;
    });
    return { slots, pantalla };
  }
  // Todo sin la macro vieja, pero con las salidas que la nueva va a cambiar como están ahora.
  function paraCambio(sin, m) {
    const { slots, pantalla } = loQueCambia(m);
    const s = Timer.state;
    const f = copia(sin);
    f.slots = f.slots.map((x, i) => (slots.has(i) && s.slots[i] ? copia(s.slots[i]) : x));
    if (pantalla && f.screen) { const vol = f.screen.audio; f.screen = copia(s.screen); if (vol) f.screen.audio = vol; }
    return f;
  }
  async function ejecutar(id) {
    const m = macros().find((x) => x.id === id);
    if (!m) return;
    // Otra vez mientras corre: se detiene y se quita lo que alcanzó a hacer.
    if (corriendo.has(id)) { detener.add(id); return; }
    // Otra vez mientras hace sus pasos «Al quitarla»: los termina ya.
    if (saliendo.has(id)) { detener.add(id); return; }
    // Otra macro que se está quitando: termina de quitarse antes de poner esta (si no, al
    // terminar volvería todo a como estaba y taparía esta).
    if (saliendo.size) { saliendo.forEach((o) => detener.add(o)); for (let n = 0; saliendo.size && n < 100; n++) await dormir(50); }
    // Otra vez estando puesta: se quita.
    if (activa && activa.id === id) { quitar(m); return; }
    // Otra macro que aún corre: se detiene primero (antes las dos seguían a la vez y se pisaban).
    // (Esa no se quita sola: aquí abajo se apaga sin parpadeo.)
    encadenar.delete(id);
    const otras = [...corriendo];
    corriendo.add(id);
    otras.forEach((o) => { detener.add(o); relevo.add(o); });
    for (let n = 0; otras.some((o) => corriendo.has(o)) && n < 60; n++) await dormir(50);
    otras.forEach((o) => relevo.delete(o));
    // Otra macro estaba puesta: se apaga antes de poner esta. Lo que ella puso vuelve a como estaba
    // antes, menos las salidas que esta va a cambiar enseguida (así no parpadean a lo de
    // antes por un instante: pasan directo de una macro a la otra). Al quitar esta, todo vuelve a
    // como estaba antes de la primera.
    let antes = foto();
    const toco = sinTocar();
    if (activa && activa.id !== id) {
      const vieja = activa;
      activa = null;
      fundido++;
      vigia++;
      const b = botonDe(vieja.id);
      if (b) b.classList.remove('activa', 'corre');
      antes = sinMacro(vieja, true);
      restaurar(paraCambio(antes, m));
      // Lo que se dejó de la vieja (para no parpadear) cuenta ya como de esta: al quitarla también vuelve.
      anotarCambios(toco, antes, { t: '' });
    }
    const yo = { id, foto: antes, toco, externos: false };
    activa = yo;
    const btn = botonDe(id);
    if (btn) { btn.classList.remove('hecho', 'aviso', 'activa'); btn.classList.add('corre'); }
    const fallas = [];
    const takes = {}; // un mismo video en varios pasos va sincronizado
    const total = m.pasos.length || 1;
    let parada = false;
    const avisos = [];
    const pendientes = new Map(); // videos de la macro que aún se están reproduciendo → { fin, nombre }
    esperas.delete(id);
    for (let k = 0; k < m.pasos.length; k++) {
      if (detener.has(id)) { parada = true; break; }
      const p = m.pasos[k];
      if (btn) btn.style.setProperty('--avance', String(k / total));
      if (p.t === 'atem' || p.t === 'obs') yo.externos = true;
      let f = '';
      quien = id;
      if (pendientes.size && !VAN_CON_EL_VIDEO.includes(p.t)) {
        anotarEspera(id, await esperarVideos(pendientes, id, btn));
        if (detener.has(id)) { parada = true; break; }
      }
      const antesDelPaso = videosEnSalidas();
      const pre = foto();
      // «Quitar el versículo» devuelve las salidas un momento después: se anota ya qué va a quedar.
      const bajoBiblia = p.t === 'bibliaQuitar' ? copia(Timer.actions.bibliaDebajo()) : null;
      // Varios «Poner algo en una salida» seguidos van de una sola vez: así un mismo video llega a
      // todas las salidas en el mismo instante, se prepara en todas y arrancan juntas. (Uno por uno,
      // las primeras arrancaban y las últimas se quedaban quietas esperando.)
      const grupo = [p];
      if (p.t === 'salida') while (k + 1 < m.pasos.length && m.pasos[k + 1].t === 'salida') grupo.push(m.pasos[++k]);
      let res;
      try { res = grupo.length > 1 ? ponerSalidas(grupo, takes) : [[p, await hacer(p, takes)]]; } catch (e) { res = [[p, 'algo falló']]; }
      anotarCambios(yo.toco, pre, p);
      if (bajoBiblia) Object.entries(bajoBiblia).forEach(([i, x]) => { yo.toco.slots[i] = firma(x); });
      grupo.forEach((x) => anotarVideos(pendientes, antesDelPaso, x, takes));
      for (const [x, fx] of res) {
        // Con «!» delante es solo un aviso: el paso sí se hizo.
        if (fx && fx[0] === '!') avisos.push(fx.slice(1));
        else if (fx) fallas.push(`${describir(x)} (${fx})`);
      }
      // Un respiro para que cada cambio llegue a las salidas antes del siguiente.
      if (p.t !== 'esperar') await dormir(90);
    }
    corriendo.delete(id);
    detener.delete(id);
    // En el registro también queda qué puso en cada salida (y de qué apartado tomó el archivo).
    const puso = m.pasos.filter((p) => p.t === 'salida').map(describir);
    try { if (window.desktop && window.desktop.registro) window.desktop.registro(`Macro «${m.nombre}»${parada ? ' detenida y quitada' : fallas.length ? ' · se saltó: ' + fallas.join('; ') : ' lista'}${puso.length && !parada ? ' · puso: ' + puso.join('; ') : ''}`); } catch { /* sin registro */ }
    if (parada) { encadenar.delete(id); if (relevo.delete(id)) return; if (activa && activa.id === id) quitar(m); return; }
    const b2 = botonDe(id);
    if (b2) { b2.style.setProperty('--avance', '1'); b2.classList.remove('corre'); void b2.offsetWidth; b2.classList.add('activa', fallas.length ? 'aviso' : 'hecho'); setTimeout(() => b2.classList.remove('hecho', 'aviso'), 1600); }
    const tecla = m.atajo ? ` · otra vez ${m.atajo} la quita` : ' · otro clic la quita';
    toastMsg(fallas.length ? `«${m.nombre}»: se saltó ${fallas.length === 1 ? '1 paso' : fallas.length + ' pasos'} · ${fallas[0]}` : avisos.length ? `«${m.nombre}» puesta · ⚠ ${avisos[0]}` : `«${m.nombre}» puesta${tecla}`);
    if (avisos.length) { try { if (window.desktop && window.desktop.registro) window.desktop.registro(`Macro «${m.nombre}» · aviso: ${avisos.join('; ')}`); } catch { /* sin registro */ } }
    // «Activar otra macro al terminar»: cuando terminan sus videos, pasa a la otra (como si la
    // pulsaras). Si mientras tanto la quitas o pones otra, no se activa.
    const sig = encadenar.get(id);
    encadenar.delete(id);
    if (sig) {
      if (pendientes.size) anotarEspera(id, await esperarVideos(pendientes, id, b2));
      if (activa && activa.id === id && !corriendo.has(id)) activarSiguiente(m, sig);
    }
  }
  window.MDMacros = { ejecutar, activa: () => (activa ? activa.id : null) };

  // ---- La barra (debajo de las pestañas) ----
  function pintarBarra() {
    const l = macros();
    const html = l.map((m) => `<button type="button" class="mac-b" data-mac="${esc(m.id)}" style="--c:${esc(m.color || COLORES[0])}" title="${esc((m.pasos.map(describir).join(' → ') || 'Sin pasos') + ((m.fin || []).length ? ' · Al quitarla: ' + m.fin.map(describir).join(' → ') : '') + ' · Otra vez la quita')}"><i class="mac-dot"></i><span>${esc(m.nombre)}</span>${m.atajo ? `<kbd>${esc(m.atajo)}</kbd>` : ''}<b class="mac-prog"></b></button>`).join('')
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
  let fase = 'pasos'; // la lista que se edita: «Al ponerla» (pasos) o «Al quitarla» (fin)
  const pasosDe = (m) => (fase === 'fin' ? (m.fin = Array.isArray(m.fin) ? m.fin : []) : m.pasos);
  const nuevaMacro = () => {
    const usadas = new Set(borrador.map((m) => m.atajo));
    return { id: 'm' + Date.now().toString(36), nombre: 'Macro nueva', color: COLORES[borrador.length % COLORES.length], atajo: TECLAS.find((k) => !usadas.has(k)) || '', pasos: [] };
  };
  function abrirEditor(id, crear) {
    borrador = JSON.parse(JSON.stringify(macros()));
    fase = 'pasos';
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
      case 'macro': {
        const otras = (borrador || []).filter((x) => x.id !== sel);
        return otras.length ? `<select data-k="id">${opcionesDe(otras.map((x) => [x.id, x.nombre || 'Sin nombre']), p.id)}</select><em>${fase === 'fin' ? 'Después de quitar esta, se activa esa' : 'Cuando esta termina todos sus pasos (y sus videos), se activa esa'}</em>` : '<em>Crea otra macro para poder activarla</em>';
      }
      case 'volumen': {
        const cu = fase === 'fin' ? 'ahora' : (p.cuando || 'ahora');
        const ayuda = cu === 'inicio' ? (p.a === 'bajar' ? 'Cuando el video empieza a correr, baja' : 'Queda en silencio y sube cuando el video empieza: el sonido entra con la imagen')
          : cu === 'final' ? 'Cuando al video le faltan esos segundos; al terminar, el volumen vuelve al de antes'
          : p.a === 'bajar' ? 'Desde el volumen de ahora; el paso siguiente espera a que termine' : 'Empieza en 0 % y sube mientras siguen los pasos: ponlo antes del video';
        return `<select data-k="a">${opcionesDe(Object.entries(VOL_ACC), p.a)}</select>${fase === 'fin' ? '' : `<select data-k="cuando">${opcionesDe(Object.entries(VOL_CUANDO), cu)}</select>`}<label class="mac-num">a <input data-k="hasta" data-num type="number" min="0" max="100" step="5" value="${esc(p.hasta)}"> %</label><label class="mac-num">en <input data-k="s" data-num type="number" min="0" max="60" step="0.5" value="${esc(p.s)}"> s</label><em>${ayuda}</em>`;
      }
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
    const nFin = (m.fin || []).length;
    $('macFases').querySelectorAll('[data-fase]').forEach((b) => b.classList.toggle('on', b.dataset.fase === fase));
    $('macFasesN').textContent = nFin ? String(nFin) : '';
    $('macFasesN').hidden = !nFin;
    $('macFaseAyuda').hidden = fase !== 'fin';
    $('macPasos').classList.toggle('fin', fase === 'fin');
    const lista = pasosDe(m);
    $('macPasos').innerHTML = lista.length ? lista.map((p, k) => `<div class="mac-paso${p.t === 'esperar' ? ' espera' : ''}" data-k="${k}" style="--i:${k}">
        <span class="mac-n">${k + 1}</span>
        <div class="mac-campos">${selectTipo(p.t)}${campos(p)}</div>
        <button type="button" class="mac-x" data-borrar="${k}" title="Quitar este paso" aria-label="Quitar este paso">✕</button>
      </div>`).join('') : fase === 'fin' ? '<div class="mac-sinpasos">Nada extra al quitarla: todo vuelve a como estaba.<br>Agrega pasos si quieres que al quitarla, por ejemplo, <b>baje el volumen poco a poco</b> o <b>use un botón de Output</b>.</div>' : '<div class="mac-sinpasos">Agrega los pasos en el orden en que quieres que pasen.<br>Usa <b>Esperar</b> entre pasos para que las transiciones se vean suaves.</div>';
  }
  $('macLista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sel],[data-nueva]');
    if (!b) return;
    macGrab = false;
    if (b.hasAttribute('data-nueva')) { const m = nuevaMacro(); m.nombre = ''; borrador.push(m); sel = m.id; fase = 'pasos'; pintarEditor(); $('macNombre').focus(); return; }
    sel = b.dataset.sel;
    fase = 'pasos';
    pintarEditor();
  });
  $('macNombre').addEventListener('input', () => { const m = actual(); if (!m) return; m.nombre = $('macNombre').value.slice(0, 28); pintarEditor(); });
  $('macColores').addEventListener('click', (e) => { const b = e.target.closest('[data-color]'); const m = actual(); if (!b || !m) return; m.color = b.dataset.color; pintarEditor(); });
  $('macAgregar').addEventListener('change', () => {
    const t = $('macAgregar').value;
    $('macAgregar').value = '';
    const m = actual();
    if (!m || !TIPOS[t]) return;
    pasosDe(m).push({ t, ...TIPOS[t].nuevo() });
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
    const l = pasosDe(m);
    if (clave === 't') l[k] = { t: v, ...TIPOS[v].nuevo() };
    else {
      l[k][clave] = v;
      if (clave === 'cuando' && l[k].t === 'volumen') { if (v === 'final') { l[k].a = 'bajar'; l[k].hasta = 0; } else if (v === 'inicio') { l[k].a = 'subir'; l[k].hasta = 100; } }
      // Escena guardada: se elige la primera si aún no hay una.
      if (clave === 'a' && v === 'escena' && !l[k].escena) l[k].escena = ((Timer.state.scenes || [])[0] || {}).id || '';
    }
    pintarEditor();
  });
  $('macPasos').addEventListener('input', (e) => {
    const f = e.target;
    const fila = f.closest('.mac-paso');
    const m = actual();
    if (!fila || !m || f.tagName !== 'INPUT') return;
    const k = Number(fila.dataset.k);
    pasosDe(m)[k][f.dataset.k] = f.hasAttribute('data-num') ? Number(f.value) || 0 : f.value;
  });
  $('macPasos').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-chips] [data-slot]');
    if (chip) {
      const m = actual();
      const p = m && pasosDe(m)[Number(chip.closest('.mac-paso').dataset.k)];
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
    setTimeout(() => { pasosDe(m).splice(Number(b.dataset.borrar), 1); pintarEditor(); }, 220);
  });
  if (window.makeSortable) {
    window.makeSortable($('macPasos'), { item: '.mac-paso', ignore: 'input, select, textarea, button', onEnd(desde, hasta) { const m = actual(); if (!m || desde === hasta) return; const l = window.moveItem(pasosDe(m), desde, hasta); if (fase === 'fin') m.fin = l; else m.pasos = l; pintarEditor(); } });
    window.makeSortable($('macLista'), { item: '.mac-li:not(.mac-nueva)', onEnd(desde, hasta) { if (desde === hasta) return; borrador = window.moveItem(borrador, desde, hasta); pintarEditor(); } });
  }

  $('macFases').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fase]');
    if (!b || b.dataset.fase === fase) return;
    fase = b.dataset.fase;
    pintarEditor();
    $('macPasos').classList.remove('entra'); void $('macPasos').offsetWidth; $('macPasos').classList.add('entra');
  });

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
