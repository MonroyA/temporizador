// OBS · Transmisión: se conecta al servidor WebSocket de OBS (v5, el que trae OBS 28 o más nuevo)
// y muestra arriba si están en vivo. Si la transmisión se cae (OBS reconectando o sin enviar
// datos), la píldora se pone roja y sale un aviso. Se configura una vez en ⚙ Ajustes › OBS; la
// configuración (con la contraseña) se queda en esta PC. El estado se comparte con las otras PCs y
// el control (Timer.actions.setTransmision) solo cuando cambia.
(() => {
  const $ = (id) => document.getElementById(id);
  if (!$('obsPill')) return;
  const CLAVE = 'medios-obs';
  const OUTPUTS = 64; // EventSubscription.Outputs (StreamStateChanged)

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
  function cerrarWs() {
    clearInterval(sondeo); sondeo = null;
    clearTimeout(reintento); reintento = null;
    if (ws) { ws.onclose = ws.onerror = ws.onmessage = null; try { ws.close(); } catch { /* ya cerrado */ } }
    ws = null;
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
        const d = { rpcVersion: 1, eventSubscriptions: OUTPUTS };
        const a = m.d && m.d.authentication;
        if (a) d.authentication = await sha256b64((await sha256b64(String(cfg.pass || '') + a.salt)) + a.challenge);
        if (ws === sock) sock.send(JSON.stringify({ op: 1, d }));
      } else if (m.op === 2) { // Identified
        mensaje('Conectado a OBS.', 'ok');
        poner('listo');
        leerServicio();
        consultar();
        sondeo = setInterval(consultar, 1000);
      } else if (m.op === 5) { // Evento
        if (m.d && m.d.eventType === 'StreamStateChanged') {
          if (/STARTING|STARTED/.test(m.d.eventData && m.d.eventData.outputState)) leerServicio();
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
      cerrarWs();
      if (e.code === 4009) { poner('clave'); mensaje('La contraseña no coincide con la de OBS.', 'mal'); return; } // no reintenta hasta que la cambien
      if (e.code === 4010) mensaje('Esta versión de OBS es muy vieja: usa OBS 28 o más nuevo.', 'mal');
      // Si se cierra OBS en plena transmisión, eso también es una caída.
      poner(estado === 'vivo' || estado === 'lento' || estado === 'caida' ? 'detenida' : 'cerrado', estado === 'vivo' || estado === 'lento' || estado === 'caida' ? 'Se cerró OBS' : '');
      otraVez();
    };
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
    try { d = await pedir('GetStreamStatus'); } catch { return; }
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
      detenida: ['SE DETUVO LA TRANSMISIÓN', ''],
      listo: ['OBS · sin transmitir', ''],
      cerrado: ['OBS cerrado', ''],
      clave: ['OBS · revisar contraseña', ''],
    }[v.estado];
    pill.hidden = !txt;
    if (!txt) { avisoMal(null); return; }
    pill.className = 'obs-pill ' + ({ vivo: 'vivo', lento: 'lento', caida: 'caida', detenida: 'caida', clave: 'error' }[v.estado] || '');
    if ($('obsPillTxt').textContent !== txt[0]) $('obsPillTxt').textContent = txt[0];
    $('obsPillT').textContent = txt[1];
    if (v.estado === 'caida' || v.estado === 'detenida') avisoMal(v); else avisoMal(null);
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
    a.classList.remove('bien');
    $('obsAvisoIco').textContent = '⚠';
    const plat = v.plataforma ? ' a ' + v.plataforma : '';
    const tit = v.estado === 'detenida' ? 'Se detuvo la transmisión' + plat : 'Se cayó la transmisión' + plat;
    const sub = v.estado === 'detenida'
      ? (v.motivo ? v.motivo + '. ' : '') + 'Revisa el internet y vuelve a «Iniciar transmisión» en OBS.'
      : (v.motivo || 'OBS está reconectando') + '. Revisa el internet de la cabina.';
    if ($('obsAvisoTit').textContent !== tit) $('obsAvisoTit').textContent = tit;
    if ($('obsAvisoSub').textContent !== sub) $('obsAvisoSub').textContent = sub;
    a.hidden = false;
  }
  function avisoBien() {
    const a = $('obsAviso');
    clearTimeout(avisoTimer);
    a.classList.add('bien');
    $('obsAvisoIco').textContent = '✓';
    $('obsAvisoTit').textContent = 'Volvió la transmisión';
    $('obsAvisoSub').textContent = 'Ya está saliendo otra vez en vivo.';
    a.hidden = false;
    avisoTimer = setTimeout(() => { a.hidden = true; a.classList.remove('bien'); }, 5000);
  }
  $('obsAvisoX').addEventListener('click', () => { $('obsAviso').hidden = true; $('obsAviso').classList.remove('bien'); avisoCerrado = true; });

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
    const con = { sin: ['Apagado'], cerrado: ['OBS cerrado', 'medio'], clave: ['Contraseña', 'mal'] }[estado] || ['● Conectado', 'ok'];
    pone('obsECon', con[0], con[1]);
    const tx = { vivo: ['En vivo', 'ok'], lento: ['Internet lento', 'medio'], caida: ['Se cayó', 'mal'], detenida: ['Se detuvo', 'mal'], listo: ['Sin transmitir'] }[estado] || ['—'];
    pone('obsETx', tx[0], tx[1]);
    const enAire = datos && datos.outputActive && /vivo|lento|caida/.test(estado);
    pone('obsETi', enAire ? reloj(Date.now() - desde) : '—');
    const fr = datos && datos.outputTotalFrames ? (100 * (datos.outputSkippedFrames || 0) / datos.outputTotalFrames) : null;
    pone('obsEFr', enAire && fr !== null ? fr.toFixed(1).replace('.0', '') + ' %' : '—', fr > 3 ? 'mal' : fr > 0.5 ? 'medio' : '');
    $('obsOffBtn').hidden = !activo();
    $('obsGo').textContent = activo() ? 'Volver a conectar' : 'Conectar';
  }
  function abrir() {
    $('obsHost').value = cfg.host && cfg.host !== '127.0.0.1' ? cfg.host : '';
    $('obsPort').value = cfg.port && Number(cfg.port) !== 4455 ? cfg.port : '';
    $('obsPass').value = cfg.pass || '';
    $('obsPass').type = 'password'; $('obsVer').textContent = 'Ver';
    $('obsSonido').checked = !!cfg.sonido;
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
    cerrarWs(); estado = 'sin'; datos = null;
    Timer.actions.setTransmision(null); compartido = '';
    mensaje('Desconectado.');
    pintar(); llenarVentana();
  });
  $('obsSonido').addEventListener('change', (e) => { cfg = { ...cfg, sonido: e.target.checked }; guardar(); if (e.target.checked) pitar(); });

  // El reloj de la píldora (y lo que comparte otra PC) se actualiza cada segundo.
  setInterval(() => { pintar(); llenarVentana(); }, 1000);
  Timer.onChange(() => { if (!activo()) pintar(); });

  conectar();
  pintar();

})();
