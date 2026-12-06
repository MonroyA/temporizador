// ⚙ Ajustes › «Mapa de conexiones»: el mapa de la cabina (MeDios, Samsung y Sony, ATEM, PC Laptop,
// consola, switch…). Solo es el dibujo: no revisa si algo está conectado; todas las líneas van con flujo.
(() => {
  const box = document.getElementById('mapaVivo');
  if (!box) return;
  const $ = (id) => document.getElementById(id);

  // ---- Dibujo (mismas posiciones que el mapa de la presentación) ----
  // Cada línea: id, tipo de cable, recorrido, etiqueta [x, y, texto, ancla].
  const LINEAS = [
    { id: 'monitor', t: 'hdmi', d: ['M430 140V80H244'], lb: [[330, 70, 'HDMI']] },
    { id: 'samsung', t: 'hdmi', d: ['M380 230H300V180H244'], lb: [[342, 220, 'HDMI']] },
    { id: 'sony', t: 'hdmi', d: ['M380 230H300V280H244'] },
    { id: 'bdmi', t: 'hdmi', d: ['M680 268H856'], lb: [[768, 258, 'HDMI · Pantalla BDMI']] },
    { id: 'usb', t: 'usb', d: ['M860 196H684'], lb: [[770, 186, 'USB-C · imagen del ATEM']] },
    { id: 'camaras', t: 'hdmi', d: ['M950 84V136', 'M1070 84V136'], lb: [[1010, 116, 'HDMI']] },
    { id: 'pchdmi', t: 'new', d: ['M160 550V705H1190V298H1166'], lb: [[675, 694, 'HDMI · 2º arte: lo elige MeDios en «Enviar a» y llega por la red']] },
    { id: 'red', t: 'net', d: ['M500 456V330'], ambos: true, lb: [[488, 398, 'Ethernet', 'end']] },
    { id: 'pcred', t: 'net', d: ['M280 490H396'], ambos: true, lb: [[338, 480, 'Ethernet']] },
    { id: 'router', t: 'net', d: ['M500 606V520'], ambos: true, lb: [[512, 568, 'Ethernet · internet', 'start']] },
    { id: 'audio', t: 'aud', d: ['M680 312H760V560H856'], lb: [[772, 420, 'Audio 3.5 mm', 'start'], [772, 436, '(solo MeDios)', 'start']] },
    { id: 'mezcla', t: 'aud', d: ['M860 592H700V434'], lb: [[690, 512, 'Mezcla de', 'end'], [690, 528, 'la consola', 'end'], [690, 544, 'cable XLR', 'end']] },
    { id: 'interfaz', t: 'usb', d: ['M640 380V334'], lb: [[652, 362, 'USB-C', 'start']] },
  ];
  const TIPOS = ['hdmi', 'net', 'usb', 'aud', 'new'];
  const dev = (x, y, w, h, t, s, extra = '') => `<rect class="mv-dev${extra}" x="${x}" y="${y}" width="${w}" height="${h}" rx="14"/>`
    + `<text class="mv-dt" x="${x + w / 2}" y="${y + (s ? h / 2 - 3 : h / 2 + 5)}">${t}</text>${s ? `<text class="mv-ds" x="${x + w / 2}" y="${y + h / 2 + 16}">${s}</text>` : ''}`;
  box.innerHTML = `<svg viewBox="0 0 1220 730" role="img" aria-label="Mapa de conexiones">
    <defs>${TIPOS.map((t) => `<marker id="mv-a-${t}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="${t === 'new' ? 4 : 5}" markerHeight="${t === 'new' ? 4 : 5}" orient="auto-start-reverse"><path class="mv-ah-${t}" d="M0 0L10 5L0 10z"/></marker>`).join('')}</defs>
    ${LINEAS.map((l) => `<g class="mv-ln" data-l="${l.id}" data-t="${l.t}">${l.d.map((d) => `<path class="mv-cab" d="${d}" marker-end="url(#mv-a-${l.t})"${l.ambos ? ` marker-start="url(#mv-a-${l.t})"` : ''}/><path class="mv-flow" d="${d}"/>`).join('')}${(l.lb || []).map(([x, y, t, a]) => `<text class="mv-lb" x="${x}" y="${y}" text-anchor="${a || 'middle'}">${t}</text>`).join('')}</g>`).join('')}
    <circle class="mv-nudo" cx="300" cy="230" r="5.5"/>
    ${dev(40, 50, 200, 60, 'Monitor principal', 'donde se maneja MeDios')}
    <rect class="mv-dev" x="40" y="150" width="200" height="60" rx="14"/><text class="mv-dt" x="140" y="177">Samsung</text><text class="mv-ds" x="140" y="196">pantalla del templo</text>
    <rect class="mv-dev" x="40" y="250" width="200" height="60" rx="14"/><text class="mv-dt" x="140" y="277">Sony</text><text class="mv-ds" x="140" y="296">pantalla del templo</text>
    <text class="mv-lb mv-hdmi" x="140" y="235" text-anchor="middle">unidas: muestran lo mismo</text>
    <rect class="mv-dev mv-main" x="380" y="140" width="300" height="190" rx="18"/>
    <text class="mv-dt" x="530" y="176" style="font-size:20px">PC de MeDios</text><text class="mv-ds" x="530" y="198" id="mvVer">MeDios</text>
    <text class="mv-dl" x="404" y="236">• Letras, Biblia, videos, temporizador</text>
    <text class="mv-dl" x="404" y="260">• Decide qué sale en cada pantalla</text>
    <text class="mv-dl" x="404" y="284">• Recibe la imagen del ATEM</text>
    <text class="mv-dl" x="404" y="308">• OBS para la transmisión</text>
    ${dev(860, 20, 300, 64, 'Cámaras', 'salida HDMI')}
    <rect class="mv-dev" x="860" y="140" width="300" height="200" rx="18"/>
    <text class="mv-dt" x="1010" y="172" style="font-size:20px">ATEM Mini</text><text class="mv-ds" x="1010" y="193">mezclador de video · sin red</text>
    <circle class="mv-pin" cx="892" cy="232" r="12"/><text class="mv-pn" x="892" y="236">·</text><text class="mv-dl" x="914" y="236">Cámaras</text>
    <circle class="mv-pin" cx="892" cy="268" r="12"/><text class="mv-pn" x="892" y="272">6</text><text class="mv-dl" x="914" y="272">Pantalla BDMI · MeDios</text>
    <circle class="mv-pin mv-nuevo" cx="892" cy="298" r="12"/><text class="mv-pn" x="892" y="302">4</text><text class="mv-dl" x="914" y="302">PC Laptop · 2º arte</text>
    ${dev(400, 460, 200, 60, 'Switch de red', 'MeDios y PC Laptop')}
    ${dev(400, 610, 200, 60, 'Router Wi-Fi', 'internet')}
    ${dev(560, 380, 170, 54, 'Interfaz de audio', 'USB-C')}
    <rect class="mv-dev mv-nuevo" x="40" y="430" width="240" height="120" rx="18"/>
    <text class="mv-dt" x="160" y="462" style="font-size:19px">PC Laptop</text><text class="mv-ds" x="160" y="483">Letras remoto</text>
    <text class="mv-dl" x="60" y="512">• Maneja las letras</text><text class="mv-dl" x="60" y="534">• Su HDMI es salida de MeDios</text>
    ${dev(860, 520, 300, 100, 'Consola de audio', 'micrófonos e instrumentos')}
    <text class="mv-ds" x="1010" y="600">salida principal → bocinas</text>
  </svg>`;

  // Abajo a la derecha: ampliar el mapa a pantalla completa (Esc o el mismo botón para salir).
  const ICON_ABRIR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
  const ICON_CERRAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'mapa-full';
  box.appendChild(btn);
  const enGrande = () => document.fullscreenElement === box;
  const marcar = () => {
    const g = enGrande();
    btn.innerHTML = (g ? ICON_CERRAR : ICON_ABRIR) + '<span>' + (g ? 'Salir' : 'Pantalla completa') + '</span>';
    btn.title = g ? 'Salir de pantalla completa (Esc)' : 'Ver el mapa en pantalla completa';
  };
  btn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (enGrande()) document.exitFullscreen().catch(() => {});
    else box.requestFullscreen().catch(() => {});
  });
  document.addEventListener('fullscreenchange', marcar);
  marcar();

  if (window.NOVEDADES && window.NOVEDADES[0]) $('mvVer').textContent = 'MeDios ' + window.NOVEDADES[0].v;
})();
