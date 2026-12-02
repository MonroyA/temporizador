// Novedades de MeDios: qué se agregó, mejoró o corrigió en cada versión.
// IMPORTANTE: cada vez que se publique una versión nueva, agregar aquí su nota ARRIBA de las demás
// (la más nueva primero). Después de actualizar, MeDios la muestra sola una vez; también se ve en
// Ajustes › Actualizaciones › «Ver novedades». El mismo texto va como nota de la versión en GitHub.
// tipo: 'nuevo' | 'mejora' | 'arreglo'
window.NOVEDADES = [
  {
    v: '1.2.27', fecha: '2026-12-02',
    items: [
      { tipo: 'mejora', t: 'Las correcciones se aplican durante la animación de inicio.' },
      { tipo: 'mejora', t: 'Imagen Web: suelta la imagen en cualquier parte de la ventana.' },
    ],
  },
  {
    v: '1.2.26', fecha: '2026-12-02',
    items: [
      { tipo: 'mejora', t: 'Cambiar el tamaño de las secciones de Output es más fluido.' },
    ],
  },
  {
    v: '1.2.25', fecha: '2026-12-02',
    items: [
      { tipo: 'nuevo', t: 'Las correcciones pequeñas llegan solas al abrir MeDios.' },
      { tipo: 'mejora', t: 'Las actualizaciones se instalan con «Actualizar» en Ajustes.' },
    ],
  },
  {
    v: '1.2.24', fecha: '2026-12-02',
    items: [
      { tipo: 'nuevo', t: 'Fuentes como en OBS: captura de pantalla, audio, cámara, multimedia, imagen y páginas web.' },
      { tipo: 'nuevo', t: 'Propiedades de cada fuente y mezclador de audio con ecualizador.' },
      { tipo: 'nuevo', t: 'Letras: tipografía, fondo por canto y autocorrector al agregar un canto.' },
      { tipo: 'mejora', t: 'Al quitar un video, se desvanece y el volumen baja poco a poco.' },
    ],
  },
  {
    v: '1.2.23', fecha: '2026-12-01',
    items: [
      { tipo: 'nuevo', t: 'App de control publicada: abre desde cualquier red, aunque MeDios esté cerrado.' },
    ],
  },
  {
    v: '1.2.22', fecha: '2026-11-30',
    items: [
      { tipo: 'nuevo', t: 'Videos desde el teléfono: tu lista, play, pausa y adelantar en todas las pantallas.' },
      { tipo: 'nuevo', t: 'Volumen y salida de audio desde el teléfono.' },
      { tipo: 'mejora', t: 'El control del teléfono con el estilo y el logo de MeDios.' },
    ],
  },
  {
    v: '1.2.21', fecha: '2026-11-26',
    items: [
      { tipo: 'nuevo', t: 'Videos de cualquier formato: al subir un video (en Fondos o en Output) que las pantallas no pueden reproducir bien, como MOV ProRes, 4K, HEVC/H.265, AVI o WMV (por ejemplo los de Envato), MeDios lo convierte solo a MP4 Full HD y muestra el avance. Los MP4 normales se suben tal cual.' },
      { tipo: 'mejora', t: 'Letras: las tarjetas del panel derecho (vista en vivo, Letra que sigue, Aviso «Sigue», Ajustes…) se ordenan arrastrándolas desde su título. El orden queda guardado en cada PC.' },
      { tipo: 'arreglo', t: 'Letras: con la columna angosta, las diapositivas ya no se aplastan; el texto se ve completo encima de la barra de su parte.' },
    ],
  },
  {
    v: '1.2.20', fecha: '2026-11-26',
    items: [
      { tipo: 'mejora', t: 'Video Web (beta): al enviarlo, las pantallas muestran la portada en pausa. La vista en vivo es el control principal: al darle ▶ ahí, el video empieza a la vez en todas las salidas; pausar o mover la barra también se aplica a todas.' },
      { tipo: 'arreglo', t: 'Video Web (beta): la imagen de las pantallas coincide con el audio. El reloj lo marca el reproductor que suena (la TV o la ventana de Video Web) y las demás pantallas se ajustan a él.' },
      { tipo: 'nuevo', t: 'Video Web (beta): botón «CC Subtítulos» para poner o quitar los subtítulos en la vista en vivo y en todas las pantallas a la vez (empiezan apagados).' },
      { tipo: 'arreglo', t: 'Video Web (beta): un título largo ya no se mete debajo de los botones.' },
    ],
  },
  {
    v: '1.2.19', fecha: '2026-11-26',
    items: [
      { tipo: 'nuevo', t: 'Output › «Video Web (beta)»: pega el enlace de un video de YouTube; una barra de carga lo prepara (la mitad o 90 s) para que no se corte, y luego lo envías a las pantallas (sin descargarlo). Todas van a la par, el sonido sale por una sola y por la salida de audio elegida (el jack hacia la consola), y la misma ventana queda como vista en vivo con los controles propios de YouTube: pausar, seguir o mover la barra cambia todas las pantallas. Los cuadritos de Output también lo muestran en movimiento.' },
      { tipo: 'nuevo', t: 'Output › «Marcar / ampliar la imagen» (y «Enviar y marcar» en Imagen Web, o el aviso «Editar» junto a Fuentes): amplía una parte de la imagen y muévete por ella sosteniendo el clic, elige cualquier marca para moverla, cambiarle el tamaño o el color (doble clic en un texto para cambiarlo), márcala con recuadros o círculos, dibuja a mano, usa un puntero rojo o escribe texto. Las pantallas lo muestran al momento, con movimientos suaves.' },
      { tipo: 'nuevo', t: 'Output › Controles › Audio › «Solo el audio de MeDios aquí»: en la salida elegida (por ejemplo el jack hacia la consola) se callan OBS y los demás programas. Ellos siguen sonando por sus otras salidas, y al apagarlo o cerrar MeDios vuelven a sonar ahí.' },
      { tipo: 'nuevo', t: 'Biblia: botón «Fondo» sobre la vista previa para ponerle al versículo el color de fondo que quieras (muestras o cualquier color). Con un fondo claro, la letra se pone oscura sola para que se lea.' },
      { tipo: 'nuevo', t: 'Letras: botón «Quitar letra» siempre a la vista debajo de la pantalla en vivo. Quita solo la letra: el fondo se queda y la TV no regresa a la presentación.' },
      { tipo: 'arreglo', t: 'Audio: con la «Referencia del audio» fija en una pantalla, el sonido ya no se pierde al quitar un archivo.' },
      { tipo: 'arreglo', t: 'Letras: Esc quita solo la letra; únicamente el «Quitar» de la Biblia devuelve la TV a la presentación de PowerPoint.' },
      { tipo: 'arreglo', t: 'Videos: el sonido sale tal como es (ya no se acelera ni frena para sincronizar, que deformaba los agudos). Ya no se congelan al cargar ni se quedan mudos por un error al iniciar. Todas las vistas previas de la app usan una sola copia del video y las que no se ven no gastan la PC; si un video no abre, queda anotado en el registro por qué.' },
    ],
  },
  {
    v: '1.2.18', fecha: '2026-11-21',
    items: [
      { tipo: 'arreglo', t: 'Biblia › «Quitar»: cada TV vuelve a la presentación de PowerPoint que tenía antes del versículo, también con varias TV y con escalas de pantalla distintas (por ejemplo la laptop al 150 %).' },
      { tipo: 'mejora', t: 'Lo que se envía a una TV siempre pasa adelante de la presentación.' },
      { tipo: 'mejora', t: 'El registro de MeDios anota cuándo cada TV vuelve a la presentación y qué ventana captura la fuente «PowerPoint», para encontrar más rápido cualquier falla.' },
    ],
  },
  {
    v: '1.2.17', fecha: '2026-11-21',
    items: [
      { tipo: 'nuevo', t: 'Biblia › «Enviar»: pone el versículo en las pantallas encima de la presentación de PowerPoint (Ctrl + Enter). Con ▾ eliges a qué salidas va, y se puede cambiar en vivo. «Quitar» (Esc o Ctrl + Q) regresa a la presentación. Entra y sale con un fundido suave.' },
      { tipo: 'nuevo', t: 'Buscador de la Biblia tipo Google: escribe un tema («versículos de fe», «ansiedad», «perdón», «qué dice la biblia sobre el matrimonio») y salen primero los pasajes más usados. Los versículos más conocidos aparecen arriba, y entiende números en palabras («juan tres dieciséis»). Temas de OpenBible.info.' },
      { tipo: 'nuevo', t: 'Letras de cantos: selecciona varias diapositivas con Shift + clic (rango) o Ctrl + clic, y asígnales la parte del canto (Coro, Verso 1, Puente…). Puedes agregar partes propias. Ctrl + C, X y V copian, cortan y pegan diapositivas; Ctrl + Z deshace.' },
      { tipo: 'mejora', t: 'Botones de Output: agrega los que quieras con ＋, ponles nombre y color, y elige para cada salida una escena, fuente o archivo en listas desplegables. Todos se pueden editar o borrar.' },
      { tipo: 'mejora', t: 'Audio de los videos: «Referencia del audio» en Automática toma el sonido de la pantalla que muestra el video, o elige una pantalla fija.' },
      { tipo: 'mejora', t: 'Control del temporizador (Estudio y QR): diseño más limpio y minimalista.' },
      { tipo: 'arreglo', t: 'Editor de botones: las listas ya se leen bien y la barra para cambiar el tamaño de las salidas ya no aparece encima.' },
      { tipo: 'mejora', t: 'La vista Editor queda apagada por ahora; se va a mejorar.' },
    ],
  },
  {
    v: '1.2.16', fecha: '2026-11-17',
    items: [
      { tipo: 'nuevo', t: 'Recorridos guiados: la primera vez MeDios pregunta «¿Eres nuevo?» y te lleva paso a paso. Tú tocas lo que te indica y te explica lo que aparece (Output, letras, la lista del día, la Biblia, el Estudio con 3 capas y los fondos). Nada sale en vivo mientras practicas. Se pueden repetir en Ajustes › Recorridos guiados.' },
      { tipo: 'mejora', t: 'Ajustes más ordenado: cada apartado se despliega o se pliega tocando su título (y se recuerda cómo lo dejaste).' },
    ],
  },
  {
    v: '1.2.15', fecha: '2026-11-16',
    items: [
      { tipo: 'nuevo', t: 'Vista Editor (solo con cuenta de moderador): arriba aparece «Operador | Editor». En Editor sale un panel para subir fondos, la animación de inicio y cambiar todos los atajos; el lápiz sobre cualquier botón o título le pone color, un icono o una imagen tuya y le cambia el nombre (también con doble clic sobre un título). Cada lugar dice qué medidas y formatos acepta.' },
      { tipo: 'nuevo', t: 'Logo propio: en la vista Editor toca el logo de arriba para cambiarlo. Se ve arriba en MeDios, al abrirlo y en las pantallas mientras el temporizador espera.' },
      { tipo: 'nuevo', t: 'Animación de inicio: sube un video (MP4 o WebM, 1920 × 1080, de 3 a 10 s) para que se vea al abrir MeDios.' },
      { tipo: 'nuevo', t: '«Enviar cambios»: lo que personalices en la vista Editor llega a todas las computadoras con MeDios (en un minuto, solo). Lo que está en vivo nunca se toca.' },
      { tipo: 'nuevo', t: 'Control del temporizador por internet: en Inicio enciende «Control por internet» y comparte el enlace (o el QR). Funciona desde cualquier internet, sin estar en la red de la iglesia. «Cambiar enlace» hace que el anterior deje de funcionar.' },
      { tipo: 'nuevo', t: 'Mis fondos: en Letras de cantos › Fondos toca «+ Subir fondo» (o suelta archivos ahí). Acepta fotos, videos, SVG, PDF y más; las fotos muy grandes se reducen solas para no cargar la computadora.' },
      { tipo: 'nuevo', t: 'Ordenar arrastrando: mantén el clic sobre un canto del Servicio (o una diapositiva) y suéltalo donde quieras.' },
      { tipo: 'nuevo', t: 'Botones Prédica y Alabanza (Output › ⚙): ahora puedes elegir PowerPoint, OBS o el ATEM Mini para cada salida; se detectan solos al conectarlos.' },
      { tipo: 'mejora', t: 'En la última diapositiva, «Siguiente» vuelve a pasar al siguiente canto del Servicio (y «Anterior» a la última del canto anterior).' },
      { tipo: 'mejora', t: 'Calendario de listas: el botón «Cargar en el Servicio» queda fijo abajo, siempre a la vista.' },
      { tipo: 'mejora', t: 'Iconos más sencillos: los emojis de MeDios ahora se ven de un solo color, minimalistas.' },
    ],
  },
  {
    v: '1.2.14', fecha: '2026-11-16',
    items: [
      { tipo: 'nuevo', t: 'Cinco fondos nuevos de adoración con profundidad: Velo de luz, Profundidad, Seda, Nebulosa y Mar de cristal (en Letras de cantos › Fondos › Adoración).' },
      { tipo: 'nuevo', t: 'Puedes quitar los fondos que no uses: pasa el mouse sobre un fondo y toca la ✕. Con «Recuperar fondos quitados» vuelven todos.' },
      { tipo: 'mejora', t: 'Al cambiar de fondo ya no se ve el corte: el fondo anterior se desvanece suavemente en el nuevo (fundido lento con un leve desenfoque).' },
    ],
  },
  {
    v: '1.2.13', fecha: '2026-11-16',
    items: [
      { tipo: 'nuevo', t: 'PowerPoint y MeDios en las mismas TV: al poner un versículo (o cualquier cosa) desde MeDios, MeDios se pone delante de la presentación; al tocar el PowerPoint (la Vista del moderador, un clic o el control remoto) la presentación vuelve adelante. Al quitar el versículo también vuelve la presentación.' },
      { tipo: 'mejora', t: 'Buscar en la Biblia aunque no se escriba exacto: entiende errores («jaun 3 16», «ebreos 11 1»), «primera de corintios», «san juan», libros sin número («corintios 13») y muestra «¿Buscabas…?». Con palabras salen primero los versículos más parecidos (también con las palabras de la Reina-Valera antigua: «Señor» encuentra «Jehová», «amor» encuentra «caridad»).' },
      { tipo: 'arreglo', t: 'Ya no aparece el aviso «¿Quieres volver a mostrar el temporizador en la tablet?».' },
    ],
  },
  {
    v: '1.2.12', fecha: '2026-11-14',
    items: [
      { tipo: 'mejora', t: 'La sección «Temporizador» ahora se llama «Estudio»: ahí se arman las escenas para tus salidas y se controla el temporizador.' },
      { tipo: 'mejora', t: 'Ya no hay conexión a la tablet: se quitaron su dirección, su QR y el doble clic «directo a la tablet». El control del temporizador desde el móvil sigue igual.' },
      { tipo: 'nuevo', t: 'Ordena arrastrando: en el Estudio (Fuentes, Escenas guardadas y Capas) y en Output › Fuentes (archivos y cámaras). Mantén el clic, muévela a donde quieras y suelta; se mueve con una animación suave.' },
      { tipo: 'arreglo', t: 'En el Estudio, la letra del Preview y del En vivo ya no se ve diminuta después de cambiar «Aviso Sigue» o «Letra que sigue» desde Letras de cantos.' },
    ],
  },
  {
    v: '1.2.11', fecha: '2026-11-14',
    items: [
      { tipo: 'nuevo', t: 'Engranaje ⚙ arriba a la derecha: ahí están todos los ajustes, ahora acomodados sin espacios vacíos. Se quitó «Duplicar pantalla».' },
      { tipo: 'mejora', t: 'Imagen Web: al pegar un enlace, la imagen se ve en grande al momento; «Limpiar» borra el enlace y la imagen.' },
      { tipo: 'nuevo', t: 'Atajos: Ctrl + Tab cambia de sección (Temporizador, Output, Letras de cantos, Biblia). En Letras de cantos, Ctrl + 1 Verso 1, Ctrl + 2 Pre-coro, Ctrl + 3 Coro, Ctrl + 4 Puente, Ctrl + 5 Final; para cambiar uno, en ⚙ › Atajos de teclado toca «Cambiar», presiona las teclas que quieras y «Guardar».' },
      { tipo: 'nuevo', t: 'El aviso «Sigue» se puede encender en cualquier pantalla, también en la Tablet. La lista muestra solo las pantallas que están recibiendo la letra.' },
      { tipo: 'mejora', t: 'La letra del canto queda siempre centrada; el aviso y la letra que sigue van debajo y se ajustan al espacio libre.' },
      { tipo: 'arreglo', t: 'En el Estudio la letra ya no se achica al cambiar de diapositiva, y la letra que sigue se ve igual que en las demás salidas.' },
    ],
  },
  {
    v: '1.2.10', fecha: '2026-11-13',
    items: [
      { tipo: 'nuevo', t: 'Aviso «Sigue» para la pantalla de retorno: en la última diapositiva de cada parte sale debajo de la letra «SIGUE CORO» y al lado la letra de esa parte. En las demás diapositivas, y al final del canto, no aparece.' },
      { tipo: 'nuevo', t: 'Se enciende o apaga por pantalla en Letras de cantos › Aviso «Sigue»: así sale solo en el retorno y no en la pantalla que ve la gente. Ahí mismo eliges su tamaño y color.' },
      { tipo: 'nuevo', t: '«Letra que sigue» también en el Estudio (letra + temporizador): un interruptor «Estudio» que vale en su Preview, su En vivo, la tablet y todas las pantallas con el Estudio. La letra actual no cambia de tamaño al aparecer el aviso o la letra que sigue.' },
      { tipo: 'mejora', t: 'En Letras de cantos, el panel «En vivo» tiene un menú para elegir qué salida ver ahí (Pantalla 1, el Estudio, Solo letra…).' },
      { tipo: 'mejora', t: '«Letra que sigue» y «Aviso «Sigue»» se pueden plegar y desplegar tocando su título.' },
      { tipo: 'arreglo', t: 'Las flechas del teclado ya no saltan a otro canto al llegar a la última (o primera) diapositiva: el siguiente canto se elige con el mouse.' },
    ],
  },
  {
    v: '1.2.9', fecha: '2026-11-13',
    items: [
      { tipo: 'nuevo', t: 'Novedades: después de cada actualización, MeDios te muestra qué se agregó o se corrigió (como esta ventana).' },
      { tipo: 'nuevo', t: 'Editor de canciones: si cierras el editor sin guardar (Cancelar, clic fuera o Esc), te pregunta antes de salir para que no pierdas lo que escribiste.' },
      { tipo: 'nuevo', t: 'Las carpetas de Letras llegan a la app del teléfono: ahí puedes filtrar los cantos por carpeta y buscar solo dentro de ella.' },
      { tipo: 'mejora', t: 'Cuando hoy hay una lista, la sección «Lista de hoy» se marca con el color del logo y late suave (con un destello al abrir Letras).' },
      { tipo: 'mejora', t: 'Al cargar una lista del calendario en el Servicio, el panel se ilumina y los cantos entran uno por uno.' },
    ],
  },
  {
    v: '1.2.8', fecha: '2026-11-13',
    items: [
      { tipo: 'nuevo', t: 'Unir salidas: pasa el cursor entre dos salidas en Output y toca 🔗 para que la de la derecha muestre lo mismo que la de la izquierda. Funciona con cualquier par de salidas vecinas.' },
      { tipo: 'nuevo', t: 'Controles: eliges a qué salidas van los archivos. Doble clic en un archivo lo manda ahí; «Quitar archivo de las pantallas» vuelve a como estaba.' },
      { tipo: 'mejora', t: 'Puedes cambiar el tamaño de las secciones de Output arrastrando las líneas entre ellas (doble clic: como venía).' },
      { tipo: 'mejora', t: 'Las escenas de Output salen en lista, solo con el nombre. El audio está dentro de Controles.' },
      { tipo: 'mejora', t: 'El águila del logo de arriba se queda quieta.' },
    ],
  },
  {
    v: '1.2.7', fecha: '2026-11-12',
    items: [
      { tipo: 'mejora', t: 'Estudio: Fuentes a la izquierda, Escenas guardadas al centro y Capas a la derecha.' },
    ],
  },
  {
    v: '1.2.6', fecha: '2026-11-12',
    items: [
      { tipo: 'arreglo', t: 'La señal de PowerPoint se detecta con PowerPoint en español («Presentación de PowerPoint»).' },
      { tipo: 'arreglo', t: 'El texto del Estudio ya no sale diminuto en las salidas.' },
      { tipo: 'arreglo', t: 'Quitar una salida agregada funciona bien y no cambia las demás.' },
      { tipo: 'mejora', t: 'Fuentes y Escenas guardadas en lista, solo con el nombre.' },
    ],
  },
];

// ¿a es más nueva que b? ('1.2.10' > '1.2.9')
window.versionMayor = (a, b) => {
  const pa = String(a || '0').split('.').map(Number), pb = String(b || '0').split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
};
