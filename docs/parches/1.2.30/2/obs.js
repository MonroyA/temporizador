// OBS · Transmisión: se conecta al servidor WebSocket de OBS (v5, el que trae OBS 28 o más nuevo)
// y muestra arriba si están en vivo. Si la transmisión se cae (OBS reconectando o sin enviar
// datos), la píldora se pone roja y sale un aviso. Se configura una vez en ⚙ Ajustes › OBS; la
// configuración (con la contraseña) se queda en esta PC. El estado se comparte con las otras PCs y
// el control (Timer.actions.setTransmision) solo cuando cambia.
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('obsPill')) return;
  const CLAVE = 'medios-obs';
  // Avisos que se piden a OBS: 2 = perfil, 8 = fuentes (silenciar, pistas), 64 = salidas, 65536 = niveles de audio
  const AVISOS = 2 | 8 | 64 | 65536;

  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; } catch { cfg = {}; }
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(cfg)); } catch { /* sin almacenamiento */ } };
  const host = () => String(cfg.host || '127.0.0.1').trim() || '127.0.0.1';
  const puerto = () => Math.max(1, Math.min(65535, Number(cfg.port) || 4455));
  const activo = () => !!cfg.activo;

  // ---- Estado ----
  // sin (no configurado) · cerrado (OBS no responde) · clave (contraseña) · listo · vivo · lento · caida · detenida
  let estado = 'sin', plataforma = '', desde = 0, caidaDesde = 0, motivo = '';
  let datos = null; // la última respuesta de GetStreamStatus
  let ws = null, reintento = null, sondeo = null, reqN = 0;
  const pedidos = new Map();
  let bytesAnt = -1, bytesAt = 0, hist = []; // para notar si dejó de salir la señal o se pierden cuadros
  let okAt = 0; // la última vez que OBS contestó
  let avisoCerrado = false, avisoTimer = null, compartido = '';

  const reloj = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };

  // ---- Conexión con OBS ----
  async function sha256b64(txt) {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    let b = ''; new Uint8Array(h).forEach((x) => { b += String.fromCharCode(x); });
    return btoa(b);
  }
  function pedir(tipo, datosPedido) {
    return new Promise((ok, mal) => {
      if (!ws || ws.readyState !== 1) return mal(new Error('sin conexión'));
      const id = 'm' + (++reqN);
      pedidos.set(id, { ok, mal });
      setTimeout(() => { if (pedidos.delete(id)) mal(new Error('sin respuesta')); }, 4000);
      ws.send(JSON.stringify({ op: 6, d: { requestType: tipo, requestId: id, requestData: datosPedido } }));
    });
  }
  // Para las macros (macros.js): iniciar o detener la transmisión o la grabación.
  window.MDObs = { conectado: () => !!ws && ws.readyState === 1, pedir };
  // Las salidas solo dejan abierto el ATEM cuando OBS ya lo tomó (ver common.js): se les avisa unos
  // segundos después de conectar, para darle tiempo a OBS de abrir sus cámaras.
  let atemTimer = null, atemListo = false;
  function avisarAtem(listo) {
    clearTimeout(atemTimer); atemTimer = null;
    atemListo = listo;
    if (obsCanal) obsCanal.postMessage({ listo });
  }
  if (obsCanal) obsCanal.addEventListener('message', (e) => { if (e.data && e.data.pregunta) obsCanal.postMessage({ listo: atemListo }); });
  function cerrarWs() {
    if (atemTimer || atemListo) avisarAtem(false);
    clearInterval(sondeo); sondeo = null;
    clearTimeout(reintento); reintento = null;
    if (ws) { ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch { /* ya cerrado */ } }
    ws = null;
    audioFin();
    pedidos.forEach((p) => p.mal(new Error('cerrado'))); pedidos.clear();
  }
  function conectar() {
    cerrarWs();
    if (!activo()) { poner('sin'); return; }
    let sock;
    try { sock = new WebSocket(`ws://${host()}:${puerto()}`); } catch { poner('cerrado'); otraVez(); return; }
    ws = sock;
    sock.onmessage = async (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.op === 0) { // Hello
        const d = { rpcVersion: 1, eventSubscriptions: AVISOS };
        const a = m.d && m.d.authentication;
        if (a) d.authentication = await sha256b64((await sha256b64(String(cfg.pass || '') + a.salt)) + a.challenge);
        if (ws === sock) sock.send(JSON.stringify({ op: 1, d }));
      } else if (m.op === 2) { // Identified
        mensaje('Conectado a OBS.', 'ok');
        poner('listo');
        if (perdidaAt) avisoBien('Volvió la conexión con OBS', 'MeDios ya está conectado otra vez.');
        perdidaAt = 0; estuvo = true; okAt = Date.now();
        clearTimeout(atemTimer);
        atemTimer = setTimeout(() => avisarAtem(true), 8000);
        leerServicio();
        leerPista();
        consultar();
        sondeo = setInterval(consultar, 1000);
      } else if (m.op === 5) { // Evento
        if (m.d && m.d.eventType !== 'StreamStateChanged') { eventoAudio(m.d.eventType, m.d.eventData || {}); return; }
        if (m.d && m.d.eventType === 'StreamStateChanged') {
          if (/STARTING|STARTED/.test(m.d.eventData && m.d.eventData.outputState)) { leerServicio(); leerPista(); }
          consultar();
        }
      } else if (m.op === 7) { // Respuesta
        const p = pedidos.get(m.d && m.d.requestId);
        if (!p) return;
        pedidos.delete(m.d.requestId);
        if (m.d.requestStatus && m.d.requestStatus.result) p.ok(m.d.responseData || {}); else p.mal(new Error((m.d.requestStatus && m.d.requestStatus.comment) || 'error'));
      }
    };
    sock.onclose = (e) => {
      if (ws !== sock) return;
      perdida(e.code);
    };
  }
  // Se cortó con OBS (lo cerraron, se colgó o falló la red entre las PCs).
  const SIN_OBS = 'Se perdió la conexión con OBS';
  let estuvo = false, perdidaAt = 0, perdidaCerrada = false;
  function perdida(code) {
      cerrarWs();
      const e = { code };
      if (e.code === 4009) { poner('clave'); mensaje('La contraseña no coincide con la de OBS.', 'mal'); return; } // no reintenta hasta que la cambien
      if (e.code === 4010) mensaje('Esta versión de OBS es muy vieja: usa OBS 28 o más nuevo.', 'mal');
      if (estuvo) { estuvo = false; perdidaAt = Date.now(); perdidaCerrada = false; }
      // En plena transmisión, eso también es una caída: se queda en rojo hasta que vuelva.
      if (/^(vivo|lento|caida)$/.test(estado)) poner('detenida', SIN_OBS);
      else poner(estado === 'detenida' ? 'detenida' : 'cerrado');
      otraVez();
  }
  function otraVez() { clearTimeout(reintento); if (activo()) reintento = setTimeout(conectar, 4000); }

  async function leerServicio() {
    try {
      const r = await pedir('GetStreamServiceSettings');
      const s = r.streamServiceSettings || {};
      const txt = [s.service, s.server, r.streamServiceType].filter(Boolean).join(' ');
      plataforma = /facebook/i.test(txt) ? 'Facebook' : /youtube/i.test(txt) ? 'YouTube' : /twitch/i.test(txt) ? 'Twitch' : '';
      pintar(); compartir();
    } catch { /* se intenta al empezar la próxima transmisión */ }
  }

  async function consultar() {
    let d;
    const sock = ws;
    // Si la red se corta de golpe, la conexión parece abierta pero OBS ya no contesta.
    try { d = await pedir('GetStreamStatus'); } catch { if (ws && ws === sock && Date.now() - okAt > 6000) perdida(0); return; }
    if (ws !== sock) return;
    okAt = Date.now();
    datos = d;
    const ahora = Date.now();
    if (!d.outputActive) {
      bytesAnt = -1; hist = [];
      // Se detuvo sola mientras estaba caída: se queda en rojo hasta que vuelva o la cierren.
      if (estado === 'caida' || estado === 'detenida') poner('detenida', motivo || 'OBS no pudo reconectar');
      else poner('listo');
      return;
    }
    desde = ahora - (Number(d.outputDuration) || 0);
    const bytes = Number(d.outputBytes) || 0;
    if (bytes !== bytesAnt) { bytesAnt = bytes; bytesAt = ahora; }
    hist.push({ t: ahora, salt: Number(d.outputSkippedFrames) || 0, tot: Number(d.outputTotalFrames) || 0 });
    while (hist.length && ahora - hist[0].t > 10000) hist.shift();
    const h0 = hist[0], h1 = hist[hist.length - 1];
    const perdidos = h1.tot > h0.tot ? (h1.salt - h0.salt) / (h1.tot - h0.tot) : 0;
    if (d.outputReconnecting) poner('caida', 'OBS está reconectando');
    else if (bytesAt && ahora - bytesAt > 5000 && (Number(d.outputDuration) || 0) > 8000) poner('caida', 'No está saliendo la señal');
    else if ((Number(d.outputCongestion) || 0) > 0.6 || perdidos > 0.03) poner('lento');
    else poner('vivo');
    llenarVentana();
  }

  // ---- Audio: OBS manda el nivel de cada fuente unas 20 veces por segundo ----
  // OBS no da el nivel de la mezcla: arriba se muestra el de la fuente más fuerte de las que van a la
  // transmisión (en su pista, sin silenciar y que no sean «solo monitorización»).
  const fuentes = new Map(); // nombre → { db: [izq, der], ve: [izq, der], muda, pistas, soloMonitor, listo, at }
  let pista = 1, cuadro = 0, cuadroAt = 0, audioAt = 0, huboAudio = 0, sinAudio = false, audioCerrado = false;
  const PISO = -60, SEG_SIN_AUDIO = 10;
  const SONIDO = -50; // más bajo que esto es solo el zumbido de la consola o del cable, no cuenta como audio
  const aDb = (mul) => (mul > 0.000001 ? Math.max(-100, 20 * Math.log10(mul)) : -100);
  const va = (f) => !f.muda && !f.soloMonitor && (!f.pistas || !!f.pistas[pista]);
  const conectado = () => /^(listo|vivo|lento|caida|detenida)$/.test(estado) && !!ws && ws.readyState === 1;

  async function leerPista() { // qué pista usa la transmisión: en el modo simple siempre es la 1
    const dame = async (c, n) => { try { return (await pedir('GetProfileParameter', { parameterCategory: c, parameterName: n })).parameterValue; } catch { return null; } };
    const modo = await dame('Output', 'Mode');
    pista = modo === 'Advanced' ? Math.max(1, Math.min(6, Number(await dame('AdvOut', 'TrackIndex')) || 1)) : 1;
  }
  async function leerFuente(nombre) {
    const f = fuentes.get(nombre);
    if (!f) return;
    const dame = async (tipo) => { try { return await pedir(tipo, { inputName: nombre }); } catch { return {}; } };
    const [a, b, c] = await Promise.all([dame('GetInputMute'), dame('GetInputAudioTracks'), dame('GetInputAudioMonitorType')]);
    if ('inputMuted' in a) f.muda = !!a.inputMuted;
    if (b.inputAudioTracks) f.pistas = b.inputAudioTracks;
    f.soloMonitor = c.monitorType === 'OBS_MONITORING_TYPE_MONITOR_ONLY';
    f.listo = true;
  }
  function eventoAudio(tipo, d) {
    if (tipo === 'InputVolumeMeters') {
      const ahora = performance.now();
      audioAt = ahora;
      for (const x of d.inputs || []) {
        let f = fuentes.get(x.inputName);
        if (!f) { f = { db: [-100, -100], ve: [-100, -100], muda: false, pistas: null, soloMonitor: false, listo: false, at: 0 }; fuentes.set(x.inputName, f); leerFuente(x.inputName); }
        const n = x.inputLevelsMul || [];
        const izq = n[0] ? aDb(n[0][1]) : -100;
        f.db = [izq, n[1] ? aDb(n[1][1]) : izq];
        f.at = ahora;
        if (f.listo && va(f) && Math.max(...f.db) > SONIDO) huboAudio = ahora;
      }
      for (const [k, f] of fuentes) if (ahora - f.at > 3000) fuentes.delete(k); // ya no está en la escena
      if (!cuadro) { cuadroAt = ahora; cuadro = requestAnimationFrame(dibujar); }
    } else if (tipo === 'InputMuteStateChanged') { const f = fuentes.get(d.inputName); if (f) f.muda = !!d.inputMuted; }
    else if (tipo === 'InputAudioTracksChanged') { const f = fuentes.get(d.inputName); if (f && d.inputAudioTracks) f.pistas = d.inputAudioTracks; }
    else if (tipo === 'InputAudioMonitorTypeChanged') { const f = fuentes.get(d.inputName); if (f) f.soloMonitor = d.monitorType === 'OBS_MONITORING_TYPE_MONITOR_ONLY'; }
    else if (tipo === 'InputNameChanged') fuentes.delete(d.oldInputName);
    else if (tipo === 'CurrentProfileChanged') leerPista();
  }
  function audioFin() {
    fuentes.clear(); audioAt = 0; huboAudio = 0; sinAudio = false; audioCerrado = false;
    if (cuadro) { cancelAnimationFrame(cuadro); cuadro = 0; }
  }
  // Las barras suben al instante y bajan despacio, como en OBS
  const parte = (db) => Math.max(0, Math.min(1, (db - PISO) / -PISO));
  const tapar = (el, db) => { const v = 'scaleX(' + (1 - parte(db)).toFixed(3) + ')'; if (el.style.transform !== v) el.style.transform = v; };
  function dibujar(t) {
    cuadro = 0;
    const baja = Math.min(200, Math.max(0, t - cuadroAt)) * 0.03; // 30 dB por segundo
    cuadroAt = t;
    const viejo = performance.now() - audioAt > 1000;
    const total = [-100, -100];
    fuentes.forEach((f) => {
      for (const i of [0, 1]) {
        const db = f.muda || viejo ? -100 : f.db[i];
        f.ve[i] = Math.max(db, f.ve[i] - baja);
        if (va(f)) total[i] = Math.max(total[i], f.ve[i]);
      }
    });
    $('obsMed').querySelectorAll('b').forEach((b, i) => tapar(b, total[i]));
    if ($('obsModal').classList.contains('open')) dibujarLista(total);
    if (!viejo || Math.max(...total) > PISO) cuadro = requestAnimationFrame(dibujar);
  }
  let filas = '', numAt = 0;
  function dibujarLista(total) {
    const l = [...fuentes].sort((a, b) => va(b[1]) - va(a[1]) || a[0].localeCompare(b[0], 'es'));
    const sig = l.map((x) => x[0]).join('\n');
    const caja = $('obsFuentes');
    if (sig !== filas) {
      filas = sig;
      caja.textContent = '';
      for (const [nombre] of l) {
        const d = document.createElement('div');
        d.className = 'obs-fu';
        d.innerHTML = '<span></span><small></small><div class="obs-vu"><i><b></b></i><i><b></b></i></div>';
        d.firstChild.textContent = nombre; d.firstChild.title = nombre;
        caja.appendChild(d);
      }
    }
    const num = performance.now() - numAt > 180; // los números, más tranquilos que las barras
    if (num) numAt = performance.now();
    l.forEach(([, f], i) => {
      const d = caja.children[i];
      d.querySelectorAll('b').forEach((b, k) => tapar(b, f.ve[k]));
      d.classList.toggle('fuera', !va(f));
      const m = Math.max(...f.ve);
      const txt = f.muda ? 'Silenciada' : f.soloMonitor ? 'Solo monitorización' : !va(f) ? 'No va a la transmisión' : m <= PISO ? 'Sin sonido' : Math.round(m) + ' dB';
      if (num || f.muda) d.children[1].textContent = txt;
    });
    $('obsTotal').querySelectorAll('b').forEach((b, k) => tapar(b, total[k]));
    const m = Math.max(...total);
    if (num) { const e = $('obsTotalTxt'); e.textContent = m <= PISO ? 'Sin audio' : m > -2 ? Math.round(m) + ' dB · muy alto' : Math.round(m) + ' dB'; e.className = m <= PISO || m > -2 ? 'mal' : ''; }
  }
  // En vivo y sin sonido varios segundos: se avisa (una vez, hasta que vuelva el audio)
  function revisarAudio() {
    const enVivo = estado === 'vivo' || estado === 'lento', ahora = performance.now();
    if (!enVivo || !audioAt || ahora - audioAt > 2000 || [...fuentes.values()].some((f) => !f.listo)) { if (!enVivo) { huboAudio = ahora; sinAudio = false; audioCerrado = false; } return; }
    if (!huboAudio) huboAudio = ahora;
    const antes = sinAudio;
    sinAudio = cfg.audio !== false && ahora - huboAudio > SEG_SIN_AUDIO * 1000;
    if (sinAudio && !antes) { audioCerrado = false; if (cfg.sonido) pitar(); }
  }
  function porQueSinAudio() {
    const l = [...fuentes];
    if (!l.length) return 'En OBS no hay ninguna fuente de audio en esta escena.';
    if (!l.some(([, f]) => va(f))) return l.some(([, f]) => f.muda) ? 'En OBS están silenciadas las fuentes de audio.' : `Ninguna fuente tiene marcada la pista ${pista}, la que usa la transmisión.`;
    return 'No está silenciada, pero a OBS no le llega sonido. Revisa la consola, el cable y el micrófono.';
  }

  // ---- Lo que se ve ----
  function poner(nuevo, porque) {
    const antes = estado;
    if (nuevo === 'caida' || nuevo === 'detenida') { if (porque) motivo = porque; if (!caidaDesde) caidaDesde = Date.now(); }
    else { caidaDesde = 0; motivo = ''; }
    estado = nuevo;
    if (antes !== nuevo) {
      const malo = (x) => x === 'caida' || x === 'detenida';
      if (malo(nuevo) && !malo(antes)) { avisoCerrado = false; if (cfg.sonido) pitar(); }
      if (malo(antes) && (nuevo === 'vivo' || nuevo === 'lento')) avisoBien();
      if (nuevo === 'detenida' && antes === 'caida' && cfg.sonido) pitar();
      compartir();
    }
    pintar();
    llenarVentana();
  }

  // Lo que se muestra: lo de esta PC si está conectada a OBS; si no, lo que comparte la PC que sí.
  function vista() {
    if (activo()) return { estado, plataforma, desde, caidaDesde, motivo };
    const t = Timer.state && Timer.state.transmision;
    if (!t || !t.estado || t.estado === 'sin') return { estado: 'sin' };
    return { estado: t.estado, plataforma: t.plataforma, desde: t.desde, caidaDesde: t.estado === 'caida' || t.estado === 'detenida' ? t.at : 0, motivo: '' };
  }

  function pintar() {
    const v = vista(), pill = $('obsPill');
    const ahora = Date.now();
    const plat = v.plataforma ? ' · ' + v.plataforma : '';
    const txt = {
      vivo: ['EN VIVO' + plat, reloj(ahora - v.desde)],
      lento: ['EN VIVO · internet lento', reloj(ahora - v.desde)],
      caida: ['SE CAYÓ LA TRANSMISIÓN', (/reconect/i.test(v.motivo || 'reconect') ? 'reconectando ' : 'sin señal ') + Math.max(0, Math.round((ahora - (v.caidaDesde || ahora)) / 1000)) + ' s'],
      detenida: [v.motivo === SIN_OBS ? 'SIN CONEXIÓN CON OBS' : 'SE DETUVO LA TRANSMISIÓN', ''],
      listo: ['OBS · sin transmitir', ''],
      cerrado: ['OBS desconectado', ''],
      clave: ['OBS · revisar contraseña', ''],
    }[v.estado];
    pill.hidden = !txt;
    $('obsMed').hidden = !conectado() || !audioAt;
    if (!txt) { avisoMal(null); return; }
    // Punto: verde en vivo · amarillo recuperando · rojo desconectado o caída · gris conectado sin transmitir
    const recupera = v.estado === 'caida' && /reconect/i.test(v.motivo || 'reconect');
    pill.className = 'obs-pill ' + (recupera || v.estado === 'lento' ? 'recupera' : { vivo: 'vivo', caida: 'caida', detenida: 'caida', cerrado: 'fuera', clave: 'fuera' }[v.estado] || '');
    if ($('obsPillTxt').textContent !== txt[0]) $('obsPillTxt').textContent = txt[0];
    $('obsPillT').textContent = txt[1];
    if (v.estado === 'caida' || v.estado === 'detenida') avisoMal(v); else if (activo() && estado === 'cerrado' && perdidaAt && !perdidaCerrada && ahora - perdidaAt < 20000) avisoPerdida(); else if (activo() && sinAudio) avisoAudio(); else avisoMal(null);
    $('obsMed').classList.toggle('mudo', sinAudio);
    const st = $('obsSetText');
    if (st) st.textContent = !activo() ? 'Conéctalo para ver arriba si están en vivo y que avise en rojo si se cae la transmisión.'
      : estado === 'cerrado' ? `Configurado (${host() === '127.0.0.1' ? 'esta PC' : host()}). Esperando a que abras OBS…`
      : estado === 'clave' ? 'La contraseña no coincide con la de OBS. Toca «Configurar OBS».'
      : `Conectado a OBS${host() === '127.0.0.1' ? ' en esta PC' : ' (' + host() + ')'}.`;
  }

  function avisoMal(v) {
    const a = $('obsAviso');
    if (!v) { if (!a.classList.contains('bien')) a.hidden = true; return; }
    if (avisoCerrado) { a.hidden = true; return; }
    clearTimeout(avisoTimer);
    a.classList.remove('bien', 'audio', 'perdida');
    $('obsAvisoIco').textContent = '⚠';
    const plat = v.plataforma ? ' a ' + v.plataforma : '';
    const tit = v.motivo === SIN_OBS ? SIN_OBS : v.estado === 'detenida' ? 'Se detuvo la transmisión' + plat : 'Se cayó la transmisión' + plat;
    const sub = v.motivo === SIN_OBS ? 'Estaban en vivo. Revisa si OBS sigue abierto y transmitiendo; MeDios lo intenta otra vez solo.' : v.estado === 'detenida'
      ? (v.motivo ? v.motivo + '. ' : '') + 'Revisa el internet y vuelve a «Iniciar transmisión» en OBS.'
      : (v.motivo || 'OBS está reconectando') + '. Revisa el internet de la cabina.';
    if ($('obsAvisoTit').textContent !== tit) $('obsAvisoTit').textContent = tit;
    if ($('obsAvisoSub').textContent !== sub) $('obsAvisoSub').textContent = sub;
    a.hidden = false;
  }
  function avisoPerdida() { // sin estar en vivo: se quita solo a los 20 s
    const a = $('obsAviso');
    a.classList.remove('bien', 'audio');
    a.classList.add('perdida');
    const pon = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
    pon('obsAvisoIco', '⚠');
    pon('obsAvisoTit', SIN_OBS);
    pon('obsAvisoSub', host() === '127.0.0.1' ? 'Se cerró OBS o dejó de responder. MeDios se conecta solo cuando vuelva.' : 'Se cerró OBS o falló la red con esa PC. MeDios se conecta solo cuando vuelva.');
    a.hidden = false;
  }
  function avisoAudio() {
    const a = $('obsAviso');
    a.classList.remove('perdida');
    if (audioCerrado) { a.hidden = true; return; }
    if (a.classList.contains('bien') && !a.hidden) return; // primero se deja leer «Volvió la transmisión»
    a.classList.remove('bien');
    a.classList.add('audio');
    const pon = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
    pon('obsAvisoIco', '🔇');
    pon('obsAvisoTit', 'La transmisión está sin audio');
    pon('obsAvisoSub', porQueSinAudio());
    a.hidden = false;
  }
  function avisoBien(tit, sub) {
    const a = $('obsAviso');
    clearTimeout(avisoTimer);
    a.classList.remove('audio', 'perdida');
    a.classList.add('bien');
    $('obsAvisoIco').textContent = '✓';
    $('obsAvisoTit').textContent = tit || 'Volvió la transmisión';
    $('obsAvisoSub').textContent = sub || 'Ya está saliendo otra vez en vivo.';
    a.hidden = false;
    avisoTimer = setTimeout(() => { a.hidden = true; a.classList.remove('bien'); }, 5000);
  }
  $('obsAvisoX').addEventListener('click', () => { $('obsAviso').hidden = true; $('obsAviso').classList.remove('bien'); if ($('obsAviso').classList.contains('audio')) audioCerrado = true; else if ($('obsAviso').classList.contains('perdida')) perdidaCerrada = true; else avisoCerrado = true; });

  function pitar() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.28, 0.56].forEach((t) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 880; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, ac.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.2);
        o.connect(g).connect(ac.destination); o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.22);
      });
      setTimeout(() => ac.close(), 1500);
    } catch { /* sin audio */ }
  }

  // Comparte el estado con las otras PCs y el control, solo cuando cambia.
  function compartir() {
    if (!activo()) return;
    const sig = estado + '|' + plataforma + '|' + (estado === 'vivo' || estado === 'lento' ? Math.round(desde / 5000) : '');
    if (sig === compartido) return;
    compartido = sig;
    Timer.actions.setTransmision({ estado, plataforma, desde });
  }

  // ---- Ventana de configuración ----
  function mensaje(t, cls) { const m = $('obsMsg'); m.textContent = t || ''; m.className = 'obs-msg' + (cls ? ' ' + cls : ''); }
  function llenarVentana() {
    if (!$('obsModal').classList.contains('open')) return;
    const pone = (id, t, cls) => { const b = $(id); b.textContent = t; b.className = cls || ''; };
    const con = { sin: ['Apagado'], cerrado: ['Desconectado', 'mal'], clave: ['Contraseña', 'mal'] }[estado] || ['● Conectado', 'ok'];
    pone('obsECon', con[0], con[1]);
    const tx = { vivo: ['En vivo', 'ok'], lento: ['Internet lento', 'medio'], caida: ['Se cayó', 'mal'], detenida: ['Se detuvo', 'mal'], listo: ['Sin transmitir'] }[estado] || ['—'];
    pone('obsETx', tx[0], tx[1]);
    const enAire = datos && datos.outputActive && /vivo|lento|caida/.test(estado);
    pone('obsETi', enAire ? reloj(Date.now() - desde) : '—');
    const fr = datos && datos.outputTotalFrames ? (100 * (datos.outputSkippedFrames || 0) / datos.outputTotalFrames) : null;
    pone('obsEFr', enAire && fr !== null ? fr.toFixed(1).replace('.0', '') + ' %' : '—', fr > 3 ? 'mal' : fr > 0.5 ? 'medio' : '');
    $('obsOffBtn').hidden = !activo();
    $('obsModal').querySelector('.obs-sheet').classList.toggle('conectado', conectado());
    $('obsEditar').textContent = $('obsModal').querySelector('.obs-sheet').classList.contains('editar') ? 'Ocultar datos' : 'Cambiar datos';
    $('obsGo').textContent = activo() ? 'Volver a conectar' : 'Conectar';
  }
  function abrir() {
    $('obsHost').value = cfg.host && cfg.host !== '127.0.0.1' ? cfg.host : '';
    $('obsPort').value = cfg.port && Number(cfg.port) !== 4455 ? cfg.port : '';
    $('obsPass').value = cfg.pass || '';
    $('obsPass').type = 'password'; $('obsVer').textContent = 'Ver';
    $('obsSonido').checked = !!cfg.sonido;
    $('obsAudio').checked = cfg.audio !== false;
    $('obsModal').querySelector('.obs-sheet').classList.remove('editar');
    if (!activo()) mensaje('');
    $('obsModal').classList.add('open');
    llenarVentana();
  }
  $('obsOpen').addEventListener('click', abrir);
  $('obsPill').addEventListener('click', abrir);
  $('obsClose').addEventListener('click', () => $('obsModal').classList.remove('open'));
  $('obsVer').addEventListener('click', () => { const p = $('obsPass'); p.type = p.type === 'password' ? 'text' : 'password'; $('obsVer').textContent = p.type === 'password' ? 'Ver' : 'Ocultar'; });
  $('obsGo').addEventListener('click', () => {
    cfg = { ...cfg, host: $('obsHost').value.trim() || '127.0.0.1', port: Number($('obsPort').value) || 4455, pass: $('obsPass').value, activo: true };
    guardar();
    mensaje('Conectando…');
    compartido = '';
    conectar();
    // Si OBS no responde, se dice en vez de quedarse en «Conectando…».
    setTimeout(() => { if (activo() && estado === 'cerrado' && $('obsMsg').textContent === 'Conectando…') mensaje('OBS no responde. ¿Está abierto y con el servidor WebSocket habilitado?', 'mal'); }, 2500);
  });
  $('obsOffBtn').addEventListener('click', () => {
    cfg = { ...cfg, activo: false }; guardar();
    cerrarWs(); estado = 'sin'; datos = null; estuvo = false; perdidaAt = 0;
    Timer.actions.setTransmision(null); compartido = '';
    mensaje('Desconectado.');
    pintar(); llenarVentana();
  });
  $('obsEditar').addEventListener('click', () => { $('obsModal').querySelector('.obs-sheet').classList.toggle('editar'); llenarVentana(); });
  $('obsAudio').addEventListener('change', (e) => { cfg = { ...cfg, audio: e.target.checked }; guardar(); revisarAudio(); pintar(); });
  $('obsSonido').addEventListener('change', (e) => { cfg = { ...cfg, sonido: e.target.checked }; guardar(); if (e.target.checked) pitar(); });

  // El reloj de la píldora (y lo que comparte otra PC) se actualiza cada segundo.
  setInterval(() => { revisarAudio(); pintar(); llenarVentana(); }, 1000);
  Timer.onChange(() => { if (!activo()) pintar(); });

  conectar();
  pintar();

})();
