// Letras de cantos al estilo ProPresenter: biblioteca, lista del servicio, diapositivas
// y control de lo que se ve en la pantalla. Usa Timer (common.js) para el estado compartido.
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---- Grupos de diapositivas y sus colores (los mismos del temporizador) ----
  const GROUP_COLORS = [
    [/^(pre[\s-]?coro|pre[\s-]?chorus)/i, PHASES[1].tint1],
    [/^(coro|chorus|estribillo)/i, PHASES[1].color],
    [/^(puente|bridge)/i, PHASES[2].color],
    [/^(verso|estrofa|verse)/i, PHASES[0].color],
    [/^(intro|final|outro|tag|interludio|instrumental)/i, '#8e8e93'],
  ];
  const DEFAULT_COLOR = '#0a84ff';
  const groupColor = (name) => (GROUP_COLORS.find(([re]) => re.test(name)) || [, DEFAULT_COLOR])[1];

  // Convierte el texto de una canción en diapositivas: una línea en blanco separa
  // diapositivas y una línea "[Coro]" abre un grupo nuevo (y siempre empieza diapositiva,
  // aunque no haya línea en blanco antes).
  function parseSong(text) {
    const slides = [];
    let group = '';
    for (const block of String(text || '').replace(/\r/g, '').split(/\n\s*\n/)) {
      let lines = [];
      const flush = () => {
        const body = lines.join('\n').trim();
        if (body) {
          // Ajustes › General › Líneas por diapositiva: los versos largos se parten en partes parejas.
          const max = letraAjustes(Timer.state).lineas;
          const ls = body.split('\n');
          const partes = max && ls.length > max ? Math.ceil(ls.length / max) : 1;
          const tam = Math.ceil(ls.length / partes);
          for (let k = 0; k < ls.length; k += tam) {
            const txt = ls.slice(k, k + tam).join('\n').trim();
            if (txt) slides.push({ group: group || 'Diapositiva', g: group, color: groupColor(group), text: txt });
          }
        }
        lines = [];
      };
      for (const line of block.split('\n')) {
        const header = line.match(/^\s*\[(.+?)\]\s*$/);
        if (header) { flush(); group = header[1].trim(); }
        else lines.push(line.trim());
      }
      flush();
    }
    return slides;
  }

  // ---- Biblioteca compartida (servidor: /api/library) ----
  // folders: [{ id, name }] en el orden elegido; cada canción guarda en folder el id de su carpeta.
  let lib = { songs: [], service: [], folders: [] };
  const findSong = (id) => lib.songs.find((s) => s.id === id);
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  let saving = 0;
  // Cuenta los cambios hechos aquí: una lectura que empezó antes de un cambio llega con la lista
  // vieja y no debe reemplazar la nueva (si no, el canto recién agregado desaparecía).
  let changeSeq = 0;
  // false mientras el PC no haya podido leer los cantos: así nunca se guarda una lista vacía encima.
  let libReady = false;
  async function loadLibrary() {
    const seq = changeSeq;
    try {
      const res = await fetch('/api/library', { cache: 'no-store' });
      const body = await res.json();
      const data = body.library;
      if (saving || seq !== changeSeq) return; // hubo un cambio aquí después de pedir la lista
      libReady = body.cargada !== false;
      if (data && Array.isArray(data.songs)) {
        // Se normaliza cada canción para que un dato incompleto no rompa la lista.
        const folders = (Array.isArray(data.folders) ? data.folders : [])
          .filter((f) => f && typeof f === 'object' && f.id)
          .map((f) => ({ id: String(f.id), name: String(f.name || 'Carpeta') }));
        const songs = data.songs
          .filter((s) => s && typeof s === 'object' && s.id)
          .map((s) => ({
            id: String(s.id), title: String(s.title || 'Sin título'), author: String(s.author || ''), text: String(s.text || ''),
            folder: folders.some((f) => f.id === s.folder) ? s.folder : '',
          }));
        const service = (Array.isArray(data.service) ? data.service : []).filter((id, i, arr) => songs.some((s) => s.id === id) && arr.indexOf(id) === i);
        // Listas por fecha (de /planear) y datos de la lista del día: se conservan tal cual.
        const extra = {};
        for (const k of ['plans', 'serviceDate', 'servicePlanAt', 'servicePlanIds', 'serviceRev', 'serviceFrom']) if (data[k] !== undefined) extra[k] = data[k];
        const next = { songs, service, folders, ...extra };
        // Solo se repinta si algo cambió (p. ej. desde la otra computadora).
        if (JSON.stringify(next) === JSON.stringify(lib)) return;
        // La lista del día llegó (o cambió) desde Planear: se avisa.
        if ((Number(next.serviceRev) || 0) > (Number(lib.serviceRev) || 0) && lib.songs.length) {
          toastMsg(`📋 Servicio actualizado desde la app: ${next.service.length} canto${next.service.length === 1 ? '' : 's'}`);
        } else if (lib.songs.length) {
          // Llegó (o cambió) una lista desde la app: se avisa con su fecha.
          const before = (lib.plans && typeof lib.plans === 'object') ? lib.plans : {};
          const after = (next.plans && typeof next.plans === 'object') ? next.plans : {};
          const changed = Object.keys(after).filter((k) => after[k] && after[k].source === 'app' && (!before[k] || before[k].updated !== after[k].updated)).sort();
          if (changed.length) toastMsg(`📅 ${changed.length === 1 ? `Lista ${before[changed[0]] ? 'actualizada' : 'nueva'} para el ${niceDay(changed[0])}` : `${changed.length} listas nuevas o actualizadas`}: ábrela en «📅 Listas»`);
        }
        lib = next;
      }
    } catch { return; /* sin conexión: se queda con lo que hay */ }
    renderAll();
  }
  async function saveLibrary() {
    changeSeq++;
    if (!libReady) {
      toastMsg('Todavía no se cargaron los cantos guardados: espera unos segundos y vuelve a intentarlo');
      loadLibrary();
      return;
    }
    saving++;
    try {
      const res = await fetch('/api/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lib) });
      if (!res.ok) throw new Error(res.status);
    } catch { toastMsg('No se pudo guardar: revisa que el Temporizador esté abierto'); }
    saving--;
  }
  const toastMsg = (t) => (window.toast ? window.toast(t) : null);

  // ---- Selección y lista ----
  let tab = 'service';
  let selectedId = null;
  let query = '';

  function visibleSongs() {
    if (tab === 'service') return lib.service.map(findSong).filter(Boolean);
    const q = sinTildes(query.trim());
    return lib.songs
      .filter((s) => !q || sinTildes(s.title).includes(q) || sinTildes(s.author).includes(q) || sinTildes(s.text).includes(q));
  }
  // Para buscar sin importar tildes ni mayúsculas: «senor» encuentra «Señor», «cancion» encuentra «Canción».
  const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  // Carpetas plegadas en este dispositivo.
  const closedFolders = new Set();
  const FOLDER_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

  function songRow(s, i, live) {
    const count = parseSong(s.text).length;
    const inService = lib.service.includes(s.id);
    const acts = tab === 'service'
      ? `<button data-act="up" title="Subir">↑</button><button data-act="down" title="Bajar">↓</button><button data-act="remove" title="Quitar del servicio">✕</button>`
      : `${query.trim() ? '' : '<button data-act="up" title="Subir">↑</button><button data-act="down" title="Bajar">↓</button>'}<button data-act="add" title="${inService ? 'Ya está en el servicio' : 'Añadir al servicio'}" class="${inService ? 'added' : ''}">${inService ? '✓' : '＋'}</button><button data-act="delsong" class="del" title="Eliminar de la biblioteca">🗑</button>`;
    return `<div class="song-row ${s.id === selectedId ? 'sel' : ''}" data-id="${esc(s.id)}">` +
      (tab === 'service' ? `<span class="num">${i + 1}</span>` : '') +
      `<div class="song-info"><b>${esc(s.title)}</b><small>${s.author ? esc(s.author) + ' · ' : ''}${count} diapositiva${count === 1 ? '' : 's'}</small></div>` +
      (window.letrasFondoAsignado && window.letrasFondoAsignado(s.id) ? '<span class="fondo-dot" title="Tiene un fondo asignado para este servicio"></span>' : '') +
      (live && live.songId === s.id ? '<span class="onair" title="En pantalla"></span>' : '') +
      `<div class="row-acts">${acts}</div></div>`;
  }

  // Biblioteca: carpetas en el orden elegido y, al final, las canciones sin carpeta.
  function renderTree(live) {
    const html = lib.folders.map((f, i) => {
      const songs = lib.songs.filter((s) => s.folder === f.id);
      const open = !closedFolders.has(f.id);
      return `<div class="folder-row" data-folder="${esc(f.id)}">` +
        `<span class="chev2 ${open ? 'open' : ''}">›</span><span class="folder-ico">${FOLDER_ICON}</span>` +
        `<b>${esc(f.name)}</b><small>${songs.length}</small>` +
        `<div class="row-acts"><button data-fact="up" title="Subir carpeta" ${i === 0 ? 'disabled' : ''}>↑</button>` +
        `<button data-fact="down" title="Bajar carpeta" ${i === lib.folders.length - 1 ? 'disabled' : ''}>↓</button>` +
        `<button data-fact="rename" title="Renombrar">✎</button><button data-fact="delete" title="Eliminar carpeta (las canciones no se borran)">✕</button></div></div>` +
        (open ? `<div class="folder-songs">${songs.map((s, j) => songRow(s, j, live)).join('') || '<div class="folder-empty">Carpeta vacía</div>'}</div>` : '');
    }).join('');
    const loose = lib.songs.filter((s) => !s.folder);
    const looseHtml = loose.map((s, j) => songRow(s, j, live)).join('');
    return html + (lib.folders.length && loose.length ? '<div class="folder-label">Sin carpeta</div>' : '') + looseHtml;
  }

  // Aviso arriba del Servicio: la lista del día planeada desde otro equipo, y botón para planear.
  const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  // Arriba del Servicio: la lista de hoy (o la próxima) y el botón del calendario de listas.
  const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dateOf = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const niceDay = (k) => dateOf(k).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
  const capFirst = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const plansMap = () => (lib.plans && typeof lib.plans === 'object' ? lib.plans : {});
  const planStatus = (p) => (p.source !== 'app' ? 'planear' : ['enviada', 'revision', 'listo'].includes(p.status) ? 'enviada' : 'prep');
  function renderPlanInfo() {
    const box = $('planInfo');
    if (!box) return;
    box.hidden = tab !== 'service';
    const plans = plansMap();
    const today = dayKey();
    const next = Object.keys(plans).filter((k) => k > today && (plans[k].ids || []).length).sort()[0];
    const tp = plans[today];
    const html = (tp && (tp.ids || []).length
      ? `<span>📋 Lista de hoy${tp.title ? ' · ' + esc(tp.title) : ''}<small>${tp.leader ? '🎤 ' + esc(tp.leader) + ' · ' : ''}${tp.ids.length} cantos${lib.serviceDate === today ? ' · ya está en el Servicio' : ''}</small></span>`
      : `<span>Sin lista para hoy<small>${next ? `Próxima: ${esc(niceDay(next))}` : 'Las listas hechas en la app aparecen en el calendario'}</small></span>`) +
      '<button class="mini" type="button" id="openLists" title="Ver las listas por fecha y cargar una en el Servicio">📅 Listas</button>';
    if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
    // Hoy hay lista: la sección se marca con el color del logo y late suave. Al aparecer, un
    // destello («splash») que sale desde el centro.
    const hoy = !!(tp && (tp.ids || []).length);
    if (hoy && !box.classList.contains('hoy')) {
      box.classList.add('hoy');
      box.classList.remove('splash'); void box.offsetWidth; box.classList.add('splash');
      clearTimeout(renderPlanInfo.t);
      renderPlanInfo.t = setTimeout(() => box.classList.remove('splash'), 1400);
    } else if (!hoy) box.classList.remove('hoy', 'splash');
  }
  $('planInfo').addEventListener('click', (e) => { if (e.target.closest('#openLists')) openLists(); });
  // El destello se repite cada vez que se abre «Letras de cantos» en un día con lista.
  function planSplash() {
    const box = $('planInfo');
    if (!box || !box.classList.contains('hoy')) return;
    box.classList.remove('splash'); void box.offsetWidth; box.classList.add('splash');
    clearTimeout(renderPlanInfo.t);
    renderPlanInfo.t = setTimeout(() => box.classList.remove('splash'), 1400);
  }
  const cantosSec = document.querySelector('[data-section="cantos"]');
  if (cantosSec) new MutationObserver(() => { if (!cantosSec.hidden) planSplash(); }).observe(cantosSec, { attributes: true, attributeFilter: ['hidden'] });

  // ---- Calendario de listas ----
  // Cada día con lista lleva un punto (verde: enviada; naranja: en preparación; celeste: de
  // «Planear cantos»). Al elegir el día se ve la lista y «Cargar en el Servicio» la pone lista.
  let calMonth = null; // primer día del mes que se ve
  let calSel = '';
  function openLists() {
    const plans = plansMap();
    const today = dayKey();
    // Abre en hoy si tiene lista; si no, en la próxima con lista.
    calSel = plans[today] ? today : Object.keys(plans).filter((k) => k >= today).sort()[0] || today;
    const d = dateOf(calSel);
    calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    renderCalendar();
    $('listsModal').classList.add('open');
    // Revisa la nube en ese momento, por si alguien acaba de enviar una lista.
    fetch('/api/nube', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"op":"revisar"}' })
      .then(() => loadLibrary()).then(() => { if ($('listsModal').classList.contains('open')) renderCalendar(); }).catch(() => {});
  }
  function renderCalendar() {
    const plans = plansMap();
    const today = dayKey();
    $('calMonth').textContent = capFirst(calMonth.toLocaleDateString('es', { month: 'long' })) + ' ' + calMonth.getFullYear();
    const first = new Date(calMonth);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7)); // la semana empieza el lunes
    let html = ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((w) => `<span class="wd">${w}</span>`).join('');
    for (let i = 0; i < 42; i++) {
      const day = new Date(start); day.setDate(start.getDate() + i);
      const k = keyOf(day);
      const p = plans[k];
      const has = p && (p.ids || []).length;
      html += `<button type="button" data-day="${k}" class="${day.getMonth() !== calMonth.getMonth() ? 'out ' : ''}${k === today ? 'today ' : ''}${k === calSel ? 'sel ' : ''}${has ? 'has' : ''}">${day.getDate()}${has ? `<i class="dot ${planStatus(p)}"></i>` : ''}</button>`;
    }
    $('calGrid').innerHTML = html;
    renderCalDetail();
  }
  function renderCalDetail() {
    const p = plansMap()[calSel];
    const box = $('calDetail');
    if (!p || !(p.ids || []).length) {
      box.innerHTML = `<h4>${esc(capFirst(niceDay(calSel)))}</h4><div class="cal-empty">No hay una lista para este día.<br>Las listas que se hacen en la app «Listas de alabanza» aparecen aquí solas.</div>`;
      return;
    }
    const st = planStatus(p);
    const items = Array.isArray(p.items) && p.items.length ? p.items : p.ids.map((id) => ({ songId: id }));
    const rows = items.map((it, i) => {
      const s = findSong(it.songId);
      const title = (s && s.title) || it.title || 'Canto';
      return `<div class="cal-song${s ? '' : ' missing'}" style="--i:${i}"><span class="n">${i + 1}</span><span><b>${esc(title)}</b><small>${s ? (s.author ? esc(s.author) : (() => { const n = parseSong(s.text).length; return `${n} diapositiva${n === 1 ? '' : 's'}`; })()) : 'Aún no está en Letras (se agrega solo al sincronizar)'}${it.notes ? ' · ' + esc(it.notes) : ''}</small></span>${it.key ? `<span class="key">${esc(it.key)}</span>` : '<span></span>'}</div>`;
    }).join('');
    const ready = items.filter((it) => findSong(it.songId)).length;
    box.innerHTML = `<h4><span>${esc(capFirst(niceDay(calSel)))}</span>${st !== 'planear' ? `<span class="pill ${st}">${st === 'enviada' ? '✓ Enviada' : 'En preparación'}</span>` : ''}</h4>
      <div class="meta">${esc(p.title || 'Servicio')}${p.leader ? ' · 🎤 ministra ' + esc(p.leader) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div>
      <div class="cal-songs">${rows}</div>
      <button class="btn" type="button" id="calLoad"${ready ? '' : ' disabled'}>Cargar en el Servicio (${ready} canto${ready === 1 ? '' : 's'})</button>`;
  }
  $('calGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    calSel = b.dataset.day;
    const d = dateOf(calSel);
    if (d.getMonth() !== calMonth.getMonth()) calMonth = new Date(d.getFullYear(), d.getMonth(), 1);
    renderCalendar();
  });
  $('calPrev').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderCalendar(); });
  $('calNext').addEventListener('click', () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderCalendar(); });
  $('listsClose').addEventListener('click', () => $('listsModal').classList.remove('open'));
  $('listsModal').addEventListener('click', (e) => { if (e.target === $('listsModal')) $('listsModal').classList.remove('open'); });
  $('calDetail').addEventListener('click', (e) => {
    if (!e.target.closest('#calLoad')) return;
    const p = plansMap()[calSel];
    if (!p) return;
    const ids = (p.ids || []).filter((id, i, a) => findSong(id) && a.indexOf(id) === i);
    if (lib.service.length && !lib.service.every((id) => ids.includes(id)) && !confirm(`El Servicio tiene otros cantos. ¿Cambiarlo por la lista del ${niceDay(calSel)}?`)) return;
    lib.service = ids;
    lib.serviceFrom = calSel; // si cambian esta lista en la app, el Servicio se actualiza solo
    saveLibrary();
    if (tab !== 'service') document.querySelector('#libTabs [data-tab="service"]').click();
    selectedId = ids[0] || null;
    renderAll();
    $('listsModal').classList.remove('open');
    serviceArrive();
    toastMsg(`📋 Lista del ${niceDay(calSel)} cargada en el Servicio: ${ids.length} cantos`);
  });
  // Al cargar una lista en el Servicio: el panel se ilumina con el color del logo y los cantos
  // entran uno por uno, suave (después de que se cierra el calendario).
  function serviceArrive() {
    const panel = $('songList').closest('.lib');
    const list = $('songList');
    if (!panel || !list) return;
    [panel, list].forEach((el) => el.classList.remove('arrive'));
    void panel.offsetWidth;
    panel.classList.add('arrive');
    list.classList.add('arrive');
    list.querySelectorAll('.song-row').forEach((r, i) => r.style.setProperty('--ai', i));
    $('slides').classList.remove('arrive'); void $('slides').offsetWidth; $('slides').classList.add('arrive');
    clearTimeout(serviceArrive.t);
    serviceArrive.t = setTimeout(() => { [panel, list, $('slides')].forEach((el) => el.classList.remove('arrive')); }, 2200);
  }

  function renderList() {
    // Mientras se arrastra un canto no se rehace la lista (se perdería el arrastre).
    if (document.body.classList.contains('sorting-now')) { renderList.later = true; return; }
    renderPlanInfo();
    const songs = visibleSongs();
    const live = liveInfo();
    if (tab === 'library' && !query.trim() && lib.folders.length) {
      $('songList').innerHTML = renderTree(live);
      return;
    }
    if (!songs.length) {
      $('songList').innerHTML = `<div class="list-empty">${tab === 'service'
        ? 'La lista del servicio está vacía.<br>Añade canciones desde la Biblioteca con <b>＋</b>.'
        : lib.songs.length ? 'Sin resultados.' : 'Aún no hay canciones.<br>Crea la primera con <b>Nueva canción</b>.'}</div>`;
      return;
    }
    $('songList').innerHTML = songs.map((s, i) => songRow(s, i, live)).join('');
  }

  function renderSlides() {
    const song = findSong(selectedId);
    $('editSong').hidden = !song;
    if (!song) {
      pintarFuente(null);
      $('songTitle').textContent = 'Selecciona una canción';
      $('songMeta').textContent = '';
      $('legend').innerHTML = '';
      $('slides').innerHTML = `<div class="slides-empty"><div class="empty-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg></div>` +
        (lib.songs.length ? 'Elige una canción de la lista para ver sus diapositivas.' : 'Crea tu primera canción con <b>＋ Nueva canción</b>.') + '</div>';
      return;
    }
    const slides = parseSong(song.text);
    pintarFuente(song);
    $('songTitle').textContent = song.title;
    $('songMeta').textContent = `${song.author ? song.author + ' · ' : ''}${slides.length} diapositiva${slides.length === 1 ? '' : 's'}`;
    const groups = [...new Map(slides.map((s) => [s.group, s.color])).entries()];
    $('legend').innerHTML = groups.map(([g, c]) => `<span style="--g:${c}">${esc(g)}</span>`).join('');
    $('slides').innerHTML = slides.length
      ? slides.map((s, i) => `<button type="button" class="slide" data-i="${i}" style="--g:${s.color}">` +
          `<div class="slide-text">${esc(s.text)}</div><div class="slide-foot"><span>${i + 1}</span>${esc(s.group)}</div></button>`).join('')
      : '<div class="slides-empty">Esta canción no tiene letra todavía. Pulsa <b>Editar</b> para escribirla.</div>';
    markLive();
    renderPick();
  }

  function renderAll() { renderList(); renderSlides(); renderLivePanel(); }

  // ---- En vivo ----
  // La diapositiva actual (la que muestran todas las salidas con «Letras»), aunque la salida
  // principal esté mostrando otra cosa (temporizador, anuncio…).
  function liveInfo() {
    const scr = Timer.state.screen || {};
    return scr.text && scr.songId ? scr : null;
  }

  function goLive(song, index) {
    const slides = parseSong(song.text);
    const slide = slides[index];
    if (!slide) return;
    // La siguiente diapositiva va también: las salidas la muestran abajo, más pequeña.
    const after = following(song, index);
    const nextSlide = after ? parseSong(after.song.text)[after.index] : null;
    const next = nextSlide ? nextSlide.text : '';
    // Para la pantalla de retorno: la parte actual (Verso, Coro…) y, si la siguiente diapositiva
    // es de otra parte, cuál sigue («SIGUE CORO» + su letra en un renglón).
    // En la última diapositiva del canto no hay aviso: se espera a que el director pida lo siguiente.
    const oneLine = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean).join(' / ');
    const nextPart = !nextSlide ? null
      : nextSlide.group !== slide.group ? { label: nextSlide.group, color: nextSlide.color, first: nextSlide.text.split('\n')[0], text: oneLine(nextSlide.text) } : null;
    // Ajustes › General: sin marcas de repetición / en mayúsculas (solo en las pantallas).
    const aj = letraAjustes(Timer.state);
    const pant = (x) => letraEnPantalla(x, aj);
    if (nextPart) { nextPart.first = pant(nextPart.first); nextPart.text = pant(nextPart.text); }
    const patch = { songId: song.id, index, text: pant(slide.text) || slide.text, group: slide.group, groupColor: slide.color, nextPart, title: song.title, author: song.author || '', next: pant(next), ref: '', bib: null, font: fuenteDe(song.id) };
    ponerFondoDe(song.id);
    // Solo cambia la diapositiva: las salidas con «Letras» la muestran al momento. La tablet no
    // cambia a letras por esto (se elige en Temporizador › Enviar a la tablet).
    Timer.actions.setScreen(patch);
  }
  const soloLetras = () => document.body.classList.contains('solo-letras');

  function markLive() {
    const live = liveInfo();
    document.querySelectorAll('#slides .slide').forEach((el) => {
      el.classList.toggle('is-live', !!live && live.songId === selectedId && live.index === Number(el.dataset.i));
    });
    const liveEl = document.querySelector('#slides .slide.is-live');
    if (liveEl) centrarEnVivo(liveEl);
  }

  // Letra que sigue (la de abajo, más pequeña): solo dentro del mismo canto. En la última
  // diapositiva no se adelanta nada del canto siguiente hasta que lo elijas.
  function following(song, index) {
    const slides = parseSong(song.text);
    return index + 1 < slides.length ? { song, index: index + 1 } : null;
  }

  // Siguiente diapositiva: dentro de la canción, y al terminar, la siguiente del servicio.
  function neighbour(dir) {
    const live = liveInfo();
    const song = live ? findSong(live.songId) : findSong(selectedId);
    if (!song) return null;
    const slides = parseSong(song.text);
    if (!live) return slides.length ? { song, index: dir > 0 ? 0 : slides.length - 1 } : null;
    const i = live.index + dir;
    if (i >= 0 && i < slides.length) return { song, index: i };
    // Ajustes › General: «Al terminar un canto, seguir con el siguiente» apagado = se detiene ahí.
    if (!letraAjustes(Timer.state).seguir) return null;
    // Al pasar de la última diapositiva sigue el próximo canto del Servicio (o de la lista que se
    // ve); al retroceder desde la primera, la última del canto anterior.
    const order = lib.service.includes(song.id) ? lib.service.map(findSong).filter(Boolean) : visibleSongs();
    let k = order.findIndex((s) => s.id === song.id);
    if (k < 0) return null;
    for (k += dir; k >= 0 && k < order.length; k += dir) {
      const n = parseSong(order[k].text).length;
      if (n) return { song: order[k], index: dir > 0 ? 0 : n - 1 };
    }
    return null;
  }

  function step(dir) {
    const target = neighbour(dir);
    if (!target) return;
    const live = liveInfo();
    const otroCanto = !!live && live.songId !== target.song.id;
    if (target.song.id !== selectedId) { selectedId = target.song.id; renderList(); renderSlides(); }
    // Ajustes › General › «Al cambiar de canto con la flecha»: «Sin la primera diapositiva» elige el
    // canto siguiente y deja la pantalla sin letra; con → otra vez sale su primera diapositiva.
    if (dir > 0 && otroCanto && letraAjustes(Timer.state).alCambiar === 'esperar') { show('text'); return; }
    goLive(target.song, target.index);
  }

  function renderLivePanel() {
    const scr = Timer.state.screen || {};
    const mode = scr.mode === 'lyrics' || scr.mode === 'black' ? scr.mode : 'timer';
    document.querySelectorAll('[data-show]').forEach((b) => {
      b.classList.toggle('on', (b.dataset.show === 'text' && mode === 'lyrics' && !scr.text) || b.dataset.show === mode);
    });
    const next = neighbour(1);
    if (next) {
      const slide = parseSong(next.song.text)[next.index];
      const other = !liveInfo() || next.song.id !== liveInfo().songId;
      $('nextText').innerHTML = `<small>${other ? esc(next.song.title) + ' · ' : ''}${esc(slide.group)}</small>${esc(slide.text)}`;
    } else {
      $('nextText').textContent = '—';
    }
  }

  // ---- Editor ----
  let editingId = null;

  // Raya entre diapositivas: una capa detrás del texto con las mismas líneas marca cada línea en
  // blanco que separa dos diapositivas (con el número de la que empieza).
  const HEADER = /^\s*\[.+\]\s*$/;
  function renderEdLines() {
    const ta = $('edText');
    const lines = ta.value.replace(/\r/g, '').split('\n');
    const rows = [];
    let n = 0;
    let inSlide = false;
    let sep = -1;
    for (const line of lines) {
      if (!line.trim()) { if (inSlide) sep = rows.length; inSlide = false; rows.push({ t: '' }); continue; }
      if (HEADER.test(line)) inSlide = false;
      else if (!inSlide) {
        n++;
        if (n > 1 && sep >= 0) { rows[sep].sep = true; rows[sep].n = n; }
        inSlide = true;
        sep = -1;
      }
      rows.push({ t: line });
    }
    $('edLines').innerHTML = rows.map((r) => (r.sep ? `<div class="sep" data-n="Diapositiva ${r.n}"></div>` : `<div>${esc(r.t)}</div>`)).join('');
    syncEdLines();
  }
  function syncEdLines() {
    const ta = $('edText');
    $('edLines').style.width = ta.clientWidth + 'px';
    $('edLines').style.transform = `translateY(${-ta.scrollTop}px)`;
  }
  $('edText').addEventListener('scroll', syncEdLines);
  new ResizeObserver(syncEdLines).observe($('edText'));

  // Divide la letra en diapositivas de N líneas (los [Grupos] siempre empiezan una nueva).
  function divideLyrics(text, size) {
    const blocks = [];
    let cur = [];
    let count = 0;
    const flush = () => { if (cur.length) blocks.push(cur.join('\n')); cur = []; count = 0; };
    for (const raw of String(text).replace(/\r/g, '').split('\n')) {
      const t = raw.trim();
      if (!t) continue;
      if (HEADER.test(t)) { flush(); cur = [t]; continue; }
      if (count === size) flush();
      cur.push(t);
      count++;
    }
    flush();
    return blocks.join('\n\n');
  }
  const splitSize = () => Number($('edSplitN').value) || 2;
  try { const v = localStorage.getItem('letras.dividir'); if (v) $('edSplitN').value = v; } catch {}
  $('edSplitN').addEventListener('change', () => { try { localStorage.setItem('letras.dividir', $('edSplitN').value); } catch {} });
  // Al pegar una letra sin líneas en blanco, se divide sola.
  $('edText').addEventListener('paste', (e) => {
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
    if (/\n\s*\n/.test(text.replace(/\r/g, '').trim()) || lines.length <= splitSize()) return;
    e.preventDefault();
    const ta = $('edText');
    ta.setRangeText(divideLyrics(text, splitSize()), ta.selectionStart, ta.selectionEnd, 'end');
    updateEditorPreview();
    toastMsg(`Letra dividida en diapositivas de ${splitSize()} líneas`);
  });
  // Íconos en la letra: se ponen donde está el cursor (o al final si no se tocó la letra).
  $('edEmojis').addEventListener('mousedown', (e) => { if (e.target.closest('[data-emo]')) e.preventDefault(); }); // no quita el cursor de la letra
  $('edEmojis').addEventListener('click', (e) => {
    const b = e.target.closest('[data-emo]');
    if (!b) return;
    const ta = $('edText');
    const at = document.activeElement === ta ? ta.selectionStart : ta.value.length;
    const end = document.activeElement === ta ? ta.selectionEnd : ta.value.length;
    const before = ta.value.slice(0, at);
    const sep = before && !/\s$/.test(before) ? ' ' : '';
    ta.setRangeText(sep + b.dataset.emo + ' ', at, end, 'end');
    ta.focus();
    updateEditorPreview();
  });
  $('edSplit').addEventListener('click', () => {
    const ta = $('edText');
    if (!ta.value.trim()) { ta.focus(); return; }
    ta.value = divideLyrics(ta.value, splitSize());
    updateEditorPreview();
    ta.focus();
  });

  function updateEditorPreview() {
    renderEdLines();
    const slides = parseSong($('edText').value);
    $('edCount').textContent = `${slides.length} diapositiva${slides.length === 1 ? '' : 's'}`;
    $('edPreview').innerHTML = slides.map((s, i) => `<div style="--g:${s.color}"><b>${i + 1} · ${esc(s.group)}</b>${esc(s.text)}</div>`).join('');
    $('edErr').textContent = '';
  }

  function openEditor(song) {
    editingId = song ? song.id : null;
    $('edHeading').textContent = song ? 'Editar canción' : 'Nueva canción';
    $('edName').value = song ? song.title : '';
    $('edAuthor').value = song ? song.author || '' : '';
    $('edText').value = song ? song.text : '';
    $('edDelete').hidden = !song;
    // Dónde se guarda: su carpeta actual o, en una canción nueva, la de la canción seleccionada.
    const current = song ? song.folder : (findSong(selectedId) || {}).folder;
    $('edFolder').innerHTML = '<option value="">Sin carpeta</option>' +
      lib.folders.map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join('') +
      '<option value="__new">＋ Nueva carpeta…</option>';
    $('edFolder').value = current || '';
    $('edNewFolder').value = '';
    $('edNewFolder').hidden = true;
    updateEditorPreview();
    $('songModal').classList.add('open');
    edStart = edSnapshot();
    setTimeout(() => (song ? $('edText') : $('edName')).focus(), 50);
  }
  const closeEditor = () => { $('songModal').classList.remove('open'); $('leaveModal').classList.remove('open'); };
  // ¿Se cambió algo desde que se abrió el editor? (para no perderlo por un clic sin querer)
  let edStart = '';
  const edSnapshot = () => JSON.stringify([$('edName').value, $('edAuthor').value, $('edText').value, $('edFolder').value, $('edNewFolder').value]);
  // Salir del editor (Cancelar, clic fuera, Esc): si hay cambios sin guardar, primero pregunta.
  function requestCloseEditor() {
    if (!$('songModal').classList.contains('open')) return;
    if (edSnapshot() === edStart) { closeEditor(); return; }
    $('leaveText').textContent = editingId ? 'Los cambios que hiciste en esta canción no se van a guardar.' : 'La canción que estás escribiendo no se va a guardar.';
    $('leaveModal').classList.add('open');
    setTimeout(() => $('leaveNo').focus(), 50);
  }

  function saveEditor() {
    const title = $('edName').value.trim();
    if (!title) { $('edErr').textContent = 'Escribe el título de la canción.'; $('edName').focus(); return; }
    let folder = $('edFolder').value;
    if (folder === '__new') {
      const name = $('edNewFolder').value.trim();
      if (!name) { $('edErr').textContent = 'Escribe el nombre de la carpeta nueva.'; $('edNewFolder').focus(); return; }
      folder = newId();
      lib.folders.push({ id: folder, name });
    }
    // Canto nuevo: la letra se corrige sola (mayúsculas, acentos, espacios y puntuación).
    let texto = $('edText').value.replace(/\r/g, '');
    let corregido = false;
    if (!editingId && letraAjustes(Timer.state).autocorregir) { const r = autocorregirTexto(texto); texto = r.texto; corregido = r.cambio; }
    const song = {
      id: editingId || newId(),
      title, author: $('edAuthor').value.trim(), text: texto, folder,
    };
    if (folder) closedFolders.delete(folder);
    const i = lib.songs.findIndex((s) => s.id === song.id);
    if (i >= 0) lib.songs[i] = song; else lib.songs.push(song);
    // Una canción nueva se añade también al servicio de hoy.
    if (!editingId && !lib.service.includes(song.id)) lib.service.push(song.id);
    selectedId = song.id;
    saveLibrary();
    closeEditor();
    renderAll();
    // Si se corrigió la letra de la diapositiva que está en pantalla, la pantalla se actualiza.
    const live = liveInfo();
    if (live && live.songId === song.id) {
      const slide = parseSong(song.text)[live.index];
      if (slide && slide.text !== live.text) goLive(song, live.index);
    }
    toastMsg(editingId ? 'Canción actualizada' : corregido ? 'Canción guardada (letra corregida) y añadida al servicio' : 'Canción guardada y añadida al servicio');
  }

  // Borra el canto de la biblioteca y del servicio, y se guarda en la base de datos.
  function deleteSong(song = findSong(editingId)) {
    if (!song || !confirm(`¿Eliminar «${song.title}» definitivamente?\n\nSe borra de la biblioteca, del servicio y de la base de datos.`)) return;
    lib.songs = lib.songs.filter((s) => s.id !== song.id);
    lib.service = lib.service.filter((id) => id !== song.id);
    if (selectedId === song.id) selectedId = null;
    // Se avisa al Temporizador que este canto se borró a propósito (no es una copia vieja):
    // así no lo vuelve a poner aunque haya llegado hace poco desde la app.
    lib.deleted = [...(Array.isArray(lib.deleted) ? lib.deleted : []), song.id].slice(-50);
    saveLibrary();
    closeEditor();
    renderAll();
    toastMsg(`«${song.title}» eliminado`);
  }

  // ---- Eventos ----
  $('libTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    tab = b.dataset.tab;
    document.querySelectorAll('#libTabs button').forEach((x) => x.classList.toggle('on', x === b));
    $('searchBox').hidden = tab !== 'library';
    $('newFolder').hidden = tab !== 'library';
    if (tab !== 'library') $('folderForm').hidden = true;
    renderList();
    if (tab === 'library') $('songSearch').focus();
  });
  $('songSearch').addEventListener('input', (e) => { query = e.target.value; renderList(); });

  // ---- Carpetas ----
  $('edFolder').addEventListener('change', (e) => {
    $('edNewFolder').hidden = e.target.value !== '__new';
    if (e.target.value === '__new') $('edNewFolder').focus();
  });

  // Mismo campo para crear y renombrar (el navegador de Electron no tiene prompt()).
  let renamingFolder = null;
  function openFolderForm(folder) {
    renamingFolder = folder;
    $('folderForm').hidden = false;
    $('folderName').value = folder ? folder.name : '';
    $('folderOk').textContent = folder ? 'Renombrar' : 'Crear';
    $('folderName').focus();
  }
  $('newFolder').addEventListener('click', () => openFolderForm(null));
  $('folderCancel').addEventListener('click', () => { $('folderForm').hidden = true; });
  $('folderForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('folderName').value.trim();
    if (!name) return;
    if (renamingFolder) renamingFolder.name = name;
    else lib.folders.push({ id: newId(), name });
    $('folderForm').hidden = true;
    saveLibrary();
    renderList();
  });

  function folderAction(id, act) {
    const pos = lib.folders.findIndex((f) => f.id === id);
    if (pos < 0) return;
    if (act === 'rename') { openFolderForm(lib.folders[pos]); return; }
    if (act === 'delete') {
      const f = lib.folders[pos];
      if (!confirm(`¿Eliminar la carpeta «${f.name}»? Sus canciones no se borran: pasan a «Sin carpeta».`)) return;
      lib.folders.splice(pos, 1);
      lib.songs.forEach((s) => { if (s.folder === f.id) s.folder = ''; });
    } else {
      const to = pos + (act === 'up' ? -1 : 1);
      if (to < 0 || to >= lib.folders.length) return;
      [lib.folders[pos], lib.folders[to]] = [lib.folders[to], lib.folders[pos]];
    }
    saveLibrary();
    renderList();
  }

  // Sube o baja una canción dentro de su carpeta (o entre las que no tienen carpeta).
  function moveSong(id, dir) {
    const song = findSong(id);
    const same = lib.songs.filter((s) => (s.folder || '') === (song.folder || ''));
    const other = same[same.indexOf(song) + dir];
    if (!other) return;
    const a = lib.songs.indexOf(song);
    const b = lib.songs.indexOf(other);
    [lib.songs[a], lib.songs[b]] = [lib.songs[b], lib.songs[a]];
  }

  $('songList').addEventListener('click', (e) => {
    const folderRow = e.target.closest('[data-folder]');
    if (folderRow) {
      const fact = e.target.closest('[data-fact]');
      if (fact) { folderAction(folderRow.dataset.folder, fact.dataset.fact); return; }
      const fid = folderRow.dataset.folder;
      if (closedFolders.has(fid)) closedFolders.delete(fid); else closedFolders.add(fid);
      renderList();
      return;
    }
    const row = e.target.closest('[data-id]');
    if (!row) return;
    const id = row.dataset.id;
    const act = e.target.closest('[data-act]');
    if (act) {
      if (act.dataset.act === 'delsong') { deleteSong(findSong(id)); return; }
      const pos = lib.service.indexOf(id);
      if (act.dataset.act === 'add' && pos < 0) { lib.service.push(id); toastMsg('Añadida al servicio'); }
      if (act.dataset.act === 'remove' && pos >= 0) lib.service.splice(pos, 1);
      if (tab === 'library' && (act.dataset.act === 'up' || act.dataset.act === 'down')) moveSong(id, act.dataset.act === 'up' ? -1 : 1);
      else if ((act.dataset.act === 'up' && pos > 0) || (act.dataset.act === 'down' && pos >= 0 && pos < lib.service.length - 1)) {
        const to = pos + (act.dataset.act === 'up' ? -1 : 1);
        [lib.service[pos], lib.service[to]] = [lib.service[to], lib.service[pos]];
      }
      saveLibrary();
      renderList();
      renderLivePanel();
      return;
    }
    selectedId = id;
    renderList();
    renderSlides();
    renderLivePanel();
    // Ajustes › General: «Al elegir un canto, mostrar su primera diapositiva».
    const elegido = findSong(id);
    if (elegido && letraAjustes(Timer.state).alElegir === 'mostrar' && parseSong(elegido.text).length) {
      const live = liveInfo();
      if (!live || live.songId !== id) goLive(elegido, 0);
    }
  });
  $('songList').addEventListener('dblclick', (e) => {
    const row = e.target.closest('[data-id]');
    if (row && !e.target.closest('[data-act]')) openEditor(findSong(row.dataset.id));
  });

  // ---- Ordenar arrastrando ----
  // Servicio: se mantiene el clic sobre un canto y se suelta donde se quiera.
  let grabbedSong = '';
  $('songList').addEventListener('pointerdown', (e) => { const r = e.target.closest('.song-row'); grabbedSong = r ? r.dataset.id : ''; });
  window.makeSortable($('songList'), {
    item: '.song-row',
    ignore: '[data-act]',
    onEnd(from, to) {
      if (tab === 'service') {
        lib.service = window.moveItem(lib.service.filter((id) => findSong(id)), from, to);
      } else if (tab === 'library' && !query.trim()) {
        // Biblioteca: se ordena dentro de la misma carpeta (o entre las sin carpeta).
        const song = findSong(grabbedSong);
        if (!song) return;
        const same = lib.songs.filter((s) => (s.folder || '') === (song.folder || ''));
        if (same[from] !== song) return;
        const moved = window.moveItem(same, from, to);
        const slots = lib.songs.map((s, i) => ((s.folder || '') === (song.folder || '') ? i : -1)).filter((i) => i >= 0);
        slots.forEach((slot, k) => { lib.songs[slot] = moved[k]; });
      } else return;
      saveLibrary();
      renderList.later = false;
      renderList();
      renderLivePanel();
    },
  });
  // Al terminar un arrastre, la lista se pone al día con lo que llegó mientras tanto.
  document.addEventListener('pointerup', () => setTimeout(() => {
    if (renderList.later && !document.body.classList.contains('sorting-now')) { renderList.later = false; renderList(); }
  }, 350));

  // Diapositivas: se arrastra una y la letra del canto queda en ese orden (cada diapositiva
  // conserva su parte: Verso, Coro…).
  function slidesToText(slides) {
    let prev = null;
    return slides.map((s) => {
      const head = s.g !== prev ? (s.g ? `[${s.g}]\n` : prev ? '[Diapositiva]\n' : '') : '';
      prev = s.g;
      return head + s.text;
    }).join('\n\n');
  }
  // ---- Tarjetas del panel derecho: se ordenan arrastrándolas desde su título ----
  // (Vista en vivo, Letra que sigue, Aviso «Sigue», Ajustes…). El orden queda guardado en esta PC.
  (function tarjetasOrdenables() {
    const pane = document.querySelector('.live-pane');
    if (!pane || !window.makeSortable) return;
    const KEY = 'medios-letras-tarjetas';
    const todas = () => [...pane.querySelectorAll(':scope > .lp-card')];
    const fijo = pane.querySelector(':scope > .keys'); // la ayuda de teclas siempre al final
    const aplicar = (ids) => {
      const mapa = new Map(todas().map((c) => [c.dataset.card, c]));
      ids.forEach((id) => { const c = mapa.get(id); if (c) { pane.insertBefore(c, fijo || null); mapa.delete(id); } });
      mapa.forEach((c) => pane.insertBefore(c, fijo || null)); // las nuevas, al final
    };
    try { const guardado = JSON.parse(localStorage.getItem(KEY) || 'null'); if (Array.isArray(guardado)) aplicar(guardado); } catch { /* sin orden guardado */ }
    window.makeSortable(pane, {
      item: '.lp-card:not([hidden])',
      handle: '.lp-card > .card-head, .lp-card > .send-head, .lp-card > .label:first-child',
      ignore: 'input, select, textarea, button, a, .help-btn, .lsel-wrap',
      onEnd(from, to) {
        // Se mueven las visibles; las ocultas se quedan donde estaban entre ellas.
        const lista = todas();
        const vis = lista.filter((c) => !c.hidden);
        const nueva = window.moveItem(vis, from, to);
        let k = 0;
        const orden = lista.map((c) => (c.hidden ? c : nueva[k++]));
        aplicar(orden.map((c) => c.dataset.card));
        try { localStorage.setItem(KEY, JSON.stringify(orden.map((c) => c.dataset.card))); } catch { /* sin almacenamiento */ }
      },
    });
  }());

  window.makeSortable($('slides'), {
    item: '.slide',
    onEnd(from, to) {
      const song = findSong(selectedId);
      if (!song) return;
      const slides = parseSong(song.text);
      if (!slides[from]) return;
      const order = window.moveItem(slides.map((_, i) => i), from, to);
      recordar(song); // Ctrl + Z lo deshace
      song.text = slidesToText(order.map((i) => slides[i]));
      saveLibrary();
      renderSlides();
      renderLivePanel();
      // Si el canto está en pantalla, la diapositiva en vivo sigue siendo la misma (en su lugar nuevo).
      const live = liveInfo();
      if (live && live.songId === song.id) {
        const at = order.indexOf(live.index);
        if (at >= 0 && at !== live.index) goLive(song, at);
      }
      toastMsg('Diapositiva movida');
    },
  });

  // ---- Marcar las partes del canto seleccionando varias diapositivas ----
  // Shift + clic: de la última elegida hasta esta (todo el rango). Ctrl + clic: una suelta (la
  // agrega o la quita). Seleccionar no manda nada a la pantalla; un clic normal sí (y cancela).
  // Después, en la barra de abajo se elige la parte: todas las seleccionadas pasan a esa parte.
  const PARTES = ['Intro', 'Verso 1', 'Verso 2', 'Verso 3', 'Pre-coro', 'Coro', 'Puente', 'Final', 'Instrumental'];
  // var: renderSlides puede llamar a renderPick antes de llegar a estas líneas.
  var picked = new Set();
  var anchor = -1;
  var pickSong = null;
  function renderPick() {
    if (!picked || !$('partBar')) return;
    if (pickSong !== selectedId) { picked.clear(); anchor = -1; pickSong = selectedId; }
    $('slides').querySelectorAll('.slide').forEach((el) => el.classList.toggle('picked', picked.has(Number(el.dataset.i))));
    const n = picked.size;
    const bar = $('partBar');
    if (!n) { if (!bar.hidden) { bar.hidden = true; $('pbOther').hidden = true; $('pbParts').hidden = false; } return; }
    $('pbCount').textContent = n;
    $('pbLabel').textContent = n === 1 ? 'seleccionada' : 'seleccionadas';
    bar.hidden = false;
  }
  function clearPick() { picked.clear(); anchor = -1; renderPick(); }
  // Cancelar con Esc o ✕ sí olvida el inicio; un clic normal lo deja en esa diapositiva.
  function pickSlides(i, shift, ctrl) {
    // Shift + clic sin nada elegido: esa diapositiva marca el inicio; el siguiente Shift + clic, el
    // final. Si antes se hizo un clic normal, el rango empieza en esa.
    if (shift && anchor >= 0) {
      if (!ctrl) picked.clear();
      for (let k = Math.min(anchor, i); k <= Math.max(anchor, i); k++) picked.add(k);
    } else if (picked.has(i) && (ctrl || shift)) {
      picked.delete(i);
      anchor = i;
    } else {
      picked.add(i);
      anchor = i;
    }
    renderPick();
  }
  // Partes propias (las que se escriben en «Otra…»): quedan como botón en la barra, compartidas.
  const partesPropias = () => (Array.isArray(Timer.state.partesPropias) ? Timer.state.partesPropias.filter((x) => typeof x === 'string' && x.trim()) : []);
  function renderPartChips() {
    const propias = partesPropias().filter((p) => !PARTES.some((x) => x.toLowerCase() === p.toLowerCase()));
    // Un botón de parte: punto de su color + nombre.
    const chip = (p, cls = '', extra = '') => `<button type="button" class="pb-chip ${cls}" data-part="${esc(p)}" style="--g:${groupColor(p)}"><i class="pb-dot"></i>${esc(p)}${extra}</button>`;
    const grp = (inner) => `<span class="pb-grp">${inner}</span>`;
    const html =
      grp(chip('Intro')) +
      // Verso 1 · 2 · 3 en un solo botón segmentado
      grp(`<span class="pb-seg" style="--g:${groupColor('Verso')}"><span><i class="pb-dot"></i>Verso</span>${[1, 2, 3].map((n) => `<button type="button" data-part="Verso ${n}" title="Verso ${n}">${n}</button>`).join('')}</span>`) +
      grp(['Pre-coro', 'Coro', 'Puente'].map((p) => chip(p)).join('')) +
      grp(['Final', 'Instrumental'].map((p) => chip(p)).join('')) +
      (propias.length ? grp(propias.map((p) => chip(p, 'pb-own', `<i data-delpart="${esc(p)}" title="Quitar «${esc(p)}» de la barra">✕</i>`)).join('')) : '') +
      grp('<button type="button" class="pb-chip pb-other" data-part-other title="Escribe el nombre de una parte que no está (queda guardada aquí)">＋ Otra…</button>' +
        '<button type="button" class="pb-chip pb-none" data-part=""><i class="pb-dot"></i>Sin parte</button>');
    if ($('pbParts').dataset.html !== html) { $('pbParts').innerHTML = html; $('pbParts').dataset.html = html; }
  }
  renderPartChips();
  Timer.onChange(renderPartChips);
  // Pone la parte a las seleccionadas (la letra se guarda con sus «[Coro]», como si se escribiera).
  function applyPart(name) {
    const song = findSong(selectedId);
    if (!song || !picked.size) return;
    const slides = parseSong(song.text);
    const n = [...picked].filter((i) => slides[i]).length;
    recordar(song);
    picked.forEach((i) => { if (slides[i]) slides[i] = { ...slides[i], g: name }; });
    // Una parte nueva (escrita en «Otra…») queda en la barra para la próxima vez.
    if (name && !PARTES.some((x) => x.toLowerCase() === name.toLowerCase()) && !partesPropias().some((x) => x.toLowerCase() === name.toLowerCase())) {
      Timer.actions.setPartesPropias([...partesPropias(), name].slice(-16));
    }
    song.text = slidesToText(slides);
    saveLibrary();
    clearPick();
    renderSlides();
    renderLivePanel();
    // Si el canto está en pantalla, el aviso «Sigue» y el retorno toman la parte nueva.
    const live = liveInfo();
    if (live && live.songId === song.id && live.index >= 0) goLive(song, live.index);
    toastMsg(`${n} diapositiva${n === 1 ? '' : 's'} → ${name || 'sin parte'}`);
  }
  $('pbParts').addEventListener('click', (e) => {
    const del = e.target.closest('[data-delpart]');
    if (del) {
      e.stopPropagation();
      Timer.actions.setPartesPropias(partesPropias().filter((x) => x !== del.dataset.delpart));
      toastMsg(`«${del.dataset.delpart}» se quitó de la barra (los cantos que la usan no cambian)`);
      return;
    }
    if (e.target.closest('[data-part-other]')) {
      $('pbParts').hidden = true;
      $('pbOther').hidden = false;
      $('pbName').value = '';
      setTimeout(() => $('pbName').focus(), 30);
      return;
    }
    const b = e.target.closest('[data-part]');
    if (b) applyPart(b.dataset.part);
  });
  const otherOk = () => { const v = $('pbName').value.trim().slice(0, 30); if (v) applyPart(v); else $('pbName').focus(); };
  $('pbOk').addEventListener('click', otherOk);
  $('pbName').addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); otherOk(); }
    else if (e.key === 'Escape') { e.preventDefault(); $('pbOther').hidden = true; $('pbParts').hidden = false; }
  });
  $('pbClose').addEventListener('click', clearPick);
  // ---- Copiar, cortar, pegar y deshacer diapositivas ----
  // Ctrl + C / X: las seleccionadas (o la última que se tocó). Ctrl + V: después de la seleccionada
  // (o de la última que se tocó; si no, al final), con su parte. Ctrl + Z deshace, Ctrl + Y rehace.
  let clip = [];
  const deshacer = [], rehacer = [];
  // Antes de cada cambio se guarda cómo estaba la letra (hasta 60 pasos).
  function recordar(song) {
    deshacer.push({ id: song.id, text: song.text });
    if (deshacer.length > 60) deshacer.shift();
    rehacer.length = 0;
  }
  const elegidas = () => (picked.size ? [...picked].sort((a, b) => a - b) : anchor >= 0 ? [anchor] : []);
  // Guarda la letra nueva, deja seleccionadas «sel» y, si el canto está en pantalla, la
  // diapositiva en vivo sigue siendo la misma (en su lugar nuevo).
  function cambiar(song, slides, sel = []) {
    const live = liveInfo();
    const liveText = live && live.songId === song.id ? live.text : null;
    song.text = slidesToText(slides);
    saveLibrary();
    picked.clear();
    sel.forEach((i) => picked.add(i));
    renderSlides();
    renderLivePanel();
    if (liveText != null) {
      const at = parseSong(song.text).findIndex((s) => s.text === liveText);
      if (at >= 0 && at !== live.index) goLive(song, at);
    }
  }
  function copiar(cortar) {
    const song = findSong(selectedId);
    if (!song) return;
    const slides = parseSong(song.text);
    const idx = elegidas().filter((i) => slides[i]);
    if (!idx.length) { toastMsg('Toca o selecciona una diapositiva primero'); return; }
    clip = idx.map((i) => ({ g: slides[i].g, text: slides[i].text }));
    // También queda en el portapapeles de Windows (el texto), por si se pega en otro lado.
    try { navigator.clipboard.writeText(clip.map((c) => c.text).join('\n\n')).catch(() => {}); } catch { /* sin permiso */ }
    const n = idx.length, que = `${n} diapositiva${n === 1 ? '' : 's'}`;
    if (!cortar) { toastMsg(`📋 ${que} copiada${n === 1 ? '' : 's'} · Ctrl + V para pegar`); return; }
    recordar(song);
    const resto = slides.filter((_, i) => !idx.includes(i));
    anchor = Math.min(idx[0], resto.length - 1);
    cambiar(song, resto);
    toastMsg(`✂ ${que} cortada${n === 1 ? '' : 's'} · Ctrl + V para pegar · Ctrl + Z para deshacer`);
  }
  function pegar() {
    const song = findSong(selectedId);
    if (!song) return;
    if (!clip.length) { toastMsg('Primero copia (Ctrl + C) o corta (Ctrl + X) una diapositiva'); return; }
    const slides = parseSong(song.text);
    const t = elegidas().filter((i) => slides[i]);
    const at = t.length ? Math.max(...t) + 1 : slides.length;
    recordar(song);
    slides.splice(at, 0, ...clip.map((c) => ({ g: c.g, group: c.g || 'Diapositiva', color: groupColor(c.g), text: c.text })));
    const sel = clip.map((_, k) => at + k);
    anchor = sel[sel.length - 1];
    cambiar(song, slides, sel);
    toastMsg(`📋 ${clip.length} diapositiva${clip.length === 1 ? '' : 's'} pegada${clip.length === 1 ? '' : 's'} · Ctrl + Z para deshacer`);
  }
  function deshacerCambio(otraVez) {
    const de = otraVez ? rehacer : deshacer, a = otraVez ? deshacer : rehacer;
    const paso = de.pop();
    if (!paso) { toastMsg(otraVez ? 'No hay nada que rehacer' : 'No hay nada que deshacer'); return; }
    const song = findSong(paso.id);
    if (!song) return;
    a.push({ id: song.id, text: song.text });
    if (selectedId !== song.id) { selectedId = song.id; renderList(); }
    anchor = -1;
    cambiar(song, parseSong(paso.text));
    toastMsg(otraVez ? '↷ Rehecho' : '↶ Deshecho');
  }

  // Shift + clic no debe seleccionar el texto de la página.
  $('slides').addEventListener('mousedown', (e) => { if (e.shiftKey && e.target.closest('.slide')) e.preventDefault(); });

  $('slides').addEventListener('click', (e) => {
    const card = e.target.closest('.slide');
    const song = findSong(selectedId);
    if (!card || !song) return;
    const i = Number(card.dataset.i);
    if (e.shiftKey || e.ctrlKey || e.metaKey) { e.preventDefault(); pickSlides(i, e.shiftKey, e.ctrlKey || e.metaKey); return; }
    if (picked.size) clearPick();
    // Como en el explorador de Windows: el clic normal marca dónde empieza un Shift + clic.
    anchor = i;
    goLive(song, i);
  });

  $('newSong').addEventListener('click', () => openEditor(null));
  $('editSong').addEventListener('click', () => openEditor(findSong(selectedId)));
  $('edText').addEventListener('input', updateEditorPreview);
  // Partes ([Verso 1], [Coro]…): al tocarla se pone como título del bloque donde está el cursor
  // (si el bloque ya tenía una parte, se cambia). Verso: el número que sigue.
  $('edTags').addEventListener('mousedown', (e) => { if (e.target.closest('[data-parte]')) e.preventDefault(); }); // el cursor no se pierde
  $('edTags').addEventListener('click', (e) => {
    const b = e.target.closest('[data-parte]');
    if (!b) return;
    const ta = $('edText');
    const v = ta.value.replace(/\r/g, '');
    let parte = b.dataset.parte;
    if (parte === 'Verso 1') {
      const n = (v.match(/^\s*\[Verso\s*\d*\]\s*$/gim) || []).length;
      parte = 'Verso ' + (n + 1);
    }
    const pos = ta.selectionStart;
    // Bloque = desde la línea en blanco anterior (o el inicio) hasta la siguiente.
    const antes = v.slice(0, pos);
    const k = antes.lastIndexOf('\n\n');
    const iniBloque = k >= 0 ? k + 2 : 0;
    const finLinea = v.indexOf('\n', iniBloque);
    const primera = v.slice(iniBloque, finLinea < 0 ? v.length : finLinea);
    let nuevo, cursor;
    if (/^\s*\[.+\]\s*$/.test(primera)) {
      nuevo = v.slice(0, iniBloque) + `[${parte}]` + v.slice(iniBloque + primera.length);
      cursor = pos + (`[${parte}]`.length - primera.length);
    } else if (!v.slice(iniBloque).trim()) {
      nuevo = v.slice(0, iniBloque) + `[${parte}]\n`;
      cursor = nuevo.length;
    } else {
      nuevo = v.slice(0, iniBloque) + `[${parte}]\n` + v.slice(iniBloque);
      cursor = pos + parte.length + 3;
    }
    ta.value = nuevo;
    ta.focus();
    ta.setSelectionRange(Math.max(0, cursor), Math.max(0, cursor));
    ta.dispatchEvent(new Event('input'));
  });
  $('edSave').addEventListener('click', saveEditor);
  $('edCancel').addEventListener('click', requestCloseEditor);
  $('edDelete').addEventListener('click', () => deleteSong());
  $('songModal').addEventListener('click', (e) => { if (e.target === $('songModal')) requestCloseEditor(); });
  $('songModal').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); requestCloseEditor(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) saveEditor();
  });
  // Ventana «¿Salir del editor?»: Sí = se pierde lo escrito; No = sigue en el editor.
  $('leaveYes').addEventListener('click', () => { closeEditor(); toastMsg('No se guardaron los cambios'); });
  const stay = () => { $('leaveModal').classList.remove('open'); setTimeout(() => $('edText').focus(), 50); };
  $('leaveNo').addEventListener('click', stay);
  $('leaveModal').addEventListener('click', (e) => { if (e.target === $('leaveModal')) stay(); });
  $('leaveModal').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); stay(); } });

  // Quitar la letra deja vacías las salidas con «Letras»; no cambia lo que ve la tablet.
  function show(what) {
    if (what !== 'text') return;
    Timer.actions.setScreen({ text: '', next: '', ref: '', index: -1 });
    const b = $('lyrClearBtn');
    if (b) { b.classList.remove('hecho'); void b.offsetWidth; b.classList.add('hecho'); }
  }
  document.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => show(b.dataset.show)));
  // El botón se ve tenue cuando no hay letra en pantalla (igual se puede tocar).
  Timer.onChange((s) => { const b = $('lyrClearBtn'); if (b) b.classList.toggle('vacio', !(s.screen && s.screen.text)); });

  // ---- Pantallas de letra: estilo propio de cada una (fondo, posición, tamaño y ancho) ----
  let lay = 0;
  $('bgs').innerHTML = Object.entries(BACKGROUNDS).map(([key, b]) =>
    `<button type="button" data-bg="${key}"><i class="${b.transparent ? 'checker' : ''}" style="${b.transparent ? '' : `background:radial-gradient(90% 90% at 15% 10%, ${b.tint1}, transparent 60%), radial-gradient(90% 90% at 90% 100%, ${b.tint2}, transparent 60%), ${b.color}`}"></i>${b.name}</button>`
  ).join('') + '<button type="button" id="bgCustom"><i class="any"></i>Elegir</button>';

  // Color libre: un cuadrado con todos los colores; el fondo queda en ese color sólido.
  const colorCtx = $('colorCanvas').getContext('2d', { willReadFrequently: true });
  (() => {
    const { width: w, height: h } = $('colorCanvas');
    const grayH = 24; // franja de grises abajo
    const hues = colorCtx.createLinearGradient(0, 0, w, 0);
    ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000'].forEach((c, i) => hues.addColorStop(i / 6, c));
    colorCtx.fillStyle = hues;
    colorCtx.fillRect(0, 0, w, h - grayH);
    const light = colorCtx.createLinearGradient(0, 0, 0, h - grayH);
    light.addColorStop(0, '#fff');
    light.addColorStop(0.5, 'rgba(255,255,255,0)');
    light.addColorStop(0.5, 'rgba(0,0,0,0)');
    light.addColorStop(1, '#000');
    colorCtx.fillStyle = light;
    colorCtx.fillRect(0, 0, w, h - grayH);
    const gray = colorCtx.createLinearGradient(0, 0, w, 0);
    gray.addColorStop(0, '#000');
    gray.addColorStop(1, '#fff');
    colorCtx.fillStyle = gray;
    colorCtx.fillRect(0, h - grayH, w, grayH);
  })();
  const showColor = (hex) => {
    $('colorNow').style.background = hex;
    if (document.activeElement !== $('colorHex')) $('colorHex').value = hex;
  };
  const applyColor = (hex) => Timer.actions.setLyricLayout(lay, { bg: hex });
  function pickAt(e) {
    const box = $('colorCanvas').getBoundingClientRect();
    const x = Math.max(0, Math.min(box.width - 1, e.clientX - box.left));
    const y = Math.max(0, Math.min(box.height - 1, e.clientY - box.top));
    const [r, g, b] = colorCtx.getImageData(x, y, 1, 1).data;
    $('colorRing').style.left = x + 'px';
    $('colorRing').style.top = y + 'px';
    const hex = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
    showColor(hex);
    return hex;
  }
  const colorBox = $('colorCanvas').parentElement;
  colorBox.addEventListener('pointerdown', (e) => { colorBox.setPointerCapture(e.pointerId); pickAt(e); });
  colorBox.addEventListener('pointermove', (e) => { if (colorBox.hasPointerCapture(e.pointerId)) pickAt(e); });
  colorBox.addEventListener('pointerup', (e) => applyColor(pickAt(e)));
  $('colorHex').addEventListener('input', (e) => {
    const v = e.target.value.trim();
    const hex = (v.startsWith('#') ? v : '#' + v).toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(hex)) { showColor(hex); applyColor(hex); }
  });
  $('colorHex').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') $('colorPop').hidden = true; });
  $('colorOk').addEventListener('click', () => { $('colorPop').hidden = true; });
  $('bgCustom').addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = $('colorPop');
    pop.hidden = !pop.hidden;
    if (pop.hidden) return;
    const bg = lyricLayout(Timer.state, lay).bg;
    showColor(/^#/.test(bg) ? bg : '#000000');
    const r = e.currentTarget.getBoundingClientRect();
    pop.style.left = Math.max(8, r.right - pop.offsetWidth) + 'px';
    pop.style.top = Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, r.top - pop.offsetHeight / 2)) + 'px';
  });
  document.addEventListener('pointerdown', (e) => {
    if (!$('colorPop').hidden && !e.target.closest('#colorPop, #bgCustom')) $('colorPop').hidden = true;
  });

  // ---- Fondos animados: miniaturas en movimiento y sus ajustes ----
  // Agrupados: Generales, Alabanza (con instrumentos) y Adoración.
  // Cada fondo tiene una ✕ (al pasar el mouse) para quitarlo de las listas; abajo se pueden recuperar.
  let thumbs = [];
  let gridSig = '';
  let upBusy = ''; // texto mientras se sube un fondo propio
  function renderMotionGrid() {
    const s = Timer.state;
    const cur = lyricLayout(s, lay).bg;
    const hiddenList = (Array.isArray(s.motionHidden) ? s.motionHidden : []).filter((i) => MOTION_DEFAULTS[i] && !MOTION_DEFAULTS[i].hidden);
    const mine = (Array.isArray(s.userBgs) ? s.userBgs : []).filter((b) => b && b.id && b.file);
    const sig = hiddenList.join(',') + '|' + cur + '|' + mine.map((b) => b.id).join(',') + '|' + upBusy;
    if (sig === gridSig) return;
    gridSig = sig;
    // Mis fondos: imágenes o videos subidos (la miniatura del video es un cuadro quieto).
    const mineHtml = '<div class="motion-group">Mis fondos</div>' + mine.map((b) =>
      `<button type="button" class="mg-file" data-bg="file:${esc(b.id)}" title="${esc(b.name || 'Fondo propio')}">` +
      (b.kind === 'video' ? `<video src="/media/${esc(b.file)}#t=1" preload="metadata" muted></video><em class="mg-kind">Video</em>` : `<img src="/media/${esc(b.file)}" loading="lazy" decoding="async" alt="">`) +
      `<b>Aa</b><span>${esc(b.name || 'Fondo propio')}</span>` +
      `<i class="mg-del" data-delbg="${esc(b.id)}" role="button" title="Borrar este fondo" aria-label="Borrar fondo">✕</i></button>`).join('') +
      `<button type="button" class="mg-add" data-addbg${upBusy ? ' disabled' : ''}><span class="mg-plus">${upBusy ? '…' : '+'}</span><span>${upBusy ? esc(upBusy) : 'Subir fondo'}</span></button>`;
    $('motionGrid').innerHTML = mineHtml + MOTION_GROUPS.map(([g, title]) => {
      const items = MOTION_DEFAULTS.map((d, i) => ((d.group || 'general') !== g || !motionListed(s, i, cur) ? ''
        : `<button type="button" data-bg="motion:${i}" title="Fondo animado «${d.name}»"><canvas width="192" height="108" data-i="${i}"></canvas><b>Aa</b><span>${d.name}</span>` +
          `<i class="mg-del" data-hidebg="${i}" role="button" title="Quitar «${d.name}» de la lista" aria-label="Quitar ${d.name}">✕</i></button>`)).join('');
      return items ? `<div class="motion-group">${title}</div>${items}` : '';
    }).join('') +
      (hiddenList.length ? `<button type="button" class="mg-restore" data-restorebg>Recuperar fondos quitados (${hiddenList.length})</button>` : '');
    thumbs = [...document.querySelectorAll('#motionGrid canvas')].map((c) => [c.getContext('2d'), Number(c.dataset.i)]);
    document.querySelectorAll('#motionGrid [data-bg]').forEach((b) => b.classList.toggle('on', b.dataset.bg === cur));
  }
  renderMotionGrid();
  Timer.onChange(renderMotionGrid);
  // Las miniaturas se mueven solo con Letras abierto (para no gastar en las demás pestañas).
  setInterval(() => {
    if (document.querySelector('[data-section="cantos"]').hidden) return;
    thumbs.forEach(([ctx, i]) => drawMotion(ctx, 192, 108, motionBg(Timer.state, i), Timer.now() / 1000));
  }, 100);
  // ---- Subir fondos propios ----
  // Se aceptan imágenes y videos de cualquier formato que se pueda abrir: los que las pantallas no
  // leen directo (SVG, ICO, PDF…) se convierten a imagen aquí; las fotos muy grandes se reducen a
  // 2560 px de ancho para no cargar la computadora.
  const bgInput = document.createElement('input');
  bgInput.type = 'file';
  bgInput.multiple = true;
  bgInput.accept = 'image/*,video/*,.pdf,.mkv,.mov,.m4v,.avi,.wmv,.mts,.m2ts,.mxf,.svg,.ico,.avif,.heic,.tif,.tiff';
  bgInput.hidden = true;
  document.body.appendChild(bgInput);
  const IMG_OK = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;
  // Los que no son MP4 (o vienen en 4K, HEVC, ProRes…) MeDios los convierte al subirlos.
  const VID_OK = /\.(mp4|m4v|mov|webm|ogv|mkv|avi|wmv|mpg|mpeg|3gp|flv|ts|mts|m2ts|mxf)$/i;
  const MAX_W = 2560;
  function postMedia(blob, name) {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      // Si el video hay que convertirlo (MOV, 4K, HEVC…), MeDios lo hace al recibirlo: mientras
      // tanto se pregunta el avance y se muestra «Convirtiendo… %».
      const tarea = Math.random().toString(36).slice(2, 12);
      let sondeo = null;
      const parar = () => clearInterval(sondeo);
      xhr.open('POST', '/api/media?fondo=1&tarea=' + tarea + '&name=' + encodeURIComponent(name));
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) { upBusy = `Subiendo ${Math.round((e.loaded / e.total) * 100)}%`; renderMotionGrid(); } };
      xhr.upload.onload = () => {
        upBusy = 'Revisando…'; renderMotionGrid();
        sondeo = setInterval(async () => {
          try { const t = await (await fetch('/api/media/tarea?id=' + tarea)).json(); if (t.fase === 'convirtiendo') { upBusy = `Convirtiendo ${t.pct}%`; renderMotionGrid(); } } catch { /* sigue */ }
        }, 700);
      };
      const fail = () => { parar(); toastMsg(`No se pudo subir «${name}»: ${(xhr.responseText || '').slice(0, 120) || 'revisa que MeDios esté abierto'}`); resolve(null); };
      xhr.onload = () => { parar(); try { if (xhr.status === 200) resolve(JSON.parse(xhr.responseText)); else fail(); } catch { fail(); } };
      xhr.onerror = fail;
      xhr.send(blob);
    });
  }
  const canvasBlob = (cv, png) => new Promise((r) => cv.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.9));
  async function imageToBlob(file) {
    let src = null;
    try {
      src = await createImageBitmap(file);
    } catch {
      // SVG y otros que createImageBitmap no abre: con una imagen normal.
      const url = URL.createObjectURL(file);
      try {
        src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
      } catch { src = null; } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    }
    if (!src) return null;
    const w0 = src.width || 1920, h0 = src.height || 1080;
    const k = Math.min(1, MAX_W / w0);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w0 * k));
    cv.height = Math.max(1, Math.round(h0 * k));
    cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
    if (src.close) src.close();
    // Siempre JPG: un fondo no necesita transparencia y así pesa mucho menos.
    const ctx = cv.getContext('2d');
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cv.width, cv.height);
    return canvasBlob(cv, false);
  }
  async function pdfToBlob(file) {
    try {
      const pdfjs = await import('/pdf.min.mjs');
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 1920 / page.getViewport({ scale: 1 }).width });
      const cv = document.createElement('canvas');
      cv.width = Math.round(viewport.width);
      cv.height = Math.round(viewport.height);
      await page.render({ canvasContext: cv.getContext('2d'), viewport }).promise;
      return canvasBlob(cv, false);
    } catch { return null; }
  }
  async function uploadBgs(files) {
    let last = null;
    for (const file of files) {
      const base = file.name.replace(/\.[^.]+$/, '') || 'Fondo';
      upBusy = 'Preparando…';
      renderMotionGrid();
      let item = null;
      if (file.size > 6 * 1024 * 1024 * 1024) {
        toastMsg(`«${file.name}» pesa más de 6 GB. Usa un video más corto.`);
      } else if (VID_OK.test(file.name) || (/^video\//.test(file.type) && VID_OK.test('.' + file.type.split('/')[1]))) {
        item = await postMedia(file, VID_OK.test(file.name) ? file.name : base + '.mp4');
      } else if (/^video\//.test(file.type) || /\.(avi|wmv|flv|mpg|mpeg|3gp)$/i.test(file.name)) {
        toastMsg(`«${file.name}» es un video que las pantallas no pueden reproducir. Guárdalo como MP4 y súbelo de nuevo.`);
      } else if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        const blob = await pdfToBlob(file);
        if (blob) item = await postMedia(blob, base + '.jpg');
        else toastMsg(`No se pudo leer «${file.name}»`);
      } else {
        // Imagen: se sube tal cual si las pantallas la leen y no es enorme; si no, se convierte.
        let direct = null;
        if (IMG_OK.test(file.name)) {
          if (/\.gif$/i.test(file.name)) direct = file; // un GIF animado se sube tal cual
          else { try { const bm = await createImageBitmap(file); if (bm.width <= MAX_W) direct = file; bm.close(); } catch { /* se intenta convertir */ } }
        }
        if (direct) item = await postMedia(direct, file.name);
        else {
          const blob = await imageToBlob(file);
          if (blob) item = await postMedia(blob, base + (blob.type === 'image/png' ? '.png' : '.jpg'));
          else toastMsg(`«${file.name}» no se puede abrir como imagen. Guárdalo como JPG o PNG y súbelo de nuevo.`);
        }
      }
      if (item && item.file) {
        Timer.actions.addUserBg({ id: item.id, file: item.file, kind: item.kind, name: base });
        last = item;
      }
    }
    upBusy = '';
    gridSig = '';
    renderMotionGrid();
    // El último que se subió queda puesto como fondo.
    if (last) { Timer.actions.setLyricLayout(lay, { bg: 'file:' + last.id }); toastMsg('Fondo agregado a «Mis fondos»'); }
  }
  function borrarFondo(id) {
    const b = (Timer.state.userBgs || []).find((x) => x.id === id);
    if (!b || !confirm(`¿Borrar el fondo «${b.name || 'Fondo propio'}»? El archivo se elimina de MeDios.`)) return;
    // Si alguna pantalla lo usa, vuelve al primer fondo animado.
    [0, 1].forEach((j) => { if (lyricLayout(Timer.state, j).bg === 'file:' + id) Timer.actions.setLyricLayout(j, { bg: 'motion:0' }); });
    Timer.actions.removeUserBg(id);
    fetch('/api/media/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => {});
    toastMsg('Fondo borrado');
  }
  // Para el panel de la vista Editor.
  // kind: 'imagen' (solo fotos), 'video' (animaciones) o nada (todo).
  const ACCEPT_ALL = bgInput.accept;
  window.subirFondos = (kind) => {
    if (upBusy) return;
    bgInput.accept = kind === 'video' ? 'video/*,.mp4,.webm,.mov,.m4v,.mkv' : kind === 'imagen' ? 'image/*,.pdf,.svg,.ico,.avif' : ACCEPT_ALL;
    bgInput.click();
    setTimeout(() => { bgInput.accept = ACCEPT_ALL; }, 1000);
  };
  window.borrarFondo = borrarFondo;
  bgInput.addEventListener('change', () => { const f = [...bgInput.files]; bgInput.value = ''; if (f.length) uploadBgs(f); });
  // También se pueden soltar archivos sobre los fondos.
  $('motionGrid').addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('motionGrid').classList.add('drop-on'); } });
  $('motionGrid').addEventListener('dragleave', (e) => { if (!$('motionGrid').contains(e.relatedTarget)) $('motionGrid').classList.remove('drop-on'); });
  $('motionGrid').addEventListener('drop', (e) => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    $('motionGrid').classList.remove('drop-on');
    if (!upBusy) uploadBgs([...e.dataTransfer.files]);
  });

  $('motionGrid').addEventListener('click', (e) => {
    if (e.target.closest('[data-addbg]')) { if (!upBusy) bgInput.click(); return; }
    const delMine = e.target.closest('[data-delbg]');
    if (delMine) { e.stopPropagation(); borrarFondo(delMine.dataset.delbg); return; }
    const del = e.target.closest('[data-hidebg]');
    if (del) {
      e.stopPropagation();
      const i = Number(del.dataset.hidebg);
      const btn = del.closest('[data-bg]');
      const hide = () => {
        const list = Array.isArray(Timer.state.motionHidden) ? Timer.state.motionHidden : [];
        Timer.actions.setMotionHidden([...list, i]);
        toastMsg(`«${MOTION_DEFAULTS[i].name}» quitado de la lista · lo puedes recuperar abajo`);
      };
      // Se encoge y se desvanece antes de irse.
      if (btn && !matchMedia('(prefers-reduced-motion: reduce)').matches) { btn.classList.add('mg-out'); setTimeout(hide, 280); } else hide();
      return;
    }
    if (e.target.closest('[data-restorebg]')) {
      Timer.actions.setMotionHidden([]);
      toastMsg('Fondos recuperados');
      return;
    }
    const b = e.target.closest('[data-bg]');
    if (b) Timer.actions.setLyricLayout(lay, { bg: b.dataset.bg });
  });
  const motionNow = () => motionIndex(lyricLayout(Timer.state, lay).bg);
  function renderMotionCfg() {
    const m = motionNow();
    $('motionCfg').hidden = m < 0;
    if (m < 0) return;
    const cfg = motionBg(Timer.state, m);
    $('motionName').textContent = `Ajustar «${cfg.name}»`;
    for (const k of ['c1', 'c2', 'c3']) if (document.activeElement !== $('m' + k)) $('m' + k).value = cfg[k];
    if (document.activeElement !== $('mSpeed')) $('mSpeed').value = cfg.speed;
    if (document.activeElement !== $('mLight')) $('mLight').value = cfg.light;
    $('mSpeedVal').textContent = cfg.speed + '%';
    $('mLightVal').textContent = cfg.light + '%';
  }
  for (const k of ['c1', 'c2', 'c3']) {
    $('m' + k).addEventListener('input', (e) => { const m = motionNow(); if (m >= 0) Timer.actions.setMotionBg(m, { [k]: e.target.value }); });
  }
  for (const [id, field] of [['mSpeed', 'speed'], ['mLight', 'light']]) {
    $(id).addEventListener('input', (e) => {
      $(id + 'Val').textContent = e.target.value + '%';
      const m = motionNow();
      if (m >= 0) Timer.actions.setMotionBg(m, { [field]: Number(e.target.value) });
    });
    $(id).addEventListener('change', (e) => e.target.blur());
  }
  $('motionReset').addEventListener('click', () => { const m = motionNow(); if (m >= 0) Timer.actions.setMotionBg(m, null); });

  function renderLayout() {
    renderMotionGrid();
    const l = lyricLayout(Timer.state, lay);
    document.querySelectorAll('#layTabs [data-lay]').forEach((b) => b.classList.toggle('on', Number(b.dataset.lay) === lay));
    document.querySelectorAll('#bgs [data-bg], #motionGrid [data-bg]').forEach((b) => b.classList.toggle('on', b.dataset.bg === l.bg));
    // «Solo letra» no lleva fondo: se ocultan los fondos y se explica por qué.
    $('fondosBox').hidden = lay === 1;
    $('soloNote').hidden = lay !== 1;
    $('fondosFor').textContent = `· ${LYRIC_NAMES[0]}`;
    renderMotionCfg();
    const custom = /^#[0-9a-f]{6}$/i.test(l.bg);
    $('bgCustom').classList.toggle('on', custom);
    $('bgCustom').querySelector('i').classList.toggle('any', !custom);
    $('bgCustom').querySelector('i').style.background = custom ? l.bg : '';
    document.querySelectorAll('#posSeg [data-pos]').forEach((b) => b.classList.toggle('on', b.dataset.pos === l.pos));
    if (document.activeElement !== $('laySize')) $('laySize').value = l.size;
    if (document.activeElement !== $('layWidth')) $('layWidth').value = l.width;
    $('laySizeVal').textContent = l.size + '%';
    $('layWidthVal').textContent = l.width + '%';
    $('layBox').checked = !!l.box;
    $('layNext').checked = l.next !== false;
    // Fondo de la salida (solo «Solo letra»): negro o verde croma.
    $('fondoSoloBox').hidden = lay !== 1;
    const fondo = l.fondoSalida === 'verde' ? 'verde' : 'negro';
    document.querySelectorAll('#fondoSoloSeg [data-fondo]').forEach((b) => b.classList.toggle('on', b.dataset.fondo === fondo));
    // Estilo del recuadro: solo en «Solo letra» y con el recuadro encendido.
    const estilos = [...$('layBoxStyle').options].map((o) => o.value);
    const estilo = estilos.includes(l.boxStyle) ? l.boxStyle : 'cristal';
    $('layBoxStyleRow').hidden = lay !== 1 || !l.box;
    if (document.activeElement !== $('layBoxStyle')) $('layBoxStyle').value = estilo;
    $('layBoxColor').hidden = estilo !== 'color';
    if (document.activeElement !== $('layBoxColor')) $('layBoxColor').value = /^#[0-9a-f]{6}$/i.test(l.boxColor || '') ? l.boxColor : '#10245c';
  }
  $('layBox').addEventListener('change', (e) => { Timer.actions.setLyricLayout(lay, { box: e.target.checked }); e.target.blur(); });
  $('layNext').addEventListener('change', (e) => { Timer.actions.setLyricLayout(lay, { next: e.target.checked }); e.target.blur(); });
  $('layBoxStyle').addEventListener('change', (e) => { Timer.actions.setLyricLayout(lay, { boxStyle: e.target.value }); e.target.blur(); });
  // El color se guarda mientras se elige, sin mandar un cambio por cada paso del selector.
  let bxColorT = null;
  $('layBoxColor').addEventListener('input', (e) => {
    const v = e.target.value;
    clearTimeout(bxColorT);
    bxColorT = setTimeout(() => Timer.actions.setLyricLayout(lay, { boxColor: v }), 150);
  });

  $('layTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lay]');
    if (!b) return;
    lay = Number(b.dataset.lay);
    $('layPreview').src = '/pantalla?preview&muestra&lay=' + lay; // canto de ejemplo con todos los ajustes
    renderLayout();
  });
  $('bgs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bg]');
    if (b) Timer.actions.setLyricLayout(lay, { bg: b.dataset.bg });
  });
  $('fondoSoloSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fondo]');
    if (b && lay === 1) Timer.actions.setLyricLayout(1, { fondoSalida: b.dataset.fondo });
  });
  $('posSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pos]');
    if (b) Timer.actions.setLyricLayout(lay, { pos: b.dataset.pos });
  });
  // Los deslizadores se aplican al soltar (y se ve el valor mientras se mueven).
  for (const [id, field] of [['laySize', 'size'], ['layWidth', 'width']]) {
    $(id).addEventListener('input', (e) => { $(id + 'Val').textContent = e.target.value + '%'; });
    $(id).addEventListener('change', (e) => { Timer.actions.setLyricLayout(lay, { [field]: Number(e.target.value) }); e.target.blur(); });
  }
  new ResizeObserver(() => {
    $('layPreview').style.transform = `scale(${$('layScreen').clientWidth / 1920})`;
  }).observe($('layScreen'));

  // Atajos de teclado (sin escribir en un campo). Solo con Letras de cantos abierto: cada pestaña
  // tiene los suyos y no se cruzan (se cambian en ⚙ Ajustes de la letra › Atajos).
  document.addEventListener('keydown', (e) => {
    if ($('songModal').classList.contains('open') || (e.target.closest && e.target.closest('input, textarea, select'))) return;
    if (document.querySelector('.modal.open')) return;
    // Con Biblia abierta, las flechas pasan versículos (lo maneja biblia.js).
    if (!document.querySelector('[data-section="biblia"]').hidden) return;
    if (window.grabandoAtajo) return; // se está grabando un atajo en la vista Editor
    if (document.querySelector('[data-section="cantos"]').hidden) return;
    // Con diapositivas seleccionadas: Esc cancela la selección (antes que quitar la letra).
    if (picked.size && e.key === 'Escape') { e.preventDefault(); clearPick(); return; }
    // Copiar, cortar, pegar, deshacer y rehacer diapositivas (si no hay texto de la página marcado).
    if ((e.ctrlKey || e.metaKey) && !e.altKey && findSong(selectedId)) {
      const k = e.key.toLowerCase();
      const conTexto = !!String(getSelection() || '').trim();
      if (k === 'c' && !e.shiftKey && !conTexto) { e.preventDefault(); copiar(false); return; }
      if (k === 'x' && !e.shiftKey && !conTexto) { e.preventDefault(); copiar(true); return; }
      if (k === 'v' && !e.shiftKey) { e.preventDefault(); pegar(); return; }
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); deshacerCambio(false); return; }
      if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); deshacerCambio(true); return; }
    }
    // Ctrl + A: selecciona todas las diapositivas del canto (para ponerles una parte).
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && findSong(selectedId)) {
      e.preventDefault();
      parseSong(findSong(selectedId).text).forEach((_, i) => picked.add(i));
      anchor = 0;
      renderPick();
      return;
    }
    // Atajos de las partes del canto: Ctrl+1 Verso 1, etc. (se cambian en Editor › Atajos).
    const hit = partKeys().find((p) => p.combos.includes(atajoCombo(e)));
    if (hit && atajoCombo(e)) { e.preventDefault(); jumpToPart(hit.part); return; }
    if (atajoEs(e, 'letra-sig')) { e.preventDefault(); step(1); }
    else if (atajoEs(e, 'letra-ant')) { e.preventDefault(); step(-1); }
    else if (atajoEs(e, 'letra-quitar')) show('text');
  });

  // ---- Atajos para ir a una parte del canto ----
  // Las partes son fijas; sus teclas se cambian en ⚙ Ajustes de la letra › Atajos (common.js › ATAJOS).
  const PARTS = ATAJOS.filter((a) => a.id.startsWith('parte:')).map((a) => a.id.slice(6));
  const partKeys = () => PARTS.map((part) => ({ part, combos: atajoCombos('parte:' + part) }));
  // Para Output (anuncios.js): con Letras de cantos abierto, una tecla que es atajo de una parte
  // es solo eso (no pone también una escena con Ctrl + número).
  window.esAtajoDeParte = (e) => !document.querySelector('[data-section="cantos"]').hidden && !!atajoCombo(e) && partKeys().some((p) => p.combos.includes(atajoCombo(e)));
  // «Pre-coro», «precoro» y «Pre Coro» cuentan igual; sin acentos ni mayúsculas.
  const normPart = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function jumpToPart(name) {
    const live = liveInfo();
    const song = (live && findSong(live.songId)) || findSong(selectedId);
    if (!song) { toastMsg('Primero elige un canto'); return; }
    const slides = parseSong(song.text);
    // Inicio de cada parte (donde cambia el nombre de la parte).
    const starts = slides.map((sl, i) => (i === 0 || sl.group !== slides[i - 1].group ? i : -1)).filter((i) => i >= 0);
    const want = normPart(name);
    let hits = starts.filter((i) => normPart(slides[i].group) === want);
    // «Verso» también encuentra «Verso 1»; «Verso 1» encuentra «Verso» si no hay «Verso 1».
    if (!hits.length) hits = starts.filter((i) => normPart(slides[i].group).startsWith(want) || want.startsWith(normPart(slides[i].group)));
    if (!hits.length) { toastMsg(`«${song.title}» no tiene «${name}»`); return; }
    // Si la parte se repite, va a la siguiente vez que aparece (y luego vuelve a la primera).
    const cur = live && live.songId === song.id ? live.index : -1;
    const target = hits.find((i) => i > cur) ?? hits[0];
    if (song.id !== selectedId) { selectedId = song.id; renderList(); renderSlides(); }
    goLive(song, target);
  }

  // ---- Enviar la letra a cada pantalla HDMI: con fondo, solo letra o nada ----
  // Lo mismo que poner las escenas «Letra con fondo» / «Solo letra» en Output; la tablet no se toca.
  const LYR_SOURCES = [['lyrics', 'Con fondo'], ['lyrics2', 'Solo letra']];
  function renderSend() {
    const slots = slotsOf(Timer.state);
    $('lyrSend').innerHTML = outputSlots(Timer.state).map((i) => {
      const src = slots[i].source;
      const now = src === 'lyrics' || src === 'lyrics2' ? '' : src === 'media' && slots[i].media ? `Ahora: ${slots[i].media.name}` : src === 'timer' ? 'Ahora: temporizador' : src === 'black' ? 'Ahora: negro' : 'Sin señal';
      return `<div class="lyr-row"><div class="who"><b>${esc(SLOT_NAMES[i])}</b><small>${esc(now || 'Con letra')}</small></div>` +
        `<div class="seg2">${LYR_SOURCES.map(([v, t]) => `<button type="button" data-slot="${i}" data-src="${v}" class="${src === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
    }).join('');
  }
  $('lyrSend').addEventListener('click', (e) => {
    const b = e.target.closest('[data-src]');
    if (!b) return;
    const i = Number(b.dataset.slot);
    const on = slotsOf(Timer.state)[i].source === b.dataset.src;
    Timer.actions.setSlot(i, { source: on ? 'none' : b.dataset.src, media: null });
    b.blur();
  });

  // Vista previa de la salida, escalada al ancho de su tarjeta.
  new ResizeObserver(() => {
    const w = $('lscreen').clientWidth;
    $('lpreview').style.transform = `scale(${w / 1920})`;
  }).observe($('lscreen'));

  // Refleja lo que está en vivo cuando cambia el estado (también desde otros dispositivos).
  let lastLiveKey = '';
  Timer.onChange((s) => {
    const scr = s.screen || {};
    const key = JSON.stringify([scr.mode, scr.songId, scr.index, scr.text, scr.bg, s.lyricLayouts, s.motionBgs, s.slots, s.slotNames, s.extraOutputs, s.mirror12, s.links]);
    if (key === lastLiveKey) return;
    lastLiveKey = key;
    renderSend();
    markLive();
    renderList();
    renderLivePanel();
    renderLayout();
    renderNextList(s);
    renderSigueList(s);
    renderLiveSel(s);
  });

  // ---- Recuadros desplegables (se recuerda cuáles quedaron cerrados en este equipo) ----
  (() => {
    const KEY = 'medios-letras-plegados';
    let closed = [];
    try { closed = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { /* sin almacenamiento */ }
    document.querySelectorAll('.fold-card').forEach((card) => {
      const head = card.querySelector('.fold-head');
      const set = (isClosed) => {
        card.classList.toggle('closed', isClosed);
        head.setAttribute('aria-expanded', String(!isClosed));
        card.querySelector('.fold-in').inert = isClosed;
      };
      set(closed.includes(card.id));
      const toggle = () => {
        const isClosed = !card.classList.contains('closed');
        set(isClosed);
        closed = closed.filter((x) => x !== card.id).concat(isClosed ? [card.id] : []);
        try { localStorage.setItem(KEY, JSON.stringify(closed)); } catch { /* sin almacenamiento */ }
      };
      head.addEventListener('click', (e) => { if (!e.target.closest('.help-btn')) toggle(); });
      head.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(); } });
    });
  })();

  // ---- Qué salida se ve en el panel «En vivo» (se recuerda en este equipo) ----
  // var: la función puede llamarse antes de llegar a estas líneas.
  var LSEL_KEY = 'medios-letras-ver';
  var lselWant = 'lyrics:0';
  try { lselWant = localStorage.getItem(LSEL_KEY) || 'lyrics:0'; } catch { /* sin almacenamiento */ }
  function renderLiveSel(s) {
    const sel = $('lliveSel');
    const all = slotsOf(s);
    const SRC = { lyrics: 'Letra con fondo', lyrics2: 'Solo letra', estudio: 'Estudio', timer: 'Temporizador', media: 'Archivo', black: 'Negro', none: 'Sin señal', fondo: 'Fondo', main: 'Tablet', nombres: 'Nombres' };
    const opts = [['lyrics:0', 'Letra con fondo'], ['lyrics:1', 'Solo letra']]
      .concat(outputSlots(s).map((i) => { const L = linkedTo(s, i); const src = (L != null ? all[L] : all[i]).source || 'none'; return ['slot:' + i, `${SLOT_NAMES[i]} · ${SRC[src] || src}`]; }));
    if (!opts.some(([v]) => v === lselWant)) lselWant = 'lyrics:0';
    const html = opts.map(([v, t]) => `<option value="${v}"${v === lselWant ? ' selected' : ''}>${esc(t)}</option>`).join('');
    if (sel.dataset.html !== html && document.activeElement !== sel) { sel.dataset.html = html; sel.innerHTML = html; }
    const src = '/pantalla?preview&out=' + lselWant;
    const f = $('lpreview');
    if (lselShown !== src && !soloLetras()) {
      lselShown = src;
      // Cambio suave: se desvanece, carga la otra salida y aparece.
      f.classList.add('swap');
      setTimeout(() => { f.src = src; f.addEventListener('load', () => f.classList.remove('swap'), { once: true }); }, 200);
    }
  }
  var lselShown = '/pantalla?preview&out=lyrics:0';
  $('lliveSel').addEventListener('change', (e) => {
    lselWant = e.target.value;
    try { localStorage.setItem(LSEL_KEY, lselWant); } catch { /* sin almacenamiento */ }
    e.target.blur();
    renderLiveSel(Timer.state);
  });

  // ---- Aviso «Sigue», salida por salida (para el retorno) ----
  // Cada salida con su interruptor (slot.sigue). Apagado en todas hasta que se encienda.
  const SRC_NAME = { main: 'Lo mismo que la tablet', lyrics: 'Letra con fondo', lyrics2: 'Solo letra', estudio: 'Estudio (letra + temporizador)', timer: 'Temporizador', media: 'Archivo', black: 'Negro', none: 'Sin señal', fondo: 'Fondo', nombres: 'Nombres' };
  function renderSigueList(s) {
    const box = $('sigueList');
    if (!box) return;
    const all = slotsOf(s);
    // Solo las pantallas a las que ahora va la letra: las salidas con «Letra con fondo», «Solo
    // letra» o el Estudio, y la Tablet si muestra la letra (o una composición del Estudio con letra).
    const main = s.screen || {};
    const tabletLyrics = main.mode === 'lyrics' || (main.mode === 'comp' && ((main.comp && main.comp.layers) || []).some((l) => l.kind === 'lyrics' && !l.hidden));
    const getsLyrics = (i) => {
      if (i === 0) return tabletLyrics;
      const L = linkedTo(s, i);
      const src = (L != null ? all[L] : all[i]).source;
      return src === 'lyrics' || src === 'lyrics2' || (src === 'estudio' && tabletLyrics);
    };
    // (Ya no hay tablet: solo las salidas de Output.)
    const html = outputSlots(s).filter((i) => i !== 0).filter(getsLyrics).map((i) => {
      const L = linkedTo(s, i);
      const src = (L != null ? all[L] : all[i]).source || 'none';
      const on = !!all[i].sigue;
      const dest = all[i].dest;
      const where = i === 0 ? 'Pantalla principal y vistas del Estudio' : (L != null ? `Igual que ${SLOT_NAMES[L]}` : SRC_NAME[src] || src) + (dest ? '' : ' · sin pantalla asignada');
      return `<div class="lyr-row${on ? '' : ' off'}"><span class="who"><b>${esc(SLOT_NAMES[i])}</b><small>${esc(where)}</small></span>
        <label class="switch" title="Aviso «Sigue» en ${esc(SLOT_NAMES[i])}"><input type="checkbox" data-sigue-slot="${i}"${on ? ' checked' : ''}><span></span></label></div>`;
    }).join('') || '<div class="empty-next">Ahora ninguna pantalla recibe la letra. Cuando una salida muestre la letra (o el Estudio con letra), aparecerá aquí para encender su aviso.</div>';
    // Tamaño y color (no se tocan mientras se arrastra el control).
    const st = sigueStyle(s);
    if (document.activeElement !== $('sigueSize')) $('sigueSize').value = st.size;
    $('sigueSizeV').textContent = $('sigueSize').value + '%';
    const cols = ['#ffffff', '#ffd60a', '#ff9f0a', '#30d158', '#64d2ff', '#ff453a'].map((c) => `<button type="button" data-sgc="${c}" class="${st.color.toLowerCase() === c ? 'on' : ''}" style="--c:${c}" title="${c}"></button>`).join('') +
      `<input type="color" id="sigueColor" value="${st.color}" title="Otro color">`;
    if ($('sigueColors').dataset.html !== cols && document.activeElement !== $('sigueColor')) { $('sigueColors').dataset.html = cols; $('sigueColors').innerHTML = cols; }
    if (box.dataset.html === html) return;
    box.dataset.html = html;
    box.innerHTML = html;
  }
  // El tamaño se manda al soltar y mientras se arrastra (cada ~120 ms, para no saturar la red).
  let sgT = null;
  $('sigueSize').addEventListener('input', (e) => {
    $('sigueSizeV').textContent = e.target.value + '%';
    if (sgT) return;
    sgT = setTimeout(() => { sgT = null; Timer.actions.setSigueStyle({ size: Number($('sigueSize').value) }); }, 120);
  });
  $('sigueSize').addEventListener('change', (e) => { Timer.actions.setSigueStyle({ size: Number(e.target.value) }); e.target.blur(); });
  $('sigueColors').addEventListener('click', (e) => { const b = e.target.closest('[data-sgc]'); if (b) Timer.actions.setSigueStyle({ color: b.dataset.sgc }); });
  $('sigueColors').addEventListener('change', (e) => { if (e.target.id === 'sigueColor') { Timer.actions.setSigueStyle({ color: e.target.value }); e.target.blur(); } });
  $('sigueList').addEventListener('change', (e) => {
    const inp = e.target.closest('[data-sigue-slot]');
    if (!inp) return;
    const i = Number(inp.dataset.sigueSlot);
    Timer.actions.setSlot(i, { sigue: inp.checked });
    inp.closest('.lyr-row').classList.toggle('off', !inp.checked);
    toastMsg(inp.checked ? `${SLOT_NAMES[i]}: con aviso «Sigue» al final de cada parte` : `${SLOT_NAMES[i]}: sin aviso «Sigue»`);
  });

  // ---- Letra que sigue, salida por salida ----
  // Muestra solo las pantallas que ahora tienen letra (escena «Letra con fondo» o «Solo letra»),
  // cada una con su interruptor. Se guarda en la salida (slot.nextLyric).
  function renderNextList(s) {
    const box = $('nextList');
    if (!box) return;
    // Cada salida con letra sale aquí, aunque varias muestren la misma (Letra con fondo en 3
    // HDMI = 3 interruptores). La Pantalla 2 copiando a la 1 también tiene el suyo.
    const all = slotsOf(s);
    const lyr = (x) => x.source === 'lyrics' || x.source === 'lyrics2';
    const rows = outputSlots(s).map((i) => { const L = linkedTo(s, i); return { i, L, slot: L != null ? { ...all[L], dest: all[i].dest, copy: true } : all[i] }; })
      .filter(({ slot }) => lyr(slot));
    const hdmiName = (dest) => { const d = (typeof lastDisplays !== 'undefined' ? lastDisplays : []).find((x) => String(x.id) === String(dest)); return d ? d.label : ''; };
    // El Estudio (letra + temporizador) va primero y siempre: un solo interruptor que vale en su
    // Preview, su En vivo, la tablet y todas las pantallas que lo muestran.
    const estOn = estudioShowsNext(s);
    const estWhere = outputSlots(s).filter((i) => { const L = linkedTo(s, i); return (L != null ? all[L] : all[i]).source === 'estudio'; }).map((i) => SLOT_NAMES[i]);
    const estRow = `<div class="lyr-row${estOn ? '' : ' off'}"><span class="who"><b>Estudio</b><small>Letra + temporizador · ${esc(estWhere.length ? estWhere.join(', ') : 'Vistas del Estudio (ninguna salida lo recibe ahora)')}</small></span>
        <label class="switch" title="Mostrar la letra que sigue en el Estudio"><input type="checkbox" data-next-estudio${estOn ? ' checked' : ''}><span></span></label></div>`;
    const html = estRow + rows.map(({ i, L, slot }) => {
      const on = slotShowsNext(s, i);
      const where = !slot.dest ? 'sin pantalla asignada' : slot.dest.startsWith('tv:') ? 'TV de la red' : slot.dest.startsWith('pc:') ? 'PC remota (HDMI por red)' : hdmiName(slot.dest) || 'HDMI';
      return `<div class="lyr-row${on ? '' : ' off'}"><span class="who"><b>${esc(SLOT_NAMES[i])}</b><small>${slot.copy ? `Igual que ${esc(SLOT_NAMES[L])}` : slot.source === 'lyrics2' ? 'Solo letra' : 'Letra con fondo'} · ${esc(where)}</small></span>
        <label class="switch" title="Mostrar la letra que sigue en ${esc(SLOT_NAMES[i])}"><input type="checkbox" data-next-slot="${i}"${on ? ' checked' : ''}><span></span></label></div>`;
    }).join('');
    // No se repinta mientras se está tocando un interruptor (para que se vea su animación).
    if (box.dataset.html === html) return;
    box.dataset.html = html;
    box.innerHTML = html;
  }
  $('nextList').addEventListener('change', (e) => {
    const est = e.target.closest('[data-next-estudio]');
    if (est) {
      Timer.actions.setEstudioNext(est.checked);
      est.closest('.lyr-row').classList.toggle('off', !est.checked);
      toastMsg(est.checked ? 'Estudio: con la letra que sigue' : 'Estudio: sin la letra que sigue');
      return;
    }
    const inp = e.target.closest('[data-next-slot]');
    if (!inp) return;
    const i = Number(inp.dataset.nextSlot);
    Timer.actions.setSlot(i, { nextLyric: inp.checked });
    inp.closest('.lyr-row').classList.toggle('off', !inp.checked);
    toastMsg(inp.checked ? `${SLOT_NAMES[i]}: con la letra que sigue` : `${SLOT_NAMES[i]}: sin la letra que sigue`);
  });

  // Cada pocos segundos se recoge lo que haya cambiado la otra computadora, para que un
  // guardado aquí no pise canciones o carpetas creadas allá.
  addEventListener('focus', loadLibrary);
  // El tiempo real (tiemporeal.js) la llama cuando llega algo de la app: se ve al instante.
  window.letrasRecargar = loadLibrary;
  // Para las macros (macros.js): los cantos del servicio, mostrar uno y quitar la letra.
  window.MDLetras = {
    servicio: () => lib.service.map(findSong).filter(Boolean).map((s) => ({ id: s.id, titulo: s.title })),
    mostrar(n) {
      const song = lib.service.map(findSong).filter(Boolean)[Number(n) - 1];
      if (!song) return false;
      if (song.id !== selectedId) { selectedId = song.id; renderList(); renderSlides(); }
      goLive(song, 0);
      return true;
    },
    quitar: () => show('text'),
  };

  // ---- Diapositiva en vivo al centro de la lista ----
  function centrarEnVivo(el) {
    const box = $('slides');
    const r = el.getBoundingClientRect(), br = box.getBoundingClientRect();
    const top = box.scrollTop + (r.top - br.top) - (br.height - r.height) / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }

  // ---- Tamaño de las diapositivas (se recuerda en este PC) ----
  const TAM_KEY = 'medios-letras-tam';
  let tam = 210;
  try { tam = Math.max(150, Math.min(420, Number(localStorage.getItem(TAM_KEY)) || 210)); } catch { /* sin almacenamiento */ }
  const ponerTam = (v) => {
    tam = v;
    $('slides').style.setProperty('--slide-min', v + 'px');
    try { localStorage.setItem(TAM_KEY, String(v)); } catch { /* sin almacenamiento */ }
    const vivo = document.querySelector('#slides .slide.is-live');
    if (vivo) requestAnimationFrame(() => centrarEnVivo(vivo));
  };
  $('slideSize').value = tam;
  ponerTam(tam);
  $('slideSize').addEventListener('input', (e) => ponerTam(Number(e.target.value)));
  // Si MeDios cambia de tamaño, la diapositiva en vivo sigue al centro.
  new ResizeObserver(() => { const vivo = document.querySelector('#slides .slide.is-live'); if (vivo) centrarEnVivo(vivo); }).observe($('slides'));

  // ---- Tipografía de la letra (por canto; «Aplicar a toda la lista» = todo el Servicio) ----
  // Una sola tipografía para todos los cantos (⚙ Ajustes › Apariencia); ya no hay fuente por canto.
  const fuenteDe = () => String(letraAjustes(Timer.state).fuente || '');
  function pintarFuente(song) {
    const f = song ? fuenteDe(song.id) : '';
    $('slides').style.setProperty('--ly-font', f ? `"${f.replace(/"/g, '')}", var(--font)` : '');
    $('fontName').textContent = f || 'Predeterminada';
    $('fontName').style.fontFamily = f ? `"${f.replace(/"/g, '')}"` : '';
    $('fontBtn').disabled = !song;
    $('asignarFondo').disabled = !song;
    pintarFondoBtn();
  }
  // Si el canto que está en pantalla cambia de tipografía, la pantalla cambia al momento.
  function reenviarFuente() {
    const live = liveInfo();
    if (live && live.songId && live.songId !== 'biblia' && (live.font || '') !== fuenteDe(live.songId)) Timer.actions.setScreen({ font: fuenteDe(live.songId) });
  }
  function guardarFuentes(mapa) {
    Timer.actions.setLetraFuentes(mapa);
    setTimeout(() => { pintarFuente(findSong(selectedId)); reenviarFuente(); }, 30);
  }
  // Tipografías: las comunes de Windows primero, luego todas las instaladas en este PC.
  const COMUNES = ['Segoe UI', 'Arial', 'Calibri', 'Montserrat', 'Poppins', 'Bahnschrift', 'Century Gothic', 'Gill Sans MT', 'Franklin Gothic Medium', 'Trebuchet MS', 'Verdana', 'Tahoma', 'Candara', 'Corbel', 'Georgia', 'Cambria', 'Constantia', 'Palatino Linotype', 'Book Antiqua', 'Garamond', 'Times New Roman', 'Impact', 'Segoe Script', 'Segoe Print', 'Lucida Handwriting'];
  let instaladas = null;
  async function cargarInstaladas() {
    if (instaladas) return instaladas;
    try {
      if (window.queryLocalFonts) {
        const fams = new Set((await window.queryLocalFonts()).map((f) => f.family).filter((x) => x && !/^(Marlett|Webdings|Wingdings|Symbol|MT Extra|HoloLens|Segoe (MDL2|Fluent) Assets|Segoe UI (Emoji|Symbol|Historic))/i.test(x)));
        instaladas = [...fams].sort((a, b) => a.localeCompare(b, 'es'));
      }
    } catch { /* sin permiso */ }
    if (!instaladas || !instaladas.length) instaladas = [];
    return instaladas;
  }
  async function pintarLista() {
    const todas = await cargarInstaladas();
    const q = $('fontSearch').value.trim().toLowerCase();
    const hay = (f) => !todas.length || todas.includes(f);
    const comunes = COMUNES.filter(hay).filter((f) => !q || f.toLowerCase().includes(q));
    const resto = todas.filter((f) => !COMUNES.includes(f) && (!q || f.toLowerCase().includes(q)));
    const cur = fuenteDe(selectedId);
    const btn = (f) => `<button type="button" data-font="${esc(f)}" class="${f === cur ? 'on' : ''}" style="font-family:'${esc(f).replace(/'/g, '')}'">${esc(f)}</button>`;
    $('fontList').innerHTML = (comunes.length ? '<div class="fl-sub">Recomendadas</div>' + comunes.map(btn).join('') : '') +
      (resto.length ? '<div class="fl-sub">Instaladas en este PC</div>' + resto.map(btn).join('') : '') +
      (!comunes.length && !resto.length ? '<div class="fl-sub">Ninguna coincide</div>' : '');
  }
  const pop = $('fontPop');
  const cerrarPop = () => { pop.hidden = true; };
  $('fontBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!pop.hidden) { cerrarPop(); return; }
    const pane = $('fontBtn').closest('.slides-pane');
    const r = $('fontBtn').getBoundingClientRect(), pr = pane.getBoundingClientRect();
    pop.style.left = Math.round(r.left - pr.left) + 'px';
    pop.style.top = Math.round(r.bottom - pr.top + 6) + 'px';
    pop.hidden = false;
    $('fontSearch').value = '';
    pintarLista();
    setTimeout(() => $('fontSearch').focus(), 30);
  });
  document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== $('fontBtn')) cerrarPop(); });
  $('fontSearch').addEventListener('input', pintarLista);
  $('fontSearch').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') cerrarPop(); });
  $('fontList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-font]');
    if (!b || !selectedId) return;
    guardarFuentes({ ...(Timer.state.letraFuentes || {}), [selectedId]: b.dataset.font });
    $('fontList').querySelectorAll('[data-font]').forEach((x) => x.classList.toggle('on', x === b));
    toastMsg(`Tipografía: ${b.dataset.font}`);
  });
  $('fontAll').addEventListener('click', () => {
    const f = fuenteDe(selectedId);
    const ids = lib.service.length ? lib.service : selectedId ? [selectedId] : [];
    const mapa = { ...(Timer.state.letraFuentes || {}) };
    ids.forEach((id) => { if (f) mapa[id] = f; else delete mapa[id]; });
    guardarFuentes(mapa);
    cerrarPop();
    toastMsg(`${f || 'Tipografía predeterminada'} en ${ids.length} canto${ids.length === 1 ? '' : 's'} de la lista`);
  });
  $('fontReset').addEventListener('click', () => {
    if (!selectedId) return;
    const mapa = { ...(Timer.state.letraFuentes || {}) };
    delete mapa[selectedId];
    guardarFuentes(mapa);
    cerrarPop();
    toastMsg('Tipografía predeterminada');
  });

  // ---- Asignar fondo (por canto, solo para este servicio: no se guarda) ----
  // Al pasar un canto a la pantalla, «Letra con fondo» toma su fondo. Los cantos sin fondo asignado
  // vuelven al fondo que había antes de empezar a usar esto.
  const fondosCanto = {};
  let fondoBase = null;
  function nombreFondo(bg) {
    if (!bg) return '';
    if (bg.startsWith('motion:')) { const d = MOTION_DEFAULTS[Number(bg.slice(7))]; return d ? d.name : 'Animado'; }
    if (bg.startsWith('file:')) { const b = (Timer.state.userBgs || []).find((x) => 'file:' + x.id === bg); return b ? b.name || 'Fondo propio' : 'Fondo propio'; }
    return (BACKGROUNDS[bg] && BACKGROUNDS[bg].name) || bg;
  }
  function pintarFondoBtn() {
    const bg = selectedId ? fondosCanto[selectedId] : '';
    $('fondoName').textContent = bg ? nombreFondo(bg) : 'Asignar fondo';
    $('asignarFondo').classList.toggle('con', !!bg);
  }
  function ponerFondoDe(songId) {
    const actual = lyricLayout(Timer.state, 0).bg;
    const quiere = fondosCanto[songId];
    if (quiere) {
      if (fondoBase === null) fondoBase = actual;
      if (actual !== quiere) Timer.actions.setLyricLayout(0, { bg: quiere });
    } else if (fondoBase !== null && Object.values(fondosCanto).includes(actual) && actual !== fondoBase) {
      Timer.actions.setLyricLayout(0, { bg: fondoBase });
    }
  }
  const fpop = $('fondoPop');
  function pintarFondos() {
    const s = Timer.state;
    const cur = selectedId ? fondosCanto[selectedId] || '' : '';
    const mine = (Array.isArray(s.userBgs) ? s.userBgs : []).filter((b) => b && b.id && b.file);
    const btn = (bg, inner, name) => `<button type="button" data-fbg="${esc(bg)}" class="${bg === cur ? 'on' : ''}" title="${esc(name)}">${inner}<span>${esc(name)}</span></button>`;
    let html = '';
    if (mine.length) html += '<div class="fp-sub">Mis fondos</div>' + mine.map((b) => btn('file:' + b.id, b.kind === 'video' ? `<video src="/media/${esc(b.file)}#t=1" preload="metadata" muted></video>` : `<img src="/media/${esc(b.file)}" alt="">`, b.name || 'Fondo propio')).join('');
    const animados = MOTION_DEFAULTS.map((d, i) => (motionListed(s, i, '') ? btn('motion:' + i, `<canvas width="160" height="90" data-mi="${i}"></canvas>`, d.name) : '')).join('');
    if (animados) html += '<div class="fp-sub">Animados</div>' + animados;
    html += '<div class="fp-sub">Colores</div>' + Object.entries(BACKGROUNDS).filter(([, b]) => !b.transparent).map(([k, b]) =>
      btn(k, `<i style="display:block;width:100%;height:100%;background:radial-gradient(circle at 30% 30%, ${b.tint1 || b.color}, transparent 60%), ${b.color}"></i>`, b.name)).join('');
    $('fondoGrid').innerHTML = html;
    $('fondoGrid').querySelectorAll('canvas[data-mi]').forEach((c) => { try { drawMotion(c.getContext('2d'), 160, 90, motionBg(s, Number(c.dataset.mi)), 3); } catch { /* sin dibujo */ } });
  }
  $('asignarFondo').addEventListener('click', (e) => {
    e.stopPropagation();
    if (!fpop.hidden) { fpop.hidden = true; return; }
    $('fontPop').hidden = true;
    const pane = $('asignarFondo').closest('.slides-pane');
    const r = $('asignarFondo').getBoundingClientRect(), pr = pane.getBoundingClientRect();
    fpop.style.left = Math.round(r.left - pr.left) + 'px';
    fpop.style.top = Math.round(r.bottom - pr.top + 6) + 'px';
    fpop.hidden = false;
    pintarFondos();
  });
  document.addEventListener('click', (e) => { if (!fpop.hidden && !fpop.contains(e.target) && !$('asignarFondo').contains(e.target)) fpop.hidden = true; });
  const enVivoEs = (id) => { const l = liveInfo(); return !!l && l.songId === id; };
  $('fondoGrid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fbg]');
    if (!b || !selectedId) return;
    fondosCanto[selectedId] = b.dataset.fbg;
    $('fondoGrid').querySelectorAll('[data-fbg]').forEach((x) => x.classList.toggle('on', x === b));
    pintarFondoBtn(); renderList();
    if (enVivoEs(selectedId)) ponerFondoDe(selectedId);
    toastMsg(`Fondo para este canto: ${nombreFondo(b.dataset.fbg)}`);
  });
  $('fondoAll').addEventListener('click', () => {
    const bg = selectedId ? fondosCanto[selectedId] : '';
    if (!bg) { toastMsg('Primero elige un fondo para este canto'); return; }
    const ids = lib.service.length ? lib.service : [selectedId];
    ids.forEach((id) => { fondosCanto[id] = bg; });
    fpop.hidden = true;
    pintarFondoBtn(); renderList();
    const l = liveInfo(); if (l && l.songId) ponerFondoDe(l.songId);
    toastMsg(`${nombreFondo(bg)} en ${ids.length} canto${ids.length === 1 ? '' : 's'} de la lista`);
  });
  $('fondoQuitar').addEventListener('click', () => {
    if (!selectedId) return;
    delete fondosCanto[selectedId];
    fpop.hidden = true;
    pintarFondoBtn(); renderList();
    if (enVivoEs(selectedId)) ponerFondoDe(selectedId);
    toastMsg('Este canto usa el fondo de siempre');
  });
  window.letrasFondoAsignado = (id) => fondosCanto[id] || '';

  // ---- Autocorregir: ortografía, acentos y mayúsculas de la letra ----
  // Usa el corrector en español de la app (Windows) y reglas propias. Solo cambia lo seguro: una
  // palabra se corrige si la sugerencia es la misma sin acentos, o difiere en una sola letra.
  const NOMBRES = { dios: 'Dios', jesus: 'Jesús', cristo: 'Cristo', jesucristo: 'Jesucristo', jehova: 'Jehová', yahve: 'Yahvé', emanuel: 'Emanuel', mesias: 'Mesías', espiritu: 'Espíritu', aleluya: 'aleluya', hosanna: 'hosanna', getsemani: 'Getsemaní', calvario: 'Calvario', sion: 'Sion', israel: 'Israel' };
  // Títulos que llevan mayúscula SOLO cuando se refieren a Dios. Se decide por el contexto:
  // - el canto tiene que hablar de Dios (Dios, Jesús, Cristo, gloria, aleluya, adorar…);
  // - no van después de «un», «ese», «aquel»… («un señor», «ese rey»), salvo «un Rey» / «un Salvador»
  //   (Navidad: «nos ha nacido un Salvador»);
  // - «rey» seguido del nombre de un rey de la Biblia es una persona («el rey David»);
  // - lo que ya viene con mayúscula se deja como está.
  const TITULOS = { senor: 'Señor', rey: 'Rey', salvador: 'Salvador', redentor: 'Redentor', altisimo: 'Altísimo', todopoderoso: 'Todopoderoso', omnipotente: 'Omnipotente', creador: 'Creador', cordero: 'Cordero', consolador: 'Consolador' };
  const ANTES_NO_DIOS = new Set('un una ese esa este esta aquel aquella otro otra cada algun alguna ningun ninguna cualquier buen pobre viejo'.split(' '));
  const PUEDE_UN = new Set(['rey', 'salvador', 'redentor']); // «nos ha nacido un Rey / un Salvador»
  const REYES_DE_LA_BIBLIA = new Set('david saul salomon herodes faraon nabucodonosor ezequias josias acab ciro dario asuero agripa jeroboam roboam belsasar'.split(' '));
  const hablaDeDios = (texto) => /\b(dios|jesus|cristo|espiritu|jehova|yahve|aleluya|hosanna|gloria|santo|santa|cruz|gracia|salvacion|cielo|cielos)\b|\b(alab|ador|exalt|glorific)/.test(sinAcento(String(texto || '').toLowerCase()));
  function titulosDeDios(t, divino, cambios) {
    if (!divino) return t;
    const pal = [];
    const re = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g;
    let m;
    while ((m = re.exec(t))) pal.push({ w: m[0], i: m.index });
    for (let k = pal.length - 1; k >= 0; k--) {
      const { w, i } = pal[k];
      const base = sinAcento(w.toLowerCase());
      const fijo = TITULOS[base];
      if (!fijo || w !== w.toLowerCase()) continue; // ya tiene mayúscula: se deja como está
      const ant = k > 0 ? sinAcento(pal[k - 1].w.toLowerCase()) : '';
      const sig = k + 1 < pal.length ? sinAcento(pal[k + 1].w.toLowerCase()) : '';
      if (ANTES_NO_DIOS.has(ant) && !(PUEDE_UN.has(base) && (ant === 'un'))) continue;
      if (base === 'rey' && REYES_DE_LA_BIBLIA.has(sig)) continue;
      t = t.slice(0, i) + fijo + t.slice(i + w.length);
      cambios.n++;
    }
    return t;
  }
  const sinAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Palabras que sin acento no existen (o casi nunca en un canto): se corrigen siempre. Las dudosas
  // (tu/t\u00fa, el/\u00e9l, mas/m\u00e1s, si/s\u00ed, solo/s\u00f3lo\u2026) no se tocan: cambiar\u00edan el sentido.
  const ACENTOS = Object.fromEntries(('coraz\u00f3n se\u00f1or se\u00f1ora perd\u00f3n raz\u00f3n jam\u00e1s adem\u00e1s tambi\u00e9n despu\u00e9s aqu\u00ed all\u00ed all\u00e1 ac\u00e1 as\u00ed quiz\u00e1s atr\u00e1s detr\u00e1s ning\u00fan alg\u00fan seg\u00fan ' +
    'm\u00fasica c\u00e1ntico c\u00e1nticos alt\u00edsimo sant\u00edsimo \u00fanico \u00fanica d\u00eda d\u00edas m\u00eda m\u00edo o\u00eddo o\u00eddos l\u00e1grima l\u00e1grimas \u00e1ngel \u00e1ngeles d\u00e9bil f\u00e1cil dif\u00edcil \u00e1rbol r\u00edo ' +
    'jes\u00fas jehov\u00e1 mes\u00edas esp\u00edritu getseman\u00ed jerusal\u00e9n bel\u00e9n mois\u00e9s isa\u00edas josu\u00e9 todav\u00eda alegr\u00eda melod\u00eda armon\u00eda sabidur\u00eda agon\u00eda poes\u00eda compa\u00f1\u00eda ' +
    'alabar\u00e9 cantar\u00e9 adorar\u00e9 exaltar\u00e9 seguir\u00e9 buscar\u00e9 servir\u00e9 dar\u00e9 ir\u00e9 ser\u00e9 estar\u00e9 tendr\u00e9 ver\u00e9 dir\u00e9 har\u00e9 sabr\u00e9 vivir\u00e9 confiar\u00e9 esperar\u00e9 proclamar\u00e9 ' +
    'declarar\u00e9 gritar\u00e9 danzar\u00e9 levantar\u00e9 rendir\u00e9 entregar\u00e9 glorificar\u00e9 bendecir\u00e9 celebrar\u00e9 anunciar\u00e9 caminar\u00e9 correr\u00e9 volver\u00e9 creer\u00e9 amar\u00e9 ' +
    'ser\u00e1 vendr\u00e1 estar\u00e1 har\u00e1 dar\u00e1 podr\u00e1 tendr\u00e1 habr\u00e1 sabr\u00e1 vivir\u00e1 volver\u00e1 ' +
    'quer\u00eda ten\u00eda sent\u00eda viv\u00eda dec\u00eda hac\u00eda hab\u00eda pod\u00eda sab\u00eda ven\u00eda cre\u00eda corr\u00eda ' +
    'd\u00e9biles l\u00e1mpara p\u00e1jaro c\u00e1ntaro tr\u00e1gico m\u00e1gico \u00faltimo \u00faltima p\u00fablicamente').split(/\s+/).filter(Boolean).map((w) => [sinAcento(w), w]));
  function distancia(a, b) {
    if (Math.abs(a.length - b.length) > 1) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  const igualForma = (orig, nuevo) => (orig[0] === orig[0].toUpperCase() && orig[0] !== orig[0].toLowerCase() ? nuevo[0].toUpperCase() + nuevo.slice(1) : nuevo);
  function corregirPalabra(w, orto, cambios) {
    const base = sinAcento(w.toLowerCase());
    if (NOMBRES[base] && /^[A-Z]/.test(NOMBRES[base]) && w !== NOMBRES[base] && (w.toLowerCase() === NOMBRES[base].toLowerCase() || sinAcento(w.toLowerCase()) === base)) { cambios.n++; return NOMBRES[base]; }
    // Acentos conocidos y las terminadas en -ción / -sión (sin acento no existen; «Sion» es nombre).
    if (w === w.toLowerCase() || w[0] === w[0].toUpperCase()) {
      const bajo = w.toLowerCase();
      let fijo = ACENTOS[bajo] || (bajo !== 'sion' && /[cs]ion$/.test(bajo) && bajo.length > 4 ? bajo.replace(/ion$/, 'ión') : '') ;
      if (fijo && fijo !== bajo) {
        if (NOMBRES[base] && /^[A-Z]/.test(NOMBRES[base])) fijo = NOMBRES[base];
        cambios.n++;
        return w === w.toUpperCase() && w.length > 1 ? fijo.toUpperCase() : igualForma(w, fijo);
      }
    }
    if (!orto || w.length < 2 || /\d/.test(w) || !orto.mal(w)) return w;
    const sug = (orto.sugerencias(w) || []).find((s) => sinAcento(s.toLowerCase()) === base) || (w.length >= 5 ? (orto.sugerencias(w) || []).find((s) => distancia(s.toLowerCase(), w.toLowerCase()) === 1) : null);
    if (!sug) return w;
    cambios.n++;
    return igualForma(w, sug);
  }
  function corregirLinea(l, orto, cambios, divino) {
    if (/^\s*\[.+\]\s*$/.test(l)) return l; // [Coro], [Verso 1]…
    let t = l.replace(/[ \t]+/g, ' ').trim();
    // Renglón escrito todo en MAYÚSCULAS: pasa a escritura normal (luego vuelven las mayúsculas que
    // corresponden: inicio del renglón y los nombres de Dios; «SEÑOR» en un canto es el Señor).
    const letras = t.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
    if (letras.length >= 4 && letras.replace(/[^A-ZÁÉÍÓÚÜÑ]/g, '').length / letras.length > 0.8) {
      t = t.toLowerCase();
      cambios.n++;
    }
    t = t.replace(/\s+([,.;:!?¡¿)])/g, (m, p) => (p === '¡' || p === '¿' ? ' ' + p : p)).replace(/([,;:])(?=[^\s\d])/g, '$1 ').replace(/([¡¿(])\s+/g, '$1');
    t = t.replace(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g, (w) => corregirPalabra(w, orto, cambios));
    t = titulosDeDios(t, divino, cambios);
    t = t.replace(/\bEspíritu santo\b/g, 'Espíritu Santo');
    // Cada renglón empieza con mayúscula (después de ¡ ¿ ( o comillas).
    t = t.replace(/^([¡¿("'«]*)([a-záéíóúüñ])/, (m, a, c) => a + c.toUpperCase());
    return t;
  }
  // Se usa al guardar un canto NUEVO (Letras › Nueva canción): la letra queda bien escrita sola.
  function autocorregirTexto(texto) {
    const bridge = window.desktop || null;
    const orto = bridge && bridge.ortografia ? bridge.ortografia : null;
    const cambios = { n: 0 };
    const divino = hablaDeDios(texto); // ¿el canto habla de Dios? (si no, «señor», «rey»… no llevan mayúscula)
    const nuevo = String(texto || '').replace(/\r/g, '').split('\n').map((l) => corregirLinea(l, orto, cambios, divino)).join('\n');
    return { texto: nuevo, cambio: nuevo !== String(texto || '').replace(/\r/g, '') };
  }
  window.letrasAutocorregir = autocorregirTexto;

  // ⚙ Ajustes de la letra (las opciones se agregan dentro de #lyAjustesForm).
  const cerrarAjustesLetra = () => {
    $('lyAjustesModal').classList.remove('open');
    setTimeout(cerrarAjSalida, 300);
    // Los fondos del panel derecho son de «Letra con fondo»: al cerrar se vuelve a esa salida.
    const t = document.querySelector('#layTabs [data-lay="0"]');
    if (t && !t.classList.contains('on')) t.click();
  };
  $('lyAjustesBtn').addEventListener('click', () => $('lyAjustesModal').classList.add('open'));
  $('lyAjustesOk').addEventListener('click', cerrarAjustesLetra);
  // Controles de cada sección. k = clave de letraAjustes (o anim.* = transición de la letra).
  const AJ_UI = {
    general: [
      { k: 'lineas', t: 'seg', b: 'Líneas por diapositiva', s: 'Los versos más largos se parten solos en diapositivas parejas.', ops: [[0, 'Como está escrita'], [2, '2'], [3, '3'], [4, '4']] },
      { k: 'autocorregir', t: 'sw', b: 'Autocorregir al guardar', s: 'Tildes, mayúsculas y palabras de un canto nuevo.' },
      { k: 'seguir', t: 'sw', b: 'Al terminar un canto, seguir con el siguiente', s: 'Con → en la última diapositiva pasa al siguiente canto del servicio.' },
      { k: 'alCambiar', t: 'seg', b: 'Al cambiar de canto con la flecha', s: 'Cuando → pasa al siguiente canto del servicio.', ayuda: '«Sin la primera diapositiva»: con → en la última diapositiva pasa al canto siguiente y lo deja elegido, con la pantalla sin letra. Con → otra vez sale su primera diapositiva.', ops: [['mostrar', 'Mostrar la primera diapositiva'], ['esperar', 'Sin la primera diapositiva']] },
      { k: 'sinLetra', t: 'seg', b: 'Sin letra en pantalla', s: 'Al quitar la letra (Esc) o entre cantos.', ops: [['fondo', 'Dejar el fondo'], ['negro', 'Pantalla negra']] },
    ],
    apariencia: [
      { k: 'fuente', t: 'fuente', b: 'Tipografía', s: 'La misma para todos los cantos.' },
      { k: 'grosor', t: 'seg', b: 'Grosor', ops: [[400, 'Normal'], [600, 'Media'], [700, 'Negrita']] },
      { k: 'interlineado', t: 'rango', b: 'Espacio entre líneas', min: 95, max: 170, step: 5, u: '%' },
      { k: 'color', t: 'color', b: 'Color del texto', ops: ['#ffffff', '#fff4d6', '#ffe066', '#bfe3ff', '#111111'] },
      { k: 'franja', t: 'sw', b: 'Franja oscura detrás de la letra', s: 'De lado a lado; ayuda sobre videos claros.' },
      { k: 'oscurecer', t: 'rango', b: 'Oscurecer el fondo', s: 'Mientras hay letra.', min: 0, max: 70, step: 5, u: '%' },
      { k: 'desenfocar', t: 'sw', b: 'Desenfocar el fondo', s: 'Mientras hay letra.' },
      { k: 'anim.estilo', t: 'seg', b: 'Transición entre diapositivas', ops: [['', 'Subir'], ['fundido', 'Fundido'], ['deslizar', 'Deslizar'], ['zoom', 'Zoom'], ['desenfoque', 'Desenfoque']] },
      { k: 'anim.vel', t: 'rango', b: 'Velocidad de la transición', min: 50, max: 200, step: 10, u: '%' },
    ],
  };
  const ajLetra = () => letraAjustes(Timer.state);
  const animLetra = () => { const a = Timer.state.animacion && Timer.state.animacion.letra; return a && typeof a === 'object' ? a : {}; };
  const valorAj = (k) => (k === 'anim.estilo' ? String(animLetra().estilo || '') : k === 'anim.vel' ? Math.max(50, Math.min(200, Number(animLetra().vel) || 100)) : ajLetra()[k]);
  const filaAj = (c) => {
    const lbl = `<div class="aj-lbl"><b>${c.b}${c.ayuda ? ` <button class="help-btn aj-help" type="button" aria-label="Ayuda" data-help="${esc(c.ayuda)}">?</button>` : ''}</b>${c.s ? `<small>${c.s}</small>` : ''}</div>`;
    let ctl = '';
    if (c.t === 'sw') ctl = `<label class="switch"><input type="checkbox" data-k="${c.k}"><span></span></label>`;
    else if (c.t === 'seg') ctl = `<div class="aj-seg" data-k="${c.k}">${c.ops.map(([v, n]) => `<button type="button" data-v="${esc(String(v))}">${esc(n)}</button>`).join('')}</div>`;
    else if (c.t === 'rango') ctl = `<div class="aj-rango"><input type="range" data-k="${c.k}" min="${c.min}" max="${c.max}" step="${c.step}"><output data-o="${c.k}"></output></div>`;
    else if (c.t === 'fuente') ctl = `<select class="aj-sel" data-k="${c.k}"></select>`;
    else if (c.t === 'color') ctl = `<div class="aj-colores" data-k="${c.k}">${c.ops.map((v) => `<button type="button" data-v="${v}" style="background:${v}" title="${v}"></button>`).join('')}<input type="color" data-k="${c.k}" title="Otro color"></div>`;
    // Las opciones largas van debajo del título; las cortas, a la derecha.
    const col = c.t === 'seg' && c.ops.reduce((n, o) => n + String(o[1]).length, 0) > 26;
    return `<div class="aj-row${col ? ' col' : ''}">${lbl}${ctl}</div>`;
  };
  document.querySelectorAll('#lyAjustesForm [data-lista]').forEach((l) => { l.innerHTML = AJ_UI[l.dataset.lista].map(filaAj).join(''); });
  const tipoAj = (k) => [...AJ_UI.general, ...AJ_UI.apariencia].find((c) => c.k === k);
  async function llenarFuentesAj() {
    const sel = $('lyAjustesForm').querySelector('select[data-k="fuente"]');
    const todas = await cargarInstaladas();
    const hay = (f) => !todas.length || todas.includes(f);
    const comunes = COMUNES.filter(hay);
    const resto = todas.filter((f) => !COMUNES.includes(f));
    const cur = ajLetra().fuente;
    const extra = cur && !comunes.includes(cur) && !resto.includes(cur) ? [cur] : [];
    const op = (f) => `<option value="${esc(f)}" style="font-family:'${esc(f).replace(/'/g, '')}'">${esc(f)}</option>`;
    sel.innerHTML = '<option value="">La de MeDios</option>' + [...extra, ...comunes].map(op).join('') +
      (resto.length ? `<optgroup label="Instaladas en este PC">${resto.map(op).join('')}</optgroup>` : '');
    sel.value = cur;
  }
  // Salida de ejemplo (pantalla.html?muestra): la misma página que usan las salidas, con un canto
  // de ejemplo. Se carga al abrir la ventana y se descarga al cerrarla.
  const ajSalida = $('ajSalida');
  const ajFrame = ajSalida.querySelector('iframe');
  const escalarAjSalida = () => { ajFrame.style.transform = `scale(${ajSalida.offsetWidth / 1920})`; };
  new ResizeObserver(escalarAjSalida).observe(ajSalida);
  ajFrame.addEventListener('load', () => ajFrame.classList.toggle('ok', ajFrame.src.includes('muestra')));
  function abrirAjSalida() { if (!ajFrame.src.includes('muestra')) ajFrame.src = '/pantalla?preview&muestra'; escalarAjSalida(); }
  function cerrarAjSalida() { if ($('lyAjustesModal').classList.contains('open')) return; ajFrame.classList.remove('ok'); ajFrame.src = 'about:blank'; }
  function pintarAjustesLetra() {
    const f = $('lyAjustesForm');
    if (!f) return;
    f.querySelectorAll('[data-k]').forEach((el) => {
      const v = valorAj(el.dataset.k);
      if (el.matches('input[type=checkbox]')) el.checked = !!v;
      else if (el.matches('input[type=range]')) { if (document.activeElement !== el) el.value = v; const o = f.querySelector(`[data-o="${el.dataset.k}"]`); if (o) o.textContent = v + (tipoAj(el.dataset.k).u || ''); }
      else if (el.matches('input[type=color]')) { if (document.activeElement !== el) el.value = v; }
      else if (el.matches('select')) { if (document.activeElement !== el && el.options.length) el.value = v; }
      else el.querySelectorAll('button[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === String(v)));
    });
  }
  // Guardar un ajuste y que se note enseguida: se vuelven a armar las diapositivas y la que está
  // en pantalla se vuelve a enviar con el ajuste nuevo.
  function cambiarAjusteLetra(k, v) {
    if (k.startsWith('anim.')) Timer.actions.setAnimacion('letra', { [k.slice(5)]: v });
    else Timer.actions.setLetraAjustes({ [k]: v });
    pintarAjustesLetra();
    if (['lineas', 'sinRepeticiones', 'mayusculas', 'fuente'].includes(k)) {
      renderSlides();
      const live = liveInfo();
      const song = live && live.songId !== 'biblia' ? findSong(live.songId) : null;
      if (song) {
        const n = parseSong(song.text).length;
        if (n) goLive(song, Math.min(live.index, n - 1));
      }
    }
  }
  const numAj = (k, v) => (['lineas', 'tamano', 'grosor', 'interlineado', 'oscurecer', 'anim.vel'].includes(k) ? Number(v) : v);
  $('lyAjustesForm').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    const box = b && b.closest('[data-k]');
    if (!box) return;
    cambiarAjusteLetra(box.dataset.k, numAj(box.dataset.k, b.dataset.v));
  });
  $('lyAjustesForm').addEventListener('input', (e) => {
    const el = e.target;
    if (!el.dataset.k) return;
    if (el.type === 'checkbox') cambiarAjusteLetra(el.dataset.k, el.checked);
    else if (el.type === 'range' || el.type === 'color') cambiarAjusteLetra(el.dataset.k, numAj(el.dataset.k, el.value));
  });
  $('lyAjustesForm').addEventListener('change', (e) => {
    if (e.target.matches('select[data-k]')) cambiarAjusteLetra(e.target.dataset.k, e.target.value);
  });
  $('lyAjustesReset').addEventListener('click', () => {
    Timer.actions.setLetraAjustes({ ...LETRA_AJUSTES });
    Timer.actions.setAnimacion('letra', { estilo: '', vel: 100 });
    cambiarAjusteLetra('lineas', 0);
    const sel = $('lyAjustesForm').querySelector('select[data-k="fuente"]');
    if (sel) sel.value = '';
    toastMsg('Ajustes de la letra restablecidos');
  });
  $('lyAjustesBtn').addEventListener('click', () => { pintarAjustesLetra(); llenarFuentesAj(); abrirAjSalida(); });
  Timer.onChange(() => { if ($('lyAjustesModal').classList.contains('open')) pintarAjustesLetra(); });
  // Si «Líneas por diapositiva» cambia (aquí o desde otro PC), las diapositivas se vuelven a armar.
  let lineasAj = null;
  Timer.onChange((s) => { const n = letraAjustes(s).lineas; if (lineasAj !== null && n !== lineasAj) renderSlides(); lineasAj = n; });
  // Secciones de la izquierda: General y Apariencia.
  $('lyAjustesNav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sec]');
    if (!b || b.classList.contains('on')) return;
    // El alto de la ventana cambia con suavidad de un apartado a otro (se mide antes y después).
    const sheet = $('lyAjustesModal').querySelector('.sheet');
    const h0 = sheet.getBoundingClientRect().height;
    sheet.style.transition = 'none';
    sheet.style.height = '';
    $('lyAjustesNav').querySelectorAll('[data-sec]').forEach((x) => x.classList.toggle('on', x === b));
    $('lyAjustesForm').querySelectorAll('.ly-aj-sec').forEach((s) => s.classList.toggle('on', s.dataset.sec === b.dataset.sec));
    // «Letra con fondo» y «Solo letra» comparten el mismo apartado: se elige la salida que se ajusta.
    if (b.dataset.lay != null) {
      const t = document.querySelector(`#layTabs [data-lay="${b.dataset.lay}"]`);
      if (t) t.click();
      $('lyAjSalidaTit').textContent = LYRIC_NAMES[Number(b.dataset.lay)];
      $('lyAjSalidaSub').textContent = 'Solo para la salida «' + LYRIC_NAMES[Number(b.dataset.lay)] + '».';
    }
    const sec = $('lyAjustesForm').querySelector('.ly-aj-sec.on');
    $('lyAjustesForm').scrollTop = 0;
    cascadaAj(sec);
    const h1 = sheet.getBoundingClientRect().height;
    if (Math.abs(h1 - h0) > 1) {
      sheet.style.height = h0 + 'px';
      sheet.style.overflow = 'hidden';
      void sheet.offsetHeight;
      sheet.style.transition = 'height .45s cubic-bezier(.22,.61,.36,1)';
      sheet.style.height = h1 + 'px';
      clearTimeout(sheet._t);
      sheet._t = setTimeout(() => { sheet.style.height = ''; sheet.style.overflow = ''; sheet.style.transition = ''; }, 480);
    }
  });
  // Las opciones de un apartado entran en cascada, de izquierda a derecha.
  function cascadaAj(sec) {
    if (!sec) return;
    const items = [...sec.children].flatMap((c) => (c.classList.contains('aj-list') ? [...c.children] : [c])).filter((c) => !c.hidden);
    items.forEach((el, i) => { el.classList.remove('aj-cae'); el.style.setProperty('--i', Math.min(i, 16)); });
    void sec.offsetWidth;
    items.forEach((el) => el.classList.add('aj-cae'));
  }
  $('lyAjustesBtn').addEventListener('click', () => cascadaAj($('lyAjustesForm').querySelector('.ly-aj-sec.on')));
  $('lyAjustesModal').addEventListener('click', (e) => { if (e.target === $('lyAjustesModal')) cerrarAjustesLetra(); });

  // ---- ⚙ › Atajos: las teclas de Letras de cantos (solo valen en esta pestaña) ----
  // Se toca una tecla y se presiona la nueva combinación (Esc cancela). Si otro atajo de Letras ya
  // la tenía, se le quita; los de Output, Biblia y Estudio no cuentan porque son de su pestaña.
  const AT_GRUPOS = [
    ['Pasar la letra', ['letra-sig', 'letra-ant', 'letra-quitar']],
    ['Ir a una parte del canto', ATAJOS.filter((a) => a.id.startsWith('parte:')).map((a) => a.id)],
  ];
  const AT_LETRAS = AT_GRUPOS.flatMap((g) => g[1]);
  const AT_FIJOS = [['Copiar / cortar / pegar diapositivas', ['Ctrl+C', 'Ctrl+X', 'Ctrl+V']], ['Deshacer / rehacer', ['Ctrl+Z', 'Ctrl+Y']], ['Elegir todas las diapositivas', ['Ctrl+A']], ['Cambiar de pestaña', ['Ctrl+Tab', 'Ctrl+Shift+Tab']]];
  const AT_NO = ['Tab', 'Shift+Tab', 'Alt+F4', 'Ctrl+W', 'Ctrl+R', 'F5', 'F11', 'F12', 'Ctrl+Shift+I', 'Ctrl+Shift+Z', 'Enter'];
  const AT_NOMBRE = { ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', PageDown: 'Av Pág', PageUp: 'Re Pág', Escape: 'Esc', Delete: 'Supr', Backspace: '⌫' };
  const atTxt = (c) => c.split('+').map((p) => AT_NOMBRE[p] || p).join(' + ');
  const atDe = (id) => ATAJOS.find((a) => a.id === id) || { nombre: id, def: [] };
  let atGrab = null; // { id, i, err } (i = -1: agregar otra)
  function pintarAtajosLetra() {
    const chip = (id, c, i) => {
      const w = atGrab && atGrab.id === id && atGrab.i === i;
      return `<button type="button" class="ly-at-k${w ? ' wait' : ''}" data-atid="${esc(id)}" data-ati="${i}" title="Cambiar esta tecla">${w ? 'Presiona…' : esc(atTxt(c))}<i data-atdel title="Quitar">✕</i></button>`;
    };
    let html = '';
    for (const [tit, ids] of AT_GRUPOS) {
      html += `<div class="ly-at-grupo">${esc(tit)}</div>`;
      for (const id of ids) {
        const combos = atajoCombos(id);
        const sumando = atGrab && atGrab.id === id && atGrab.i === -1;
        const cambiado = !!(Timer.state.atajos && Array.isArray(Timer.state.atajos[id])) && JSON.stringify(combos) !== JSON.stringify(atDe(id).def);
        html += `<div class="aj-row ly-at-row${atGrab && atGrab.id === id ? ' activa' : ''}"><div class="aj-lbl"><b>${esc(atDe(id).nombre)}${cambiado ? ' <em class="ly-at-cambio" title="Cambiado">●</em>' : ''}</b>${atGrab && atGrab.id === id && atGrab.err ? `<small class="ly-at-err">${esc(atGrab.err)}</small>` : ''}</div>` +
          `<div class="ly-at-keys">${combos.map((c, i) => chip(id, c, i)).join('')}${sumando ? '<span class="ly-at-k wait">Presiona…</span>' : ''}${!combos.length && !sumando ? '<span class="ly-at-none">Sin atajo</span>' : ''}` +
          `<button type="button" class="ly-at-add" data-atadd="${esc(id)}" title="Agregar otra tecla" aria-label="Agregar otra tecla a ${esc(atDe(id).nombre)}">＋</button></div></div>`;
      }
    }
    html += '<div class="ly-at-grupo">Fijos</div>' + AT_FIJOS.map(([n, cs]) => `<div class="aj-row ly-at-row fijo"><div class="aj-lbl"><b>${esc(n)}</b></div><div class="ly-at-keys">${cs.map((c) => `<span class="ly-at-k fijo">${esc(atTxt(c))}</span>`).join('')}</div></div>`).join('');
    if ($('lyAtajos').dataset.html !== html) { $('lyAtajos').innerHTML = html; $('lyAtajos').dataset.html = html; }
  }
  const atEmpezar = (id, i) => { atGrab = { id, i, err: '' }; window.grabandoAtajo = true; pintarAtajosLetra(); };
  const atTerminar = () => { atGrab = null; window.grabandoAtajo = false; pintarAtajosLetra(); };
  $('lyAtajos').addEventListener('click', (e) => {
    const del = e.target.closest('[data-atdel]');
    const k = e.target.closest('[data-atid]');
    if (del && k) {
      e.stopPropagation();
      Timer.actions.setAtajos(k.dataset.atid, atajoCombos(k.dataset.atid).filter((_, i) => i !== Number(k.dataset.ati)));
      atTerminar();
      return;
    }
    if (k) { atEmpezar(k.dataset.atid, Number(k.dataset.ati)); return; }
    const add = e.target.closest('[data-atadd]');
    if (add) atEmpezar(add.dataset.atadd, -1);
  });
  window.addEventListener('keydown', (e) => {
    if (!atGrab) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) { atTerminar(); return; }
    const c = atajoCombo(e);
    if (!c) return; // solo Ctrl, Alt o Shift: se espera la otra tecla
    const fijo = AT_FIJOS.find(([, cs]) => cs.includes(c));
    if (fijo || AT_NO.includes(c)) { atGrab.err = fijo ? `«${atTxt(c)}» ya es «${fijo[0]}». Elige otra.` : `«${atTxt(c)}» la usa Windows o MeDios. Elige otra.`; pintarAtajosLetra(); return; }
    for (const id of AT_LETRAS) {
      if (id === atGrab.id) continue;
      const otro = atajoCombos(id);
      if (otro.includes(c)) { Timer.actions.setAtajos(id, otro.filter((x) => x !== c)); toastMsg(`«${atTxt(c)}» se quitó de «${atDe(id).nombre}»`); }
    }
    const list = atajoCombos(atGrab.id);
    if (atGrab.i >= 0) list[atGrab.i] = c; else list.push(c);
    Timer.actions.setAtajos(atGrab.id, [...new Set(list)]);
    toastMsg(`${atDe(atGrab.id).nombre}: ${atTxt(c)}`);
    atTerminar();
  }, true);
  document.addEventListener('pointerdown', (e) => { if (atGrab && !e.target.closest('#lyAtajos')) atTerminar(); }, true);
  $('lyAtReset').addEventListener('click', () => {
    if (!confirm('¿Volver los atajos de Letras a los de siempre?')) return;
    AT_LETRAS.forEach((id) => Timer.actions.setAtajos(id, null));
    try { localStorage.removeItem('medios-atajos-teclas'); } catch { /* sin almacenamiento */ }
    toastMsg('Atajos de Letras como al inicio');
  });
  $('lyAjustesBtn').addEventListener('click', pintarAtajosLetra);
  // En Atajos, «Restablecer» de abajo (los ajustes de la letra) se esconde: los atajos tienen el suyo.
  const atReset = () => { const on = $('lyAjustesForm').querySelector('.ly-aj-sec.on'); $('lyAjustesReset').hidden = !!on && on.dataset.sec === 'atajos'; };
  $('lyAjustesNav').addEventListener('click', () => setTimeout(atReset));
  $('lyAjustesBtn').addEventListener('click', atReset);
  Timer.onChange(() => { if ($('lyAjustesModal').classList.contains('open')) pintarAtajosLetra(); });
  new MutationObserver(() => { if (!$('lyAjustesModal').classList.contains('open') && atGrab) atTerminar(); }).observe($('lyAjustesModal'), { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('lyAjustesModal').classList.contains('open')) cerrarAjustesLetra(); });

  setInterval(loadLibrary, 4000);
  loadLibrary();
})();
