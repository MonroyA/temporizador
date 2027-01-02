// Output (estilo OBS): monitores de cada pantalla HDMI arriba; abajo Escenas, Fuentes (cámaras,
// capturas, ATEM y archivos), Controles y Audio. También «Enviar a la tablet» del apartado
// Temporizador: la tablet va aparte y nunca cambia lo que sale por HDMI.

// ---- Un solo video para todas las vistas previas de esta ventana ----
// Antes, cada cuadrito (los monitores de Output, «En vivo», Letras, Biblia…) abría y decodificaba
// su propia copia del video: con 6–8 a la vez la PC se trababa y el audio podía cortarse. Ahora la
// ventana principal tiene UNA copia (en silencio y sincronizada con el reloj) y cada vista previa
// la dibuja en su cuadrito. Si ningún cuadrito visible la pide por un momento, se pausa y se suelta.
window.videoCompartido = (() => {
  const map = new Map(); // id:take -> { v, m, last }
  setInterval(() => {
    const now = Date.now();
    for (const [k, o] of map) {
      if (now - o.last > 4000) { o.v.pause(); o.v.removeAttribute('src'); o.v.load(); o.v.remove(); map.delete(k); continue; }
      if (now - o.last > 400) { if (!o.v.paused) o.v.pause(); continue; }
      syncVideo(o.v, o.m, null);
    }
  }, 50);
  return (m) => {
    const k = m.id + ':' + m.take;
    let o = map.get(k);
    if (!o) {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, playsInline: true, preload: 'auto', disablePictureInPicture: true });
      v.setAttribute('aria-hidden', 'true');
      // En la página (casi invisible) para que el navegador lo siga decodificando con normalidad.
      v.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;opacity:0.01;pointer-events:none;z-index:-1';
      v.src = m.url;
      document.body.appendChild(v);
      o = { v, m, last: 0 };
      map.set(k, o);
    }
    o.m = m;
    o.last = Date.now();
    return o.v;
  };
})();

(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bridge = window.desktop;
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);
  const fmt = (s) => {
    s = Math.max(0, Math.floor(isFinite(s) ? s : 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  };
  const isOpen = () => !document.querySelector('[data-section="anuncios"]').hidden;

  // ---- Archivos ----
  let items = [];
  let selectedId = null;
  const durations = {}; // duración de cada video, leída de sus metadatos

  let todosArchivos = [];
  async function loadItems() {
    try { todosArchivos = (await (await fetch('/api/media', { cache: 'no-store' })).json()).items || []; items = todosArchivos.filter((it) => !it.fondo && !it.fuente); } catch { /* sin conexión */ }
    renderFiles();
  }

  const videoBadge = (id) => `▶ ${isFinite(durations[id]) && durations[id] ? fmt(durations[id]) : 'Video'}`;

  // Construye la cuadrícula de archivos (solo cuando cambia la lista, para que las miniaturas no parpadeen).
  function renderFiles() {
    renderApartados();
    const libres = items.filter((it) => !enApartado(it.id)); // los que están en un apartado se ven abajo
    $('fileCount').textContent = libres.length ? `${libres.length} archivo${libres.length === 1 ? '' : 's'}` : '';
    if (!libres.length) {
      $('fileGrid').innerHTML = `<div class="files-empty">${items.length ? 'Todos los archivos están en los apartados.' : 'Aún no hay archivos.'}</div>`;
      return;
    }
    // Orden: el que se eligió arrastrando (los archivos nuevos van primero).
    $('fileGrid').innerHTML = window.applySavedOrder(libres.slice().reverse(), (it) => it.id, 'medios-archivos-orden', true).map((it) => {
      const url = '/media/' + it.file;
      const thumb = it.audio ? '<span class="thumb aud-thumb">♪</span>' : it.kind === 'video'
        ? `<video class="thumb" src="${url}#t=1" preload="metadata" muted data-dur="${it.id}"></video>`
        : `<img class="thumb" src="${url}" loading="lazy" alt="">`;
      const badge = it.audio ? 'Audio' : it.kind === 'video' ? videoBadge(it.id) : 'Imagen';
      return `<button type="button" class="file" data-id="${it.id}" data-scene="file:${it.id}" draggable="true" title="${esc(it.name)}">` +
        `${thumb}<span class="badge">${badge}</span><span class="tally"></span><span class="fname">${esc(it.name)}</span>` +
        `<span class="del" data-del="${it.id}" title="Eliminar">✕</span></button>`;
    }).join('');
    $('fileGrid').querySelectorAll('video[data-dur]').forEach((v) => duracionDe(v));
    markFiles();
  }
  function duracionDe(v) {
    {
      const id = v.dataset.dur;
      const done = () => {
        durations[id] = v.duration;
        const badge = v.parentElement.querySelector('.badge');
        if (badge) badge.textContent = videoBadge(id);
        v.currentTime = 1;
      };
      v.addEventListener('loadedmetadata', () => {
        if (isFinite(durations[id]) && durations[id] > 0) return;
        if (isFinite(v.duration)) { done(); return; }
        // Algunos WebM grabados no indican su duración: saltar al final obliga a calcularla.
        v.addEventListener('durationchange', function fix() {
          if (!isFinite(v.duration)) return;
          v.removeEventListener('durationchange', fix);
          done();
        });
        v.currentTime = 1e7;
      }, { once: true });
    }
  }

  // ---- Apartados (abajo en Archivos): un archivo con nombre fijo (Anuncio, Mosaico…) ----
  // Las macros y los botones de Output pueden poner «el apartado Anuncio» en una salida: si cambias
  // el video del apartado, la macro usa el nuevo sin tener que editarla.
  const AP_INICIO = [{ id: 'anuncio', nombre: 'Anuncio', file: null }, { id: 'mosaico', nombre: 'Mosaico', file: null }];
  const apartados = () => (Array.isArray(Timer.state.apartados) ? Timer.state.apartados : AP_INICIO);
  const enApartado = (id) => apartados().some((a) => a.file === id);
  const guardarAp = (l) => Timer.actions.setApartados(l);
  let apSig = '';
  function tarjetaArchivo(it) {
    const url = '/media/' + it.file;
    const thumb = it.audio ? '<span class="thumb aud-thumb">♪</span>' : it.kind === 'video'
      ? `<video class="thumb" src="${url}#t=1" preload="metadata" muted data-dur="${it.id}"></video>`
      : `<img class="thumb" src="${url}" loading="lazy" alt="">`;
    const badge = it.audio ? 'Audio' : it.kind === 'video' ? videoBadge(it.id) : 'Imagen';
    return `<button type="button" class="file" data-id="${it.id}" data-scene="file:${it.id}" draggable="true" title="${esc(it.name)}">${thumb}<span class="badge">${badge}</span><span class="tally"></span><span class="fname">${esc(it.name)}</span><span class="ap-volver" data-volver title="Regresar a Archivos">↩ Archivos</span></button>`;
  }
  function renderApartados() {
    const l = apartados();
    const sig = JSON.stringify(l) + '|' + items.map((it) => it.id).join(',');
    if (sig === apSig || $('apdLista').querySelector('[contenteditable="true"]')) return;
    apSig = sig;
    $('apdLista').innerHTML = l.map((a) => {
      const it = a.file && items.find((x) => x.id === a.file);
      return `<div class="ap${it ? ' lleno' : ''}" data-ap="${esc(a.id)}"><div class="ap-cab"><i></i><span class="ap-nom" title="Doble clic para cambiar el nombre">${esc(a.nombre)}</span><button type="button" class="ap-x" data-ap-del title="Quitar este apartado" aria-label="Quitar este apartado">✕</button></div>` +
        (it ? tarjetaArchivo(it) : '<div class="ap-hueco">Arrastra aquí un archivo</div>') + '</div>';
    }).join('');
    $('apdLista').querySelectorAll('video[data-dur]').forEach((v) => duracionDe(v));
  }
  // Pone un archivo en un apartado. Si venía de otro, se intercambian; el que estaba vuelve a Archivos.
  function ponerEnApartado(apId, fileId, desdeAp) {
    const l = apartados().map((a) => ({ ...a }));
    const dest = l.find((a) => a.id === apId);
    if (!dest || dest.file === fileId) return;
    const viejo = dest.file;
    l.forEach((a) => { if (a.file === fileId) a.file = null; });
    if (desdeAp) { const o = l.find((a) => a.id === desdeAp); if (o) o.file = viejo || null; }
    dest.file = fileId;
    guardarAp(l);
    const it = items.find((x) => x.id === fileId);
    toastMsg(`«${it ? it.name : 'Archivo'}» en el apartado ${dest.nombre}`);
  }
  function regresarArchivo(apId) {
    guardarAp(apartados().map((a) => (a.id === apId ? { ...a, file: null } : a)));
  }
  Timer.onChange(() => { renderApartados(); if ($('fileGrid').dataset.ap !== JSON.stringify(apartados())) { $('fileGrid').dataset.ap = JSON.stringify(apartados()); renderFiles(); } });
  $('apdAdd').addEventListener('click', () => {
    const l = apartados().slice();
    if (l.length >= 12) { toastMsg('Máximo 12 apartados'); return; }
    l.push({ id: 'a' + Date.now().toString(36), nombre: 'Apartado ' + (l.length + 1), file: null });
    guardarAp(l);
    setTimeout(() => { const n = $('apdLista').querySelector('.ap:last-child .ap-nom'); if (n) n.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }, 80);
  });
  $('apdLista').addEventListener('click', (e) => {
    const ap = e.target.closest('[data-ap]');
    if (!ap) return;
    if (e.target.closest('[data-ap-del]')) {
      const a = apartados().find((x) => x.id === ap.dataset.ap);
      if (a && a.file && !confirm(`¿Quitar el apartado «${a.nombre}»? Su archivo vuelve a Archivos.`)) return;
      guardarAp(apartados().filter((x) => x.id !== ap.dataset.ap));
      return;
    }
    if (e.target.closest('[data-volver]')) { e.stopPropagation(); regresarArchivo(ap.dataset.ap); return; }
    const card = e.target.closest('.file');
    if (card) { select(card.dataset.id); card.blur(); }
  });
  $('apdLista').addEventListener('dblclick', (e) => {
    const nom = e.target.closest('.ap-nom');
    if (nom) {
      nom.contentEditable = 'true';
      nom.focus();
      const r = document.createRange(); r.selectNodeContents(nom); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      const fin = (ok) => {
        nom.contentEditable = 'false';
        nom.onblur = nom.onkeydown = null;
        const id = nom.closest('[data-ap]').dataset.ap;
        const t = nom.textContent.trim().slice(0, 24);
        apSig = '';
        if (ok && t) guardarAp(apartados().map((a) => (a.id === id ? { ...a, nombre: t } : a))); else renderApartados();
      };
      nom.onkeydown = (k) => { if (k.key === 'Enter') { k.preventDefault(); fin(true); } else if (k.key === 'Escape') { k.stopPropagation(); fin(false); } };
      nom.onblur = () => fin(true);
      return;
    }
    const card = e.target.closest('.file');
    if (card && !e.target.closest('[data-volver]')) { select(card.dataset.id); anuncio(); }
  });
  // Arrastrar: de Archivos a un apartado, de un apartado a otro, o de vuelta a Archivos.
  const tipos = (e) => [...e.dataTransfer.types];
  $('fileGrid').addEventListener('dragstart', (e) => {
    const b = e.target.closest('.file');
    if (b) e.dataTransfer.setData('application/x-archivo', b.dataset.id);
  });
  $('apdLista').addEventListener('dragstart', (e) => {
    const b = e.target.closest('.file');
    if (!b) return;
    e.dataTransfer.setData('application/x-escena', b.dataset.scene); // también se puede soltar en un monitor
    e.dataTransfer.setData('application/x-archivo', b.dataset.id);
    e.dataTransfer.setData('application/x-apartado', b.closest('[data-ap]').dataset.ap);
    e.dataTransfer.effectAllowed = 'copyMove';
  });
  const limpiarEncima = () => { $('apdLista').querySelectorAll('.ap.encima').forEach((x) => x.classList.remove('encima')); $('fileScroll').classList.remove('regresa'); };
  $('apdLista').addEventListener('dragover', (e) => {
    const ap = e.target.closest('[data-ap]');
    if (!ap || !tipos(e).includes('application/x-archivo')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!ap.classList.contains('encima')) { limpiarEncima(); ap.classList.add('encima'); }
  });
  $('apdLista').addEventListener('dragleave', (e) => { if (!$('apdLista').contains(e.relatedTarget)) limpiarEncima(); });
  $('apdLista').addEventListener('drop', (e) => {
    const ap = e.target.closest('[data-ap]');
    limpiarEncima();
    const id = e.dataTransfer.getData('application/x-archivo');
    if (!ap || !id) return;
    e.preventDefault();
    ponerEnApartado(ap.dataset.ap, id, e.dataTransfer.getData('application/x-apartado'));
  });
  $('fileScroll').addEventListener('dragover', (e) => {
    if (!tipos(e).includes('application/x-apartado')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    $('fileScroll').classList.add('regresa');
  });
  $('fileScroll').addEventListener('dragleave', (e) => { if (!$('fileScroll').contains(e.relatedTarget)) $('fileScroll').classList.remove('regresa'); });
  $('fileScroll').addEventListener('drop', (e) => {
    const ap = e.dataTransfer.getData('application/x-apartado');
    limpiarEncima();
    if (!ap) return;
    e.preventDefault();
    e.stopPropagation();
    regresarArchivo(ap);
  });
  document.addEventListener('dragend', limpiarEncima);

  // Marca el archivo elegido (azul). Dónde está al aire lo marcan las escenas (rojo/naranja y números).
  function markFiles() {
    const it = items.find((x) => x.id === selectedId);
    document.querySelectorAll('#fileGrid .file, #apdLista .file').forEach((el) => el.classList.toggle('sel', el.dataset.id === selectedId));
    // Video elegido: se reproduce en su propio recuadro (sin sonido), solo como referencia.
    document.querySelectorAll('#fileGrid .file video.thumb, #apdLista .file video.thumb').forEach((v) => {
      const sel = v.closest('.file').dataset.id === selectedId;
      if (sel && v.paused) { v.muted = true; v.loop = true; v.currentTime = 0; v.play().catch(() => {}); v.closest('.file').classList.add('previa'); }
      else if (!sel && !v.paused) { v.pause(); v.currentTime = 1; v.closest('.file').classList.remove('previa'); }
    });
    $('selName').textContent = it ? it.name : 'Ninguno: elige uno en Fuentes';
    renderSlots();
    renderTablet();
  }

  // ---- Subida (con barra de progreso) ----
  function uploadBlob(blob, name, extra = '') {
    return new Promise((resolve) => {
      const row = document.createElement('div');
      row.className = 'up';
      row.innerHTML = `${esc(name)}<div class="bar"><i></i></div>`;
      $('uploads').appendChild(row);
      const xhr = new XMLHttpRequest();
      // Videos que hay que convertir (MOV, 4K, HEVC…): MeDios lo hace al recibirlos y aquí se ve el avance.
      const tarea = Math.random().toString(36).slice(2, 12);
      let sondeo = null;
      xhr.open('POST', '/api/media?tarea=' + tarea + '&name=' + encodeURIComponent(name) + extra);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) row.querySelector('i').style.width = (e.loaded / e.total) * 100 + '%'; };
      xhr.upload.onload = () => {
        sondeo = setInterval(async () => {
          try {
            const t = await (await fetch('/api/media/tarea?id=' + tarea)).json();
            if (t.fase === 'convirtiendo') { row.firstChild.textContent = `${name} · convirtiendo a MP4 ${t.pct}% `; row.querySelector('i').style.width = t.pct + '%'; }
          } catch { /* sigue */ }
        }, 700);
      };
      xhr.onloadend = () => clearInterval(sondeo);
      xhr.onload = () => {
        if (xhr.status === 200) { row.remove(); resolve(JSON.parse(xhr.responseText)); }
        else { row.classList.add('err'); row.textContent = `${name}: ${xhr.responseText || 'error al subir'}`; setTimeout(() => row.remove(), 5000); resolve(null); }
      };
      xhr.onerror = () => { row.classList.add('err'); row.textContent = `${name}: sin conexión`; setTimeout(() => row.remove(), 5000); resolve(null); };
      xhr.send(blob);
    });
  }

  // Cada página de un PDF se convierte en una imagen de 1920 px de ancho.
  async function uploadPdf(file) {
    const row = document.createElement('div');
    row.className = 'up';
    row.textContent = `Leyendo ${file.name}…`;
    $('uploads').appendChild(row);
    try {
      const pdfjs = await import('/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const base = file.name.replace(/\.pdf$/i, '');
      let last = null;
      for (let n = 1; n <= pdf.numPages; n++) {
        row.textContent = `Convirtiendo ${file.name}: página ${n} de ${pdf.numPages}…`;
        const page = await pdf.getPage(n);
        const viewport = page.getViewport({ scale: 1920 / page.getViewport({ scale: 1 }).width });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        last = await uploadBlob(blob, `${base} · pág ${n}.png`) || last;
      }
      row.remove();
      return last;
    } catch {
      row.classList.add('err');
      row.textContent = `No se pudo leer ${file.name}`;
      setTimeout(() => row.remove(), 5000);
      return null;
    }
  }

  async function uploadFiles(fileList) {
    let last = null;
    for (const file of fileList) {
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') last = await uploadPdf(file) || last;
      else if (/^(image|video|audio)\//.test(file.type) || /\.(mov|m4v|mkv|avi|wmv|mts|m2ts|mxf|mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(file.name)) last = await uploadBlob(file, file.name) || last;
      else toastMsg(`«${file.name}» no es una imagen, video, audio o PDF`);
    }
    await loadItems();
    if (last) select(last.id);
  }

  $('fileInput').addEventListener('change', (e) => { uploadFiles([...e.target.files]); e.target.value = ''; });
  if ($('subirBtn')) $('subirBtn').addEventListener('click', () => $('fileInput').click());

  // Arrastrar y soltar en todo el apartado.
  let dragDepth = 0;
  const section = document.querySelector('[data-section="anuncios"]');
  section.addEventListener('dragenter', (e) => {
    e.preventDefault();
    if (![...e.dataTransfer.types].includes('Files')) return; // arrastrar una escena no es subir un archivo
    dragDepth++;
    $('dropOverlay').classList.add('on');
  });
  section.addEventListener('dragleave', (e) => {
    if ([...e.dataTransfer.types].includes('Files') && --dragDepth <= 0) { dragDepth = 0; $('dropOverlay').classList.remove('on'); }
  });
  section.addEventListener('dragover', (e) => e.preventDefault());
  section.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    $('dropOverlay').classList.remove('on');
    if (e.dataTransfer.files.length) uploadFiles([...e.dataTransfer.files]);
  });
  // Fuera del apartado, soltar un archivo no debe abrirlo en la ventana.
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => e.preventDefault());

  $('fileGrid').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const it = items.find((x) => x.id === del.dataset.del);
      if (!it) return;
      const onTablet = !!liveMedia() && liveMedia().id === it.id;
      const onSlots = slotsOf(Timer.state).map((x, i) => (x.source === 'media' && x.media && x.media.id === it.id ? i : -1)).filter((i) => i >= 0);
      const isLive = onTablet || onSlots.length > 0;
      if (!confirm(isLive ? `«${it.name}» está al aire. ¿Quitarlo y eliminarlo?` : `¿Eliminar «${it.name}»?`)) return;
      // Si está al aire, primero se quita: la tablet vuelve al temporizador y las salidas quedan sin señal.
      if (onTablet) Timer.actions.setScreen({ mode: 'timer', media: null });
      if (onSlots.length) Timer.actions.setSlots(Object.fromEntries(onSlots.map((i) => [i, { source: i === FONDO ? '' : 'none', media: null }])));
      try {
        const res = await fetch('/api/media/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: it.id }) });
        todosArchivos = (await res.json()).items || [];
        items = todosArchivos.filter((x) => !x.fondo && !x.fuente); // los fondos de Letras no van en Archivos
      } catch { toastMsg('No se pudo eliminar'); }
      if (selectedId === it.id) select(null);
      renderFiles();
      return;
    }
    const card = e.target.closest('[data-id]');
    // Un clic elige el archivo; doble clic lo manda a las salidas marcadas en Controles.
    if (card) { select(card.dataset.id); card.blur(); }
  });
  $('fileGrid').addEventListener('dblclick', (e) => {
    const card = e.target.closest('[data-id]');
    // Doble clic: el archivo va a las salidas marcadas (recordando lo que tenían, para «Quitar»).
    if (card && !e.target.closest('[data-del]')) { select(card.dataset.id); anuncio(); }
  });

  // ---- Clic derecho en un archivo: «Enviar a las salidas» y «Opciones avanzadas…» ----
  // Las opciones de cada archivo (ajuste, repetir, dónde empieza) se guardan en esta PC.
  const OPC_KEY = 'medios-archivo-opciones';
  function opcionesDe(id) { try { return (JSON.parse(localStorage.getItem(OPC_KEY) || '{}'))[id] || {}; } catch { return {}; } }
  function guardarOpciones(id, op) {
    let todo = {};
    try { todo = JSON.parse(localStorage.getItem(OPC_KEY) || '{}'); } catch { /* vacío */ }
    if (op) todo[id] = op; else delete todo[id];
    localStorage.setItem(OPC_KEY, JSON.stringify(todo));
  }
  // Cómo sale un archivo, por donde se mande (doble clic, arrastrar, un botón, una macro, un apartado).
  const comoSale = (id) => { const op = opcionesDe(id); return { fit: op.fit || 'contain', loop: !!op.loop }; };
  // Cambia el bucle de un video al aire. Si todavía espera para arrancar, no se le mueve el inicio.
  const conBucle = (m, loop) => ({ loop, ...(m.espera || Timer.now() < (Number(m.startedAt) || 0) ? {} : { offset: livePos(m), startedAt: Timer.now() }) });
  // Botón de bucle (Controles y cada salida): cambia el video al aire y queda guardado en el archivo,
  // así la próxima vez (p. ej. al activar la macro) sale igual.
  function cambiarBucle(m) {
    const loop = !m.loop;
    patchTake(m.take, conBucle(m, loop));
    if (items.some((x) => x.id === m.id)) guardarOpciones(m.id, { ...opcionesDe(m.id), loop });
    toastMsg(loop ? `«${m.name}» se repite` : `«${m.name}» ya no se repite`);
  }
  // Las opciones guardadas se aplican también a lo que ya está al aire (el Fondo siempre llena y repite).
  function opcionesAlAire(id) {
    const { fit, loop } = comoSale(id);
    const cambios = {};
    slotsOf(Timer.state).forEach((x, i) => {
      const m = x && x.source === 'media' && x.media;
      if (!m || m.id !== id || i === FONDO || (m.fit === fit && !!m.loop === loop)) return;
      cambios[i] = { media: { ...m, fit, ...(esVideo(m) && !!m.loop !== loop ? conBucle(m, loop) : {}) } };
    });
    if (Object.keys(cambios).length) Timer.actions.setSlots(cambios);
  }
  const fileMenu = $('fileMenu');
  let menuId = null;
  const cerrarMenuArchivo = () => { fileMenu.hidden = true; menuId = null; };
  ['fileGrid', 'apdLista'].forEach((lista) => $(lista).addEventListener('contextmenu', (e) => {
    const card = e.target.closest('.file[data-id]');
    if (!card) return;
    e.preventDefault();
    menuId = card.dataset.id;
    select(menuId);
    fileMenu.hidden = false;
    const w = fileMenu.offsetWidth, h = fileMenu.offsetHeight;
    fileMenu.style.left = Math.min(e.clientX, innerWidth - w - 8) + 'px';
    fileMenu.style.top = Math.min(e.clientY, innerHeight - h - 8) + 'px';
    fileMenu.querySelector('button').focus();
  }));
  document.addEventListener('pointerdown', (e) => { if (!fileMenu.hidden && !fileMenu.contains(e.target)) cerrarMenuArchivo(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !fileMenu.hidden) cerrarMenuArchivo(); });
  window.addEventListener('blur', () => { if (!fileMenu.hidden) cerrarMenuArchivo(); });
  fileMenu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fm]');
    if (!b) return;
    const id = menuId;
    cerrarMenuArchivo();
    if (b.dataset.fm === 'enviar') { select(id); anuncio(); } else abrirAvanzadas(id);
  });

  let adv = null; // { id, it, archivo, ctx }
  function abrirAvanzadas(id) {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    const op = opcionesDe(id);
    const conTiempo = it.kind === 'video' || !!it.audio;
    adv = { id, it, archivo: null };
    $('advTitle').textContent = `Opciones avanzadas de «${it.name}»`;
    $('advModal').classList.toggle('solo-imagen', !conTiempo);
    $('advFile').value = it.name;
    $('advFit').value = op.fit || 'contain';
    $('advLoop').checked = !!op.loop;
    const db = ((Timer.state.audioFuentes || {})['file:' + id] || {}).db || 0;
    $('advVol').value = db; $('advVolV').textContent = `${Number(db).toFixed(1)} dB`;
    $('advErr').textContent = '';
    previaAvanzada('/media/' + it.file, it.kind === 'video' ? 'video' : it.audio ? 'audio' : 'imagen');
    $('advModal').classList.add('open');
  }
  // Medidor de la vista previa: el sonido no sale por los parlantes, solo se mide, con el volumen
  // elegido aplicado. Rojo y «Satura» cuando llega al límite (0 dB).
  function pararMedidorAvanzado() {
    if (adv && adv.ctx) { try { adv.ctx.close(); } catch { /* ya */ } adv.ctx = null; }
    $('advMeter').style.setProperty('--n', '0'); $('advMeter').style.setProperty('--p', '0');
    $('advClip').classList.remove('on');
  }
  function medidorAvanzado(m) {
    pararMedidorAvanzado();
    if (!adv) return;
    const ctx = new AudioContext();
    const an = ctx.createAnalyser(); an.fftSize = 1024;
    try { ctx.createMediaElementSource(m).connect(an); } catch { ctx.close(); return; }
    adv.ctx = ctx;
    m.addEventListener('play', () => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); });
    const datos = new Float32Array(an.fftSize);
    let nivel = 0, pico = 0, picoAt = 0, clipAt = 0;
    const dibujar = () => {
      if (!adv || adv.ctx !== ctx) return;
      requestAnimationFrame(dibujar);
      an.getFloatTimeDomainData(datos);
      let max = 0; for (let i = 0; i < datos.length; i++) { const v = Math.abs(datos[i]); if (v > max) max = v; }
      const db = (max > 0 ? 20 * Math.log10(max) : -100) + Number($('advVol').value);
      const k = Math.max(0, Math.min(1, (db + 60) / 60));
      nivel = k > nivel ? k : nivel * 0.9 + k * 0.1;
      const ahora = performance.now();
      if (k >= pico || ahora - picoAt > 1200) { pico = Math.max(k, pico * 0.97); if (k >= pico) picoAt = ahora; }
      if (db >= -0.5) clipAt = ahora; // satura: se queda encendido un momento para que se vea
      $('advMeter').style.setProperty('--n', nivel.toFixed(3));
      $('advMeter').style.setProperty('--p', pico.toFixed(3));
      $('advClip').classList.toggle('on', ahora - clipAt < 1500);
    };
    dibujar();
  }
  function previaAvanzada(url, tipo) {
    const p = $('advPrev');
    pararMedidorAvanzado();
    p.querySelectorAll('video, audio').forEach((m) => { m.pause(); m.removeAttribute('src'); m.load(); });
    if (tipo === 'imagen') { p.innerHTML = `<img src="${esc(url)}" alt="">`; return; }
    const ctl = 'controls controlslist="nodownload nofullscreen noremoteplayback noplaybackrate" disablepictureinpicture preload="metadata"';
    p.innerHTML = tipo === 'video' ? `<video src="${esc(url)}" ${ctl}></video>` : `<audio src="${esc(url)}" ${ctl}></audio>`;
    const m = p.querySelector('video, audio');
    m.loop = $('advLoop').checked;
    medidorAvanzado(m);
  }
  function cerrarAvanzadas() {
    pararMedidorAvanzado();
    $('advPrev').querySelectorAll('video, audio').forEach((m) => { m.pause(); m.removeAttribute('src'); m.load(); });
    $('advPrev').innerHTML = '';
    adv = null;
    $('advModal').classList.remove('open');
  }
  $('advLoop').addEventListener('change', () => { const m = $('advPrev').querySelector('video, audio'); if (m) m.loop = $('advLoop').checked; });
  $('advVol').addEventListener('input', () => { $('advVolV').textContent = `${Number($('advVol').value).toFixed(1)} dB`; });
  $('advBrowse').addEventListener('click', () => {
    if (!adv) return;
    $('advInput').accept = adv.it.kind === 'video' ? 'video/*,.mov,.m4v,.mkv,.avi,.wmv,.mts,.m2ts,.mxf' : adv.it.audio ? 'audio/*' : 'image/*';
    $('advInput').value = '';
    $('advInput').click();
  });
  $('advInput').addEventListener('change', () => {
    const f = $('advInput').files && $('advInput').files[0];
    if (!f || !adv) return;
    adv.archivo = f;
    $('advFile').value = f.name;
    const tipo = /^video\//.test(f.type) || /\.(mov|m4v|mkv|avi|wmv|mts|m2ts|mxf)$/i.test(f.name) ? 'video' : /^audio\//.test(f.type) ? 'audio' : 'imagen';
    $('advModal').classList.toggle('solo-imagen', tipo === 'imagen');
    if (adv.urlLocal) URL.revokeObjectURL(adv.urlLocal);
    adv.urlLocal = URL.createObjectURL(f);
    previaAvanzada(adv.urlLocal, tipo);
  });
  $('advCancel').addEventListener('click', cerrarAvanzadas);
  $('advModal').addEventListener('click', (e) => { if (e.target === $('advModal')) cerrarAvanzadas(); });
  $('advOk').addEventListener('click', async () => {
    if (!adv) return;
    let id = adv.id;
    const viejo = adv.it;
    // «Examinar…»: el archivo nuevo toma el lugar del anterior (que se borra si no está al aire).
    if (adv.archivo) {
      $('advOk').disabled = true; $('advOk').textContent = 'Subiendo…';
      const nuevo = await uploadBlob(adv.archivo, adv.archivo.name);
      $('advOk').disabled = false; $('advOk').textContent = 'Aceptar';
      if (!nuevo) { $('advErr').textContent = 'No se pudo subir el archivo.'; return; }
      id = nuevo.id;
      // Si estaba en un apartado, el nuevo toma su lugar ahí (la macro sigue usando ese apartado).
      if (enApartado(viejo.id)) guardarAp(apartados().map((a) => (a.file === viejo.id ? { ...a, file: id } : a)));
      const alAire = slotsOf(Timer.state).some((x) => x.source === 'media' && x.media && x.media.id === viejo.id) || (liveMedia() && liveMedia().id === viejo.id);
      if (!alAire) {
        try { await fetch('/api/media/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: viejo.id }) }); } catch { /* queda el anterior */ }
        guardarOpciones(viejo.id, null);
      } else toastMsg(`«${viejo.name}» sigue al aire: se quedó en la lista`);
      await loadItems();
    }
    guardarOpciones(id, { fit: $('advFit').value, loop: $('advLoop').checked });
    opcionesAlAire(id);
    const db = Number($('advVol').value);
    const antes = ((Timer.state.audioFuentes || {})['file:' + id] || {}).db || 0;
    if (db !== antes) Timer.actions.setAudioFuente('file:' + id, { db });
    cerrarAvanzadas();
    select(id);
    toastMsg('Opciones guardadas');
  });

  // ---- Archivo elegido ----
  function select(id) {
    selectedId = items.some((x) => x.id === id) ? id : null;
    markFiles();
    if (selectedId && window.medirFuente) window.medirFuente('file:' + selectedId);
    else if (!selectedId && window.soltarArchivoMedido) window.soltarArchivoMedido();
  }
  // Tocar cualquier otra parte de MeDios (fuera de Archivos y de Controles, que trabajan con el
  // archivo elegido) lo deja de elegir: la vista previa del video se detiene.
  document.addEventListener('pointerdown', (e) => {
    if (!selectedId || e.button > 0) return;
    if (e.target.closest('#fileGrid, #apdLista .file, .dock-ctl, .modal, #addMenu, #fileMenu, .toast, .tr-card')) return;
    select(null);
  }, true);

  // ---- Enviar a pantalla y control en vivo ----
  function liveMedia() {
    const scr = Timer.state.screen || {};
    return scr.mode === 'media' && scr.media && scr.media.url ? scr.media : null;
  }

  // Prepara un archivo para mostrarlo (en el programa principal o en una salida).
  function newTake(it, opts = {}) {
    // Video nuevo: espera en el primer cuadro hasta que las salidas lo tengan cargado y arrancan
    // juntas desde el inicio (ver esperarArranque en common.js).
    const espera = it.kind === 'video' && opts.aLaPar !== false;
    const take = Date.now();
    if (espera) {
      esperarArranque(take, (faltan) => {
        const enUso = slotsOf(Timer.state).some((x) => x.media && x.media.take === take && x.media.espera) || ((liveMedia() || {}).take === take && liveMedia().espera);
        if (!enUso) return;
        // Una TV o PC de la red recibe el «ya» un poco después: se le da más margen.
        patchTake(take, { espera: false, startedAt: Timer.now() + (remotaCon(take) ? 900 : PLAY_LEAD_MS * 2) });
        if (faltan.length) {
          const nombres = faltan.map((id) => { const i = slotIndexFor(Timer.state, id); return SLOT_NAMES[i] || 'una salida'; });
          try { if (bridge && bridge.registro) bridge.registro(`Video «${it.name}»: arrancó sin esperar a ${nombres.join(', ')} (no terminó de cargar a tiempo)`); } catch { /* sin registro */ }
        }
      }, () => salidasCon(take));
    }
    return {
      id: it.id, take, url: '/media/' + it.file, kind: it.kind, name: it.name,
      fit: opts.fit || 'contain', loop: !!opts.loop, playing: it.kind === 'video',
      // Algunos videos (p. ej. WebM grabados) no indican su duración: entonces se deja en 0.
      startedAt: Timer.now() + (espera ? ARRANQUE_MAX : PLAY_LEAD_MS), offset: opts.offset || 0, duration: isFinite(durations[it.id]) ? durations[it.id] : 0,
      ...(espera ? { espera: true } : {}),
    };
  }
  // Pantallas de este PC abiertas que muestran ese video ahora (las que avisan cuando lo tienen listo).
  // También las que lo muestran dentro de una escena del Estudio (una capa de ese archivo, p. ej. la
  // del apartado «Anuncio»): esa capa va junto con el video de las salidas y antes no se la esperaba,
  // así que arrancaba tarde y tardaba en alcanzar a las demás.
  function salidasCon(take) {
    const m0 = slotsOf(Timer.state).map((x) => (x && x.source === 'media' ? x.media : null)).find((m) => m && m.take === take);
    const archivo = m0 && m0.id;
    // Las PCs de la red (Letras remoto) conectadas y con su HDMI encendido también se esperan: avisan
    // por el servidor cuando lo tienen cargado. (Una apagada no se espera: no retrasa el arranque.)
    const red = slotsOf(Timer.state).map((x) => String((x && x.dest) || '')).filter((k) => k.startsWith('pc:')
      && netPcs.some((d) => 'pc:' + d.id === k && d.online && d.pantalla));
    return [...(lastDisplays || []).filter((d) => d && (d.open || d.selected)).map((d) => String(d.id)), ...red].filter((id) => {
      const e = effectiveScreen(Timer.state, id);
      if (!e) return false;
      if (e.mode === 'media') return !!(e.media && e.media.take === take);
      return !!archivo && e.mode === 'comp' && !!e.comp && Array.isArray(e.comp.layers)
        && e.comp.layers.some((l) => l && l.kind === 'file' && !l.hidden && l.media && l.media.id === archivo);
    });
  }
  // ¿Lo muestra también una TV o una PC de la red?
  const remotaCon = (take) => slotsOf(Timer.state).some((x, i) => /^(tv|pc):/.test(String(x.dest || '')) && ((effectiveScreen(Timer.state, 'slot:' + i).media || {}).take === take));
  // Lo que se envía: el archivo elegido, con sus «Opciones avanzadas» (ajuste y repetir).
  function takeSelected() {
    const it = items.find((x) => x.id === selectedId);
    return it ? newTake(it, comoSale(it.id)) : null;
  }

  // A dónde van los archivos (Controles): las salidas marcadas. Sin elegir, Pantalla 1 y 2.
  // El doble clic en un archivo (o Enter) y la Imagen Web los mandan ahí, a la vez (sincronizados).
  const fileDests = () => {
    const outs = outputSlots(Timer.state);
    const d = Array.isArray(Timer.state.fileDests) ? Timer.state.fileDests.filter((i) => outs.includes(i)) : [1, 2];
    return d.length ? d : [outs[0]];
  };
  const destNames = (list) => (list.length <= 1 ? SLOT_NAMES[list[0]] : list.slice(0, -1).map((i) => SLOT_NAMES[i]).join(', ') + ' y ' + SLOT_NAMES[list[list.length - 1]]);
  // «Presentar con MeDios» (presentar.js) usa los mismos destinos que los archivos.
  window.MDArchivos = { fileDests, destNames, recargar: loadItems };
  function renderFileDests() {
    const sel = new Set(fileDests());
    const html = '<span class="lbl">Los archivos van a:</span>' + outputSlots(Timer.state).map((i) => `<button type="button" data-fdest="${i}" class="${sel.has(i) ? 'on' : ''}">${esc(SLOT_NAMES[i])}</button>`).join('');
    if ($('fileDests').dataset.html !== html) { $('fileDests').innerHTML = html; $('fileDests').dataset.html = html; }
  }
  $('fileDests').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fdest]');
    if (!b) return;
    const i = Number(b.dataset.fdest);
    const cur = fileDests();
    const next = cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i].sort((a, z) => outputSlots(Timer.state).indexOf(a) - outputSlots(Timer.state).indexOf(z));
    if (!next.length) { toastMsg('Deja marcada al menos una salida'); return; }
    Timer.actions.setFileDests(next);
    b.blur();
  });
  // Doble clic en un archivo (o Enter): va a las salidas marcadas a la vez y recuerda lo que
  // tenían, para «Quitar archivo de las pantallas». La tablet no se toca (va desde Temporizador).
  function anuncio() {
    const media = takeSelected();
    if (!media) { toastMsg('Primero elige un archivo en Fuentes'); return; }
    const linked = fileDests().filter((i) => linkedTo(Timer.state, i) != null);
    Timer.actions.anuncio(fileDests(), media);
    toastMsg(`${media.name} → ${destNames(fileDests())}${linked.length ? ` (ojo: ${destNames(linked)} está unida a otra salida 🔗)` : ''}`);
  }
  // Un video puesto en una salida lleva el sonido (solo una salida suena a la vez, así no se
  // duplica). El Fondo nunca suena.
  // Con «Referencia del audio: Automática»; si se eligió una pantalla fija, no se cambia.
  const audioAuto = () => (Timer.state.audioRef || 'auto') === 'auto';
  function sonidoEn(i, it) {
    if (audioAuto() && it && it.kind === 'video' && i !== FONDO) Timer.actions.setAudioFrom('slot' + i);
  }
  // Automática: si la pantalla que lleva el audio deja de mostrar un video y otra sí lo muestra,
  // el audio pasa a esa otra (no se corta). Solo con el sonido por la PC.
  Timer.onChange((s) => {
    // Referencia fija: el sonido sale SIEMPRE de esa pantalla (si quedó en otra, se corrige).
    if (s.audioRef && s.audioRef !== 'auto') { if (s.audioFrom !== s.audioRef) Timer.actions.setAudioFrom(s.audioRef); return; }
    const a = (s.screen && s.screen.audio) || {};
    if ((a.target || 'pc') !== 'pc') return;
    const slots = slotsOf(s);
    const conVideo = (i) => { const x = slots[i]; return !!x && x.source === 'media' && esVideo(x.media); };
    const cur = s.audioFrom || 'main';
    if (cur.startsWith('slot') && conVideo(Number(cur.slice(4)))) return;
    const otra = outputSlots(s).find(conVideo);
    if (otra != null && 'slot' + otra !== cur) Timer.actions.setAudioFrom('slot' + otra);
  });
  // Selector «Referencia del audio» (Controles › Audio).
  function renderAudioRef() {
    const s = Timer.state;
    const opts = [['auto', 'Automática: la pantalla que muestra el video'], ...outputSlots(s).map((i) => ['slot' + i, SLOT_NAMES[i]]), ['main', 'Tablet']];
    const sel = $('audioRef');
    if (!sel || document.activeElement === sel) return;
    setOptions(sel, opts, s.audioRef && s.audioRef !== 'auto' ? s.audioRef : 'auto');
  }
  $('audioRef').addEventListener('change', (e) => {
    Timer.actions.setAudioRef(e.target.value);
    toastMsg(e.target.value === 'auto' ? 'Audio automático: lo toma la pantalla que muestra el video' : `El audio sale del video de ${e.target.selectedOptions[0].textContent}`);
    e.target.blur();
  });
  Timer.onChange(() => { try { renderAudioRef(); } catch { /* aún cargando */ } });
  // 🔈 de una salida: la vuelve la referencia fija del audio (tocarla otra vez regresa a Automática).
  const audioManual = (key) => Timer.actions.setAudioRef((Timer.state.audioRef || 'auto') === key ? 'auto' : key);
  function quitarAnuncio() {
    if (!Timer.state.anuncioPrev) { toastMsg('No hay ningún archivo puesto'); return; }
    Timer.actions.quitarAnuncio();
    toastMsg('Listo: las salidas volvieron a como estaban');
  }
  $('quitarBtn').addEventListener('click', quitarAnuncio);
  Timer.onChange((s) => { $('quitarBtn').disabled = !s.anuncioPrev; });

  function patchLive(patch) {
    const m = liveMedia();
    if (m) Timer.actions.setScreen({ media: { ...m, ...patch } });
  }
  // Cambia un video en todas las salidas que lo muestran: un ANUNCIO sigue sincronizado.
  // Cambia el video en todas las salidas que lo muestran: las de la misma toma y también las que
  // tienen el mismo video puesto aparte (otra toma), para que pausa, tiempo y repetir vayan juntos.
  function patchTake(take, patch) {
    const updates = {};
    const slots = slotsOf(Timer.state);
    const ref = slots.find((x) => x.source === 'media' && x.media && x.media.take === take);
    const mismo = (m) => m.take === take || (ref && esVideo(ref.media) && esVideo(m) && m.id === ref.media.id);
    slots.forEach((x, i) => {
      if (x.source === 'media' && x.media && mismo(x.media)) updates[i] = { media: { ...x.media, ...patch } };
    });
    if (Object.keys(updates).length) Timer.actions.setSlots(updates);
    const m = liveMedia();
    if (m && m.take === take) patchLive(patch);
  }
  // Video al aire que manejan los controles: el de la salida elegida o el de otra salida HDMI.
  function airVideo() {
    const slots = slotsOf(Timer.state);
    const isVideo = (x) => x.source === 'media' && esVideo(x.media);
    if (isVideo(slots[selSlot])) return slots[selSlot].media;
    const other = outputSlots(Timer.state).map((i) => slots[i]).find(isVideo);
    return other ? other.media : null;
  }
  function toggleAir() {
    const m = airVideo();
    if (!m) return;
    if (m.playing) patchTake(m.take, { playing: false, offset: livePos(m) });
    else {
      const ended = m.duration && !m.loop && livePos(m) >= m.duration - 0.1;
      patchTake(m.take, { playing: true, startedAt: Timer.now() + PLAY_LEAD_MS, offset: ended ? 0 : livePos(m) });
    }
  }
  // Primera salida con ese video: de ella sale el sonido cuando se activa aquí.
  const airSlot = (m) => slotsOf(Timer.state).findIndex((x) => x.source === 'media' && x.media && x.media.take === m.take);
  $('airPlay').addEventListener('click', toggleAir);
  $('airRestart').addEventListener('click', () => { const m = airVideo(); if (m) patchTake(m.take, { playing: true, startedAt: Timer.now() + PLAY_LEAD_MS, offset: 0 }); });
  // Atrás / adelante 10 s (sigue sonando o en pausa, como estaba).
  const saltarAir = (s) => {
    const m = airVideo();
    if (!m) return;
    let p = livePos(m) + s;
    if (m.duration) p = Math.min(p, m.duration - 0.05);
    patchTake(m.take, { offset: Math.max(0, p), startedAt: Timer.now() });
  };
  $('airBack').addEventListener('click', () => saltarAir(-10));
  $('airFwd').addEventListener('click', () => saltarAir(10));
  $('airLoop').addEventListener('click', () => { const m = airVideo(); if (m) cambiarBucle(m); });
  $('airSound').addEventListener('click', () => {
    const m = airVideo();
    if (!m) return;
    if (airSlot(m) >= 0) audioManual('slot' + airSlot(m));
  });
  $('airScrub').addEventListener('input', (e) => {
    const m = airVideo();
    if (m && m.duration) patchTake(m.take, { offset: (e.target.value / 1000) * m.duration, startedAt: Timer.now() });
  });
  function livePos(m) {
    let p = mediaPosition(m);
    if (m.duration) p = m.loop ? p % m.duration : Math.min(p, m.duration);
    return p;
  }
  function togglePlay() {
    const m = liveMedia();
    if (!m || m.kind !== 'video') return;
    if (m.playing) patchLive({ playing: false, offset: livePos(m) });
    else {
      const ended = m.duration && !m.loop && livePos(m) >= m.duration - 0.1;
      patchLive({ playing: true, startedAt: Timer.now(), offset: ended ? 0 : livePos(m) });
    }
  }
  $('livePlay').addEventListener('click', togglePlay);
  $('liveRestart').addEventListener('click', () => patchLive({ playing: true, startedAt: Timer.now(), offset: 0 }));
  $('liveScrub').addEventListener('input', (e) => {
    const m = liveMedia();
    if (m && m.duration) patchLive({ offset: (e.target.value / 1000) * m.duration, startedAt: Timer.now() });
  });


  // ---- Salidas de video (pantallas / HDMI) ----
  const ICON_SCREEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>';
  const ICON_TABLET = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M11 18h2"/></svg>';

  function renderOutputs(list) {
    const tabletUrl = Timer.urls[0] ? Timer.urls[0] + '/pantalla' : 'Conecta el PC a una red Wi-Fi';
    const rows = (list || []).map((d) =>
      `<div class="out"><div class="ico">${ICON_SCREEN}</div><div class="info"><b>${esc(d.label)}</b>` +
      `<small><span class="tag ${d.primary ? 'main' : ''}">${d.primary ? 'Principal' : 'HDMI'}</span>` +
      `${d.width}×${d.height}${d.open ? ' · enviando' : ''}</small></div>` +
      `<label class="switch"><input type="checkbox" data-display="${d.id}" ${d.selected ? 'checked' : ''}><span></span></label></div>`
    ).join('');
    // (Ya no hay tablet: solo las pantallas HDMI.)
    void tabletUrl;
    $('outs').innerHTML = rows || '<div class="hint-sm">No se detectan pantallas HDMI.</div>';
    const external = (list || []).filter((d) => !d.primary);
    const primarySel = (list || []).some((d) => d.primary && d.selected);
    $('outsHint').textContent = !bridge ? 'Las salidas HDMI solo se controlan desde la app de escritorio.'
      : primarySel ? 'La pantalla principal quedará cubierta. Pulsa Esc en ella para cerrar la salida.'
      : external.length ? 'Activa la pantalla HDMI para mandarle la señal a pantalla completa.'
      : 'No se detecta ninguna pantalla HDMI. Conéctala y aparecerá aquí automáticamente. Si ya está conectada, pulsa Windows + P y elige «Extender» (en «Duplicar» no aparece).';
  }
  $('outs').addEventListener('change', (e) => {
    const input = e.target.closest('[data-display]');
    if (input && bridge) bridge.setOutput(input.dataset.display, input.checked);
  });
  // ¿Windows está duplicando la TV? (conectada pero no aparece como pantalla aparte)
  let dupBusy = false;
  async function checkDuplicate() {
    if (!bridge || !bridge.displayCheck || dupBusy) return;
    dupBusy = true;
    let r = null;
    try { r = await bridge.displayCheck(); } catch { r = null; }
    dupBusy = false;
    const show = !!(r && r.duplicate);
    document.querySelectorAll('[data-dupwarn]').forEach((el) => { el.hidden = !show; });
    if (show) {
      const names = (r.names || []).filter(Boolean).join(', ');
      document.querySelectorAll('[data-dupnames]').forEach((el) => { el.innerHTML = names ? `<small>Conectadas: ${esc(names)}.</small>` : ''; });
    }
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-dupfix]');
    if (!b || !bridge) return;
    b.disabled = true;
    const ok = await bridge.displayExtend();
    b.disabled = false;
    toastMsg(ok ? 'Pantallas en «Extender»: la TV aparecerá en unos segundos en la lista de cada salida' : 'No se pudo cambiar. Pulsa Windows + P y elige «Extender».');
    setTimeout(checkDuplicate, 3500);
  });
  setInterval(checkDuplicate, 8000);
  setTimeout(checkDuplicate, 2000);

  let lastDisplays = [];
  // TV detectadas en la red que se pueden usar como salida (las LG webOS se abren solas).
  let netTvs = [];
  const tvSig = () => netTvs.map((d) => d.ip + d.name).join('|');
  function setNetTvs(list) {
    const before = tvSig();
    netTvs = (list || []).filter((d) => d.type === 'tv' && d.online && /\blg\b|webos/i.test(`${d.name} ${d.brand} ${d.model}`));
    if (tvSig() !== before) renderSlots();
  }
  if (bridge && bridge.netScan) {
    bridge.netScan().then(setNetTvs);
    bridge.onNetDevices(setNetTvs);
  }
  // PCs con «Letras remoto» que ofrecen su HDMI como salida (p. ej. la PC Laptop que va al ATEM).
  let netPcs = [];
  const pcSig = () => netPcs.map((d) => d.id + d.nombre + d.online + d.pantalla).join('|');
  async function loadPcs() {
    try {
      const before = pcSig();
      netPcs = ((await (await fetch('/api/remotos', { cache: 'no-store' })).json()).list || []);
      if (pcSig() !== before) renderSlots();
    } catch { /* sin servidor */ }
  }
  if (bridge) { loadPcs(); setInterval(loadPcs, 4000); }
  if (bridge) {
    bridge.displays().then((l) => { lastDisplays = l; renderOutputs(l); renderSlots(); });
    bridge.onDisplays((l) => { lastDisplays = l; renderOutputs(l); renderSlots(); setTimeout(checkDuplicate, 1500); });
  } else {
    renderOutputs([]);
  }

  // ---- Audio ----
  let audioDevs = [];
  async function loadAudioDevices() {
    let devices = [];
    try { devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput'); } catch { /* sin acceso */ }
    audioDevs = devices;
    const a = (Timer.state.screen && Timer.state.screen.audio) || {};
    const current = (a.target || 'pc') === 'pc' ? 'pc:' + (a.deviceId || 'default') : a.target;
    // Nombres más claros: «Default - X» → «Predeterminada: X», y se marca el audio de las tarjetas gráficas (HDMI).
    const nice = (label, i) => {
      let t = (label || `Salida de audio ${i + 1}`).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '');
      t = t.replace(/^Default - /, 'Predeterminada: ').replace(/^Communications - /, 'Comunicaciones: ');
      if (/NVIDIA High Definition|AMD High Definition|Intel\(R\) Display|HDMI|DisplayPort/i.test(t)) t += ' · HDMI';
      return t;
    };
    const opts = devices.length
      ? devices.filter((d) => d.deviceId !== 'communications').map((d, i) => [`pc:${d.deviceId}`, `Este PC · ${nice(d.label, i)}`])
      : [['pc:default', 'Este PC · Salida predeterminada']];
    opts.push(['tablet', 'Altavoz de la tablet'], ['none', 'Sin audio']);
    $('audioSel').innerHTML = opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    // El teléfono (pestaña Videos del control) puede elegir entre estas mismas salidas.
    if (bridge) Timer.actions.setAudioSalidas(devices.filter((d) => d.deviceId !== 'communications').map((d, i) => ({ id: d.deviceId, label: nice(d.label, i), limpio: d.deviceId === 'default' ? '' : String(d.label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim() })));
    $('audioSel').value = opts.some(([v]) => v === current) ? current : opts[0][0];
    renderAudioHint();
    // Si el nombre de la salida cambió (o faltaba), se actualiza para que «Solo MeDios» la encuentre.
    if (a.solo && (a.target || 'pc') === 'pc' && (a.label || '') !== audioLabel(a.deviceId) && audioLabel(a.deviceId)) Timer.actions.setScreen({ audio: { ...a, label: audioLabel(a.deviceId) } });
    renderAudioSolo();
  }
  function renderAudioHint() {
    const a = (Timer.state.screen && Timer.state.screen.audio) || {};
    const t = a.target || 'pc';
    $('audioHint').textContent = t === 'tablet'
      ? 'El sonido sale por la tablet. Si no suena, toca su pantalla una vez para activarlo.'
      : t === 'none' ? 'Los videos se muestran sin sonido.'
      : 'Para enviar el audio por HDMI, elige la salida con el nombre de tu pantalla o televisor.';
  }
  // El nombre de la salida como lo conoce Windows (sin «Predeterminada:» ni el código USB): con él,
  // MeDios encuentra esa salida para callar ahí a los demás programas. Vacío = la predeterminada.
  function audioLabel(deviceId) {
    if (!deviceId || deviceId === 'default') return '';
    const d = (audioDevs || []).find((x) => x.deviceId === deviceId);
    return d ? String(d.label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim() : '';
  }
  $('audioSel').addEventListener('change', (e) => {
    const v = e.target.value;
    const a = (Timer.state.screen && Timer.state.screen.audio) || {};
    const audio = v.startsWith('pc:') ? { ...a, target: 'pc', deviceId: v.slice(3), label: audioLabel(v.slice(3)) } : { ...a, target: v };
    Timer.actions.setScreen({ audio });
    setTimeout(() => { renderAudioHint(); renderAudioSolo(); }, 50);
  });
  // «Solo el audio de MeDios aquí»: lo hace la app del PC (main.js › audio-solo.js).
  function renderAudioSolo() {
    const a = (Timer.state.screen && Timer.state.screen.audio) || {};
    const pc = (a.target || 'pc') === 'pc';
    const on = !!a.solo && pc;
    $('audioSolo').checked = on;
    $('audioSoloRow').classList.toggle('on', on);
    $('audioSoloRow').classList.toggle('off-dis', !pc || !bridge);
    const donde = a.deviceId && a.deviceId !== 'default' ? (audioLabel(a.deviceId) || 'esta salida') : 'la salida predeterminada';
    $('audioSoloInfo').textContent = !bridge ? 'Solo desde la app del PC'
      : !pc ? 'Elige una salida de este PC'
        : on ? `Encendido: en «${donde}» solo suena MeDios` : 'Calla OBS y los demás programas en esta salida';
  }
  $('audioSolo').addEventListener('change', (e) => {
    const a = (Timer.state.screen && Timer.state.screen.audio) || {};
    Timer.actions.setScreen({ audio: { ...a, solo: e.target.checked, label: audioLabel(a.deviceId) } });
    setTimeout(renderAudioSolo, 50);
    toastMsg(e.target.checked ? '🔇 Los demás programas se callan en esa salida (OBS sigue sonando por las suyas)' : '🔈 Los demás programas vuelven a sonar en esa salida');
  });
  Timer.onChange(() => renderAudioSolo());
  $('volume').addEventListener('input', (e) => {
    $('volVal').textContent = e.target.value + '%';
    const a = (Timer.state.screen && Timer.state.screen.audio) || {};
    Timer.actions.setScreen({ audio: { ...a, volume: e.target.value / 100 } });
  });
  if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', loadAudioDevices);

  // El sonido sale del contenido elegido (state.audioFrom). Si ninguna salida abierta en el PC
  // lo está mostrando (p. ej. solo va a la tablet), lo reproduce esta ventana (sin imagen).
  let openOutputs = [];
  if (bridge) {
    bridge.openOutputs().then((l) => { openOutputs = l; });
    bridge.onOutputs((l) => { openOutputs = l; renderSlots(); });
  }
  function audioSourceMedia(s) {
    const from = s.audioFrom || 'main';
    if (from === 'main') return liveMedia();
    const slot = slotsOf(s)[Number(from.slice(4))];
    return slot && slot.source === 'media' && slot.media && slot.media.url ? slot.media : null;
  }
  setInterval(() => {
    const hv = $('hostAudio');
    const s = Timer.state;
    const a = (s.screen && s.screen.audio) || {};
    const from = s.audioFrom || 'main';
    const shownByOutput = openOutputs.some((k) => sourceKey(s, k) === from);
    const m = audioSourceMedia(s);
    const sound = bridge && !shownByOutput && (a.target || 'pc') === 'pc' ? { volume: a.volume, deviceId: a.deviceId } : null;
    if (!m || m.kind !== 'video' || !sound) {
      if (!hv.paused) hv.pause();
      return;
    }
    const key = m.id + ':' + m.take;
    if (hv.dataset.key !== key) { hv.dataset.key = key; hv.src = m.url; }
    // Mezclador: nivel, silencio y ecualizador de la fuente.
    const s2 = conMezcla(conSalida(sound, m), m);
    const eqH = ajusteAudio(m).eq;
    if (eqH.g || eqH.m || eqH.a || hv._eq) {
      if (!hv._eq) { try { hv._eq = ecualizador(hv); } catch { hv._eq = null; } }
      if (hv._eq) { hv._eq.poner(eqH); hv._eq.salida(s2.deviceId); if (hv._eq.ctx.state === 'suspended') hv._eq.ctx.resume().catch(() => {}); }
    }
    syncVideo(hv, m, s2);
  }, 50);

  // ---- Las salidas HDMI: a dónde va cada una y qué muestra ----
  // Pantalla 1, Pantalla 2 y Anexo, más las que se agreguen con «+». La Tablet no aparece aquí:
  // se maneja en el apartado Temporizador.
  const slotHelp = (i) => (i === 1
    ? 'Salida para una pantalla o proyector por HDMI (también sirve para dos pantallas unidas al mismo cable). Elige la pantalla en su lista y toca una escena. Los archivos llegan si está marcada en Controles › «Los archivos van a».'
    : i === 2 ? 'Salida para otra pantalla HDMI. Pasa el cursor entre dos salidas para unirlas (🔗).'
      : i === ATEM_SLOT ? 'Salida dedicada al ATEM Mini: elige en su lista la pantalla HDMI que va al ATEM. Mándale cualquier escena, cámara, archivo o «Igual que…» otra salida. Sin señal le manda negro (nunca el escritorio de Windows).'
        : 'Salida para otra pantalla HDMI: elige la pantalla en su lista y toca una escena.');
  // Número que se ve en cada salida: su lugar en la lista (1, 2, 3, 4…).
  const slotNumber = (i) => outputSlots(Timer.state).indexOf(i) + 1;
  const slotCardHtml = (i, removable) => `
    <div class="slot" data-slot="${i}">
      <div class="slot-head">
        <span class="slot-num">${slotNumber(i)}</span><span class="slot-name">${esc(SLOT_NAMES[i])}</span>
        <button class="name-edit" type="button" data-act="rename" title="Cambiar el nombre" aria-label="Cambiar el nombre"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>
        <span class="slot-show" data-role="show"></span>
        <button class="stop-btn" type="button" data-act="stop" title="Quitar señal: deja esta salida sin nada" aria-label="Quitar señal"><i></i></button>
        ${removable ? '<button class="mini icon slot-del" type="button" data-act="remove" title="Quitar esta salida" aria-label="Quitar esta salida">✕</button>' : ''}
        <button class="help-btn" type="button" data-help="${esc(slotHelp(i))}" aria-label="Ayuda">?</button>
      </div>
      <div class="slot-dests"><select data-role="dest" title="A qué pantalla se envía"></select><select data-role="pchdmi" title="HDMI de la laptop: por cuál de sus pantallas sale (o apagado)" hidden></select></div>
      <div class="slot-fit"><div class="slot-screen"><iframe src="/pantalla?preview&out=slot:${i}" title="${esc(SLOT_NAMES[i])}" tabindex="-1"></iframe></div></div>
      <div class="slot-foot">
        <button class="mini" type="button" data-act="send" title="Mostrar aquí el archivo elegido">⤵ Enviar seleccionado</button>
        <button class="mini" type="button" data-act="transparent" title="Fondo transparente (para combinar con otras salidas en OBS/vMix)">Sin fondo</button>        <button class="mini" type="button" data-act="obs" title="Copiar el enlace de esta salida para OBS/vMix (fuente de navegador, con transparencia real)">OBS</button>
        <button class="mini icon" type="button" data-act="play" title="Reproducir / pausar" hidden>⏸</button>
        <button class="mini icon" type="button" data-act="restart" title="Desde el inicio" hidden>⟲</button>
        <button class="mini icon" type="button" data-act="loop" title="Repetir" hidden>🔁</button>
        <button class="mini icon" type="button" data-act="sound" title="El sonido sale de esta salida" hidden>🔊</button>
        <span class="tc" data-role="time"></span>
      </div>
    </div>`;
  // Se rearma solo cuando cambia cuántas salidas hay (agregar o quitar con «+» / «✕»).
  function renderGrid() {
    const list = outputSlots(Timer.state);
    const canAdd = list.length < 3 + MAX_EXTRA;
    const sig = list.join(',') + (canAdd ? '+' : '');
    const grid = $('slotGrid');
    if (grid.dataset.sig === sig) return;
    grid.dataset.sig = sig;
    const last = list[list.length - 1];
    // Solo se agrega o se quita la tarjeta que cambió: las demás se quedan como están (antes se
    // rehacían todas, sus vistas se recargaban y cambiaban de tamaño).
    grid.querySelectorAll(':scope > .slot').forEach((card) => {
      if (!list.includes(Number(card.dataset.slot))) { card.querySelectorAll('iframe').forEach((f) => { f.src = 'about:blank'; }); card.remove(); }
    });
    list.forEach((i, n) => {
      let card = slotCard(i);
      const removable = i >= SLOT_COUNT && i === last;
      if (!card) {
        const tmp = document.createElement('div');
        tmp.innerHTML = slotCardHtml(i, removable).trim();
        card = tmp.firstElementChild;
        grid.insertBefore(card, grid.children[n] || null);
        setupSlotCard(card);
      } else {
        // Solo la última agregada lleva «✕»; el número de cada una sigue su lugar.
        const del = card.querySelector('[data-act=remove]');
        if (removable && !del) card.querySelector('[data-act=stop]').insertAdjacentHTML('afterend', '<button class="mini icon slot-del" type="button" data-act="remove" title="Quitar esta salida" aria-label="Quitar esta salida">✕</button>');
        if (!removable && del) del.remove();
        card.querySelector('.slot-num').textContent = n + 1;
      }
    });
    $('addOutput').hidden = !canAdd;
    grid.style.gridTemplateColumns = `repeat(${Math.min(4, list.length)}, minmax(0, 1fr))`;
    grid.style.gridTemplateRows = `repeat(${Math.ceil(list.length / 4)}, minmax(0, 1fr))`;
    if (!list.includes(selSlot)) selSlot = list[0];
  }
  // Cada vista de salida se escala para caber en su hueco en 16:9.
  function setupSlotCard(card) {
    const fitBox = card.querySelector('.slot-fit');
    new ResizeObserver(() => {
      const box = fitBox.getBoundingClientRect();
      const w = Math.max(0, Math.min(box.width, (box.height * 16) / 9));
      const screenEl = fitBox.querySelector('.slot-screen');
      screenEl.style.width = w + 'px';
      screenEl.style.height = (w * 9) / 16 + 'px';
      fitBox.querySelector('iframe').style.transform = `scale(${w / 1920})`;
    }).observe(fitBox);
    const f = card.querySelector('iframe');
    f.addEventListener('load', () => { try { f.contentWindow.addEventListener('keydown', onShortcut); } catch { /* sin acceso */ } });
  }
  const slotCard = (i) => $('slotGrid').querySelector(`[data-slot="${i}"]`);

  const setOptions = (select, options, value) => {
    const html = options.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    if (select.dataset.html !== html) { select.innerHTML = html; select.dataset.html = html; }
    select.value = value;
  };

  // PCs con «Letras remoto» que MeDios conoce: las conectadas ahora y las que ya se conectaron
  // alguna vez (state.remotoInfo, lo guarda la propia PC al conectarse).
  function pcsConocidas() {
    const info = Timer.state.remotoInfo || {};
    const m = new Map();
    Object.entries(info).forEach(([id, x]) => m.set(id, { id, nombre: (x && x.nombre) || 'PC remota', pantalla: '', online: false }));
    netPcs.forEach((d) => m.set(d.id, { ...(m.get(d.id) || {}), ...d }));
    return [...m.values()].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  }
  // Lista «HDMI de la laptop» junto a «Enviar a»: por cuál de sus pantallas sale la señal, o apagado.
  function pintarHdmiPc(card, slot) {
    const sel = card.querySelector('[data-role=pchdmi]');
    if (!sel) return;
    const id = String(slot.dest || '').startsWith('pc:') ? slot.dest.slice(3) : '';
    sel.hidden = !id;
    card.classList.toggle('con-pc', !!id);
    if (!id || document.activeElement === sel) return;
    const info = (Timer.state.remotoInfo || {})[id];
    const online = netPcs.some((d) => d.id === id && d.online);
    const pide = (Timer.state.remotoHdmi || {})[id];
    // Lo que MeDios pidió y la laptop aún no aplicó (p. ej. está apagada): se muestra lo pedido.
    const pendiente = pide && (!info || pide.at > info.at) ? Number(pide.display) || 0 : null;
    const actual = pendiente != null ? pendiente : info && info.activa ? info.display : 0;
    if (!info || !(info.pantallas || []).length) {
      setOptions(sel, [['', online ? 'HDMI: se elige en la laptop' : 'HDMI: laptop apagada']], '');
      sel.disabled = true;
      sel.title = 'Cuando la laptop se conecte con Letras remoto actualizado, aquí podrás elegir su HDMI';
      return;
    }
    sel.disabled = false;
    const nom = (p) => p.nombre || `Pantalla ${p.n}`;
    const opts = [['0', '⏻ HDMI apagado'], ...info.pantallas.map((p) => [String(p.id), `HDMI → ${nom(p)}${p.control ? ' (la de las letras)' : ''}`])];
    setOptions(sel, opts, String(actual || 0));
    sel.classList.toggle('pendiente', pendiente != null && (!online || pendiente !== (info.activa ? info.display : 0)));
    sel.title = !online ? 'La laptop está desconectada: lo elegido se aplica cuando se conecte'
      : pendiente != null ? 'Esperando a que la laptop lo aplique…' : 'HDMI de la laptop: por cuál de sus pantallas sale (o apagado)';
  }
  function renderSlots() {
    const s = Timer.state;
    renderGrid();
    const slots = slotsOf(s);
    slots.forEach((slot, i) => {
      const card = slotCard(i);
      if (!card) return;
      const destSel = card.querySelector('[data-role=dest]');
      const hdmi = lastDisplays.map((d) => [d.id, d.label + (d.primary ? ' (principal)' : ' · HDMI')]);
      // TV de la red que la app puede abrir sola (LG webOS).
      const tvs = netTvs.map((d) => ['tv:' + d.ip, `📺 ${d.name || d.brand || 'TV'} · red`]);
      // No se repinta una lista mientras se está eligiendo en ella.
      if (destSel && document.activeElement !== destSel) {
        // HDMI de otra PC (Letras remoto): aparece siempre, también apagada (MeDios la recuerda), con
        // la salida que la está usando ahora si es otra (una PC recibe una sola salida).
        const pcs = pcsConocidas().map((d) => {
          const j = slots.findIndex((x, k) => k !== i && x.dest === 'pc:' + d.id);
          return ['pc:' + d.id, `🖥 ${d.nombre} · HDMI por red${d.online ? (d.pantalla ? ` → ${d.pantalla.replace(/ \(pantalla \d+\)$/, '')}` : ' (HDMI apagado)') : ' · desconectada'}${j >= 0 ? ` · ahora en ${SLOT_NAMES[j]}` : ''}`];
        });
        const dests = [['', 'Sin enviar'], ...hdmi, ...tvs, ...pcs];
        if (slot.dest && !dests.some(([v]) => v === slot.dest)) dests.push([slot.dest, slot.dest.startsWith('tv:') ? `📺 TV ${slot.dest.slice(3)} · apagada` : slot.dest.startsWith('pc:') ? '🖥 PC remota · desconectada' : 'Pantalla desconectada']);
        setOptions(destSel, dests, slot.dest || '');
      }
      pintarHdmiPc(card, slot);
      const m = slot.source === 'media' ? slot.media : null;
      const L = linkedTo(s, i);
      card.querySelector('[data-role=show]').textContent = L != null ? `🔗 Igual que ${SLOT_NAMES[L]}` : sceneName(slot);
      card.classList.toggle('linked', L != null);
      const nameEl = card.querySelector('.slot-name');
      if (nameEl.textContent !== SLOT_NAMES[i]) nameEl.textContent = SLOT_NAMES[i];
      card.classList.toggle('selected', i === selSlot);
      card.classList.toggle('has-dest', !!slot.dest);
      const isVideo = esVideo(m);
      ['play', 'restart', 'loop', 'sound'].forEach((a) => { card.querySelector(`[data-act=${a}]`).hidden = !isVideo; });
      card.querySelector('[data-act=loop]').classList.toggle('on', isVideo && !!m.loop);
      card.querySelector('[data-act=sound]').classList.toggle('on', (s.audioFrom || 'main') === 'slot' + i);
      card.querySelector('[data-act=transparent]').classList.toggle('on', !!slot.transparent);      card.querySelector('.slot-screen').classList.toggle('checker', !!slot.transparent);
      card.querySelector('[data-act=send]').disabled = !selectedId;
    });
    if ($('liveSound')) $('liveSound').classList.toggle('on', (s.audioFrom || 'main') === 'main');
    renderFileDests();
    renderAudioRef();
    renderLinkZones();
    renderScenes();
  }

  // ---- Botones de Output (Prédica, Alabanza y los que agregues): ponen cada salida en lo suyo ----
  // state.presetBtns: [{ id, name, color }] en orden. Todos se pueden editar o borrar (Prédica y
  // Alabanza son solo los que vienen de inicio).
  // state.presets[id]: { salida: lo que recibe }. Lo que recibe: '' = no cambiar · una escena
  // ('none', 'lyrics', 'estudio'…) · una señal que se detecta sola ('sig:ppt'…) · una cámara o
  // captura ('cam:<id>') · una entrada del ATEM ('atem:<n>') · un archivo ('file:<id>') · unida a otra
  // salida ('link:<n>': muestra lo mismo que esa, como el 🔗 de Output).
  const DEFAULT_BTNS = [
    { id: 'predica', name: 'Prédica', color: '#0a84ff' },
    { id: 'alabanza', name: 'Alabanza', color: '#30d158' },
  ];
  const BTN_COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff375f', '#bf5af2', '#41aca4', '#ffd60a', '#98989d'];
  // Sin guardar nunca: los de inicio. Si se borraron todos, la barra queda solo con «＋».
  const presetBtns = () => (Array.isArray(Timer.state.presetBtns) ? Timer.state.presetBtns.filter((b) => b && b.id) : DEFAULT_BTNS);
  const btnOf = (id) => presetBtns().find((b) => b.id === id) || DEFAULT_BTNS.find((b) => b.id === id) || { id, name: id, color: '#0a84ff' };
  const btnLabel = (b) => b.name;
  // La «pantalla central»: la primera salida agregada con «+»; si no hay, la 3.
  const centralSlot = () => outputSlots(Timer.state).find((i) => i >= SLOT_COUNT) || 3;
  function defaultPreset(id) {
    const c = centralSlot();
    if (id === 'predica') return { [c]: 'estudio' };
    if (id === 'alabanza') return { 1: 'lyrics', 2: 'lyrics', [c]: 'estudio' };
    return {};
  }
  const presetOf = (id) => {
    const p = Timer.state.presets && Timer.state.presets[id];
    const out = p && typeof p === 'object' ? { ...p } : defaultPreset(id);
    for (const k of Object.keys(out)) if (out[k] === 'ppt') delete out[k]; // PowerPoint (captura vieja) ya no existe
    return out;
  };
  // Señales que se detectan solas en el PC: PowerPoint (la presentación con F5), OBS (su cámara
  // virtual) y el ATEM Mini (por USB-C). Se guardan por tipo, no por aparato: si se desconecta y se
  // vuelve a conectar, el botón la encuentra igual.
  const SIGNALS = [
    ['sig:ppt', 'PowerPoint (presentación)', (c) => !!c.ppt],
    ['sig:obs', 'OBS (cámara virtual)', (c) => !c.ppt && /\bobs\b/i.test(c.name)],
    ['sig:atem', 'ATEM Mini (USB)', (c) => !!c.atem && !c.falta],
  ];
  const signalCam = (key) => { const sg = SIGNALS.find((x) => x[0] === key); return sg ? cameras.find(sg[2]) || null : null; };
  const signalName = (key) => (SIGNALS.find((x) => x[0] === key) || [])[1] || key;
  // Qué tipo es lo que recibe una salida (para marcarlo): Escena, Fuente o Archivo.
  const tipoDe = (v) => (!v ? '' : v.startsWith('link:') ? 'Unida' : /^(file|ap):/.test(v) ? 'Archivo' : /^(sig|cam|atem):/.test(v) ? 'Fuente' : 'Escena');
  const TIPO_CLS = { Escena: 't-esc', Fuente: 't-fue', Archivo: 't-arc', Unida: 't-uni' };

  function renderPresets() {
    const html = presetBtns().map((b) =>
      `<span class="preset-btn" data-preset="${esc(b.id)}" style="--pc:${esc(/^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#0a84ff')}"><button type="button" data-apply="${esc(b.id)}" title="Pone cada salida como en «${esc(b.name)}»">${esc(btnLabel(b))}</button><button type="button" class="cfg" data-cfg="${esc(b.id)}" title="Editar o borrar «${esc(b.name)}»: qué recibe cada salida, nombre y color" aria-label="Editar ${esc(b.name)}">⚙</button></span>`).join('') +
      '<button type="button" class="preset-add" data-newpreset title="Agregar un botón (por ejemplo: Oración, Santa Cena)" aria-label="Agregar un botón">＋</button>';
    if ($('presetBtns').dataset.html !== html) { $('presetBtns').innerHTML = html; $('presetBtns').dataset.html = html; }
  }
  function applyPreset(id) { aplicarMapa(presetOf(id), btnLabel(btnOf(id))); }
  // Pone en cada salida lo que dice el mapa ({ salida: 'lyrics' | 'file:…' | 'link:2' … }).
  // Lo usan los botones y las macros (con silencio: la macro avisa al final).
  function aplicarMapa(p, nombre, silencio, takesDe) {
    const updates = {};
    const pptSalidas = []; // salidas con «PowerPoint» y la presentación cargada en MeDios
    const missing = new Set();
    const takes = takesDe || {}; // un mismo archivo en varias salidas va sincronizado (en una macro, en todos sus pasos)
    const unir = {}; // salida → la que copia
    for (const [slot, key0] of Object.entries(p)) {
      const i = Number(slot);
      let key = key0;
      if (key && key.startsWith('ap:')) { // un apartado: el archivo que tenga ahora
        const a = apartados().find((x) => x.id === key.slice(3));
        if (!a || !a.file) { missing.add(a ? `un archivo en el apartado «${a.nombre}»` : 'un apartado que ya no está'); continue; }
        key = 'file:' + a.file;
      }
      if (!key || !outputSlots(Timer.state).includes(i)) continue;
      if (key.startsWith('link:')) {
        const de = Number(key.slice(5));
        if (outputSlots(Timer.state).includes(de) && de !== i) unir[i] = de; else missing.add('una salida que ya no está');
      } else if (key.startsWith('sig:')) {
        const cam = signalCam(key);
        if (!cam) { missing.add(signalName(key)); continue; }
        // PowerPoint con la presentación cargada en MeDios: sus diapositivas (después de este cambio).
        if (cam.ppt && pptCargada()) { pptSalidas.push(i); continue; }
        updates[i] = { source: 'media', media: camMedia(cam, cam.name) };
        if (cam.ppt) bridge.pptSource().then((src) => { if (!src) toastMsg('PowerPoint: esperando la presentación… pulsa «Presentación con diapositivas» (F5)'); }).catch(() => {});
      } else if (key.startsWith('cam:')) {
        const cam = cameras.find((c) => c.deviceId === key.slice(4));
        if (!cam || cam.falta) { missing.add(cam ? 'el ATEM Mini (sin conectar por USB)' : 'una cámara o captura'); continue; }
        updates[i] = { source: 'media', media: camMedia(cam, cam.name) };
      } else if (key.startsWith('atem:')) {
        const n = Number(key.slice(5));
        bridge.atemInput(n);
        const cam = atemCam();
        if (!cam) { missing.add('el ATEM por USB'); continue; }
        const inp = atemNow.inputs.find((x) => x.id === n);
        updates[i] = { source: 'media', media: camMedia(cam, inp ? `ATEM · ${inp.name}` : cam.name) };
      } else if (key.startsWith('file:')) {
        const it = items.find((x) => x.id === key.slice(5));
        if (!it) { missing.add('un archivo que ya no está'); continue; }
        // Con lo guardado en sus «Opciones avanzadas» (Encajar/Llenar y Repetir): antes un video de
        // un apartado puesto por un botón o una macro no se repetía y se quedaba congelado al final.
        if (!takes[it.id]) takes[it.id] = newTake(it, comoSale(it.id));
        else {
          // Si ese video ya arrancó en otras salidas, esta se une a él tal como va ahora (antes
          // recibía la copia vieja que decía «esperar» y se quedaba quieta en el primer cuadro).
          const ya = slotsOf(Timer.state).map((x) => x && x.media).find((mm) => mm && mm.take === takes[it.id].take);
          if (ya) takes[it.id] = ya;
        }
        updates[i] = { source: 'media', media: takes[it.id] };
      } else {
        updates[i] = { source: key, media: null };
      }
    }
    if (missing.size && !silencio) setTimeout(() => toastMsg(`No se encontró: ${[...missing].join(', ')}. Esas salidas no cambiaron.`), 1200);
    // Las salidas que reciben lo suyo dejan de estar enlazadas.
    const own = Object.keys(updates).map(Number).filter((i) => linkedTo(Timer.state, i) != null);
    if (own.length) Timer.actions.clearLinks(own);
    Timer.actions.setSlots(updates);
    if (pptSalidas.length) {
      const sueltas = pptSalidas.filter((i) => linkedTo(Timer.state, i) != null);
      if (sueltas.length) Timer.actions.clearLinks(sueltas);
      window.MDPresentar.aSalidas(pptSalidas);
    }
    // Las uniones del botón (🔗): sin vueltas (si la otra copiaba a esta, esa se separa).
    for (const [i, de] of Object.entries(unir).map(([a, b]) => [Number(a), b])) {
      if (unir[de] === i) continue;
      if (linkedTo(Timer.state, de) === i) Timer.actions.clearLinks([de]);
      if (slotLinks(Timer.state)[i] !== de) Timer.actions.setLink(i, de);
    }
    // Si el botón pone un video, el sonido sale por la primera salida que lo muestra.
    const conVideo = Object.entries(updates).find(([, u]) => esVideo(u.media));
    if (conVideo && audioAuto()) Timer.actions.setAudioFrom('slot' + conVideo[0]);
    if (!silencio) toastMsg(`${nombre} listo`);
    return [...missing];
  }
  // ¿Se puede poner eso ahora? (el apartado tiene archivo, la cámara está conectada…)
  function disponible(key) {
    if (!key) return false;
    if (key.startsWith('ap:')) { const a = apartados().find((x) => x.id === key.slice(3)); return !!a && !!a.file && items.some((x) => x.id === a.file); }
    if (key.startsWith('file:')) return items.some((x) => x.id === key.slice(5));
    if (key.startsWith('link:')) return outputSlots(Timer.state).includes(Number(key.slice(5)));
    if (key.startsWith('sig:')) return !!signalCam(key);
    if (key.startsWith('cam:')) { const c = cameras.find((x) => x.deviceId === key.slice(4)); return !!c && !c.falta; }
    if (key.startsWith('atem:')) return !!atemCam();
    return true;
  }
  // Para las macros (macros.js).
  window.MDOutput = {
    disponible,
    botones: () => presetBtns().map((b) => ({ id: b.id, nombre: btnLabel(b), color: b.color })),
    aplicarBoton: (id, takes) => (presetBtns().some((b) => b.id === id) ? aplicarMapa(presetOf(id), '', true, takes) : ['un botón de Output que ya no está']),
    // Para probar una macro: qué sería eso en una salida, sin ponerlo (ver macros-ensayo.js).
    ensayo: (clave) => {
      let k = clave;
      if (k.startsWith('ap:')) { const a = apartados().find((x) => x.id === k.slice(3)); if (!a || !a.file) return null; k = 'file:' + a.file; }
      if (k.startsWith('file:')) { const it = items.find((x) => x.id === k.slice(5)); return it ? { source: 'media', media: newTake(it, { ...comoSale(it.id), aLaPar: false }) } : null; }
      if (/^(sig|cam|atem):/.test(k)) {
        const inp = k.startsWith('atem:') && atemNow.inputs.find((x) => x.id === Number(k.slice(5)));
        const c = cameras.find((x) => x.deviceId === k.slice(4));
        return { source: 'media', media: { kind: 'camera', id: k, take: 1, name: inp ? `ATEM · ${inp.name}` : k.startsWith('atem:') ? 'ATEM' : k.startsWith('sig:') ? signalName(k) : c ? c.name : 'Cámara' } };
      }
      return { source: k, media: null };
    },
    mapaBoton: (id) => (presetBtns().some((b) => b.id === id) ? presetOf(id) : {}),
    aplicarMapa: (p, takes) => aplicarMapa(p, '', true, takes),
    opciones: (cur, slot) => opciones(cur, slot),
    salidas: () => outputSlots(Timer.state).map((i) => ({ i, nombre: SLOT_NAMES[i] })),
    atem: () => ({ conectado: !!atemNow.connected, entradas: atemNow.inputs.slice(), alAire: atemNow.program }),
    atemEntrada: (n) => { if (!atemNow.connected) return false; bridge.atemInput(Number(n)); return true; },
    // Estudio: el archivo que tiene ahora un apartado (una capa «Apartado» usa siempre el actual).
    apartado: (id) => {
      const a = apartados().find((x) => x.id === id);
      const it = a && a.file && items.find((x) => x.id === a.file);
      return a ? { nombre: a.nombre, file: it ? it.id : null, media: () => (it ? newTake(it, { fit: 'cover', aLaPar: false }) : null) } : null;
    },
  };

  // ---- Editar un botón: nombre, color y qué recibe cada salida ----
  let editing = null; // { id, nuevo }
  let peColor = '';
  function opciones(cur, slot) {
    const o = (v, t) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(t)}</option>`;
    const escenas = [['lyrics', LYRIC_NAMES[0]], ['lyrics2', LYRIC_NAMES[1]], ['estudio', 'Estudio'], ['timer', 'Temporizador'], ['fondo', 'Fondo'], ['black', 'Negro']];
    const fuentes = [
      ...SIGNALS.map(([v, t]) => [v, t + (signalCam(v) ? '' : ' · no se detecta ahora')]),
      ...cameras.filter((c) => !c.ppt && !c.atem).map((c) => ['cam:' + c.deviceId, c.name]),
      ...atemNow.inputs.map((inp) => ['atem:' + inp.id, `ATEM · ${inp.name}`]),
    ];
    const archivos = items.map((it) => ['file:' + it.id, it.name]);
    const aps = apartados().map((a) => ['ap:' + a.id, `Apartado «${a.nombre}»`]); // solo su nombre: el archivo cambia
    const uniones = outputSlots(Timer.state).filter((j) => j !== slot).map((j) => ['link:' + j, '🔗 Unida a ' + SLOT_NAMES[j]]);
    // Lo guardado que ya no está (una cámara desconectada, un archivo borrado) se conserva.
    const todos = new Set(['', 'none', ...escenas.map((x) => x[0]), ...fuentes.map((x) => x[0]), ...archivos.map((x) => x[0]), ...aps.map((x) => x[0]), ...uniones.map((x) => x[0])]);
    const perdido = cur && !todos.has(cur) ? `<optgroup label="No disponible ahora">${o(cur, { Archivo: cur.startsWith('ap:') ? 'Apartado que ya no está' : 'Archivo borrado', Unida: 'Unida a una salida que ya no está' }[tipoDe(cur)] || 'Fuente desconectada')}</optgroup>` : '';
    return o('', 'No cambiar') + o('none', 'Sin señal') +
      `<optgroup label="Escenas">${escenas.map(([v, t]) => o(v, t)).join('')}</optgroup>` +
      `<optgroup label="Fuentes">${fuentes.map(([v, t]) => o(v, t)).join('') || '<option disabled>No hay fuentes conectadas</option>'}</optgroup>` +
      (aps.length ? `<optgroup label="Apartados (el archivo que tenga en ese momento)">${aps.map(([v, t]) => o(v, t)).join('')}</optgroup>` : '') +
      `<optgroup label="Archivos">${archivos.map(([v, t]) => o(v, t)).join('') || '<option disabled>Aún no hay archivos</option>'}</optgroup>` +
      (uniones.length ? `<optgroup label="Unir (muestra lo mismo que otra salida)">${uniones.map(([v, t]) => o(v, t)).join('')}</optgroup>` : '') + perdido;
  }
  const tagHtml = (v) => { const t = tipoDe(v); return t ? `<b class="ptag ${TIPO_CLS[t]}">${t}</b>` : '<b class="ptag t-no">—</b>'; };
  function renderPeColors() {
    $('peColors').innerHTML = BTN_COLORS.map((c) => `<button type="button" data-color="${c}" class="${c === peColor ? 'on' : ''}" style="background:${c}" aria-label="Color ${c}"></button>`).join('');
  }
  function openPresetEditor(id) {
    const nuevo = !id;
    const b = nuevo ? { id: 'b' + Date.now().toString(36), name: '', color: BTN_COLORS[presetBtns().length % BTN_COLORS.length] } : btnOf(id);
    editing = { id: b.id, nuevo };
    peColor = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#0a84ff';
    $('presetTitle').textContent = nuevo ? 'Botón nuevo' : `Editar «${b.name}»`;
    $('peName').value = b.name || '';
    renderPeColors();
    const p = nuevo ? {} : presetOf(b.id);
    $('presetRows').innerHTML = outputSlots(Timer.state).map((i) =>
      `<label><span>${esc(SLOT_NAMES[i])}${i === centralSlot() ? ' <small style="color:var(--muted)">(central)</small>' : ''}</span>${tagHtml(p[i] || '')}<select data-slot="${i}">${opciones(p[i] || '', i)}</select></label>`).join('');
    renderUnirAhora();
    $('presetReset').hidden = !DEFAULT_BTNS.some((x) => x.id === b.id);
    $('presetDel').hidden = nuevo;
    $('presetModal').classList.add('open');
    if (nuevo) setTimeout(() => $('peName').focus(), 60);
  }
  const closePreset = () => { $('presetModal').classList.remove('open'); editing = null; };
  // Guarda la lista de botones (la primera vez parte de los que vienen de fábrica).
  const saveBtns = (list) => Timer.actions.setPresetBtns(list);
  $('presetBtns').addEventListener('click', (e) => {
    if (e.target.closest('[data-newpreset]')) { openPresetEditor(null); return; }
    const a = e.target.closest('[data-apply]');
    if (a) { a.blur(); applyPreset(a.dataset.apply); return; }
    const c = e.target.closest('[data-cfg]');
    if (c) openPresetEditor(c.dataset.cfg);
  });
  $('presetRows').addEventListener('change', (e) => {
    const s = e.target.closest('select[data-slot]');
    if (s) s.previousElementSibling.outerHTML = tagHtml(s.value);
  });
  // «Usar las uniones de ahora»: pone «🔗 Unida a…» en las salidas que están unidas en Output.
  const unionesAhora = () => Object.entries(slotLinks(Timer.state)).map(([i, de]) => [Number(i), de]).filter(([i, de]) => outputSlots(Timer.state).includes(i) && outputSlots(Timer.state).includes(de));
  function renderUnirAhora() {
    const u = unionesAhora();
    $('presetUnir').hidden = !u.length;
    $('presetUnir').title = u.map(([i, de]) => `${SLOT_NAMES[i]} 🔗 ${SLOT_NAMES[de]}`).join(' · ');
  }
  $('presetUnir').addEventListener('click', () => {
    for (const [i, de] of unionesAhora()) {
      const s = $('presetRows').querySelector(`select[data-slot="${i}"]`);
      if (!s) continue;
      s.value = 'link:' + de;
      s.previousElementSibling.outerHTML = tagHtml(s.value);
      const fila = s.closest('label');
      fila.classList.remove('pe-flash'); void fila.offsetWidth; fila.classList.add('pe-flash');
    }
  });
  $('peColors').addEventListener('click', (e) => { const b = e.target.closest('[data-color]'); if (b) { peColor = b.dataset.color; renderPeColors(); } });
  $('presetSave').addEventListener('click', () => {
    if (!editing) return;
    const name = $('peName').value.trim().slice(0, 24);
    if (!name) { $('peName').focus(); toastMsg('Ponle un nombre al botón'); return; }
    const p = {};
    $('presetRows').querySelectorAll('select[data-slot]').forEach((s) => { if (s.value) p[s.dataset.slot] = s.value; });
    const b = { id: editing.id, name, color: peColor };
    const list = presetBtns().map((x) => ({ ...x }));
    const k = list.findIndex((x) => x.id === b.id);
    if (k >= 0) list[k] = b; else list.push(b);
    saveBtns(list);
    Timer.actions.setPresets({ ...(Timer.state.presets || {}), [b.id]: p });
    closePreset();
    toastMsg(`${btnLabel(b)} guardado`);
  });
  $('presetDel').addEventListener('click', () => {
    if (!editing) return;
    const b = btnOf(editing.id);
    if (!confirm(`¿Borrar el botón «${b.name}»?`)) return;
    saveBtns(presetBtns().filter((x) => x.id !== b.id));
    const presets = { ...(Timer.state.presets || {}) };
    delete presets[b.id];
    Timer.actions.setPresets(presets);
    closePreset();
    toastMsg(`Botón «${b.name}» borrado`);
  });
  $('presetReset').addEventListener('click', () => {
    if (!editing) return;
    const presets = { ...(Timer.state.presets || {}) };
    delete presets[editing.id];
    Timer.actions.setPresets(presets);
    const d = DEFAULT_BTNS.find((x) => x.id === editing.id);
    if (d) saveBtns(presetBtns().map((x) => (x.id === d.id ? { ...d } : x)));
    closePreset();
    toastMsg(`${btnLabel(d || btnOf(editing.id))}: como venía`);
  });
  $('presetCancel').addEventListener('click', closePreset);
  $('peName').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('presetSave').click(); else if (e.key === 'Escape') closePreset(); });
  renderPresets();
  Timer.onChange(renderPresets);

  // 🔗 Unir salidas: al pasar el cursor entre dos salidas vecinas, se apartan un poco y aparece
  // el enlace. Tocarlo une la de la derecha a la señal de la izquierda (vuelve a tocarlo para
  // separarlas). Se puede con cualquier par de salidas que estén lado a lado.
  function renderLinkZones() {
    const grid = $('slotGrid');
    const cards = [...grid.querySelectorAll(':scope > .slot')];
    const s = Timer.state;
    const links = slotLinks(s);
    const pairs = [];
    for (let k = 0; k + 1 < cards.length; k++) {
      const a = cards[k], b = cards[k + 1];
      if (Math.abs(a.offsetTop - b.offsetTop) > 4) continue; // otra fila: no están lado a lado
      pairs.push({ a, b, left: Number(a.dataset.slot), right: Number(b.dataset.slot) });
    }
    const sig = pairs.map((p) => `${p.left}-${p.right}:${links[p.right] === p.left ? 1 : 0}:${p.a.offsetLeft},${p.a.offsetTop},${p.a.offsetWidth},${p.a.offsetHeight},${p.b.offsetLeft}`).join('|');
    if (grid.dataset.zsig === sig) return;
    grid.dataset.zsig = sig;
    grid.querySelectorAll(':scope > .link-zone').forEach((z) => z.remove());
    for (const p of pairs) {
      const on = links[p.right] === p.left;
      const z = document.createElement('button');
      z.type = 'button';
      z.className = 'link-zone' + (on ? ' linked' : '');
      z.dataset.left = p.left;
      z.dataset.right = p.right;
      z.title = on ? `Separar ${SLOT_NAMES[p.right]} de ${SLOT_NAMES[p.left]}` : `Unir: ${SLOT_NAMES[p.right]} muestra lo mismo que ${SLOT_NAMES[p.left]}`;
      z.setAttribute('aria-label', z.title);
      const mid = (p.a.offsetLeft + p.a.offsetWidth + p.b.offsetLeft) / 2;
      Object.assign(z.style, { left: mid - 22 + 'px', top: p.a.offsetTop + 'px', height: p.a.offsetHeight + 'px' });
      z.innerHTML = `<i>${on ? '🔗' : '🔗'}</i><small>${on ? 'Separar' : 'Unir'}</small>`;
      grid.appendChild(z);
    }
  }
  new ResizeObserver(() => renderLinkZones()).observe($('slotGrid'));
  // Al pasar el cursor: las dos salidas se hacen a un lado y aparece el enlace.
  // Las dos de los lados se apartan; las demás de la fila se corren un poco, menos cuanto más lejos.
  const NUDGE = ['nudge-l', 'nudge-r', 'nudge-l2', 'nudge-r2', 'nudge-l3', 'nudge-r3'];
  let nudgeZone = null;
  function setNudge(z) {
    if (z === nudgeZone) return;
    nudgeZone = z;
    const cards = [...$('slotGrid').querySelectorAll(':scope > .slot')];
    const want = new Map();
    if (z) {
      const a = slotCard(Number(z.dataset.left)), b = slotCard(Number(z.dataset.right));
      const row = cards.filter((c) => a && Math.abs(c.offsetTop - a.offsetTop) < 4);
      const ia = row.indexOf(a), ib = row.indexOf(b);
      row.forEach((c, k) => {
        if (k <= ia) want.set(c, k === ia ? 'nudge-l' : ia - k === 1 ? 'nudge-l2' : 'nudge-l3');
        else if (k >= ib) want.set(c, k === ib ? 'nudge-r' : k - ib === 1 ? 'nudge-r2' : 'nudge-r3');
      });
    }
    cards.forEach((c) => { const cls = want.get(c); NUDGE.forEach((n) => c.classList.toggle(n, n === cls)); });
  }
  $('slotGrid').addEventListener('mouseover', (e) => setNudge(e.target.closest('.link-zone')));
  $('slotGrid').addEventListener('mouseleave', () => setNudge(null));
  $('slotGrid').addEventListener('click', (e) => {
    const z = e.target.closest('.link-zone');
    if (!z) return;
    e.stopPropagation();
    z.blur();
    const left = Number(z.dataset.left), right = Number(z.dataset.right);
    const s = Timer.state;
    const on = slotLinks(s)[right] === left;
    if (!on && linkedTo(s, left) === right) { toastMsg(`${SLOT_NAMES[left]} ya copia a ${SLOT_NAMES[right]}: sepáralas primero`); return; }
    Timer.actions.setLink(right, on ? null : left);
    z.classList.remove('pop'); void z.offsetWidth; z.classList.add('pop');
    toastMsg(on ? `${SLOT_NAMES[right]} vuelve a su propia señal` : `🔗 ${SLOT_NAMES[right]} muestra lo mismo que ${SLOT_NAMES[left]}`);
  }, true);

  // «+ Agregar salida» y «✕» en la última agregada.
  $('addOutput').addEventListener('click', (e) => {
    e.currentTarget.blur();
    const i = Timer.actions.addOutput();
    if (i == null) return;
    selSlot = i;
    setTimeout(() => { renderSlots(); toastMsg(`Salida agregada: ${SLOT_NAMES[i]}. Elige su pantalla en la lista de abajo.`); }, 50);
  });

  // Lápiz: cambia el nombre de la salida ahí mismo.
  function renameSlot(i) {
    const nameEl = slotCard(i).querySelector('.slot-name');
    const input = document.createElement('input');
    input.className = 'slot-rename';
    input.type = 'text';
    input.maxLength = 20;
    input.value = SLOT_NAMES[i];
    nameEl.hidden = true;
    nameEl.after(input);
    let done = false;
    const finish = (keep) => {
      if (done) return;
      done = true;
      input.remove();
      nameEl.hidden = false;
      if (keep && input.value.trim() !== SLOT_NAMES[i]) Timer.actions.setSlotName(i, input.value);
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());
    input.focus();
    input.select();
  }

  // ---- Escenas: todo lo que se puede poner en una salida, numerado ----
  let selSlot = 1; // salida a la que van las escenas (Pantalla 1)
  let cameras = [];
  let atemNow = { ip: '', connected: false, inputs: [], program: 0 };
  const atemCam = () => cameras.find((c) => c.atem && !c.falta);
  // El ATEM Mini está siempre en Fuentes: punto verde si MeDios lo ve (por USB o por red), rojo si no.
  const ATEM_SIN = 'El ATEM Mini no está conectado por USB: su imagen no llega a MeDios';
  const atemListo = (c) => !c.falta || atemNow.connected;

  function sceneList() {
    return [
      { key: 'timer', name: 'Temporizador', art: '⏱', cls: 'tim' },
      { key: 'lyrics', name: LYRIC_NAMES[0], art: 'Aa', cls: 'lyr' },
      { key: 'lyrics2', name: LYRIC_NAMES[1], art: 'Aa', cls: 'lyr txt' },
      { key: 'fondo', name: 'Fondo', art: '', cls: 'fondo' },
      { key: 'estudio', name: 'Estudio', art: '🎬', cls: 'lyr' },
      { key: 'black', name: 'Negro', art: '' },
      // Cámaras y capturas en el orden elegido arrastrando (en Output › Fuentes).
      ...window.applySavedOrder([
        ...atemNow.inputs.map((inp) => ({ key: 'atem:' + inp.id, name: `ATEM · ${inp.name}`, art: '', cls: 'cam', txt: true, ico: ICONOS.atem, sub: 'Entrada ' + inp.id })),
        ...cameras.map((c) => ({ key: 'cam:' + c.deviceId, name: c.name, art: '', cls: 'cam', txt: true, ico: iconoFuente(c), sub: tipoFuente(c), propia: c.propia ? c.fuente.id : '',
          dot: c.atem ? (atemListo(c) ? 'ok' : 'off') : '', dotTxt: c.atem ? (!c.falta ? 'Conectado por USB' + (atemNow.connected ? ' y por red' : '') : atemNow.connected ? 'Conectado por red (para ver su imagen, conecta también el USB-C)' : 'Sin conectar') : '' })),
      ], (x) => x.key, 'medios-camaras-orden', false),
      ...items.map((it) => ({ key: 'file:' + it.id, name: it.name, item: it })),
    ];
  }
  const slotScene = (slot) => {
    const m = slot.source === 'media' ? slot.media : null;
    return !m ? slot.source || 'main' : m.fuenteKey ? m.fuenteKey : m.kind === 'camera' ? 'cam:' + m.deviceId : 'file:' + m.id;
  };
  function sceneOnSlot(key, slot) {
    if (!key.startsWith('atem:')) return slotScene(slot) === key;
    const cam = atemCam();
    return !!cam && atemNow.program === Number(key.slice(5)) && slotScene(slot) === 'cam:' + cam.deviceId;
  }
  function sceneName(slot) {
    if (slot.source === 'media' && slot.media) return slot.media.name;
    if (slot.source === 'none') return 'Sin señal';
    if (slot.source === 'nombres') return 'Nombres (Facebook)';
    const found = sceneList().find((sc) => sc.key === (slot.source || 'main'));
    return found ? found.name : 'Sin señal';
  }

  // Logo o ícono de cada fuente: el de la app (ventana capturada), el del sitio (Navegador) o uno
  // según lo que es (cámara, celular, pantalla, audio, PowerPoint, ATEM).
  const SVG = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONOS = {
    camara: SVG('<path d="M15 10l5-3v10l-5-3"/><rect x="3" y="6" width="12" height="12" rx="2.5"/>'),
    celular: SVG('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><circle cx="12" cy="7" r="1.6"/><path d="M11 18.5h2"/>'),
    pantalla: SVG('<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8.5 21h7M12 17v4"/>'),
    ventana: SVG('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M6.5 6.5h.01M9 6.5h.01"/>'),
    audio: SVG('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    micro: SVG('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
    web: SVG('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    atem: SVG('<rect x="2.5" y="7" width="19" height="10" rx="2"/><path d="M6 12h.01M9.5 12h.01M13 12h.01M16.5 10.5v3"/>'),
    imagen: SVG('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-9 9"/>'),
    pelicula: SVG('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>'),
    obs: SVG('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="8" r="2.4"/><circle cx="8.6" cy="14" r="2.4"/><circle cx="15.4" cy="14" r="2.4"/>'),
  };
  const PPT = '<i class="ico-ppt">P</i>';
  function iconoFuente(c) {
    const f = c.fuente;
    if (f) {
      if (f.tipo === 'pantalla') return f.icono ? `<img src="${esc(f.icono)}" alt="">` : f.esPantalla ? ICONOS.pantalla : ICONOS.ventana;
      if (f.tipo === 'audio') return f.entrada === 'sistema' ? ICONOS.audio : ICONOS.micro;
      if (f.tipo === 'web') { let o = ''; try { o = new URL(f.url).origin; } catch { /* sin dirección */ } return o ? `<img src="${esc(o)}/favicon.ico" alt="" data-falla="web">` : ICONOS.web; }
      if (f.tipo === 'video') return /iriun|droidcam|epoccam|camo\b/i.test(f.nombre) ? ICONOS.celular : ICONOS.camara;
      if (f.tipo === 'archivo') return !f.media ? ICONOS.imagen : f.media.audio ? ICONOS.audio : f.media.kind === 'video' ? ICONOS.pelicula : ICONOS.imagen;
    }
    if (c.ppt) return PPT;
    if (c.atem) return ICONOS.atem;
    if (/obs virtual/i.test(c.name)) return ICONOS.obs;
    if (/iriun|droidcam|epoccam|camo\b|phone|celular/i.test(c.origName || c.name)) return ICONOS.celular;
    return ICONOS.camara;
  }
  // Qué es cada fuente, en pocas palabras (la línea pequeña debajo del nombre).
  function tipoFuente(c) {
    const f = c.fuente;
    if (f) {
      if (f.tipo === 'pantalla') return f.esPantalla ? 'Captura de pantalla' : 'Ventana';
      if (f.tipo === 'audio') return f.entrada === 'sistema' ? 'Sonido de la PC' : 'Micrófono';
      if (f.tipo === 'web') return 'Página web';
      if (f.tipo === 'video') return /iriun|droidcam|epoccam|camo\b/i.test(f.nombre) ? 'Celular' : 'Cámara';
      if (f.tipo === 'archivo') return !f.media ? 'Imagen' : f.media.audio ? 'Audio' : f.media.kind === 'video' ? 'Video' : 'Imagen';
    }
    if (c.ppt) return 'Presentación';
    if (c.atem) return 'Cámara · USB';
    if (/obs virtual/i.test(c.name)) return 'Cámara virtual';
    if (/iriun|droidcam|epoccam|camo\b|phone|celular/i.test(c.origName || c.name)) return 'Celular';
    return 'Cámara USB';
  }
  // Botón de una escena o fuente (n: su número para Ctrl + n).
  const sceneButton = (sc, n) => `<button type="button" class="scene${sc.txt ? ' solo-txt' : ''}" draggable="true" data-scene="${esc(sc.key)}" title="${esc(sc.name)}${sc.txt ? ' · doble clic: cambiar el nombre' : ''}">` +
    (sc.txt ? (sc.ico ? `<span class="ico">${sc.ico}</span>` : '') : `<span class="art ${sc.cls || ''}">${esc(sc.art)}</span>`) + `<span class="n">${n + 1}</span><span class="tally"></span>` +
    (sc.sub ? `<span class="nm-wrap"><span class="nm">${esc(sc.name)}</span><small class="nm-sub">${esc(sc.sub)}</small></span>` : `<span class="nm">${esc(sc.name)}</span>`) +
    (sc.dot ? `<i class="src-dot ${sc.dot}" title="ATEM Mini: ${esc(sc.dotTxt)}"></i>` : '') +
    (sc.propia ? `<i class="src-del" data-del="${esc(sc.propia)}" title="Quitar esta fuente">×</i>` : '') + '</button>';
  const FIXED_SCENES = 6; // Temporizador, Letras 1, Letras 2, Fondo, Estudio y Negro

  // Escena «Fondo»: muestra solo el fondo elegido aquí (animado o color), sin letra.
  function renderFondoPick() {
    const sel = $('fondoPick');
    if (!sel) return;
    const opts = MOTION_GROUPS.map(([g, label]) => `<optgroup label="Animados · ${esc(label)}">` +
      MOTION_DEFAULTS.map((m, i) => ((m.group || 'general') === g && motionListed(Timer.state, i, Timer.state.fondoBg || 'motion:0') ? `<option value="motion:${i}">${esc(motionBg(Timer.state, i).name)}</option>` : '')).join('') + '</optgroup>').join('') +
      '<optgroup label="Colores">' + Object.entries(BACKGROUNDS).filter(([, b]) => !b.transparent).map(([k, b]) => `<option value="${k}">${esc(b.name)}</option>`).join('') + '</optgroup>';
    if (sel.dataset.html !== opts) { sel.innerHTML = opts; sel.dataset.html = opts; }
    const cur = Timer.state.fondoBg || 'motion:0';
    if (document.activeElement !== sel) sel.value = cur;
    // La miniatura de la escena «Fondo» toma los colores del fondo elegido.
    const art = document.querySelector('#sceneStrip [data-scene="fondo"] .art');
    const m = motionIndex(cur);
    const cfg = m >= 0 ? motionBg(Timer.state, m) : null;
    const b = cfg ? { color: cfg.c1, tint1: cfg.c2, tint2: cfg.c3 } : lyricBackground(cur, Timer.state);
    if (art) art.style.background = `radial-gradient(circle at 30% 30%, ${b.tint1}, transparent 60%), radial-gradient(circle at 75% 75%, ${b.tint2}, transparent 55%), ${b.color}`;
  }
  $('fondoPick').addEventListener('change', (e) => {
    Timer.actions.setFondoBg(e.target.value);
    e.target.blur();
    toastMsg(`Fondo: ${e.target.selectedOptions[0].textContent}`);
  });
  function renderScenes() {
    const list = sceneList();
    const fixed = list.slice(0, FIXED_SCENES);
    const live = list.filter((sc) => !sc.item).slice(FIXED_SCENES);
    renderFondoPick();
    const strip = $('sceneStrip');
    const sig = fixed.map((sc) => sc.key + sc.name).join('|');
    if (strip.dataset.sig !== sig) { strip.dataset.sig = sig; strip.innerHTML = fixed.map(sceneButton).join(''); }
    const box = $('liveSources');
    const liveSig = live.map((sc) => sc.key + sc.name + (sc.ico || '').length + (sc.dotTxt || '')).join('|') || '-';
    if (box.dataset.sig !== liveSig) {
      box.dataset.sig = liveSig;
      box.innerHTML = live.length ? live.map((sc, n) => sceneButton(sc, n + FIXED_SCENES)).join('')
        : '<div class="src-empty">No se detecta ninguna cámara ni captura HDMI. Conéctala por USB y aparecerá aquí.</div>';
      box.querySelectorAll('img[data-falla]').forEach((im) => im.addEventListener('error', () => { im.outerHTML = ICONOS.web; }, { once: true }));
    }
    const slots = slotsOf(Timer.state);
    document.querySelectorAll('#sceneStrip [data-scene], #liveSources [data-scene], #fileGrid [data-scene], #apdLista [data-scene]').forEach((el) => {
      const key = el.dataset.scene;
      const on = slots.map((slot, i) => (i > 0 && sceneOnSlot(key, slot) ? i : -1)).filter((i) => i >= 0);
      const atemPgm = key.startsWith('atem:') && atemNow.program === Number(key.slice(5));
      el.classList.toggle('on-sel', on.includes(selSlot));
      el.classList.toggle('on-other', (on.length > 0 && !on.includes(selSlot)) || (atemPgm && !on.length));
      el.classList.toggle('off', selSlot === FONDO && !fondoAccepts(key));
      const tally = on.map((i) => `<b class="${i === selSlot ? 'sel' : ''}">${slotNumber(i)}</b>`).join('');
      const t = el.querySelector('.tally');
      if (t && t.innerHTML !== tally) t.innerHTML = tally;
    });
    renderTablet();
  }

  const fondoAccepts = (key) => key === 'black' || key.startsWith('file:');

  function selectSlot(i) {
    if (selSlot === i) return;
    selSlot = i;
    renderSlots();
  }

  // Stop: la salida se queda sin señal y sin ninguna escena marcada.
  function stopSlot(i) {
    Timer.actions.setSlot(i, { source: i === FONDO ? '' : 'none', media: null });
    // (En Automática, el audio pasa solo a otra pantalla que siga con el video.)
    if (audioAuto() && (Timer.state.audioFrom || 'main') === 'slot' + i) Timer.actions.setAudioFrom('main');
    toastMsg(`${SLOT_NAMES[i]}: sin señal`);
  }

  // Pone la escena en la salida; si ya estaba, la quita y la salida queda sin señal.
  function applyScene(i, key, { keep = false, opts = null } = {}) {
    const slot = slotsOf(Timer.state)[i];
    const target = SLOT_NAMES[i];
    const name = (sceneList().find((sc) => sc.key === key) || {}).name || '';
    if (i === FONDO && !fondoAccepts(key)) { toastMsg('El Fondo solo admite archivos, Negro o un color de su lista'); return; }
    if (sceneOnSlot(key, slot) && !opts) {
      if (!keep) stopSlot(i);
      return;
    }
    const L = linkedTo(Timer.state, i);
    if (L != null) toastMsg(`Ojo: ${SLOT_NAMES[i]} está unida a ${SLOT_NAMES[L]} (🔗). Sepáralas para que muestre esto.`);
    const cam = key.startsWith('cam:') ? cameras.find((c) => c.deviceId === key.slice(4)) : key.startsWith('atem:') ? atemCam() : null;
    if (cam && cam.falta) { toastMsg(ATEM_SIN); return; }
    if (key.startsWith('atem:')) {
      bridge.atemInput(Number(key.slice(5)));
      if (!cam) { toastMsg(`ATEM en «${name}». Conecta su USB-C al PC para verlo en las salidas`); return; }
    }
    if (cam && cam.ppt && pptCargada()) {
      // La presentación está cargada en MeDios (Biblia › Presentación): la salida muestra su
      // diapositiva y la sigue al pasarla. La captura de la ventana (F5) queda para cuando no lo está.
      window.MDPresentar.aSalidas([i]);
      toastMsg(`${target}: PowerPoint (diapositivas de MeDios)`);
      return;
    }
    if (cam && cam.ppt) {
      // Avisa si todavía no hay una presentación abierta (la salida la mostrará en cuanto empiece).
      bridge.pptSource().then((src) => toastMsg(src ? `${target}: PowerPoint (${src.name.replace(/^.*?-\s*/, '')})` : `${target}: esperando la presentación… Abre el PowerPoint y pulsa «Presentación con diapositivas» (F5)`)).catch(() => {});
      Timer.actions.setSlot(i, { source: 'media', media: camMedia(cam, cam.name) });
      return;
    }
    if (cam && cam.fuente && cam.fuente.tipo === 'archivo') {
      const f = cam.fuente;
      if (!f.media) { toastMsg('Esta fuente no tiene archivo: doble clic para elegirlo'); return; }
      Timer.actions.setSlot(i, { source: 'media', media: { ...newTake(f.media, { fit: f.fit || 'contain', loop: f.loop !== false }), name: f.nombre, fuenteKey: key } });
      sonidoEn(i, f.media);
    } else if (cam) {
      Timer.actions.setSlot(i, { source: 'media', media: camMedia(cam, key.startsWith('atem:') ? name : cam.name) });
    } else if (key.startsWith('file:')) {
      const it = items.find((x) => x.id === key.slice(5));
      if (!it) return;
      Timer.actions.setSlot(i, { source: 'media', media: newTake(it, i === FONDO ? { fit: 'cover', loop: true } : opts || comoSale(it.id)) });
      sonidoEn(i, it);
    } else {
      Timer.actions.setSlot(i, { source: key, media: null });
    }
    toastMsg(`${target}: ${name}`);
  }

  $('stopBtn').addEventListener('click', (e) => { stopSlot(selSlot); e.currentTarget.blur(); });
  // La presentación de PowerPoint se encaja completa (sin recortar la diapositiva).
  // ¿Hay una presentación cargada y lista en MeDios (Biblia › Presentación)?
  const pptCargada = () => !!(window.MDPresentar && window.MDPresentar.diapositiva && window.MDPresentar.aSalidas && window.MDPresentar.diapositiva());
  const camMedia = (cam, name) => ({ id: 'cam:' + cam.deviceId, take: Date.now(), url: 'camera:' + cam.deviceId, kind: 'camera', deviceId: cam.deviceId, name, fit: cam.ppt || (cam.fuente && cam.fuente.tipo === 'pantalla') ? 'contain' : 'cover', ...(cam.fuente ? { fuente: cam.fuente } : {}) });
  for (const id of ['sceneStrip', 'liveSources']) {
    $(id).addEventListener('click', (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        const f = (Timer.state.fuentes || []).find((x) => x.id === del.dataset.del);
        if (f && confirm(`¿Quitar la fuente «${f.nombre}»?`)) { Timer.actions.setFuentes((Timer.state.fuentes || []).filter((x) => x.id !== f.id)); toastMsg('Fuente quitada'); }
        return;
      }
      const b = e.target.closest('[data-scene]');
      if (!b || e.detail > 1 || b.querySelector('[contenteditable="true"]')) return; // doble clic = cambiar el nombre
      applyScene(selSlot, b.dataset.scene); b.blur();
      if (window.medirFuente) window.medirFuente(b.dataset.scene);
    });
  }
  // Doble clic en una cámara, captura o fuente: sus propiedades (como en OBS).
  $('liveSources').addEventListener('dblclick', (e) => {
    const b = e.target.closest('[data-scene]');
    if (!b || e.target.closest('[data-del]')) return;
    abrirPropiedades(b.dataset.scene);
  });

  // ---- + Agregar (como en OBS) ----
  const addMenu = $('addMenu');
  const cerrarMenu = () => { addMenu.hidden = true; $('addSrcBtn').setAttribute('aria-expanded', 'false'); };
  $('addSrcBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!addMenu.hidden) { cerrarMenu(); return; }
    const r = $('addSrcBtn').getBoundingClientRect();
    addMenu.hidden = false;
    addMenu.style.top = Math.round(r.bottom + 6) + 'px';
    addMenu.style.left = Math.round(Math.max(8, r.right - addMenu.offsetWidth)) + 'px';
    $('addSrcBtn').setAttribute('aria-expanded', 'true');
    addMenu.querySelector('button').focus();
  });
  document.addEventListener('click', (e) => { if (!addMenu.hidden && !addMenu.contains(e.target)) cerrarMenu(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !addMenu.hidden) cerrarMenu(); });
  addMenu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (!b) return;
    cerrarMenu();
    const tipo = b.dataset.add;
    if (tipo === 'multimedia' || tipo === 'imagen') { abrirPropiedades(null, tipo); return; }
    abrirFuente(tipo);
  });

  // ---- Propiedades de una fuente (doble clic; o al agregar un archivo) ----
  // Arriba la vista previa en vivo; abajo el nombre y lo propio de cada tipo.
  const ACEPTA = {
    multimedia: 'video/*,audio/*,.mov,.m4v,.mkv,.avi,.wmv,.mts,.m2ts,.mxf,.mp3,.wav,.m4a,.aac,.ogg,.flac,.opus',
    imagen: 'image/*',
  };
  let prop = null; // { key, fuente (copia), cam, nueva, archivo: File pendiente, stream }
  const propInput = document.createElement('input');
  propInput.type = 'file'; propInput.hidden = true; document.body.appendChild(propInput);
  function pararPrevia() {
    if (prop && prop.stream) { prop.stream.getTracks().forEach((t) => t.stop()); prop.stream = null; }
    if (prop && prop.url) { URL.revokeObjectURL(prop.url); prop.url = ''; }
    if (prop && prop.ctx) { try { prop.ctx.close(); } catch { /* ya */ } prop.ctx = null; }
    $('propPrev').innerHTML = '';
  }
  const fila = (label, html) => `<label class="prop-row"><span>${label}</span><div>${html}</div></label>`;
  async function pintarPrevia() {
    if (!prop) return;
    pararPrevia();
    const box = $('propPrev'), f = prop.fuente, cam = prop.cam;
    const vacio = (t) => { box.innerHTML = `<div class="prop-vacio">${t}</div>`; };
    const conStream = async (pedir) => {
      vacio('Cargando…');
      try {
        const st = await pedir();
        if (!prop || prop.fuente !== f) { st.getTracks().forEach((t) => t.stop()); return; }
        prop.stream = st;
        if (st.getVideoTracks().length) { const v = document.createElement('video'); v.muted = true; v.autoplay = true; v.playsInline = true; v.srcObject = st; box.innerHTML = ''; box.appendChild(v); }
        else { // audio: barras
          const cv = document.createElement('canvas'); cv.width = 600; cv.height = 200; box.innerHTML = ''; box.appendChild(cv);
          const ctx = new AudioContext(); prop.ctx = ctx; const an = ctx.createAnalyser(); an.fftSize = 64; ctx.createMediaStreamSource(st).connect(an);
          const d = new Uint8Array(an.frequencyBinCount), g = cv.getContext('2d');
          const dib = () => { if (!prop || prop.ctx !== ctx) return; requestAnimationFrame(dib); an.getByteFrequencyData(d); g.clearRect(0, 0, 600, 200); const N = 24, w = 600 / N; for (let i = 0; i < N; i++) { const h = Math.max(4, d[i] / 255 * 180); g.fillStyle = '#41aca4'; g.beginPath(); g.roundRect(i * w + w * .2, (200 - h) / 2, w * .6, h, 4); g.fill(); } };
          dib();
        }
      } catch (err) {
        const n = err && err.name;
        vacio(n === 'NotReadableError' || n === 'AbortError' ? 'No hay señal: la cámara está apagada o la usa otro programa'
          : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'No se encuentra el dispositivo: revisa que esté conectado'
          : err && err.code === 'nowin' ? 'La ventana no está abierta'
          : n === 'NotAllowedError' ? 'Sin permiso para ver esta fuente' : 'No se pudo ver esta fuente');
      }
    };
    if (f && f.tipo === 'archivo') {
      const src = prop.archivo ? (prop.url = URL.createObjectURL(prop.archivo)) : f.media ? '/media/' + f.media.file : '';
      const tipo = prop.archivo ? prop.archivo.type : f.media ? (f.media.audio ? 'audio/' : f.media.kind === 'video' ? 'video/' : 'image/') : '';
      if (!src) return vacio('Elige un archivo con «Examinar…»');
      if (/^audio\//.test(tipo)) { box.innerHTML = '<div class="prop-vacio">♪ Audio</div>'; const au = new Audio(src); au.controls = true; au.className = 'prop-audio'; box.appendChild(au); return; }
      if (/^video\//.test(tipo)) { const v = document.createElement('video'); v.src = src; v.muted = true; v.autoplay = true; v.loop = true; v.playsInline = true; box.innerHTML = ''; box.appendChild(v); return; }
      const im = new Image(); im.src = src; box.innerHTML = ''; box.appendChild(im); return;
    }
    if (f && f.tipo === 'web') {
      if (!f.url) return vacio('Escribe la dirección de la página');
      const w = document.createElement('div'); w.className = 'prop-web'; const fr = document.createElement('iframe'); fr.src = f.url; fr.referrerPolicy = 'strict-origin-when-cross-origin'; w.appendChild(fr); box.innerHTML = ''; box.appendChild(w);
      const ajustar = () => { const k = box.clientWidth / 1920; fr.style.transform = `scale(${k})`; };
      ajustar(); return;
    }
    if (f) return conStream(() => fuenteStream(f));
    if (cam && !cam.atem && cam.deviceId) return conStream(() => liveStream({ deviceId: cam.deviceId }));
    vacio('Sin vista previa');
  }
  async function abrirPropiedades(key, nuevoTipo) {
    const id = key && key.startsWith('cam:') ? key.slice(4) : '';
    const cam = id ? cameras.find((c) => c.deviceId === id) : null;
    if (key && key.startsWith('atem:')) { toastMsg('Las entradas del ATEM se configuran en el ATEM'); return; }
    if (cam && cam.falta) { toastMsg('El ATEM Mini se configura en el ATEM; aquí aparece solo'); return; }
    if (key && !cam) return;
    const fuente = cam && cam.fuente ? { ...cam.fuente } : nuevoTipo ? { tipo: 'archivo', id: rid(), nombre: '', clase: nuevoTipo, loop: true, fit: 'contain' } : null;
    prop = { key, cam, fuente, nueva: !!nuevoTipo, archivo: null };
    const nombre = fuente ? fuente.nombre : cam.name;
    $('propTitle').textContent = nuevoTipo ? (nuevoTipo === 'imagen' ? 'Nueva fuente · Imagen' : 'Nueva fuente · Multimedia') : `Propiedades de «${nombre}»`;
    $('propErr').textContent = '';
    $('propOk').textContent = nuevoTipo ? 'Agregar' : 'Aceptar';
    let html = fila('Nombre', `<input id="propName" type="text" maxlength="60" value="${esc(nombre || '')}" autocomplete="off" spellcheck="false">`);
    if (fuente && fuente.tipo === 'archivo') {
      html += fila('Archivo', `<div class="prop-file"><input id="propFile" type="text" readonly value="${esc(fuente.media ? fuente.media.name : '')}" placeholder="Ningún archivo"><button type="button" class="mini" id="propBrowse">Examinar…</button></div>`);
      const esVideo = !fuente.media || fuente.media.kind === 'video';
      html += fila('Ajuste', `<select id="propFit"><option value="contain">Encajar (se ve completo)</option><option value="cover">Llenar (sin bordes)</option></select>`);
      if (fuente.clase !== 'imagen' && esVideo) html += fila('', `<span class="prop-check"><input type="checkbox" id="propLoop" ${fuente.loop !== false ? 'checked' : ''}> Repetir</span>`);
    } else if (fuente && fuente.tipo === 'web') {
      html += fila('URL', `<input id="propUrl" type="url" value="${esc(fuente.url || '')}" placeholder="https://…" autocomplete="off" spellcheck="false">`);
    } else if (fuente && fuente.tipo === 'pantalla') {
      const list = bridge && bridge.capturas ? await bridge.capturas(false) : [];
      const orden = [...list.filter((x) => x.pantalla), ...list.filter((x) => !x.pantalla)];
      prop.capturas = orden;
      const actual = orden.find((x) => x.id === fuente.captura) || orden.find((x) => x.name === fuente.ventana);
      html += fila('Captura', `<select id="propCap">${actual ? '' : `<option value="">${esc(fuente.ventana || '—')} (no está abierta)</option>`}${orden.map((x, i) => `<option value="${i}" ${x === actual ? 'selected' : ''}>${esc(x.pantalla ? 'Pantalla · ' + x.name : x.name)}</option>`).join('')}</select>`);
    } else if (fuente && fuente.tipo === 'audio') {
      let ins = [];
      try { ins = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications'); } catch { /* sin acceso */ }
      html += fila('Sonido', `<select id="propAud"><option value="sistema">Todo el sonido de la PC</option>${ins.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === fuente.entrada ? 'selected' : ''}>${esc((d.label || 'Entrada ' + (i + 1)).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, ''))}</option>`).join('')}</select>`);
    } else if (fuente && fuente.tipo === 'video') {
      let cams = [];
      try { cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch { /* sin acceso */ }
      html += fila('Dispositivo', `<select id="propDev">${cams.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === fuente.deviceId ? 'selected' : ''}>${esc((d.label || 'Cámara ' + (i + 1)).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, ''))}</option>`).join('')}</select>`);
      html += fila('Resolución', `<select id="propRes"><option value="1080">1080p</option><option value="720" ${Number(fuente.alto) === 720 ? 'selected' : ''}>720p</option></select>`);
    }
    $('propForm').innerHTML = html;
    if ($('propFit')) $('propFit').value = fuente.fit || 'contain';
    if (fuente && fuente.tipo === 'audio' && $('propAud')) $('propAud').value = fuente.entrada || 'sistema';
    $('propModal').classList.add('open');
    pintarPrevia();
    // Cambios que se ven al momento en la vista previa.
    const on = (id, ev, fn) => { if ($(id)) $(id).addEventListener(ev, fn); };
    on('propBrowse', 'click', () => { propInput.accept = ACEPTA[fuente.clase] || ACEPTA.multimedia + ',image/*'; propInput.value = ''; propInput.click(); });
    on('propUrl', 'change', () => { let u = $('propUrl').value.trim(); if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u; prop.fuente.url = u; pintarPrevia(); });
    on('propUrl', 'keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') { k.preventDefault(); $('propUrl').dispatchEvent(new Event('change')); } });
    on('propCap', 'change', () => { const x = prop.capturas[Number($('propCap').value)]; if (!x) return; Object.assign(prop.fuente, { captura: x.id, esPantalla: x.pantalla, display: x.display, ventana: x.name }); pintarPrevia(); });
    on('propAud', 'change', () => { prop.fuente.entrada = $('propAud').value; pintarPrevia(); });
    on('propDev', 'change', () => { prop.fuente.deviceId = $('propDev').value; pintarPrevia(); });
    on('propRes', 'change', () => { prop.fuente.alto = Number($('propRes').value); pintarPrevia(); });
    on('propName', 'keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') $('propOk').click(); });
    if (nuevoTipo) setTimeout(() => $('propBrowse').click(), 80); // como en OBS: se elige el archivo enseguida
    else setTimeout(() => $('propName').select(), 60);
  }
  propInput.addEventListener('change', () => {
    const file = propInput.files && propInput.files[0];
    if (!file || !prop) return;
    prop.archivo = file;
    $('propFile').value = file.name;
    const base = file.name.replace(/\.[^.]+$/, '');
    if (!$('propName').value.trim() || prop.nueva) $('propName').value = base.slice(0, 60);
    pintarPrevia();
  });
  function cerrarPropiedades() { pararPrevia(); prop = null; $('propModal').classList.remove('open'); }
  $('propCancel').addEventListener('click', cerrarPropiedades);
  $('propModal').addEventListener('click', (e) => { if (e.target === $('propModal')) cerrarPropiedades(); });
  $('propOk').addEventListener('click', async () => {
    if (!prop) return;
    const nombre = $('propName').value.replace(/\s+/g, ' ').trim();
    const f = prop.fuente;
    if (!f) { // cámara detectada: solo el nombre
      Timer.actions.setNombreFuente(prop.key, nombre === prop.cam.origName ? '' : nombre);
      toastMsg(`Nombre: ${nombre || prop.cam.origName || prop.cam.name}`);
      cerrarPropiedades();
      return;
    }
    if (f.tipo === 'archivo') {
      if (prop.archivo) {
        $('propOk').disabled = true; $('propOk').textContent = 'Subiendo…';
        const it = await uploadBlob(prop.archivo, prop.archivo.name, '&fuente=1');
        $('propOk').disabled = false; $('propOk').textContent = prop.nueva ? 'Agregar' : 'Aceptar';
        if (!it) { $('propErr').textContent = 'No se pudo subir el archivo.'; return; }
        f.media = { id: it.id, file: it.file, kind: it.kind, name: it.name, audio: !!it.audio };
        loadItems();
      }
      if (!f.media) { $('propErr').textContent = 'Elige un archivo con «Examinar…».'; return; }
      f.fit = $('propFit') ? $('propFit').value : 'contain';
      if ($('propLoop')) f.loop = $('propLoop').checked;
    }
    if (f.tipo === 'web') {
      let url = ($('propUrl').value || '').trim();
      if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
      try { const u = new URL(url); if (!u.hostname.includes('.')) throw 0; f.url = u.href; } catch { $('propErr').textContent = 'Escribe una dirección válida.'; return; }
    }
    f.nombre = nombre || (f.media ? f.media.name : 'Fuente');
    const lista = Timer.state.fuentes || [];
    Timer.actions.setFuentes(prop.nueva ? [...lista, f] : lista.map((x) => (x.id === f.id ? f : x)));
    toastMsg(prop.nueva ? `Fuente agregada: ${f.nombre}` : 'Cambios guardados');
    cerrarPropiedades();
  });

  // Ventana para configurar la fuente nueva.
  const TITULOS = { pantalla: 'Captura de pantalla', audio: 'Captura de salida de audio', video: 'Dispositivo de captura de video', web: 'Navegador' };
  let nueva = null; // { tipo, ...datos elegidos }
  const rid = () => Math.random().toString(36).slice(2, 10);
  const nombreLibre = (base) => { const usados = new Set((Timer.state.fuentes || []).map((f) => f.nombre)); let n = base, i = 2; while (usados.has(n)) n = `${base} ${i++}`; return n; };
  async function abrirFuente(tipo) {
    nueva = { tipo };
    $('srcTitle').textContent = TITULOS[tipo];
    $('srcErr').textContent = '';
    $('srcName').value = nombreLibre(TITULOS[tipo]);
    const body = $('srcBody');
    body.innerHTML = '<div class="srcm-sub">Cargando…</div>';
    $('srcModal').classList.add('open');
    const elegir = (cont, el) => { cont.querySelectorAll('.src-opt').forEach((x) => x.classList.toggle('on', x === el)); };
    if (tipo === 'pantalla') {
      const list = bridge && bridge.capturas ? await bridge.capturas(true) : [];
      if (!list.length) { body.innerHTML = '<div class="srcm-sub">No se encontraron pantallas ni ventanas.</div>'; return; }
      const orden = [...list.filter((x) => x.pantalla), ...list.filter((x) => !x.pantalla)];
      body.innerHTML = '<div class="srcm-sub">Elige una pantalla o una ventana</div><div class="src-grid" id="srcGrid">' +
        orden.map((x, i) => `<button type="button" class="src-opt" data-i="${i}" title="${esc(x.name)}"><img src="${x.mini}" alt=""><span>${esc(x.name)}</span></button>`).join('') + '</div>';
      $('srcGrid').addEventListener('click', (e) => {
        const b = e.target.closest('.src-opt'); if (!b) return;
        const x = orden[Number(b.dataset.i)];
        elegir($('srcGrid'), b);
        nueva = { tipo, captura: x.id, esPantalla: x.pantalla, display: x.display, ventana: x.name, icono: x.pantalla ? '' : (x.icono || '') };
        if (/^(Captura de pantalla|Pantalla|Ventana)/.test($('srcName').value)) $('srcName').value = nombreLibre(x.pantalla ? 'Pantalla ' + (x.name.replace(/\D+/g, '') || '') : x.name.split(' - ').pop().slice(0, 40));
      });
    } else if (tipo === 'audio') {
      let ins = [];
      try { ins = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications'); } catch { /* sin acceso */ }
      const opts = [{ id: 'sistema', name: 'Todo el sonido de la PC', sub: 'Lo que suena en la computadora (YouTube, otro programa…)' },
        ...ins.map((d, i) => ({ id: d.deviceId, name: (d.label || `Entrada ${i + 1}`).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, ''), sub: 'Entrada de audio' }))];
      body.innerHTML = '<div class="srcm-sub">¿Qué sonido?</div><div class="src-list" id="srcList">' +
        opts.map((o, i) => `<button type="button" class="src-opt" data-i="${i}">${esc(o.name)}<small>${esc(o.sub)}</small></button>`).join('') + '</div>';
      $('srcList').addEventListener('click', (e) => {
        const b = e.target.closest('.src-opt'); if (!b) return;
        const o = opts[Number(b.dataset.i)];
        elegir($('srcList'), b);
        nueva = { tipo, entrada: o.id };
        if (/^(Captura de salida de audio|Audio)/.test($('srcName').value)) $('srcName').value = nombreLibre(o.id === 'sistema' ? 'Audio de la PC' : o.name.slice(0, 40));
      });
    } else if (tipo === 'video') {
      let cams = [];
      try { cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); } catch { /* sin acceso */ }
      if (!cams.length) { body.innerHTML = '<div class="srcm-sub">No hay cámaras ni capturadoras conectadas.</div>'; return; }
      body.innerHTML = '<label class="src-field"><span>Dispositivo</span><select id="srcDev">' +
        cams.map((d, i) => `<option value="${esc(d.deviceId)}">${esc((d.label || `Cámara ${i + 1}`).replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, ''))}</option>`).join('') +
        '</select></label><div class="srcm-sub">Resolución</div><div class="src-seg" id="srcRes"><button type="button" data-alto="1080" class="on">1080p</button><button type="button" data-alto="720">720p</button></div>';
      const sync = () => { nueva = { tipo, deviceId: $('srcDev').value, alto: Number($('srcRes').querySelector('.on').dataset.alto) }; };
      $('srcDev').addEventListener('change', () => { sync(); if (/^(Dispositivo de captura de video|Cámara)/.test($('srcName').value)) $('srcName').value = nombreLibre($('srcDev').selectedOptions[0].textContent.slice(0, 40)); });
      $('srcRes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('srcRes').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); sync(); });
      sync();
      $('srcName').value = nombreLibre($('srcDev').selectedOptions[0].textContent.slice(0, 40));
    } else if (tipo === 'web') {
      body.innerHTML = '<label class="src-field"><span>Dirección de la página</span><input id="srcUrl" type="url" placeholder="https://…" autocomplete="off" spellcheck="false"></label>';
      setTimeout(() => $('srcUrl').focus(), 60);
      $('srcUrl').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('srcOk').click(); });
    }
  }
  const cerrarFuente = () => { $('srcModal').classList.remove('open'); nueva = null; };
  $('srcCancel').addEventListener('click', cerrarFuente);
  $('srcModal').addEventListener('click', (e) => { if (e.target === $('srcModal')) cerrarFuente(); });
  $('srcName').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('srcOk').click(); });
  $('srcOk').addEventListener('click', () => {
    if (!nueva) return;
    const nombre = $('srcName').value.trim() || TITULOS[nueva.tipo];
    if (nueva.tipo === 'pantalla' && !nueva.captura) { $('srcErr').textContent = 'Elige una pantalla o una ventana.'; return; }
    if (nueva.tipo === 'audio' && !nueva.entrada) { $('srcErr').textContent = 'Elige qué sonido.'; return; }
    if (nueva.tipo === 'web') {
      let url = ($('srcUrl').value || '').trim();
      if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
      try { const u = new URL(url); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw 0; url = u.href; } catch { $('srcErr').textContent = 'Escribe una dirección válida, por ejemplo https://ejemplo.com'; return; }
      nueva.url = url;
    }
    const f = { ...nueva, id: rid(), nombre };
    Timer.actions.setFuentes([...(Timer.state.fuentes || []), f]);
    cerrarFuente();
    toastMsg(`Fuente agregada: ${nombre}`);
  });
  // Escenas, fuentes y archivos se pueden arrastrar hasta un monitor.
  for (const id of ['sceneStrip', 'liveSources', 'fileGrid']) {
    $(id).addEventListener('dragstart', (e) => {
      const b = e.target.closest('[data-scene]');
      if (!b) return;
      e.dataTransfer.setData('application/x-escena', b.dataset.scene);
      e.dataTransfer.effectAllowed = 'copy';
    });
  }
  // Ordenar arrastrando dentro de Output › Fuentes (archivos y cámaras). Se recuerda en este equipo.
  window.makeDragSortable($('fileGrid'), {
    item: '.file', key: (el) => el.dataset.id,
    onEnd(ids) { window.saveOrder('medios-archivos-orden', ids); },
  });
  window.makeDragSortable($('liveSources'), {
    item: '.scene', key: (el) => el.dataset.scene,
    onEnd(keys) { window.saveOrder('medios-camaras-orden', keys); $('liveSources').dataset.sig = ''; renderScenes(); },
  });
  const isSceneDrag = (e) => [...e.dataTransfer.types].includes('application/x-escena');
  const clearDropMark = () => document.querySelectorAll('.slot.drop-over').forEach((c) => c.classList.remove('drop-over'));
  $('slotGrid').addEventListener('dragover', (e) => {
    const card = e.target.closest('[data-slot]');
    if (!card || !isSceneDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!card.classList.contains('drop-over')) { clearDropMark(); card.classList.add('drop-over'); }
  });
  $('slotGrid').addEventListener('dragleave', (e) => { if (!$('slotGrid').contains(e.relatedTarget)) clearDropMark(); });
  $('slotGrid').addEventListener('drop', (e) => {
    const card = e.target.closest('[data-slot]');
    clearDropMark();
    if (!card || !isSceneDrag(e)) return;
    const i = Number(card.dataset.slot);
    selectSlot(i);
    applyScene(i, e.dataTransfer.getData('application/x-escena'), { keep: true });
  });

  // Cámaras y capturadoras USB del PC. El ATEM aparece como «Blackmagic Design».
  let camDetectadas = [];
  // Cámaras detectadas + fuentes agregadas (Output › + Agregar), con el nombre que les pusiste.
  function armarCamaras() {
    const nombres = Timer.state.nombresFuentes || {};
    const propias = (Timer.state.fuentes || []).map((f) => ({ deviceId: 'src:' + f.id, name: f.nombre || 'Fuente', fuente: f, propia: true }));
    cameras = [...camDetectadas, ...propias].map((c) => (c.propia || !nombres['cam:' + c.deviceId] ? c : { ...c, origName: c.name, name: nombres['cam:' + c.deviceId] }));
    renderScenes();
  }
  let firmaFuentes = '';
  Timer.onChange((s) => {
    const f = JSON.stringify([s.fuentes || [], s.nombresFuentes || {}]);
    if (f !== firmaFuentes) { firmaFuentes = f; armarCamaras(); }
  });
  async function loadCameras() {
    if (!bridge || !navigator.mediaDevices) return;
    const read = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    try {
      let list = await read();
      // Sin permiso todavía los nombres vienen vacíos: basta abrir la cámara un momento.
      if (list.length && !list[0].label) {
        (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach((t) => t.stop());
        list = await read();
      }
      cameras = list.map((d, n) => {
        const atem = /blackmagic|atem/i.test(d.label);
        return { deviceId: d.deviceId, atem, name: atem ? 'ATEM Mini' : d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '') || `Cámara ${n + 1}` };
      }).sort((a, b) => b.atem - a.atem);
    } catch { cameras = []; }
    // Sin su USB, el ATEM Mini queda igual en la lista (con el punto rojo, o verde si está por red).
    if (!cameras.some((c) => c.atem)) cameras.unshift({ deviceId: 'atem', atem: true, falta: true, name: 'ATEM Mini' });
    // PowerPoint: la presentación a pantalla completa (no la vista del moderador ni el editor).
    if (bridge && bridge.pptSource) cameras.push({ deviceId: PPT_ID, ppt: true, name: 'PowerPoint (presentación)' });
    camDetectadas = cameras;
    armarCamaras();
  }
  loadCameras();
  if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', loadCameras);

  // ---- ATEM Mini por red ----
  function renderAtem() {
    const a = atemNow;
    $('atemBtn').classList.toggle('ok', a.connected);
    $('atemText').textContent = a.connected ? (a.model || 'ATEM') : 'ATEM';
    if (document.activeElement !== $('atemIp') && a.ip) $('atemIp').value = a.ip;
    $('atemStatus').className = 'atem-status' + (a.connected ? ' ok' : '');
    $('atemStatus').textContent = a.connected ? `Conectado · ${a.model || 'ATEM'} · ${a.inputs.length} entradas`
      : a.ip ? `Intentando conectar con ${a.ip}…` : 'Sin conectar';
    $('atemInputs').innerHTML = a.inputs.map((inp) =>
      `<button type="button" data-input="${inp.id}" class="${inp.id === a.program ? 'pgm' : ''}" title="${esc(inp.name)}">${esc(inp.name)}</button>`).join('');
    renderSlots();
  }
  function setAtem(info) { atemNow = info; renderAtem(); renderScenes(); }
  if (bridge && bridge.atemInfo) {
    bridge.atemInfo().then(setAtem);
    bridge.onAtem(setAtem);
  } else {
    $('atemBtn').hidden = true;
  }
  $('atemBtn').addEventListener('click', () => $('atemModal').classList.add('open'));
  $('atemClose').addEventListener('click', () => $('atemModal').classList.remove('open'));
  $('atemGo').addEventListener('click', () => bridge.atemConnect($('atemIp').value));
  $('atemIp').addEventListener('keydown', (e) => { if (e.key === 'Enter') bridge.atemConnect(e.target.value); });
  $('atemFind').addEventListener('click', async () => {
    $('atemFind').disabled = true;
    $('atemStatus').className = 'atem-status';
    $('atemStatus').textContent = 'Buscando en la red…';
    const found = await bridge.atemScan();
    $('atemFind').disabled = false;
    if (found.length) { $('atemIp').value = found[0]; bridge.atemConnect(found[0]); }
    else $('atemStatus').textContent = 'No se encontró ningún ATEM en la red de este PC';
  });
  $('atemInputs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-input]');
    if (b) bridge.atemInput(Number(b.dataset.input));
  });

  // ---- ShortCuts: Ctrl + número pone o quita una escena; Alt + número elige la salida ----
  // Solo con Output abierto: antes funcionaban desde cualquier pestaña y se cruzaban con los de
  // Letras de cantos (Ctrl + número también va a una parte del canto).
  function onShortcut(e) {
    if (document.body.classList.contains('solo-letras') || !isOpen()) return;
    // En Letras de cantos, Ctrl + 1…5 (o el que se haya grabado) va a una parte del canto.
    if (window.esAtajoDeParte && window.esAtajoDeParte(e)) return;
    // Mientras se graba un atajo en ⚙, ninguna tecla hace otra cosa.
    if (window.grabandoAtajo) return;
    // Con la Biblia abierta, si la tecla también es «Quitar el versículo» (Ctrl+Q), es para el versículo.
    if (atajoEs(e, 'anuncio-quitar') && atajoEs(e, 'biblia-quitar') && !document.querySelector('[data-section="biblia"]')?.hidden) return;
    if (atajoEs(e, 'anuncio-quitar')) { e.preventDefault(); quitarAnuncio(); return; }
    if (atajoEs(e, 'salida-stop')) { e.preventDefault(); stopSlot(selSlot); return; }
    for (let n = 1; n <= 9; n++) {
      if (atajoEs(e, 'salida-' + n)) {
        e.preventDefault();
        const i = outputSlots(Timer.state)[n - 1];
        if (i == null) return;
        selectSlot(i);
        toastMsg(`Salida: ${SLOT_NAMES[i]}`);
        return;
      }
      if (atajoEs(e, 'escena-' + n)) {
        e.preventDefault();
        const sc = sceneList()[n - 1];
        if (sc) applyScene(selSlot, sc.key);
        else toastMsg(`No hay escena ${n}`);
        return;
      }
    }
  }
  document.addEventListener('keydown', onShortcut);
  // Los atajos también funcionan con el foco dentro del panel de control o de una vista.
  const hookFrame = (f) => { try { f.contentWindow.addEventListener('keydown', onShortcut); } catch { /* sin acceso */ } };
  document.querySelectorAll('iframe').forEach((f) => { hookFrame(f); f.addEventListener('load', () => hookFrame(f)); });

  function renderKeys() {
    const row = (k, t) => `<div class="key-row"><kbd>${esc(k)}</kbd><span title="${esc(t)}">${esc(t)}</span></div>`;
    const group = (t) => `<div class="keys-group">${t}</div>`;
    const list = sceneList().slice(0, 9);
    $('keysList').innerHTML =
      group('Elegir la salida') + outputSlots(Timer.state).map((i, n) => row(`Alt + ${n + 1}`, SLOT_NAMES[i])).join('') +
      group('Poner o quitar una escena en la salida elegida') + list.map((sc, n) => row(`Ctrl + ${n + 1}`, sc.name)).join('') +
      row('Ctrl + 0', 'Quitar señal de la salida elegida') +
      group('Archivos') + row('Enter', 'El archivo elegido a las salidas marcadas en Controles') + row('Ctrl + Q', 'Quitar el archivo y volver a como estaba') +
      group('En Output') + row('Espacio', 'Reproducir o pausar el video') + row('Doble clic', 'Poner un archivo en la salida elegida') +
      group('En Letras de cantos') + row('← →', 'Cambiar de diapositiva') + row('Esc', 'Quitar la letra (o cancelar la selección)') + row('Ctrl + 1…5', 'Ir a Verso 1, Pre-coro, Coro, Puente o Final (se cambian en ⚙)') +
      row('Shift + clic', 'Elegir un rango de diapositivas para ponerles su parte') + row('Ctrl + clic', 'Elegir diapositivas sueltas (otra vez: quitarla)') + row('Ctrl + A', 'Elegir todas las diapositivas del canto') +
      row('Ctrl + C / X / V', 'Copiar, cortar y pegar diapositivas (con su parte)') + row('Ctrl + Z / Y', 'Deshacer / rehacer el último cambio del canto') +
      group('En toda la app') + row('Ctrl + Tab', 'Siguiente sección');
  }
  $('keysBtn').addEventListener('click', () => { renderKeys(); $('keysModal').classList.add('open'); });
  $('keysClose').addEventListener('click', () => $('keysModal').classList.remove('open'));

  function patchSlotMedia(i, patch) {
    const m = slotsOf(Timer.state)[i].media;
    if (m) patchTake(m.take, patch);
  }

  $('slotGrid').addEventListener('change', (e) => {
    const card = e.target.closest('[data-slot]');
    if (!card) return;
    const i = Number(card.dataset.slot);
    const v = e.target.value;
    const role = e.target.dataset.role;
    // Solo las listas de la salida cambian su escena (no el campo del lápiz al renombrarla).
    if (!['dest', 'bglink', 'source', 'pchdmi'].includes(role)) return;
    if (role === 'pchdmi') {
      const dest = String(slotsOf(Timer.state)[i].dest || '');
      if (!dest.startsWith('pc:') || v === '') return;
      const id = dest.slice(3);
      const info = (Timer.state.remotoInfo || {})[id] || {};
      const p = (info.pantallas || []).find((x) => String(x.id) === v);
      Timer.actions.setRemotoHdmi(id, Number(v));
      const online = netPcs.some((d) => d.id === id && d.online);
      toastMsg(!online ? `La laptop está desconectada: ${p ? `saldrá por «${p.nombre || 'Pantalla ' + p.n}»` : 'su HDMI quedará apagado'} cuando se conecte`
        : p ? `🖥 HDMI de «${info.nombre || 'la laptop'}» → ${p.nombre || 'Pantalla ' + p.n}${p.control ? ' (tapa la ventana de las letras)' : ''}` : `HDMI de «${info.nombre || 'la laptop'}» apagado`);
      e.target.blur();
      return;
    }
    if (role === 'dest') {
      const before = slotsOf(Timer.state)[i].dest || '';
      Timer.actions.setSlot(i, { dest: v });
      // Una TV de la red: se abre la salida en su navegador (la que deja de usarse se cierra).
      if (bridge && before.startsWith('tv:') && before !== v && bridge.tvClose) bridge.tvClose(before.slice(3));
      if (bridge && v.startsWith('tv:')) {
        toastMsg(`Abriendo ${SLOT_NAMES[i]} en la TV… si la TV muestra un aviso, acéptalo`);
        bridge.tvShow(v.slice(3), 'salida').then((r) => toastMsg(r.ok ? `📺 ${SLOT_NAMES[i]} ya se ve en la TV` : `No se pudo abrir en la TV: ${r.error}`));
      // Elegir una pantalla HDMI la enciende como salida.
      // El HDMI de otra PC (Letras remoto): esa PC ya la muestra sola, aquí no se abre nada.
      } else if (v.startsWith('pc:')) {
        const pc = netPcs.find((d) => 'pc:' + d.id === v);
        toastMsg(pc && !pc.pantalla ? `${SLOT_NAMES[i]} va a «${pc.nombre}»: elige su HDMI en la lista de al lado` : `🖥 ${SLOT_NAMES[i]} se ve en «${pc ? pc.nombre : 'la PC remota'}»`);
      } else if (bridge && v && v !== 'red') bridge.setOutput(v, true);
    } else if (role === 'bglink') {
      Timer.actions.setSlot(i, { bgLink: v === 'fondo' });
      if (v === 'fondo' && !fondoBackground(Timer.state)) toastMsg('Elige qué mostrar en la salida «Fondo»');
    } else if (v.startsWith('media:')) {
      const it = items.find((x) => x.id === v.slice(6));
      // En el Fondo, imágenes y videos llenan la pantalla y los videos se repiten.
      if (it) { Timer.actions.setSlot(i, { source: 'media', media: newTake(it, i === FONDO ? { fit: 'cover', loop: true } : comoSale(it.id)) }); sonidoEn(i, it); }
    } else {
      Timer.actions.setSlot(i, { source: v, media: null });
    }
    e.target.blur();
  });

  $('slotGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('[data-slot]');
    if (card) selectSlot(Number(card.dataset.slot));
    if (!btn || !card) return;
    const i = Number(card.dataset.slot);
    const m = slotsOf(Timer.state)[i].media;
    const act = btn.dataset.act;
    if (act === 'stop') {
      stopSlot(i);
    } else if (act === 'remove') {
      if (!confirm(`¿Quitar la salida «${SLOT_NAMES[i]}»? Se cierra su pantalla.`)) return;
      const d0 = slotsOf(Timer.state)[i].dest || '';
      if (bridge && d0 && !d0.startsWith('pc:')) bridge.setOutput(d0, false);
      Timer.actions.removeOutput();
      if (selSlot === i) selSlot = 1;
      setTimeout(() => renderSlots(), 50);
      toastMsg('Salida quitada');
    } else if (act === 'rename') {
      renameSlot(i);
    } else if (act === 'send') {
      const media = takeSelected();
      if (!media) { toastMsg('Primero elige un archivo en Fuentes'); return; }
      Timer.actions.setSlot(i, { source: 'media', media: i === FONDO ? { ...media, loop: true } : media });
      const sl = slotsOf(Timer.state)[i];
      toastMsg(i === FONDO ? `«${media.name}» es ahora el Fondo (actívalo como 2ª fuente en Pantalla 2 o Anexo)`
        : sl.dest ? `«${media.name}» enviado a ${SLOT_NAMES[i]}` : `Enviado a ${SLOT_NAMES[i]}: elige en ella «Enviar a» para verlo en una pantalla`);
    } else if (act === 'obs') {
      // En OBS/vMix: «Fuente de navegador» con este enlace; lo transparente se ve transparente.
      const url = `${Timer.urls[0] || location.origin}/pantalla?alfa&out=slot:${i}`;
      navigator.clipboard.writeText(url).then(() => toastMsg(`Enlace de ${SLOT_NAMES[i]} para OBS copiado`), () => toastMsg(url));
    } else if (act === 'transparent') {
      Timer.actions.setSlot(i, { transparent: !slotsOf(Timer.state)[i].transparent });    } else if (act === 'play' && m) {
      const pos = livePos(m);
      if (m.playing) patchSlotMedia(i, { playing: false, offset: pos });
      else {
        const ended = m.duration && !m.loop && pos >= m.duration - 0.1;
        patchSlotMedia(i, { playing: true, startedAt: Timer.now() + PLAY_LEAD_MS, offset: ended ? 0 : pos });
      }
    } else if (act === 'restart' && m) {
      patchSlotMedia(i, { playing: true, startedAt: Timer.now() + PLAY_LEAD_MS, offset: 0 });
    } else if (act === 'loop' && m) {
      cambiarBucle(m);
    } else if (act === 'sound') {
      audioManual('slot' + i);
    }
  });
  $('liveSound').addEventListener('click', () => audioManual('main'));

  // ---- Enviar a la tablet (apartado Temporizador) ----
  // La tablet muestra state.screen; nada de esto cambia las salidas HDMI.
  // Orden de las Fuentes elegido arrastrando (se recuerda en este equipo). Las que no están en el
  // orden guardado (una cámara nueva, por ejemplo) van al final.
  const SRC_ORDER_KEY = 'medios-fuentes-orden';
  function srcOrder() { try { return JSON.parse(localStorage.getItem(SRC_ORDER_KEY) || '[]'); } catch { return []; } }
  function tabletList() {
    const order = srcOrder();
    const list = baseSources();
    if (!order.length) return list;
    const pos = (k) => { const i = order.indexOf(k); return i < 0 ? 1e6 + list.findIndex((x) => x.key === k) : i; };
    return list.slice().sort((a, b) => pos(a.key) - pos(b.key));
  }
  function baseSources() {
    return [
      { key: 'timer', name: 'Temporizador', art: '⏱', cls: 'tim' },
      { key: 'timerfull', name: 'Temporizador completo', art: '⏲', cls: 'tim full' },
      { key: 'lyrics', name: 'Letra', art: 'Aa', cls: 'lyr' },
      { key: 'fondo', name: 'Fondo', art: '', cls: 'fondo' },
      { key: 'msg', name: 'Mensaje', art: '✎', cls: 'tim' },
      { key: 'black', name: 'Negro', art: '' },
      // Apartados de Archivos: la capa usa el archivo que tenga el apartado al pasar en vivo.
      ...apartados().map((a) => ({ key: 'ap:' + a.id, name: `Apartado «${a.nombre}»`, art: '📌', cls: 'tim' })),
      ...sceneList().slice(FIXED_SCENES),
    ];
  }
  // Capa del estudio (Preview) que corresponde a una fuente.
  function sourceLayer(key) {
    const sc = tabletList().find((x) => x.key === key);
    if (!sc) return null;
    if (key === 'timer') return { kind: 'timer', name: 'Temporizador' };
    if (key === 'timerfull') return { kind: 'timerfull', name: 'Temporizador completo' };
    if (key === 'lyrics') return { kind: 'lyrics', name: 'Letra' };
    if (key === 'black') return { kind: 'black', name: 'Negro' };
    if (key === 'msg') return { kind: 'msg', name: 'Mensaje', text: 'Bienvenidos' };
    if (key === 'fondo') return { kind: 'fondo', name: 'Fondo', bg: Timer.state.fondoBg || 'motion:0' };
    if (key.startsWith('file:')) {
      const it = items.find((x) => x.id === key.slice(5));
      return it ? { kind: 'file', name: it.name, media: newTake(it, { fit: 'cover', aLaPar: false }) } : null;
    }
    if (key.startsWith('ap:')) {
      const a = apartados().find((x) => x.id === key.slice(3));
      const it = a && a.file && items.find((x) => x.id === a.file);
      if (!it) { toastMsg(`El apartado «${a ? a.nombre : ''}» está vacío: arrastra un archivo ahí (Output › Archivos)`); return null; }
      return { kind: 'file', name: a.nombre, ap: a.id, media: newTake(it, { fit: 'cover', aLaPar: false }) };
    }
    const cam = key.startsWith('cam:') ? cameras.find((c) => c.deviceId === key.slice(4)) : atemCam();
    if (key.startsWith('atem:')) bridge.atemInput(Number(key.slice(5)));
    if (cam && cam.falta) { toastMsg(ATEM_SIN); return null; }
    if (!cam) { toastMsg(`ATEM en «${sc.name}». Conecta su USB-C al PC para usarlo`); return null; }
    if (cam.ppt) {
      // PowerPoint: si la presentación está cargada en MeDios (Biblia › Presentación), la capa
      // muestra sus diapositivas y las sigue al pasarlas. Si no, captura la ventana de PowerPoint (F5).
      const pr = window.MDPresentar;
      const slide = pr && pr.diapositiva ? pr.diapositiva() : '';
      if (!slide && bridge && bridge.pptSource) bridge.pptSource().then((src) => { if (!src) toastMsg('PowerPoint: carga la presentación en Biblia › Presentación, o ábrela en PowerPoint con F5'); }).catch(() => {});
      return { kind: 'camera', name: sc.name, deviceId: cam.deviceId, fit: 'contain', ...(slide ? { slide } : {}) };
    }
    return { kind: 'camera', name: sc.name, deviceId: cam.deviceId };
  }
  function tabletKey() {
    const scr = Timer.state.screen || {};
    if (scr.mode === 'comp') return '';
    const m = scr.media;
    if (scr.mode === 'media' && m) {
      if (m.kind !== 'camera') return 'file:' + m.id;
      const cam = atemCam();
      return cam && cam.deviceId === m.deviceId && atemNow.connected ? 'atem:' + atemNow.program : 'cam:' + m.deviceId;
    }
    return ['lyrics', 'black'].includes(scr.mode) ? scr.mode : 'timer';
  }
  function renderTablet() {
    const box = $('tabletSources');
    if (!box) return;
    const list = tabletList();
    const sig = list.map((sc) => sc.key + sc.name).join('|') + JSON.stringify(apartados());
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      // Como en Output: a la izquierda Escenas y Apartados; a la derecha Fuentes y Archivos.
      const ESC = ['timer', 'timerfull', 'lyrics', 'fondo', 'msg', 'black'];
      const icoArchivo = (it) => (it.kind === 'video' ? ICONOS.pelicula : it.audio ? ICONOS.audio : ICONOS.imagen);
      let k = 0;
      const fila = (sc, ico, sub, num) => `<button type="button" class="es-row" style="--i:${Math.min(k++, 16)}" data-tab="${esc(sc.key)}" title="${esc(sc.name)}">` +
        (ico ? `<span class="es-ico">${ico}</span>` : '') +
        `<span class="es-nm"><b>${esc(sc.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>` +
        `<span class="live-tag">EN VIVO</span>${num ? `<span class="es-n">${num}</span>` : ''}</button>`;
      const escenas = ESC.map((key) => list.find((x) => x.key === key)).filter(Boolean);
      const aps = apartados().map((a) => {
        const it = a.file && items.find((x) => x.id === a.file);
        return fila({ key: 'ap:' + a.id, name: a.nombre }, ICONOS.imagen.replace('<svg', '<svg class="es-ap"'), it ? it.name : 'Vacío');
      });
      const fuentes = list.filter((x) => !ESC.includes(x.key) && !x.key.startsWith('ap:') && !x.key.startsWith('file:'));
      const archivos = list.filter((x) => x.key.startsWith('file:') && x.item);
      const grupo = (tit, html, vacio, cls = '') => `<div class="es-grupo ${cls}"><div class="es-tit">${tit}</div><div class="es-list">${html || `<div class="es-vacio">${vacio}</div>`}</div></div>`;
      box.innerHTML = '<div class="es-cols"><div class="es-col">' +
        grupo('Escenas', escenas.map((sc, n) => fila(sc, '', '', n + 1)).join(''), '', 'es-esc') +
        grupo('Apartados', aps.join(''), 'Sin apartados') +
        '</div><div class="es-col">' +
        grupo('Fuentes', fuentes.map((sc) => fila(sc, sc.ico || (sc.art ? `<i class="es-art">${esc(sc.art)}</i>` : ICONOS.camara), sc.sub || '')).join(''), 'No hay cámaras ni capturas') +
        grupo('Archivos', archivos.map((sc) => fila(sc, icoArchivo(sc.item), sc.item.kind === 'video' ? 'Video' : sc.item.audio ? 'Audio' : 'Imagen')).join(''), 'Aún no hay archivos') +
        '</div></div>';
    }
    const on = tabletKey();
    box.querySelectorAll('[data-tab]').forEach((el) => el.classList.toggle('on-sel', el.dataset.tab === on));
  }
  function sendToTablet(key) {
    const sc = tabletList().find((x) => x.key === key);
    if (!sc || key === tabletKey()) return;
    if (key === 'fondo' || key === 'msg') { toastMsg(`${sc.name}: agrégalo al Preview (un clic) y pásalo en vivo`); return; }
    if (key === 'timerfull') key = 'timer';
    if (['timer', 'lyrics', 'black'].includes(key)) {
      Timer.actions.setScreen({ mode: key });
    } else if (key.startsWith('file:')) {
      const it = items.find((x) => x.id === key.slice(5));
      if (it) Timer.actions.setScreen({ mode: 'media', media: newTake(it, { fit: 'contain' }) });
    } else {
      const cam = key.startsWith('cam:') ? cameras.find((c) => c.deviceId === key.slice(4)) : atemCam();
      if (key.startsWith('atem:')) bridge.atemInput(Number(key.slice(5)));
      if (cam && cam.falta) { toastMsg(ATEM_SIN); return; }
      if (!cam) { toastMsg(`ATEM en «${sc.name}». Conecta su USB-C al PC para enviarlo a la tablet`); return; }
      Timer.actions.setScreen({ mode: 'media', media: camMedia(cam, sc.name) });
    }
    toastMsg(`Tablet: ${sc.name}`);
  }
  // Mantener el clic y arrastrar: cambia el orden de las Fuentes.
  window.makeSortable($('tabletSources'), {
    item: '.src-row',
    onEnd(from, to) {
      const keys = window.moveItem(tabletList().map((x) => x.key), from, to);
      try { localStorage.setItem(SRC_ORDER_KEY, JSON.stringify(keys)); } catch { /* sin almacenamiento */ }
      $('tabletSources').dataset.sig = '';
      renderTablet();
    },
  });
  // Un clic: agrega la fuente como capa al Preview del Estudio (ya no hay tablet: sin doble clic).
  $('tabletSources').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    b.blur();
    if (e.detail > 1) return;
    const layer = sourceLayer(b.dataset.tab);
    if (layer && window.Estudio) window.Estudio.addLayer(layer);
  });
  void sendToTablet;

  // Una cámara o captura HDMI en la tablet: este PC la toma y la manda por la red como
  // imágenes JPEG (unas 15 por segundo). Solo lo hace la app principal, nunca Letras remoto.
  let relay = null;
  async function syncRelay() {
    const s = Timer.state;
    // Cámara, captura o PowerPoint que ve un equipo de la red: la tablet (a pantalla completa o
    // en una composición del estudio) o una TV usada como salida.
    const liveOf = (scr) => {
      if (!scr) return null;
      if (scr.mode === 'media' && scr.media && scr.media.kind === 'camera') return scr.media;
      // (La capa de PowerPoint con la presentación de MeDios ya es una imagen: no se captura.)
      if (scr.mode === 'comp' && scr.comp && Array.isArray(scr.comp.layers)) return scr.comp.layers.find((l) => l.kind === 'camera' && !l.hidden && !l.slide) || null;
      return null;
    };
    const tvSlots = slotsOf(s).map((sl, i) => (String(sl.dest || '').startsWith('tv:') ? effectiveScreen(s, 'slot:' + i) : null));
    const m = [effectiveScreen(s, 'red'), ...tvSlots].map(liveOf).find(Boolean);
    const id = bridge && !document.body.classList.contains('solo-letras') && m ? m.deviceId : null;
    if ((relay && relay.id) === id) return;
    if (relay) relay.stop();
    relay = null;
    if (!id) return;
    const r = { id, alive: true, stream: null, stop() { this.alive = false; if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); } };
    relay = r;
    try {
      r.stream = await liveStream({ deviceId: m.deviceId });
    } catch { if (r.alive) toastMsg('No se pudo abrir la señal para enviarla por la red'); return; }
    if (!r.alive) { r.stop(); return; }
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.srcObject = r.stream;
    await v.play().catch(() => {});
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    while (r.alive) {
      const t0 = performance.now();
      let viewers = 1;
      if (v.videoWidth) {
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.72));
        if (blob && r.alive) {
          try { viewers = (await (await fetch('/api/cam', { method: 'POST', body: blob })).json()).viewers; } catch { /* reintenta */ }
        }
      }
      // Sin nadie mirando, se envía poco para no gastar.
      await new Promise((res) => setTimeout(res, Math.max(0, (viewers ? 66 : 500) - (performance.now() - t0))));
    }
  }
  Timer.onChange(syncRelay);

  let lastKey = '';
  Timer.onChange((s) => {
    const scr = s.screen || {};
    const m = liveMedia();
    const key = JSON.stringify([scr.mode, m && m.id, m && m.take, scr.audio, Timer.urls[0], s.slots, s.audioFrom, s.slotNames, s.mirror12, s.links, s.fileDests, s.extraOutputs, s.remotoInfo, s.remotoHdmi]);
    if (key !== lastKey) {
      lastKey = key;
      markFiles();
      if (scr.mode !== 'comp') $('liveName').textContent = m ? m.name : '';
      $('liveTransport').hidden = !m || m.kind !== 'video';
      const vol = Math.round(((scr.audio && scr.audio.volume) ?? 1) * 100);
      if (document.activeElement !== $('volume')) { $('volume').value = vol; $('volVal').textContent = vol + '%'; }
      renderAudioHint();
      renderOutputs(lastDisplays);
    }
  });

  // Los tiempos se muestran en segundos: 10 veces por segundo basta (antes era en cada cuadro de la
  // pantalla, 60 o más veces por segundo, y reescribía los textos aunque no cambiaran).
  let frameT = 0;
  function frame(now) {
    if (now - frameT < 90) { setTimeout(() => requestAnimationFrame(frame), 100 - (now - frameT)); return; }
    frameT = now;
    const m = liveMedia();
    if (m && m.kind === 'video') {
      const pos = livePos(m);
      $('livePlay').textContent = m.playing && !(m.duration && !m.loop && pos >= m.duration - 0.1) ? '⏸' : '▶';
      $('liveTime').textContent = fmt(pos);
      $('liveDur').textContent = m.duration ? fmt(m.duration) : '–:––';
      if (document.activeElement !== $('liveScrub') && m.duration) $('liveScrub').value = (pos / m.duration) * 1000;
    }
    // Los controles de video se activan cuando hay un video al aire en una salida.
    const air = airVideo();
    $('airBar').classList.toggle('idle', !air);
    const SIN_AIR = 'Doble clic en un video de Archivos para ponerlo al aire';
    if (!air && $('airName').textContent !== SIN_AIR) { $('airName').textContent = SIN_AIR; $('airTime').textContent = $('airDur').textContent = '0:00'; $('airTag').hidden = true; $('airScrub').value = 0; }
    if (air) {
      const pos = livePos(air);
      const playing = air.playing && !(air.duration && !air.loop && pos >= air.duration - 0.1);
      $('airPlay').classList.toggle('pausado', !playing);
      const tag = playing ? 'Al aire' : 'En pausa';
      if ($('airTag').textContent !== tag) $('airTag').textContent = tag;
      $('airTag').classList.toggle('pausa', !playing);
      $('airTag').hidden = false;
      if ($('airName').textContent !== air.name) $('airName').textContent = air.name;
      $('airTime').textContent = fmt(pos);
      // A la derecha, lo que falta (con «-»).
      $('airDur').textContent = air.duration ? '-' + fmt(Math.max(0, air.duration - pos)) : '–:––';
      if (document.activeElement !== $('airScrub') && air.duration) $('airScrub').value = (pos / air.duration) * 1000;
      $('airLoop').classList.toggle('on', !!air.loop);
      $('airSound').classList.toggle('on', (Timer.state.audioFrom || 'main') === 'slot' + airSlot(air));
    }
    // Tiempo y botón ⏯ de cada salida con video.
    slotsOf(Timer.state).forEach((slot, i) => {
      const card = slotCard(i);
      const sm = slot.source === 'media' ? slot.media : null;
      if (!card) return;
      const t = card.querySelector('[data-role=time]');
      if (!esVideo(sm)) { if (t.textContent) t.textContent = ''; return; }
      const pos = livePos(sm);
      const txt = fmt(pos) + (sm.duration ? ' / ' + fmt(sm.duration) : '');
      if (t.textContent !== txt) t.textContent = txt;
      const playing = sm.playing && !(sm.duration && !sm.loop && pos >= sm.duration - 0.1);
      const p = card.querySelector('[data-act=play]');
      if (p.textContent !== (playing ? '⏸' : '▶')) p.textContent = playing ? '⏸' : '▶';
    });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---- Imagen Web: buscar en internet y pasar directo a las pantallas (sin descargar) ----
  // Busca a la vez en Wikimedia Commons y Openverse (imágenes libres; no hace falta cuenta).
  // La pantalla muestra la imagen desde su dirección en internet. También sirve pegar el enlace
  // de cualquier imagen (p. ej. de Google Imágenes) o arrastrarla desde el navegador.
  (function webImages() {
    if (!$('webImgBtn')) return;
    let results = [];
    let pick = null; // { url, thumb, name, src }
    let searchSeq = 0;
    const status = (t) => { $('wiStatus').textContent = t; };
    const big = (w) => Math.min(1920, w || 1920);
    async function fromWikimedia(q) {
      const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=40'
        + `&gsrsearch=${encodeURIComponent(q + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=400`;
      const j = await (await fetch(u, { signal: AbortSignal.timeout(9000) })).json();
      return Object.values((j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0)).map((p) => {
        const ii = (p.imageinfo || [])[0];
        if (!ii || !/^image\/(jpeg|png|webp|gif)/.test(ii.mime || '')) return null;
        // Para la pantalla se pide una copia de hasta 1920 px (rápida); si es más chica, la original.
        const url = ii.width > 1920 && ii.thumburl ? ii.thumburl.replace(/\/\d+px-/, `/${big(ii.width)}px-`) : ii.url;
        return { url, thumb: ii.thumburl || ii.url, name: String(p.title || '').replace(/^File:|\.\w+$/g, ''), src: 'Wikimedia Commons', w: ii.width, h: ii.height };
      }).filter(Boolean);
    }
    async function fromOpenverse(q) {
      const j = await (await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=30&mature=false`, { signal: AbortSignal.timeout(9000) })).json();
      return (j.results || []).filter((r) => r.url).map((r) => ({ url: r.url, thumb: r.thumbnail || r.url, name: r.title || 'Imagen', src: `Openverse · ${r.source || ''}`, w: r.width, h: r.height }));
    }
    async function search(q) {
      q = q.trim();
      if (!q) { $('wiQ').focus(); return; }
      const seq = ++searchSeq;
      status(`Buscando «${q}»…`);
      $('wiGrid').innerHTML = '<div class="wi-status">Cargando…</div>';
      const got = await Promise.allSettled([fromWikimedia(q), fromOpenverse(q)]);
      if (seq !== searchSeq) return;
      // Se intercalan las dos fuentes y se quitan repetidas.
      const lists = got.map((g) => (g.status === 'fulfilled' ? g.value : []));
      const seen = new Set();
      results = [];
      for (let i = 0; i < 40; i++) for (const l of lists) { const r = l[i]; if (r && !seen.has(r.url)) { seen.add(r.url); results.push(r); } }
      renderGrid();
      status(results.length ? `${results.length} imágenes para «${q}». Toca una para elegirla.` : (got.every((g) => g.status === 'rejected') ? 'Sin conexión a internet o los buscadores no respondieron. Prueba otra vez o pega un enlace.' : `No se encontraron imágenes para «${q}». Prueba otras palabras o pega el enlace de una imagen.`));
    }
    function renderGrid() {
      $('wiGrid').innerHTML = results.map((r, i) => `<button type="button" data-wi="${i}" class="${pick && pick.url === r.url ? 'sel' : ''}" title="${esc(r.name)}"><img src="${esc(r.thumb)}" loading="lazy" referrerpolicy="no-referrer" alt=""><small>${esc(r.name)}</small></button>`).join('');
    }
    // Comprueba que la dirección sea una imagen que se puede mostrar antes de elegirla.
    function choose(r) {
      const test = new Image();
      test.referrerPolicy = 'no-referrer';
      status('Revisando la imagen…');
      test.onload = () => {
        pick = { ...r, w: test.naturalWidth, h: test.naturalHeight };
        $('wiPrev').src = r.url;
        $('wiName').textContent = r.name || 'Imagen web';
        $('wiSrc').textContent = `${r.src || 'Enlace'} · ${test.naturalWidth}×${test.naturalHeight}`;
        $('wiSend').disabled = false;
        status('Lista: toca «Enviar a…».');
        // Imagen de un enlace: se ve en grande en el espacio de abajo.
        if (r.fromUrl) $('wiGrid').innerHTML = `<div class="wi-big"><img src="${esc(r.url)}" referrerpolicy="no-referrer" alt=""><small>${esc(r.name)} · ${test.naturalWidth}×${test.naturalHeight}</small></div>`;
        else renderGrid();
      };
      test.onerror = () => status('Esa dirección no es una imagen que se pueda mostrar (o el sitio no deja usarla). Prueba otra.');
      test.src = r.url;
    }
    const isUrl = (t) => /^https?:\/\/\S+$/i.test(String(t || '').trim());
    function useUrl(t) {
      t = String(t || '').trim();
      if (!isUrl(t)) { status('Pega una dirección que empiece con http:// o https://'); return; }
      let name = 'Imagen web';
      try { name = decodeURIComponent(t.split('?')[0].split('/').pop() || 'Imagen web').slice(0, 80); } catch { /* nombre raro */ }
      choose({ url: t, thumb: t, name, src: new URL(t).hostname, fromUrl: true });
    }
    // Lo que va a la pantalla: como un archivo, pero con su dirección de internet.
    const take = () => ({
      id: 'web-' + Date.now().toString(36), take: Date.now(), url: pick.url, kind: 'image', name: pick.name || 'Imagen web', web: true,
      fit: 'contain', loop: false, playing: false, startedAt: Timer.now() + PLAY_LEAD_MS, offset: 0, duration: 0,
    });
    const open = () => {
      $('wiTo').textContent = destNames(fileDests()) || 'la salida';
      $('webImgModal').classList.add('open');
      setTimeout(() => $('wiQ').focus(), 50);
    };
    const close = () => $('webImgModal').classList.remove('open');
    $('webImgBtn').addEventListener('click', open);
    $('wiClose').addEventListener('click', close);
    $('webImgModal').addEventListener('click', (e) => { if (e.target === $('webImgModal')) close(); });
    $('wiForm').addEventListener('submit', (e) => { e.preventDefault(); search($('wiQ').value); });
    $('wiGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-wi]'); if (b) choose(results[Number(b.dataset.wi)]); });
    $('wiGrid').addEventListener('dblclick', (e) => { const b = e.target.closest('[data-wi]'); if (b && pick && pick.url === results[Number(b.dataset.wi)].url) $('wiSend').click(); });
    $('wiUse').addEventListener('click', () => useUrl($('wiUrl').value));
    $('wiUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); useUrl($('wiUrl').value); } });
    // Al pegar o escribir un enlace, la imagen se carga sola y se ve en grande abajo.
    let urlTimer = null;
    $('wiUrl').addEventListener('input', () => {
      clearTimeout(urlTimer);
      const v = $('wiUrl').value.trim();
      if (!v) { clearPick(); return; }
      if (isUrl(v)) urlTimer = setTimeout(() => useUrl(v), 350);
    });
    // Limpiar: borra el enlace y la imagen elegida (vuelven los resultados de la búsqueda, si hay).
    function clearPick() {
      pick = null;
      $('wiPrev').removeAttribute('src');
      $('wiName').textContent = 'Ninguna imagen elegida';
      $('wiSrc').textContent = '';
      $('wiSend').disabled = true;
      renderGrid();
      status(results.length ? 'Toca una imagen para elegirla, o pega un enlace.' : 'Escribe qué buscas o pega el enlace de una imagen.');
    }
    $('wiClear').addEventListener('click', () => { clearTimeout(urlTimer); $('wiUrl').value = ''; clearPick(); $('wiUrl').focus(); });
    // Arrastrar una imagen desde el navegador a esta ventana.
    // Se puede soltar en TODA la ventana (también el fondo oscuro). El aviso «Suelta aquí» se apaga
    // solo cuando de verdad dejas de arrastrar encima: pasar sobre botones o miniaturas ya no lo hace
    // parpadear (antes cada elemento avisaba «salí» y «entré»).
    const modal = $('webImgModal');
    const sheet = modal.querySelector('.wi-sheet');
    let apagar = null;
    // Se apaga solo al salir de verdad de la ventana (o por si el arrastre se cancela sin avisar,
    // tras 2 s sin movimiento). Moverse entre elementos de adentro no lo apaga.
    const encender = () => { clearTimeout(apagar); if (!sheet.classList.contains('drop')) sheet.classList.add('drop'); apagar = setTimeout(() => sheet.classList.remove('drop'), 2000); };
    modal.addEventListener('dragenter', (e) => { e.preventDefault(); e.stopPropagation(); encender(); });
    modal.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; encender(); });
    modal.addEventListener('dragleave', (e) => {
      if (e.relatedTarget && modal.contains(e.relatedTarget)) return;
      clearTimeout(apagar);
      sheet.classList.remove('drop');
    });
    modal.addEventListener('drop', async (e) => {
      e.preventDefault(); e.stopPropagation();
      clearTimeout(apagar);
      sheet.classList.remove('drop');
      const html = e.dataTransfer.getData('text/html');
      const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html || '');
      const url = (m && m[1]) || (e.dataTransfer.getData('text/uri-list') || '').split('\n').find((l) => l && !l.startsWith('#')) || e.dataTransfer.getData('text/plain');
      if (isUrl(url)) { $('wiUrl').value = url.trim(); useUrl(url); return; }
      // Una imagen de la computadora: se sube como archivo (queda en Archivos).
      const img = [...(e.dataTransfer.files || [])].filter((f) => /^image\//.test(f.type));
      if (img.length) { close(); await uploadFiles(img); toastMsg(`🖼 ${img.length === 1 ? 'Imagen subida' : img.length + ' imágenes subidas'} a Archivos`); return; }
      status('Arrastra una imagen desde el navegador o desde tu computadora.');
    });
    $('wiSend').addEventListener('click', () => {
      if (!pick) return;
      // Va a las mismas salidas que los archivos (Controles › «Los archivos van a»).
      const media = take();
      Timer.actions.anuncio(fileDests(), media);
      toastMsg(`🌐 ${media.name} → ${destNames(fileDests())}`);
      close();
    });
    // «Enviar y marcar»: la envía y abre la ventana para ampliar, marcar o escribir sobre ella.
    new MutationObserver(() => { $('wiSendMark').disabled = $('wiSend').disabled; }).observe($('wiSend'), { attributes: true, attributeFilter: ['disabled'] });
    $('wiSendMark').addEventListener('click', () => {
      if (!pick) return;
      const media = take();
      Timer.actions.anuncio(fileDests(), media);
      close();
      setTimeout(() => window.abrirMarcar && window.abrirMarcar(media.take), 120);
    });
  }());

  // ---- Video Web: un video de YouTube a las pantallas ----
  // Se pega el enlace; aquí se ve primero SIN sonido (para no sonar en la consola). Al enviarlo va a
  // las mismas salidas que los archivos, con el mismo reloj (todas a la par) y su sonido sale por UNA
  // pantalla y por la salida de audio elegida (Controles › Audio). Esta ventana queda como vista en
  // vivo: pausar, adelantar, regresar o mover la barra cambia lo que se ve en todas las pantallas.
  (function webVideo() {
    if (!$('webVidBtn')) return;
    let player = null, listo = false, cur = null; // cur = { yt, name, duration }
    let liveTake = null; // el video que está en las pantallas
    const status = (t) => { $('wvStatus').textContent = t; };
    const enVivo = () => {
      if (!liveTake) return null;
      const s = slotsOf(Timer.state).find((x) => x.source === 'media' && x.media && x.media.take === liveTake);
      return s ? s.media : null;
    };
    function crear(id) {
      return cargarYT().then((YT) => new Promise((resolve) => {
        // Aquí sí, con los controles propios de YouTube (pausar, barra, pantalla completa…).
        const marco = ytMarco(id, { controls: 1, disablekb: 0, fs: 1 });
        $('wvPlayer').replaceWith(marco);
        marco.id = 'wvPlayer';
        player = new YT.Player(marco, {
          events: {
            onReady: () => { listo = true; player.mute(); player._cc = undefined; ytSubs(player, ccLocal); resolve(); },
            onStateChange: (e) => cambioDeEstado(e.data),
            onError: (e) => { status(`No se puede usar este video: ${YT_ERRORES[e.data] || 'error ' + e.data}. Prueba con otro.`); $('wvSend').disabled = !liveTake; },
          },
        });
      }));
    }
    // ¿Deja YouTube usar este video fuera de su página? Lo dice su servicio oEmbed: 401/403 = el dueño
    // no lo permite (o es privado); 400/404 = no existe. Sin internet o si tarda, se sigue como antes
    // (el reproductor y la espera de 20 s lo avisan). Algunos videos con restricciones de la disquera
    // pasan esta revisión y fallan después: esos los sigue avisando el reproductor.
    let pedido = 0;
    async function revisarYT(id) {
      const ctl = new AbortController();
      const corta = setTimeout(() => ctl.abort(), 6000);
      try {
        const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (r.status === 401 || r.status === 403) return { no: 'YouTube no deja usar este video fuera de su página (así lo decidió su dueño, o es privado). Busca otro enlace del mismo canto.' };
        if (r.status === 400 || r.status === 404) return { no: 'Ese video no existe o lo borraron. Revisa el enlace.' };
        if (!r.ok) return {};
        const d = await r.json();
        return { titulo: typeof d.title === 'string' ? d.title.slice(0, 200) : '' };
      } catch { return {}; } finally { clearTimeout(corta); }
    }
    async function cargar(texto) {
      const id = ytIdDe(texto);
      if (!id) { status('Ese enlace no parece de YouTube. Debe verse como youtube.com/watch?v=… o youtu.be/…'); return; }
      if (cur && cur.yt === id && player) { if ($('wvLoad').hidden) $('wvSend').disabled = !listo; return; }
      // Antes de cargarlo se le pregunta a YouTube si deja usarlo fuera de su página: así se sabe
      // enseguida y no en pleno servicio («Video no disponible» en las pantallas).
      const pide = ++pedido;
      status('Revisando el video…');
      const rev = await revisarYT(id);
      if (pide !== pedido) return; // mientras tanto se pegó otro enlace
      if (rev.no) { status(rev.no); $('wvSend').disabled = !liveTake; return; }
      status('Cargando el video…');
      try {
        if (!player) await crear(id);
        else { player.cueVideoById(id); }
      } catch (err) { status((err && err.message) || 'No se pudo cargar YouTube. Revisa el internet.'); return; }
      cur = { yt: id, name: rev.titulo || 'Video de YouTube', duration: 0 };
      ccLocal = ''; pintarCc(''); try { player._cc = undefined; ytSubs(player, ''); } catch { /* listo */ }
      $('wvBox').classList.add('cargado');
      $('wvThumb').src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
      $('wvName').textContent = cur.name;
      $('wvInfo').textContent = 'youtu.be/' + id;
      // El título y la duración llegan cuando el reproductor los conoce.
      let n = 0;
      const t = setInterval(() => {
        n++;
        try {
          const d = player.getVideoData && player.getVideoData();
          const dur = player.getDuration && player.getDuration();
          if (d && d.video_id === id && d.title) { cur.name = d.title; $('wvName').textContent = d.title; }
          if (dur) cur.duration = dur;
          if ((d && d.title && dur) || n > 40) clearInterval(t);
        } catch { /* aún no */ }
      }, 250);
      preparar(id);
    }
    // ---- Precarga: antes de poder enviarlo, el video se carga (en silencio y tapado por la barra
    // de carga) hasta tener la mitad o al menos 90 s listos. YouTube no deja bajar el video completo:
    // lo va trayendo mientras se reproduce; por eso aquí se adelanta esa carga. ----
    let prepTimer = null;
    function preparar(id) {
      clearInterval(prepTimer);
      const caja = $('wvLoad');
      caja.hidden = false; caja.classList.remove('sale');
      $('wvLoadBar').style.width = '0%';
      $('wvLoadTxt').textContent = 'Preparando el video…';
      $('wvSend').disabled = true;
      status('Cargando el video para que no se corte…');
      const t0 = Date.now();
      try { player.mute(); player.playVideo(); } catch { /* aún no */ }
      prepTimer = setInterval(() => {
        if (!cur || cur.yt !== id) { clearInterval(prepTimer); return; }
        let frac = 0, dur = 0, st0 = -1;
        try { frac = player.getVideoLoadedFraction() || 0; dur = player.getDuration() || 0; st0 = player.getPlayerState(); if (st0 !== 1 && st0 !== 3) player.playVideo(); } catch { /* cargando */ }
        // Ni empezó ni bajó nada en 20 s: YouTube no deja ver ese video aquí («Este video no está
        // disponible»), aunque no siempre lo avisa. No se deja enviar (en las pantallas no se vería).
        if (Date.now() - t0 > 20000 && !frac && !dur && st0 !== 1 && st0 !== 3) {
          clearInterval(prepTimer);
          caja.classList.add('sale');
          setTimeout(() => { caja.hidden = true; caja.classList.remove('sale'); }, 450);
          $('wvSend').disabled = true;
          cur = null; // así, al pegar el mismo enlace, se vuelve a intentar
          status('YouTube no deja ver este video fuera de su página (o no está disponible). Prueba con otro.');
          return;
        }
        const meta = dur ? Math.min(0.5, 90 / dur) : 0.5;
        const pct = Math.max(0, Math.min(1, frac / meta));
        $('wvLoadBar').style.width = Math.round(pct * 100) + '%';
        $('wvLoadTxt').textContent = `Preparando el video… ${Math.round(pct * 100)} %`;
        const tarda = Date.now() - t0 > 75000; // si el internet es lento, no se espera para siempre
        if (pct >= 1 || tarda) {
          clearInterval(prepTimer);
          try { player.pauseVideo(); player.seekTo(0, true); } catch { /* listo */ }
          $('wvLoadBar').style.width = '100%';
          $('wvLoadTxt').textContent = tarda ? 'Cargó una parte (internet lento)' : '¡Listo!';
          caja.classList.add('sale');
          setTimeout(() => { caja.hidden = true; caja.classList.remove('sale'); }, 450);
          $('wvSend').disabled = false;
          status(tarda
            ? 'El internet va lento: se cargó solo una parte. Puede cortarse al reproducirlo.'
            : (liveTake ? 'Listo. «Enviar» cambia el video que está en las pantallas por este.' : 'Listo para enviar. Aquí se ve sin sonido; puedes elegir desde dónde empieza.'));
        }
      }, 300);
    }
    // ---- Abrir / cerrar ----
    const abrir = () => {
      $('wvTo').textContent = destNames(fileDests()) || 'la salida';
      $('webVidModal').classList.add('open');
      if (!cur) setTimeout(() => $('wvUrl').focus(), 50);
    };
    const cerrar = () => $('webVidModal').classList.remove('open');
    $('webVidBtn').addEventListener('click', abrir);
    $('wvClose').addEventListener('click', cerrar);
    $('webVidModal').addEventListener('click', (e) => { if (e.target === $('webVidModal')) cerrar(); });
    $('wvUse').addEventListener('click', () => cargar($('wvUrl').value));
    $('wvUrl').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); cargar($('wvUrl').value); } });
    let tUrl = null;
    $('wvUrl').addEventListener('input', () => { clearTimeout(tUrl); const v = $('wvUrl').value; if (ytIdDe(v)) tUrl = setTimeout(() => cargar(v), 300); });
    // ---- Enviar ----
    $('wvSend').addEventListener('click', () => {
      if (!cur || !listo) return;
      let desde = 0;
      try { desde = player.getCurrentTime() || 0; } catch { /* sin tiempo */ }
      if (desde < 1) desde = 0;
      const media = {
        id: 'yt-' + cur.yt, take: Date.now(), url: 'https://www.youtube.com/watch?v=' + cur.yt, yt: cur.yt, kind: 'youtube',
        // Se envía EN PAUSA: en las pantallas se ve la portada. Arranca cuando le das ▶ aquí.
        name: cur.name, fit: 'contain', loop: false, playing: false,
        startedAt: Timer.now(), offset: desde, duration: cur.duration || 0, cc: ccLocal,
      };
      try { player.pauseVideo(); } catch { /* listo */ }
      Timer.actions.anuncio(fileDests(), media);
      liveTake = media.take;
      toastMsg(`▶ ${media.name} → ${destNames(fileDests())}`);
      status('Enviado: en las pantallas se ve la portada. Dale ▶ aquí para que empiece en todas a la vez; pausar o mover la barra también se aplica a todas.');
    });
    $('wvQuitar').addEventListener('click', () => {
      const m = enVivo();
      if (!m) return;
      quitarVideoSuave(m);
      toastMsg('Quitando el video…');
    });
    // ---- Controles: en vivo cambian las pantallas; antes de enviar, solo esta vista previa ----
    const posLocal = () => { try { return player.getCurrentTime() || 0; } catch { return 0; } };
    const durDe = (m) => (m && m.duration) || (cur && cur.duration) || (player && player.getDuration ? player.getDuration() : 0) || 0;
    function ir(seg) {
      const m = enVivo();
      if (m) {
        const d = durDe(m);
        const pos = Math.max(0, Math.min(d ? d - 0.5 : seg, seg));
        patchTake(m.take, { offset: pos, startedAt: Timer.now() + PLAY_LEAD_MS });
      } else if (player && listo) player.seekTo(Math.max(0, seg), true);
    }
    $('wvBack').addEventListener('click', () => { const m = enVivo(); ir((m ? livePos(m) : posLocal()) - 10); });
    $('wvFwd').addEventListener('click', () => { const m = enVivo(); ir((m ? livePos(m) : posLocal()) + 10); });
    $('wvPlay').addEventListener('click', () => {
      const m = enVivo();
      if (m) {
        if (m.playing) patchTake(m.take, { playing: false, offset: livePos(m) });
        else {
          const d = durDe(m);
          const fin = d && !m.loop && livePos(m) >= d - 0.6;
          patchTake(m.take, { playing: true, startedAt: Timer.now() + PLAY_LEAD_MS, offset: fin ? 0 : livePos(m) });
        }
      } else if (player && listo) {
        if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
      }
    });
    $('wvLoop').addEventListener('click', () => { const m = enVivo(); if (m) patchTake(m.take, { loop: !m.loop, offset: livePos(m), startedAt: Timer.now() }); });
    $('wvScrub').addEventListener('change', (e) => { const d = durDe(enVivo()); if (d) ir((e.target.value / 1000) * d); });
    // ---- Cada 200 ms: la vista en vivo sigue a las pantallas y, si ninguna pantalla abierta lo
    // muestra, ESTA ventana pone el sonido (por la salida elegida), como con los archivos. ----
    // ---- En vivo, ESTE reproductor manda: lo que hagas con los controles de YouTube (pausar,
    // seguir, mover la barra) se aplica a todas las pantallas. Si el cambio llega de otro lado (la
    // barra de video de Output, Ctrl + Q…), este reproductor lo sigue unos segundos. ----
    let ignorarHasta = 0, siguiendoHasta = 0, ultimaFirma = '';
    let antT = null, antAt = 0, relojAt = 0, cambioAt = 0;
    // Si el sonido sale de una TV, esa TV avisa cada segundo en qué punto va: el reloj se ajusta a
    // ella (el audio manda) y las demás pantallas y esta vista la siguen.
    if (bridge && bridge.onYtReloj) {
      bridge.onYtReloj((d) => {
        const m = enVivo();
        if (!m || !d || d.take !== m.take || !m.playing || Date.now() - relojAt < 3000 || Date.now() < ignorarHasta) return;
        const t = Number(d.t) + Math.max(0, (Timer.now() - Number(d.at)) / 1000);
        if (Math.abs(t - livePos(m)) > 1) { relojAt = Date.now(); mandar(m, { offset: t, startedAt: Timer.now() }); }
      });
    }
    const firmaDe = (m) => (m ? [m.take, m.playing, m.offset, m.startedAt, m.loop].join('|') : '');
    // Un cambio hecho desde aquí: va a las pantallas y no se toma como «llegó de otro lado».
    function mandar(m, patch) { patchTake(m.take, patch); ultimaFirma = firmaDe(enVivo()); }
    let estAnt = -1;
    function cambioDeEstado(st) {
      const antes = estAnt; estAnt = st;
      const m = enVivo();
      if (!m || Date.now() < ignorarHasta) return;
      let t = 0;
      try { t = player.getCurrentTime() || 0; } catch { return; }
      // ▶ aquí: las pantallas arrancan juntas en 1.2 s, en el punto exacto donde irá esta vista.
      // Al darle ▶ en el reproductor, YouTube pasa primero por «cargando» (3); si se esperaba a
      // «reproduciendo», esta vista (que sigue a las pantallas en pausa) lo volvía a pausar.
      const play = st === 1 || (st === 3 && (antes === 2 || antes === 5 || antes === -1));
      if (play && !m.playing) { const lead = 1.2; ignorarHasta = Date.now() + 1500; mandar(m, { playing: true, startedAt: Timer.now() + lead * 1000, offset: t + lead }); }
      else if (st === 2 && m.playing) { ignorarHasta = Date.now() + 800; mandar(m, { playing: false, offset: t }); }
    }
    // Volumen: antes MeDios volvía a poner el suyo cada instante y peleaba con la barra de volumen de
    // YouTube (el sonido subía y bajaba). Ahora el de MeDios solo se aplica cuando cambia, y si lo
    // mueves en el reproductor de YouTube, MeDios toma ese valor (Controles › Audio lo muestra).
    let volMeDios = null, tVol = 0;
    function sonido(suena, a, factor = 1) {
      try {
        if (!suena) { if (!player.isMuted()) player.mute(); return; }
        if (player.isMuted()) player.unMute();
        const vm = Math.round(Math.max(0, Math.min(1, a.volume == null ? 1 : a.volume)) * 100 * factor);
        if (vm !== volMeDios) { volMeDios = vm; player.setVolume(vm); player._vol = vm; tVol = Date.now(); return; }
        if (factor < 1) return; // saliendo: el volumen baja solo (no se toma como cambio tuyo)
        const vy = Math.round(player.getVolume());
        if (Date.now() - tVol > 600 && Number.isFinite(vy) && Math.abs(vy - vm) >= 1) {
          volMeDios = vy; player._vol = vy; tVol = Date.now();
          Timer.actions.setScreen({ audio: { ...a, volume: vy / 100 } });
        }
      } catch { /* cargando */ }
    }
    // ---- Subtítulos: el botón CC (aquí o el de YouTube) los pone o quita aquí y en todas las pantallas ----
    let ccLocal = '', ccAt = 0;
    function pintarCc(cc) {
      $('wvCc').classList.toggle('on', !!cc);
      $('wvCcTxt').textContent = cc ? `Subtítulos: ${cc.toUpperCase()}` : 'Subtítulos: no';
    }
    $('wvCc').addEventListener('click', () => {
      if (!player || !listo) return;
      let cc = '';
      if (!ccLocal) {
        // Se ponen en español si hay; si no, en el primero que tenga el video.
        let lista = [];
        try { player.loadModule('captions'); lista = player.getOption('captions', 'tracklist') || []; } catch { /* cargando */ }
        const es = lista.find((t) => /^es/.test(t.languageCode));
        cc = (es || lista[0] || { languageCode: 'es' }).languageCode;
      }
      ccLocal = cc; ccAt = Date.now();
      ytSubs(player, cc);
      pintarCc(cc);
      const m = enVivo();
      if (m && (m.cc || '') !== cc) patchTake(m.take, { cc });
      if (cc) setTimeout(() => { let lista = []; try { lista = player.getOption('captions', 'tracklist') || []; } catch { /* sin lista */ } if (!lista.length) toastMsg('Este video no tiene subtítulos'); }, 2500);
    });
    let sinkAt = 0;
    if (bridge) setInterval(() => terminarSalidas(0), 150);
    setInterval(() => {
      // Si hay un Video Web en las pantallas que no se envió desde aquí (p. ej. al reabrir MeDios),
      // esta ventana lo toma como su vista en vivo (y pone el sonido si hace falta).
      if (!liveTake) {
        const otro = slotsOf(Timer.state).find((x) => x.source === 'media' && x.media && x.media.kind === 'youtube');
        if (otro) {
          liveTake = otro.media.take;
          cur = { yt: otro.media.yt, name: otro.media.name, duration: otro.media.duration || 0 };
          $('wvBox').classList.add('cargado');
          $('wvThumb').src = `https://i.ytimg.com/vi/${otro.media.yt}/mqdefault.jpg`;
          $('wvName').textContent = otro.media.name;
          if (!player) crear(otro.media.yt).then(() => { $('wvSend').disabled = false; }).catch(() => {});
          else { try { player.cueVideoById(otro.media.yt); } catch { /* cargando */ } $('wvSend').disabled = false; }
        }
      }
      const m = enVivo();
      if (liveTake && !m) { liveTake = null; status('El video ya no está en las pantallas. Puedes enviar otro.'); }
      const vivo = !!m;
      $('wvBadge').hidden = !vivo;
      $('wvBox').classList.toggle('vivo', vivo);
      $('wvQuitar').hidden = !vivo;
      $('wvCtrl').classList.toggle('off', !listo || !cur);
      $('wvCc').disabled = !listo || !cur;
      if (!player || !listo) return;
      // Si cargaste OTRO video para enviarlo después, esta vista lo muestra a él (en silencio) y el
      // de las pantallas sigue solo; al enviarlo, este pasa a ser el de las pantallas.
      const otroCargado = vivo && cur && cur.yt !== m.yt;
      if (vivo && !otroCargado) {
        const s = Timer.state;
        const a = (s.screen && s.screen.audio) || {};
        const from = s.audioFrom || 'main';
        const enPantalla = openOutputs.some((k) => sourceKey(s, k) === from);
        const src = audioSourceMedia(s);
        const suenaAqui = !!bridge && !enPantalla && (a.target || 'pc') === 'pc' && !!src && src.take === m.take;
        // Con la ventana cerrada y sin sonar aquí, esta vista no baja el video (deja el internet a
        // las pantallas). Al abrirla, se pone al día sola.
        if (!suenaAqui && !$('webVidModal').classList.contains('open')) {
          ignorarHasta = Date.now() + 1500; // esta pausa no es tuya: no pausa las pantallas
          try { const st0 = player.getPlayerState(); if (st0 === 1 || st0 === 3) player.pauseVideo(); } catch { /* cargando */ }
          ultimaFirma = firmaDe(m); antT = null; siguiendoHasta = 0;
          sonido(false, a);
          return;
        }
        const firma = firmaDe(m);
        if (firma !== ultimaFirma) {
          // Solo cuenta como cambio de otro lado si cambió de verdad (no un ajuste pequeño del reloj).
          let tt = 0; try { tt = player.getCurrentTime() || 0; } catch { /* cargando */ }
          const viejo = ultimaFirma.split('|');
          const cambioReal = viejo[0] !== String(m.take) || viejo[1] !== String(m.playing) || viejo[4] !== String(m.loop) || Math.abs(livePos(m) - tt) > 2;
          ultimaFirma = firma;
          if (cambioReal) { siguiendoHasta = Date.now() + 3000; cambioAt = Date.now(); }
        }
        const ahora = Date.now();
        const prep = ytPrep(player, m, 90);
        if (prep) { ignorarHasta = Math.max(ignorarHasta, ahora + 1000); antT = null; status(`Preparando el video para que no se corte… ${Math.round((player._prepPct || 0) * 100)} %`); }
        if (!prep && ahora < siguiendoHasta) {
          // Siguiendo un cambio que llegó de otro lado (barra de video de Output, Ctrl + Q…).
          ignorarHasta = Math.max(ignorarHasta, ahora + 600);
          ytSync(player, m, suenaAqui && !prep ? a : null); // si suena aquí: sin acelerar ni frenar
        }
        if (!prep && ahora >= siguiendoHasta && ahora > ignorarHasta) {
          // ¿Moviste la barra de YouTube? Se nota porque el tiempo SALTA (no porque vaya un poco
          // atrasado mientras carga: eso antes se tomaba como un salto y hacía cortes).
          let st = -1, t = 0;
          try { st = player.getPlayerState(); t = player.getCurrentTime() || 0; } catch { /* cargando */ }
          // EL RELOJ LO MARCA EL QUE SUENA: si esta ventana es la que suena y se adelanta o atrasa
          // (p. ej. tardó en cargar), el reloj se ajusta a ella y las pantallas la siguen. Así la
          // imagen de las TV coincide con el audio.
          if (suenaAqui && st === 1 && m.playing && ahora - relojAt > 2500 && ahora - cambioAt > 4000 && Math.abs(t - livePos(m)) > 1) {
            relojAt = ahora;
            mandar(m, { offset: t, startedAt: Timer.now() });
          }
          const esperado = antT == null ? t : antT + (st === 1 ? (ahora - antAt) / 1000 : 0);
          if (antT != null && ahora - antAt < 1000 && Math.abs(t - esperado) > 2 && Math.abs(t - livePos(m)) > 2.5 && (st === 1 || st === 2 || st === 3)) {
            ignorarHasta = ahora + 1500;
            mandar(m, { offset: t, startedAt: Timer.now(), playing: st === 3 ? m.playing : st === 1 });
          }
          antT = t; antAt = ahora;
        }
        // Si el sonido sale de una TV, esta vista la sigue (en silencio) como las demás pantallas.
        // (Después de revisar si moviste la barra: así no te regresa al punto de antes.)
        if (!prep && ahora >= siguiendoHasta && !suenaAqui) {
          const antes = player._seekAt;
          ytSync(player, m, null);
          if (player._seekAt !== antes) ignorarHasta = Math.max(ignorarHasta, ahora + 2500); // su salto no es tuyo
        }
        if (ahora < ignorarHasta) { try { antT = player.getCurrentTime(); antAt = ahora; } catch { /* cargando */ } }
        ytVigia(player, prep || (m.playing && Timer.now() > Number(m.startedAt || 0)), () => {
          // Solo se vuelve a cargar en el mismo punto (borrar la sesión de YouTube lo empeoraba).
          try { if (bridge && bridge.registro) bridge.registro('Video web: YouTube se quedó cargando (ventana Video Web); se volvió a cargar'); } catch { /* sin registro */ }
          ytRecargar(player, enVivo() || m); ignorarHasta = Date.now() + 3000; antT = null;
        });
        // La que suena va SIEMPRE a velocidad normal (si siguió un cambio pudo quedar acelerando).
        if (suenaAqui && player._rate && player._rate !== 1) { player._rate = 1; try { player.setPlaybackRate(1); } catch { /* ocupado */ } }
        sonido(suenaAqui && !prep, a, salidaFactor(m));
        // Si los subtítulos se cambiaron desde otro lado, esta vista los sigue.
        if ((m.cc || '') !== ccLocal && Date.now() - ccAt > 1500) { ccLocal = m.cc || ''; ytSubs(player, ccLocal); pintarCc(ccLocal); }
        if (suenaAqui && bridge.ytSink && Date.now() - sinkAt > 2500) { sinkAt = Date.now(); bridge.ytSink(a.deviceId && a.deviceId !== 'default' ? a.label || '' : '').catch(() => {}); }
        if (!m.duration && cur && cur.duration && cur.yt === m.yt) patchTake(m.take, { duration: cur.duration });
        if (m.name === 'Video de YouTube') { try { const d = player.getVideoData(); if (d && d.title && d.video_id === m.yt) { patchTake(m.take, { name: d.title }); $('wvName').textContent = d.title; } } catch { /* cargando */ } }
        const d = durDe(m), pos = livePos(m);
        const tocando = m.playing && !(d && !m.loop && pos >= d - 0.5);
        $('wvPlay').textContent = tocando ? '⏸' : '▶';
        $('wvTime').textContent = fmt(pos);
        $('wvDur').textContent = d ? fmt(d) : '–:––';
        if (document.activeElement !== $('wvScrub') && d) $('wvScrub').value = (pos / d) * 1000;
        $('wvLoop').classList.toggle('on', !!m.loop);
        const quien = from.startsWith('slot') ? SLOT_NAMES[Number(from.slice(4))] : 'la principal';
        $('wvInfo').textContent = suenaAqui ? '🔊 Suena desde esta ventana' : `🔊 Suena por ${quien}`;
      } else {
        // Vista previa: siempre sin sonido.
        try { if (!player.isMuted()) player.mute(); } catch { /* listo */ }
        const d = durDe(null), pos = posLocal();
        let st = -1;
        try { st = player.getPlayerState(); } catch { /* cargando */ }
        $('wvPlay').textContent = st === 1 ? '⏸' : '▶';
        $('wvTime').textContent = fmt(pos);
        $('wvDur').textContent = d ? fmt(d) : '–:––';
        if (document.activeElement !== $('wvScrub') && d) $('wvScrub').value = (pos / d) * 1000;
      }
    }, 200);
  }());

  // ---- Marcar / ampliar la imagen en pantalla ----
  // Ampliar una parte (recuadro o rueda del ratón), mover lo ampliado, marcar con recuadro o
  // círculo, dibujar a mano, un puntero rojo y texto. Todo se guarda en media.ann y las pantallas
  // lo dibujan igual (common.js › anotVista / anotSvgHtml), con movimientos suaves.
  (function marcarImagen() {
    if (!$('anotModal')) return;
    const stage = $('anotStage'), img = $('anotImg'), svg = $('anotSvg'), draft = $('anotDraft'), hit = $('anotHit');
    let take = null;      // la imagen que se está marcando
    let ann = { z: { k: 1, x: 0.5, y: 0.5 }, marks: [], ptr: null };
    let tool = 'r';
    let color = ANOT_COLORS[0];
    let W = 0, H = 0, fit = 'contain', urlImg = '';
    // La imagen al aire: la de la salida elegida o la de cualquier salida (o la principal).
    function imagenAlAire() {
      const slots = slotsOf(Timer.state);
      const isImg = (x) => x && x.source === 'media' && x.media && x.media.kind === 'image';
      if (isImg(slots[selSlot])) return slots[selSlot].media;
      const s = slots.find(isImg);
      if (s) return s.media;
      const m = liveMedia();
      return m && m.kind === 'image' ? m : null;
    }
    const buscar = (t) => {
      const s = slotsOf(Timer.state).find((x) => x.source === 'media' && x.media && x.media.take === t);
      if (s) return s.media;
      const m = liveMedia();
      return m && m.take === t ? m : null;
    };
    // El botón en Output solo aparece si hay una imagen al aire.
    Timer.onChange(() => {
      const m = imagenAlAire();
      $('anotOpen').hidden = !m;
      // El aviso junto a «Fuentes» aparece (con su animación) cuando se envía una imagen.
      if ($('anotHint').hidden !== !m) $('anotHint').hidden = !m;
      // Si la imagen que se marca ya no está en pantalla, se cierra la ventana.
      if (take && $('anotModal').classList.contains('open') && !buscar(take)) { cerrar(); toastMsg('La imagen ya no está en pantalla'); }
    });
    // ---- Dibujo ----
    const box = () => ({ SW: stage.clientWidth, SH: stage.clientHeight });
    const vista = () => { const { SW, SH } = box(); return anotVista(W, H, SW, SH, fit, ann.z); };
    function pintar(conTrans = true) {
      if (!W) return;
      const v = vista();
      stage.classList.toggle('sin-trans', !conTrans);
      const css = anotCss(v);
      img.style.transform = svg.style.transform = draft.style.transform = css === 'none' ? '' : css;
      [svg, draft].forEach((s) => { s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.setAttribute('preserveAspectRatio', fit === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'); });
      anotNitida(img, v, css, urlImg);
      svg.innerHTML = anotSvgHtml(ann, W, H, v.k);
      $('anotZoom').textContent = `${Math.round(v.k * 100)} %`;
      $('anotZoom').classList.toggle('on', v.k > 1.01);
      hit.classList.toggle('puede-mover', (tool === 'zoom' || tool === 'sel') && v.k > 1.01);
      pintarSel();
    }
    // ---- Seleccionar y mover una marca ----
    let sel = null; // id de la marca elegida
    // La marca bajo el punto (la de más arriba). Se mide lo dibujado, así sirve para todas.
    function marcaEn(q) {
      const v = vista();
      const tol = 8 / (v.s0 * v.k);
      const gs = [...svg.querySelectorAll('.am')].reverse();
      for (const g of gs) {
        let b;
        try { b = g.getBBox(); } catch { continue; }
        if (q.x >= b.x - tol && q.x <= b.x + b.width + tol && q.y >= b.y - tol && q.y <= b.y + b.height + tol) return g.dataset.id;
      }
      return null;
    }
    function pintarSel() {
      if (drag && !drag.mueve) return; // mientras se dibuja, el borrador es del dibujo
      const g = sel && tool === 'sel' ? svg.querySelector(`.am[data-id="${CSS.escape(sel)}"]`) : null;
      $('anotSize').hidden = !g;
      if (!g) { if (!drag) draft.innerHTML = ''; return; }
      const v = vista();
      const px = 1 / (v.s0 * v.k);
      const b = g.getBBox();
      const m = 6 * px;
      const x = b.x - m, y = b.y - m, w = b.width + 2 * m, h = b.height + 2 * m;
      const esq = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, c]) => `<rect x="${a - 4 * px}" y="${c - 4 * px}" width="${8 * px}" height="${8 * px}" rx="${2 * px}" fill="#fff" stroke="#0a84ff" stroke-width="${1.5 * px}"/>`).join('');
      draft.innerHTML = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${4 * px}" fill="rgba(10,132,255,.06)" stroke="#0a84ff" stroke-width="${2 * px}" stroke-dasharray="${6 * px} ${4 * px}"/>${esq}`;
    }
    function moverMarca(m, o, dx, dy) {
      if (m.t === 'p') m.pts = o.pts.map(([a, b]) => [+(a + dx).toFixed(1), +(b + dy).toFixed(1)]);
      else { m.x = +(o.x + dx).toFixed(1); m.y = +(o.y + dy).toFixed(1); }
    }
    function borrarSel() {
      if (!sel) return;
      ann.marks = ann.marks.filter((m) => m.id !== sel);
      sel = null;
      pintar(); enviar();
    }
    // ---- Enviar a las pantallas (el puntero y el lápiz, como mucho ~25 veces por segundo) ----
    let tEnvio = 0, pendiente = null;
    function enviar(rapido) {
      if (!take) return;
      const go = () => { tEnvio = Date.now(); pendiente = null; patchTake(take, { ann: JSON.parse(JSON.stringify(ann)) }); };
      if (!rapido) { clearTimeout(pendiente); go(); return; }
      if (Date.now() - tEnvio > 40) go();
      else if (!pendiente) pendiente = setTimeout(go, 40);
    }
    const u = () => Math.max(W, H) / 1000;
    const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    function setZoom(z, suave = true) {
      const { SW, SH } = box();
      const v = anotVista(W, H, SW, SH, fit, z);
      ann.z = { k: +v.k.toFixed(3), x: +v.cx.toFixed(4), y: +v.cy.toFixed(4) };
      pintar(suave);
      enviar(!suave);
    }
    // ---- Abrir / cerrar ----
    // herr: la herramienta con la que se abre (sin ella, la última usada).
    function abrir(t, herr) {
      const m = t ? buscar(t) : imagenAlAire();
      if (!m) { toastMsg('No hay una imagen en pantalla'); return; }
      take = m.take;
      fit = m.fit === 'cover' ? 'cover' : 'contain';
      stage.classList.toggle('cover', fit === 'cover');
      ann = { z: { k: 1, x: 0.5, y: 0.5 }, marks: [], ptr: null, ...(m.ann || {}) };
      ann.marks = Array.isArray(ann.marks) ? ann.marks : [];
      ann.ptr = null;
      sel = null;
      W = H = 0;
      svg.innerHTML = draft.innerHTML = '';
      img.onload = () => { W = img.naturalWidth; H = img.naturalHeight; pintar(false); };
      anotNitida(img, null, 'none', ''); urlImg = m.url;
      img.src = m.url;
      $('anotModal').classList.add('open');
      elegir(herr || tool);
    }
    function cerrar() {
      $('anotText').hidden = true;
      if (ann.ptr) { ann.ptr = null; enviar(); }
      $('anotModal').classList.remove('open');
      anotNitida(img, null, 'none', ''); // suelta la copia grande
      take = null;
    }
    window.abrirMarcar = abrir;
    $('anotOpen').addEventListener('click', () => abrir());
    $('anotHint').addEventListener('click', () => abrir());
    $('anotClose').addEventListener('click', cerrar);
    $('anotModal').addEventListener('click', (e) => { if (e.target === $('anotModal')) cerrar(); });
    // ---- Herramientas y colores ----
    function elegir(t) {
      tool = t;
      $('anotTools').querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
      hit.className = 'anot-hit t-' + t;
      hit.classList.toggle('puede-mover', (t === 'zoom' || t === 'sel') && W && vista().k > 1.01);
      hit.style.cursor = '';
      if (W) pintarSel();
      if (t !== 'ptr' && ann.ptr) { ann.ptr = null; pintar(); enviar(); }
      const ayuda = { sel: 'Toca una marca para elegirla y arrástrala para moverla. Con una elegida: A− / A+ (o − / +) cambian su tamaño, un color se lo cambia, doble clic en un texto lo edita y Supr la borra. Ya ampliada, arrastra fuera de las marcas para moverte por la imagen.', zoom: 'Arrastra un recuadro sobre lo que quieres agrandar (o usa la rueda del ratón). Ya ampliada, sostén el clic izquierdo y arrastra para moverte por la imagen.', mover: 'Arrastra para mover lo ampliado.', r: 'Arrastra para marcar un área con un recuadro.', e: 'Arrastra para marcar un área con un círculo.', p: 'Dibuja a mano sobre la imagen.', ptr: 'Mueve el ratón sobre la imagen: el punto rojo se ve en las pantallas.', x: 'Toca donde va el texto, escríbelo y presiona Enter.' };
      $('anotInfo').textContent = ayuda[t] || '';
    }
    $('anotTools').addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) elegir(b.dataset.tool); });
    $('anotColors').innerHTML = ANOT_COLORS.map((c) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('');
    const pintarColores = () => $('anotColors').querySelectorAll('[data-c]').forEach((b) => b.classList.toggle('on', b.dataset.c === color));
    $('anotColors').addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (!b) return;
      color = b.dataset.c;
      pintarColores();
      // Con una marca elegida (texto, recuadro, círculo o trazo), el color se le aplica a ella.
      const m = tool === 'sel' && sel && ann.marks.find((x) => x.id === sel);
      if (m) { m.c = color; pintar(); enviar(); }
    });
    // Tamaño de la marca elegida: el texto crece o se achica; en las demás, el grosor de la línea.
    function tamano(f) {
      const m = tool === 'sel' && sel && ann.marks.find((x) => x.id === sel);
      if (!m) return;
      const lim = (x, a, b) => Math.max(a, Math.min(b, x));
      if (m.t === 'x') m.s = +lim((Number(m.s) || 46 * u()) * f, 8 * u(), 400 * u()).toFixed(1);
      else m.sw = +lim((Number(m.sw) || 4 * u()) * f, 1 * u(), 40 * u()).toFixed(1);
      pintar(); enviar(true);
    }
    $('anotSizeUp').addEventListener('click', () => tamano(1.2));
    $('anotSizeDn').addEventListener('click', () => tamano(1 / 1.2));
    pintarColores();
    $('anotUndo').addEventListener('click', () => { if (ann.marks.length) { ann.marks.pop(); pintar(); enviar(); } });
    $('anotClear').addEventListener('click', () => { if (ann.marks.length) { ann.marks = []; pintar(); enviar(); toastMsg('Marcas borradas'); } });
    $('anotFit').addEventListener('click', () => setZoom({ k: 1, x: 0.5, y: 0.5 }));
    // ---- Ratón sobre la imagen ----
    const punto = (e) => { const r = stage.getBoundingClientRect(); return { px: e.clientX - r.left, py: e.clientY - r.top }; };
    const aImg = (p) => { const { SW, SH } = box(); return anotAImagen(p.px, p.py, W, H, SW, SH, vista()); };
    let drag = null;
    hit.addEventListener('pointerdown', (e) => {
      if (!W || e.button !== 0) return;
      const p = punto(e);
      if (tool === 'x') { ponerTexto(p); return; }
      if (tool === 'ptr') return;
      try { hit.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
      const v = vista();
      // Seleccionar: tocar una marca la elige y arrastrarla la cambia de sitio.
      if (tool === 'sel') {
        const id = marcaEn(aImg(p));
        sel = id;
        if (id) {
          const m = ann.marks.find((x) => x.id === id);
          if (m && m.c) { color = m.c; pintarColores(); }
          drag = { p0: p, i0: aImg(p), v0: v, mueve: id, orig: JSON.parse(JSON.stringify(m)) };
          hit.classList.add('drag');
          pintarSel();
          return;
        }
        pintarSel();
      }
      // Con la imagen ampliada, en «Ampliar», «Seleccionar» (fuera de una marca) o «Mover», el clic
      // izquierdo sostenido mueve la imagen.
      const pan = tool === 'mover' || ((tool === 'zoom' || tool === 'sel') && v.k > 1.01);
      drag = { p0: p, i0: aImg(p), v0: v, z0: { ...ann.z }, pan };
      if (pan) hit.classList.add('drag');
      if (tool === 'p') drag.mark = { t: 'p', id: nid(), c: color, sw: +(5 * u() / v.k).toFixed(1), pts: [[drag.i0.x, drag.i0.y]] };
    });
    hit.addEventListener('pointermove', (e) => {
      if (!W) return;
      const p = punto(e);
      if (tool === 'ptr') { const q = aImg(p); ann.ptr = { x: +q.x.toFixed(1), y: +q.y.toFixed(1) }; pintar(); enviar(true); return; }
      if (!drag) {
        // Al pasar sobre una marca, el cursor avisa que se puede mover.
        if (tool === 'sel') hit.style.cursor = marcaEn(aImg(p)) ? 'move' : '';
        return;
      }
      const v = drag.v0;
      if (drag.mueve) {
        const m = ann.marks.find((x) => x.id === drag.mueve);
        if (!m) return;
        const q = aImg(p);
        moverMarca(m, drag.orig, q.x - drag.i0.x, q.y - drag.i0.y);
        pintar(); enviar(true);
        return;
      }
      if (drag.pan) {
        setZoom({ k: v.k, x: drag.z0.x - (p.px - drag.p0.px) / (v.k * v.bw), y: drag.z0.y - (p.py - drag.p0.py) / (v.k * v.bh) }, false);
        return;
      }
      if (tool === 'zoom') {
        let zr = stage.querySelector('.anot-zoomrect');
        if (!zr) { zr = document.createElement('div'); zr.className = 'anot-zoomrect'; stage.appendChild(zr); }
        Object.assign(zr.style, { left: Math.min(p.px, drag.p0.px) + 'px', top: Math.min(p.py, drag.p0.py) + 'px', width: Math.abs(p.px - drag.p0.px) + 'px', height: Math.abs(p.py - drag.p0.py) + 'px' });
        return;
      }
      const q = aImg(p);
      if (tool === 'p') {
        const pts = drag.mark.pts, last = pts[pts.length - 1];
        if (Math.hypot(q.x - last[0], q.y - last[1]) > (2.5 * u()) / v.k && pts.length < 400) pts.push([+q.x.toFixed(1), +q.y.toFixed(1)]);
        draft.innerHTML = anotSvgHtml({ marks: [drag.mark] }, W, H, v.k);
        return;
      }
      // Recuadro o círculo: se ve mientras se arrastra; se envía al soltar.
      drag.mark = { t: tool, id: nid(), c: color, sw: +(4 * u() / v.k).toFixed(1), x: Math.min(q.x, drag.i0.x), y: Math.min(q.y, drag.i0.y), w: Math.abs(q.x - drag.i0.x), h: Math.abs(q.y - drag.i0.y) };
      draft.innerHTML = anotSvgHtml({ marks: [drag.mark] }, W, H, v.k);
    });
    const soltar = (e) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      hit.classList.remove('drag');
      draft.innerHTML = '';
      const zr = stage.querySelector('.anot-zoomrect');
      if (zr) zr.remove();
      const p = punto(e);
      if (d.mueve) { enviar(); pintarSel(); return; }
      if (d.pan) {
        // Un clic sin arrastrar en «Ampliar»: acerca un poco más en ese punto.
        if (tool === 'zoom' && Math.abs(p.px - d.p0.px) < 5 && Math.abs(p.py - d.p0.py) < 5 && d.v0.k < ANOT_MAX) { setZoom({ k: Math.min(ANOT_MAX, d.v0.k * 1.6), x: d.i0.x / W, y: d.i0.y / H }); return; }
        enviar();
        return;
      }
      if (tool === 'zoom') {
        const { SW, SH } = box();
        const dx = Math.abs(p.px - d.p0.px), dy = Math.abs(p.py - d.p0.py);
        if (dx < 8 && dy < 8) { // un clic: amplía al doble ahí
          const k = Math.min(ANOT_MAX, d.v0.k * 2);
          setZoom({ k, x: d.i0.x / W, y: d.i0.y / H });
          return;
        }
        const q = aImg(p);
        const k = Math.min(ANOT_MAX, d.v0.k * Math.min(SW / dx, SH / dy));
        setZoom({ k, x: (q.x + d.i0.x) / 2 / W, y: (q.y + d.i0.y) / 2 / H });
        return;
      }
      if (d.mark && (d.mark.t === 'p' ? d.mark.pts.length > 1 : d.mark.w > 3 * u() && d.mark.h > 3 * u())) {
        ann.marks.push(d.mark);
        if (ann.marks.length > 60) ann.marks.shift();
        pintar(); enviar();
      }
    };
    hit.addEventListener('pointerup', soltar);
    hit.addEventListener('pointercancel', soltar);
    hit.addEventListener('pointerleave', () => { if (tool === 'ptr' && ann.ptr) { ann.ptr = null; pintar(); enviar(); } });
    // Rueda del ratón: amplía o aleja dejando quieto el punto bajo el cursor.
    hit.addEventListener('wheel', (e) => {
      if (!W) return;
      e.preventDefault();
      const p = punto(e), v = vista(), q = aImg(p);
      const { SW, SH } = box();
      const k = Math.max(1, Math.min(ANOT_MAX, v.k * (e.deltaY < 0 ? 1.25 : 0.8)));
      setZoom({ k, x: q.x / W - (p.px - SW / 2) / (k * v.bw), y: q.y / H - (p.py - SH / 2) / (k * v.bh) });
    }, { passive: false });
    // ---- Texto ----
    function ponerTexto(p) {
      const inp = $('anotText');
      const q = aImg(p), v = vista();
      inp.hidden = false;
      inp.value = '';
      inp.style.left = Math.min(p.px, stage.clientWidth - 220) + 'px';
      inp.style.top = Math.max(0, p.py - 18) + 'px';
      inp._at = { x: q.x, y: q.y, s: 46 * u() / v.k, c: color };
      inp._edit = null;
      setTimeout(() => inp.focus(), 0);
    }
    // Doble clic en un texto (con «Seleccionar»): se puede cambiar lo que dice.
    hit.addEventListener('dblclick', (e) => {
      if (tool !== 'sel' || !W) return;
      const p = punto(e);
      const id = marcaEn(aImg(p));
      const m = id && ann.marks.find((x) => x.id === id && x.t === 'x');
      if (!m) return;
      const inp = $('anotText');
      inp.hidden = false;
      inp.value = m.txt;
      inp.style.left = Math.min(p.px, stage.clientWidth - 220) + 'px';
      inp.style.top = Math.max(0, p.py - 18) + 'px';
      inp._edit = m.id;
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
    });
    $('anotText').addEventListener('keydown', (e) => {
      e.stopPropagation();
      const inp = $('anotText');
      if (e.key === 'Escape') { inp.hidden = true; return; }
      if (e.key !== 'Enter') return;
      const t = inp.value.trim();
      inp.hidden = true;
      if (inp._edit) {
        const m = ann.marks.find((x) => x.id === inp._edit);
        inp._edit = null;
        if (m && t) { m.txt = t.slice(0, 80); pintar(); enviar(); }
        return;
      }
      if (!t || !inp._at) return;
      ann.marks.push({ t: 'x', id: nid(), txt: t.slice(0, 80), x: +inp._at.x.toFixed(1), y: +inp._at.y.toFixed(1), s: +inp._at.s.toFixed(1), c: inp._at.c });
      pintar(); enviar();
    });
    $('anotText').addEventListener('blur', () => { $('anotText').hidden = true; });
    // ---- Teclado: Esc cierra, Ctrl + Z deshace ----
    document.addEventListener('keydown', (e) => {
      if (!$('anotModal').classList.contains('open') || e.target === $('anotText')) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cerrar(); }
      else if ((e.key === '+' || e.key === '=') && sel && tool === 'sel') { e.preventDefault(); tamano(1.2); }
      else if ((e.key === '-' || e.key === '_') && sel && tool === 'sel') { e.preventDefault(); tamano(1 / 1.2); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel && tool === 'sel') { e.preventDefault(); e.stopImmediatePropagation(); borrarSel(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopImmediatePropagation(); $('anotUndo').click(); }
    }, true);
    addEventListener('resize', () => { if (take) pintar(false); });
  }());

  // ---- Tamaño de las secciones de Output: se arrastran las líneas entre ellas ----
  // Alto: salidas ↕ paneles. Ancho: Escenas ↔ Fuentes ↔ Controles. Se recuerda en este equipo;
  // doble clic en una línea la deja como venía.
  (function resizable() {
    const obs = $('ads');
    const mon = obs.querySelector('.obs-monitors');
    const docks = obs.querySelector('.obs-docks');
    const parts = [...docks.children];
    const dEsc = parts[0], dFue = parts[1], dCtl = parts[parts.length - 1];
    const KEY = 'medios-output-tam';
    let t = {};
    try { t = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { t = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* sin almacenamiento */ } };
    const apply = () => {
      if (t.esc) docks.style.setProperty('--w-esc', t.esc + 'px'); else docks.style.removeProperty('--w-esc');
      if (t.ctl) docks.style.setProperty('--w-ctl', t.ctl + 'px'); else docks.style.removeProperty('--w-ctl');
      if (t.fue) docks.style.setProperty('--w-fue', t.fue + 'px'); else docks.style.removeProperty('--w-fue');
      if (t.mon) { obs.style.setProperty('--h-mon', t.mon * 2 + 'fr'); obs.style.setProperty('--h-dock', (1 - t.mon) * 2 + 'fr'); }
      else { obs.style.removeProperty('--h-mon'); obs.style.removeProperty('--h-dock'); }
    };
    const mk = (cls, key) => { const el = document.createElement('div'); el.className = 'split ' + cls; el.dataset.key = key; el.title = 'Arrastra para cambiar el tamaño · doble clic: como venía'; obs.appendChild(el); return el; };
    const hRow = mk('h', 'mon'), vEsc = mk('v', 'esc'), vFue = mk('v', 'fue'), vCtl = mk('v', 'ctl');
    function place() {
      const o = obs.getBoundingClientRect();
      const m = mon.getBoundingClientRect(), d = docks.getBoundingClientRect();
      const e = dEsc.getBoundingClientRect(), f = dFue.getBoundingClientRect(), c = dCtl.getBoundingClientRect();
      Object.assign(hRow.style, { left: '0px', width: o.width + 'px', top: (m.bottom + d.top) / 2 - o.top - 7 + 'px' });
      Object.assign(vEsc.style, { top: d.top - o.top + 'px', height: d.height + 'px', left: e.right - o.left + 0 + 'px' });
      Object.assign(vCtl.style, { top: d.top - o.top + 'px', height: d.height + 'px', left: c.left - o.left - 14 + 'px' });
      Object.assign(vFue.style, { top: d.top - o.top + 'px', height: d.height + 'px', left: f.right - o.left + 'px' });
    }
    new ResizeObserver(place).observe(obs);
    new ResizeObserver(place).observe(docks);
    apply();
    let drag = null;
    obs.addEventListener('pointerdown', (e) => {
      const s = e.target.closest('.split');
      if (!s) return;
      e.preventDefault();
      drag = s;
      s.classList.add('drag');
      document.body.classList.add('resizing');
      try { s.setPointerCapture(e.pointerId); } catch { /* sin captura: igual se arrastra sobre Output */ }
    });
    // Fluido: la línea sigue al mouse al instante y el tamaño se aplica una vez por cuadro (antes se
    // recalculaba todo en cada movimiento y la línea se medía a medio camino: se quedaba atrás).
    let ultimo = null, cuadro = 0, inicio = null;
    obs.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.split')) return;
      // Medidas fijas al empezar a arrastrar (no se vuelven a medir en cada movimiento).
      const o = obs.getBoundingClientRect(), d = docks.getBoundingClientRect();
      inicio = { o, d, fueLeft: dFue.getBoundingClientRect().left };
    }, true);
    function mover() {
      cuadro = 0;
      if (!drag || !ultimo || !inicio) return;
      const { o, d, fueLeft } = inicio, x = ultimo.clientX, y = ultimo.clientY;
      const k = drag.dataset.key;
      if (k === 'mon') t.mon = Math.max(0.22, Math.min(0.72, (y - o.top) / o.height));
      if (k === 'esc') t.esc = Math.round(Math.max(150, Math.min(460, x - d.left)));
      if (k === 'ctl') t.ctl = Math.round(Math.max(240, Math.min(560, d.right - x)));
      if (k === 'fue') t.fue = Math.round(Math.max(150, Math.min(520, x - fueLeft)));
      apply();
      // La línea que arrastras, pegada al mouse (dentro de sus límites).
      if (k === 'mon') drag.style.top = Math.max(o.height * 0.22, Math.min(o.height * 0.72, y - o.top)) - 7 + 'px';
      else if (k === 'esc') drag.style.left = d.left - o.left + t.esc + 'px';
      else if (k === 'fue') drag.style.left = fueLeft - o.left + t.fue + 'px';
      else if (k === 'ctl') drag.style.left = d.right - o.left - t.ctl - 14 + 'px';
    }
    obs.addEventListener('pointermove', (e) => {
      if (!drag) return;
      ultimo = e;
      if (!cuadro) cuadro = requestAnimationFrame(mover);
    });
    const end = () => {
      if (!drag) return;
      if (cuadro) { cancelAnimationFrame(cuadro); mover(); }
      drag.classList.remove('drag'); drag = null; ultimo = null; inicio = null;
      document.body.classList.remove('resizing');
      requestAnimationFrame(place);
      save();
    };
    obs.addEventListener('pointerup', end);
    obs.addEventListener('pointercancel', end);
    obs.addEventListener('dblclick', (e) => {
      const s = e.target.closest('.split');
      if (!s) return;
      delete t[s.dataset.key];
      apply(); place(); save();
    });
  }());

  // ---- Medidor de audio (entre Fuentes y Archivos) ----
  // Al elegir una fuente con sonido (audio de la PC, micrófono, video o audio de archivo) se ve su
  // nivel: verde, amarillo (fuerte) y rojo (al límite), con la marca del pico. Lo que suena en un
  // archivo se mide con una copia muda que va al mismo tiempo que las pantallas.
  (function medidor() {
    const vu = $('mxMeter'), mixer = $('mixer');
    const MUTE_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
    const MUTE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
    const ajusteDe = (key) => { const a = (Timer.state.audioFuentes || {})[key]; return { db: 0, mute: false, ...(a || {}), eq: { g: 0, m: 0, a: 0, ...((a && a.eq) || {}) } }; };
    function pintarMezcla() {
      const key = med && med.key;
      mixer.classList.toggle('on', !!key);
      const a = key ? ajusteDe(key) : { db: 0, mute: false };
      $('mxMute').innerHTML = a.mute ? MUTE_ON : MUTE_OFF;
      $('mxMute').classList.toggle('muted', !!a.mute);
      $('mxMute').title = a.mute ? 'Activar el sonido de esta fuente' : 'Silenciar esta fuente';
      mixer.classList.toggle('mute', !!a.mute);
      if (document.activeElement !== $('mxFader')) $('mxFader').value = a.db;
      const dbVer = key && faderVivo != null ? faderVivo : a.db; // mientras se arrastra, lo de la barra
      vu.style.setProperty('--lim', String((dbVer + 60) / 60));
      $('mxDb').textContent = key ? (a.mute ? 'Mudo' : `${dbVer.toFixed(1)} dB`) : '—';
      mixer.title = key ? 'Audio de «' + ((cameras.find((x) => 'cam:' + x.deviceId === key) || items.find((x) => 'file:' + x.id === key) || {}).name || 'la fuente') + '»' : 'Elige una fuente con sonido';
    }
    Timer.onChange(() => pintarMezcla());
    $('mxMute').addEventListener('click', () => { if (!med) return; const a = ajusteDe(med.key); Timer.actions.setAudioFuente(med.key, { mute: !a.mute }); });
    // La barra es el techo de la fuente: mientras se arrastra, el medidor y el volumen de las pantallas
    // siguen al momento (el volumen se manda unas 8 veces por segundo, no en cada movimiento).
    let faderVivo = null, faderEnvio = 0;
    $('mxFader').addEventListener('input', (e) => {
      if (!med) return;
      const v = Number(e.target.value);
      faderVivo = v;
      $('mxDb').textContent = `${v.toFixed(1)} dB`;
      vu.style.setProperty('--lim', String((v + 60) / 60));
      const ahora = performance.now();
      if (ahora - faderEnvio > 120) { faderEnvio = ahora; Timer.actions.setAudioFuente(med.key, { db: v }); }
    });
    $('mxFader').addEventListener('change', (e) => { if (med) Timer.actions.setAudioFuente(med.key, { db: Number(e.target.value) }); faderVivo = null; e.target.blur(); });
    $('mxFader').addEventListener('dblclick', () => { if (med) Timer.actions.setAudioFuente(med.key, { db: 0 }); });
    // Ecualizador
    const EQ = [['eqG', 'g'], ['eqM', 'm'], ['eqA', 'a']];
    const pintarEq = (eq) => EQ.forEach(([id, k]) => { $(id).value = eq[k]; $(id + 'v').textContent = (eq[k] > 0 ? '+' : '') + Number(eq[k]).toFixed(1) + ' dB'; });
    $('mxGear').addEventListener('click', () => {
      if (!med) return;
      $('eqTitle').textContent = 'Ecualizador · ' + (mixer.title.replace(/^Audio de /, '') || 'fuente');
      pintarEq(ajusteDe(med.key).eq);
      $('eqModal').classList.add('open');
    });
    EQ.forEach(([id, k]) => $(id).addEventListener('input', () => {
      if (!med) return;
      const eq = { ...ajusteDe(med.key).eq, [k]: Number($(id).value) };
      pintarEq(eq);
      Timer.actions.setAudioFuente(med.key, { eq });
    }));
    $('eqReset').addEventListener('click', () => { if (!med) return; const eq = { g: 0, m: 0, a: 0 }; pintarEq(eq); Timer.actions.setAudioFuente(med.key, { eq }); });
    $('eqOk').addEventListener('click', () => $('eqModal').classList.remove('open'));
    $('eqModal').addEventListener('click', (e) => { if (e.target === $('eqModal')) $('eqModal').classList.remove('open'); });
    let med = null; // { key, stream, ctx, an, au, sync }
    function parar() {
      if (!med) return;
      if (med.stream) med.stream.getTracks().forEach((t) => t.stop());
      if (med.au) { med.au.pause(); med.au.removeAttribute('src'); med.au.load(); }
      clearInterval(med.sync);
      try { med.ctx.close(); } catch { /* ya */ }
      med = null;
      vu.style.setProperty('--n', '0'); vu.style.setProperty('--p', '0');
      pintarMezcla();
    }
    // El archivo que hay que medir y dónde está sonando (si está en alguna salida).
    const archivoDe = (key) => {
      if (key.startsWith('file:')) { const it = items.find((x) => x.id === key.slice(5)); return it && it.kind === 'video' ? it : null; }
      const c = cameras.find((x) => 'cam:' + x.deviceId === key);
      return c && c.fuente && c.fuente.tipo === 'archivo' && c.fuente.media && c.fuente.media.kind === 'video' ? c.fuente.media : null;
    };
    const enSalida = (key, it) => {
      const s = slotsOf(Timer.state).find((x) => x.source === 'media' && x.media && (x.media.fuenteKey === key || (key.startsWith('file:') && x.media.id === it.id)));
      return s ? s.media : null;
    };
    async function medir(key) {
      if (med && med.key === key) return;
      parar();
      const c = key.startsWith('cam:') ? cameras.find((x) => 'cam:' + x.deviceId === key) : null;
      const it = archivoDe(key);
      const audioCap = c && c.fuente && c.fuente.tipo === 'audio' ? c.fuente : null;
      if (!it && !audioCap) return; // sin sonido: no hay medidor
      const ctx = new AudioContext();
      const an = ctx.createAnalyser(); an.fftSize = 1024;
      med = { key, ctx, an };
      try {
        if (audioCap) {
          const st = await fuenteStream(audioCap);
          if (!med || med.key !== key) { st.getTracks().forEach((t) => t.stop()); return; }
          med.stream = st;
          ctx.createMediaStreamSource(st).connect(an);
        } else {
          const au = new Audio('/media/' + it.file);
          au.preload = 'auto';
          med.au = au;
          ctx.createMediaElementSource(au).connect(an); // no va a los parlantes: solo se mide
          const seguir = () => {
            const m = enSalida(key, it);
            if (!m || !m.playing) { if (!au.paused) au.pause(); return; }
            let t = mediaPosition(m);
            if (au.duration && m.loop) t %= au.duration;
            if (Math.abs(au.currentTime - t) > 0.35) au.currentTime = t;
            if (au.paused) au.play().catch(() => {});
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          };
          seguir();
          med.sync = setInterval(seguir, 500);
        }
      } catch { parar(); return; }
      pintarMezcla();
      const datos = new Float32Array(an.fftSize);
      let nivel = 0, pico = 0, picoAt = 0;
      const dibujar = () => {
        if (!med || med.an !== an) return;
        requestAnimationFrame(dibujar);
        if (!isOpen()) return;
        an.getFloatTimeDomainData(datos);
        let max = 0; for (let i = 0; i < datos.length; i++) { const v = Math.abs(datos[i]); if (v > max) max = v; }
        const aj = ajusteDe(key);
        const dbBarra = faderVivo != null ? faderVivo : aj.db; // mientras se arrastra, la barra manda
        const db = aj.mute ? -100 : (max > 0 ? 20 * Math.log10(max) : -100) + dbBarra;
        const techo = Math.max(0, Math.min(1, (dbBarra + 60) / 60)); // la línea azul: nada pasa de ahí
        const k = Math.max(0, Math.min(techo, (db + 60) / 60)); // -60 dB … 0 dB
        nivel = k > nivel ? k : nivel * 0.9 + k * 0.1;      // sube rápido, baja suave
        if (nivel > techo) nivel = techo;                    // al bajar la barra, baja al momento
        const ahora = performance.now();
        if (k >= pico || ahora - picoAt > 1200) { pico = Math.max(k, pico * 0.97); if (k >= pico) picoAt = ahora; }
        if (pico > techo) pico = techo;                      // el pico tampoco se queda arriba
        vu.style.setProperty('--n', nivel.toFixed(3));
        vu.style.setProperty('--p', pico.toFixed(3));
      };
      dibujar();
    }
    window.medirFuente = (key) => { medir(key); };
    pintarMezcla();
    // Un video que suena en alguna salida se sigue midiendo aunque se deje de elegir (antes, tocar
    // cualquier otra parte de MeDios quitaba el medidor con el video sonando).
    const sonando = (key) => { const it = archivoDe(key); const m = it && enSalida(key, it); return !!(m && m.playing); };
    const videoAlAire = () => {
      const lista = slotsOf(Timer.state).map((s, i) => ({ s, i })).filter(({ s }) => s && s.source === 'media' && s.media && s.media.playing && s.media.kind === 'video');
      const o = lista.find(({ i }) => i === selSlot) || lista[0];
      return o ? (o.s.media.fuenteKey || 'file:' + o.s.media.id) : null;
    };
    window.soltarArchivoMedido = () => { if (med && med.key.startsWith('file:') && !sonando(med.key)) parar(); };
    Timer.onChange(() => {
      const elegido = selectedId ? 'file:' + selectedId : null;
      if (med && (med.key === elegido || sonando(med.key))) return; // lo que se mide sigue vigente
      if (med && archivoDe(med.key) && !elegido) parar();          // el video terminó o se quitó
      if (!med && !elegido) { const k = videoAlAire(); if (k && archivoDe(k)) medir(k); }
    });
    // Si la fuente medida ya no existe, o Output se cierra mucho rato, se suelta.
    Timer.onChange(() => { if (med && med.key.startsWith('cam:') && !cameras.some((x) => 'cam:' + x.deviceId === med.key)) parar(); });
  }());

  // ---- Atajos (solo con Anuncios abierto y sin escribir en un campo) ----
  document.addEventListener('keydown', (e) => {
    if (!isOpen() || document.querySelector('.modal.open') || (e.target.closest && e.target.closest('input[type=text], input[type=search], textarea, select'))) return;
    // Enter solo envía si no se está pulsando un botón (Enter sobre un archivo solo lo selecciona).
    if (window.grabandoAtajo) return;
    if (atajoEs(e, 'anuncio-enviar') && !(e.target.closest && e.target.closest('button'))) { e.preventDefault(); anuncio(); }
    else if (atajoEs(e, 'anuncio-aire')) { e.preventDefault(); toggleAir(); }
  });

  loadItems();
  loadAudioDevices();
})();
