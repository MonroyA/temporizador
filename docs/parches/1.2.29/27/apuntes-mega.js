// Apuntes › SUBIR: manda el PDF a una carpeta de MEGA. La hoja se cambia por las carpetas de la cuenta
// y, al elegir una, el mismo botón pasa a ENVIAR.
// La conexión la hace mega.js (megajs, no oficial, licencia MIT), que se carga solo al usarlo.
// La contraseña nunca se guarda: queda la sesión (como en un navegador) en esta PC, hasta «Desconectar».
(() => {
  const $ = (id) => document.getElementById(id);
  const caja = $('apuntes'), panel = $('apMega');
  if (!panel || !window.MDApuntes) return;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);
  const KEY = 'medios-mega'; // { sesion, email, ultima, subidos: [{ id, ts }] }
  let datos = {};
  try { datos = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { datos = {}; }
  const guardar = () => { try { localStorage.setItem(KEY, JSON.stringify(datos)); } catch { /* sin almacenamiento */ } };

  let cuenta = null; // Storage de megajs con las carpetas ya leídas
  let aqui = null; // carpeta que se está viendo
  let destino = null; // carpeta elegida
  let ocupado = false; // enviando
  let creando = false; // creando una carpeta en MEGA
  let turno = 0; // descarta respuestas de algo que ya se cerró

  function cargar() {
    if (window.mega) return Promise.resolve();
    return new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = '/mega.js';
      s.onload = () => (window.mega ? ok() : mal(new Error('mega.js')));
      s.onerror = () => { s.remove(); mal(new Error('mega.js')); };
      document.head.appendChild(s);
    });
  }
  function mensaje(e, entrando) {
    const t = String((e && e.message) || e);
    if (/ENOENT|invalid credentials|EKEY/.test(t)) return entrando ? 'El correo o la contraseña no son correctos.' : 'Esa carpeta ya no está en MEGA. Cierra y vuelve a abrir.';
    if (/EMFAREQUIRED|Multi-Factor/i.test(t)) return 'Escribe el código de verificación de tu app.';
    if (entrando && /EFAILED|EEXPIRED/.test(t)) return 'El código no es correcto o ya venció. Escribe el nuevo.';
    if (/ESID/.test(t)) return 'La sesión de MEGA se cerró. Conéctala otra vez.';
    if (/ETOOMANY|ERATELIMIT/.test(t)) return 'MEGA pide esperar: hubo muchos intentos. Prueba más tarde.';
    if (/EBLOCKED/.test(t)) return 'MEGA tiene bloqueada esta cuenta. Revísala en mega.nz.';
    if (/EOVERQUOTA|EGOINGOVERQUOTA/.test(t)) return 'La cuenta de MEGA no tiene espacio.';
    if (/EACCESS|EREAD/.test(t)) return 'La cuenta no tiene permiso para guardar en esa carpeta.';
    if (/EINCOMPLETE/.test(t)) return 'Falta confirmar la cuenta desde el correo que envió MEGA.';
    if (/fetch|network/i.test(t) || !navigator.onLine) return 'No se pudo llegar a MEGA. Revisa el internet.';
    return 'MEGA no respondió bien. Prueba otra vez.';
  }

  // ---- Abrir y cerrar ----
  const abierto = () => caja.classList.contains('en-mega');
  function boton() {
    const b = $('apSubir');
    const listo = abierto() && !!destino;
    $('apSubirTxt').textContent = ocupado ? 'ENVIANDO…' : listo ? 'ENVIAR' : 'SUBIR';
    b.classList.toggle('listo', listo);
    b.disabled = ocupado || creando || (abierto() && !destino) || !!panel.querySelector('.mg-sube');
    b.title = listo ? `Enviar el PDF a «${destino.name}»` : abierto() ? 'Elige una carpeta' : 'Subir el PDF a una carpeta de MEGA';
    $('apMegaNo').disabled = ocupado || creando;
  }
  async function abrir() {
    if (MDApuntes.vacia()) { toastMsg('Escribe algo primero'); return; }
    destino = null;
    caja.classList.add('en-mega');
    panel.hidden = false;
    boton();
    if (datos.sesion) conectarGuardada(); else entrar();
  }
  function cerrar() {
    if (ocupado || creando) return;
    turno++;
    destino = null;
    caja.classList.remove('en-mega');
    panel.hidden = true;
    panel.innerHTML = '';
    boton();
  }
  const espera = (t) => { panel.innerHTML = `<div class="mg-centro"><i class="mg-gira"></i><span>${esc(t)}</span></div>`; };
  function fallo(t, otra) {
    panel.innerHTML = `<div class="mg-centro"><b>${esc(t)}</b><button class="mini" type="button" data-mg="otra">Intentar otra vez</button></div>`;
    panel.querySelector('[data-mg="otra"]').onclick = otra;
  }

  // ---- Leer las carpetas, al día ----
  // MEGA entrega una copia guardada de la lista (puede tener días) y un número, «sn». Todo lo que
  // cambió después (carpetas nuevas, movidas, renombradas o borradas) se pide aparte desde ese número
  // hasta que MEGA dice que ya no hay más. Sin esto faltan las carpetas recientes.
  async function leer(s) {
    let sn = '';
    const pedir = s.api.request;
    s.api.request = function conSn(o, cb, n) { return pedir.call(this, o, typeof cb === 'function' ? (e, r) => { if (r && r.sn) sn = r.sn; cb(e, r); } : cb, n); };
    try { await s.reload(true); } finally { s.api.request = pedir; }
    for (let vuelta = 0, fallas = 0; sn && vuelta < 2000; vuelta++) {
      const r = await fetch(`${s.api.gateway}sc?${new URLSearchParams({ sn, ssl: 1, sid: s.api.sid })}`, { method: 'POST' }).then((x) => x.json());
      const num = Array.isArray(r) ? r[0] : r;
      if (typeof num === 'number') {
        if (num === -3 && fallas++ < 6) { await new Promise((ok) => setTimeout(ok, 400 * 2 ** fallas)); continue; }
        throw new Error(num === -15 ? 'ESID' : 'EAGAIN');
      }
      if (Array.isArray(r.a)) r.a.forEach((c) => cambio(s, c));
      if (r.w || !r.sn) break; // al día
      sn = r.sn;
    }
  }
  const soltar = (f) => { if (f.parent) { const l = f.parent.children, i = l.indexOf(f); if (i >= 0) l.splice(i, 1); f.parent = null; } };
  function cambio(s, c) {
    if (c.a === 't' && c.t) {
      (c.t.f || []).forEach((n) => {
        const f = s.files[n.h];
        if (!f) { s._importFile(n); return; }
        const padre = s.files[n.p];
        if (padre && f.parent !== padre) { soltar(f); f.parent = padre; padre.children.push(f); } // movida
      });
    } else if (c.a === 'u') {
      const f = s.files[c.n];
      if (f && c.at) f.decryptAttributes(c.at); // renombrada
    } else if (c.a === 'd') {
      // Borrada; si en realidad se movió, el cambio siguiente la pone en su nuevo lugar.
      const f = s.files[c.n];
      if (f) soltar(f);
    }
  }

  // ---- La cuenta ----
  function entrar(aviso) {
    panel.innerHTML = `<form class="mg-entrar" autocomplete="off">
      <b>Conecta la cuenta de MEGA</b>
      <span>Solo la primera vez en esta PC. La contraseña no se guarda.</span>
      <input name="correo" type="email" placeholder="Correo de MEGA" autocomplete="off" spellcheck="false" required>
      <input name="clave" type="password" placeholder="Contraseña" autocomplete="off" required>
      <input name="codigo" type="text" inputmode="numeric" maxlength="6" placeholder="Código de 6 números" autocomplete="off" hidden>
      <p class="mg-mal" role="alert"></p>
      <button class="btn" type="submit">Conectar</button></form>`;
    const f = panel.querySelector('form'), mal = f.querySelector('.mg-mal');
    f.correo.value = datos.email || '';
    mal.textContent = aviso || '';
    (f.correo.value ? f.clave : f.correo).focus({ preventScroll: true });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const t = ++turno, b = f.querySelector('.btn');
      mal.textContent = '';
      b.disabled = true; b.textContent = 'Conectando…';
      try {
        await cargar();
        const s = new window.mega.Storage({ email: f.correo.value.trim(), password: f.clave.value, secondFactorCode: f.codigo.value.trim() || undefined, keepalive: false, userAgent: null, autoload: false });
        await s.ready;
        b.textContent = 'Leyendo tus carpetas…';
        await leer(s);
        if (t !== turno) { s.close().catch(() => {}); return; }
        const j = s.toJSON();
        datos.email = s.email;
        // Solo lo necesario para seguir conectado: ni la contraseña ni el código.
        datos.sesion = { key: j.key, sid: j.sid, name: j.name, user: j.user, options: { email: s.email, keepalive: false, userAgent: null } };
        guardar();
        cuenta = s;
        mostrar();
      } catch (err) {
        if (t !== turno) return;
        b.disabled = false; b.textContent = 'Conectar';
        mal.textContent = mensaje(err, true);
        if (/EMFAREQUIRED|Multi-Factor/i.test(String(err && err.message))) f.codigo.hidden = false;
        (f.codigo.hidden ? f.clave : f.codigo).select();
        (f.codigo.hidden ? f.clave : f.codigo).focus();
      }
    });
  }
  async function conectarGuardada() {
    const t = ++turno;
    espera('Abriendo tus carpetas de MEGA…');
    try {
      await cargar();
      const s = window.mega.Storage.fromJSON(JSON.parse(JSON.stringify(datos.sesion)));
      await leer(s);
      if (t !== turno) return;
      cuenta = s;
      mostrar();
    } catch (err) {
      if (t !== turno) return;
      if (/ESID/.test(String(err && err.message))) { delete datos.sesion; guardar(); entrar(mensaje(err)); } else fallo(mensaje(err), conectarGuardada);
    }
  }
  function desconectar() {
    if (!confirm('¿Desconectar la cuenta de MEGA de esta PC? Lo que ya subiste se queda en MEGA.')) return;
    if (cuenta) cuenta.close().catch(() => {});
    cuenta = null; destino = null;
    delete datos.sesion; delete datos.ultima; delete datos.subidos;
    guardar();
    boton();
    entrar();
  }

  // ---- Las carpetas ----
  const carpetas = (f) => (f.children || []).filter((x) => x.directory && x.name).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' }));
  const camino = (f) => { const l = []; for (let x = f; x && x !== cuenta.root; x = x.parent) l.unshift(x); return l; };
  const ruta = (f) => camino(f).map((x) => x.name).join(' / ');
  function mostrar() {
    // Se abre donde está la última carpeta usada, si sigue existiendo en la cuenta.
    const u = datos.ultima && cuenta.files[datos.ultima];
    aqui = u && u.parent && camino(u)[0] && camino(u)[0].parent === cuenta.root ? u.parent : cuenta.root;
    destino = null;
    pintar();
  }
  const ICO = '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  function pintar() {
    const l = carpetas(aqui), c = camino(aqui);
    panel.innerHTML = `<div class="mg-ruta"><button type="button" data-ir="${cuenta.root.nodeId}">MEGA</button>${c.map((x) => `<i>›</i><button type="button" data-ir="${x.nodeId}">${esc(x.name)}</button>`).join('')}</div>
      <div class="mg-lista">${l.map((x) => {
        const n = carpetas(x).length;
        return `<div class="mg-fila${x === destino ? ' on' : ''}" data-fila="${x.nodeId}"><button type="button" class="mg-nom" data-elige="${x.nodeId}">${ICO}<span>${esc(x.name)}</span>${x.nodeId === datos.ultima ? '<small>la última</small>' : ''}</button>${n ? `<button type="button" class="mg-ent" data-ir="${x.nodeId}" title="Ver las ${n} carpetas de adentro" aria-label="Abrir ${esc(x.name)}">${n} ›</button>` : ''}</div>`;
      }).join('') || `<div class="mg-nada">${aqui === cuenta.root ? 'La cuenta todavía no tiene carpetas. Crea la primera.' : 'No hay más carpetas aquí adentro.'}</div>`}<div class="mg-fila mg-nueva"><button type="button" class="mg-nom" data-mg="nueva" title="Se crea en ${esc(ruta(aqui) || 'MEGA')}"><svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10.5v5.5M9.2 13.3h5.6"/></svg><span>Nueva carpeta</span></button></div></div>
      <div class="mg-pie"><span class="mg-dest"></span><small>${esc(datos.email || '')}</small>${subidos().length ? '<button type="button" data-mg="subidos">Lo que subí</button>' : ''}<button type="button" data-mg="fuera">Desconectar</button></div>`;
    pie();
  }
  // ---- Lo que subí: los PDF enviados desde esta PC, para borrar uno si hubo un error ----
  // Solo esos (no los demás archivos de la cuenta) y siempre a la papelera de MEGA.
  const subidos = () => (datos.subidos || []).map((x) => ({ ...x, f: cuenta.files[x.id] }))
    .filter((x) => x.f && x.f.parent && camino(x.f)[0] && camino(x.f)[0].parent === cuenta.root).sort((a, b) => b.ts - a.ts);
  const fecha = (ts) => new Date(ts).toLocaleString('es', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  function pintarSubidos() {
    destino = null;
    const l = subidos();
    panel.innerHTML = `<div class="mg-ruta"><button type="button" data-mg="volver">‹ Carpetas</button><i>›</i><button type="button" disabled>Lo que subí</button></div>
      <div class="mg-lista mg-subidos">${l.map((x) => `<div class="mg-fila"><div class="mg-nom"><svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5"/></svg><div><b title="${esc(x.f.name)}">${esc(x.f.name)}</b><small>${esc(ruta(x.f.parent))} · ${fecha(x.ts)}</small></div></div><button type="button" class="mg-borra" data-borra="${x.id}" title="Mandar a la papelera de MEGA">Borrar</button></div>`).join('') || '<div class="mg-nada">No queda nada subido desde esta PC.</div>'}</div>
      <div class="mg-pie"><span class="mg-dest">Al borrar, el archivo va a la papelera de MEGA.</span></div>`;
    boton();
  }
  async function borrar(id) {
    const f = cuenta.files[id];
    if (!f || !f.parent) return false;
    if (!(await confirmar(f))) return false;
    creando = true;
    boton();
    try {
      await f.delete(false);
      soltar(f);
      datos.subidos = (datos.subidos || []).filter((x) => x.id !== id);
      guardar();
      toastMsg(`«${f.name}» está en la papelera de MEGA`);
      return true;
    } catch (err) {
      if (/ESID/.test(String(err && err.message))) { delete datos.sesion; guardar(); destino = null; entrar(mensaje(err)); } else toastMsg(mensaje(err).replace('Esa carpeta ya', 'Ese archivo ya').replace('guardar en esa carpeta', 'borrar ese archivo'));
      return false;
    } finally {
      creando = false;
      boton();
    }
  }
  function confirmar(f) {
    return new Promise((ok) => {
      const d = document.createElement('div');
      d.className = 'mg-pregunta';
      d.innerHTML = `<div><b>¿Borrar «${esc(f.name)}»?</b><span>de ${esc(ruta(f.parent))}</span><div class="mg-op"><button class="btn mg-rojo" type="button" data-r="1">Sí, borrarlo</button><button class="btn ghost" type="button" data-r="">No</button></div><small>Va a la papelera de MEGA; desde mega.nz se puede recuperar.</small></div>`;
      panel.appendChild(d);
      d.querySelector('.ghost').focus();
      const fin = (r) => { d.remove(); ok(!!r); };
      d.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-r]'); if (b) fin(b.dataset.r); });
      d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fin(''); } });
    });
  }
  function pie() {
    const d = panel.querySelector('.mg-dest');
    if (d) d.innerHTML = destino ? `<b>${esc(MDApuntes.archivo())}</b> → ${esc(ruta(destino))}` : 'Elige la carpeta donde va el PDF';
    panel.querySelectorAll('[data-fila]').forEach((f) => f.classList.toggle('on', !!destino && f.dataset.fila === destino.nodeId));
    boton();
  }
  function ir(id) {
    const f = cuenta.files[id];
    if (!f) return;
    aqui = f;
    destino = f === cuenta.root ? null : f; // al entrar, esa carpeta queda elegida
    pintar();
  }
  // «Nueva carpeta»: se escribe el nombre ahí mismo y queda elegida para enviar.
  function nueva() {
    const fila = panel.querySelector('.mg-nueva');
    const lugar = aqui;
    fila.innerHTML = `<form autocomplete="off"><input type="text" maxlength="80" placeholder="Nombre de la carpeta" aria-label="Nombre de la carpeta nueva" spellcheck="false"><button type="submit" class="mg-crea">Crear</button><button type="button" class="mg-x" aria-label="Cancelar" title="Cancelar">✕</button></form>`;
    fila.classList.add('escribe');
    const f = fila.firstElementChild, campo = f.querySelector('input'), crea = f.querySelector('.mg-crea');
    campo.focus({ preventScroll: true });
    fila.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    f.querySelector('.mg-x').addEventListener('click', (e) => { e.stopPropagation(); if (!creando) pintar(); });
    f.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (!creando) pintar(); } });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (creando || ocupado) return;
      const nombre = campo.value.trim().replace(/\s+/g, ' ');
      if (!nombre) { campo.focus(); return; }
      const igual = carpetas(lugar).find((x) => x.name.localeCompare(nombre, 'es', { sensitivity: 'accent' }) === 0);
      if (igual) { destino = igual; pintar(); ver(); toastMsg(`«${igual.name}» ya existe: quedó elegida`); return; }
      creando = true;
      campo.disabled = crea.disabled = true;
      crea.textContent = 'Creando…';
      boton();
      try {
        const c = await lugar.mkdir({ name: nombre });
        creando = false;
        destino = cuenta.files[c.nodeId] || c;
        pintar();
        ver();
      } catch (err) {
        creando = false;
        if (/ESID/.test(String(err && err.message))) { delete datos.sesion; guardar(); destino = null; entrar(mensaje(err)); } else {
          campo.disabled = crea.disabled = false;
          crea.textContent = 'Crear';
          campo.focus();
          toastMsg(mensaje(err).replace('guardar en esa carpeta', 'crear carpetas ahí'));
        }
      }
      boton();
    });
  }
  const ver = () => { const f = panel.querySelector('.mg-fila.on'); if (f) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || ocupado || creando) return;
    if (b.dataset.ir) ir(b.dataset.ir);
    else if (b.dataset.elige) { destino = cuenta.files[b.dataset.elige] || null; pie(); }
    else if (b.dataset.mg === 'nueva') nueva();
    else if (b.dataset.mg === 'subidos') pintarSubidos();
    else if (b.dataset.mg === 'volver') pintar();
    else if (b.dataset.borra) borrar(b.dataset.borra).then((si) => { if (si) pintarSubidos(); });
    else if (b.dataset.mg === 'fuera') desconectar();
  });
  panel.addEventListener('dblclick', (e) => { const b = e.target.closest('[data-elige]'); if (b && !ocupado && !creando) ir(b.dataset.elige); });
  panel.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') cerrar(); });

  // ---- Enviar ----
  // ¿Ya hay uno con ese nombre? «Reemplazar» manda el anterior a la papelera de MEGA (se puede recuperar).
  function preguntar(nombre) {
    return new Promise((ok) => {
      const d = document.createElement('div');
      d.className = 'mg-pregunta';
      d.innerHTML = `<div><b>Ya existe «${esc(nombre)}»</b><span>en ${esc(ruta(destino))}</span><div class="mg-op"><button class="btn" type="button" data-r="cambiar">Reemplazarlo</button><button class="btn ghost" type="button" data-r="ambos">Guardar los dos</button><button class="mini" type="button" data-r="">Cancelar</button></div><small>El anterior queda en la papelera de MEGA.</small></div>`;
      panel.appendChild(d);
      d.querySelector('button').focus();
      const fin = (r) => { d.remove(); ok(r); };
      d.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-r]'); if (b) fin(b.dataset.r); });
      d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); fin(''); } });
    });
  }
  async function enviar() {
    if (!destino || ocupado || creando) return;
    const carpeta = destino;
    let nombre = MDApuntes.archivo();
    ocupado = true;
    boton();
    let subido = false;
    try {
      const datosPdf = MDApuntes.pdf();
      const iguales = (carpeta.children || []).filter((x) => !x.directory && x.name === nombre);
      let viejos = [];
      if (iguales.length) {
        const r = await preguntar(nombre);
        if (!r) return;
        if (r === 'cambiar') viejos = iguales;
        else {
          const base = nombre.replace(/\.pdf$/i, ''), hay = new Set(carpeta.children.map((x) => x.name));
          let n = 2;
          while (hay.has(`${base} (${n}).pdf`)) n++;
          nombre = `${base} (${n}).pdf`;
        }
      }
      const barra = document.createElement('div');
      barra.className = 'mg-sube';
      barra.innerHTML = `<div><b>Enviando a ${esc(carpeta.name)}…</b><div class="pp-bar"><i style="width:8%"></i></div></div>`;
      panel.appendChild(barra);
      const nuevo = await new Promise((ok, mal) => {
        const s = carpeta.upload({ name: nombre, size: datosPdf.length }, cuenta.key.constructor.from(datosPdf));
        s.on('progress', (p) => { barra.querySelector('i').style.width = Math.max(8, Math.round((95 * p.bytesUploaded) / p.bytesTotal)) + '%'; });
        s.on('error', mal);
        s.on('complete', ok);
        s.complete.catch(mal);
      });
      subido = true;
      barra.querySelector('i').style.width = '100%';
      datos.ultima = carpeta.nodeId;
      if (nuevo && nuevo.nodeId) datos.subidos = [{ id: nuevo.nodeId, ts: Date.now() }, ...(datos.subidos || [])].slice(0, 100);
      guardar();
      // El anterior se quita solo cuando el nuevo ya está arriba.
      for (const v of viejos) await v.delete(false);
      barra.firstElementChild.innerHTML = `<i class="mg-ok">✓</i><b>Subido a ${esc(carpeta.name)}</b><span>${esc(nombre)}</span><div class="mg-op"><button class="btn" type="button" data-fin="listo">Listo</button>${nuevo && nuevo.nodeId ? '<button class="btn ghost" type="button" data-fin="borrar">Me equivoqué, borrarlo</button>' : ''}</div>`;
      ocupado = false;
      boton();
      // Se cierra solo a los 6 segundos; con el cursor encima, espera.
      let t = 0;
      const contar = () => { clearTimeout(t); t = setTimeout(() => { if (!barra.isConnected) return; if (creando || panel.querySelector('.mg-pregunta')) contar(); else cerrar(); }, 6000); };
      barra.addEventListener('pointerenter', () => clearTimeout(t));
      barra.addEventListener('pointerleave', contar);
      barra.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-fin]');
        if (!b || creando) return;
        e.stopPropagation();
        clearTimeout(t);
        if (b.dataset.fin === 'listo') { cerrar(); return; }
        if (await borrar(nuevo.nodeId)) cerrar(); else if (barra.isConnected) contar();
      });
      contar();
    } catch (err) {
      panel.querySelectorAll('.mg-sube').forEach((x) => x.remove());
      if (subido) { toastMsg('Se subió, pero no se pudo quitar el anterior'); ocupado = false; cerrar(); return; }
      if (/ESID/.test(String(err && err.message))) { delete datos.sesion; guardar(); destino = null; entrar(mensaje(err)); } else toastMsg(mensaje(err));
    } finally {
      ocupado = false;
      boton();
    }
  }
  $('apSubir').addEventListener('click', (e) => { e.currentTarget.blur(); if (abierto()) enviar(); else abrir(); });
  $('apMegaNo').addEventListener('click', cerrar);
  $('apTitulo').addEventListener('input', () => { if (abierto() && cuenta) pie(); });
  boton();
})();
