// Ortografía de los «Apuntes»: revisa palabras en español, propone y decide qué se corrige solo.
// Corre aparte (Worker) para que escribir nunca se trabe. Sin internet: el diccionario va en ortografia-dic.js.
(() => {
  const ABC = 'abcdefghijklmnopqrstuvwxyzáéíóúüñ';
  const plano = (t) => t.replace(/[áéíóúü]/g, (c) => ({ á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' }[c]));

  // Errores muy comunes que se corrigen solos (lo demás lo decide el diccionario).
  const FIJAS = {
    q: 'que', xq: 'porque', pq: 'porque', porq: 'porque', tb: 'también', tmb: 'también', tmbn: 'también', dnd: 'donde', xa: 'para',
    porfavor: 'por favor', porfabor: 'por favor', atravez: 'a través', atraves: 'a través', aveces: 'a veces', abeces: 'a veces', enserio: 'en serio',
    osea: 'o sea', apesar: 'a pesar', derrepente: 'de repente', alomejor: 'a lo mejor', haver: 'haber', haiga: 'haya', nadien: 'nadie', tenia: 'tenía',
    hiba: 'iba', hiban: 'iban', aser: 'hacer', aserlo: 'hacerlo', acer: 'hacer', desir: 'decir', desidir: 'decidir',
    grasias: 'gracias', grasia: 'gracia', haci: 'así', asin: 'así', entonses: 'entonces', nesesario: 'necesario', nesesidad: 'necesidad', veses: 'veces', quizo: 'quiso', hizieron: 'hicieron',
    dios: 'Dios', cristo: 'Cristo', jesus: 'Jesús', 'jesús': 'Jesús', jesucristo: 'Jesucristo', jehova: 'Jehová', 'jehová': 'Jehová', biblia: 'Biblia',
  };
  // Palabras que el diccionario no trae y en la iglesia se usan a diario.
  const MAS = 'devocional devocionales evangelismo evangelístico evangelística discipular discipulando misionología ministerial ministeriales multimedia online web wifi app apps link links email chat PowerPoint YouTube Facebook Instagram WhatsApp Zoom Google Abba potrillo autocomplacencia';

  function crear({ aff, dic, frec, nombres }) {
    // dic: palabra → marcas; sufijos y prefijos guardados por su terminación
    const pal = new Map();
    for (const l of dic.split('\n')) { const i = l.indexOf('/'); const w = i < 0 ? l : l.slice(0, i); pal.set(w, (pal.get(w) || '') + (i < 0 ? '' : l.slice(i + 1))); }
    const suf = new Map(), pre = new Map();
    let largo = 0, largoP = 0;
    for (const l of aff.split('\n')) {
      const p = l.split(' ');
      if (p.length < 5) continue;
      const [pone, sigue] = p[3].split('/');
      const r = { f: p[1], quita: p[2] === '0' ? '' : p[2], sigue: sigue || '', si: p[4] === '.' ? null : p[4] };
      const pon = pone === '0' ? '' : pone;
      if (p[0] === 'SFX') { if (!suf.has(pon)) suf.set(pon, []); suf.get(pon).push(r); largo = Math.max(largo, pon.length); }
      else { if (!pre.has(pon)) pre.set(pon, []); pre.get(pon).push(r); largoP = Math.max(largoP, pon.length); }
    }
    const reglas = new Map();
    const cumple = (r, base, fin) => { if (!r.si) return true; const k = fin + r.si; let x = reglas.get(k); if (!x) reglas.set(k, x = new RegExp(fin ? r.si + '$' : '^' + r.si)); return x.test(base); };
    // ¿«w» sale del diccionario y admite TODAS las marcas pedidas?
    function tiene(w, marcas, nivel) {
      const d = pal.get(w);
      if (d !== undefined && [...marcas].every((m) => d.includes(m))) return true;
      if (nivel >= 2) return false;
      for (let n = Math.min(largo, w.length - 1); n >= 0; n--) {
        const rs = suf.get(n ? w.slice(-n) : '');
        if (!rs) continue;
        const raiz = n ? w.slice(0, -n) : w;
        for (const r of rs) {
          const base = raiz + r.quita;
          if (base.length < 2 || !cumple(r, base, '$')) continue;
          const faltan = [...marcas].filter((m) => !r.sigue.includes(m)).join('');
          // las marcas que no pone el sufijo las tiene que traer la palabra base (los prefijos)
          if (faltan && nivel > 0) continue;
          if (tiene(base, r.f + faltan, nivel + 1)) return true;
        }
      }
      return false;
    }
    function forma(w) {
      if (tiene(w, '', 0)) return true;
      for (let n = Math.min(largoP, w.length - 2); n > 0; n--) {
        const rs = pre.get(w.slice(0, n));
        if (rs) for (const r of rs) { const base = r.quita + w.slice(n); if (cumple(r, base, '') && tiene(base, r.f, 0)) return true; }
      }
      return false;
    }
    // Verbos con pronombres pegados («permítanme», «recordarles», «despojémonos») y adverbios en -mente
    function compuesta(w) {
      if (w.length > 8 && w.endsWith('mente')) return forma(w.slice(0, -5));
      for (let n = 2; n <= 6 && n < w.length - 2; n++) {
        const base = w.slice(0, -n), fin = w.slice(-n);
        if (!/^(se|me|te|nos|os)?(me|te|se|nos|os|lo|la|le|los|las|les)$/.test(fin)) continue;
        if (/[aei]r$/.test(base) && !/^(se|me|te|nos|os)(me|te|se|nos|lo|la|le|los|las|les)$/.test(fin)) { if (forma(base)) return true; continue; }
        const t = base.search(/[áéíóú]/);
        if (t < 0 || !/[aeiou]/.test(base.slice(t + 1))) continue; // la tilde va antes de la última sílaba
        const b = plano(base);
        if (forma(b) || forma(base) || (/mo$/.test(b) && fin.startsWith('nos') && forma(b + 's'))) return true;
      }
      return false;
    }
    const memo = new Map();
    const nom = new Set([...(nombres ? nombres.split(' ') : []), ...MAS.split(' ')]);
    const orden = new Map((frec ? frec.split(' ') : []).map((w, i) => [w, i]));
    const comunes = [...orden.keys()];
    const propias = new Set(); // las que agrega el usuario (en minúsculas)
    function valida(w) {
      if (propias.has(w.toLowerCase())) return true;
      let v = memo.get(w);
      if (v === undefined) {
        const m = w.toLowerCase(), t = m[0].toUpperCase() + m.slice(1);
        v = forma(w) || nom.has(w) || compuesta(m);
        if (!v && w !== m) v = forma(m) || nom.has(m) || (w === w.toUpperCase() && (forma(t) || nom.has(t)));
        if (memo.size > 60000) memo.clear();
        memo.set(w, v);
      }
      return v;
    }
    // Como estaba escrita: Mayúscula inicial o TODO en mayúsculas
    const vestir = (de, a) => (de.length > 1 && de === de.toUpperCase() ? a.toUpperCase() : de[0] !== de[0].toLowerCase() ? a[0].toUpperCase() + a.slice(1) : a);
    const buena = (w) => { if (valida(w)) return w; const t = w[0].toUpperCase() + w.slice(1); return nom.has(t) || pal.has(t) ? t : ''; };

    // La misma palabra con otras tildes (o ñ por n)
    function tildes(w) {
      const base = plano(w), out = new Set(), vocal = [];
      [...base].forEach((c, i) => { if ('aeiou'.includes(c)) vocal.push(i); });
      const pon = (b, i) => b.slice(0, i) + { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }[b[i]] + b.slice(i + 1);
      const bases = [base];
      [...base].forEach((c, i) => { if (c === 'n' && i) bases.push(base.slice(0, i) + 'ñ' + base.slice(i + 1)); });
      if (/g[u][ei]/.test(base)) bases.push(base.replace(/gu([ei])/, 'gü$1'));
      bases.forEach((b, k) => { if (b !== w) { const x = buena(b); if (x) out.add(x); } for (const i of vocal) { if (b[i] === 'ü') continue; const x = buena(pon(b, i)); if (x && x !== w) out.add(x); } if (k && out.size) return; });
      return [...out];
    }
    // A una letra de distancia. Peso: cuánto se parece al error (menor = más probable)
    function cerca(w) {
      const out = new Map();
      const mete = (x, peso) => { if (x === w || x.length < 2) return; const b = buena(x); if (b && !(out.get(b) <= peso)) out.set(b, peso); };
      const SUENA = ['bv', 'sc', 'sz', 'cz', 'gj', 'yi', 'ck', 'nm', 'qk'];
      for (let i = 0; i <= w.length; i++) {
        const a = w.slice(0, i), b = w.slice(i);
        if (b) mete(a + b.slice(1), b[0] === w[i - 1] || b[0] === 'h' ? 1 : 3);
        if (b.length > 1) mete(a + b[1] + b[0] + b.slice(2), 1);
        for (const c of ABC) {
          if (b) mete(a + c + b.slice(1), SUENA.some((s) => s.includes(c) && s.includes(b[0])) ? 1 : plano(c) === plano(b[0]) ? 0.5 : 3);
          mete(a + c + b, c === 'h' ? 1 : c === w[i - 1] || c === w[i] ? 2 : 2.5);
        }
      }
      return out;
    }
    function distancia(a, b, tope) {
      if (Math.abs(a.length - b.length) > tope) return 9;
      let p2 = [], p = [...Array(b.length + 1).keys()];
      for (let i = 1; i <= a.length; i++) {
        const f = [i]; let m = i;
        for (let j = 1; j <= b.length; j++) {
          f[j] = Math.min(p[j] + 1, f[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) f[j] = Math.min(f[j], p2[j - 2] + 1);
          m = Math.min(m, f[j]);
        }
        if (m > tope) return 9;
        p2 = p; p = f;
      }
      return p[b.length];
    }
    // Cómo suena: así «bendision», «corason» o «nesecitamos» encuentran la suya
    const suena = (w) => plano(w).replace(/h/g, '').replace(/v/g, 'b').replace(/z/g, 's').replace(/cc(?=[ei])|x/g, 's').replace(/c(?=[ei])/g, 's').replace(/qu(?=[ei])|k/g, 'c').replace(/g(?=[ei])/g, 'j').replace(/ll/g, 'y').replace(/(.)\1+/g, '$1');
    let porSonido = null;
    function iguales(w) {
      if (!porSonido) { porSonido = new Map(); for (const x of comunes) { const k = suena(x); if (!porSonido.has(k)) porSonido.set(k, []); porSonido.get(k).push(x); } }
      return (porSonido.get(suena(w)) || []).filter((x) => x !== w);
    }
    const puesto = (w) => { const i = orden.get(w); return i === undefined ? 4 : Math.min(3, i / 2500); };
    function proponer(palabra) {
      const w = palabra.toLowerCase(), pts = new Map();
      const mete = (x, n) => { if (x !== palabra && !(pts.get(x) <= n)) pts.set(x, n); };
      if (FIJAS[w]) mete(FIJAS[w], -9);
      tildes(w).forEach((x) => mete(x, -4 + puesto(x)));
      iguales(w).forEach((x) => mete(x, -2 + puesto(x)));
      cerca(w).forEach((peso, x) => mete(x, peso * 1.4 + puesto(x)));
      for (let i = 1; i < w.length; i++) { const a = w.slice(0, i), b = w.slice(i); if (orden.get(a) < 400 && orden.get(b) < 1500) mete(a + ' ' + b, 3.5); }
      if (pts.size < 4 && w.length > 4) { const q = plano(w); for (const x of comunes) if (x.length > 3 && distancia(q, plano(x), 2) <= 2) mete(x, 6 + puesto(x)); }
      return [...pts].sort((a, b) => a[1] - b[1]).slice(0, 5).map(([x]) => vestir(palabra, x));
    }
    // Lo que se corrige solo: únicamente cuando no hay duda. '' = no tocar.
    function sola(palabra) {
      const w = palabra.toLowerCase();
      if (propias.has(w)) return '';
      const fija = Object.prototype.hasOwnProperty.call(FIJAS, w) ? FIJAS[w] : '';
      if (fija && palabra !== w && (pal.has(palabra) || nom.has(palabra)) && fija === fija.toLowerCase()) return ''; // «Aser» es un nombre
      if (fija) return vestir(palabra, fija) === palabra ? '' : vestir(palabra, fija);
      if (w.length < 3 || valida(palabra)) return '';
      const t = tildes(w);
      if (t.length === 1) return vestir(palabra, t[0]);
      if (t.length > 1) { // «perdon…»: si solo una es de uso común, esa
        const c = t.filter((x) => orden.has(x));
        return c.length === 1 && orden.get(c[0]) < 4000 ? vestir(palabra, c[0]) : '';
      }
      // Una letra cambiada de lugar, repetida o que suena igual. Con mayúscula puede ser un nombre: no se toca.
      if (w.length < 4 && w !== 'qeu' && w !== 'uqe' && w !== 'qie') return '';
      if (palabra !== w) return '';
      const s = iguales(w);
      if (s.length === 1) return s[0];
      const todas = [...cerca(w)].filter(([x]) => orden.has(x)), l = todas.filter(([, p]) => p <= 1);
      return l.length === 1 && orden.get(l[0][0]) < 5000 ? l[0][0] : '';
    }
    return { valida, proponer, sola, propias, memo };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { crear }; return; }

  importScripts('ortografia-dic.js');
  const O = crear(self.ORTO);
  self.ORTO = null;
  self.onmessage = ({ data: m }) => {
    if (m.propias) { O.propias.clear(); m.propias.forEach((w) => O.propias.add(w)); return; }
    const r = { id: m.id };
    if (m.revisar) r.malas = m.revisar.filter((w) => !O.valida(w));
    if (m.sola) r.sola = O.sola(m.sola);
    if (m.proponer) r.lista = O.proponer(m.proponer);
    postMessage(r);
  };
  postMessage({ listo: true });
})();
