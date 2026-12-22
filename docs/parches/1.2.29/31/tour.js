// ---- Recorridos guiados (tour interactivo) ----
// Cada paso ilumina algo real de MeDios y dice qué tocar; al tocarlo pasa lo de siempre (se abre la
// pestaña, se elige la pantalla, se agrega la capa…) y el recorrido explica lo que apareció.
// Lo que mandaría algo a las TV (una escena, una diapositiva, «Pasar en vivo»…) se hace en modo
// práctica: el toque lo recibe el recorrido y no sale nada en vivo.
// Mientras dura, lo demás no responde (para no tocar otra cosa por error). Esc o «Saltar» lo cierra.
// Se empieza desde Ajustes › Recorridos guiados, desde el «?» de arriba o en la bienvenida.
(function () {
  const $ = (id) => document.getElementById(id);
  const q = (s) => document.querySelector(s);
  const bridge = window.desktop;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const go = (view) => { if (typeof showView === 'function') showView(view); };
  const visible = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && !el.closest('[hidden]');

  // Pasos: el(): qué iluminar · titulo / texto · toca: lo que hay que tocar (sin «toca», sale
  // «Siguiente») · practica: el toque no hace nada real (para no salir en vivo) · hecho(): se
  // avanza cuando esto se cumple (p. ej. al escribir) · antes(): preparar · despues(): al terminar.
  const TOURS = [
    {
      id: 'output', nombre: 'Mandar algo a una pantalla', desc: 'Output: elegir una pantalla y ponerle una escena.',
      pasos: [
        { el: () => q('#tabs [data-view="anuncios"]'), titulo: 'Output', texto: 'Aquí manejas lo que sale en cada TV o pantalla.', toca: 'Toca «Output» para entrar' },
        { el: () => q('#slotGrid .slot'), titulo: 'Tus salidas', texto: 'Cada cuadro es una pantalla conectada y muestra lo que tiene ahora.', toca: 'Toca la primera pantalla para elegirla' },
        { el: () => q('#slotGrid .slot.selected') || q('#slotGrid .slot'), titulo: 'Pantalla elegida', texto: 'Quedó marcada en azul: lo que toques ahora irá a esa pantalla.' },
        { el: () => q('#sceneStrip [data-scene="lyrics"]'), titulo: 'Escenas', texto: 'Son lo que puedes mandar: temporizador, letra, fondo, negro…', toca: 'Toca «Letra con fondo»', practica: true },
        { el: () => q('#slotGrid .slot.selected') || q('#slotGrid .slot'), titulo: 'Así se manda', texto: 'La pantalla mostraría la letra con fondo. Siempre es igual: primero la pantalla, luego la escena. (En el recorrido no se manda nada a las TV.)' },
        { el: () => $('stopBtn'), titulo: 'Quitar señal', texto: 'El cuadro rojo deja la pantalla elegida sin nada (también con Ctrl + 0).' },
        { el: () => $('presetBtns'), titulo: 'Botones de Output', texto: 'Prédica, Alabanza y los que agregues con ＋: con un toque ponen cada pantalla como la necesitas. El ⚙ elige qué recibe cada una (escenas, fuentes o archivos), su nombre y color, o lo borra.' },
        { el: () => q('.dock-fuentes'), titulo: 'Fuentes', texto: 'Tus cámaras, el ATEM, PowerPoint y lo que agregues con «+ Agregar» (capturas, audio, páginas web). Se mandan igual que una escena.' },
        { el: () => q('.dock-src'), titulo: 'Archivos', texto: 'Las imágenes, videos y audios que subas. Un clic lo elige (el video se ve en su recuadro); doble clic lo manda a las salidas marcadas.' },
      ],
    },
    {
      id: 'video', nombre: 'Enviar un video', desc: 'Output: un video de Archivos o de YouTube (Video Web) a las pantallas.',
      pasos: [
        { el: () => q('#tabs [data-view="anuncios"]'), titulo: 'Output', texto: 'Los videos se mandan desde aquí: los tuyos (Archivos) o uno de YouTube (Video Web).', toca: 'Toca «Output» para entrar' },
        { el: () => q('.dock-src'), titulo: 'Archivos', texto: 'Aquí están tus imágenes, videos y audios. Para subir un video, arrástralo desde una carpeta de la PC y suéltalo aquí. Si no es compatible (MOV, 4K…), MeDios lo convierte solo.' },
        { el: () => videoArchivo(), titulo: 'Un video', texto: 'Los videos llevan ▶ y su duración.', toca: 'Toca el video para elegirlo' },
        { el: () => videoArchivo(), titulo: 'Elegido', texto: 'Quedó marcado y se reproduce en su recuadro, sin sonido, solo para que lo veas. Todavía no sale en las pantallas.' },
        { el: () => $('fileDests'), titulo: '¿A qué pantallas va?', texto: 'Marca aquí las salidas que recibirán el video. Las que no marques no cambian.' },
        { el: () => q('.dock-ctl .opts'), titulo: 'Cómo se ve', texto: '«Encajar» lo muestra completo; «Llenar» ocupa toda la pantalla (puede recortar las orillas). «Repetir» lo vuelve a empezar al terminar.' },
        { el: () => videoArchivo(), titulo: 'Enviarlo', texto: 'Doble clic en el video (o Enter con él elegido) y sale en las pantallas marcadas, con su sonido por la salida de audio elegida.' },
        { el: () => $('airBar'), titulo: 'Video al aire', texto: 'Mientras está en las pantallas, aquí lo pausas (Espacio), lo regresas al inicio, lo mueves 10 segundos o con la barra, y ves cuánto le falta.' },
        { el: () => $('quitarBtn'), titulo: 'Quitarlo', texto: '«Quitar archivo de las pantallas» (Ctrl + Q) las devuelve a lo que tenían antes del video.' },
        { el: () => $('webVidBtn'), titulo: 'Video Web', texto: 'Para un video de YouTube, sin descargarlo.', toca: 'Toca «Video Web»' },
        { el: () => q('#webVidModal .wi-row'), titulo: 'Pega el enlace', texto: 'En YouTube toca «Compartir › Copiar» y pega el enlace aquí; luego «Cargar».' },
        { el: () => $('wvBox'), titulo: 'Vista previa', texto: 'Aquí se ve el video sin sonido. Antes de enviarlo, MeDios lo deja cargando para que no se corte.' },
        { el: () => $('wvSend'), titulo: 'Enviar a las pantallas', texto: 'Con el video cargado, «Enviar a…» lo manda a las salidas elegidas: llega en pausa, mostrando su portada.' },
        { el: () => (visible($('wvCtrl')) ? $('wvCtrl') : $('wvBox')), titulo: 'Manejarlo en vivo', texto: 'Ya enviado, los controles bajo el video lo manejan en todas las pantallas a la vez: ▶ lo empieza; pausar, ⟲ 10 / 10 ⟳ y la barra también se aplican a todas. «CC» pone subtítulos y «Quitar de las pantallas» lo retira. (En el recorrido no se mandó nada a las TV.)', despues: () => { const m = $('webVidModal'); if (m) m.classList.remove('open'); } },
      ],
    },
    {
      id: 'letras', nombre: 'Poner la letra de un canto', desc: 'Letras de cantos: elegir un canto y pasar sus diapositivas.',
      pasos: [
        { el: () => q('#tabs [data-view="cantos"]'), titulo: 'Letras de cantos', texto: 'Aquí están los cantos del servicio y toda la biblioteca.', toca: 'Toca «Letras de cantos»' },
        { el: () => $('libTabs'), titulo: 'Servicio y Biblioteca', texto: 'Servicio: los cantos de hoy, en orden. Biblioteca: todos los cantos, por carpetas.' },
        { el: () => q('#songList .song-row'), titulo: 'Un canto', texto: 'Mantén el clic sobre un canto para moverlo de lugar.', toca: 'Toca el primer canto' },
        { el: () => $('slides'), titulo: 'Sus diapositivas', texto: 'Cada color es una parte del canto: verso, coro, puente…' },
        { el: () => q('#slides .slide'), titulo: 'Poner la letra', texto: 'Al tocar una diapositiva sale en las pantallas con letra.', toca: 'Toca la primera diapositiva', practica: true },
        { el: () => $('slides'), titulo: 'Pasar la letra', texto: 'Con → o la barra espaciadora pasas a la siguiente; en la última, pasa al siguiente canto del Servicio. Esc quita la letra. (En el recorrido no salió nada en vivo.)' },
      ],
    },
    {
      id: 'listas', nombre: 'Cargar la lista del día', desc: 'Traer al Servicio la lista que hicieron en la app.',
      pasos: [
        { antes: () => go('cantos'), el: () => $('openLists'), titulo: 'Listas por fecha', texto: 'Las listas que se hacen en la app «Listas de alabanza» llegan aquí solas.', toca: 'Toca «Listas»' },
        { el: () => $('calGrid'), titulo: 'Calendario', texto: 'Los días con un punto tienen lista: verde, enviada; naranja, en preparación.' },
        { el: () => $('calDetail'), titulo: 'La lista del día', texto: 'Los cantos en orden, con su tono y notas.' },
        { el: () => $('calLoad'), titulo: 'Cargar en el Servicio', texto: 'Pone esos cantos en el Servicio, listos para usar.', toca: 'Toca «Cargar en el Servicio»', practica: true },
        { el: () => $('calLoad'), titulo: 'Listo', texto: 'Así queda cargada la lista del día. (En el recorrido no se cambió tu Servicio.)', despues: () => { const m = $('listsModal'); if (m) m.classList.remove('open'); } },
      ],
    },
    {
      id: 'biblia', nombre: 'Buscar un versículo', desc: 'Biblia: buscar y poner un versículo.',
      pasos: [
        { el: () => q('#tabs [data-view="biblia"]'), titulo: 'Biblia', texto: 'Busca versículos y ponlos en las pantallas.', toca: 'Toca «Biblia»' },
        { antes: () => window.MDLupaBiblia && window.MDLupaBiblia(), el: () => $('bibBusca'), titulo: 'Buscar', texto: 'La lupa se abre para escribir. Entiende «juan 3 16», «jn 3:16», «primera de corintios 13» y también palabras, aunque no estén exactas.', toca: 'Escribe «juan 3 16» y presiona Enter', escribe: true, hecho: (p) => !!p._enter && !!versoBuscado() },
        { el: () => versoBuscado(), titulo: 'Lo encontró', texto: 'Con una cita abre el capítulo y marca el versículo; con palabras, salen primero los más parecidos.', toca: 'Toca el versículo', practica: true },
        { el: () => versoBuscado() || $('bibBusca'), titulo: 'Así se pone', texto: 'Al tocarlo sale en las pantallas con letra; con → pasas al siguiente versículo. (En el recorrido no salió nada en vivo.)' },
        { el: () => $('bibClear'), titulo: 'Quitar', texto: '«Quitar» (o Esc) lo quita de las pantallas.' },
      ],
    },
    {
      id: 'estudio', nombre: 'Armar una escena con 3 capas', desc: 'Estudio: agregar capas al Preview y pasarlo en vivo.',
      pasos: [
        { el: () => q('#tabs [data-view="timer"]'), titulo: 'Estudio', texto: 'Aquí armas lo que sale en las pantallas con «Estudio», por capas, como en OBS.', toca: 'Toca «Estudio»' },
        // Solo si el Preview tiene capas (si no, este paso se salta solo).
        { el: () => (document.querySelector('#lyList .ly-row') ? $('pvClear') : null), titulo: 'Empezar limpio', texto: 'Quita las capas que ya tiene el Preview (lo que está en vivo no cambia). Te pedirá confirmar: toca «Aceptar».', toca: 'Toca «Vaciar»' },
        { el: () => q('#tabletSources [data-tab="fondo"]'), titulo: 'Capa 1: el fondo', texto: 'Las fuentes se agregan como capas al Preview.', toca: 'Toca «Fondo»' },
        { el: () => $('pvScreen'), titulo: 'Primera capa', texto: 'El fondo ocupa toda la pantalla y va detrás de todo.' },
        { el: () => q('#tabletSources [data-tab="timer"]'), titulo: 'Capa 2: el temporizador', texto: 'Ahora el reloj, encima del fondo.', toca: 'Toca «Temporizador»' },
        { el: () => q('#tabletSources [data-tab="msg"]'), titulo: 'Capa 3: un mensaje', texto: 'Por último, un texto («Bienvenidos»).', toca: 'Toca «Mensaje»' },
        { el: () => $('pvScreen'), titulo: 'Tu escena', texto: 'Arrastra cada capa para moverla y usa sus esquinas para el tamaño. Las flechas del teclado la mueven fino.' },
        { el: () => $('lyList'), titulo: 'Capas del Preview', texto: 'Las 3 capas: la de arriba va adelante. El ojo la oculta y puedes arrastrarlas para cambiar el orden.' },
        { el: () => $('compScenes'), titulo: 'Escenas guardadas', texto: '«Guardar escena» la deja lista para usarla con un toque otro día.' },
        { el: () => $('takeBtn'), titulo: 'Pasar en vivo', texto: 'Manda el Preview a las pantallas que usan «Estudio» (Ctrl + Enter).', toca: 'Toca «Pasar en vivo»', practica: true },
        { el: () => $('takeBtn'), titulo: '¡Listo!', texto: 'Así se arma y se pasa una escena. (En el recorrido no se mandó nada a las TV; el Preview quedó armado para que practiques.)' },
      ],
    },
    {
      id: 'fondos', nombre: 'Fondos de la letra', desc: 'Elegir el fondo de la letra o subir el tuyo.',
      pasos: [
        { el: () => q('#tabs [data-view="cantos"]'), titulo: 'Letras de cantos', texto: 'Los fondos se eligen aquí.', toca: 'Toca «Letras de cantos»' },
        { antes: () => { const g = $('motionGrid'); if (g) g.scrollIntoView({ block: 'center' }); }, el: () => $('motionGrid'), titulo: 'Fondos', texto: 'Toca uno para usarlo; el cambio es con un fundido suave. La ✕ (al pasar el mouse) quita los que no uses.' },
        { el: () => q('#motionGrid [data-addbg]'), titulo: 'Tus fondos', texto: 'Sube fotos o videos tuyos (1920 × 1080). También puedes soltarlos aquí.' },
      ],
    },
    {
      id: 'editor', nombre: 'Vista Editor (moderadores)', desc: 'Personalizar MeDios y enviarlo a todas las computadoras.', solo: () => !!$('vistaSeg') && !$('vistaSeg').hidden,
      pasos: [
        { el: () => $('vistaSeg'), titulo: 'Operador y Editor', texto: 'Operador es la app de siempre. Editor sirve para personalizarla (solo moderadores).' },
        { el: () => q('#vistaSeg [data-vista="editor"]'), titulo: 'Vista Editor', texto: 'Se abre el panel para personalizar.', toca: 'Toca «Editor»' },
        { el: () => $('edPanel'), titulo: 'El panel', texto: 'Fondos, animación de inicio, atajos y colores. Toca el logo de arriba para cambiarlo; el lápiz ✎ aparece sobre cualquier botón o título.' },
        { el: () => $('edEnviar'), titulo: 'Enviar cambios', texto: 'Cuando termines, manda tu personalización a todas las computadoras con MeDios. Lo que está en vivo no se toca.' },
      ],
    },
  ];
  const disponibles = () => TOURS.filter((t) => !t.solo || t.solo());
  // El primer video de Archivos (el elegido, si hay uno).
  const videoArchivo = () => q('#fileGrid .file.sel video.thumb')?.closest('.file') || q('#fileGrid .file video.thumb')?.closest('.file');
  // Lo que dejó la búsqueda de la Biblia: el primer resultado, o el versículo marcado en el capítulo.
  const versoBuscado = () => (visible($('bibResults')) && q('#bibResults .bib-v')) || q('#bibText .bib-v.bib-sel');

  // ---------- Interfaz ----------
  const css = document.createElement('style');
  css.textContent = `
  .tr-spot { position: fixed; z-index: 10000; border-radius: 12px; pointer-events: none; box-shadow: 0 0 0 1.5px rgba(65,172,164,.85), 0 0 0 9999px rgba(0,0,0,.6); transition: left .4s cubic-bezier(.22,.61,.36,1), top .4s cubic-bezier(.22,.61,.36,1), width .4s cubic-bezier(.22,.61,.36,1), height .4s cubic-bezier(.22,.61,.36,1); }
  /* Lo que hay que tocar «respira» apenas: un halo leve y lento. */
  .tr-spot.act { animation: trPulse 2.8s ease-in-out infinite; }
  @keyframes trPulse { 50% { box-shadow: 0 0 0 1.5px rgba(65,172,164,.95), 0 0 0 4px rgba(65,172,164,.12), 0 0 0 9999px rgba(0,0,0,.6); } }
  @media (prefers-reduced-motion: reduce) { .tr-spot.act { animation: none; } }
  .tr-card { position: fixed; z-index: 10001; width: 290px; padding: 14px 16px; border-radius: 14px; background: #1f1f26; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 18px 50px rgba(0,0,0,.5); color: var(--text); transition: left .4s cubic-bezier(.22,.61,.36,1), top .4s cubic-bezier(.22,.61,.36,1); animation: trIn .3s ease both; }
  @keyframes trIn { from { opacity: 0; transform: translateY(6px); } }
  .tr-card small { color: #7fd1c7; font-size: 11px; }
  .tr-card h4 { margin: 2px 0 4px; font-size: 15px; }
  .tr-card p { margin: 0; color: var(--muted); font-size: 12.5px; line-height: 1.5; }
  .tr-hint { display: inline-flex; gap: 6px; align-items: center; margin-top: 10px; padding: 5px 9px; border-radius: 8px; background: rgba(65,172,164,.18); color: #9fe1d8; font-size: 12px; font-weight: 600; }
  .tr-foot { display: flex; align-items: center; gap: 6px; margin-top: 12px; }
  .tr-foot .sp { flex: 1; }
  .tr-skip { border: 0; background: none; color: var(--muted); font: 500 12px var(--font); cursor: pointer; padding: 0; }
  .tr-dots { display: flex; gap: 4px; margin-top: 10px; }
  .tr-dots i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,.2); }
  .tr-dots i.on { width: 14px; border-radius: 3px; background: #41aca4; }
  .tr-welcome { position: fixed; inset: 0; z-index: 10002; display: grid; place-items: center; background: rgba(0,0,0,.55); animation: trIn .3s ease both; }
  .tr-welcome > div { width: 340px; padding: 22px; border-radius: 16px; background: #1f1f26; border: 1px solid rgba(255,255,255,.12); text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,.5); }
  .tr-welcome h3 { margin: 10px 0 6px; font-size: 18px; }
  .tr-welcome p { margin: 0 0 16px; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .tr-welcome .ic { width: 48px; height: 48px; margin: 0 auto; border-radius: 50%; background: #41aca4; display: grid; place-items: center; }
  .tr-welcome .ic svg { width: 24px; height: 24px; color: #fff; }
  .tr-welcome .net-actions { justify-content: center; }
  .tr-list { display: grid; gap: 6px; }
  .tr-row { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 10px; background: rgba(255,255,255,.04); }
  .tr-row > div { flex: 1; min-width: 0; }
  .tr-row b { display: block; font-size: 13.5px; }
  .tr-row small { display: block; color: var(--muted); font-size: 11.5px; }
  .tr-row .ok { color: #30d158; font-size: 11px; font-weight: 700; }
  /* Ajustes: cada tarjeta se despliega o se pliega tocando su título */
  .set-card > .set-head { cursor: pointer; display: flex; align-items: center; gap: 8px; user-select: none; }
  .set-card > .set-head::after { content: "›"; margin-left: auto; color: var(--muted); font-size: 18px; line-height: 1; transition: transform .25s var(--ease); transform: rotate(90deg); }
  .set-card.plegada > .set-head::after { transform: none; }
  .set-card.plegada > :not(.set-head) { display: none !important; }
  .set-card.plegada { padding-bottom: 14px; }`;
  document.head.appendChild(css);

  const RUTA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>';
  const HECHOS_KEY = 'medios-recorridos-hechos';
  const hechos = () => { try { return JSON.parse(localStorage.getItem(HECHOS_KEY) || '[]'); } catch { return []; } };
  const marcarHecho = (id) => { const h = new Set(hechos()); h.add(id); try { localStorage.setItem(HECHOS_KEY, JSON.stringify([...h])); } catch { /* sin almacenamiento */ } renderAjustes(); };

  // ---------- Motor ----------
  let tour = null; // { def, i }
  let spot = null;
  let card = null;
  let tick = null;
  let busy = false;
  // Cada recorrido que empieza (o termina) cambia «gen»: lo que el anterior dejó pendiente (un paso
  // esperando a que aparezca algo, un avance programado) se descarta y no se mezcla con el nuevo.
  let gen = 0;
  const paso = () => tour && tour.def.pasos[tour.i];
  const actual = () => { const p = paso(); try { return p ? p.el() : null; } catch { return null; } };

  function empezar(id) {
    const def = TOURS.find((t) => t.id === id);
    if (!def) return;
    terminar(true);
    gen++;
    busy = false;
    document.querySelectorAll('.tr-welcome').forEach((w) => w.remove());
    document.querySelectorAll('.modal.open').forEach((m) => m.classList.remove('open'));
    tour = { def, i: 0 };
    document.body.classList.add('tour-on');
    spot = document.createElement('div'); spot.className = 'tr-spot';
    card = document.createElement('div'); card.className = 'tr-card';
    document.body.append(spot, card);
    mostrar();
    tick = setInterval(ubicar, 200);
  }
  function terminar(silencioso) {
    if (!tour) return;
    gen++;
    busy = false;
    const def = tour.def;
    const fin = tour.i >= def.pasos.length - 1;
    const p = paso();
    if (p && p.despues) try { p.despues(); } catch { /* nada */ }
    clearInterval(tick);
    spot.remove(); card.remove();
    spot = card = null;
    tour = null;
    document.body.classList.remove('tour-on');
    if (fin && !silencioso) {
      marcarHecho(def.id);
      // Ofrece el siguiente recorrido que falte.
      const sig = disponibles().find((t) => t.id !== def.id && !hechos().includes(t.id));
      if (sig) bienvenida('¿Seguimos?', `Terminaste «${def.nombre}». El siguiente es «${sig.nombre}»: ${sig.desc}`, sig.id, `Empezar «${sig.nombre}»`, 'Ahora no');
      else if (window.toast) window.toast('Recorrido terminado');
    }
  }
  async function mostrar() {
    const g = gen;
    const p = paso();
    if (!p) { terminar(); return; }
    busy = true;
    p._enter = false;
    if (p.antes) try { p.antes(); } catch { /* nada */ }
    // Espera a que el elemento exista (una pestaña que se abre, una lista que se dibuja…).
    let el = null;
    for (let k = 0; k < 30 && tour && g === gen; k++) { el = actual(); if (visible(el)) break; await new Promise((r) => setTimeout(r, 100)); }
    if (!tour || g !== gen || paso() !== p) return; // otro recorrido u otro paso empezó mientras tanto
    if (!visible(el)) { // no está (p. ej. sin cantos): se salta este paso
      if (tour.i < tour.def.pasos.length - 1) { tour.i++; busy = false; mostrar(); } else terminar();
      return;
    }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const n = tour.def.pasos.length;
    card.innerHTML = `<small>${esc(tour.def.nombre)} · Paso ${tour.i + 1} de ${n}</small><h4>${esc(p.titulo)}</h4><p>${esc(p.texto)}</p>` +
      (p.toca ? `<span class="tr-hint">${esc(p.toca)}</span>` : '') +
      `<div class="tr-foot"><button type="button" class="tr-skip" data-tr="skip">Saltar</button><span class="sp"></span>` +
      (tour.i > 0 ? '<button type="button" class="mini" data-tr="prev">Anterior</button>' : '') +
      (p.toca ? '' : `<button type="button" class="btn" data-tr="next">${tour.i === n - 1 ? 'Terminar' : 'Siguiente'}</button>`) + '</div>' +
      `<div class="tr-dots">${tour.def.pasos.map((_, k) => `<i class="${k === tour.i ? 'on' : ''}"></i>`).join('')}</div>`;
    card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    spot.classList.toggle('act', !!p.toca);
    ubicar();
    if (p.escribe) setTimeout(() => { try { el.focus(); } catch { /* nada */ } }, 300);
    busy = false;
  }
  function ubicar() {
    if (!tour || !spot) return;
    const el = actual();
    if (!visible(el)) return;
    const r = el.getBoundingClientRect();
    const pad = 6;
    Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    const cw = card.offsetWidth || 290, ch = card.offsetHeight || 150;
    let x, y;
    if (r.bottom + 14 + ch < innerHeight) { y = r.bottom + 14; x = r.left; }
    else if (r.top - 14 - ch > 0) { y = r.top - 14 - ch; x = r.left; }
    else if (r.right + 14 + cw < innerWidth) { x = r.right + 14; y = r.top; }
    else { x = r.left - 14 - cw; y = r.top; }
    card.style.left = Math.max(10, Math.min(innerWidth - cw - 10, x)) + 'px';
    card.style.top = Math.max(10, Math.min(innerHeight - ch - 10, y)) + 'px';
    // Pasos que avanzan solos (p. ej. al escribir la búsqueda).
    const p = paso();
    if (p && p.hecho && !busy) { let ok = false; try { ok = p.hecho(p); } catch { ok = false; } if (ok) avanzar(); }
  }
  function avanzar(delay) {
    if (!tour || busy) return;
    busy = true;
    const g = gen;
    const desde = tour.i;
    setTimeout(() => {
      if (!tour || g !== gen || tour.i !== desde) return;
      if (tour.i >= tour.def.pasos.length - 1) { busy = false; terminar(); return; }
      tour.i++;
      busy = false;
      mostrar();
    }, delay == null ? 450 : delay);
  }

  // Mientras hay un recorrido: solo responde lo iluminado (y la tarjeta).
  const TIPOS = ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'dragstart'];
  for (const tipo of TIPOS) {
    window.addEventListener(tipo, (e) => {
      if (!tour) return;
      if (card && card.contains(e.target)) {
        if (tipo === 'click') {
          const b = e.target.closest('[data-tr]');
          if (b && b.dataset.tr === 'skip') terminar(true);
          else if (b && b.dataset.tr === 'prev' && !busy) { gen++; tour.i = Math.max(0, tour.i - 1); mostrar(); }
          else if (b && b.dataset.tr === 'next') avanzar(0);
        }
        return;
      }
      const p = paso();
      const el = actual();
      const dentro = p && p.toca && el && el.contains(e.target);
      if (!dentro) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (p.practica) { // no se hace de verdad (no sale nada en vivo)
        e.preventDefault(); e.stopImmediatePropagation();
        if (tipo === 'click') avanzar(150);
        return;
      }
      if (tipo === 'click' && !p.hecho) avanzar();
    }, true);
  }
  window.addEventListener('keydown', (e) => {
    if (!tour) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); terminar(true); return; }
    const p = paso();
    const el = actual();
    // Solo se escribe en el campo del paso (p. ej. la búsqueda de la Biblia).
    if (p && p.escribe && el && el.contains(e.target)) { if (e.key === 'Enter') p._enter = true; return; }
    if (e.key === 'Enter' && card && card.contains(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  // ---------- Bienvenida y lista ----------
  function bienvenida(titulo, texto, id, si, no) {
    const w = document.createElement('div');
    w.className = 'tr-welcome';
    w.innerHTML = `<div><div class="ic">${RUTA}</div><h3>${esc(titulo)}</h3><p>${esc(texto)}</p>` +
      `<div class="net-actions"><button class="btn" type="button" data-w="si">${esc(si)}</button><button class="btn ghost" type="button" data-w="no">${esc(no)}</button></div></div>`;
    document.body.appendChild(w);
    w.addEventListener('click', (e) => {
      const b = e.target.closest('[data-w]');
      if (!b && e.target !== w) return;
      w.remove();
      if (b && b.dataset.w === 'si') empezar(id);
    });
  }
  // Primera vez en esta computadora (la app del PC, no las vistas remotas): «¿Eres nuevo?».
  const VISTO_KEY = 'medios-bienvenida-vista';
  if (bridge && !document.body.classList.contains('solo-letras')) {
    let visto = true;
    try { visto = !!localStorage.getItem(VISTO_KEY); localStorage.setItem(VISTO_KEY, '1'); } catch { /* sin almacenamiento */ }
    // Espera a que termine la animación de inicio y a que no haya otra ventana abierta (Novedades…).
    const cuando = (fn) => { const t = setInterval(() => { if (!tour && !document.querySelector('.modal.open, .md-intro, .tr-welcome')) { clearInterval(t); fn(); } }, 700); };
    if (!visto) cuando(() => bienvenida('¿Eres nuevo en MeDios?', 'Te mostramos paso a paso dónde está cada cosa. Tú tocas y el recorrido te va explicando.', 'output', 'Ver el recorrido', 'Ya lo conozco'));
  }

  // Ajustes › Recorridos guiados
  function renderAjustes() {
    const box = $('tourList');
    if (!box) return;
    const h = hechos();
    box.innerHTML = disponibles().map((t) => `<div class="tr-row"><div><b>${esc(t.nombre)}</b><small>${esc(t.desc)}</small></div>${h.includes(t.id) ? '<span class="ok">✓ Visto</span>' : ''}<button class="mini" type="button" data-tour="${t.id}">${h.includes(t.id) ? 'Repetir' : 'Empezar'}</button></div>`).join('');
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-tour]');
    if (!b || tour) return;
    empezar(b.dataset.tour);
  });
  renderAjustes();
  setInterval(() => { if (!tour) renderAjustes(); }, 30000); // por si cambia la cuenta (recorrido de Editor)

  // ---------- Ajustes: cada tarjeta se despliega o se pliega ----------
  const PLEG_KEY = 'medios-ajustes-abiertas';
  let abiertas = [];
  try { abiertas = JSON.parse(localStorage.getItem(PLEG_KEY) || '[]'); } catch { abiertas = []; }
  document.querySelectorAll('.settings > .set-card').forEach((c, n) => {
    const head = c.firstElementChild;
    if (!head) return;
    head.classList.add('set-head');
    const key = c.id || (head.textContent || '').trim().slice(0, 40) || 'tarjeta' + n;
    c.classList.toggle('plegada', !abiertas.includes(key));
    head.addEventListener('click', (e) => {
      if (e.target.closest('button, input, select, a')) return; // botones dentro del título funcionan normal
      if (e.detail > 1) return;
      const cerrar = !c.classList.contains('plegada');
      c.classList.toggle('plegada', cerrar);
      abiertas = abiertas.filter((k) => k !== key);
      if (!cerrar) abiertas.push(key);
      try { localStorage.setItem(PLEG_KEY, JSON.stringify(abiertas)); } catch { /* sin almacenamiento */ }
    });
  });

  window.MeDiosTour = { empezar, estado: () => (tour ? { id: tour.def.id, paso: tour.i, el: actual() } : null), bienvenida: () => bienvenida('¿Eres nuevo en MeDios?', 'Te mostramos paso a paso dónde está cada cosa. Tú tocas y el recorrido te va explicando.', 'output', 'Ver el recorrido', 'Ya lo conozco') };
}());
