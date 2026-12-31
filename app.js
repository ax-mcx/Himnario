/* Himnario · Área de alabanza
   Sin servidor y sin cuentas. Los cantos se importan desde un archivo y se guardan solo en este teléfono. */
(function () {
  'use strict';

  /* ---------- versión para vientos: la misma app, con las notas del compendio en lugar de los acordes ---------- */
  var VI = window.APP_MODE === 'vientos', NS = window.APP_NS || '';
  // número de versión de la app; debe ser igual al de sw.js (cancionero-vNN) y sube con cada actualización
  var APP_VER = 45;
  // instrumento: las notas del compendio están escritas para sax alto (Mi♭); w = semitonos del sonido real a lo escrito; off = semitonos desde lo escrito para sax alto
  var VINST = { alto: { n: 'Sax alto', t: 'Mi♭', w: 9, off: 0 }, tenor: { n: 'Sax tenor', t: 'Si♭', w: 2, off: 5 }, soprano: { n: 'Sax soprano', t: 'Si♭', w: 2, off: 5 }, trompeta: { n: 'Trompeta', t: 'Si♭', w: 2, off: 5 }, flauta: { n: 'Flauta', t: 'Do', w: 0, off: 3 }, concierto: { n: 'Concierto', t: 'Do', w: 0, off: 3 } };
  var VINST_ORDER = ['alto', 'tenor', 'soprano', 'trompeta', 'flauta'];
  // instrumento que eligió la persona (compartido por las dos versiones): piano, guitarra y bajo abren los acordes; los vientos abren las notas en su tono
  var INSTR = {
    piano: { n: 'Piano o teclado', d: 'Acordes y cómo tocarlos', g: 'a' }, guitarra: { n: 'Guitarra', d: 'Letra con acordes', g: 'a' }, bajo: { n: 'Bajo', d: 'Letra con acordes', g: 'a' },
    alto: { n: 'Sax alto', d: 'Notas en Mi♭', g: 'v' }, tenor: { n: 'Sax tenor', d: 'Notas en Si♭', g: 'v' }, soprano: { n: 'Sax soprano', d: 'Notas en Si♭', g: 'v' }, trompeta: { n: 'Trompeta', d: 'Notas en Si♭', g: 'v' }, flauta: { n: 'Flauta', d: 'Notas en Do', g: 'v' },
    bateria: { n: 'Batería', d: 'Arma el ritmo de cada parte', g: 'a' },
    voz: { n: 'Voz', d: 'Solo la letra, sin acordes', g: 'a' }
  };
  var G0 = '', NOREDIR = false;
  try { G0 = localStorage.getItem('c_instr') || ''; NOREDIR = sessionStorage.getItem('c_noredir') === '1'; } catch (e) {}
  if (!INSTR[G0]) G0 = '';
  // quien ya eligió instrumento entra directo a su versión
  if (G0 && !NOREDIR && (INSTR[G0].g === 'v') !== VI) { location.replace(VI ? '../' : 'vientos/'); return; }

  /* ---------- almacenamiento local ---------- */
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(NS + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(NS + k); } catch (e) {} }
  };

  var state = {
    songs: [], byId: {}, total: 0,
    q: '', filter: '', kf: '', kq: '',       // filter: '' = aún no se pide ninguna lista; kf: raíz del tono ('' = todas; '7' = G); kq: '' | 'M' | 'm'
    theme: LS.get('theme', 'dark'),         // dark | light | auto
    notation: LS.get('notation', 'abc') === 'num' ? 'num' : 'abc',    // abc (cifrado americano C D E F) | num (1 4 5)
    size: LS.get('size', 17),
    semis: LS.get('semis', {}),             // id -> semitonos, SOLO de los cantos que están en la lista del domingo
    tmp: {}, tmpId: null,                   // tono que se mueve en el cancionero normal: no se guarda, se regresa al salir del canto
    list: LS.get('lista', []),              // ids de la lista del domingo
    sec: LS.get('lsec', {}),                // id -> 'A' (alabanza) | 'D' (adoración), si se cambió a mano
    hist: LS.get('lhist', []),              // listas anteriores
    ldate: LS.get('ldate', ''),             // fecha de la lista actual (AAAA-MM-DD)
    fit: LS.get('fit', true),               // ajustar el canto al ancho de la pantalla
    cinst: LS.get('cinst', ''),             // instrumento con el que se ve cómo tocar un acorde
    vstyle: LS.get('vstyle', 'basic'),      // estilo del acorde en piano: basic | pad | jazz
    roles: LS.get('lroles', {}),            // privilegios: quién toca qué
    inotes: LS.get('lnotes', {}),           // id -> nota del canto en la lista actual
    voz: LS.get('voz', {}),                 // id -> { h: semitonos para hombre, m: semitonos para mujer }
    bpm: LS.get('bpm', {}),                 // id -> tempo guardado
    metro: LS.get('metro', { bpm: 155, beats: 4 }),   // predeterminado: 155 (alabanza); 70 en los cantos de adoración
    pub: LS.get('pubcache', []),            // listas del equipo (listas.json)
    pres: null,                             // modo presentación de la lista
    cs: null, trOpen: {}, pg: [],
    res: LS.get('res', { idx: 0, minor: false }), ck: LS.get('ck', { k: 0, minor: false }), from: null,
    stage: false, wake: null, msg: '',
    inst: VINST[LS.get('inst', 'alto')] ? LS.get('inst', 'alto') : 'alto', rawDoc: null,   // vientos: instrumento elegido y los cantos tal como llegaron
    vox: [1, 2, 3].indexOf(LS.get('vox', 1)) >= 0 ? LS.get('vox', 1) : 1,                   // vientos: qué voz toco (1 = melodía, 2 = tercera arriba, 3 = quinta arriba)
    lsp: [0, 1, 2, 3].indexOf(LS.get('lsp', 0)) >= 0 ? LS.get('lsp', 0) : 0,               // separación entre letras de la letra (los acordes siguen sobre su sílaba)
    lgap: [0, 1, 2].indexOf(LS.get('lgap', 0)) >= 0 ? LS.get('lgap', 0) : 0,                // separación entre renglones
    vfix: LS.get('vfix', { all: {}, n: {} })                                              // vientos, 3.ª voz: all = canto con quinta justa en todas; n = nota por nota
  };
  /* apariencia: se guarda aparte (sin prefijo) para que armonía y vientos se vean igual en el mismo dispositivo */
  var AP = {
    get: function (k, d, ok) { try { var v = localStorage.getItem('ap_' + k); return v !== null && ok.indexOf(v) >= 0 ? v : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('ap_' + k, v); } catch (e) {} }
  };
  var TH_OK = ['dark', 'light', 'gray', 'auto'];
  var THEMES = [['dark', 'Nocturno'], ['light', 'Claro'], ['gray', 'Gris'], ['auto', 'Automático']];
  state.theme = AP.get('theme', TH_OK.indexOf(state.theme) >= 0 ? state.theme : 'dark', TH_OK);   // dark | light | gray | auto
  state.acc = AP.get('acc', '', ['', 'vino', 'azul']);                                  // acento opcional del libro de marca: '' | vino | azul
  state.ui = AP.get('ui', 'auto', ['auto', 's', 'm', 'l']);                             // tamaño de la interfaz: auto (compacta en tableta) | compacta | normal | amplia
  state.sfont = AP.get('sfont', 'sans', ['sans', 'serif']);                             // letra del canto: Arial | Georgia
  state.vmode = AP.get('vmode', 'auto', ['auto', '1', '2']);                            // en vivo en tableta: auto (doble página en horizontal) | una página | doble página
  state.bar = AP.get('bar', 'auto', ['auto', 'full', 'min']);                           // botones de abajo en un canto: auto (minimizados en el celular) | siempre a la vista | minimizados
  state.barOpen = false; state.miniH = 44;                                              // con los botones minimizados: ¿están abiertos ahora?
  state.side = AP.get('side', 'on', ['on', 'off']);                                     // panel de la izquierda (tableta en horizontal y compu)
  state.lz = +LS.get('lz', 1) || 1;                                                     // en vivo: cuánto más grande o más chica quiere la letra cada quien (1 = automática)
  state.vlet = LS.get('vlet', 'guia') === 'toda' ? 'toda' : 'guia';                     // vientos: letra como guía (primero las notas) o letra completa
  state.hdOpen = LS.get('hd', false) === true; state.hdLive = false;                     // encabezado del canto: ¿está abierto «Más»? (en vivo empieza siempre cerrado)
  function setAp(k, v) { state[k === 'tema' ? 'theme' : k] = v; AP.set(k === 'tema' ? 'theme' : k, v); }
  function isPerfectFix(k) { var f = state.vfix, id = String(k).split(':')[0]; return f.n[k] !== undefined ? !!f.n[k] : !!f.all[id]; }

  /* ---------- música ---------- */
  var SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SOL = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
  var DEG = ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7'];
  var FLAT_MAJ = [5, 10, 3, 8, 1, 6];       // F, Bb, Eb, Ab, Db, Gb

  function noteIdx(n) {
    var i = BASE[n.charAt(0)];
    if (n.length > 1) i += n.charAt(1) === '#' ? 1 : -1;
    return (i + 12) % 12;
  }
  function parseKey(str) {
    var m = /^([A-G][#b]?)(m(?!aj))?/.exec((str || '').trim());
    if (!m) return { idx: 0, minor: false };
    return { idx: noteIdx(m[1]), minor: !!m[2] };
  }
  function useFlats(idx, minor) {
    var maj = minor ? (idx + 3) % 12 : idx;
    return FLAT_MAJ.indexOf(maj) >= 0;
  }
  function acc(s) { return s.replace(/#/g, '♯').replace(/b/g, '♭'); }
  function spell(idx, flats) { return (flats ? FLAT : SHARP)[(idx + 120) % 12]; }

  // nombre de una nota en el modo elegido
  function nameNote(idx, ctx, orig) {
    if (ctx.mode === 'num') {
      var deg = (idx - ctx.major + 120) % 12;
      return DEG[deg];
    }
    // sin transponer se respeta la escritura original del Himnario (Eb se queda Eb)
    var n = (ctx.shift === 0 && orig) ? orig : spell(idx, ctx.flats);
    if (ctx.mode === 'solfa') return SOL[n.charAt(0)] + acc(n.slice(1));
    return acc(n);
  }

  /* vientos: 2.ª y 3.ª voz. Cada nota de la melodía se cambia por la tercera o la quinta de arriba DENTRO del tono del canto
     (escala mayor o menor natural): la tercera es de 3 o 4 semitonos según el grado, por eso no sirve sumar un número fijo. */
  var SC_MAJ = [0, 2, 4, 5, 7, 9, 11], SC_MIN = [0, 2, 3, 5, 7, 8, 10];
  // devuelve { pc, dim }: dim = la quinta de la escala sale disminuida (7.º grado de mayor, 2.º de menor); con perfect se cambia por la quinta justa
  function harmPc(pc, tonic, minor, steps, perfect) {
    var sc = minor ? SC_MIN : SC_MAJ, off = (pc - tonic + 120) % 12, d = sc.indexOf(off), r;
    if (d >= 0) {
      r = (tonic + sc[(d + steps) % 7]) % 12;                                    // nota de la escala: grado + 2 (tercera) o + 4 (quinta)
      if (steps === 4 && (r - pc + 12) % 12 === 6) return { pc: perfect ? (pc + 7) % 12 : r, dim: true };
      return { pc: r, dim: false };
    }
    if (steps === 4) return { pc: (pc + 7) % 12, dim: false };                   // nota fuera de la escala: quinta justa
    return { pc: sc.indexOf((off + 3) % 12) >= 0 ? (pc + 3) % 12 : (pc + 4) % 12, dim: false };   // tercera: la menor si cae en la escala, si no la mayor
  }
  // texto de notas (en letras, con # y b) -> la misma línea en la voz pedida; lo marcado {2} {3} ya es esa voz y no se toca.
  // key(i) da el nombre de cada nota para los ajustes a mano; isPerfect(key) dice si esa nota va con quinta justa. Regresa { t, dm } (dm: notas con quinta disminuida)
  function voiceText(raw, tonic, minor, flats, voice, key, isPerfect) {
    var dm = {};
    if (voice < 2) return { t: raw, dm: dm };
    var col = false;
    var t = raw.split(/(\s+)/).map(function (tk, i) {
      if (/^\{[23]\}$/.test(tk)) { col = true; return tk; }
      if (tk === '{/}') { col = false; return tk; }
      var m = /^(\(*)([A-G][#b]?)([^A-Za-z0-9\s]*)$/.exec(tk);
      if (!m || col) return tk;
      var k = key(i), h = harmPc(noteIdx(m[2]), tonic, minor, voice === 2 ? 2 : 4, isPerfect(k));
      if (h.dim) dm[i] = k;
      return m[1] + spell(h.pc, flats) + m[3];
    }).join('');
    return { t: t, dm: dm };
  }

  // acorde: raiz, sufijo, bajo -> texto transpuesto
  var CHORD = /(^|[\s(\-–*])([A-G](?:#|b)?)((?:maj|min|dim|aug|sus|add|m|M|\+|#|b|[0-9])*)(?:\/([A-G](?:#|b)?))?(?=$|[\s)\-–,.*\/_´'’…])/g;
  function tx(text, ctx) {
    text = text.replace(/(^|[\s(])Add(\d)(?=$|[\s)])/g, '$1Aadd$2');   // "Add2" del Himnario = A add2
    return text.replace(CHORD, function (all, pre, root, suf, bass) {
      var i = (noteIdx(root) + ctx.shift + 120) % 12;
      var sf = acc(suf);
      if (ctx.mode === 'num') sf = sf.replace(/[0-9]/g, function (d) { return '⁰¹²³⁴⁵⁶⁷⁸⁹'.charAt(+d); });   // 3⁷ y no "37"
      var out = pre + nameNote(i, ctx, root) + sf;
      if (bass) out += '/' + nameNote((noteIdx(bass) + ctx.shift + 120) % 12, ctx, bass);
      return out;
    });
  }
  function ctxFor(song, shift, mode) {
    var base = parseKey(VI && song.wr && song.wr.length ? song.wr[0] : song.tonos && song.tonos[0]);   // vientos: las notas se escriben según el instrumento
    var tonic = (base.idx + shift + 120) % 12;
    return mk(tonic, base.minor, shift, mode);
  }
  function mk(tonic, minor, shift, mode) {
    return { shift: shift, mode: mode, tonic: tonic, minor: minor, flats: useFlats(tonic, minor), major: minor ? (tonic + 3) % 12 : tonic };
  }
  function keyName(tonic, minor, ctx) {
    var c = { mode: ctx.mode === 'num' ? 'abc' : ctx.mode, flats: useFlats(tonic, minor) };
    return nameNote(tonic, c) + (minor ? 'm' : '');
  }

  /* ---------- utilidades ---------- */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function norm(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function sortKey(s) { return norm(s).replace(/^[^a-z0-9ñ]+/, ''); }   // el orden y las letras ignoran signos como ¿ o ¡
  function $(sel, el) { return (el || document).querySelector(sel); }
  function save() { LS.set('semis', state.semis); LS.set('lista', state.list); LS.set('theme', state.theme); LS.set('notation', state.notation); LS.set('size', state.size); LS.set('res', state.res); LS.set('ck', state.ck); LS.set('lsec', state.sec); LS.set('lhist', state.hist); LS.set('ldate', state.ldate); LS.set('fit', state.fit); LS.set('vstyle', state.vstyle); LS.set('lroles', state.roles); LS.set('lnotes', state.inotes); LS.set('voz', state.voz); LS.set('lsp', state.lsp); LS.set('lgap', state.lgap); LS.set('bpm', state.bpm); LS.set('metro', state.metro); }

  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  function proximoDomingo() {
    var d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
    return 'Domingo ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
  }

  /* ---------- cantos ---------- */
  // vientos: pasa las notas (escritas para sax alto) al instrumento elegido; se hace al cargar y al cambiar de instrumento
  function viKey(k, d) { var p = parseKey(k); return unacc(keyName((p.idx + d + 120) % 12, p.minor, { mode: 'abc' })); }
  function viSong(s) {
    var inst = VINST[state.inst] || VINST.alto, c = {}, k;
    for (k in s) c[k] = s[k];
    c.wr = (s.alto || []).map(function (a) { return viKey(a, inst.off); });   // tono escrito para este instrumento
    if (!inst.off || !c.wr.length) return c;
    var p = parseKey(c.wr[0]), ctx = mk(p.idx, p.minor, inst.off, 'abc');
    var t1 = function (x) { return unacc(tx(x, ctx)); };
    c.encabezado = (s.encabezado || []).map(t1);
    c.cuerpo = (s.cuerpo || []).map(function (b) {
      var n = {}, q; for (q in b) n[q] = b[q];
      if (b.k === 'line' && b.c) n.t = b.t.replace(/\[([^\]]*)\]/g, function (m, g) { return '[' + t1(g) + ']'; });
      else if ((b.k === 'label' || b.k === 'sub') && b.wk) n.wk = viKey(b.wk, inst.off);
      else if (b.k === 'note') n.v = t1(b.v);
      return n;
    });
    return c;
  }
  // vientos: algunos renglones del compendio traen notas escritas como si fueran letra («E B A G# A (G#A x6)») o pegadas («G#F#EF#», «Bx10»).
  // Aquí se reconocen y se marcan como notas: así se ven como notas y se pasan al tono de cada instrumento, igual que las demás
  function unglue(t) { return t.replace(/([A-G]#?)(?=[A-G](?![a-zé]))/g, '$1 ').replace(/([A-G]#?)(\(?x\d)/g, '$1 $2'); }
  function noteRuns(t, dentro) {
    t = t.replace(/[“”"]/g, '').replace(/(^|\s)´(?=[A-G](?![a-z]))/g, '$1');
    var tk = t.split(/(\s+)/), isN = function (w) { return /^[^\wáéíóúñÁÉÍÓÚÑ]*(?:[A-G]#?[^\wáéíóúñÁÉÍÓÚÑ]*_*)+(?:x\d+)?[^\wáéíóúñÁÉÍÓÚÑ]*$/.test(w); };
    var isJ = function (w) { return /^[^A-Za-zÁÉÍÓÚÑáéíóúñ]*$/.test(w) && !/ª/.test(w) || /^\(?x\d+\)?$/.test(w); }, out = '', i = 0, found = false;
    while (i < tk.length) {
      if (!isN(tk[i])) { out += tk[i++]; continue; }
      var j = i, last = i, cnt = 0, sh = false;
      while (j < tk.length && (isN(tk[j]) || isJ(tk[j]))) { if (isN(tk[j])) { last = j; cnt += (tk[j].match(/[A-G]/g) || []).length; if (/#/.test(tk[j])) sh = true; } j++; }
      var rest = tk.slice(0, i).concat(tk.slice(last + 1)).join(''), solo = !dentro && isJ(rest);
      if (solo) return '[' + unglue(t) + ']';                                  // todo el renglón son notas
      if (cnt >= 3 || (cnt >= 2 && sh)) { out += '[' + unglue(tk.slice(i, last + 1).join('')) + ']'; found = true; }
      else out += tk.slice(i, last + 1).join('');
      i = last + 1;
    }
    return found ? out : '';
  }
  function viNotes(s) {
    var c = {}, k; for (k in s) c[k] = s[k];
    c.cuerpo = (s.cuerpo || []).map(function (b) {
      if (b.k !== 'line') return b;
      var t = b.c ? b.t.split(/(\[[^\]]*\])/).map(function (g) { return g.charAt(0) === '[' ? unglue(g) : noteRuns(g, true) || g; }).join('') : noteRuns(b.t);
      if (!t || (b.c && t === b.t)) return b;
      var n = {}, q; for (q in b) n[q] = b[q]; n.c = true; n.t = t; return n;
    });
    return c;
  }
  function setSongs(doc) {
    state.rawDoc = doc;
    var arr = (doc && doc.cantos) || [];
    if (VI) arr = arr.map(viNotes).map(viSong);
    // "Em, Fm, Gm" o "Gm – Am" vienen en un solo texto: se separan para que cada tono cuente
    arr.forEach(function (s) {
      var out = [];
      (s.tonos || []).forEach(function (t) { String(t).split(/\s*[,;–—]\s*|\s+-\s+/).forEach(function (p) { if (p.trim()) out.push(p.trim()); }); });
      s.tonos = out;
    });
    var col = window.Intl && Intl.Collator ? new Intl.Collator('es') : null;      // un solo comparador: es mucho más rápido en el celular que localeCompare en cada vuelta
    state.songs = arr.map(function (s) { return [sortKey(s.titulo), s]; }).sort(function (a, b) { return col ? col.compare(a[0], b[0]) : a[0].localeCompare(b[0], 'es'); }).map(function (p) { return p[1]; });
    state.byId = {}; arr.forEach(function (s) { state.byId[s.id] = s; });
    state.total = arr.length;
  }
  function loadSongs() {
    var doc = LS.get('cantos', null);
    if (!doc && window.CANTOS_PRELOAD) doc = window.CANTOS_PRELOAD;   // solo para pruebas
    if (doc) setSongs(doc);
  }
  /* ---------- cantos cifrados: se abren con la contraseña del grupo y quedan guardados en el dispositivo ---------- */
  function b2u(b) { var s = atob(b), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function u2b(a) { var s = ''; for (var i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return btoa(s); }
  function normPass(p) { return String(p || '').trim().toLowerCase().replace(/\s+/g, '-'); }
  function hasCrypto() { return !!(window.crypto && crypto.subtle && window.TextEncoder); }
  function fetchPkg() { return fetch('cantos.cifrado.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('red'); return r.json(); }); }
  function decryptPkg(pkg, key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b2u(pkg.iv) }, key, b2u(pkg.data)).then(function (buf) { return JSON.parse(new TextDecoder().decode(buf)); }); }
  function installDoc(doc, pkg, rawKey) {
    if (!LS.set('cantos', doc)) throw new Error('espacio');
    LS.set('ckey', { k: rawKey, gen: pkg.gen }); setSongs(doc);
  }
  function unlock(pass) {
    if (!hasCrypto()) { state.msg = 'Este navegador no puede abrir los cantos protegidos. Abre el enlace en Safari.'; render(); return; }
    state.msg = 'Abriendo los cantos…'; render();
    fetchPkg().then(function (pkg) {
      return crypto.subtle.importKey('raw', new TextEncoder().encode(normPass(pass)), 'PBKDF2', false, ['deriveKey']).then(function (km) {
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b2u(pkg.salt), iterations: pkg.iter, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
      }).then(function (key) {
        return decryptPkg(pkg, key).then(function (doc) {
          return crypto.subtle.exportKey('raw', key).then(function (raw) { installDoc(doc, pkg, u2b(new Uint8Array(raw))); try { localStorage.setItem('c_gpw', normPass(pass)); } catch (e) {} state.msg = 'Listo: ' + state.total + ' cantos guardados en este teléfono.'; render(); tryGoto(); });
        }, function () { try { localStorage.removeItem('c_gpw'); } catch (e) {} state.msg = 'La contraseña no es correcta. Revisa que esté igual a como te la mandaron.'; render(); });
      });
    }).catch(function (e) { try { console.error(e); } catch (x) {} state.msg = e && e.message === 'espacio' ? 'No hay espacio en el teléfono para guardar los cantos.' : 'No pude descargar los cantos. Revisa tu internet e inténtalo de nuevo.'; render(); });
  }
  // si el área publicó cantos nuevos, se bajan solos (con la llave que ya quedó guardada)
  function refreshCantos(verbose) {
    var ck = LS.get('ckey', null);
    if (!ck || !hasCrypto() || navigator.onLine === false) return;
    fetchPkg().then(function (pkg) {
      if (pkg.gen === ck.gen) return;
      return crypto.subtle.importKey('raw', b2u(ck.k), 'AES-GCM', false, ['decrypt']).then(function (key) { return decryptPkg(pkg, key); }).then(function (doc) {
        installDoc(doc, pkg, ck.k); toast('Cantos actualizados'); if (!$('.sheet-bg')) render();
      });
    }).catch(function () {});
  }

  /* ---------- tema, escenario ---------- */
  function applyTheme() {
    var t = state.theme, d = document.documentElement, gray = t === 'gray';
    if (t === 'auto') t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    if (gray) t = 'light';
    var set = function (k, v) { if (v) { if (d.getAttribute(k) !== v) d.setAttribute(k, v); } else if (d.hasAttribute(k)) d.removeAttribute(k); };
    set('data-theme', t); set('data-paper', gray ? 'gray' : ''); set('data-acc', state.acc);
    set('data-ui', state.ui === 'auto' ? (window.innerWidth >= 700 ? 's' : 'm') : state.ui);
    set('data-sfont', state.sfont);
    var m = $('meta[name="theme-color"]'); if (m) m.setAttribute('content', gray ? '#f2f2f2' : t === 'light' ? '#ffffff' : '#111111');
  }
  function wakeOn() {
    try { if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (l) { state.wake = l; }, function () {}); } catch (e) {}
  }
  function wakeOff() { try { if (state.wake) { state.wake.release(); state.wake = null; } } catch (e) {} }
  document.addEventListener('visibilitychange', function () { if (state.stage && document.visibilityState === 'visible') wakeOn(); });

  /* ---------- recursos: acordes, escalas y modos; círculo de quintas ---------- */
  var LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], NAT = [0, 2, 4, 5, 7, 9, 11];
  var MAJ_NAME = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var MIN_NAME = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  function keyLabel(idx, minor) { return acc(minor ? MIN_NAME[idx] : MAJ_NAME[idx]) + (minor ? 'm' : ''); }
  /* vientos: el canto suena en concierto, pero cada instrumento lee y toca en otro tono (trompeta y sax tenor +2, sax alto +9).
     Las escalas, los modos y los acordes se muestran en el tono del instrumento; el audio sigue sonando en concierto. */
  function vW() { return VI ? (VINST[state.inst] || VINST.alto).w : 0; }
  function vIdx(idx) { return (idx + vW()) % 12; }
  function vRoot(root, minor) { var w = vW(); if (!w) return root; var i = (noteIdx(root) + w) % 12; return minor ? MIN_NAME[i] : MAJ_NAME[i]; }
  function vKey(idx, minor) { return keyLabel(vIdx(idx), minor); }
  function vBanner(idx, minor) {
    if (!VI) return '';
    var I = VINST[state.inst] || VINST.alto, w = vW();
    return '<p class="entl">' + (w ? 'El canto está en <b>' + esc(keyLabel(idx, minor)) + '</b> (suena en concierto). Para <b>' + esc(I.n) + '</b> se lee y se toca en <b>' + esc(keyLabel(vIdx(idx), minor)) + '</b>. Todo lo de abajo ya está en ese tono.' : 'El canto está en <b>' + esc(keyLabel(idx, minor)) + '</b>. Para ' + esc(I.n) + ' no se transpone nada.') +
      ' <button class="chip" data-act="inst">' + esc(I.n) + ' ⇄</button></p>';
  }
  // la nota de cada grado se escribe con la letra que le toca (Fa mayor lleva Si♭, no La♯)
  function spellDeg(root, deg, semis) {
    var rl = LET.indexOf(root.charAt(0)), ri = noteIdx(root);
    var li = (rl + deg - 1) % 7, target = (ri + semis) % 12, d = (target - NAT[li] + 12) % 12;
    return LET[li] + (d === 0 ? '' : d === 1 ? '#' : d === 2 ? '##' : d === 11 ? 'b' : d === 10 ? 'bb' : '');
  }
  function notesOf(root, defs) { return defs.map(function (d) { return spellDeg(root, d[0], d[1]); }); }
  function formula(defs) {
    var M = [0, 2, 4, 5, 7, 9, 11];
    return defs.map(function (d) { var diff = d[1] - M[d[0] - 1]; return (diff < 0 ? '♭' : diff > 0 ? '♯' : '') + d[0]; }).join(' ');
  }
  var D_MAJ = [[1, 0], [2, 2], [3, 4], [4, 5], [5, 7], [6, 9], [7, 11]];
  var D_PENT_MAJ = [[1, 0], [2, 2], [3, 4], [5, 7], [6, 9]];
  var D_PENT_MIN = [[1, 0], [3, 3], [4, 5], [5, 7], [7, 10]];
  var D_BLUES_MIN = [[1, 0], [3, 3], [4, 5], [5, 6], [5, 7], [7, 10]];
  var D_BLUES_MAJ = [[1, 0], [2, 2], [3, 3], [3, 4], [5, 7], [6, 9]];
  var D_HARM = [[1, 0], [2, 2], [3, 3], [4, 5], [5, 7], [6, 8], [7, 11]];
  var D_MEL = [[1, 0], [2, 2], [3, 3], [4, 5], [5, 7], [6, 9], [7, 11]];
  // modos, con "qué provoca" y temática tomados del plan de formación del área
  var MODES = [
    { n: 'Jónico', d: [[1, 0], [2, 2], [3, 4], [4, 5], [5, 7], [6, 9], [7, 11]], s: 'Alegre, claro y estable. Como llegar a casa.', b: 'Brillante', q: 'Estabilidad, alegría', t: 'Júbilo y celebración', u: 'Es la escala mayor. Sobre acordes mayores y maj7.' },
    { n: 'Dórico', d: [[1, 0], [2, 2], [3, 3], [4, 5], [5, 7], [6, 9], [7, 10]], s: 'Triste, pero con esperanza. Suave, cálido y un poco jazzero.', b: 'Medio oscuro', q: 'Menor con esperanza; cálido', t: 'Presencia y Espíritu Santo', u: 'Sobre acordes menores y m7.' },
    { n: 'Frigio', d: [[1, 0], [2, 1], [3, 3], [4, 5], [5, 7], [6, 8], [7, 10]], s: 'Oscuro, tenso y dramático. Suena a batalla o a música española.', b: 'Muy oscuro', q: 'Tensión, oscuridad, batalla', t: 'Guerra espiritual', u: 'Sobre acordes menores; la ♭2 da el color oscuro.' },
    { n: 'Lidio', d: [[1, 0], [2, 2], [3, 4], [4, 6], [5, 7], [6, 9], [7, 11]], s: 'Soñador y flotante; asombro, como mirar al cielo. El más luminoso.', b: 'Muy brillante', q: 'Asombro, amplitud', t: 'Adoración', u: 'Sobre acordes mayores y maj7; la ♯4 abre el sonido.' },
    { n: 'Mixolidio', d: [[1, 0], [2, 2], [3, 4], [4, 5], [5, 7], [6, 9], [7, 10]], s: 'Alegre con fuerza, relajado y triunfante. Suena a rock, gospel y celebración.', b: 'Brillante', q: 'Impulso, triunfo, declaración', t: 'Victoria y poder; Exaltación', u: 'Sobre acordes mayores con 7ª (7).' },
    { n: 'Eólico', d: [[1, 0], [2, 2], [3, 3], [4, 5], [5, 7], [6, 8], [7, 10]], s: 'Triste, serio e íntimo. La menor de siempre: recogimiento y entrega.', b: 'Oscuro', q: 'Solemnidad, intimidad', t: 'Arrepentimiento; Intimidad y entrega', u: 'Es la escala menor natural. Sobre el acorde menor del tono.' },
    { n: 'Locrio', d: [[1, 0], [2, 1], [3, 3], [4, 5], [5, 6], [6, 8], [7, 10]], s: 'Inquietante e inestable; no tiene dónde descansar. Casi no se usa.', b: 'El más oscuro', q: 'Inestable', t: '', u: 'Sobre m7♭5 o dim. Casi no se usa como tónica.' }
  ];
  var ROMAN_M = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'], ROMAN_m = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
  var TRI = ['', 'm', 'm', '', '', 'm', 'dim'], SEV = ['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5'];
  var MODE_BY_DEG = ['Jónico', 'Dórico', 'Frigio', 'Lidio', 'Mixolidio', 'Eólico', 'Locrio'];

  function relRoot(root, minor) { return minor ? spellDeg(root, 3, 3) : spellDeg(root, 6, 9); }
  function rootNameOf(rs) { return rs.minor ? MIN_NAME[rs.idx] : MAJ_NAME[rs.idx]; }
  // acordes de la tonalidad (triadas y con 7ª) y el modo de cada uno
  function diatonic(root, minor) {
    var majRoot = minor ? spellDeg(root, 3, 3) : root;
    var sc = notesOf(majRoot, D_MAJ), start = minor ? 5 : 0, rows = [];
    for (var k = 0; k < 7; k++) {
      var i = (start + k) % 7;
      rows.push({ roman: minor ? ROMAN_m[k] : ROMAN_M[k], num: (i + 1) + (TRI[i] === 'm' ? 'm' : TRI[i] === 'dim' ? '°' : ''), root: sc[i], tri: TRI[i], sev: SEV[i], mode: MODE_BY_DEG[i], notes: sc.slice(i).concat(sc.slice(0, i)) });
    }
    return rows;
  }
  function chordName(root, q) { return acc(root + q); }

  function scalesFor(root, minor) {
    var rel = relRoot(root, minor), out = [];
    if (!minor) {
      out.push({ n: 'Pentatónica mayor de ' + acc(root), root: root, d: D_PENT_MAJ, u: 'La más segura: casi nunca suena mal sobre los acordes del tono. Empieza por aquí.' });
      out.push({ n: 'Pentatónica menor de ' + acc(rel), root: rel, d: D_PENT_MIN, u: 'Mismas notas que la anterior, empezando en la relativa menor. Pasas de una a otra sin aprender notas nuevas.' });
      out.push({ n: 'Escala de blues de ' + acc(root), root: root, d: D_BLUES_MIN, u: 'Pentatónica menor más la ♭5. La ♭5 es nota de paso: no te quedes en ella.' });
      out.push({ n: 'Blues mayor de ' + acc(root), root: root, d: D_BLUES_MAJ, u: 'Pentatónica mayor más la ♭3 de paso. Suena más dulce y de celebración.' });
    } else {
      out.push({ n: 'Pentatónica menor de ' + acc(root), root: root, d: D_PENT_MIN, u: 'La más segura sobre el acorde menor del tono. Empieza por aquí.' });
      out.push({ n: 'Pentatónica mayor de ' + acc(rel), root: rel, d: D_PENT_MAJ, u: 'Mismas notas que la anterior, empezando en la relativa mayor.' });
      out.push({ n: 'Escala de blues de ' + acc(root), root: root, d: D_BLUES_MIN, u: 'Pentatónica menor más la ♭5. La ♭5 es nota de paso: no te quedes en ella.' });
      out.push({ n: 'Menor armónica de ' + acc(root), root: root, d: D_HARM, u: 'Tiene la 7ª mayor: da tensión hacia el acorde V mayor (por ejemplo, ' + acc(spellDeg(root, 5, 7)) + ' o ' + acc(spellDeg(root, 5, 7)) + '7).' });
      out.push({ n: 'Menor melódica de ' + acc(root), root: root, d: D_MEL, u: 'La menor con 6ª y 7ª mayores. Sirve para frases que suben.' });
    }
    var SIMP = { Fb: 'E', Cb: 'B', 'E#': 'F', 'B#': 'C' };
    return out.map(function (s) { s.notes = notesOf(s.root, s.d).map(function (n) { return /^Escala de blues/.test(s.n) ? (SIMP[n] || n) : n; }); s.f = formula(s.d); s.ri = noteIdx(s.root); s.semis = s.d.map(function (x) { return x[1]; }).concat([12]); return s; });
  }

  var actx = null;
  function playSeq(rootIdx, semis) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!actx) actx = new AC();
      if (actx.resume) actx.resume();
      var t0 = actx.currentTime + 0.05, step = 0.34;
      semis.forEach(function (s, i) {
        var m = 60 + rootIdx + s, f = 440 * Math.pow(2, (m - 69) / 12);
        var o = actx.createOscillator(), g = actx.createGain(), t = t0 + i * step;
        o.type = 'triangle'; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.28, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + step * 0.95);
        o.start(t); o.stop(t + step);
      });
    } catch (e) {}
  }

  function noteChips(notes) {
    return '<div class="nts">' + notes.map(function (n, i) { return '<span class="nt' + (i === 0 ? ' root' : '') + '">' + esc(acc(n)) + '</span>'; }).join('') + '</div>';
  }
  function playBtn(s) { return '<button class="play" data-play="' + s.semis.join(',') + '" data-root="' + ((s.ri - vW() + 120) % 12) + '" aria-label="Escuchar la escala">▶︎ Escuchar</button>'; }

  /* ---------- acordes en el piano, versión jazz y cambios de tono ---------- */
  function unacc(s) { return String(s).replace(/♯/g, '#').replace(/♭/g, 'b'); }
  var CHORD_TOK = /^[A-G](?:#|b)?(?:maj|min|dim|aug|sus|add|m|M|\+|#|b|°|Δ|[0-9()])*(?:\/[A-G](?:#|b)?)?$/;
  function isChordTok(t) { return CHORD_TOK.test(unacc(t)); }
  var BLACK_PC = [1, 3, 6, 8, 10];

  // lee un acorde (D, Dm7, G/B, Csus4, Fmaj9, A7(b9)...) y devuelve sus notas con su grado
  function parseChord(str) {
    var m = /^([A-G](?:#|b)?)([^\/]*)(?:\/([A-G](?:#|b)?))?$/.exec(unacc(str));
    if (!m) return null;
    var root = m[1], s = m[2], bass = m[3] || '';
    var s2 = s.replace(/add\d+/g, '');
    var minor = /^(?:min|m(?!aj)|-)/.test(s), dim = /dim|°/.test(s2);
    var sus2 = /sus2/.test(s2), sus4 = /sus(?!2)/.test(s2);
    var flat5 = dim || /b5/.test(s2), sharp5 = !flat5 && /aug|#5|\+/.test(s2);
    var big = /maj|M(?=[0-9])|Δ/.test(s2);
    var nm = /(13|11|9|7)/.exec(s2.replace(/[b#](?:5|9|11|13)/g, '')), num = nm ? nm[1] : '';
    var six = /(?:^|[^1])6/.test(s2) && num !== '13';
    var T = [], seen = {};
    function add(l, sm, d) { if (seen[l]) return; seen[l] = 1; T.push({ l: l, s: sm, d: d }); }
    add('1', 0, 1);
    if (sus2) add('2', 2, 2); else if (sus4) add('4', 5, 4); else if (minor || dim) add('♭3', 3, 3); else add('3', 4, 3);
    if (flat5) add('♭5', 6, 5); else if (sharp5) add('♯5', 8, 5); else add('5', 7, 5);
    var dim7 = dim && /7/.test(s2);
    if (dim7) add('♭♭7', 9, 7);
    else if (!dim && num && !(six && num === '9')) add(big ? '7' : '♭7', big ? 11 : 10, 7);
    if (six) add('6', 9, 6);
    if (num === '9' || num === '11' || num === '13' || (six && num === '9')) add('9', 14, 2);
    if (num === '11') add('11', 17, 4);
    if (num === '13') add('13', 21, 6);
    var a, re = /add(\d+)/g;
    while ((a = re.exec(s))) { var n = +a[1]; if (n === 9 || n === 2) add('9', 14, 2); else if (n === 11 || n === 4) add('11', 17, 4); else if (n === 6) add('6', 9, 6); }
    if (s2 === '2') add('9', 14, 2); else if (s2 === '4') add('11', 17, 4);
    var al, rg = /([b#])(9|11|13)/g;
    while ((al = rg.exec(s2))) {
      var up = al[1] === '#', q = al[2];
      if (q === '9') add(up ? '♯9' : '♭9', up ? 15 : 13, 2); else if (q === '11') add('♯11', 18, 4); else add('♭13', 20, 6);
    }
    T.sort(function (x, y) { return x.s - y.s; });
    var b7 = !!seen['♭7'];
    var kind = dim ? 'dim' : (flat5 && minor && b7) ? 'hdim' : (sharp5 && !minor) ? 'aug' : (sus2 || sus4) ? 'sus' : minor ? 'min' : b7 ? 'dom' : 'maj';
    return { raw: str, root: root, bass: bass, suf: s, tones: T, kind: kind, minor: minor, big: big, six: six, num: num };
  }
  function toneName(ch, t) { return spellDeg(ch.root, t.d, t.s % 12); }
  function toneOf(ch, pred) { return ch.tones.filter(pred)[0]; }

  // acorde -> versión con aire de jazz (7ª, 9ª, 13ª) según el lugar que ocupa en la tonalidad
  function jazzify(ch, k) {
    var r = ch.root, bass = ch.bass ? '/' + ch.bass : '', rootPc = noteIdx(r), scale = null, deg = null, out;
    if (k) { var iv = k.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]; scale = iv.map(function (i) { return (k.idx + i) % 12; }); deg = (rootPc - k.idx + 12) % 12; }
    function inKey(semis) { return !scale || scale.indexOf((rootPc + semis) % 12) >= 0; }
    if (ch.kind === 'maj') {
      if (ch.six) out = r + '6(9)';
      else if (k && !k.minor && deg === 7) out = r + '13';
      else if (k && k.minor && deg === 7) out = r + '7(♭9)';
      else if (k && !inKey(0) && (deg === 2 || deg === 4 || deg === 9 || deg === 11)) out = r + '9';
      else out = r + 'maj9';
    } else if (ch.kind === 'min') out = toneOf(ch, function (t) { return t.d === 2; }) ? r + ch.suf : r + 'm' + (inKey(2) ? '9' : '7');
    else if (ch.kind === 'dom') out = /[b#]\d/.test(ch.suf) ? r + ch.suf : r + (inKey(9) ? '13' : '9');
    else if (ch.kind === 'sus') out = /sus2/.test(ch.suf) ? r + ch.suf : r + '9sus4';
    else out = r + ch.suf;
    return out + bass;
  }

  // reparte las notas entre las dos manos. style: basic | pad | jazz
  function stackUp(ch, rootPc, tones) {
    var out = [], prev = null;
    tones.forEach(function (t) {
      var pc = (rootPc + t.s) % 12, m;
      if (prev === null) m = 60 + pc; else { var d = (pc - (prev % 12) + 12) % 12; if (d === 0) d = 12; m = prev + d; }
      out.push({ m: m, n: toneName(ch, t), l: t.l }); prev = m;
    });
    if (out.length && out[out.length - 1].m > 83) out.forEach(function (o) { o.m -= 12; });
    return out;
  }
  function voicing(ch, style, k) {
    var jname = '', base = ch;
    if (style === 'jazz') { jname = jazzify(ch, k); base = parseChord(jname) || ch; }
    var T = base.tones, rt = T[0], rpc = noteIdx(base.root);
    var fifth = toneOf(base, function (t) { return t.d === 5; }), sev = toneOf(base, function (t) { return t.d === 7; });
    var ninth = toneOf(base, function (t) { return t.d === 2 && t.s >= 13; }), thirteenth = toneOf(base, function (t) { return t.d === 6 && t.s >= 20; });
    var third = T[1], lhT, rhT;
    if (style === 'basic') { lhT = [rt, fifth || rt]; rhT = T.slice(); }
    else if (style === 'pad') {
      lhT = [rt, fifth || rt]; rhT = T.filter(function (t) { return t !== rt; });
      if (base.kind !== 'sus' && base.kind !== 'dim' && base.kind !== 'hdim' && !toneOf(base, function (t) { return t.d === 2; })) rhT.push({ l: '9', s: 14, d: 2 });
    } else {
      var plain = base.kind === 'dim' || base.kind === 'hdim' || base.kind === 'aug';
      lhT = plain ? [rt] : [rt, sev || fifth || rt];
      rhT = T.filter(function (t) { return t !== rt && t !== lhT[1]; });
      if (thirteenth && third) rhT = [third, thirteenth].concat(ninth ? [ninth] : []);
    }
    var bassIdx = base.bass ? noteIdx(base.bass) : rpc, slash = !!base.bass && bassIdx !== rpc;
    if (slash && rhT.indexOf(rt) < 0) rhT.unshift(rt);
    var first = 36 + bassIdx, lh = [{ m: first, n: slash ? base.bass : base.root }], t2 = lhT[1];
    if (t2 && t2 !== rt) { var pc2 = (rpc + t2.s) % 12; lh.push({ m: first + (((pc2 - bassIdx + 12) % 12) || 12), n: toneName(base, t2) }); }
    return { name: jname || ch.raw, base: base, lh: lh, rh: stackUp(base, rpc, rhT), tones: T.map(function (t) { return { n: toneName(base, t), l: t.l }; }), style: style };
  }

  /* --- sonido: piano sencillo con Web Audio (sin archivos, sin costo) --- */
  var master = null;
  function audio() {
    try { var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; if (!actx) actx = new AC(); if (actx.resume) actx.resume(); return actx; } catch (e) { return null; }
  }
  function stopAudio() { try { if (master) { master.gain.setTargetAtTime(0, actx.currentTime, 0.03); master = null; } } catch (e) {} }
  function playNotes(mids, t0, dur, strum) {
    mids.forEach(function (m, i) {
      var f = 440 * Math.pow(2, (m - 69) / 12), t = t0 + i * strum;
      [[1, 0.9], [2, 0.28], [3, 0.08]].forEach(function (p) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.value = f * p[0]; o.connect(g); g.connect(master);
        var a = 0.2 * p[1] / Math.sqrt(mids.length);
        // el acorde se sostiene casi todo su compás y se apaga al final, para que una progresión suene seguida y no a golpes sueltos
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.015); g.gain.exponentialRampToValueAtTime(a * 0.45, t + dur * 0.55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.start(t); o.stop(t + dur + 0.05);
      });
    });
  }
  function playChordSeq(list, gap) {
    var ac = audio(); if (!ac) return;
    stopAudio(); master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
    var t = ac.currentTime + 0.05;
    list.forEach(function (mids, i) { playNotes(mids, t + i * gap, gap * 1.3, 0.022); });
  }
  function midisOf(v) { return v.lh.map(function (o) { return o.m; }).concat(v.rh.map(function (o) { return o.m; })); }

  /* --- teclado dibujado: dos octavas por mano --- */
  function kbSvg(lo, marks, hand) {
    var W = 24, WH = 84, BH = 50, N = 14, svg = '<svg class="kb" viewBox="0 0 ' + (W * N) + ' ' + (WH + 26) + '" role="img" aria-hidden="true">', wi = 0, blk = '', lab = '';
    for (var m = lo; m < lo + 24; m++) {
      var pc = m % 12, isB = BLACK_PC.indexOf(pc) >= 0, nm = marks[m];
      if (!isB) {
        var x = wi * W;
        svg += '<rect x="' + (x + 0.5) + '" y="0.5" width="' + (W - 1) + '" height="' + (WH - 1) + '" rx="2" class="kw' + (nm ? ' on ' + hand : '') + '"/>';
        if (pc === 0) svg += '<text x="' + (x + W / 2) + '" y="' + (WH - 6) + '" class="kc0" text-anchor="middle">C' + (Math.floor(m / 12) - 1) + '</text>';
        if (nm) lab += '<text x="' + (x + W / 2) + '" y="' + (WH + 19) + '" class="kl" text-anchor="middle">' + esc(acc(nm)) + '</text>';
        wi++;
      } else {
        blk += '<rect x="' + (wi * W - 8) + '" y="0.5" width="16" height="' + BH + '" rx="2" class="kb2' + (nm ? ' on ' + hand : '') + '"/>';
        if (nm) lab += '<text x="' + (wi * W) + '" y="' + (WH + 19) + '" class="kl" text-anchor="middle">' + esc(acc(nm)) + '</text>';
      }
    }
    return svg + blk + lab + '</svg>';
  }
  function marksOf(arr) { var o = {}; arr.forEach(function (x) { o[x.m] = x.n; }); return o; }
  function joinNames(arr) { return arr.map(function (x) { return acc(x.n); }).join(' – '); }

  /* --- progresión del canto (acordes en orden, por parte) --- */
  function progOf(s, shift) {
    var ctx = ctxFor(s, shift, 'abc'), kc = { idx: ctx.tonic, minor: ctx.minor }, groups = [], g = null;
    function start(label) { g = { label: label, k: kc, ch: [] }; groups.push(g); }
    start('Canto');
    s.cuerpo.forEach(function (b) {
      if (b.k === 'label') start(b.v);
      else if (b.k === 'key') { var kk = parseKey(b.v); ctx = mk((kk.idx + shift + 120) % 12, kk.minor, shift, 'abc'); kc = { idx: ctx.tonic, minor: kk.minor }; start('Nuevo tono'); }
      else if (b.k === 'line' && b.c) {
        b.t.split(/\[([^\]]*)\]/).forEach(function (p, i) {
          if (i % 2 === 0) return;
          p.trim().split(/\s+/).forEach(function (tk) {
            if (!isChordTok(tk)) return;
            var n = unacc(tx(tk, ctx)), last = g.ch[g.ch.length - 1];
            if (!last || last.n !== n) g.ch.push({ n: n, k: kc });
          });
        });
      }
    });
    var seen = {}, out = [];
    groups.forEach(function (x) {
      if (!x.ch.length) return;
      var sig = x.ch.map(function (c) { return c.n; }).join(' ');
      if (seen[sig]) return; seen[sig] = 1;
      x.ch = x.ch.slice(0, 16); out.push(x);
    });
    return out.slice(0, 8);
  }

  /* --- cambios de tono entre dos cantos --- */
  function keyRoot(k) { return k.minor ? MIN_NAME[k.idx] : MAJ_NAME[k.idx]; }
  function kStart(s, shift) { var k = parseKey(s.tonos && s.tonos[0]); return { idx: (k.idx + shift + 120) % 12, minor: k.minor }; }
  function kEnd(s, shift) { var k = parseKey(s.tonos && s.tonos.length ? s.tonos[s.tonos.length - 1] : ''); return { idx: (k.idx + shift + 120) % 12, minor: k.minor }; }
  function kSteps(a, b) { var d = Math.abs(ckPos(a.idx, a.minor) - ckPos(b.idx, b.minor)); return Math.min(d, 12 - d); }
  function kSame(a, b) { return a.idx === b.idx && a.minor === b.minor; }
  var PIV_PREF = ['IV', 'iv', 'ii', 'vi', 'VI', 'iii', 'III', 'V', 'v', 'VII'];
  // al menos tres maneras de pasar del tono a al tono b
  function transOptions(a, b) {
    var ra = keyRoot(a), rb = keyRoot(b), A = keyLabel(a.idx, a.minor), B = keyLabel(b.idx, b.minor);
    var dA = diatonic(ra, a.minor), dB = diatonic(rb, b.minor);
    var Ia = ra + (a.minor ? 'm' : ''), Ib = rb + (b.minor ? 'm' : ''), V7 = spellDeg(rb, 5, 7) + '7', ii = dB[1].root + dB[1].sev;
    var same = kSame(a, b), st = kSteps(a, b), up = (b.idx - a.idx + 12) % 12, opts = [];
    if (same) {
      opts.push({ t: 'Seguir sin cambiar nada', d: 'Los dos cantos están en el mismo tono. Termina en ' + acc(Ib) + ' y entra al siguiente sin pausa, o sostén un acorde ' + acc(Ib) + ' mientras el líder habla.', ch: [Ib] });
      opts.push({ t: 'Dominante (V7) un compás antes', d: 'Toca ' + acc(V7) + ' un compás y resuelve a ' + acc(Ib) + ': el oído lo siente como una puerta que se abre.', ch: [V7, Ib] });
      opts.push({ t: 'Nota larga (pad) en ' + acc(rb), d: 'Deja sonar la nota ' + acc(rb) + ' en el pad o el bajo mientras termina el canto. Esa nota ya es la tónica del siguiente.', ch: [Ib] });
      return opts;
    }
    // acorde pivote: acorde que existe en los dos tonos
    var best = null, rank = 99;
    dA.forEach(function (x, i) {
      dB.forEach(function (y, j) {
        if (noteIdx(x.root) === noteIdx(y.root) && x.tri === y.tri && x.tri !== 'dim') {
          var rk = PIV_PREF.indexOf(y.roman); if (rk < 0) rk = 50;
          if (rk < rank) { rank = rk; best = { name: y.root + y.tri, ra: x.roman, rb: y.roman }; }
        }
      });
    });
    if (best) opts.push({ t: 'Acorde pivote: ' + acc(best.name), d: 'Es el ' + best.ra + ' en ' + acc(A) + ' y el ' + best.rb + ' en ' + acc(B) + '. Termina el canto en ' + acc(best.name) + (best.rb === 'V' ? ' y entra directo en ' : ', pasa por ' + acc(V7) + ' y entra en ') + acc(Ib) + '.', ch: best.rb === 'V' ? [best.name, Ib] : [best.name, V7, Ib] });
    if (st === 0) opts.push({ t: 'Cambio por relativa', d: acc(A) + ' y ' + acc(B) + ' tienen las mismas notas; solo cambia la tónica. Pasa de ' + acc(Ia) + ' a ' + acc(Ib) + ' sin tocar ninguna nota nueva.', ch: [Ia, Ib] });
    opts.push({ t: 'Dominante del nuevo tono (V7)', d: 'Toca ' + acc(V7) + ' uno o dos compases: el oído espera ' + acc(Ib) + ' y el siguiente canto entra con naturalidad.', ch: [V7, Ib] });
    opts.push({ t: 'II – V – I hacia ' + acc(B), d: 'Toca ' + acc(ii) + ' – ' + acc(V7) + ' – ' + acc(Ib) + ', un compás cada uno. Es la forma más clara de preparar un tono lejano.', ch: [ii, V7, Ib] });
    if (up === 1 || up === 2) opts.push({ t: 'Subida directa de ' + (up === 1 ? 'medio tono' : 'un tono'), d: 'Sin acordes de paso: una pausa de un tiempo y entra directo en ' + acc(Ib) + '. Funciona bien al repetir el último coro.', ch: [Ia, Ib] });
    opts.push({ t: 'Nota larga (pad) en ' + acc(rb), d: 'Antes de cerrar el canto, sostén la nota ' + acc(rb) + ' en el bajo o el pad. Al terminar, el oído ya la reconoce como la tónica del siguiente.', ch: [Ib] });
    return opts;
  }
  // tonos posibles para un canto, del más cercano al más lejano respecto al canto anterior
  function adjustOptions(prevEnd, s) {
    var base = kStart(s, 0), out = [];
    for (var sh = -4; sh <= 4; sh++) {
      var k = { idx: (base.idx + sh + 120) % 12, minor: base.minor }, st = kSteps(prevEnd, k);
      out.push({ sh: sh, k: k, st: st, score: st * 10 + Math.abs(sh) + (kSame(prevEnd, k) ? -5 : 0) });
    }
    out.sort(function (x, y) { return x.score - y.score; });
    return out;
  }

  /* --- piezas que se usan en la página de Recursos y en el panel del canto --- */
  function diatonicHtml(root, minor) {
    var rows = diatonic(root, minor);
    var h = '<div class="tbl"><table class="rt"><tr><th>Grado</th><th>Acorde</th><th>Con 7ª</th><th>Modo para improvisar</th></tr>';
    var kk = { idx: noteIdx(root), minor: minor };
    rows.forEach(function (r) {
      h += '<tr><td class="rn">' + esc(r.roman) + '</td><td class="rc">' + chordChip(r.root + r.tri, kk) + '</td><td>' + chordChip(r.root + r.sev, kk) + '</td><td><b>' + esc(r.mode) + '</b><span class="rnotes">' + esc(r.notes.map(acc).join(' ')) + '</span></td></tr>';
    });
    h += '</table></div><p class="cap">Toca un acorde para ver las notas y cómo tocarlo en piano, guitarra, bajo, sax tenor o trompeta. ' + (minor ?'En tonalidades menores el acorde V suele tocarse mayor (por ejemplo ' + esc(acc(spellDeg(root, 5, 7))) + ' o ' + esc(acc(spellDeg(root, 5, 7))) + '7): viene de la menor armónica.' : 'Las notas del modo son las mismas de la escala; solo cambia la nota donde empiezas.') + '</p>';
    return h;
  }
  // grados: qué función cumple cada acorde del tono y cómo se siente
  var GR_MAJ = [
    ['Tónica', 'Casa y reposo. Aquí empiezan y terminan casi todos los cantos.'],
    ['Subdominante suave', 'Tranquilo y pensativo. Prepara el camino hacia el V.'],
    ['Tónica suave', 'Delicado, un poco melancólico. Une el I con el IV.'],
    ['Subdominante', 'Abierto, como levantar la vista; suena a «amén». Muy usado en el coro.'],
    ['Dominante', 'Tensión que pide resolver al I. Empuja hacia adelante.'],
    ['Tónica relativa', 'Íntimo y emotivo, algo triste. El acorde menor más usado en alabanza.'],
    ['Dominante (disminuido)', 'Inestable. Casi no se usa como acorde de canto.']
  ];
  var GR_MIN = [
    ['Tónica', 'La casa del tono menor: serio, íntimo y recogido.'],
    ['Subdominante (disminuido)', 'Tenso y de paso. Casi no se usa como acorde de canto.'],
    ['Relativa mayor', 'Luz dentro de lo menor: esperanza y alivio.'],
    ['Subdominante', 'Oscuro y emotivo. Es el «amén» triste del tono menor.'],
    ['Dominante suave', 'Suave y apagado. Para más tensión se toca mayor (V), que viene de la menor armónica.'],
    ['Subdominante cálido', 'Cálido y amplio: abre el sonido después del tono menor.'],
    ['Dominante suave', 'Empuja con firmeza hacia el i. Muy usado en rock y gospel.']
  ];
  var PROG_G_MAJ = [[[1, 5, 6, 4], 'Es la más usada en alabanza moderna: brillante y que sube.'], [[1, 4, 5], 'La clásica de himnos: simple y firme.'], [[6, 4, 1, 5], 'Empieza emotiva y termina abriendo: típica de adoración.'], [[1, 6, 4, 5], 'Estilo años 50: dulce y que va siempre hacia adelante.'], [[2, 5, 1], 'El II–V–I: la forma más clara de llegar a casa.']];
  var PROG_G_MIN = [[[1, 6, 3, 7], 'Oscura y que crece: muy usada en adoración profunda.'], [[1, 7, 6, 7], 'Vaivén firme, tipo rock o gospel.'], [[1, 4, 5], 'La menor de himnos; el V se toca mayor.'], [[1, 4, 7, 3], 'Emotiva: va del dolor hacia la esperanza.']];
  // root = tono que se muestra; croot = tono en concierto (para que el audio suene igual que el grupo); sin croot son el mismo
  function gradosHtml(root, minor, croot) {
    var rows = diatonic(root, minor), rowsC = croot ? diatonic(croot, minor) : rows, info = minor ? GR_MIN : GR_MAJ, kk = { idx: noteIdx(croot || root), minor: minor };
    var h = '<p class="cap" style="margin-top:0">Cada acorde del tono tiene un grado. En números (botón Notas del canto) el tono menor cuenta desde su relativa mayor, por eso el i se escribe 6m.</p><div class="grs">';
    rows.forEach(function (r, k) {
      h += '<div class="gr"><div class="grn"><span class="serif">' + esc(r.roman) + '</span><small>' + esc(r.num) + '</small></div><div class="grb"><div class="grc">' + chordChip(rowsC[k].root + rowsC[k].tri, kk, null, r.root + r.tri) + chordChip(rowsC[k].root + rowsC[k].sev, kk, null, r.root + r.sev) + '</div>' +
        '<div class="grf"><span class="gic">' + ico((minor ? GR_IC_MIN : GR_IC_MAJ)[k], 18) + '</span><b>' + esc(info[k][0]) + '.</b> ' + esc(info[k][1]) + '</div></div></div>';
    });
    h += '</div><h2 style="font-size:20px;margin:22px 0 8px">Progresiones muy usadas</h2>';
    (minor ? PROG_G_MIN : PROG_G_MAJ).forEach(function (p) {
      var chs = p[0].map(function (d) { var r = rows[d - 1], rc = rowsC[d - 1]; return minor && d === 5 ? { n: rc.root, t: r.root, l: 'V' } : { n: rc.root + rc.tri, t: r.root + r.tri, l: r.roman }; });
      h += '<div class="ot"><div class="otn">' + esc(chs.map(function (c) { return c.l; }).join(' – ')) + '</div><div class="otd">' + esc(p[1]) + '</div><div class="pch">' +
        chs.map(function (c, i) { return (i ? '<span class="ar">→</span>' : '') + chordChip(c.n, kk, null, c.t); }).join('') +
        '<button class="play" data-seq="' + esc(chs.map(function (c) { return c.n; }).join('|')) + '" data-beats="4" data-kx="' + kk.idx + ':' + (minor ? 1 : 0) + '">▶︎ Escuchar</button></div></div>';
    });
    return h;
  }
  function scalesHtml(root, minor) {
    var h = '';
    scalesFor(root, minor).forEach(function (s) {
      h += '<div class="scl"><div class="sh"><span class="sn">' + esc(s.n) + '</span>' + playBtn(s) + '</div>' + noteChips(s.notes) + '<div class="fm">' + esc(s.f) + '</div><div class="hint">' + esc(s.u) + '</div></div>';
    });
    return h;
  }
  function modesHtml(root, minor) {
    var h = '<p class="cap" style="margin-top:0">Todos empiezan en ' + esc(acc(root)) + '. El borde marca el modo de tu tonalidad. De más brillante a más oscuro: Lidio, Jónico, Mixolidio, Dórico, Eólico, Frigio y Locrio.</p>';
    MODES.forEach(function (m) {
      var sel = (!minor && m.n === 'Jónico') || (minor && m.n === 'Eólico');
      var notes = notesOf(root, m.d), s = { semis: m.d.map(function (x) { return x[1]; }).concat([12]), ri: noteIdx(root) };
      h += '<div class="scl' + (sel ? ' sel' : '') + '"><div class="sh"><span class="sn">' + esc(m.n + (m.n === 'Jónico' ? ' (mayor)' : m.n === 'Eólico' ? ' (menor)' : '')) + '</span>' + playBtn(s) + '</div>' + noteChips(notes) + '<div class="fm">' + esc(formula(m.d)) + '</div>' +
        '<div class="hint"><span class="mood">' + ico(MODE_IC[m.n], 14) + esc(m.b) + '</span>' + dots(MODE_BR[m.n]) + ' <b>Se siente:</b> ' + esc(m.s) + '<br><b>Qué provoca:</b> ' + esc(m.q) + (m.t ? '<br><b>Temática:</b> ' + esc(m.t) : '') + '<br>' + esc(m.u) + '</div></div>';
    });
    return h + '<p class="cap">La temática es una sugerencia de uso, no el modo en que está escrito cada canto.</p>';
  }

  /* --- vista: Recursos --- */
  function viewRecursos() {
    var rs = state.res, root = rootNameOf(rs), minor = rs.minor, rootD = vRoot(root, minor);
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">' + retLbl() + '</button><span></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Recursos</div><h1>Escalas y <i>acordes</i></h1>';
    h += '<p class="sub">Elige una tonalidad y verás sus acordes, sus grados, las escalas para improvisar y los modos, con cómo se siente cada uno. Dentro de un canto, el botón Recursos los abre ahí mismo.</p>';
    h += '<div class="lbl">' + (VI ? 'Tono del canto (concierto)' : 'Tonalidad') + '</div><div class="opt" style="max-width:360px">' +
      '<button data-rmode="major" class="' + (!minor ? 'on' : '') + '">Mayor</button><button data-rmode="minor" class="' + (minor ? 'on' : '') + '">Menor</button></div>';
    h += '<div class="rkeys">';
    for (var i = 0; i < 12; i++) h += '<button class="chip' + (rs.idx === i ? ' on' : '') + '" data-rk="' + i + '">' + esc(keyLabel(i, minor)) + '</button>';
    h += '</div>' + vBanner(rs.idx, minor);
    h += '<h2>Acordes y grados de ' + esc(vKey(rs.idx, minor)) + '</h2>' + gradosHtml(rootD, minor, root);
    h += '<h2>Escalas para improvisar</h2>' + scalesHtml(rootD, minor);
    h += '<h2>Modos de ' + esc(acc(rootD)) + '</h2>' + modesHtml(rootD, minor);
    h += '<h2>Para un cántico nuevo</h2>' + nuevoHtml(rootD, minor, root);
    h += '<h2>Cómo usarlo</h2>' + howtoHtml();
    return h + '</div>';
  }
  function howtoHtml() {
    return '<ul class="dash"><li>Elige la tonalidad del canto (dentro de un canto ya viene elegida).</li>' +
      '<li>Empieza con la pentatónica: casi todas sus notas funcionan sobre cualquier acorde del tono.</li>' +
      '<li>Si quieres un color distinto, toca el modo del acorde que suena: la tabla dice cuál va con cada uno.</li>' +
      '<li>Toca ▶ para escuchar la escala y ubicarte antes de tocarla.</li>' +
      '<li>Cierra tus frases en una nota del acorde que suena, y deja silencios.</li></ul>';
  }

  /* --- círculo de quintas --- */
  var CK_MAJ = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯/G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
  var CK_MIN = ['Am', 'Em', 'Bm', 'F♯m', 'C♯m', 'G♯m', 'E♭m', 'B♭m', 'Fm', 'Cm', 'Gm', 'Dm'];
  var CK_SIGS = ['0', '1♯', '2♯', '3♯', '4♯', '5♯', '6♯/6♭', '5♭', '4♭', '3♭', '2♭', '1♭'];
  var CK_SIG = ['Sin alteraciones', '1 sostenido: F♯', '2 sostenidos: F♯, C♯', '3 sostenidos: F♯, C♯, G♯', '4 sostenidos: F♯, C♯, G♯, D♯', '5 sostenidos: F♯, C♯, G♯, D♯, A♯', '6 sostenidos (F♯ mayor) o 6 bemoles (G♭ mayor)', '5 bemoles: B♭, E♭, A♭, D♭, G♭', '4 bemoles: B♭, E♭, A♭, D♭', '3 bemoles: B♭, E♭, A♭', '2 bemoles: B♭, E♭', '1 bemol: B♭'];
  function ckMajIdx(k) { return (7 * k) % 12; }
  function ckMinIdx(k) { return (7 * k + 9) % 12; }
  function ckPos(idx, minor) { var m = minor ? (idx + 3) % 12 : idx; return (7 * m) % 12; }
  function polar(r, a) { var rad = a * Math.PI / 180; return [(200 + r * Math.sin(rad)).toFixed(1), (200 - r * Math.cos(rad)).toFixed(1)]; }
  function wedge(r1, r2, a0, a1) {
    var p1 = polar(r2, a0), p2 = polar(r2, a1), p3 = polar(r1, a1), p4 = polar(r1, a0);
    return 'M' + p1.join(' ') + ' A' + r2 + ' ' + r2 + ' 0 0 1 ' + p2.join(' ') + ' L' + p3.join(' ') + ' A' + r1 + ' ' + r1 + ' 0 0 0 ' + p4.join(' ') + ' Z';
  }
  function songKeyPos(from) {
    var s = state.byId[from.id]; if (!s) return null;
    var k = parseKey(s.tonos && s.tonos[0]), sh = shiftOf(s.id);
    return { pos: ckPos((k.idx + sh + 120) % 12, k.minor), minor: k.minor, idx: (k.idx + sh + 120) % 12, s: s };
  }
  function circleSvg(ck, from) {
    var s = ck.k, selMinor = ck.minor;
    var svg = '<svg class="circle" viewBox="0 0 400 400" role="img" aria-label="Círculo de quintas con las tonalidades mayores afuera y sus relativas menores adentro">';
    for (var k = 0; k < 12; k++) {
      var a0 = k * 30 - 15, a1 = k * 30 + 15, am = k * 30;
      var d1 = (k === (s + 1) % 12 || k === (s + 11) % 12), isS = k === s;
      var roleO = isS ? (selMinor ? 'r' : 't') : d1 ? 'd' : 'n';
      var roleI = isS ? (selMinor ? 't' : 'r') : d1 ? 'd' : 'n';
      var curO = from && from.pos === k && !from.minor ? ' cur' : '', curI = from && from.pos === k && from.minor ? ' cur' : '';
      var po = polar(158, am), pi = polar(100, am), ps = polar(179, am);
      svg += '<g data-ck="M' + k + '"><path class="cw ' + roleO + curO + '" d="' + wedge(135, 190, a0, a1) + '"/><text class="cl ' + roleO + '" x="' + po[0] + '" y="' + (+po[1] + 6) + '" text-anchor="middle">' + CK_MAJ[k] + '</text><text class="cs" x="' + ps[0] + '" y="' + (+ps[1] + 3) + '" text-anchor="middle">' + CK_SIGS[k] + '</text></g>';
      svg += '<g data-ck="m' + k + '"><path class="cw ' + roleI + curI + '" d="' + wedge(78, 130, a0, a1) + '"/><text class="cl sm ' + roleI + '" x="' + pi[0] + '" y="' + (+pi[1] + 5) + '" text-anchor="middle">' + CK_MIN[k] + '</text></g>';
    }
    var tIdx = selMinor ? ckMinIdx(s) : ckMajIdx(s);
    svg += '<text class="cc" x="200" y="196" text-anchor="middle">' + keyLabel(tIdx, selMinor) + '</text><text class="cd" x="200" y="216" text-anchor="middle">' + (selMinor ? 'menor' : 'mayor') + '</text>';
    svg += '<text class="cd" x="200" y="234" text-anchor="middle">' + CK_SIGS[s] + '</text></svg>';
    return '<div class="circwrap">' + svg + '</div>';
  }
  function circleInfo(ck, from) {
    var s = ck.k, selMinor = ck.minor, tIdx = selMinor ? ckMinIdx(s) : ckMajIdx(s), tName = keyLabel(tIdx, selMinor);
    var root = selMinor ? MIN_NAME[tIdx] : MAJ_NAME[tIdx], rel = relRoot(root, selMinor), rows = diatonic(root, selMinor);
    var maj = [], min = [], dim = '';
    rows.forEach(function (r) { var nm = chordName(r.root, r.tri); if (r.tri === '') maj.push(nm); else if (r.tri === 'm') min.push(nm); else dim = nm; });
    var h = '<div class="card cinfo"><h2>' + esc(tName) + (selMinor ? ' menor' : ' mayor') + '</h2>' +
      '<p><b>Relativa:</b> ' + esc(acc(rel)) + (selMinor ? ' mayor' : ' menor') + ' (las mismas notas, otra tónica).</p>' +
      '<p><b>Armadura:</b> ' + esc(CK_SIG[s]) + '.</p>' +
      '<p><b>Acordes del tono:</b> ' + esc(maj.join('  ')) + ' (mayores); ' + esc(min.join('  ')) + ' (menores); ' + esc(dim) + ' (disminuido).</p>' +
      '<p><b>Tonalidades vecinas:</b> ' + esc((selMinor ? CK_MIN : CK_MAJ)[(s + 11) % 12]) + ' y ' + esc((selMinor ? CK_MIN : CK_MAJ)[(s + 1) % 12]) + ' comparten 6 de sus 7 notas con esta: son los cambios de tono más fáciles.</p>' +
      '<p style="margin-top:14px"><button class="btn" data-act="circ-res">Ver escalas y acordes de ' + esc(tName) + '</button></p>';
    if (from) h += '<p><button class="btn ghost" data-ckapply="1">Pasar «' + esc(from.s.titulo) + '» a ' + esc(tName) + '</button></p>';
    return h + '</div>';
  }
  function circleHowto() {
    return '<ul class="dash">' +
      '<li>Cada paso hacia la derecha sube una quinta y agrega un sostenido; hacia la izquierda agrega un bemol.</li>' +
      '<li>Al tocar una tonalidad se iluminan sus vecinas: a la izquierda su IV, a la derecha su V, y adentro las menores ii, iii y vi.</li>' +
      '<li>Esos seis acordes, más el disminuido, son todos los acordes del tono.</li>' +
      '<li>Para cambiar de tono con suavidad en el culto, pasa a una vecina (un paso a cada lado) o a su relativa.</li>' +
      '<li>Dentro de un canto, el botón de abajo lo pasa a la tonalidad que elijas.</li></ul>';
  }
  function viewCirculo() {
    var from = state.from ? songKeyPos(state.from) : null;
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">' + retLbl() + '</button><span></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Recursos</div><h1>Círculo de <i>quintas</i></h1>';
    h += '<p class="sub">Toca una tonalidad para ver su armadura, sus relativas y los acordes que se llevan bien con ella.</p>';
    h += circleSvg(state.ck, from);
    h += '<p class="cap" style="text-align:center;margin-top:0">Afuera: tonalidades mayores. Adentro: su relativa menor. Los números son las alteraciones de la armadura.' + (from ? ' El borde marca el tono actual de «' + esc(from.s.titulo) + '».' : '') + '</p>';
    h += circleInfo(state.ck, from) + '<h2>Cómo usarlo</h2>' + circleHowto();
    return h + '</div>';
  }

  /* --- pestaña Jazz: la progresión del canto y cómo sonar más rico --- */
  function chordChip(name, k, style, label) {
    return '<button class="cch" data-chord="' + esc(name) + '" data-kx="' + k.idx + ':' + (k.minor ? 1 : 0) + '"' + (style ? ' data-vs="' + style + '"' : '') + '>' + esc(acc(label || name)) + '</button>';
  }
  function jazzHtml(s, shift) {
    var gs = progOf(s, shift);
    state.pg = gs;
    var h = '<p class="cap" style="margin-top:0">El jazz no cambia la melodía ni el tono: solo hace que el piano suene más rico. Se agregan 7ª, 9ª y 13ª según el lugar que ocupa cada acorde en el tono. Toca un acorde para ver las notas y el teclado.</p>';
    if (!gs.length) return h + '<p class="empty">Este canto no tiene acordes escritos.</p>';
    gs.forEach(function (g, gi) {
      g.jz = g.ch.map(function (c) { var p = parseChord(c.n); return { n: p ? jazzify(p, c.k) : c.n, k: c.k, o: c.n }; });
      h += '<div class="scl"><div class="sh"><span class="sn">' + esc(g.label) + '</span></div>' +
        '<div class="lbl sm">Original</div><div class="pch">' + g.ch.map(function (c) { return chordChip(c.n, c.k); }).join('') + '</div>' +
        '<div class="lbl sm">Con aire de jazz</div><div class="pch">' + g.jz.map(function (c) { return chordChip(c.o, c.k, 'jazz', c.n); }).join('') + '</div>' +
        '<div class="pbt"><button class="play" data-pseq="' + gi + ':basic">▶︎ Original</button><button class="play" data-pseq="' + gi + ':jazz">▶︎ Jazz</button></div></div>';
    });
    return h + '<h2 style="font-size:20px;margin:22px 0 8px">Cómo tocarlo</h2><ul class="dash"><li>Mano izquierda: la raíz del acorde y su 7ª (o la 5ª si no la tiene). Suena grave y limpia.</li><li>Mano derecha: la 3ª, la 5ª (o la 13ª) y la 9ª. No repitas la raíz: ya la toca la izquierda.</li><li>Deja respirar: un acorde por compás y notas largas, como un pad.</li><li>Los grados fuera del tono (por ejemplo un II mayor) se vuelven dominantes: ahí cabe un 9.</li></ul>';
  }

  /* --- panel de recursos dentro del canto --- */
  function panelHtml(s, shift) {
    var keys = [];
    (s.tonos || []).forEach(function (t) {
      var k = parseKey(t), idx = (k.idx + shift + 120) % 12, key = idx + (k.minor ? 'm' : '');
      if (keys.every(function (x) { return x.key !== key; })) keys.push({ idx: idx, minor: k.minor, key: key });
    });
    if (!keys.length) keys.push({ idx: 0, minor: false, key: '0' });
    if (state.pkSong !== s.id) { state.pkSong = s.id; state.pk = 0; }
    var K = keys[Math.min(state.pk || 0, keys.length - 1)];
    var root = K.minor ? MIN_NAME[K.idx] : MAJ_NAME[K.idx], rootD = vRoot(root, K.minor), tab = state.panel;
    if (['acordes', 'escalas', 'jazz', 'circulo', 'tempo', 'pasar'].indexOf(tab) < 0) tab = 'acordes';
    var h = '<div class="panel' + (state.panelBig ? ' big' : '') + '"><div class="ph"><div class="phr"><span class="pt">Recursos en <b>' + esc(vKey(K.idx, K.minor)) + '</b></span><span class="phb">' + helpBtn('tab', 'sm') + '<button class="iconbtn sm" data-act="panel-big" aria-label="Agrandar o achicar" title="Agrandar o achicar">' + (state.panelBig ? '⌄' : '⌃') + '</button><button class="iconbtn sm" data-act="panel-close" aria-label="Cerrar" title="Cerrar (Esc)">✕︎</button></span></div>';
    h += '<div class="opt tabs">' + [['acordes', 'Acordes'], ['escalas', 'Escalas'], ['jazz', 'Jazz'], ['circulo', 'Círculo'], ['tempo', 'Tempo'], ['pasar', 'Entrar']].map(function (t) { return '<button data-ptab="' + t[0] + '" class="' + (tab === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div>';
    if (keys.length > 1) h += '<div class="pkeys"><span class="mut">Tono:</span>' + keys.map(function (x, i) { return '<button class="chip' + ((state.pk || 0) === i ? ' on' : '') + '" data-pk="' + i + '">' + esc(vKey(x.idx, x.minor)) + '</button>'; }).join('') + '</div>';
    h += '</div><div class="pb">';
    if (tab === 'jazz') h += jazzHtml(s, shift);
    else if (tab === 'tempo') h += metroHtml(s.id);
    else if (tab === 'pasar') h += pasarHtml(s);
    else if (tab === 'escalas') h += vBanner(K.idx, K.minor) + scalesHtml(rootD, K.minor) + '<h2 style="font-size:20px;margin:22px 0 8px">Modos</h2>' + modesHtml(rootD, K.minor);
    else if (tab === 'circulo') {
      if (state.ckSong !== s.id) { state.ck = { k: ckPos(K.idx, K.minor), minor: K.minor }; state.ckSong = s.id; }
      var from = songKeyPos({ id: s.id });
      h += circleSvg(state.ck, from) + circleInfo(state.ck, from) + circleHowto();
    } else h += vBanner(K.idx, K.minor) + gradosHtml(rootD, K.minor, root) + '<h2 style="font-size:20px;margin:22px 0 8px">Para un cántico nuevo</h2>' + nuevoHtml(rootD, K.minor, root);
    return h + '</div></div>';
  }

  /* ---------- vistas ---------- */
  var app = document.getElementById('app');
  // c/ID = canto del cancionero; c/ID/l = el mismo canto abierto desde la lista del domingo (ahí el tono sí se guarda)
  function route() { var h = location.hash.replace(/^#\/?/, ''); var p = h.split('/'); return { name: p[0] || 'inicio', id: p[1], lst: p[2] === 'l', vl: p[2] === 'v' }; }   // c/ID/v = canto abierto desde una lista anterior, del equipo o recibida
  function go(h) { var t = '#' + h.replace(/^#/, ''); if (location.hash === t || location.hash === '#/' + h.replace(/^[#\/]/, '')) render(); else location.hash = h; }
  function isWide() { return window.innerWidth >= 900; }

  function render() {
    applyTheme();
    var r = route(), wide = isWide(), main = '', html;
    if (r.name !== 'practica') pracLeave();
    if (r.name !== 'partitura') scStop();
    if (state.panel && state.cinta) state.cinta = null;   // el panel grande y la cinta no van juntos
    if (state.pres && r.name !== 'c') presCleanup();   // al salir del canto termina la presentación
    var pk = state.panel || state.cinta || ''; if (pk && pk !== state.barPk) state.barOpen = false; state.barPk = pk;   // al abrir un panel los botones se vuelven a guardar
    if (state.barSong !== r.id) { state.barSong = r.id; state.barOpen = false; }
    if (r.name !== 'c' || String(r.id) !== state.tmpId) { state.tmp = {}; state.tmpId = null; }   // el tono movido en el cancionero normal se regresa al salir del canto
    document.documentElement.style.setProperty('--fs', state.size + 'px');
    document.documentElement.style.setProperty('--lsp', [0, 0.04, 0.08, 0.14][state.lsp] + 'em');
    document.documentElement.style.setProperty('--lgap', [0, 8, 16][state.lgap] + 'px');
    if (r.name === 'c' && state.byId[r.id]) main = viewSong(state.byId[r.id]);
    else if (r.name === 'lista') main = viewList();
    else if (r.name === 'armar') main = viewArmar();
    else if (r.name === 'practica') main = viewPractica();
    else if (r.name === 'aprende') main = viewAprende(r.id);
    else if (r.name === 'partitura') main = viewScore(r.id);
    else if (r.name === 'listas') main = viewHist();
    else if (r.name === 'h') main = viewHistItem(r.id, 'h');
    else if (r.name === 'g') main = viewHistItem(r.id, 'g');
    else if (r.name === 'metronomo') main = viewMetro();
    else if (r.name === 'nuevo') main = viewNuevo();
    else if (r.name === 'x') main = viewShared(r.id);
    else if (r.name === 'recursos') main = viewRecursos();
    else if (r.name === 'circulo') main = viewCirculo();
    else if (r.name === 'calentar') main = viewCalentar(r.id);
    if (r.name !== 'calentar') { if (window.AXCAL) window.AXCAL.leave(); else if (calLoad === 3) calLoad = 0; }
    var sd = $('#side'), st = sd ? sd.scrollTop : 0, pn = $('.panel'), pst = pn ? pn.scrollTop : 0;
    if (!state.total) html = '<div class="wrap">' + homeBody() + '</div>' + foot();
    else if (wide) html = '<div class="split"><aside class="side" id="side"><div class="sidein">' + homeBody() + '</div></aside><main class="main">' + (main || placeholder()) + '</main></div>';
    else html = main ? main : '<div class="wrap">' + homeBody() + '</div>' + foot();
    app.innerHTML = html;
    document.body.classList.toggle('noside', wide && !!main && state.side === 'off');
    if (wide && main) { var bw = $('.main .bar .wrap'); if (bw) bw.insertAdjacentHTML('afterbegin', '<button class="iconbtn sidebtn" data-act="lado" aria-label="' + (state.side === 'off' ? 'Mostrar' : 'Ocultar') + ' el panel de la izquierda" title="' + (state.side === 'off' ? 'Mostrar' : 'Ocultar') + ' el panel de la izquierda">' + ICO_LADO + '</button>'); }
    var sd2 = $('#side'); if (sd2) sd2.scrollTop = st;
    var pn2 = $('.panel'); if (pn2) pn2.scrollTop = pst;
    document.body.classList.toggle('stage', !!(state.stage && r.name === 'c'));
    document.body.classList.toggle('wide', wide);
    document.body.classList.toggle('pres', !!(state.pres && r.name === 'c'));
    document.body.classList.toggle('pg2', pgOn());
    document.body.classList.toggle('hasnav', !!$('.tools.nav'));
    document.body.classList.toggle('panelbig', !!state.panelBig);
    document.body.classList.toggle('haspanel', !!(state.panel && r.name === 'c'));
    document.body.classList.toggle('hascinta', !!(state.cinta && !state.panel && r.name === 'c'));
    barUi();
    addHelpButtons();
    if (r.name === 'practica') plUi();
    if (r.name === 'calentar' && window.AXCAL) window.AXCAL.after();
    bind(r);
    if (r.name === 'c') { fitSong(); if (document.fonts && document.fonts.status === 'loading') document.fonts.ready.then(fitSong); }   // solo se repite si todavía había letras cargándose
    if (r.name !== 'c' || !state.stage) wakeOff();
  }
  // la altura real de la barra de abajo: la cinta y el panel se pegan justo arriba de ella, sin taparla
  function measureTools() {
    var tl = $('.tools'), h = tl ? tl.offsetHeight : 0, c = document.body.classList; if (h && c.contains('barmin') && !c.contains('baropen')) state.miniH = h;
    document.documentElement.style.setProperty('--tb', h + 'px');
  }
  /* botones de abajo: en el celular quedan en una franja delgada para que se vea más canto; se abren deslizando hacia arriba (o con un toque) y se guardan solos al seguir leyendo.
     En tableta y compu están a la vista y también se pueden guardar: ahí la elección se recuerda */
  function barSmall() { return window.innerWidth < 700 || window.innerHeight < 520; }
  function barMin() { return state.bar === 'min' || (state.bar === 'auto' && barSmall()); }
  function barUi() {
    var c = document.body.classList, m = !!$('.tools .tmini') && barMin();
    c.toggle('barmin', m); c.toggle('baropen', m && state.barOpen); measureTools();
  }
  function barSet(open) {
    if (!$('.tools .tmini')) return;
    var was = barMin() && !state.barOpen;
    if (open) { if (state.bar === 'min' && !barSmall()) setAp('bar', 'auto'); else state.barOpen = true; }
    else { state.barOpen = false; if (!barMin()) setAp('bar', barSmall() ? 'auto' : 'min'); }
    state.barY = window.scrollY; barUi();
    if (was !== (barMin() && !state.barOpen)) { var w = $('.tools .wrap'); if (w && !was) w = $('.tools .tmini'); if (w) { w.classList.add('bup'); setTimeout(function () { w.classList.remove('bup'); }, 260); } }
    if (document.body.classList.contains('pg2') && !state.barOpen) fitSong();   // doble página: el canto usa el alto que se liberó
  }
  // que cada renglón quepa completo: así los acordes nunca se separan de su sílaba al cambiar el ancho o el zoom
  // un grupo de notas o un acorde al final del renglón no se puede salir de la pantalla: se recorre a la izquierda si hay lugar; si no, su palabra empieza renglón
  function tuckChords(b) {
    var ls = b.querySelectorAll('.ln:not(.chords)'), todo = [], i, j;
    for (i = 0; i < ls.length; i++) {
      if (ls[i].scrollWidth <= ls[i].clientWidth + 1) continue;
      var box = ls[i].getBoundingClientRect(), cs = ls[i].querySelectorAll('.c'), pr = null;
      for (j = 0; j < cs.length; j++) {
        if (!cs[j].textContent.trim()) continue;
        var r = cs[j].getBoundingClientRect(), over = r.right - box.right;
        if (over > 0) todo.push({ c: cs[j], d: over + 1, room: r.left - (pr && Math.abs(pr.top - r.top) < 6 ? pr.right + 5 : box.left) });
        pr = r;
      }
    }
    todo.forEach(function (x) { if (x.d <= x.room) { x.c.style.left = -x.d + 'px'; x.c.classList.add('tk'); } else { var w = x.c.closest('.wd'); if (w) w.classList.add('brk'); } });
  }
  function fitSong() {
    var b = $('.songbody'); if (!b) return;
    [].forEach.call(b.querySelectorAll('.tk'), function (c) { c.style.left = ''; c.classList.remove('tk'); });
    [].forEach.call(b.querySelectorAll('.brk'), function (w) { w.classList.remove('brk'); });
    var pd = b.querySelector('.pgpad'); if (pd) b.removeChild(pd);
    b.style.removeProperty('--k'); b.classList.remove('fit'); b.classList.add('measure');
    b.style.height = ''; b.style.columnFill = ''; b.style.columnCount = '';
    var pg = document.body.classList.contains('pg2'), z = state.stage ? state.lz : 1, vn = b.classList.contains('vn');
    if (pg) b.style.columnCount = '1';   // se mide en una sola columna (mucho más rápido); las dos páginas se acomodan al final
    spaceChords(b);
    var mx = 0, avail = 0, ls = b.querySelectorAll('.ln,.pl'), cs = window.getComputedStyle(b), k = 1;
    if (state.fit || pg) {
      avail = pg ? (b.clientWidth - 56) / 2 : b.clientWidth;
      for (var i = 0; i < ls.length; i++) mx = Math.max(mx, ls[i].offsetWidth);
    }
    b.classList.remove('measure');
    if (pg) { pagesLayout(b, mx, avail, z); return; }
    if (state.fit && avail > 0 && mx > avail) {
      var kk = avail / mx;
      if (vn) k = Math.max(0.88, kk - 0.004);          // vientos: la nota no se achica por un renglón largo; ese renglón pasa a dos
      else if (kk >= 0.72) k = Math.floor(kk * 1000) / 1000 - 0.004;
    }
    k *= z;                                            // en vivo cada quien la hace más grande o más chica (A− A+)
    if (Math.abs(k - 1) > 0.001) { b.style.setProperty('--k', k.toFixed(3)); b.classList.add('fit'); }
    tuckChords(b);
    var nav = $('#pgnav'); if (nav) nav.hidden = true; state.pgS = null;
  }
  /* en vivo en tableta: con la tableta en horizontal el canto se abre como un libro (dos páginas) y con la tableta en vertical es una sola página */
  function pgOn() {
    if (!state.stage || route().name !== 'c' || !document.querySelector('.songbody')) return false;
    var w = window.innerWidth, h = window.innerHeight;
    if (state.vmode === '2') return w >= 700;
    if (state.vmode === '1') return false;
    return w >= 900 && h >= 600 && w > h * 1.15;
  }
  // en vivo a doble página: 1) si cabe en una sola columna no se parte; 2) si no, dos páginas; 3) si no, varias hojas.
  // Cada parte (estrofa, coro…) queda completa de un lado. El tamaño se calcula con la medida de cada parte y solo se comprueba al final: acomodar en columnas es lo que más tarda
  function pagesLayout(b, mx, avail, z) {
    var nav = $('#pgnav');
    window.scrollTo(0, 0);
    var gap = 56, W = b.clientWidth, top = b.getBoundingClientRect().top, lim = window.innerHeight, dc = document.body.classList;
    ['.tools', '.cinta', '.panel'].forEach(function (q) {
      var el = $(q); if (!el) return; var r = el.getBoundingClientRect(), t = r.top;
      if (q === '.tools' && dc.contains('baropen')) t = window.innerHeight - state.miniH;   // botones abiertos solo un momento: el canto no se vuelve a acomodar
      if (r.width > window.innerWidth * 0.9 && t < lim) lim = t;
    });
    var H = Math.max(180, Math.floor(lim - top - 12)), ch = [].slice.call(b.children), bs = [], tot = 0, fix = 0, i;
    var tp = ch.map(function (el) { return el.getBoundingClientRect().top; }), end = b.getBoundingClientRect().bottom;
    ch.forEach(function (el, j) {
      var h = (j + 1 < ch.length ? tp[j + 1] : end) - tp[j], g = el.className === 'gap', m = g ? h : Math.min(h, el.querySelectorAll('.ln,.pl,.sec,.vg,.nts,.kc,.sub-t').length * 7);
      bs.push({ h: h, m: m, g: g }); tot += h; fix += m;
    });
    var S = Math.max(1, tot - fix);
    // cuántas columnas ocupa con la letra a tamaño f, sin partir ninguna parte (solo se parte la que no cabe ni en una columna completa)
    var cols = function (f) {
      var c = 1, y = 0;
      bs.forEach(function (x) {
        var q = x.m + (x.h - x.m) * f;
        if (x.g) { if (y > 0) y += q; } else if (y + q <= H - 4) y += q; else if (q <= H - 4) { c++; y = q; }
        else { var r = q - (H - 4 - y), u = H - 34; c += Math.ceil(r / u); y = r % u; }
      });
      return c;
    };
    var setK = function (f) { b.style.setProperty('--k', f.toFixed(3)); b.classList.add('fit'); };
    var real = function () { return Math.max(1, Math.round((b.scrollWidth + gap) / ((b.clientWidth + gap) / 2))); };
    var floor2 = function (v) { return Math.floor(v * 100) / 100; };
    var kw1 = mx > 0 ? W / mx - 0.004 : 1.4, kw = mx > 0 && avail > 0 ? avail / mx - 0.004 : 1, f, one = false, n;
    b.scrollLeft = 0;
    // 1) una sola columna
    f = floor2(Math.min(1.4, kw1, (H - 4 - fix) / S));
    for (i = 0; i < 3 && f >= 0.95 && !one; i++) { b.style.columnCount = '1'; b.style.height = 'auto'; setK(f); if (b.offsetHeight <= H + 2) one = true; else f = floor2(f * 0.95); }
    var pedido = 0;
    if (one && z !== 1) { f *= z; setK(f); if (b.offsetHeight > H + 2) { one = false; pedido = f; } }   // la persona la quiso más grande y ya no cabe: pasa a dos páginas
    if (one) { tuckChords(b); state.pgS = null; if (nav) nav.hidden = true; return; }
    b.style.columnCount = ''; b.style.height = H + 'px';
    if (pedido) setK(pedido);
    else {
      // 2) dos páginas, con la letra más grande que quepa
      var top2 = Math.min(1.3, Math.max(kw, 0.72)), ok = false, t = 0, fw = 9;
      bs.forEach(function (x) { if (!x.g && x.h > x.m) fw = Math.min(fw, (H - 6 - x.m) / (x.h - x.m)); });
      fw = fw >= 0.8 ? floor2(fw) : 9;                                    // letra con la que hasta la parte más larga queda completa de un lado (si habría que achicarla demasiado, esa sí se parte)
      top2 = Math.min(top2, fw);
      for (f = top2; f >= 0.8 && !ok && t < 4; f -= 0.02) if (cols(f) <= 2) { t++; setK(f); if (real() <= 2) { ok = true; break; } f -= 0.02; }
      // 3) varias hojas a tamaño normal; si achicando apenas la letra se ahorra una hoja, se ahorra
      if (!ok) {
        var f0 = Math.min(1, Math.max(kw, 0.72), fw), n0 = Math.ceil(cols(f0) / 2); f = f0;
        for (var g = f0 - 0.02; g >= 0.82; g -= 0.02) if (Math.ceil(cols(g) / 2) < n0) { f = g; break; }
        setK(f); if (f !== f0 && Math.ceil(real() / 2) >= n0) { f = f0; setK(f); }
      }
      if (z !== 1) { f *= z; setK(f); }
    }
    W = b.clientWidth;                 // se vuelve a medir: al fijar el alto puede desaparecer la barra de desplazamiento y cambiar el ancho
    tuckChords(b);
    var nc = real(); n = Math.max(1, Math.ceil(nc / 2));
    if (n > 1 && nc % 2) { var pad = document.createElement('div'); pad.className = 'pgpad'; b.appendChild(pad); }   // columnas impares: una columna en blanco al final, para que la última hoja no repita la anterior
    var old = state.pgS, id = String(route().id), at = old && old.id === id ? Math.min(old.i, n - 1) : 0;
    state.pgS = { id: id, i: at, n: n, w: W + gap };
    b.scrollLeft = at * (W + gap);
    pgNav();
  }
  function pgNav() {
    var nav = $('#pgnav'), p = state.pgS; if (!nav) return;
    if (!p || p.n < 2) { nav.hidden = true; return; }
    nav.hidden = false; tapTip();
    // el botón grande de abajo también pasa de hoja: primero las hojas y, al terminar, el siguiente canto
    var sw = function (el, on, html) {
      if (!el) return;
      if (!el._o) el._o = { h: el.innerHTML, d: !!el.disabled, a: el.getAttribute('data-act'), l: el.getAttribute('aria-label'), e: el.classList.contains('end') };
      var o = el._o, fw = !el.classList.contains('prev');
      el.innerHTML = on ? html : o.h; if ('disabled' in el) el.disabled = on ? false : o.d;
      el.classList.toggle('end', !on && o.e); el.classList.toggle('mut', !on && el.tagName === 'SPAN');
      if (on) { el.setAttribute('data-act', fw ? 'pres-next' : 'pres-prev'); el.setAttribute('aria-label', fw ? 'Hoja siguiente' : 'Hoja anterior'); }
      else { if (o.a) el.setAttribute('data-act', o.a); else el.removeAttribute('data-act'); if (o.l) el.setAttribute('aria-label', o.l); else el.removeAttribute('aria-label'); }
    };
    var mas = p.i < p.n - 1, nx = $('.tools.live .pnav.next'), nt = nx && nx.querySelector('b');
    if (nx && nx._t == null) nx._t = nt && !nx.disabled ? nt.textContent : '';
    sw(nx, mas, '<small>Pasar de hoja ▶︎</small><b class="serif">Hoja ' + (p.i + 2) + ' de ' + p.n + '</b>' + (nx && nx._t ? '<span>Después: ' + esc(nx._t) + '</span>' : ''));
    sw($('.tools.live .pnav.prev'), p.i > 0, '◀︎<small>Hoja ' + p.i + '</small>');
    sw($('.tools.live .tm-n'), mas, '<span class="serif">Hoja ' + (p.i + 2) + ' de ' + p.n + '</span> ▸');
    nav.innerHTML = '<button data-pg="-1" aria-label="Hoja anterior"' + (p.i <= 0 ? ' disabled' : '') + '>‹</button><span>Hoja ' + (p.i + 1) + ' de ' + p.n + '</span><button data-pg="1" aria-label="Hoja siguiente"' + (p.i >= p.n - 1 ? ' disabled' : '') + '>›</button>';
  }
  // en vivo: tocar el lado derecho del canto avanza y el izquierdo regresa (hoja por hoja, o bajando si el canto va corrido)
  function tapTip() {
    var n = LS.get('pgtip', 0); if (n >= 2 || state.tipOn) return;
    state.tipOn = true; setTimeout(function () { if (!state.pres || $('.sheet-bg')) { state.tipOn = false; return; } LS.set('pgtip', n + 1); toast('Toca el lado derecho del canto para avanzar y el izquierdo para regresar'); }, 900);
  }
  function liveStep(d) { if (!(document.body.classList.contains('pg2') && state.pgS && state.pgS.n > 1 && pgMove(d))) presMove(d); }
  function liveTap(e) {
    var t = e.target; if (!state.pres || !t || !t.closest || !$('.songbody') || !t.closest('.song') || t.closest('button,a,input,select,textarea,summary,.vgl,.ck,[data-act],[data-go],[data-pg],.tools,.presbar,.qk,.panel,.cinta,.sheet-bg')) return;
    var sel = window.getSelection && String(window.getSelection()); if (sel) return;
    if (state.barOpen) { barSet(false); return; }
    var d = e.clientX > window.innerWidth / 2 ? 1 : -1;
    if (document.body.classList.contains('pg2')) { pgMove(d); return; }
    var el = document.scrollingElement || document.documentElement, tl = $('.tools'), hd = $('.presbar'), vh = (tl ? tl.getBoundingClientRect().top : window.innerHeight) - (hd ? hd.getBoundingClientRect().bottom : 0);
    if (el.scrollHeight > window.innerHeight + 8) window.scrollBy({ top: d * vh * 0.8, behavior: 'smooth' });
  }
  function pgMove(d) {
    var p = state.pgS, b = $('.songbody'); if (!p || !b) return false;
    var t = Math.max(0, Math.min(p.n - 1, p.i + d)); if (t === p.i) return false;
    p.i = t; p.w = b.clientWidth + 56;
    try { b.scrollTo({ left: t * p.w, behavior: 'smooth' }); } catch (e) { b.scrollLeft = t * p.w; }
    pgNav(); return true;
  }
  // los acordes cuelgan sin empujar la letra; solo si dos acordes se pisarían, se abre el espacio justo (medido en em, así sigue igual con cualquier zoom)
  function spaceChords(b) {
    var lines = b.querySelectorAll('.ln:not(.chords)'), GAP = 0.35, i, j;
    for (i = 0; i < lines.length; i++) {
      var ln = lines[i], ws = ln.querySelectorAll('.w');
      for (j = 0; j < ws.length; j++) ws[j].style.paddingRight = '';
      var sgs = ln.querySelectorAll('.sg'), items = [];
      for (j = 0; j < sgs.length; j++) { var c = sgs[j].querySelector('.c'); if (c && c.textContent.trim()) items.push({ sg: sgs[j], r: c.getBoundingClientRect() }); }
      if (!items.length) continue;
      var fs = parseFloat(window.getComputedStyle(items[0].sg.querySelector('.w')).fontSize) || 16, end = sgs[sgs.length - 1].getBoundingClientRect().right, pads = [];
      for (j = 0; j < items.length; j++) {
        var nextLeft = j + 1 < items.length ? items[j + 1].r.left : end, need = items[j].r.right + GAP * fs - nextLeft;
        pads.push(need > 0.5 ? need / fs : 0);
      }
      for (j = 0; j < items.length; j++) if (pads[j]) items[j].sg.querySelector('.w').style.paddingRight = pads[j].toFixed(3) + 'em';
    }
  }

  function row(s, curId, snip) {
    var inL = state.filter === 'lista', sh = inL ? (state.semis[s.id] || 0) : (String(s.id) === String(curId) ? shiftOf(s.id) : 0);
    var base = s.tonos && s.tonos[0] ? s.tonos[0] : '';
    var tone = base;
    if (sh) { var k = parseKey(base); var c = mk((k.idx + sh + 120) % 12, k.minor, sh, 'abc'); tone = keyName(c.tonic, k.minor, c); }
    var star = state.list.indexOf(s.id) >= 0 ? '<span class="star" data-unstar="' + s.id + '" role="button" aria-label="Quitar de la lista" title="Quitar de la lista del domingo">★</span>' : '';
    return '<li><button class="row' + (String(s.id) === String(curId) ? ' cur' : '') + '" data-go="c/' + s.id + (inL ? '/l' : '') + '"><span class="t"><span class="name">' + esc(s.titulo) + '</span><span class="meta">' + esc(s.seccion) + (s.autor ? ' · ' + esc(s.autor) : '') + '</span>' + (snip ? '<span class="snip">' + snip + '</span>' : '') + '</span>' + star + '<span class="tone">' + esc(acc(tone)) + (sh ? '<small>' + (sh > 0 ? '+' : '') + sh + '</small>' : '') + '</span></button></li>';
  }
  function chip(v, label) { return '<button class="chip' + (state.filter === v ? ' on' : '') + '" data-filter="' + esc(v) + '">' + esc(label) + '</button>'; }
  function chipsHtml() {
    if (VI) return chip('todos', 'Todos') + chip('Júbilo', 'Júbilo') + chip('Adoración', 'Adoración') + chip('Ministración', 'Ministración') + chip('lista', 'Lista (' + state.list.length + ')');
    return chip('todos', 'Todos') + chip('Alabanza', 'Alabanza') + chip('Adoración', 'Adoración') + chip('lista', 'Lista (' + state.list.length + ')');
  }
  /* filtro por tono: solo salen los tonos que de verdad tienen cantos, con cuántos hay en cada uno */
  var ROOT_LBL = ['C', 'C♯/D♭', 'D', 'D♯/E♭', 'E', 'F', 'F♯/G♭', 'G', 'G♯/A♭', 'A', 'A♯/B♭', 'B'];
  function keyMatch(s) {
    if (state.kf === '' && !state.kq) return true;
    return (s.tonos || []).some(function (t) { var k = parseKey(t); return (state.kf === '' || String(k.idx) === state.kf) && (!state.kq || (state.kq === 'm') === !!k.minor); });
  }
  // una sola fila de raíces (C, D, E…); Mayor y Menor se eligen aparte
  function keyChipsHtml() {
    var cnt = {}, h = '', i;
    state.songs.forEach(function (s) {
      var seen = {}; if (state.filter === 'lista' && state.list.indexOf(s.id) < 0) return; if (state.filter && state.filter !== 'todos' && state.filter !== 'lista' && s.seccion !== state.filter) return;
      (s.tonos || []).forEach(function (t) { var k = parseKey(t); if (state.kq && (state.kq === 'm') !== !!k.minor) return; if (seen[k.idx]) return; seen[k.idx] = 1; cnt[k.idx] = (cnt[k.idx] || 0) + 1; });
    });
    for (i = 0; i < 12; i++) if (cnt[i]) h += '<button class="chip' + (state.kf === String(i) ? ' on' : '') + '" data-kf="' + i + '" aria-label="Tono ' + esc(ROOT_LBL[i]) + ', ' + cnt[i] + ' cantos">' + esc(ROOT_LBL[i]) + '<small>' + cnt[i] + '</small></button>';
    return h;
  }
  /* búsqueda por la letra: el texto del canto sin acordes, sin acentos ni mayúsculas, guardado en el canto */
  function lyr(s) {
    if (s._ly) return s._ly;
    var p = (s.cuerpo || []).filter(function (b) { return b.k === 'line' && b.t; }).map(function (b) { return b.t.replace(/\[[^\]]*\]/g, ''); }).join(' ').replace(/\s+/g, ' ').trim();
    return (s._ly = { p: p, n: norm(p) });
  }
  function lyrHit(s, q) {
    var L = lyr(s), i = L.n.indexOf(q), len = q.length, ws, w;
    if (i < 0) {                                   // varias palabras sueltas: todas deben estar en el canto
      ws = q.split(/\s+/).filter(function (x) { return x.length > 1; });
      if (ws.length < 2 || !ws.every(function (x) { return L.n.indexOf(x) >= 0; })) return null;
      w = ws.reduce(function (a, b) { return b.length > a.length ? b : a; }, ''); i = L.n.indexOf(w); len = w.length;
    }
    var from = Math.max(0, i - 34), to = Math.min(L.p.length, i + len + 46), src = L.p.length === L.n.length ? L.p : L.n, sp;
    if (from > 0) { sp = src.indexOf(' ', from); if (sp >= 0 && sp < i) from = sp + 1; }
    if (to < src.length) { sp = src.lastIndexOf(' ', to); if (sp > i + len) to = sp; }
    return (from > 0 ? '…' : '') + esc(src.slice(from, i)) + '<mark>' + esc(src.slice(i, i + len)) + '</mark>' + esc(src.slice(i + len, to)) + (to < src.length ? '…' : '');
  }
  // cambio rápido de instrumento, de un toque: acordes (piano, guitarra, bajo) y vientos juntos; si es de la otra versión, la abre
  var INSTR_SHORT = { piano: 'Teclado', guitarra: 'Guitarra', bajo: 'Bajo', alto: 'Sax alto', tenor: 'Sax tenor', soprano: 'Sax soprano', trompeta: 'Trompeta', flauta: 'Flauta', bateria: 'Batería', voz: 'Voz' };
  function instQuick() {
    var cur = VI ? state.inst : G0, open = !!state.instOpen;
    return '<div class="instbar"><span class="lbl">Tu instrumento</span><button class="tag vzt instt' + (open ? ' on' : '') + '" data-act="inst-toggle" aria-expanded="' + open + '">' + esc(INSTR_SHORT[cur] || 'Elegir') + (open ? ' ▴' : ' ⇄') + '</button>' +
      (open ? '<div class="chips">' + Object.keys(INSTR_SHORT).map(function (k) {
        return '<button class="chip' + (cur === k ? ' on' : '') + '" data-pickinst="' + k + '">' + esc(INSTR_SHORT[k]) + '</button>';
      }).join('') + '</div>' : '') + '</div>';
  }
  // vientos: el instrumento (las notas se escriben distinto para cada uno)
  function instBar() {
    return '<div class="instbar"><span class="lbl">Tu instrumento</span><div class="chips">' + VINST_ORDER.map(function (k) {
      return '<button class="chip' + (state.inst === k ? ' on' : '') + '" data-inst="' + k + '">' + esc(VINST[k].n) + '<small> ' + esc(VINST[k].t) + '</small></button>';
    }).join('') + '</div></div>';
  }
  function setInst(k) {
    if (!VINST[k] || state.inst === k) return;
    state.inst = k; LS.set('inst', k); syncPrInst();
    if (INSTR[k]) { G0 = k; try { localStorage.setItem('c_instr', k); } catch (e) {} }
    if (state.rawDoc) setSongs(state.rawDoc);
    render();
  }
  /* --- elegir instrumento al entrar: acordes (piano, guitarra, bajo) o notas en tu tono (vientos) --- */
  function showChooser(first) {
    var old = $('.pick'); if (old) old.remove();
    var el = document.createElement('div'); el.className = 'pick'; el.setAttribute('role', 'dialog');
    function btn(k) { var x = INSTR[k]; return '<button class="pk' + (G0 === k ? ' on' : '') + '" data-pickinst="' + k + '"><b class="serif">' + esc(x.n) + '</b><small>' + esc(x.d) + '</small></button>'; }
    el.innerHTML = '<div class="pickin"><div class="eyebrow">Área de alabanza</div><h1>¿Qué tocas o <i>cantas</i>?</h1><p class="sub">Elige tu instrumento (o tu voz) y el himnario se abre listo para ti. Lo puedes cambiar cuando quieras desde el menú.</p>' +
      '<div class="lbl">Acordes</div><div class="pkg">' + ['piano', 'guitarra', 'bajo'].map(btn).join('') + '</div>' +
      '<div class="lbl">Vientos · las notas en tu tono</div><div class="pkg">' + VINST_ORDER.map(btn).join('') + '</div>' +
      '<div class="lbl">Ritmo</div><div class="pkg">' + btn('bateria') + '</div>' +
      '<div class="lbl">Voz · solo la letra</div><div class="pkg">' + btn('voz') + '</div>' +
      '<p class="mut" style="font-size:13px;margin:14px 0 0">Las melodías de vientos vienen del compendio de saxofón alto y se pasan a tu instrumento.</p>' +
      (first ? '' : '<button class="btn ghost" data-pickclose style="width:100%;margin-top:16px">Cancelar</button>') + '</div>';
    document.body.appendChild(el);
  }
  function pickInst(k) {
    var x = INSTR[k]; if (!x) return;
    G0 = k; state.instOpen = false; try { localStorage.setItem('c_instr', k); sessionStorage.removeItem('c_noredir'); } catch (e) {}
    var o = $('.pick'); if (o) o.remove();
    if (x.g === 'v') {
      try { localStorage.setItem('v_inst', JSON.stringify(k)); } catch (e) {}
      if (VI) { state.inst = k; syncPrInst(); if (state.rawDoc) setSongs(state.rawDoc); render(); } else location.href = 'vientos/';
    } else {
      if (VI) location.href = '../'; else render();
    }
  }
  // al cambiar entre acordes y melodía desde un canto, la otra versión abre ese mismo canto
  function tryGoto() {
    var g = null; try { g = JSON.parse(sessionStorage.getItem('c_goto') || 'null'); } catch (e) {}
    if (!g || !state.total) return;
    try { sessionStorage.removeItem('c_goto'); } catch (e) {}
    var m = findSong(g.t, g.a || '');
    if (m) go('/c/' + m.id); else toast('Ese canto no está en esta versión');
  }
  function listHtml() {
    var q = norm(state.q).trim(), n = 0, out = '', last = '', r = route(), curId = r.name === 'c' ? r.id : '', byLy = [];
    // el himnario no se despliega entero: hace falta buscar o elegir una lista (Alabanza, Adoración…) o un tono
    if (!q && !state.filter && state.kf === '' && !state.kq) return '<li class="hint"><b class="serif">Busca un canto</b>Escribe su nombre o una frase de la letra. O elige arriba Alabanza o Adoración y un tono, y se abren los cantos.<button class="btn ghost" data-filter="todos">Ver todos (' + state.total + ')</button></li>';
    state.songs.forEach(function (s) {
      if (state.filter === 'lista' && state.list.indexOf(s.id) < 0) return;
      if (state.filter && state.filter !== 'todos' && state.filter !== 'lista' && s.seccion !== state.filter) return;
      if (!keyMatch(s)) return;
      if (q && norm(s.titulo).indexOf(q) < 0 && !(s.autor && norm(s.autor).indexOf(q) >= 0)) {
        if (q.length >= 3) { var sn = lyrHit(s, q); if (sn) byLy.push([s, sn]); }
        return;
      }
      var L = sortKey(s.titulo).charAt(0).toUpperCase();
      if (!q && L !== last) { out += '<li class="letter" aria-hidden="true">' + esc(L) + '</li>'; last = L; }
      out += row(s, curId); n++;
    });
    if (byLy.length) {
      out += '<li class="letter" aria-hidden="true">En la letra · ' + byLy.length + (byLy.length === 1 ? ' canto' : ' cantos') + '</li>';
      byLy.forEach(function (x) { out += row(x[0], curId, x[1]); n++; });
    }
    return n ? out : '<li class="empty">' + (q ? 'No hay cantos con eso en el nombre ni en la letra' : 'No hay cantos con ese filtro') + (state.kf !== '' || state.kq ? ' en ese tono.' : '.') + '</li>';
  }
  function refreshList() {
    var l = $('#list'); if (l) l.innerHTML = listHtml();
    var c = $('#chips'); if (c) c.innerHTML = chipsHtml();
    var k = $('#kchips'); if (k) { k.innerHTML = keyChipsHtml(); k.hidden = !state.kOpen; }
    var kb = $('#kbar'); if (kb) kb.innerHTML = kBarHtml();
  }
  // el filtro de tono va recogido: un botón que despliega las raíces (C, D, E…) y aparte Mayor / Menor
  function kBarHtml() {
    var lbl = 'Tono' + (VI ? ' (concierto)' : ''), on = state.kf !== '';
    if (on) lbl = 'Tono: ' + ROOT_LBL[+state.kf];
    return '<button class="chip ktog' + (on ? ' on' : '') + '" data-act="k-toggle" aria-expanded="' + !!state.kOpen + '">' + esc(lbl) + (state.kOpen ? ' ▴' : ' ▾') + '</button>' +
      '<button class="chip' + (state.kq === 'M' ? ' on' : '') + '" data-kq="M">Mayor</button><button class="chip' + (state.kq === 'm' ? ' on' : '') + '" data-kq="m">Menor</button>' +
      (on || state.kq ? '<button class="chip kclr" data-act="k-clear" aria-label="Quitar el filtro de tono">✕ Quitar</button>' : '');
  }

  function homeBody() {
    var h = '<div class="top"><svg class="ic" aria-label="Área de alabanza"><use href="#ic"/></svg><div class="top-actions"><button class="menubtn" data-act="menu" aria-label="Menú" title="Listas y herramientas">☰︎ Menú</button>' + helpBtn('page') + '<button class="iconbtn" data-act="ajustes" aria-label="Ajustes" title="Ajustes">⚙︎</button></div></div>';
    h += '<div class="eyebrow">Área de alabanza' + (VI ? ' · Vientos' : '') + '</div><h1>' + (VI ? 'Cantos para <i>vientos</i>' : 'Nuestro <i>himnario</i>') + '</h1>';
    if (!state.total) return h + '<p class="sub">Todavía no hay cantos en este dispositivo.</p>' + importCard();
    h += instQuick();
    var up = pubUpcoming();
    if (up) h += '<button class="card pubcard" data-go="g/' + esc(up.fecha) + '"><span class="eyebrow">Lista del equipo</span><span class="pubd serif">' + esc(dateLabel(up.fecha)) + '</span><span class="mut">' + (up.items || []).length + ' cantos · toca para verla</span></button>';
    var nl = validIds().length;
    h += '<div class="armrow"><button class="armbtn" data-act="armar"><span class="ai">' + ico('list', 22) + '</span><span class="at"><b class="serif">Armar la lista</b><small>' + nl + (nl === 1 ? ' canto' : ' cantos') + ' · ' + esc(dateLabel(curDate()).replace(/^\S+ /, '').replace(' de 20', ' 20')) + '</small></span></button><button class="armbtn" data-act="practica"><span class="ai">' + ico('wave', 22) + '</span><span class="at"><b class="serif">Práctica</b><small>Pad, escalas y progresiones</small></span></button></div>';
    var lsum = lnSum(); h += '<div class="armrow"><button class="armbtn" data-go="aprende"><span class="ai">' + ico('note', 22) + '</span><span class="at"><b class="serif">Aprender</b><small>' + lsum.done + ' de ' + lsum.total + ' lecciones · ' + esc(lnRank(lsum.done)) + '</small></span></button><button class="armbtn" data-go="calentar"><span class="ai">' + ico('wave', 22) + '</span><span class="at"><b class="serif">Calentar</b><small>Antes de tocar o cantar</small></span></button></div>';
    h += '<input id="q" class="search" type="search" placeholder="Buscar por nombre o por la letra" value="' + esc(state.q) + '" autocomplete="off" autocapitalize="none" spellcheck="false">';
    h += '<div class="chips" id="chips">' + chipsHtml() + '</div>';
    h += '<div class="kfbar" id="kbar">' + kBarHtml() + '</div><div class="chips kchips" id="kchips"' + (state.kOpen ? '' : ' hidden') + '>' + keyChipsHtml() + '</div>';
    h += '<ul class="list" id="list">' + listHtml() + '</ul>';
    return h;
  }
  function foot() { return '<div class="wrap"><div class="foot"><span>Área de alabanza</span><span>v' + APP_VER + '</span></div></div>'; }
  // menú: las listas y las herramientas, fuera de la pantalla principal
  function sheetMenu() {
    var it = function (act, t, d) { return '<button class="mitem" data-act="' + act + '"><span class="serif">' + t + '</span><small>' + d + '</small></button>'; };
    var b = sheet('<h2>Menú</h2><div class="lbl">Listas</div>' + it('armar', 'Armar lista', 'Elige la fecha y agrega los cantos por parte') + it('lista', 'Lista del domingo', 'Ver la lista, cambios de tono y presentarla') + it('listas', 'Listas anteriores', 'Las del equipo y las que guardaste') +
      '<div class="lbl">Herramientas</div>' + it('aprende', 'Aprender', 'Lecciones de teoría y de tu instrumento, con práctica y avance') + it('calentar', 'Calentar', 'Ejercicios para batería, voz, piano y vientos antes de tocar') + it('practica', 'Práctica', 'Pad, escalas, modos y progresiones para improvisar') + it('metronomo', 'Metrónomo', 'Tempo, compás y TAP') + it('recursos', 'Recursos', 'Acordes, grados, escalas, modos y cántico nuevo') + it('circulo', 'Círculo de quintas', 'Tonos vecinos y relativas') + it('instrumento', 'Tu instrumento' + (G0 ? ': ' + esc(INSTR[G0].n) : ''), 'Cambia entre acordes y notas de vientos; se abre en tu tono') + it('apariencia', 'Apariencia', 'Modo, acento, tamaño de la interfaz y doble página en vivo') +
      '<button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) { var t = e.target; if (t.closest && t.closest('[data-act],[data-close]')) b.remove(); });
  }
  function placeholder() {
    return '<div class="wrap song ph"><div class="eyebrow">Área de alabanza</div><h1>Elige un <i>canto</i></h1><p class="sub">Búscalo en la lista de la izquierda. Aquí verás la letra con ' + (VI ? 'las notas para tu instrumento.' : 'los acordes.') + '</p>' +
      '<div class="keys"><div class="lbl">Atajos del teclado</div><table><tr><td><kbd>/</kbd></td><td>Buscar</td></tr><tr><td><kbd>+</kbd> <kbd>−</kbd></td><td>Subir o bajar medio tono</td></tr><tr><td><kbd>0</kbd></td><td>Volver al tono original</td></tr><tr><td><kbd>N</kbd></td><td>Cambiar A B C, Do Re Mi y 1 4 5</td></tr><tr><td><kbd>E</kbd> <kbd>V</kbd></td><td>Modo en vivo (sigue la lista)</td></tr><tr><td><kbd>S</kbd></td><td>Agregar a la lista del domingo</td></tr><tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Canto anterior o siguiente</td></tr><tr><td><kbd>R</kbd> <kbd>C</kbd></td><td>Recursos (en el canto, abre el panel) y círculo de quintas</td></tr><tr><td><kbd>Esc</kbd></td><td>Cerrar o salir</td></tr></table></div></div>';
  }

  function importCard() {
    return '<div class="card"><h2>Abrir los cantos</h2><p>Las letras no están a la vista de todos: se abren con la contraseña del grupo y se guardan solo en este dispositivo. Solo se pide la primera vez.</p>' +
      '<input id="pw" class="search" type="password" placeholder="Contraseña del grupo" autocomplete="off" autocapitalize="none" spellcheck="false">' +
      '<p style="margin:12px 0 0"><button class="btn" data-act="unlock">Cargar los cantos</button></p>' +
      (state.msg ? '<p class="msg">' + esc(state.msg) + '</p>' : '') + '</div>';
  }

  // botones Anterior y Siguiente: en vivo, o cuando el canto se abrió desde una lista (la de este domingo, una anterior o del equipo)
  function navRowHtml(s, live) {
    var all = live ? liveIds() : navIds();
    if (!live && !all.length) return '';
    var pi = all.indexOf(s.id), nx = all[(pi >= 0 ? pi : (live ? state.pres.pos : 0)) + 1], nS = nx ? state.byId[nx] : null, pre = live ? 'pres-' : 'nav-';
    if (live && pi >= 0) state.pres.pos = pi;
    var h = '<button class="tb pnav prev" data-act="' + pre + 'prev" aria-label="Canto anterior"' + (pi > 0 ? '' : ' disabled') + '>◀︎<small>Anterior</small></button>';
    if (nS) {
      var na = kEnd(s, shiftOf(s.id)), nb = kStart(nS, shiftOf(nS.id)), nst = kSteps(na, nb), nsame = kSame(na, nb);
      h += '<button class="tb pnav next" data-act="' + pre + 'next" aria-label="Canto siguiente"><small>Siguiente ▶︎' + (pi >= 0 ? ' · ' + (pi + 1) + ' de ' + all.length : '') + '</small><b class="serif">' + esc(nS.titulo) + '</b><span>' + esc(keyTxt(na)) + ' → ' + esc(keyTxt(nb)) + ' · ' + (nsame ? 'mismo tono' : nst === 0 ? 'relativa' : nst === 1 ? 'fácil' : nst === 2 ? 'medio' : 'lejano') + '</span></button>';
    } else h += '<button class="tb pnav next end" disabled><small>Siguiente</small><b class="serif">' + (pi >= 0 ? 'Último canto de la lista' : 'Fuera de la lista') + '</b></button>';
    return h;
  }
  function navMove(d) {
    var r = route(), all = navIds(), i = all.indexOf(Number(r.id)), t = i + d;
    if (i < 0 || t < 0 || t >= all.length) return;
    goReplace('/c/' + all[t] + (r.vl ? '/v' : '/l'));
  }
  /* ---------- aprender: lecciones cortas con práctica, por instrumento. El avance se guarda en este dispositivo ---------- */
  state.learn = LS.get('learn', { done: {}, days: [] });
  if (!state.learn || !state.learn.done) state.learn = { done: {}, days: [] };
  state.lq = null;
  var LN_MAJ = ['C', 'G', 'D', 'A', 'E', 'F', 'Bb', 'Eb', 'Ab'], LN_MIN = ['A', 'E', 'B', 'D', 'G', 'C', 'F', 'F#', 'C#'];
  var LN_PC = ['C', 'C♯|D♭', 'D', 'D♯|E♭', 'E', 'F', 'F♯|G♭', 'G', 'G♯|A♭', 'A', 'A♯|B♭', 'B'];
  function lnR(n) { return Math.floor(Math.random() * n); }
  function lnPick(a) { return a[lnR(a.length)]; }
  function lnShuf(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = lnR(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function lnOk(n) { return !/##|bb/.test(n); }
  // pregunta de opción múltiple (la respuesta correcta se mezcla con las demás) y pregunta de armar notas tocándolas
  function lnMc(q, right, wrongs, why, play) {
    var seen = {}, opts = [right]; seen[right] = 1;
    lnShuf(wrongs).forEach(function (w) { if (!seen[w] && opts.length < 4) { seen[w] = 1; opts.push(w); } });
    opts = lnShuf(opts);
    return { t: 'mc', q: q, opts: opts, a: opts.indexOf(right), why: why || '', play: play || null };
  }
  function lnBuild(q, notes, ordered, why, play) { return { t: 'build', q: q, notes: notes, pcs: notes.map(noteIdx), ordered: ordered, why: why || '', play: play || null }; }
  function lnPool(pool, n) { return lnShuf(pool).slice(0, n).map(function (p) { return lnMc(p[0], p[1], p[2], p[3]); }); }
  function lnRep(fn, n) { var out = [], i; for (i = 0; i < n; i++) out.push(fn(i)); return out; }
  function lnScaleSemis(defs) { return defs.map(function (d) { return d[1]; }).concat([12]); }
  var TRI_T = { mayor: { s: [0, 4, 7], d: [1, 3, 5], suf: '', n: 'mayor' }, menor: { s: [0, 3, 7], d: [1, 3, 5], suf: 'm', n: 'menor' }, dim: { s: [0, 3, 6], d: [1, 3, 5], suf: 'dim', n: 'disminuido' }, aum: { s: [0, 4, 8], d: [1, 3, 5], suf: 'aug', n: 'aumentado' } };
  var SEV_T = { maj7: { s: [0, 4, 7, 11], suf: 'maj7' }, dom7: { s: [0, 4, 7, 10], suf: '7' }, m7: { s: [0, 3, 7, 10], suf: 'm7' }, m7b5: { s: [0, 3, 6, 10], suf: 'm7b5' } };
  var LN_NAT = ['C', 'D', 'E', 'G', 'A'];                 // raíces sin bemoles para acordes disminuidos y aumentados
  function lnChordNotes(root, T) { return T.s.map(function (x, i) { var deg = T.d ? T.d[i] : [1, 3, 5, 7][i]; return spellDeg(root, deg, x); }); }
  function lnMids(root, T) { var b = 55 + ((noteIdx(root) + 5) % 12); return T.s.map(function (x) { return b + x; }); }

  /* --- generadores de preguntas --- */
  function gScaleBuild(minor) {
    var root = lnPick(minor ? LN_MIN : LN_MAJ), defs = minor ? MODES[5].d : D_MAJ, notes = notesOf(root, defs);
    return lnBuild('Arma la escala de <b>' + acc(root) + (minor ? ' menor' : ' mayor') + '</b>. Toca las 7 notas en orden, empezando por ' + acc(root) + '.', notes, true,
      (minor ? 'Menor natural: T – S – T – T – S – T – T.' : 'Mayor: T – T – S – T – T – T – S.') + ' Sus notas: ' + notes.map(acc).join(' '), { r: noteIdx(root), s: lnScaleSemis(defs) });
  }
  function gScaleDeg(minor) {
    var root = lnPick(minor ? LN_MIN : LN_MAJ), defs = minor ? MODES[5].d : D_MAJ, notes = notesOf(root, defs), k = 1 + lnR(6), right = acc(notes[k]);
    var wr = notes.filter(function (n, i) { return i !== k; }).map(acc);
    return lnMc('¿Cuál es la <b>' + (k + 1) + '.ª nota</b> de la escala de <b>' + acc(root) + (minor ? ' menor' : ' mayor') + '</b>?', right, wr, 'La escala es: ' + notes.map(acc).join(' ') + '.');
  }
  var LN_REL_W = [3, 5, 4, 6];
  function gRelative() {
    var minor = lnR(2) === 1, root = lnPick(minor ? LN_MIN : LN_MAJ), notes = notesOf(root, minor ? MODES[5].d : D_MAJ);
    if (!minor) return lnMc('¿Cuál es la <b>relativa menor</b> de <b>' + acc(root) + ' mayor</b>?', acc(notes[5]) + 'm', [notes[1], notes[2], notes[3], notes[4]].map(function (n) { return acc(n) + 'm'; }), 'La relativa menor empieza en el 6.º grado: ' + acc(root) + ' mayor y ' + acc(notes[5]) + 'm comparten las mismas notas.');
    return lnMc('¿Cuál es la <b>relativa mayor</b> de <b>' + acc(root) + ' menor</b>?', acc(notes[2]), [notes[1], notes[3], notes[4], notes[5]].map(acc), 'La relativa mayor empieza en el 3.er grado de la menor: ' + acc(root) + 'm y ' + acc(notes[2]) + ' mayor comparten las mismas notas.');
  }
  var LN_INT = [{ n: 2, s: 1, t: '2.ª menor' }, { n: 2, s: 2, t: '2.ª mayor' }, { n: 3, s: 3, t: '3.ª menor' }, { n: 3, s: 4, t: '3.ª mayor' }, { n: 4, s: 5, t: '4.ª justa' }, { n: 4, s: 6, t: '4.ª aumentada' }, { n: 5, s: 6, t: '5.ª disminuida' }, { n: 5, s: 7, t: '5.ª justa' }, { n: 6, s: 8, t: '6.ª menor' }, { n: 6, s: 9, t: '6.ª mayor' }, { n: 7, s: 10, t: '7.ª menor' }, { n: 7, s: 11, t: '7.ª mayor' }, { n: 8, s: 12, t: 'octava' }];
  var LN_INT_B = [2, 3, 4, 7, 12];                          // básicos: índices de LN_INT (3.ª menor, 3.ª mayor, 4.ª justa, 5.ª justa, octava)
  function gInterval(basic) {
    var pool = basic ? LN_INT_B.map(function (i) { return LN_INT[i]; }) : LN_INT.filter(function (x) { return x.s !== 6; }), it = lnPick(pool), root = lnPick(LN_MAJ), top = spellDeg(root, it.n, it.s);
    return lnMc('¿Qué intervalo hay entre <b>' + acc(root) + '</b> y <b>' + acc(top) + '</b> (subiendo)?', it.t, pool.map(function (x) { return x.t; }).concat(['2.ª mayor']), acc(root) + ' → ' + acc(top) + ' son ' + it.s + ' semitonos: ' + it.t + '.', { m: [60 + noteIdx(root), 60 + noteIdx(root) + it.s] });
  }
  function gIntervalNote(basic) {
    var pool = basic ? LN_INT_B.map(function (i) { return LN_INT[i]; }).filter(function (x) { return x.n !== 8; }) : LN_INT.filter(function (x) { return x.s !== 6 && x.n < 8; }), it = lnPick(pool), root = lnPick(LN_MAJ), right = spellDeg(root, it.n, it.s);
    var wr = [spellDeg(root, it.n, it.s + 1), spellDeg(root, it.n, it.s - 1), spellDeg(root, it.n + 1, it.s), spellDeg(root, it.n - 1, it.s)].filter(lnOk).map(acc);
    return lnMc('¿Qué nota queda una <b>' + it.t + '</b> arriba de <b>' + acc(root) + '</b>?', acc(right), wr, it.t + ' = ' + it.s + ' semitonos. Desde ' + acc(root) + ' llegas a ' + acc(right) + '.');
  }
  function gTriadBuild(types, ordered) {
    var ty = lnPick(types), T = TRI_T[ty], root = lnPick(ty === 'dim' || ty === 'aum' ? LN_NAT : LN_MAJ), notes = lnChordNotes(root, T);
    return lnBuild('Arma el acorde <b>' + acc(root + T.suf) + '</b> (' + T.n + '). Toca sus 3 notas' + (ordered ? ' en orden, de abajo hacia arriba.' : '.'), notes, !!ordered,
      acc(root + T.suf) + ' = ' + notes.map(acc).join(' – ') + '. Fórmula: ' + (ty === 'mayor' ? '1 – 3 – 5' : ty === 'menor' ? '1 – ♭3 – 5' : ty === 'dim' ? '1 – ♭3 – ♭5' : '1 – 3 – ♯5') + '.', { m: lnMids(root, T) });
  }
  function gTriadName(types) {
    var ty = lnPick(types), T = TRI_T[ty], root = lnPick(ty === 'dim' || ty === 'aum' ? LN_NAT : LN_MAJ), notes = lnChordNotes(root, T);
    return lnMc('¿Qué tipo de acorde forman <b>' + notes.map(acc).join(' – ') + '</b>?', T.n.charAt(0).toUpperCase() + T.n.slice(1), ['Mayor', 'Menor', 'Disminuido', 'Aumentado'].filter(function (x) { return x.toLowerCase() !== T.n; }), 'Mira la 3.ª y la 5.ª desde ' + acc(root) + ': es un acorde ' + T.n + '.', { m: lnMids(root, T) });
  }
  function gEarTriad() {
    var ty = lnPick(['mayor', 'menor']), T = TRI_T[ty], root = lnPick(LN_MAJ);
    return lnMc('Escucha el acorde. ¿Suena <b>mayor</b> o <b>menor</b>?', ty === 'mayor' ? 'Mayor' : 'Menor', [ty === 'mayor' ? 'Menor' : 'Mayor'], 'Era ' + acc(root + T.suf) + ': ' + (ty === 'mayor' ? 'la 3.ª mayor lo hace sonar brillante.' : 'la 3.ª menor lo hace sonar triste o serio.'), { m: lnMids(root, T), ear: 1 });
  }
  function gEarScale() {
    var minor = lnR(2) === 1, root = lnPick(minor ? LN_MIN : LN_MAJ), defs = minor ? MODES[5].d : D_MAJ;
    return lnMc('Escucha la escala. ¿Es <b>mayor</b> o <b>menor</b>?', minor ? 'Menor' : 'Mayor', [minor ? 'Mayor' : 'Menor'], 'Era ' + acc(root) + (minor ? ' menor natural (sonido serio, íntimo).' : ' mayor (sonido claro y alegre).'), { r: noteIdx(root), s: lnScaleSemis(defs), ear: 1 });
  }
  function lnChord(r) { return acc(r.root + (r.tri === 'dim' ? 'dim' : r.tri)); }
  function gDegree(minor, set) {
    var root = lnPick(minor ? LN_MIN : LN_MAJ), rows = diatonic(root, minor), k = lnPick(set || [0, 1, 2, 3, 4, 5, 6]);
    return lnMc('En <b>' + acc(root) + (minor ? ' menor' : ' mayor') + '</b>, ¿qué acorde es el <b>' + acc(rows[k].roman) + '</b>?', lnChord(rows[k]), rows.filter(function (x, i) { return i !== k; }).map(lnChord),
      'Los acordes de ' + acc(root) + (minor ? ' menor' : ' mayor') + ' son: ' + rows.map(function (r) { return r.roman + ' = ' + lnChord(r); }).join(' · ') + '.');
  }
  function gRoman(minor) {
    var root = lnPick(minor ? LN_MIN : LN_MAJ), rows = diatonic(root, minor), k = lnR(7);
    return lnMc('En <b>' + acc(root) + (minor ? ' menor' : ' mayor') + '</b>, el acorde <b>' + lnChord(rows[k]) + '</b> es el grado…', acc(rows[k].roman), rows.filter(function (x, i) { return i !== k; }).map(function (r) { return acc(r.roman); }),
      lnChord(rows[k]) + ' es el ' + (k + 1) + '.º acorde de la tonalidad, por eso se escribe ' + acc(rows[k].roman) + '. (Mayúscula = mayor, minúscula = menor.)');
  }
  var LN_PROGS = [['I', 'V', 'vi', 'IV'], ['I', 'IV', 'V'], ['vi', 'IV', 'I', 'V'], ['ii', 'V', 'I'], ['I', 'vi', 'IV', 'V'], ['I', 'IV', 'vi', 'V']];
  function lnProgIn(root, p) { var rows = diatonic(root, false); return p.map(function (r) { return lnChord(rows[ROMAN_M.indexOf(r)]); }).join(' – '); }
  function gProg() {
    var p = lnPick(LN_PROGS), root = lnPick(LN_MAJ), right = lnProgIn(root, p), others = LN_MAJ.filter(function (x) { return x !== root; });
    return lnMc('En <b>' + acc(root) + ' mayor</b>, la progresión <b>' + p.join(' – ') + '</b> es:', right, lnShuf(others).slice(0, 4).map(function (r) { return lnProgIn(r, p); }), 'Cada número es un grado de ' + acc(root) + ' mayor: ' + p.join(' – ') + ' = ' + right + '.');
  }
  function gSeventh(ordered) {
    var key = lnPick(['maj7', 'dom7', 'm7', 'm7b5']), T = SEV_T[key], root = lnPick(key === 'm7b5' ? LN_NAT : LN_MAJ), notes = lnChordNotes(root, T);
    var f = { maj7: '1 – 3 – 5 – 7', dom7: '1 – 3 – 5 – ♭7', m7: '1 – ♭3 – 5 – ♭7', m7b5: '1 – ♭3 – ♭5 – ♭7' }[key];
    return lnBuild('Arma el acorde <b>' + acc(root + T.suf) + '</b>. Toca sus 4 notas' + (ordered ? ' en orden.' : '.'), notes, !!ordered, acc(root + T.suf) + ' = ' + notes.map(acc).join(' – ') + '. Fórmula: ' + f + '.', { m: lnMids(root, T) });
  }
  function gSeventhName() {
    var key = lnPick(['maj7', 'dom7', 'm7', 'm7b5']), T = SEV_T[key], root = lnPick(key === 'm7b5' ? LN_NAT : LN_MAJ), notes = lnChordNotes(root, T);
    return lnMc('¿Qué acorde forman <b>' + notes.map(acc).join(' – ') + '</b>?', acc(root + T.suf), Object.keys(SEV_T).filter(function (k) { return k !== key; }).map(function (k) { return acc(root + SEV_T[k].suf); }), acc(root + T.suf) + ' = ' + notes.map(acc).join(' – ') + '. Fíjate en la 3.ª y en la 7.ª: ' + acc(notes[1]) + ' y ' + acc(notes[3]) + '.', { m: lnMids(root, T) });
  }
  var LN_SH = ['F', 'C', 'G', 'D', 'A', 'E', 'B'], LN_FL = ['B', 'E', 'A', 'D', 'G', 'C', 'F'], LN_KS = [['C', 0], ['G', 1], ['D', 2], ['A', 3], ['E', 4], ['F', -1], ['Bb', -2], ['Eb', -3], ['Ab', -4]];
  function lnKsTxt(n) { return n === 0 ? 'Ninguno' : n > 0 ? n + (n === 1 ? ' sostenido' : ' sostenidos') + ': ' + LN_SH.slice(0, n).map(function (x) { return x + '♯'; }).join(', ') : -n + (n === -1 ? ' bemol' : ' bemoles') + ': ' + LN_FL.slice(0, -n).map(function (x) { return x + '♭'; }).join(', '); }
  function gKeySig() {
    var k = lnPick(LN_KS), others = LN_KS.filter(function (x) { return x !== k; });
    if (lnR(2) === 0 || k[1] === 0) return lnMc('¿Cuántos sostenidos o bemoles tiene <b>' + acc(k[0]) + ' mayor</b>?', lnKsTxt(k[1]), others.map(function (x) { return lnKsTxt(x[1]); }), 'Cada tonalidad mayor tiene su armadura. ' + acc(k[0]) + ' mayor → ' + lnKsTxt(k[1]) + '.');
    return lnMc('¿Qué tonalidad mayor tiene <b>' + lnKsTxt(k[1]).replace(/:.*$/, '').toLowerCase() + '</b>?', acc(k[0]) + ' mayor', others.map(function (x) { return acc(x[0]) + ' mayor'; }), 'La armadura de ' + acc(k[0]) + ' mayor es: ' + lnKsTxt(k[1]) + '.');
  }
  function gFifth() {
    var root = lnPick(LN_MAJ), up = lnR(2) === 0, n = up ? 5 : 4, s = up ? 7 : 5, right = spellDeg(root, n, s);
    var wr = [spellDeg(root, up ? 4 : 5, up ? 5 : 7), spellDeg(root, 3, 4), spellDeg(root, 6, 9), spellDeg(root, 2, 2)].filter(lnOk).map(acc);
    return lnMc('En el círculo de quintas, ¿qué nota queda una <b>' + (up ? '5.ª' : '4.ª') + ' justa</b> arriba de <b>' + acc(root) + '</b>?', acc(right), wr, (up ? 'Quinta justa = 7 semitonos' : 'Cuarta justa = 5 semitonos') + ': ' + acc(root) + ' → ' + acc(right) + '.');
  }
  function gModeQ() {
    var i = lnPick([0, 1, 3, 4, 5]), m = MODES[i], kind = lnR(3);
    if (kind === 0) return lnMc('¿Qué modo es este? <i>«' + esc(m.s) + '»</i>', m.n, MODES.filter(function (x) { return x !== m; }).map(function (x) { return x.n; }), m.n + ': ' + m.q + '.');
    if (kind === 1) return lnMc('¿En qué grado de la escala mayor empieza el modo <b>' + m.n + '</b>?', MODE_BY_DEG.indexOf(m.n) + 1 + '.º', [1, 2, 3, 4, 5, 6, 7].filter(function (d) { return d !== MODE_BY_DEG.indexOf(m.n) + 1; }).map(function (d) { return d + '.º'; }), 'Los modos son la misma escala mayor, empezando en otro grado: ' + MODE_BY_DEG.map(function (n, j) { return (j + 1) + '.º ' + n; }).join(' · ') + '.');
    var withT = MODES.filter(function (x) { return x.t; }), mt = lnPick(withT);
    return lnMc('¿Con qué se asocia, en nuestro plan, el modo <b>' + mt.n + '</b>?', mt.t, withT.filter(function (x) { return x !== mt; }).map(function (x) { return x.t; }), mt.n + ' → ' + mt.t + '. ' + mt.u);
  }
  function gModeBuild() {
    var i = lnPick([1, 3, 4]), m = MODES[i], root = lnPick(LN_MAJ), notes = notesOf(root, m.d);
    return lnBuild('Arma el modo <b>' + m.n + '</b> de <b>' + acc(root) + '</b>. Toca las 7 notas en orden.', notes, true, m.n + ' de ' + acc(root) + ': ' + notes.map(acc).join(' ') + ' (fórmula ' + formula(m.d) + ').', { r: noteIdx(root), s: lnScaleSemis(m.d) });
  }
  function gPentBuild() {
    var minor = lnR(2) === 1, root = lnPick(minor ? LN_MIN : LN_MAJ), defs = minor ? D_PENT_MIN : D_PENT_MAJ, notes = notesOf(root, defs);
    return lnBuild('Arma la <b>pentatónica ' + (minor ? 'menor' : 'mayor') + '</b> de <b>' + acc(root) + '</b>. Toca las 5 notas en orden.', notes, true, 'Pentatónica ' + (minor ? 'menor' : 'mayor') + ' = ' + formula(defs) + ': ' + notes.map(acc).join(' ') + '.', { r: noteIdx(root), s: lnScaleSemis(defs) });
  }
  function gChrom() {
    var root = lnPick(['C', 'D', 'E', 'F', 'G', 'A']), ri = noteIdx(root), n = 3 + lnR(3), names = [];
    for (var i = 1; i <= n; i++) names.push(SHARP[(ri + i) % 12]);
    return lnBuild('Empieza en <b>' + acc(root) + '</b> y sube <b>' + n + ' semitonos</b>, uno por uno. Toca cada nota en orden (si hay dos nombres, vale cualquiera).', names, true, 'Cada semitono es la nota vecina: ' + names.map(acc).join(' → ') + '.', { r: ri, s: [0].concat(names.map(function (x, j) { return j + 1; })) });
  }
  // armonía
  function gInversion() {
    var root = lnPick(LN_MAJ), third = spellDeg(root, 3, 4), fifth = spellDeg(root, 5, 7), kind = lnR(3);
    if (kind === 0) { var b = lnR(2) === 0; return lnMc('En el acorde <b>' + acc(root + '/' + (b ? third : fifth)) + '</b>, ¿qué nota toca el bajo?', acc(b ? third : fifth), [root, b ? fifth : third, spellDeg(root, 2, 2)].map(acc), 'Lo que va después de la diagonal es la nota del bajo.'); }
    if (kind === 1) return lnMc('<b>' + acc(root + '/' + third) + '</b> es un acorde de ' + acc(root) + ' en…', '1.ª inversión (la 3.ª en el bajo)', ['Estado fundamental (la raíz en el bajo)', '2.ª inversión (la 5.ª en el bajo)', 'Inversión de la 7.ª'], 'Con la 3.ª en el bajo es 1.ª inversión.');
    return lnMc('<b>' + acc(root + '/' + fifth) + '</b> es un acorde de ' + acc(root) + ' en…', '2.ª inversión (la 5.ª en el bajo)', ['Estado fundamental (la raíz en el bajo)', '1.ª inversión (la 3.ª en el bajo)', 'Inversión de la 7.ª'], 'Con la 5.ª en el bajo es 2.ª inversión.');
  }
  function gTranspose() {
    var p = lnPick(LN_PROGS), a = lnPick(LN_MAJ), b = lnPick(LN_MAJ.filter(function (x) { return x !== a; })), right = lnProgIn(b, p), others = LN_MAJ.filter(function (x) { return x !== a && x !== b; });
    return lnMc('Esta progresión está en <b>' + acc(a) + '</b>: <b>' + lnProgIn(a, p) + '</b>. ¿Cómo queda en <b>' + acc(b) + '</b>?', right, lnShuf(others).slice(0, 4).map(function (r) { return lnProgIn(r, p); }), 'Mantienes los mismos grados (' + p.join(' – ') + ') y cambias la tonalidad: ' + right + '.');
  }
  function gCapo() {
    var shape = lnPick(['C', 'G', 'D', 'A', 'E']), capo = 1 + lnR(5), ri = (noteIdx(shape) + capo) % 12, right = MAJ_NAME[ri];
    return lnMc('Tocas la forma de <b>' + shape + '</b> con el capo en el traste <b>' + capo + '</b>. ¿Qué acorde suena?', acc(right), [1, 2, 3, 4, -1, -2].map(function (d) { return acc(MAJ_NAME[(ri + d + 12) % 12]); }), 'Cada traste del capo sube medio tono: ' + acc(shape) + ' + ' + capo + ' = ' + acc(right) + '.');
  }
  // melodía (vientos)
  var LN_WIND = ['alto', 'tenor', 'soprano', 'trompeta', 'flauta'];
  function lnInst() { var k = VI ? state.inst : G0; return VINST[k] && k !== 'concierto' ? k : lnPick(['alto', 'trompeta', 'tenor', 'flauta']); }
  function gTransInst() {
    var ik = lnInst(), I = VINST[ik], w = I.w, ci = lnR(12), conc = MAJ_NAME[ci], wr = MAJ_NAME[(ci + w) % 12];
    var how = w === 0 ? 'La flauta suena como se lee: no se transpone nada.' : 'Con ' + I.n.toLowerCase() + ' (' + I.t + ') se lee ' + (w <= 6 ? 'subiendo ' + w + ' semitonos' : 'bajando ' + (12 - w) + ' semitonos (o subiendo ' + w + ')') + ' respecto a como suena.';
    if (lnR(2) === 0) {
      var wrong = [conc, MAJ_NAME[(ci + 2) % 12], MAJ_NAME[(ci + 9) % 12], MAJ_NAME[(ci + 5) % 12], MAJ_NAME[(ci + 3) % 12]].filter(function (x) { return x !== wr || w === 0; });
      return lnMc('El canto está en <b>' + acc(conc) + '</b> (así suena, en concierto). ¿En qué tono lo lees con <b>' + I.n.toLowerCase() + '</b> (' + I.t + ')?', acc(wr), wrong.map(acc), how + ' ' + acc(conc) + ' → ' + acc(wr) + '.');
    }
    var rd = MAJ_NAME[lnR(12)], real = MAJ_NAME[(noteIdx(rd) - w + 120) % 12];
    return lnMc('Con <b>' + I.n.toLowerCase() + '</b> (' + I.t + ') lees una nota <b>' + acc(rd) + '</b>. ¿Qué nota suena en realidad (en concierto)?', acc(real), [rd, MAJ_NAME[(noteIdx(rd) + 2) % 12], MAJ_NAME[(noteIdx(rd) + 9) % 12], MAJ_NAME[(noteIdx(rd) + 5) % 12], MAJ_NAME[(noteIdx(rd) + 10) % 12]].filter(function (x) { return x !== real || w === 0; }).map(acc), how + ' Lees ' + acc(rd) + ' y suena ' + acc(real) + '.');
  }
  function gVoice(steps) {
    var root = lnPick(LN_MAJ), ti = noteIdx(root), fl = useFlats(ti, false), deg = steps === 4 && lnR(2) === 0 ? 6 : lnR(7), pc = (ti + SC_MAJ[deg]) % 12, h = harmPc(pc, ti, false, steps, false), right = spell(h.pc, fl), semis = (h.pc - pc + 12) % 12;
    var wr = [spell((pc + 3) % 12, fl), spell((pc + 4) % 12, fl), spell((pc + 7) % 12, fl), spell((pc + 5) % 12, fl), spell((pc + 2) % 12, fl)].filter(function (x) { return x !== right; });
    var why = 'En ' + acc(root) + ' mayor, de ' + acc(spell(pc, fl)) + ' a ' + acc(right) + ' hay ' + semis + ' semitonos' + (steps === 2 ? (semis === 3 ? ': 3.ª menor.' : ': 3.ª mayor.') : (h.dim ? ': 5.ª disminuida (por eso en la app hay un botón para cambiarla a justa).' : ': 5.ª justa.')) + ' Se toca la nota de la escala que está dos (3.ª) o cuatro (5.ª) grados arriba.';
    return lnMc('En <b>' + acc(root) + ' mayor</b>, si la melodía toca <b>' + acc(spell(pc, fl)) + '</b>, ¿qué nota toca la <b>' + (steps === 2 ? '2.ª voz (3.ª arriba)' : '3.ª voz (5.ª arriba)') + '</b>, dentro de la escala?', acc(right), wr.map(acc), why);
  }

  /* --- el camino: pistas y lecciones --- */
  var LN_TRACKS = [['teo', 'Teoría para todos', 'Lo que todo músico del equipo necesita'], ['arm', 'Armonía', 'Teclado, guitarra y bajo'], ['mel', 'Melodía', 'Vientos: tu instrumento y tu tono'], ['par', 'Leer partituras', 'Tronco común: de cero a leer una partitura'], ['rit', 'Ritmo', 'Batería y el pulso del grupo'], ['avz', 'Armonía avanzada', 'Dominantes, notas de paso, acordes prestados y más']];
  var LN_LV = { 1: 'Básico', 2: 'Intermedio', 3: 'Avanzado' };
  var LN_L = [
    { id: 't1', tr: 'teo', lv: 1, t: 'Las notas y los semitonos', d: 'Las 12 notas, tonos y semitonos',
      intro: ['Hay <b>12 notas</b> distintas. Después de la 12.ª, todo se repite una octava más arriba.', 'La distancia más pequeña es el <b>semitono</b> (una tecla del piano a la siguiente, un traste de la guitarra). Dos semitonos hacen un <b>tono</b>.', 'Un <b>sostenido (♯)</b> sube la nota un semitono; un <b>bemol (♭)</b> la baja un semitono. C♯ y D♭ son la misma tecla con dos nombres.', 'Entre <b>E–F</b> y <b>B–C</b> hay un semitono: no hay tecla negra en medio.'],
      fx: 'C  C♯  D  D♯  E  F  F♯  G  G♯  A  A♯  B', demo: [{ l: 'Las 12 notas, de C a B', r: 0, s: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }],
      qs: function () { return lnPool([
        ['¿Cuántas notas distintas hay antes de que se repitan?', '12', ['7', '8', '10'], '7 naturales y 5 alteradas (♯/♭) dan 12 notas.'],
        ['¿Cuántos semitonos tiene un tono?', '2', ['1', '3', '4'], 'Un tono = 2 semitonos.'],
        ['Entre E y F hay…', 'un semitono', ['un tono', 'dos tonos', 'una nota en medio'], 'E–F y B–C son semitonos: no hay tecla negra en medio.'],
        ['Entre C y D hay…', 'un tono', ['un semitono', 'tres semitonos', 'medio tono'], 'Entre C y D está C♯/D♭: son 2 semitonos, un tono.'],
        ['Un sostenido (♯)…', 'sube la nota un semitono', ['baja la nota un semitono', 'sube la nota un tono', 'no cambia la nota'], '♯ sube y ♭ baja, siempre un semitono.'],
        ['Un bemol (♭)…', 'baja la nota un semitono', ['sube la nota un semitono', 'baja la nota un tono', 'no cambia la nota'], '♭ baja y ♯ sube, siempre un semitono.'],
        ['C♯ y D♭ son…', 'la misma nota con dos nombres', ['notas distintas', 'dos notas a un tono', 'dos octavas'], 'Se llaman enarmónicas: suenan igual.'],
        ['¿Entre qué par de notas naturales hay semitono?', 'B – C', ['C – D', 'D – E', 'G – A'], 'Los semitonos naturales son E–F y B–C.'],
        ['Un semitono arriba de B es…', 'C', ['C♯', 'B♯ (una nota distinta)', 'D'], 'B–C es semitono: no hay nota en medio.'],
        ['Un tono arriba de E es…', 'F♯', ['F', 'G', 'G♭'], 'E → F (semitono) → F♯ (otro semitono) = un tono.']], 4).concat(lnRep(gChrom, 2), lnRep(function () { return lnMc('¿Cuántos semitonos hay en <b>3 tonos</b>?', '6', ['3', '5', '8'], '3 tonos × 2 semitonos = 6.'); }, 1), lnRep(function () { return lnMc('Si subes <b>5 semitonos</b> desde C llegas a…', 'F', ['E', 'G', 'D'], 'C → C♯ → D → D♯ → E → F.'); }, 1)); } },
    { id: 't2', tr: 'teo', lv: 1, t: 'La escala mayor', d: 'Fórmula y grados',
      intro: ['La escala mayor tiene <b>7 notas</b> y suena clara y alegre, como llegar a casa.', 'Se construye siempre igual, con esta fórmula de tonos (T) y semitonos (S):', 'Ejemplo en C: C D E F G A B C. Los dos semitonos caen entre la 3.ª y la 4.ª nota y entre la 7.ª y la 8.ª.', 'Cada nota es un <b>grado</b>: 1 = tónica (la «casa»), 4 = subdominante, 5 = dominante.'],
      fx: 'T – T – S – T – T – T – S', demo: [{ l: 'C mayor', r: 0, s: [0, 2, 4, 5, 7, 9, 11, 12] }, { l: 'D mayor', r: 2, s: [0, 2, 4, 5, 7, 9, 11, 12] }],
      qs: function () { return lnRep(function () { return gScaleBuild(false); }, 3).concat(lnRep(function () { return gScaleDeg(false); }, 2), lnPool([
        ['¿Cuál es la fórmula (tonos y semitonos) de la escala mayor?', 'T – T – S – T – T – T – S', ['T – S – T – T – S – T – T', 'T – T – T – S – T – T – S', 'S – T – T – S – T – T – T'], 'Los semitonos (S) caen entre 3–4 y 7–8.'],
        ['¿Entre qué grados de la escala mayor hay semitono?', '3–4 y 7–8', ['1–2 y 5–6', '2–3 y 6–7', '4–5 y 7–8'], 'Por eso E–F y B–C son semitonos en C mayor.'],
        ['El grado 1 de una tonalidad se llama…', 'tónica', ['dominante', 'subdominante', 'mediante'], 'La tónica es la nota «casa» donde el canto descansa.'],
        ['El grado 5 se llama…', 'dominante', ['tónica', 'subdominante', 'sensible'], 'La dominante (5.º grado) pide regresar a la tónica.']], 2), lnRep(gEarScale, 1)).slice(0, 8); } },
    { id: 't3', tr: 'teo', lv: 1, t: 'La escala menor y las relativas', d: 'Menor natural y relativas',
      intro: ['La escala <b>menor natural</b> suena seria, íntima, de recogimiento. También se llama modo eólico.', 'Su fórmula es distinta a la mayor:', 'Frente a la mayor, tiene <b>bajados</b> los grados 3, 6 y 7 (♭3, ♭6, ♭7).', 'Toda escala mayor tiene una <b>relativa menor</b> con las <b>mismas notas</b>: empieza en el 6.º grado. C mayor y A menor usan las mismas notas.'],
      fx: 'T – S – T – T – S – T – T', demo: [{ l: 'A menor', r: 9, s: [0, 2, 3, 5, 7, 8, 10, 12] }, { l: 'C mayor (la relativa)', r: 0, s: [0, 2, 4, 5, 7, 9, 11, 12] }],
      qs: function () { return lnRep(function () { return gScaleBuild(true); }, 2).concat(lnRep(gRelative, 3), lnRep(function () { return gScaleDeg(true); }, 1), lnPool([
        ['¿Cuál es la fórmula de la escala menor natural?', 'T – S – T – T – S – T – T', ['T – T – S – T – T – T – S', 'T – S – T – T – T – S – T', 'S – T – T – S – T – T – T'], 'Los semitonos caen entre 2–3 y 5–6.'],
        ['La relativa menor empieza en el grado… de la mayor', '6.º', ['2.º', '3.º', '4.º'], 'C mayor → 6.º grado = A menor.'],
        ['¿Qué grados bajan en la menor natural respecto a la mayor?', '3.º, 6.º y 7.º', ['2.º, 3.º y 5.º', '4.º y 7.º', 'Solo el 3.º'], 'Menor natural = 1 2 ♭3 4 5 ♭6 ♭7.'],
        ['Una mayor y su relativa menor…', 'comparten las mismas notas', ['no comparten notas', 'suenan igual', 'comparten solo 3 notas'], 'Por eso se pasa de una a otra sin cambiar de armadura.']], 2)).slice(0, 8); } },
    { id: 't4', tr: 'teo', lv: 1, t: 'Intervalos', d: 'La distancia entre dos notas',
      intro: ['Un <b>intervalo</b> es la distancia entre dos notas. Se cuenta con números, <b>empezando la cuenta en la primera nota</b>: de C a E es una 3.ª (C=1, D=2, E=3).', 'Los más importantes: <b>3.ª menor</b> = 3 semitonos · <b>3.ª mayor</b> = 4 · <b>4.ª justa</b> = 5 · <b>5.ª justa</b> = 7 · <b>octava</b> = 12.', 'La 3.ª decide si un acorde suena mayor o menor.'],
      fx: '3.ª m = 3 · 3.ª M = 4 · 4.ª J = 5 · 5.ª J = 7 · 8.ª = 12', demo: [{ l: '3.ª mayor (C–E)', m: [60, 64] }, { l: '3.ª menor (C–E♭)', m: [60, 63] }, { l: '5.ª justa (C–G)', m: [60, 67] }],
      qs: function () { return lnRep(function () { return gInterval(true); }, 3).concat(lnRep(function () { return gIntervalNote(true); }, 3), lnPool([
        ['¿Cuántos semitonos tiene una 3.ª mayor?', '4', ['3', '5', '2'], '3.ª mayor = 4 semitonos; 3.ª menor = 3.'],
        ['¿Cuántos semitonos tiene una 5.ª justa?', '7', ['5', '6', '8'], 'C → G son 7 semitonos.'],
        ['¿Cuántos semitonos hay en una octava?', '12', ['7', '8', '10'], 'Una octava es del C al siguiente C.'],
        ['En los intervalos, la primera nota se cuenta como…', '1', ['0', '2', 'No se cuenta'], 'De C a E: C=1, D=2, E=3 → una 3.ª.']], 2)).slice(0, 8); } },
    { id: 't5', tr: 'teo', lv: 1, t: 'Tríadas: acordes mayores y menores', d: 'Cómo se forma un acorde',
      intro: ['Un <b>acorde</b> son varias notas sonando juntas. El más sencillo es la <b>tríada</b>: 3 notas.', '<b>Mayor</b>: raíz + 3.ª mayor + 5.ª justa → fórmula 1 – 3 – 5. Ejemplo: C – E – G.', '<b>Menor</b>: raíz + 3.ª menor + 5.ª justa → fórmula 1 – ♭3 – 5. Ejemplo: C – E♭ – G.', 'Lo único que cambia es la 3.ª. Esa nota decide si el acorde suena alegre (mayor) o triste/serio (menor).'],
      fx: 'Mayor: 1 – 3 – 5   ·   Menor: 1 – ♭3 – 5', demo: [{ l: 'C mayor', m: [60, 64, 67] }, { l: 'C menor', m: [60, 63, 67] }],
      qs: function () { return lnRep(function () { return gTriadBuild(['mayor', 'menor'], false); }, 3).concat(lnRep(function () { return gTriadName(['mayor', 'menor']); }, 2), lnRep(gEarTriad, 3)); } },
    { id: 't6', tr: 'teo', lv: 2, t: 'Los acordes de una tonalidad', d: 'El campo armónico: I ii iii IV V vi vii°',
      intro: ['Sobre cada nota de la escala se forma un acorde usando solo notas de esa escala. Salen <b>7 acordes</b>, y se nombran con números romanos (<b>grados</b>).', 'En una tonalidad <b>mayor</b>: <b>I</b> mayor · <b>ii</b> menor · <b>iii</b> menor · <b>IV</b> mayor · <b>V</b> mayor · <b>vi</b> menor · <b>vii°</b> disminuido.', 'Mayúscula = acorde mayor, minúscula = menor. Los tres principales (<b>I, IV y V</b>) son mayores. En C: C, F y G.', 'En C mayor: C · Dm · Em · F · G · Am · Bdim.'],
      fx: 'I  ii  iii  IV  V  vi  vii°', demo: [{ l: 'C – F – G – C', m: [60, 64, 67] }],
      qs: function () { return lnRep(function () { return gDegree(false); }, 3).concat(lnRep(function () { return gRoman(false); }, 3), lnRep(function () { return gDegree(true, [0, 3, 4]); }, 1), lnPool([['¿Qué acordes de la tonalidad mayor son menores?', 'ii, iii y vi', ['I, IV y V', 'IV, V y vii°', 'I, iii y V'], 'Los menores son ii, iii y vi (minúsculas).']], 1)); } },
    { id: 't7', tr: 'teo', lv: 2, t: 'Progresiones y cadencias', d: 'Cómo se mueven los acordes',
      intro: ['Una <b>progresión</b> es una secuencia de acordes. Se escribe con grados para poder tocarla en cualquier tono.', 'Funciones: la <b>tónica (I)</b> es reposo; la <b>subdominante (IV)</b> se aleja; la <b>dominante (V)</b> crea tensión y pide volver al I.', 'Progresiones muy usadas en alabanza: <b>I – V – vi – IV</b> · <b>vi – IV – I – V</b> · <b>I – IV – V</b> · <b>ii – V – I</b>.', 'Practícalas en la pantalla <b>Práctica</b>: elige un tono y se transponen solas.'],
      fx: 'I – V – vi – IV', demo: [],
      qs: function () { return lnRep(gProg, 4).concat(lnPool([
        ['El acorde V (dominante) casi siempre quiere ir…', 'al I (tónica)', ['al IV', 'al ii', 'al vii°'], 'Crea tensión que se resuelve al llegar al I.'],
        ['La función de «reposo» la hace el acorde…', 'I (tónica)', ['V (dominante)', 'IV (subdominante)', 'ii'], 'La tónica es la casa donde se descansa.'],
        ['I – V – vi – IV es…', 'una de las progresiones más usadas en alabanza', ['una escala', 'un modo', 'un intervalo'], 'Son cuatro acordes que aparecen en cientos de cantos.'],
        ['El acorde IV tiene función de…', 'subdominante', ['tónica', 'dominante', 'sensible'], 'IV es subdominante: se aleja del reposo.']], 3), lnRep(function () { return gDegree(false, [1, 4, 5]); }, 1)); } },
    { id: 't8', tr: 'teo', lv: 2, t: 'Acordes con séptima', d: 'maj7, 7, m7 y m7♭5',
      intro: ['Si a la tríada le agregas la <b>7.ª</b> nota, tienes un acorde con séptima: más color y suavidad.', '<b>maj7</b> (mayor con 7.ª mayor): 1 – 3 – 5 – 7 · suena soñador. <b>7</b> (dominante): 1 – 3 – 5 – ♭7 · tensión que pide resolver. <b>m7</b> (menor con 7.ª): 1 – ♭3 – 5 – ♭7 · cálido. <b>m7♭5</b>: 1 – ♭3 – ♭5 – ♭7.', 'En la tonalidad mayor: <b>Imaj7, IVmaj7</b> · <b>V7</b> · <b>ii7, iii7, vi7</b> · <b>vii m7♭5</b>.'],
      fx: 'maj7: 1 3 5 7  ·  7: 1 3 5 ♭7  ·  m7: 1 ♭3 5 ♭7', demo: [{ l: 'Cmaj7', m: [60, 64, 67, 71] }, { l: 'C7', m: [60, 64, 67, 70] }, { l: 'Cm7', m: [60, 63, 67, 70] }],
      qs: function () { return lnRep(function () { return gSeventh(false); }, 3).concat(lnRep(gSeventhName, 3), lnPool([
        ['En la tonalidad mayor, ¿qué acorde con 7.ª es el V?', 'Dominante (7)', ['maj7', 'm7', 'm7♭5'], 'El V lleva la 7.ª menor: V7.'],
        ['El acorde maj7 tiene…', '7.ª mayor', ['7.ª menor', 'no tiene 7.ª', '6.ª'], 'Cmaj7 = C E G B (la B es la 7.ª mayor).']], 2)).slice(0, 8); } },
    { id: 't9', tr: 'teo', lv: 2, t: 'El círculo de quintas', d: 'Armaduras y tonos vecinos',
      intro: ['El <b>círculo de quintas</b> ordena las 12 tonalidades: cada paso <b>a la derecha</b> sube una quinta y agrega un sostenido; cada paso <b>a la izquierda</b> sube una cuarta y agrega un bemol.', 'Orden: C (0) · G (1♯) · D (2♯) · A (3♯) · E (4♯) · … y por el otro lado F (1♭) · B♭ (2♭) · E♭ (3♭) · A♭ (4♭).', 'Los <b>tonos vecinos</b> comparten casi todas sus notas: por eso es fácil pasar de uno a otro en un cambio de tono. La app tiene el círculo en <b>Recursos</b>.'],
      fx: 'C → G → D → A → E (un ♯ más cada vez)', demo: [],
      qs: function () { return lnRep(gKeySig, 4).concat(lnRep(gFifth, 2), lnPool([
        ['Al ir a la derecha en el círculo de quintas…', 'se agrega un sostenido', ['se agrega un bemol', 'se quita una nota', 'no cambia nada'], 'C → G → D: cada paso suma un ♯.'],
        ['Los tonos vecinos en el círculo…', 'comparten casi todas las notas', ['no comparten notas', 'suenan igual', 'tienen la misma tónica'], 'Por eso el cambio de tono entre vecinos es fácil.'],
        ['La relativa menor de C mayor es…', 'Am', ['Em', 'Dm', 'Gm'], 'Am usa las mismas notas que C mayor.']], 2)).slice(0, 8); } },
    { id: 't10', tr: 'teo', lv: 3, t: 'Los modos', d: 'Jónico, dórico, lidio… y qué provoca cada uno',
      intro: ['Los <b>modos</b> son la misma escala mayor empezando en otro grado: 1 jónico · 2 dórico · 3 frigio · 4 lidio · 5 mixolidio · 6 eólico · 7 locrio.', 'Cada uno tiene su sonido. En nuestro plan: <b>Lidio</b> = adoración, asombro · <b>Mixolidio</b> = victoria y poder · <b>Dórico</b> = presencia, menor con esperanza · <b>Eólico</b> = intimidad y entrega.', 'Truco para recordar: <b>Lidio</b> = mayor con ♯4 · <b>Mixolidio</b> = mayor con ♭7 · <b>Dórico</b> = menor con 6.ª mayor · <b>Frigio</b> = menor con ♭2.', 'Los puedes escuchar en <b>Práctica → Modos</b>.'],
      fx: 'Lidio: ♯4 · Mixolidio: ♭7 · Dórico: 6.ª mayor · Frigio: ♭2', demo: [{ l: 'D dórico', r: 2, s: [0, 2, 3, 5, 7, 9, 10, 12] }, { l: 'C lidio', r: 0, s: [0, 2, 4, 6, 7, 9, 11, 12] }, { l: 'G mixolidio', r: 7, s: [0, 2, 4, 5, 7, 9, 10, 12] }],
      qs: function () { return lnRep(gModeQ, 4).concat(lnRep(gModeBuild, 2), lnPool([
        ['Lidio es la escala mayor con…', '4.ª aumentada (♯4)', ['7.ª menor (♭7)', '2.ª menor (♭2)', '6.ª mayor'], 'La ♯4 le da el sonido abierto y luminoso.'],
        ['Mixolidio es la escala mayor con…', '7.ª menor (♭7)', ['4.ª aumentada (♯4)', '2.ª menor (♭2)', '3.ª menor'], 'La ♭7 le da el sonido de rock y celebración.'],
        ['Eólico es igual a…', 'la escala menor natural', ['la escala mayor', 'la menor armónica', 'la pentatónica'], 'El 6.º modo es la menor natural.']], 2)).slice(0, 8); } },
    { id: 't11', tr: 'teo', lv: 3, t: 'Disminuidos, aumentados y acordes con color', d: 'dim, aug, sus y add',
      intro: ['<b>Disminuido</b>: 1 – ♭3 – ♭5 (tenso, inestable). <b>Aumentado</b>: 1 – 3 – ♯5 (flotante, sin resolver).', '<b>sus4</b>: cambia la 3.ª por la 4.ª (1 – 4 – 5): suena abierto, sin ser mayor ni menor. <b>sus2</b>: cambia la 3.ª por la 2.ª.', '<b>add9</b>: una tríada con la 9.ª (la 2.ª, una octava arriba) agregada, sin 7.ª. Muy usado en adoración.'],
      fx: 'dim: 1 ♭3 ♭5  ·  aug: 1 3 ♯5  ·  sus4: 1 4 5', demo: [{ l: 'C dim', m: [60, 63, 66] }, { l: 'C aug', m: [60, 64, 68] }, { l: 'Csus4', m: [60, 65, 67] }],
      qs: function () { return lnRep(function () { return gTriadBuild(['dim', 'aum'], false); }, 3).concat(lnRep(function () { return gTriadName(['dim', 'aum', 'mayor', 'menor']); }, 2), lnPool([
        ['Csus4 cambia la 3.ª por…', 'la 4.ª', ['la 2.ª', 'la 6.ª', 'la 7.ª'], 'C sus4 = C – F – G.'],
        ['Csus2 cambia la 3.ª por…', 'la 2.ª', ['la 4.ª', 'la 6.ª', 'la 7.ª'], 'C sus2 = C – D – G.'],
        ['Cadd9 es…', 'una tríada con la 9.ª agregada', ['un acorde con 7.ª', 'un C menor', 'un C con 6.ª'], 'Cadd9 = C E G D (la D es la 9.ª).']], 3)).slice(0, 8); } },
    { id: 't12', tr: 'teo', lv: 3, t: 'Escalas para improvisar', d: 'Pentatónicas y blues',
      intro: ['La <b>pentatónica</b> tiene solo 5 notas y casi nunca suena mal sobre los acordes del tono. Es la mejor escala para empezar a improvisar.', '<b>Pentatónica mayor</b>: 1 – 2 – 3 – 5 – 6 (omite la 4 y la 7). <b>Pentatónica menor</b>: 1 – ♭3 – 4 – 5 – ♭7 (omite la 2 y la 6).', 'C pentatónica mayor y A pentatónica menor tienen <b>las mismas notas</b> (son relativas).', 'La escala de <b>blues</b> es la pentatónica menor más la ♭5, que se usa solo de paso.'],
      fx: 'Mayor: 1 2 3 5 6  ·  Menor: 1 ♭3 4 5 ♭7', demo: [{ l: 'C pentatónica mayor', r: 0, s: [0, 2, 4, 7, 9, 12] }, { l: 'A pentatónica menor', r: 9, s: [0, 3, 5, 7, 10, 12] }],
      qs: function () { return lnRep(gPentBuild, 4).concat(lnPool([
        ['La pentatónica mayor omite los grados…', '4.º y 7.º', ['2.º y 6.º', '3.º y 5.º', '1.º y 5.º'], 'Mayor: 1 2 3 5 6.'],
        ['La pentatónica menor omite los grados…', '2.º y 6.º', ['4.º y 7.º', '3.º y 5.º', '1.º y 5.º'], 'Menor: 1 ♭3 4 5 ♭7.'],
        ['La pentatónica mayor de C tiene las mismas notas que…', 'la pentatónica menor de A', ['la pentatónica menor de D', 'la escala de blues de C', 'la menor armónica'], 'Son relativas: A es el 6.º grado de C.'],
        ['En la escala de blues, la ♭5 se usa…', 'solo de paso', ['como nota larga', 'como nota final', 'nunca'], 'No te quedes en ella: es una nota de paso.']], 4)); } },
    // armonía
    { id: 'a1', tr: 'arm', lv: 1, t: 'Los tres acordes básicos', d: 'I, IV y V en cualquier tono',
      intro: ['Con solo <b>tres acordes</b> (I, IV y V) puedes tocar muchísimos cantos. Son los acordes mayores de la tonalidad.', 'En C: C – F – G. En G: G – C – D. En D: D – G – A. Siempre están a la misma distancia del I: el IV está una 4.ª arriba y el V una 5.ª arriba.', 'Aprenderlos en varios tonos es la base para transportar un canto sin pensar.'],
      fx: 'I – IV – V  (C – F – G)', demo: [{ l: 'C', m: [60, 64, 67] }, { l: 'F', m: [60, 65, 69] }, { l: 'G', m: [59, 62, 67] }],
      qs: function () { return lnRep(function () { return gDegree(false, [0, 3, 4]); }, 5).concat(lnRep(function () { return gDegree(true, [0, 3, 4]); }, 2), lnRep(gProg, 1)); } },
    { id: 'a2', tr: 'arm', lv: 1, t: 'Inversiones y bajo', d: 'Qué nota va abajo',
      intro: ['Un acorde se puede tocar con otra nota en el bajo: es una <b>inversión</b>. Las notas son las mismas, solo cambia la de abajo.', '<b>Estado fundamental</b>: la raíz abajo (C = C E G). <b>1.ª inversión</b>: la 3.ª abajo (C/E). <b>2.ª inversión</b>: la 5.ª abajo (C/G).', 'El nombre con diagonal (<b>C/E</b>) dice qué nota toca el bajo. Se usa para que el bajo suba o baje por grados: C – G/B – Am.'],
      fx: 'C  →  C/E  →  C/G', demo: [{ l: 'C', m: [48, 60, 64, 67] }, { l: 'C/E', m: [52, 60, 64, 67] }, { l: 'C/G', m: [55, 60, 64, 67] }],
      qs: function () { return lnRep(gInversion, 5).concat(lnPool([
        ['Los acordes con diagonal (C/E) indican…', 'qué nota va en el bajo', ['el tono del canto', 'la 7.ª del acorde', 'que se toca más fuerte'], 'Lo de la derecha de la diagonal es la nota del bajo.'],
        ['En 1.ª inversión el bajo toca…', 'la 3.ª del acorde', ['la raíz', 'la 5.ª', 'la 7.ª'], 'C/E: la E es la 3.ª de C.'],
        ['¿Para qué sirven las inversiones en una progresión?', 'para que el bajo se mueva suave, por grados', ['para cambiar de tono', 'para tocar más rápido', 'para tocar más fuerte'], 'C – G/B – Am: el bajo baja C, B, A.']], 3)).slice(0, 8); } },
    { id: 'a3', tr: 'arm', lv: 2, t: 'Transportar un canto', d: 'Cambiar de tono (el capo es solo de guitarra)',
      intro: function () { return ['Para <b>transportar</b> un canto, piensa en grados: si el canto es I – V – vi – IV, en cualquier tono sigue siendo I – V – vi – IV.', 'En la app, con <b>−</b> y <b>+</b> subes o bajas medio tono, y ahí mismo ves el nuevo tono.'].concat(G0 === 'guitarra' ? ['Con <b>capo</b> en la guitarra cada traste sube medio tono: tocas la misma forma de acorde, pero suena más arriba (forma de G con capo 2 = A).'] : ['El <b>capo</b> es un recurso de la guitarra (cada traste sube medio tono). En teclado o bajo no se usa: ahí simplemente tocas los acordes del nuevo tono.']); },
      fx: function () { return G0 === 'guitarra' ? 'Capo en el traste N = la forma sube N semitonos' : 'Mismos grados, otro tono'; }, demo: [],
      qs: function () { return G0 === 'guitarra' ? lnRep(gTranspose, 5).concat(lnRep(gCapo, 3)) : lnRep(gTranspose, 8); } },
    { id: 'a4', tr: 'arm', lv: 2, t: 'Cadencias: cómo cerrar una frase', d: 'Auténtica, plagal, rota y suspendida',
      intro: ['Una <b>cadencia</b> son los dos últimos acordes de una frase. Cada una cierra de forma distinta.', '<b>Auténtica</b>: V → I (cierre firme, como un punto). <b>Plagal</b>: IV → I (el «amén»). <b>Rota</b>: V → vi (sorprende, no cierra). <b>Semicadencia</b>: termina en V (queda suspendida, como una coma).', 'Escúchalas en la pantalla <b>Práctica</b> tocando progresiones.'],
      fx: 'V→I auténtica · IV→I plagal · V→vi rota · …→V suspendida', demo: [],
      qs: function () { return lnPool([
        ['V → I es la cadencia…', 'auténtica', ['plagal', 'rota', 'suspendida'], 'Cierre firme: la dominante resuelve en la tónica.'],
        ['IV → I (el «amén») es la cadencia…', 'plagal', ['auténtica', 'rota', 'suspendida'], 'Cierre suave, muy común al final de himnos.'],
        ['V → vi es la cadencia…', 'rota (engañosa)', ['auténtica', 'plagal', 'suspendida'], 'Esperabas el I y llega el vi: sorprende.'],
        ['Una frase que termina en V suena…', 'suspendida, como una coma', ['terminada, como un punto', 'triste', 'disminuida'], 'Es una semicadencia: pide continuar.'],
        ['¿Cuál cadencia cierra con más firmeza?', 'V → I', ['IV → I', 'V → vi', 'I → ii'], 'La dominante resolviendo en la tónica.'],
        ['El «amén» al final de muchos himnos es…', 'IV → I', ['V → I', 'V → vi', 'ii → V'], 'Cadencia plagal.']], 4).concat(lnRep(gProg, 2), lnRep(function () { return gDegree(false, [3, 4, 5]); }, 2)); } },
    { id: 'a5', tr: 'arm', lv: 3, t: 'Séptimas y colores en tu acompañamiento', d: 'Cómo dar más color a los acordes',
      intro: ['Para dar más color: <b>maj7</b> en los acordes de reposo (I, IV), <b>7</b> en el V y <b>m7</b> en los menores.', '<b>sus4</b> sobre el V y luego resolver a V suena muy natural. <b>add9</b> sobre el I da apertura en adoración.', 'Regla de oro: no cambies todos los acordes; elige un par para dar color y deja el resto simple.'],
      fx: 'Imaj7 · IVmaj7 · V7 · ii7 · vi7', demo: [{ l: 'Cmaj7', m: [60, 64, 67, 71] }, { l: 'Fmaj7', m: [60, 65, 69, 72] }],
      qs: function () { return lnRep(gSeventhName, 3).concat(lnRep(function () { return gSeventh(true); }, 2), lnPool([
        ['¿Qué acorde con séptima va mejor sobre el V de la tonalidad?', 'V7 (dominante)', ['Vmaj7', 'Vm7', 'Vm7♭5'], 'El V7 pide resolver al I.'],
        ['Un acorde con 9.ª agregada (add9) en adoración sirve para…', 'darle apertura y brillo', ['hacerlo más tenso', 'cambiar de tono', 'hacerlo menor'], 'Cadd9 suena abierto y suave.'],
        ['sus4 se resuelve normalmente…', 'a la 3.ª del mismo acorde', ['a otro tono', 'a la 7.ª', 'al IV'], 'Csus4 → C: la F baja a la E.']], 3)).slice(0, 8); } },
    // melodía
    { id: 'm1', tr: 'mel', lv: 1, t: 'Tu instrumento y su tono de lectura', d: 'Por qué lees en otro tono',
      intro: ['Los instrumentos de viento <b>transponen</b>: lo que lees no suena igual. Por eso un canto que suena en G (concierto) lo lees en otro tono.', '<b>Trompeta, sax tenor y sax soprano (B♭)</b>: lees un tono arriba (+2 semitonos). <b>Sax alto (E♭)</b>: lees una 6.ª mayor arriba (+9 semitonos). <b>Flauta (C)</b>: lees igual que suena.', 'La app hace esto sola: cambias de instrumento y las notas se escriben para ti.'],
      fx: 'B♭: +2  ·  E♭ (sax alto): +9  ·  C (flauta): 0', demo: [],
      qs: function () { return lnRep(gTransInst, 8); } },
    { id: 'm2', tr: 'mel', lv: 1, t: 'Escalas en tu tono', d: 'Las escalas que más usarás',
      intro: ['Practicar escalas te da soltura y buen oído. Empieza por las escalas mayores de los tonos de los cantos (C, G, D, A, F, B♭…).', 'Recuerda la fórmula: <b>T – T – S – T – T – T – S</b>. La menor natural: <b>T – S – T – T – S – T – T</b>.', 'Recuerda: lo que ves en la app ya está transpuesto a tu instrumento; la teoría de la escala es la misma.'],
      fx: 'Mayor: T T S T T T S', demo: [{ l: 'G mayor', r: 7, s: [0, 2, 4, 5, 7, 9, 11, 12] }, { l: 'E menor', r: 4, s: [0, 2, 3, 5, 7, 8, 10, 12] }],
      qs: function () { return lnRep(function () { return gScaleBuild(false); }, 3).concat(lnRep(function () { return gScaleBuild(true); }, 2), lnRep(function () { return gScaleDeg(false); }, 1), lnRep(gTransInst, 2)); } },
    { id: 'm3', tr: 'mel', lv: 2, t: 'Segunda y tercera voz', d: 'Armonizar una melodía',
      intro: ['Para dar cuerpo, otro instrumento toca la misma melodía en <b>terceras</b> (2.ª voz) o <b>quintas</b> (3.ª voz) arriba, dentro de la escala del canto.', 'La 3.ª arriba puede ser de <b>3 o 4 semitonos</b> según el grado (menor o mayor): no basta sumar un número fijo; hay que quedarse dentro de la escala.', 'La 5.ª es casi siempre justa (7 semitonos); solo sobre el 7.º grado sale <b>disminuida</b> (6 semitonos). En la app puedes cambiarla a justa si suena mejor de oído.'],
      fx: '2.ª voz = 3.ª arriba · 3.ª voz = 5.ª arriba (dentro de la escala)', demo: [],
      qs: function () { return lnRep(function () { return gVoice(2); }, 4).concat(lnRep(function () { return gVoice(4); }, 3), lnPool([
        ['La 2.ª voz suele tocar la melodía…', 'una 3.ª arriba, dentro de la escala', ['una octava abajo', 'medio tono arriba', 'igual, sin cambiar'], 'Las terceras paralelas suenan llenas y naturales.']], 1)); } },
    { id: 'm4', tr: 'mel', lv: 2, t: 'Arpegios', d: 'Las notas del acorde, una por una',
      intro: ['Un <b>arpegio</b> es tocar las notas de un acorde una tras otra. Te ayuda a ver qué notas «encajan» sobre cada acorde.', 'Arpegio mayor: <b>1 – 3 – 5</b>. Menor: <b>1 – ♭3 – 5</b>. Con séptima: agrega la 7.ª.', 'Al improvisar o inventar un contracanto, empieza o termina las frases en una nota del arpegio del acorde que suena.'],
      fx: 'Mayor: 1 3 5  ·  Menor: 1 ♭3 5', demo: [{ l: 'Arpegio de C', r: 0, s: [0, 4, 7, 12] }, { l: 'Arpegio de Am', r: 9, s: [0, 3, 7, 12] }],
      qs: function () { return lnRep(function () { return gTriadBuild(['mayor', 'menor'], true); }, 4).concat(lnRep(function () { return gSeventh(true); }, 2), lnPool([
        ['Un arpegio es…', 'tocar las notas de un acorde una por una', ['tocar todas a la vez', 'una escala', 'un adorno rápido'], 'Arpegio = acorde «desarmado».'],
        ['Para tocar un arpegio mayor usas las notas…', '1 – 3 – 5 del acorde', ['1 – 2 – 3', '1 – ♭3 – 5', 'las 7 de la escala'], 'Mayor: raíz, 3.ª mayor y 5.ª justa.']], 2)).slice(0, 8); } },
    { id: 'm5', tr: 'mel', lv: 3, t: 'Improvisa con la pentatónica', d: 'Frases seguras sobre cualquier canto',
      intro: ['La pentatónica es tu mejor amiga para improvisar: 5 notas que casi nunca chocan.', 'Sobre un canto en tono mayor usa la <b>pentatónica mayor</b> del tono; si suena menor, la <b>pentatónica menor</b> del tono.', 'Reglas: frases cortas, deja espacio (silencios), repite una idea cambiándola un poco, y termina en una nota larga del acorde.'],
      fx: 'Pent. mayor: 1 2 3 5 6  ·  Pent. menor: 1 ♭3 4 5 ♭7', demo: [{ l: 'D pentatónica mayor', r: 2, s: [0, 2, 4, 7, 9, 12] }, { l: 'B pentatónica menor', r: 11, s: [0, 3, 5, 7, 10, 12] }],
      qs: function () { return lnRep(gPentBuild, 4).concat(lnPool([
        ['Para improvisar sobre un canto en tono mayor, la escala más segura es…', 'la pentatónica mayor del tono', ['la escala cromática', 'la menor armónica', 'cualquier escala'], 'Casi nunca choca con los acordes del tono.'],
        ['Una buena frase de improvisación…', 'es corta y deja espacio', ['no se detiene nunca', 'usa todas las notas', 'es lo más rápida posible'], 'El silencio también es música.'],
        ['Termina bien una frase…', 'en una nota larga del acorde', ['en una nota de paso', 'en la ♭5 del blues', 'a media nota'], 'Una nota del acorde suena a «cierre».'],
        ['La pentatónica menor de A y la mayor de C…', 'tienen las mismas notas', ['no se parecen', 'suenan igual', 'son un modo'], 'Son relativas.']], 4)); } },
    // ritmo
    { id: 'r1', tr: 'rit', lv: 1, t: 'Pulso y compases', d: 'La base de todo: el tiempo',
      intro: ['El <b>pulso</b> es el «latido» constante de la música. Lo primero que tiene que cuidar la batería es mantenerlo parejo, sin acelerar ni frenar.', 'El <b>compás</b> agrupa los pulsos. En <b>4/4</b>: 4 tiempos (el número de arriba dice cuántos; el de abajo, que cada uno es una negra). En <b>3/4</b> (vals): 3. En <b>6/8</b>: 2 grupos de 3 corcheas.', 'El <b>tempo</b> se mide en BPM (pulsos por minuto). En este cancionero el tempo normal de alabanza es de unos 155 BPM y el de adoración de 70.'],
      fx: '4/4 → 1 – 2 – 3 – 4', demo: [],
      qs: function () { return lnPool([
        ['En un compás de 4/4 hay…', '4 tiempos', ['3 tiempos', '2 tiempos', '8 tiempos'], 'El 4 de arriba dice cuántos tiempos.'],
        ['El número de abajo en 4/4 indica…', 'qué figura vale un tiempo (la negra)', ['cuántos compases hay', 'el tempo', 'el tono'], 'El 4 de abajo es la negra.'],
        ['Un vals va en compás de…', '3/4', ['4/4', '2/4', '6/8'], 'Vals = 3 tiempos por compás.'],
        ['El 6/8 se siente como…', '2 grupos de 3 corcheas', ['4 negras', '3 negras', '6 negras'], '1-2-3 · 4-5-6: dos pulsos grandes.'],
        ['Lo primero que debe cuidar la batería es…', 'un pulso estable', ['tocar muy rápido', 'los rellenos', 'los platillos'], 'Todo el grupo se apoya en el pulso.'],
        ['El tempo se mide en…', 'BPM (pulsos por minuto)', ['semitonos', 'compases', 'decibeles'], 'BPM = beats per minute.'],
        ['120 BPM significa…', '120 tiempos cada minuto (2 por segundo)', ['120 compases por minuto', '12 tiempos por segundo', '1 tiempo por segundo'], '120 / 60 = 2 tiempos por segundo.'],
        ['El tempo normal de alabanza en este himnario es…', 'unos 155 BPM', ['unos 70 BPM', 'unos 40 BPM', 'unos 220 BPM'], 'Alabanza ~155 BPM; adoración ~70 BPM.'],
        ['Si el canto es de adoración, normalmente el tempo es…', 'más lento (unos 70 BPM)', ['más rápido (unos 155 BPM)', 'igual que alabanza', 'no tiene tempo'], 'Adoración ~70 BPM.']], 8); } },
    { id: 'r2', tr: 'rit', lv: 1, t: 'Figuras y subdivisión', d: 'Negras, corcheas y contratiempos',
      intro: ['Cada tiempo se puede dividir. En 4/4: <b>negra</b> = 1 tiempo · <b>corchea</b> = medio tiempo · <b>semicorchea</b> = un cuarto · <b>blanca</b> = 2 tiempos · <b>redonda</b> = 4 tiempos.', 'Contar corcheas se dice <b>«1 y 2 y 3 y 4 y»</b>. El «y» entre los tiempos es el <b>contratiempo</b>.', 'Un <b>silencio</b> también dura lo que dura su figura: tocar callado también es ritmo.'],
      fx: '1 y 2 y 3 y 4 y', demo: [],
      qs: function () { return lnPool([
        ['En 4/4, una negra dura…', '1 tiempo', ['medio tiempo', '2 tiempos', '4 tiempos'], 'La negra es la unidad de tiempo.'],
        ['Una corchea dura…', 'medio tiempo', ['1 tiempo', 'un cuarto de tiempo', '2 tiempos'], '2 corcheas = 1 negra.'],
        ['¿Cuántas corcheas caben en un compás de 4/4?', '8', ['4', '6', '16'], '4 tiempos × 2 corcheas.'],
        ['¿Cuántas semicorcheas caben en un tiempo?', '4', ['2', '3', '8'], '1 negra = 4 semicorcheas.'],
        ['Una blanca dura…', '2 tiempos', ['1 tiempo', '4 tiempos', 'medio tiempo'], 'Blanca = 2 negras.'],
        ['Una redonda dura…', '4 tiempos', ['2 tiempos', '1 tiempo', '8 tiempos'], 'Redonda = un compás entero de 4/4.'],
        ['Un silencio de negra…', 'dura 1 tiempo sin tocar', ['no dura nada', 'dura medio tiempo', 'dura 2 tiempos'], 'Los silencios también cuentan.'],
        ['El «y» entre los tiempos (1 y 2 y…) se llama…', 'contratiempo', ['pulso fuerte', 'compás', 'tresillo'], 'Contratiempo: entre dos tiempos.']], 8); } },
    { id: 'r4', tr: 'rit', lv: 2, t: 'Estilos de ritmo', d: 'Rock, polka, disco, contratiempo y marcha',
      intro: ['<b>Rock</b>: bombo en 1 y 3, caja en 2 y 4, hi-hat en corcheas. <b>Polka</b>: bombo y caja se alternan parejo, con pulso constante (oom-pah). <b>Disco</b>: bombo en cada tiempo y hi-hat abierto entre ellos. <b>Contratiempo</b>: los acentos caen en los «y» entre los tiempos. <b>Marcha</b>: caja marcada y pulso firme, como para caminar.', 'Con los <b>toms</b> y el <b>bombo</b> solos se da espacio (por ejemplo, cuando entran los vientos).', 'Escoger el ritmo adecuado cambia por completo el carácter de un canto: lo mismo con otra batería suena a otra canción.'],
      fx: 'Rock · Polka · Disco · Contratiempo · Marcha', demo: [],
      qs: function () { return lnPool([
        ['En la polka, bombo y caja…', 'se alternan parejo, con pulso constante', ['suenan siempre juntos', 'no se tocan', 'solo se tocan en los contratiempos'], 'Es el patrón «oom-pah».'],
        ['El disco se reconoce por…', 'el bombo en cada tiempo y el hi-hat abierto entre ellos', ['no llevar bombo', 'solo usar toms', 'un solo golpe por compás'], 'Es el famoso «cuatro por piso».'],
        ['El contratiempo acentúa…', 'los «y» entre los tiempos', ['los tiempos 1 y 3', 'solo el primer tiempo', 'el silencio'], 'Está «en contra» del pulso.'],
        ['En un rock básico en 4/4 la caja cae en los tiempos…', '2 y 4', ['1 y 3', 'solo el 1', 'todos los tiempos'], 'Bombo en 1 y 3, caja en 2 y 4: el famoso «backbeat».'],
        ['En un rock básico en 4/4 el bombo cae en los tiempos…', '1 y 3', ['2 y 4', 'solo el 4', 'ninguno'], 'Bombo abajo en 1 y 3.'],
        ['El «oom-pah» de la polka es…', 'bajo-golpe, bajo-golpe, alternando', ['un solo golpe largo', 'un relleno', 'un silencio'], 'Oom = bombo, pah = caja.'],
        ['«Cuatro por piso» significa…', 'bombo en cada uno de los 4 tiempos', ['4 golpes de caja', '4 compases', '4 platillos'], 'Es la base del disco.'],
        ['Los toms y el bombo solos sirven para…', 'dar espacio y cambiar la intensidad', ['subir el tempo', 'cambiar el tono', 'cortar el canto'], 'Quitar platillos y caja baja la intensidad.'],
        ['Una marcha lleva…', 'un pulso firme y la caja marcada', ['pulso libre', 'solo platillos', 'sin caja'], 'Pensada para caminar al compás.']], 8); } },
    { id: 'r5', tr: 'rit', lv: 3, t: 'Cortes, acentos y dinámica', d: 'Cómo dar forma a un canto',
      intro: ['<b>Acento</b>: un golpe más fuerte que los demás. <b>Corte</b>: un silencio en el que todos paran al mismo tiempo. <b>Relleno</b> (fill): una frase corta en toms para avisar un cambio de parte.', '<b>Dinámica</b> = qué tan fuerte o suave se toca. La batería crea la forma del canto: suave en la estrofa, más fuerte en el coro, y suave y con espacio en adoración.', 'Anota en la app los cortes y acentos de cada parte (en las notas del canto): así todos los tocan igual.'],
      fx: 'Acento · Corte · Relleno · Dinámica', demo: [],
      qs: function () { return lnPool([
        ['Un acento es…', 'un golpe tocado más fuerte', ['un golpe más largo', 'un silencio', 'un cambio de tono'], 'Se marca para dar énfasis.'],
        ['Un corte es…', 'un silencio en el que todos paran juntos', ['un golpe fuerte de platillo', 'un cambio de ritmo', 'un relleno'], 'Todos paran y vuelven a la vez.'],
        ['Un relleno (fill) sirve para…', 'avisar el cambio de parte', ['bajar el volumen', 'cambiar el tono', 'cortar la canción'], 'Anuncia lo que viene.'],
        ['La dinámica es…', 'qué tan fuerte o suave se toca', ['qué tan rápido se toca', 'el tono', 'el tamaño del grupo'], 'Piano = suave, forte = fuerte.'],
        ['En adoración, la batería normalmente…', 'toca suave y deja espacio', ['toca lo más fuerte posible', 'no toca', 'solo toca rellenos'], 'Adoración pide espacio, toms y platillos suaves.'],
        ['Un crescendo es…', 'subir poco a poco el volumen', ['bajar poco a poco', 'parar de golpe', 'acelerar'], 'Crescendo = va creciendo.'],
        ['Para dar fuerza al coro frente a la estrofa, la batería puede…', 'subir la intensidad (más platillo y caja)', ['tocar más lento', 'dejar de tocar', 'cambiar de tono'], 'El contraste entre partes da forma al canto.'],
        ['Si todo el grupo hace un corte, la batería…', 'calla junto con todos y regresa en el mismo tiempo', ['sigue tocando igual', 'sube el tempo', 'toca un solo'], 'Un corte es un silencio compartido: se regresa exactamente juntos.']], 8); } }
  ];


  /* --- partituras: pentagrama dibujado en SVG y ejercicios de lectura (tronco común) --- */
  var LN_LET = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }, LN_L7 = 'CDEFGAB', LN_ES = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'], LN_NS = [0, 2, 4, 5, 7, 9, 11];
  var LN_KSG = { sol: { '#': ['F5', 'C5', 'G5', 'D5', 'A4', 'E5', 'B4'], b: ['B4', 'E5', 'A4', 'D5', 'G4', 'C5', 'F4'] }, fa: { '#': ['F3', 'C4', 'G3', 'D4', 'A3', 'E4', 'B3'], b: ['B2', 'E3', 'A2', 'D3', 'G2', 'C3', 'F2'] } };
  function lnD(n) { return +n.slice(-1) * 7 + LN_LET[n[0]]; }
  function lnNote(d) { return LN_L7[d % 7] + Math.floor(d / 7); }
  function lnRange(a, b) { var out = [], d; for (d = lnD(a); d <= lnD(b); d++) out.push(lnNote(d)); return out; }
  function lnSemi(n) { return +n.slice(-1) * 12 + LN_NS[LN_LET[n[0]]] - 48; }       // semitonos desde el Do central (C4)
  function lnNm(l) { return LN_ES[l] + ' (' + LN_L7[l] + ')'; }
  function lnDurTxt(x) { return x === 1 ? '1 tiempo' : x === 0.5 ? 'medio tiempo' : x === 0.25 ? 'un cuarto de tiempo' : lnFr(x) + ' tiempos'; }
  function lnFr(x) { var w = Math.floor(x), f = x - w, t = f === 0.5 ? '½' : f === 0.25 ? '¼' : f === 0.75 ? '¾' : ''; return (w || !t ? w : '') + t; }
  function lnStaff(sp) {
    var fa = sp.clef === 'fa', base = fa ? 18 : 30, x = 56, g = '', items = sp.items || [], tie = null, tp = null, i, s, it;
    var Y = function (d) { return 70 - (d - base) * 5; };
    var accG = function (a, cx, cy) { return '<text x="' + cx + '" y="' + (a === 'b' ? cy + 3 : cy - 1) + '" font-size="26" text-anchor="middle" dominant-baseline="central" stroke="none">' + (a === '#' ? '♯' : a === 'b' ? '♭' : '♮') + '</text>'; };
    if (fa) g += '<circle cx="20" cy="40" r="3.8"/><path fill="none" stroke-width="2.6" d="M20 40C36 38 44 50 36 64C32 70 26 74 20 78"/><circle cx="46" cy="35" r="2.5"/><circle cx="46" cy="45" r="2.5"/>';
    else g += '<path fill="none" stroke-width="2.4" transform="translate(0 10)" d="M18 74C18 80 29 80 29 72L33 22C34 8 44 6 43 16C42 26 24 36 23 48C23 62 42 62 42 52C42 42 28 42 27 51C27 56 35 56 36 52"/>';
    if (sp.key) {
      var ks = sp.key > 0 ? '#' : 'b', lst = LN_KSG[fa ? 'fa' : 'sol'][ks];
      for (i = 0; i < Math.abs(sp.key); i++) { g += accG(ks, x + 6, Y(lnD(lst[i]))); x += 11; }
      x += 8;
    }
    if (sp.time) {
      g += '<text x="' + (x + 9) + '" y="49" font-size="27" font-weight="700" text-anchor="middle" font-family="Georgia,serif" stroke="none">' + sp.time[0] + '</text><text x="' + (x + 9) + '" y="69" font-size="27" font-weight="700" text-anchor="middle" font-family="Georgia,serif" stroke="none">' + sp.time[1] + '</text>';
      x += 28;
    }
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.bar) { x += 2; g += '<line x1="' + x + '" y1="30" x2="' + x + '" y2="70"/>'; x += 16; continue; }
      var sw = Math.max(it.acc ? 40 : 36, it.lab ? it.lab.length * 6.8 + 6 : 0), cx = x + (it.acc ? sw / 2 + 6 : sw / 2), y, st;
      if (it.txt) { g += '<text x="' + cx + '" y="58" font-size="30" text-anchor="middle" stroke="none" font-family="Georgia,serif">' + it.txt + '</text>'; x += sw; continue; }
      if (it.r) {
        if (it.r === 'w') g += '<rect x="' + (cx - 7) + '" y="40" width="14" height="5"/>';
        else if (it.r === 'h') g += '<rect x="' + (cx - 7) + '" y="45" width="14" height="5"/>';
        else if (it.r === 'q') g += '<path fill="none" stroke-width="2.6" d="M' + (cx - 2) + ' 30L' + (cx + 4) + ' 40L' + (cx - 3) + ' 49L' + (cx + 3) + ' 58C' + (cx - 5) + ' 56 ' + (cx - 6) + ' 65 ' + (cx + 1) + ' 67"/>';
        else { g += '<circle cx="' + (cx - 3) + '" cy="44" r="3"/><path fill="none" stroke-width="2.2" d="M' + (cx - 3) + ' 46C' + (cx + 2) + ' 47 ' + (cx + 5) + ' 43 ' + (cx + 6) + ' 38L' + (cx - 2) + ' 64"/>'; if (it.r === 's') g += '<circle cx="' + (cx - 5) + '" cy="52" r="3"/>'; }
        if (it.lab) g += '<text x="' + cx + '" y="110" font-size="11" text-anchor="middle" stroke="none" opacity=".8">' + it.lab + '</text>';
        x += sw; continue;
      }
      y = Y(lnD(it.n)); st = lnD(it.n) - base;
      for (s = -2; s >= st; s -= 2) g += '<line x1="' + (cx - 11) + '" y1="' + (70 - s * 5) + '" x2="' + (cx + 11) + '" y2="' + (70 - s * 5) + '"/>';
      for (s = 10; s <= st; s += 2) g += '<line x1="' + (cx - 11) + '" y1="' + (70 - s * 5) + '" x2="' + (cx + 11) + '" y2="' + (70 - s * 5) + '"/>';
      if (it.acc) g += accG(it.acc, cx - 18, y);
      var hollow = it.d === 'w' || it.d === 'h', up = st < 4;
      g += '<ellipse cx="' + cx + '" cy="' + y + '" rx="' + (it.d === 'w' ? 7.6 : 6.4) + '" ry="4.7" transform="rotate(-20 ' + cx + ' ' + y + ')" fill="' + (hollow ? 'none' : 'currentColor') + '" stroke-width="1.8"/>';
      if (it.d !== 'w') {
        var sx = up ? cx + 5.8 : cx - 5.8, ey = up ? y - 30 : y + 30, dir = up ? 1 : -1;
        g += '<line x1="' + sx + '" y1="' + y + '" x2="' + sx + '" y2="' + ey + '" stroke-width="1.6"/>';
        if (it.d === 'e' || it.d === 's') {
          var nf = it.d === 's' ? 2 : 1, k;
          for (k = 0; k < nf; k++) { var fy = ey + dir * k * 7; g += '<path fill="none" stroke-width="2" d="M' + sx + ' ' + fy + 'C' + (sx + 1) + ' ' + (fy + dir * 7) + ' ' + (sx + 11) + ' ' + (fy + dir * 10) + ' ' + (sx + 9) + ' ' + (fy + dir * 22) + '"/>'; }
        }
      }
      if (it.dot) g += '<circle cx="' + (cx + 12) + '" cy="' + (st % 2 === 0 ? y - 5 : y) + '" r="2"/>';
      if (tie) { var sg = tie.up ? 1 : -1; g += '<path fill="none" stroke-width="1.6" d="M' + tie.x + ' ' + (tie.y + sg * 9) + 'Q' + ((tie.x + cx) / 2) + ' ' + (tie.y + sg * 21) + ' ' + cx + ' ' + (y + sg * 9) + '"/>'; tie = null; }
      if (it.tie) tie = { x: cx, y: y, up: up };
      if (it.tup) tp = { x: cx - 9, n: it.tup };                 // empieza un grupo irregular (tresillo…): el corchete con su número
      if (it.tupEnd && tp) { var x2 = cx + 9, xm = (tp.x + x2) / 2; g += '<path fill="none" stroke-width="1.4" d="M' + tp.x + ' 21V15H' + (xm - 9) + 'M' + (xm + 9) + ' 15H' + x2 + 'V21"/><text x="' + xm + '" y="19" font-size="13" font-weight="700" text-anchor="middle" stroke="none" font-family="Georgia,serif">' + tp.n + '</text>'; tp = null; }
      if (it.lab) g += '<text x="' + cx + '" y="110" font-size="11" text-anchor="middle" stroke="none" opacity=".85">' + it.lab + '</text>';
      x += sw;
    }
    if (!items.length) x += 40;
    var W = x + 14, lines = '<line x1="6" y1="30" x2="6" y2="70"/>';
    for (i = 0; i < 5; i++) lines += '<line x1="6" y1="' + (30 + i * 10) + '" x2="' + (W - 4) + '" y2="' + (30 + i * 10) + '" stroke-width="1.2"/>';
    if (sp.end) lines += '<line x1="' + (W - 4) + '" y1="30" x2="' + (W - 4) + '" y2="70" stroke-width="3.5"/>';
    return '<svg class="lnstaff" viewBox="0 -8 ' + W + ' 122" style="width:100%;max-width:' + Math.round(W * 1.5) + 'px" role="img" aria-label="' + (sp.alt || 'Pentagrama') + '"><g stroke="currentColor" fill="currentColor" stroke-width="1.5">' + lines + g + '</g></svg>';
  }
  function lnFig(q, fig) { q.fig = fig; return q; }
  function lnPos(st) {
    if (st < 0 || st > 8) return 'Está fuera del pentagrama, sobre una línea adicional o junto a ella.';
    return st % 2 === 0 ? 'Está en la línea ' + (st / 2 + 1) + ' (se cuentan de abajo hacia arriba).' : 'Está en el espacio ' + ((st + 1) / 2) + ' (se cuentan de abajo hacia arriba).';
  }
  function gNoteName(clef, lo, hi) {
    var n = lnPick(lnRange(lo, hi)), l = LN_LET[n[0]], st = lnD(n) - (clef === 'fa' ? 18 : 30);
    var others = [0, 1, 2, 3, 4, 5, 6].filter(function (x) { return x !== l; });
    return lnFig(lnMc('¿Qué nota es esta?', lnNm(l), others.map(lnNm), lnNm(l) + '. ' + lnPos(st)), lnStaff({ clef: clef, items: [{ n: n, d: 'q' }], alt: 'Una nota en el pentagrama' }));
  }
  function gNoteAcc(clef) {
    var rng = clef === 'fa' ? ['A2', 'B2', 'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3'] : ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5'];
    var n = lnPick(rng), l = LN_LET[n[0]], a = lnR(2) ? '#' : 'b', sg = function (x) { return x === '#' ? '♯' : '♭'; }, o = a === '#' ? 'b' : '#';
    var right = LN_ES[l] + sg(a) + ' (' + LN_L7[l] + sg(a) + ')';
    var wr = [lnNm(l), LN_ES[l] + sg(o) + ' (' + LN_L7[l] + sg(o) + ')', LN_ES[(l + 1) % 7] + sg(a) + ' (' + LN_L7[(l + 1) % 7] + sg(a) + ')', LN_ES[(l + 6) % 7] + sg(a) + ' (' + LN_L7[(l + 6) % 7] + sg(a) + ')'];
    return lnFig(lnMc('¿Qué nota suena aquí? Fíjate en el signo que está antes de la nota.', right, wr, (a === '#' ? 'El sostenido (♯) sube la nota un semitono.' : 'El bemol (♭) baja la nota un semitono.') + ' Aquí: ' + LN_L7[l] + sg(a) + '.'), lnStaff({ clef: clef, items: [{ n: n, d: 'q', acc: a }], alt: 'Una nota con sostenido o bemol' }));
  }
  var LN_DUR = [['w', 'redonda', 4, 'figura'], ['h', 'blanca', 2, 'figura'], ['q', 'negra', 1, 'figura'], ['e', 'corchea', 0.5, 'figura'], ['s', 'semicorchea', 0.25, 'figura']];
  function lnFigItem(d, rest, n) { return rest ? { r: d } : { n: n || lnPick(['G4', 'A4', 'B4', 'C5', 'D5']), d: d }; }
  function gFigName(rest) {
    var f = lnPick(LN_DUR), nm = (rest ? 'silencio de ' : '') + f[1];
    return lnFig(lnMc(rest ? '¿Cómo se llama este silencio?' : '¿Cómo se llama esta figura?', nm, LN_DUR.filter(function (x) { return x !== f; }).map(function (x) { return (rest ? 'silencio de ' : '') + x[1]; }), (rest ? 'Silencio de ' : '') + f[1] + ': dura ' + lnDurTxt(f[2]) + '.'), lnStaff({ items: [lnFigItem(f[0], rest)], alt: rest ? 'Un silencio' : 'Una figura' }));
  }
  function gFigBeats(rest) {
    var f = lnPick(LN_DUR), all = ['4', '2', '1', '½', '¼'], right = lnFr(f[2]);
    return lnFig(lnMc('¿Cuántos tiempos dura ' + (rest ? 'este silencio' : 'esta figura') + ' (en un compás de 4/4, donde la negra vale 1)?', right, all.filter(function (x) { return x !== right; }), (rest ? 'Silencio de ' : '') + f[1] + ' = ' + lnDurTxt(f[2]) + '.'), lnStaff({ time: [4, 4], items: [lnFigItem(f[0], rest)], alt: rest ? 'Un silencio' : 'Una figura' }));
  }
  function gDotted() {
    var t = lnPick([['h', '3', ['2', '4', '2½', '1½'], 'La blanca vale 2; el puntillo suma la mitad (1): 2 + 1 = 3.'], ['q', '1½', ['1', '2', '½', '2½'], 'La negra vale 1; el puntillo suma la mitad (½): 1 + ½ = 1½.'], ['e', '¾', ['½', '1', '1½', '¼'], 'La corchea vale ½; el puntillo suma la mitad (¼): ½ + ¼ = ¾.']]);
    return lnFig(lnMc('¿Cuántos tiempos dura esta figura con <b>puntillo</b> (el puntito a su lado)?', t[1], t[2], t[3]), lnStaff({ time: [4, 4], items: [{ n: lnPick(['A4', 'B4', 'C5']), d: t[0], dot: 1 }], alt: 'Una figura con puntillo' }));
  }
  function gTieSum() {
    var a = lnPick(LN_DUR.slice(0, 4)), b = lnPick(LN_DUR.slice(1, 4)), sum = a[2] + b[2], n = lnPick(['A4', 'B4', 'C5', 'D5']);
    var wr = [sum + 1, sum + 0.5, Math.max(0.5, sum - 0.5), sum * 2, a[2], b[2]].filter(function (x) { return x !== sum; }).map(lnFr);
    return lnFig(lnMc('Las dos notas están <b>unidas por una ligadura</b>. ¿Cuántos tiempos suena la nota en total?', lnFr(sum), wr, 'La ligadura une las dos notas en una sola y se suman las duraciones: ' + lnFr(a[2]) + ' + ' + lnFr(b[2]) + ' = ' + lnFr(sum) + '.'), lnStaff({ time: [4, 4], items: [{ n: n, d: a[0], tie: 1 }, { n: n, d: b[0] }], alt: 'Dos notas ligadas' }));
  }
  function gMeasure() {
    var top = lnPick([2, 3, 4, 4]), toks = [], rem = top, p, guard = 0, rm, f;
    while (guard++ < 50) {
      toks = []; rem = top;
      while (rem > 0) {
        p = lnPick(rem >= 4 ? ['w', 'h', 'q', 'ee'] : rem >= 2 ? ['h', 'q', 'ee'] : ['q', 'ee']);
        if (p === 'ee') toks.push('e', 'e'); else toks.push(p);
        rem -= p === 'w' ? 4 : p === 'h' ? 2 : 1;
      }
      if (toks.length >= 2) break;
    }
    rm = lnR(toks.length); f = LN_DUR.filter(function (x) { return x[0] === toks[rm]; })[0];
    var items = toks.map(function (d, i) { return i === rm ? { txt: '?' } : { n: lnPick(['A4', 'B4', 'C5', 'D5', 'E5']), d: d }; });
    items.push({ bar: 1 });
    return lnFig(lnMc('En este compás de <b>' + top + '/4</b> falta una figura (el «?»). ¿Cuál completa el compás?', 'una ' + f[1], LN_DUR.slice(0, 4).filter(function (x) { return x !== f; }).map(function (x) { return 'una ' + x[1]; }), 'El compás tiene ' + top + ' tiempos y a la figura que falta le tocan ' + lnFr(f[2]) + (f[2] === 1 ? ' tiempo' : ' tiempos') + ': una ' + f[1] + '.'), lnStaff({ time: [top, 4], items: items, alt: 'Un compás incompleto' }));
  }
  function gTimeSig(part) {
    var t = lnPick([[2, 4], [3, 4], [4, 4], [2, 2], [3, 8], [4, 2]]), nm = { 1: 'redonda', 2: 'blanca', 4: 'negra', 8: 'corchea' };
    var fig = lnStaff({ time: t, items: [], alt: 'Un compás' });
    if (part) return lnFig(lnMc('En este compás, ¿qué figura vale <b>un tiempo</b>? (la dice el número de abajo)', nm[t[1]], ['redonda', 'blanca', 'negra', 'corchea'].filter(function (x) { return x !== nm[t[1]]; }), 'El de abajo, ' + t[1] + ', indica ' + (t[1] === 4 ? 'la negra' : t[1] === 2 ? 'la blanca' : 'la corchea') + ' como unidad de tiempo.'), fig);
    return lnFig(lnMc('En este compás, ¿cuántos tiempos hay en cada compás? (lo dice el número de arriba)', String(t[0]), ['2', '3', '4', '6', '8'].filter(function (x) { return x !== String(t[0]); }), 'El de arriba, ' + t[0] + ', dice cuántos tiempos hay en cada compás.'), fig);
  }
  var LN_KEYS_S = ['G', 'D', 'A', 'E', 'B'], LN_KEYS_F = ['F', 'B♭', 'E♭', 'A♭', 'D♭'], LN_SH = ['F♯', 'C♯', 'G♯', 'D♯', 'A♯'], LN_FL = ['B♭', 'E♭', 'A♭', 'D♭', 'G♭'];
  function gKeyRead() {
    var n = 1 + lnR(5), sh = lnR(2) === 0, key = sh ? LN_KEYS_S[n - 1] : LN_KEYS_F[n - 1], all = ['C'].concat(LN_KEYS_S, LN_KEYS_F);
    var why = sh ? n + (n === 1 ? ' sostenido' : ' sostenidos') + ' (' + LN_SH.slice(0, n).join(', ') + '): la tonalidad está un semitono arriba del último sostenido (' + LN_SH[n - 1] + ' → ' + key + ').' : n + (n === 1 ? ' bemol' : ' bemoles') + ' (' + LN_FL.slice(0, n).join(', ') + '): ' + (n === 1 ? 'con un solo bemol es F mayor.' : 'la tonalidad es el penúltimo bemol (' + LN_FL[n - 2] + ').');
    return lnFig(lnMc('¿En qué <b>tonalidad mayor</b> está esta armadura?', key + ' mayor', all.filter(function (x) { return x !== key; }).map(function (x) { return x + ' mayor'; }), why), lnStaff({ clef: lnPick(['sol', 'sol', 'fa']), key: sh ? n : -n, items: [], alt: 'Armadura de clave' }));
  }
  function gKeyCount() {
    var n = 1 + lnR(5), sh = lnR(2) === 0, right = n + (sh ? (n === 1 ? ' sostenido' : ' sostenidos') : (n === 1 ? ' bemol' : ' bemoles')), opts = [];
    [1, 2, 3, 4, 5].forEach(function (k) { opts.push(k + (sh ? (k === 1 ? ' sostenido' : ' sostenidos') : (k === 1 ? ' bemol' : ' bemoles'))); });
    return lnFig(lnMc('¿Cuántos <b>' + (sh ? 'sostenidos' : 'bemoles') + '</b> tiene esta armadura?', right, opts.filter(function (x) { return x !== right; }), 'Se cuentan los signos que están justo después de la clave: ' + right + '.'), lnStaff({ clef: 'sol', key: sh ? n : -n, items: [], alt: 'Armadura de clave' }));
  }
  function gIntervalStaff() {
    var d1, dist, d2; do { d1 = 28 + lnR(13); dist = 1 + lnR(7); d2 = lnR(2) ? d1 + dist : d1 - dist; } while (d2 < 28 || d2 > 40);
    var names = ['2.ª', '3.ª', '4.ª', '5.ª', '6.ª', '7.ª', '8.ª (octava)'], right = names[dist - 1];
    return lnFig(lnMc('¿Qué <b>intervalo</b> hay entre estas dos notas? (cuenta ambas)', right, names.filter(function (x) { return x !== right; }), 'De ' + LN_L7[d1 % 7] + ' a ' + LN_L7[d2 % 7] + ': cuenta las notas incluyendo la primera y la última → ' + right + '.'), lnStaff({ items: [{ n: lnNote(d1), d: 'h' }, { n: lnNote(d2), d: 'h' }], alt: 'Dos notas' }));
  }
  function gDirection() {
    var kinds = [['Sube', [1, 1, 1]], ['Baja', [-1, -1, -1]], ['Sube y luego baja', [1, 1, -1]], ['Baja y luego sube', [-1, -1, 1]]], k = lnPick(kinds), d, i, ds, tries = 0;
    do { d = 29 + lnR(10); ds = [d]; for (i = 0; i < 3; i++) { d += k[1][i] * (1 + lnR(2)); ds.push(d); } tries++; } while ((Math.min.apply(null, ds) < 28 || Math.max.apply(null, ds) > 40) && tries < 40);
    if (Math.min.apply(null, ds) < 28 || Math.max.apply(null, ds) > 40) ds = k[1][0] > 0 ? [30, 31, 32, 33] : [35, 34, 33, 32];
    return lnFig(lnMc('¿Cómo se mueve esta melodía, leída de izquierda a derecha?', k[0], kinds.filter(function (x) { return x !== k; }).map(function (x) { return x[0]; }), 'Una nota más arriba en el pentagrama suena más aguda. Esta melodía: ' + k[0].toLowerCase() + '.'), lnStaff({ items: ds.map(function (x) { return { n: lnNote(x), d: 'q' }; }), alt: 'Una melodía de cuatro notas' }));
  }
  function gReadBuild(clef, n, lo, hi) {
    var rng = lnShuf(lnRange(lo, hi)), pick = [], seen = {}, i;
    for (i = 0; i < rng.length && pick.length < n; i++) { var l = rng[i][0]; if (!seen[l]) { seen[l] = 1; pick.push(rng[i]); } }
    var names = pick.map(function (x) { return x[0]; }), sem = pick.map(lnSemi);
    var q = lnBuild('<b>Lee las notas</b> y tócalas en orden, de izquierda a derecha.', names, true, 'Las notas eran: ' + pick.map(function (x) { return LN_ES[LN_LET[x[0]]] + ' (' + x[0] + ')'; }).join(' – ') + '.', { r: 0, s: sem });
    return lnFig(q, lnStaff({ clef: clef, items: pick.map(function (x) { return { n: x, d: 'q' }; }), alt: 'Notas para leer' }));
  }
  function lnBars(txt, n) { return lnPool(txt, n); }
  var LN_DYN = [
    ['¿Qué significa <b>p</b> (piano)?', 'tocar suave', ['tocar fuerte', 'tocar rápido', 'tocar lento'], 'Piano = suave; forte = fuerte.'],
    ['¿Qué significa <b>f</b> (forte)?', 'tocar fuerte', ['tocar suave', 'tocar rápido', 'repetir'], 'Forte = fuerte.'],
    ['¿Qué es más fuerte?', 'ff (fortísimo)', ['mf (mezzoforte)', 'p (piano)', 'mp (mezzopiano)'], 'De más suave a más fuerte: pp – p – mp – mf – f – ff.'],
    ['¿Qué es más suave?', 'pp (pianísimo)', ['mp (mezzopiano)', 'mf (mezzoforte)', 'f (forte)'], 'pp es lo más suave de esas opciones.'],
    ['El <b>crescendo</b> (&lt;) indica…', 'subir poco a poco el volumen', ['bajar poco a poco', 'tocar más lento', 'terminar'], 'Crescendo = «creciendo».'],
    ['El <b>decrescendo</b> o <b>diminuendo</b> (&gt;) indica…', 'bajar poco a poco el volumen', ['subir poco a poco', 'acelerar', 'repetir'], 'Diminuendo = «disminuyendo».'],
    ['<b>Allegro</b> significa…', 'rápido y alegre', ['lento', 'muy suave', 'detener'], 'Allegro = rápido; Andante = a paso de caminata; Adagio = lento.'],
    ['<b>Adagio</b> significa…', 'lento y tranquilo', ['rápido', 'fuerte', 'repetir'], 'Adagio = lento; ideal en adoración.'],
    ['<b>Andante</b> significa…', 'a paso de caminata, moderado', ['muy rápido', 'muy lento', 'sin pulso'], 'Andante = moderado.'],
    ['<b>Ritardando</b> (rit.) indica…', 'ir frenando poco a poco', ['acelerar', 'subir de tono', 'tocar más fuerte'], 'Rit. = el tempo se va frenando.'],
    ['<b>Accelerando</b> (accel.) indica…', 'ir acelerando poco a poco', ['frenar', 'bajar el volumen', 'repetir'], 'Accel. = el tempo va subiendo.'],
    ['<b>A tempo</b> indica…', 'regresar al tempo original', ['acelerar', 'parar', 'subir el volumen'], 'Se usa después de un ritardando.'],
    ['<b>Staccato</b> (un puntito arriba de la nota) significa…', 'tocar la nota corta y separada', ['sostenerla más', 'tocarla más fuerte', 'repetirla'], 'Staccato = cortado, seco.'],
    ['<b>Legato</b> (una línea curva que une notas) significa…', 'tocar las notas ligadas, sin cortes', ['tocarlas separadas', 'tocarlas más fuerte', 'repetirlas'], 'Legato = unido, suave.'],
    ['Un <b>acento</b> (&gt; sobre la nota) indica…', 'tocar esa nota con más fuerza', ['tocarla más suave', 'omitirla', 'tocarla más larga'], 'El acento resalta un golpe.']
  ];
  var LN_SIGNS = [
    ['Dos puntos junto a la barra final (<b>:‖</b>) indican…', 'repetir la sección', ['terminar el canto', 'subir de tono', 'tocar más fuerte'], 'La barra de repetición manda volver a tocar la parte.'],
    ['<b>D.C.</b> (Da Capo) indica…', 'volver al principio', ['ir al final', 'saltar la coda', 'subir un tono'], 'Da Capo = «desde la cabeza»: desde el inicio.'],
    ['<b>D.S.</b> (Dal Segno) indica…', 'volver al signo (segno)', ['volver al principio', 'terminar', 'repetir dos veces'], 'Dal Segno = «desde el signo».'],
    ['<b>Fine</b> indica…', 'el punto donde termina la pieza', ['el principio', 'una repetición', 'un silencio'], 'Con D.C. al Fine: vuelves al inicio y tocas hasta Fine.'],
    ['La <b>coda</b> es…', 'una sección final a la que se salta', ['la primera sección', 'un cambio de tono', 'un solo'], 'Se salta a la coda con «al Coda» para cerrar.'],
    ['La <b>1.ª y 2.ª casilla</b> en una repetición significan…', 'la primera vez tocas la 1.ª; la segunda vez, la 2.ª', ['tocar ambas siempre', 'solo tocar la 2.ª', 'saltar el compás'], 'En la repetición, cambian los últimos compases.'],
    ['El <b>calderón</b> (un arco con un punto) sobre una nota indica…', 'sostenerla más tiempo de lo escrito', ['tocarla corta', 'tocarla más fuerte', 'saltarla'], 'Fermata = pausa o nota larga, la dirige quien dirige.'],
    ['La <b>barra doble</b> en la partitura marca…', 'el final de una sección', ['el final de la pieza siempre', 'un silencio', 'un cambio de tono'], 'Se usa para separar secciones (estrofa, coro…).'],
    ['La <b>barra final</b> (una delgada y una gruesa) marca…', 'el final de la pieza', ['una repetición', 'un cambio de compás', 'una pausa'], 'Es el punto final de la música.'],
    ['Una <b>ligadura de expresión</b> (curva sobre varias notas distintas) indica…', 'tocarlas unidas, como una frase', ['sumar sus duraciones', 'tocarlas más fuerte', 'repetirlas'], 'Si son la misma nota se llama ligadura de unión y se suman duraciones.'],
    ['Una <b>ligadura de unión</b> une dos notas…', 'iguales, sumando su duración', ['distintas, tocándolas suaves', 'de distintas voces', 'para repetirlas'], 'Se toca la nota una sola vez con la duración sumada.']
  ];

  var LN_PAR = [
    { id: 'p1', tr: 'par', lv: 1, t: 'El pentagrama y la clave de Sol', d: 'Líneas, espacios y el nombre de las notas',
      intro: ['La música se escribe en el <b>pentagrama</b>: 5 líneas y 4 espacios que se cuentan <b>de abajo hacia arriba</b>.', 'Al inicio va una <b>clave</b>, que dice qué nota es cuál. La <b>clave de Sol</b> (la de voces, flauta, trompeta y la mano derecha del piano) gira alrededor de la 2.ª línea: esa línea es Sol.', 'Una nota más arriba suena más <b>aguda</b>; una más abajo, más <b>grave</b>.', 'Líneas: <b>Mi – Sol – Si – Re – Fa</b>. Espacios: <b>Fa – La – Do – Mi</b>.'],
      fx: 'Líneas: Mi Sol Si Re Fa · Espacios: Fa La Do Mi',
      fig: function () { return '<div class="lncap">Las líneas</div>' + lnStaff({ items: [{ n: 'E4', d: 'q', lab: 'Mi' }, { n: 'G4', d: 'q', lab: 'Sol' }, { n: 'B4', d: 'q', lab: 'Si' }, { n: 'D5', d: 'q', lab: 'Re' }, { n: 'F5', d: 'q', lab: 'Fa' }] }) + '<div class="lncap">Los espacios</div>' + lnStaff({ items: [{ n: 'F4', d: 'q', lab: 'Fa' }, { n: 'A4', d: 'q', lab: 'La' }, { n: 'C5', d: 'q', lab: 'Do' }, { n: 'E5', d: 'q', lab: 'Mi' }] }); },
      qs: function () { return lnRep(function () { return gNoteName('sol', 'E4', 'F5'); }, 6).concat(lnRep(function () { return gReadBuild('sol', 4, 'E4', 'F5'); }, 2)); } },
    { id: 'p2', tr: 'par', lv: 1, t: 'Do central y líneas adicionales', d: 'Notas más graves y más agudas',
      intro: ['Cuando una nota no cabe en el pentagrama se usan <b>líneas adicionales</b>, pequeñas rayitas que lo prolongan hacia arriba o abajo.', 'El <b>Do central</b> es la nota que está debajo del pentagrama, atravesada por su propia línea adicional: es la «puerta» entre la mano izquierda y la derecha del piano.', 'Después de siete notas distintas la octava vuelve a empezar: Do Re Mi Fa Sol La Si Do.'],
      fx: 'Do Re Mi Fa Sol La Si Do',
      fig: function () { return lnStaff({ end: 1, items: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'].map(function (n) { return { n: n, d: 'q', lab: LN_ES[LN_LET[n[0]]] }; }) }); },
      qs: function () { return lnRep(function () { return gNoteName('sol', 'C4', 'A5'); }, 5).concat(lnRep(function () { return gReadBuild('sol', 4, 'C4', 'A5'); }, 3)); } },
    { id: 'p3', tr: 'par', lv: 1, t: 'Las figuras: cuánto dura cada nota', d: 'Redonda, blanca, negra, corchea y semicorchea',
      intro: ['La <b>forma</b> de la nota dice cuánto <b>dura</b>; su <b>altura</b> dice qué nota es.', 'Hueca y sin plica = <b>redonda</b> (4 tiempos) · hueca con plica = <b>blanca</b> (2) · llena con plica = <b>negra</b> (1) · con una bandera = <b>corchea</b> (½) · con dos = <b>semicorchea</b> (¼).', 'Cada figura dura la mitad de la anterior. Los tiempos se cuentan con la negra como unidad en 4/4.'],
      fx: 'Redonda 4 · Blanca 2 · Negra 1 · Corchea ½ · Semicorchea ¼',
      fig: function () { return lnStaff({ items: [{ n: 'B4', d: 'w', lab: 'redonda' }, { n: 'B4', d: 'h', lab: 'blanca' }, { n: 'B4', d: 'q', lab: 'negra' }, { n: 'B4', d: 'e', lab: 'corchea' }, { n: 'B4', d: 's', lab: 'semicorchea' }] }); },
      qs: function () { return lnRep(function () { return gFigName(false); }, 3).concat(lnRep(function () { return gFigBeats(false); }, 3), lnPool([
        ['¿Cuántas negras caben en una blanca?', '2', ['1', '3', '4'], 'Blanca = 2 negras.'],
        ['¿Cuántas corcheas caben en una negra?', '2', ['1', '3', '4'], 'Negra = 2 corcheas.'],
        ['¿Cuántas semicorcheas caben en una negra?', '4', ['2', '3', '8'], 'Negra = 4 semicorcheas.'],
        ['¿Cuántas blancas caben en una redonda?', '2', ['1', '3', '4'], 'Redonda = 2 blancas = 4 negras.']], 2)); } },
    { id: 'p4', tr: 'par', lv: 1, t: 'Los silencios', d: 'Cuando no se toca también se cuenta',
      intro: ['Cada figura tiene su <b>silencio</b> con la misma duración. En un silencio no suena nada, pero el tiempo sigue corriendo.', 'El silencio de <b>redonda</b> cuelga de la 4.ª línea; el de <b>blanca</b> se sienta sobre la 3.ª. El de <b>negra</b> parece un rayo zigzag; el de <b>corchea</b> parece una pequeña «7» con un punto.', 'Contar los silencios en voz baja es clave para entrar a tiempo.'],
      fx: 'Redonda 4 · Blanca 2 · Negra 1 · Corchea ½',
      fig: function () { return lnStaff({ items: [{ r: 'w', lab: 'redonda' }, { r: 'h', lab: 'blanca' }, { r: 'q', lab: 'negra' }, { r: 'e', lab: 'corchea' }] }); },
      qs: function () { return lnRep(function () { return gFigName(true); }, 3).concat(lnRep(function () { return gFigBeats(true); }, 3), lnPool([
        ['El silencio de redonda cuelga de…', 'la 4.ª línea', ['la 2.ª línea', 'la 3.ª línea', 'la 1.ª línea'], 'La redonda cuelga; la blanca se sienta sobre la 3.ª.'],
        ['El silencio de blanca se apoya sobre…', 'la 3.ª línea', ['la 4.ª línea', 'la 1.ª línea', 'la 5.ª línea'], 'La blanca se «sienta» sobre la línea central.'],
        ['Cuando hay un silencio, el pulso…', 'sigue contando aunque no toques', ['se detiene', 'se acelera', 'desaparece'], 'Los silencios también son ritmo.']], 2)); } },
    { id: 'p5', tr: 'par', lv: 1, t: 'El compás', d: 'Cómo se agrupan los tiempos',
      intro: ['Las <b>barras de compás</b> dividen la música en compases iguales. El número que está al inicio (<b>indicación de compás</b>) dice cómo se cuenta.', 'El número de <b>arriba</b> dice cuántos tiempos hay en cada compás. El de <b>abajo</b> dice qué figura vale un tiempo: 2 = blanca, 4 = negra, 8 = corchea.', 'En <b>4/4</b>: 4 negras por compás. En <b>3/4</b> (vals): 3 negras. Cada compás debe sumar exactamente su cantidad de tiempos.'],
      fx: '4/4 = cuatro negras por compás',
      fig: function () { return lnStaff({ time: [4, 4], end: 1, items: [{ n: 'B4', d: 'q' }, { n: 'B4', d: 'q' }, { n: 'B4', d: 'q' }, { n: 'B4', d: 'q' }, { bar: 1 }, { n: 'B4', d: 'h' }, { n: 'B4', d: 'h' }] }); },
      qs: function () { return lnRep(function () { return gTimeSig(false); }, 3).concat(lnRep(function () { return gTimeSig(true); }, 2), lnRep(gMeasure, 3)); } },
    { id: 'p6', tr: 'par', lv: 2, t: 'Puntillo y ligadura', d: 'Alargar una nota',
      intro: ['Un <b>puntillo</b> (puntito a la derecha de la nota) agrega <b>la mitad</b> de su duración: blanca con puntillo = 2 + 1 = <b>3</b> tiempos; negra con puntillo = 1 + ½ = <b>1½</b>.', 'Una <b>ligadura de unión</b> es una curva entre dos notas <b>iguales</b>: se toca una sola vez y se suman sus duraciones.', 'El <b>calderón</b> (un arco con un punto) sobre una nota o silencio indica sostenerlo más tiempo del escrito, a juicio de quien dirige.'],
      fx: 'Puntillo: + la mitad · Ligadura: se suman',
      fig: function () { return lnStaff({ time: [4, 4], items: [{ n: 'B4', d: 'h', dot: 1 }, { n: 'B4', d: 'q' }, { bar: 1 }, { n: 'B4', d: 'h', tie: 1 }, { n: 'B4', d: 'h' }] }); },
      qs: function () { return lnRep(gDotted, 3).concat(lnRep(gTieSum, 3), lnPool([
        ['Un puntillo agrega…', 'la mitad de la duración de la nota', ['el doble', 'un tiempo siempre', 'un cuarto de tiempo'], 'Blanca con puntillo = 2 + 1 = 3.'],
        ['Una ligadura de unión se usa entre notas…', 'iguales', ['distintas', 'de silencios', 'solo de la mano izquierda'], 'Une dos notas iguales en una larga.'],
        ['El calderón (arco con punto) indica…', 'sostener la nota más de lo escrito', ['tocar más fuerte', 'saltar la nota', 'repetirla'], 'Quien dirige decide cuánto durará.']], 2)); } },
    { id: 'p7', tr: 'par', lv: 2, t: 'Sostenidos, bemoles y becuadros', d: 'Subir y bajar medio tono',
      intro: ['Un <b>sostenido (♯)</b> antes de la nota la sube un semitono. Un <b>bemol (♭)</b> la baja un semitono. Un <b>becuadro (♮)</b> cancela el signo anterior.', 'El signo se escribe a la <b>izquierda</b> de la nota, a su misma altura.', 'Dentro de un compás, el sostenido o bemol sigue valiendo para esa nota hasta la barra de compás.'],
      fx: '♯ sube ½ tono · ♭ baja ½ tono · ♮ cancela',
      fig: function () { return lnStaff({ items: [{ n: 'F4', d: 'q', acc: '#', lab: 'Fa♯' }, { n: 'B4', d: 'q', acc: 'b', lab: 'Si♭' }, { n: 'B4', d: 'q', acc: 'n', lab: 'Si♮' }] }); },
      qs: function () { return lnRep(function () { return gNoteAcc('sol'); }, 5).concat(lnRep(function () { return gNoteAcc('fa'); }, 1), lnPool([
        ['Un becuadro (♮) sirve para…', 'cancelar un sostenido o bemol anterior', ['subir la nota', 'bajar la nota', 'repetir la nota'], 'Regresa la nota a su sonido natural.'],
        ['Un sostenido en un compás sigue valiendo…', 'hasta la barra del compás', ['solo para esa nota', 'para toda la pieza', 'nunca'], 'Se cancela con becuadro o al cambiar de compás.']], 2)); } },
    { id: 'p8', tr: 'par', lv: 2, t: 'La clave de Fa', d: 'Para notas graves: bajo y mano izquierda',
      intro: ['La <b>clave de Fa</b> es la de los sonidos graves: bajo, trombón y la mano izquierda del piano. Sus dos puntos rodean la 4.ª línea, que es Fa.', 'Las líneas, de abajo hacia arriba: <b>Sol – Si – Re – Fa – La</b>. Los espacios: <b>La – Do – Mi – Sol</b>.', 'El Do central sigue siendo el mismo: en clave de Fa se escribe arriba del pentagrama con línea adicional.'],
      fx: 'Líneas: Sol Si Re Fa La · Espacios: La Do Mi Sol',
      fig: function () { return '<div class="lncap">Las líneas</div>' + lnStaff({ clef: 'fa', items: [{ n: 'G2', d: 'q', lab: 'Sol' }, { n: 'B2', d: 'q', lab: 'Si' }, { n: 'D3', d: 'q', lab: 'Re' }, { n: 'F3', d: 'q', lab: 'Fa' }, { n: 'A3', d: 'q', lab: 'La' }] }) + '<div class="lncap">Los espacios</div>' + lnStaff({ clef: 'fa', items: [{ n: 'A2', d: 'q', lab: 'La' }, { n: 'C3', d: 'q', lab: 'Do' }, { n: 'E3', d: 'q', lab: 'Mi' }, { n: 'G3', d: 'q', lab: 'Sol' }] }); },
      qs: function () { return lnRep(function () { return gNoteName('fa', 'E2', 'E4'); }, 5).concat(lnRep(function () { return gReadBuild('fa', 4, 'E2', 'E4'); }, 3)); } },
    { id: 'p9', tr: 'par', lv: 2, t: 'La armadura de clave', d: 'Qué tonalidad indican los ♯ y ♭ del inicio',
      intro: ['Los sostenidos o bemoles que van <b>justo después de la clave</b> son la <b>armadura</b>: valen para toda la pieza y dicen la tonalidad.', 'Para leer una armadura con <b>sostenidos</b>: sube un semitono desde el <b>último sostenido</b>. Con <b>bemoles</b>: el nombre es el <b>penúltimo bemol</b> (con un solo bemol, es Fa mayor).', 'Orden de los sostenidos: <b>F C G D A E B</b>. Orden de los bemoles: <b>B E A D G C F</b>.'],
      fx: 'Sostenidos: FA DO SOL RE LA MI SI · Bemoles: al revés',
      fig: function () { return '<div class="lncap">1 sostenido = Sol mayor (G)</div>' + lnStaff({ key: 1, items: [] }) + '<div class="lncap">2 bemoles = Si♭ mayor (B♭)</div>' + lnStaff({ key: -2, items: [] }); },
      qs: function () { return lnRep(gKeyRead, 5).concat(lnRep(gKeyCount, 2), lnPool([
        ['Con 4 sostenidos (F♯ C♯ G♯ D♯), la tonalidad mayor es…', 'Mi mayor (E)', ['Re mayor (D)', 'La mayor (A)', 'Si mayor (B)'], 'Un semitono arriba del último sostenido: D♯ → E.'],
        ['Con 3 bemoles (B♭ E♭ A♭), la tonalidad mayor es…', 'Mi♭ mayor (E♭)', ['Si♭ mayor (B♭)', 'La♭ mayor (A♭)', 'Fa mayor (F)'], 'El penúltimo bemol: E♭.']], 1)); } },
    { id: 'p10', tr: 'par', lv: 2, t: 'Intervalos y movimiento melódico', d: 'La distancia entre dos notas en el pentagrama',
      intro: ['En el pentagrama, la distancia entre dos notas se cuenta <b>incluyendo ambas</b>: de Do a Mi son tres notas (Do, Re, Mi): una <b>3.ª</b>.', 'Si las notas están en <b>líneas contiguas o espacios contiguos</b> hay una 3.ª; si una está en línea y la otra en el espacio siguiente es una 2.ª.', 'La melodía puede subir, bajar o repetirse. Leer su <b>forma</b> te ayuda a prepararla antes de tocarla.'],
      fx: '2.ª = notas vecinas · 3.ª = salta una · 5.ª = salta tres',
      fig: function () { return lnStaff({ items: [{ n: 'C4', d: 'h', lab: '' }, { n: 'E4', d: 'h', lab: '3.ª' }, { n: 'E4', d: 'h', lab: '' }, { n: 'B4', d: 'h', lab: '5.ª' }] }); },
      qs: function () { return lnRep(gIntervalStaff, 5).concat(lnRep(gDirection, 3)); } },
    { id: 'p11', tr: 'par', lv: 3, t: 'Dinámica y expresión', d: 'Cuánto sonar y cómo hacerlo',
      intro: ['La <b>dinámica</b> dice qué tan fuerte tocar: <b>pp</b> (muy suave) – <b>p</b> (suave) – <b>mp</b> – <b>mf</b> – <b>f</b> (fuerte) – <b>ff</b> (muy fuerte).', 'Los <b>reguladores</b> (&lt; &gt;) suben o bajan poco a poco. Los términos de <b>tempo</b>: Adagio (lento), Andante (moderado), Allegro (rápido); <b>rit.</b> frena y <b>a tempo</b> regresa.', 'La <b>articulación</b>: staccato (corto), legato (unido), acento (marcado). En un canto, la dinámica es lo que le da vida.'],
      fx: 'pp p mp mf f ff · rit. · a tempo',
      qs: function () { return lnBars(LN_DYN, 8); } },
    { id: 'p12', tr: 'par', lv: 3, t: 'Repeticiones y signos de navegación', d: 'El mapa de una partitura',
      intro: ['Para no escribir lo mismo dos veces, las partituras usan <b>repeticiones</b> y signos de salto.', '<b>Barra de repetición</b> (puntos junto a la barra): vuelve a tocar la sección. <b>1.ª y 2.ª casilla</b>: cambian los últimos compases al repetir. <b>D.C.</b> = volver al inicio; <b>D.S.</b> = volver al signo; <b>Fine</b> = fin; <b>Coda</b> = sección de cierre.', 'Antes de tocar, <b>lee el mapa</b>: ubica repeticiones, saltos y la barra final.'],
      fx: 'D.C. al Fine · D.S. al Coda · 1.ª y 2.ª casilla',
      qs: function () { return lnBars(LN_SIGNS, 8); } },
    { id: 'p13', tr: 'par', lv: 3, t: 'Leer una melodía completa', d: 'Todo junto: clave, notas y movimiento',
      intro: ['Para leer una pieza nueva: <b>1)</b> mira la clave, la armadura y el compás; <b>2)</b> ubica la nota más alta y la más baja; <b>3)</b> fíjate en la forma de la melodía; <b>4)</b> cuenta el ritmo; <b>5)</b> toca lento y luego sube el tempo.', 'No leas nota por nota: busca <b>grupos</b> (escalas, saltos, acordes) como quien lee palabras, no letras.', 'Practica a primera vista un poco cada día: es la habilidad que más rápido mejora un músico.'],
      fx: 'Clave · armadura · compás · forma · ritmo · tempo lento',
      qs: function () { return lnRep(function () { return gReadBuild('sol', 5, 'C4', 'A5'); }, 2).concat(lnRep(function () { return gReadBuild('fa', 4, 'E2', 'E4'); }, 1), lnRep(gDirection, 2), lnRep(gIntervalStaff, 2), lnRep(gMeasure, 1)); } }
  ];
  LN_L = LN_L.concat(LN_PAR);

  /* --- acordes híbridos y módulo de armonía avanzada --- */
  // triada sobre un bajo que NO es su raíz: el bajo manda y las notas de arriba dan el color
  var LN_HY = [
    { off: 4, tri: 'm', suf: 'maj7', pcs: [0, 4, 7, 11], why: 'Em sobre C: arriba suenan E, G y B. Contadas desde el bajo C son la 3.ª, la 5.ª y la 7.ª mayor.' },
    { off: 7, tri: '', suf: 'maj9 (sin 3.ª)', pcs: [0, 7, 11, 2], why: 'G sobre C: arriba suenan G, B y D. Desde el bajo C son la 5.ª, la 7.ª mayor y la 9.ª: un acorde abierto, sin 3.ª.' },
    { off: 9, tri: 'm', suf: '6 (sin 5.ª)', pcs: [0, 4, 9], why: 'Am sobre C: arriba suenan A, C y E. Con el bajo en C es la 6.ª, la raíz y la 3.ª: un C6.' },
    { off: 10, tri: '', suf: '9sus4 (sin 5.ª)', pcs: [0, 10, 2, 5], why: 'B♭ sobre C: arriba suenan B♭, D y F. Desde el bajo C son la 7.ª menor, la 9.ª y la 4.ª: un C9sus4.' }
  ];
  function lnHyWhy(h) { var D = { 0: 'raíz', 2: '9.ª', 4: '3.ª', 5: '4.ª', 7: '5.ª', 9: '6.ª', 10: '7.ª menor', 11: '7.ª mayor' }, up = [0, h.e.tri ? 3 : 4, 7].map(function (x) { return (h.bi + h.e.off + x) % 12; }); return acc(h.tri) + ' sobre ' + acc(h.bass) + ': arriba suenan ' + up.map(function (p) { return acc(spell(p, h.fl)); }).join(', ') + '. Desde el bajo son: ' + up.map(function (p) { return D[(p - h.bi + 12) % 12] || '?'; }).join(', ') + '.'; }
  function lnHyBuild(bass) {
    var bi = noteIdx(bass), e = lnPick(LN_HY), fl = e.off === 10 || useFlats(bi, false), tr = (bi + e.off) % 12;
    return { bass: bass, bi: bi, fl: fl, e: e, tri: spell(tr, fl) + e.tri, name: acc(bass) + e.suf, nm: function (x) { return acc(bass) + x.suf; } };
  }
  function gHybridReal() {
    var h = lnHyBuild(lnPick(['C', 'F', 'G', 'D', 'A', 'E'])), wr = LN_HY.filter(function (x) { return x !== h.e; }).map(h.nm).concat([acc(h.tri), acc(h.bass) + 'm7', acc(h.bass) + '7']);
    return lnMc('El acorde <b>' + acc(h.tri) + '/' + acc(h.bass) + '</b> es híbrido. ¿Cuál es el acorde <b>real</b> (con su fundamental)?', h.name, wr, acc(h.tri) + '/' + acc(h.bass) + ' = ' + h.name + '. La fundamental es el bajo (' + acc(h.bass) + '). ' + lnHyWhy(h));
  }
  function gHybridRoot() {
    var h = lnHyBuild(lnPick(['C', 'F', 'G', 'D', 'A', 'E'])), t = spell((h.bi + h.e.off) % 12, h.fl), third = spell((h.bi + h.e.off + (h.e.tri ? 3 : 4)) % 12, h.fl);
    return lnMc('En el acorde <b>' + acc(h.tri) + '/' + acc(h.bass) + '</b>, ¿cuál es la <b>fundamental</b> (la nota sobre la que se construye el acorde real)?', acc(h.bass), [acc(t), acc(third), acc(spell((h.bi + 7) % 12, h.fl)), acc(spell((h.bi + 5) % 12, h.fl))], 'La nota que va después de la diagonal es el bajo, y el bajo es la fundamental del acorde real: ' + acc(h.tri) + '/' + acc(h.bass) + ' → ' + h.name + '.');
  }
  function gHybridBuild() {
    var h = lnHyBuild(lnPick(['C', 'F', 'G', 'D', 'A'])), notes = h.e.pcs.map(function (x) { return spell((h.bi + x) % 12, h.fl); });
    return lnBuild('Arma las notas del acorde real de <b>' + acc(h.tri) + '/' + acc(h.bass) + '</b> (' + h.name + '): toca todas sus notas.', notes, false, h.name + ' = ' + notes.map(acc).join(' – ') + '. ' + lnHyWhy(h));
  }
  // dominantes secundarias: el V7 de otro grado de la tonalidad
  function lnSecs(root) {
    var rows = diatonic(root, false), ki = noteIdx(root), fl = useFlats(ki, false);
    return [1, 2, 3, 4, 5].map(function (t) { var tr = noteIdx(rows[t].root), dr = spell((tr + 7) % 12, fl); return { rom: rows[t].roman, dom: acc(dr) + '7', tgt: acc(rows[t].root + rows[t].tri), lt: acc(spellDeg(dr, 3, 4)) }; });
  }
  function gSecDom() {
    var root = lnPick(['C', 'G', 'D', 'F']), sec = lnPick(lnSecs(root)), all = lnSecs(root);
    if (lnR(2)) {
      return lnMc('En <b>' + acc(root) + ' mayor</b>, ¿cuál es el <b>V7/' + sec.rom + '</b> (el dominante que resuelve en ' + sec.tgt + ')?', sec.dom, all.filter(function (x) { return x !== sec; }).map(function (x) { return x.dom; }).concat([acc(spell((noteIdx(root) + 7) % 12, useFlats(noteIdx(root), false))) + '7']), sec.dom + ' es el V7 de ' + sec.tgt + ': está una 5.ª arriba de ' + sec.tgt.replace(/m$/, '') + ' y su 3.ª (' + sec.lt + ') es la sensible de ' + sec.tgt + '. Resuelve: ' + sec.dom + ' → ' + sec.tgt + '.');
    }
    return lnMc('En <b>' + acc(root) + ' mayor</b>, el acorde <b>' + sec.dom + '</b> no es del campo armónico. ¿De qué acorde es el dominante?', sec.rom + ' (' + sec.tgt + ')', all.filter(function (x) { return x !== sec; }).map(function (x) { return x.rom + ' (' + x.tgt + ')'; }), sec.dom + ' es el V7 de ' + sec.tgt + ' (' + sec.rom + '). Trae una nota fuera de la tonalidad (' + sec.lt + ') que empuja hacia ' + sec.tgt + '.');
  }
  function gDom7Build() {
    var root = lnPick(['C', 'G', 'D', 'F', 'A', 'E']), notes = lnChordNotes(root, SEV_T.dom7);
    return lnBuild('Arma el acorde dominante <b>' + acc(root) + '7</b>: toca sus 4 notas.', notes, false, acc(root) + '7 = ' + notes.map(acc).join(' – ') + '. Su 3.ª (' + acc(notes[1]) + ') y su 7.ª (' + acc(notes[3]) + ') forman el tritono.');
  }
  function gTritone() {
    var root = lnPick(['C', 'G', 'D', 'F', 'A', 'E']), n = lnChordNotes(root, SEV_T.dom7), pairs = [[n[1], n[3]], [n[0], n[2]], [n[0], n[3]], [n[2], n[3]]], right = acc(n[1]) + ' y ' + acc(n[3]);
    return lnMc('En <b>' + acc(root) + '7</b>, ¿qué dos notas forman el <b>tritono</b> (3 tonos = 6 semitonos), la tensión que pide resolver?', right, pairs.slice(1).map(function (p) { return acc(p[0]) + ' y ' + acc(p[1]); }), 'El tritono de ' + acc(root) + '7 está entre su 3.ª (' + acc(n[1]) + ') y su 7.ª (' + acc(n[3]) + '). Al resolver, la 3.ª sube medio tono y la 7.ª baja medio tono.');
  }
  function gIIVI() {
    var root = lnPick(['C', 'G', 'D', 'F', 'Bb', 'Eb']), ki = noteIdx(root), fl = useFlats(ki, false), nm = function (i, s) { return acc(spell(i % 12, fl)) + s; };
    var tg = lnPick([[0, 'maj7', 'I'], [5, '', 'IV'], [7, '', 'V']]), ti = (ki + tg[0]) % 12;
    var right = nm(ti + 2, 'm7') + ' – ' + nm(ti + 7, '7') + ' – ' + nm(ti, tg[1]);
    var wr = [nm(ti + 2, '7') + ' – ' + nm(ti + 7, 'm7') + ' – ' + nm(ti, tg[1]), nm(ti + 5, 'm7') + ' – ' + nm(ti + 7, '7') + ' – ' + nm(ti, tg[1]), nm(ti + 2, 'm7') + ' – ' + nm(ti + 5, '7') + ' – ' + nm(ti, tg[1]), nm(ti + 2, 'm7') + ' – ' + nm(ti + 7, '7') + ' – ' + nm(ti + 5, tg[1])];
    return lnMc(tg[0] === 0 ? 'En <b>' + acc(root) + ' mayor</b>, ¿cuál es el <b>ii – V – I</b>?' : 'En <b>' + acc(root) + ' mayor</b>, ¿cuál es el <b>ii – V</b> que lleva al grado <b>' + tg[2] + '</b> (' + nm(ti, '') + ')?', right, wr, 'El ii–V–I de ' + nm(ti, '') + ': ii7 (' + nm(ti + 2, 'm7') + ') – V7 (' + nm(ti + 7, '7') + ') – ' + nm(ti, tg[1] || '') + '. Es el movimiento más usado para llegar a «casa».');
  }
  var LN_NP = [
    ['C4 D4 E4', 'nota de paso', 'Va por grados entre dos notas del acorde (C y E) y no pertenece al acorde.'],
    ['E4 D4 C4', 'nota de paso', 'Baja por grados entre dos notas del acorde.'],
    ['G4 F4 E4', 'nota de paso', 'Baja por grados de G a E, pasando por F, que no es del acorde.'],
    ['E4 F4 E4', 'bordadura (floreo)', 'Sale de una nota del acorde por grado y regresa a la misma.'],
    ['G4 A4 G4', 'bordadura (floreo)', 'Sale de G, sube un grado y regresa a G.'],
    ['C5 B4 C5', 'bordadura (floreo)', 'Sale de C, baja un grado y regresa a C.']
  ];
  function gNonChord() {
    var t = lnPick(LN_NP);
    return lnFig(lnMc('Sobre un acorde de <b>C</b> (C – E – G), la nota <b>del medio</b> de esta figura es una…', t[1], ['nota de paso', 'bordadura (floreo)', 'nota del acorde', 'anticipación'].filter(function (x) { return x !== t[1]; }).concat(['retardo']), t[2]), lnStaff({ items: t[0].split(' ').map(function (n) { return { n: n, d: 'q' }; }), alt: 'Tres notas seguidas' }));
  }
  var LN_BO = [['iv', 5, 'm', 'iv (menor)'], ['♭VII', 10, '', '♭VII'], ['♭VI', 8, '', '♭VI'], ['♭III', 3, '', '♭III']];
  function gBorrow() {
    var root = lnPick(['C', 'G', 'D', 'F', 'A']), ki = noteIdx(root), t = lnPick(LN_BO), name = acc(spell((ki + t[1]) % 12, true)) + t[2];
    return lnMc('En <b>' + acc(root) + ' mayor</b>, el acorde <b>' + name + '</b> no es del campo armónico: está «prestado» de la tonalidad menor paralela. ¿Qué grado es?', t[3], LN_BO.filter(function (x) { return x !== t; }).map(function (x) { return x[3]; }).concat(['V']), name + ' es el ' + t[3] + ' prestado de ' + acc(root) + ' menor. Da un color más oscuro y emotivo sin cambiar de tono.');
  }
  function gTriSub() {
    var root = lnPick(['C', 'G', 'D', 'F', 'A', 'E']), ki = noteIdx(root), fl = useFlats(ki, false), v = acc(spell((ki + 7) % 12, fl)) + '7', sub = acc(spell((ki + 1) % 12, true)) + '7';
    var wr = [acc(spell((ki + 6) % 12, true)) + '7', acc(spell((ki + 5) % 12, fl)) + '7', acc(spell((ki + 3) % 12, true)) + '7', acc(spell((ki + 2) % 12, fl)) + '7'];
    return lnMc('En <b>' + acc(root) + ' mayor</b>, el V7 es <b>' + v + '</b>. ¿Cuál es su <b>sustituto tritonal</b> (♭II7)?', sub, wr, v + ' y ' + sub + ' comparten el mismo tritono (sus 3.ª y 7.ª se intercambian). ' + sub + ' está un semitono arriba de ' + acc(root) + ' (es el ♭II7). Resuelve igual al I y deja el bajo bajando medio tono.');
  }

  var LN_ADV = [
    { id: 'a6', tr: 'arm', lv: 2, t: 'Acordes híbridos', d: 'Em/C, Am/C… cuál es su fundamental',
      intro: ['Un <b>acorde híbrido</b> se escribe con una diagonal: <b>Em/C</b>. Lo de la <b>izquierda</b> es el acorde que tocan las manos; lo de la <b>derecha</b> es la nota del <b>bajo</b>.', 'Cuando el bajo <b>no</b> es una nota del acorde de arriba, sumas todo y sale un acorde distinto. La <b>fundamental</b> del acorde real es siempre la nota del bajo: Em/C es, en realidad, un <b>Cmaj7</b> (C – E – G – B).', 'Pasa lo mismo con otros: <b>B♭/C</b> = C9sus4, y <b>D/C</b> da un sonido lidio (brillante, abierto) porque la ♯4 (F♯) entra en el acorde.', 'Cómo calcularlo: ponte en la nota del bajo, cuenta de ahí hacia arriba cada nota de la tríada y nómbralas por grado (3.ª, 5.ª, 7.ª, 9.ª…).'],
      fx: function () { return 'Em/C = Cmaj7 · Am/C = C6 · G/C = Cmaj9 (sin 3.ª)'; },
      fig: function () { return lnStaff({ items: [{ n: 'C3', d: 'w', lab: 'Bajo: C' }].concat([]), clef: 'fa', alt: 'El bajo' }) + '<div class="lncap nocaps">Arriba: Em (E – G – B) → juntas: C E G B = Cmaj7</div>'; },
      demo: [{ l: 'Em solo', m: [64, 67, 71] }, { l: 'Em/C (Cmaj7)', m: [48, 64, 67, 71] }, { l: 'Am/C (C6)', m: [48, 57, 60, 64] }, { l: 'G/C (Cmaj9)', m: [48, 67, 71, 74] }],
      qs: function () { return lnRep(gHybridReal, 4).concat(lnRep(gHybridRoot, 2), lnRep(gHybridBuild, 2)); } },
    { id: 'v1', tr: 'avz', lv: 3, t: 'Dominantes y el tritono', d: 'Por qué el V7 pide volver a casa',
      intro: ['El acorde <b>dominante</b> (V7) es el que más <b>tensión</b> tiene: lleva tríada mayor y 7.ª menor (1 – 3 – 5 – ♭7). En C mayor es G7 (G – B – D – F).', 'Esa tensión viene de dos de sus notas: la <b>3.ª</b> (B) y la <b>7.ª</b> (F) forman un <b>tritono</b>: 3 tonos, 6 semitonos, el intervalo más inestable.', 'El tritono se <b>resuelve</b>: la 3.ª sube medio tono (B → C) y la 7.ª baja medio tono (F → E). Por eso G7 → C suena a llegar a casa.', 'Todo acorde dominante (7) —no solo el V— trae su tritono y quiere resolver una 5.ª abajo (o 4.ª arriba).'],
      fx: function () { return 'V7 = 1 – 3 – 5 – ♭7 · tritono: 3.ª y 7.ª'; },
      demo: [{ l: 'G7 (tensión)', m: [43, 59, 62, 65] }, { l: 'G7 → C', ms: [[43, 59, 62, 65], [48, 60, 64, 67]] }],
      qs: function () { return lnRep(gTritone, 3).concat(lnRep(gDom7Build, 2), lnPool([
        ['¿Cuántos semitonos tiene un tritono?', '6', ['4', '5', '7'], '3 tonos = 6 semitonos: la mitad exacta de la octava.'],
        ['En G7 → C, la 7.ª (F) del acorde dominante…', 'baja medio tono, a E', ['sube medio tono', 'se queda igual', 'baja un tono entero'], 'F → E: la 7.ª baja a la 3.ª del acorde de C.'],
        ['En G7 → C, la 3.ª (B) del dominante…', 'sube medio tono, a C', ['baja medio tono', 'se queda igual', 'sube un tono entero'], 'B → C: la sensible sube a la tónica.'],
        ['Un acorde dominante resuelve normalmente…', 'una 5.ª abajo (o 4.ª arriba)', ['una 2.ª arriba', 'una 3.ª abajo', 'no resuelve'], 'G7 → C (de G bajas una 5.ª hasta C).']], 3)); } },
    { id: 'v2', tr: 'avz', lv: 3, t: 'Dominantes secundarias', d: 'V7 de otros grados de la tonalidad',
      intro: ['Una <b>dominante secundaria</b> es el V7 de <b>otro acorde</b> de la tonalidad (no del I). Se escribe <b>V7/ii</b>, <b>V7/V</b>, <b>V7/vi</b>… y se lee «el dominante del ii».', 'Para formarla: toma el acorde al que quieres llegar, sube una 5.ª y hazla dominante (7). En C: <b>A7</b> es el V7/ii (resuelve a Dm) · <b>D7</b> es el V7/V (resuelve a G) · <b>E7</b> es el V7/vi (resuelve a Am) · <b>C7</b> es el V7/IV (resuelve a F).', 'Cada una trae <b>una nota fuera de la tonalidad</b> (la 3.ª del dominante es la sensible del acorde al que va), y eso le da color y dirección a la progresión.', 'Ejemplo en alabanza: C – <b>E7</b> – Am – F: el E7 «empuja» al Am.'],
      fx: function () { return 'En C: V7/ii = A7 · V7/V = D7 · V7/vi = E7 · V7/IV = C7'; },
      demo: [{ l: 'C → E7 → Am', ms: [[48, 64, 67, 72], [40, 64, 68, 71], [45, 64, 69, 72]] }, { l: 'C → D7 → G', ms: [[48, 64, 67, 72], [50, 66, 69, 72], [55, 67, 71, 74]] }],
      qs: function () { return lnRep(gSecDom, 6).concat(lnPool([
        ['Una dominante secundaria es…', 'el V7 de un acorde que no es el I', ['el V7 del I', 'un acorde menor', 'un acorde disminuido'], 'V7/V, V7/vi… cada una resuelve en el acorde al que «apunta».'],
        ['¿Qué trae toda dominante secundaria que no está en la tonalidad?', 'una nota alterada (la sensible del acorde al que va)', ['ninguna nota nueva', 'un cambio de compás', 'un cambio de tempo'], 'Por eso suena «colorida» y con dirección.']], 2)); } },
    { id: 'v3', tr: 'avz', lv: 3, t: 'El ii – V – I', d: 'La cadencia que más se usa para llegar a casa',
      intro: ['El <b>ii – V – I</b> es la progresión más importante de la armonía: <b>ii7</b> (subdominante) → <b>V7</b> (dominante) → <b>Imaj7</b> (tónica). En C: <b>Dm7 – G7 – Cmaj7</b>.', 'El bajo hace un círculo de 5.as: D → G → C. Cada acorde es el dominante «de segundo grado» del siguiente.', 'También puedes hacer un <b>ii – V secundario</b> para llegar a cualquier otro grado: ii–V hacia el V (G) en C es <b>Am7 – D7</b>.', 'Sirve para modular: un ii–V del tono nuevo te lleva ahí con naturalidad.'],
      fx: function () { return 'ii7 – V7 – Imaj7 · en C: Dm7 – G7 – Cmaj7'; },
      demo: [{ l: 'Dm7 – G7 – Cmaj7', ms: [[50, 60, 65, 69], [43, 59, 62, 65], [48, 59, 64, 67]] }, { l: 'Am7 – D7 – G', ms: [[45, 60, 64, 67], [50, 60, 66, 69], [43, 59, 62, 67]] }],
      qs: function () { return lnRep(gIIVI, 6).concat(lnPool([
        ['En el ii – V – I, el segundo acorde es…', 'el dominante (V7)', ['la tónica', 'la subdominante', 'el vi'], 'ii (subdominante) → V (dominante) → I (tónica).'],
        ['El bajo en un ii – V – I se mueve…', 'por 5.as descendentes', ['por semitonos', 'siempre en la misma nota', 'por 3.as ascendentes'], 'D → G → C.']], 2)); } },
    { id: 'v4', tr: 'avz', lv: 3, t: 'Notas de paso y notas ajenas', d: 'Notas que no son del acorde y cómo adornan la melodía',
      intro: ['No todas las notas de una melodía son del acorde. Las que no lo son se llaman <b>notas ajenas</b> y dan movimiento.', '<b>Nota de paso</b>: va por grados entre dos notas del acorde (C – <b>D</b> – E). <b>Bordadura (floreo)</b>: sale de una nota, va a un grado vecino y regresa (E – <b>F</b> – E).', '<b>Retardo (suspensión)</b>: una nota del acorde anterior se queda y choca antes de resolver por grado (por ejemplo F sobre un acorde de C, que resuelve a E). <b>Anticipación</b>: llega antes de su acorde. <b>Apoyatura</b>: cae en tiempo fuerte y luego se resuelve por grado. <b>Escapada</b>: sale por grado y salta en dirección contraria.', 'Truco al improvisar: las notas ajenas van en tiempos <b>débiles</b>; las notas del acorde, en los fuertes y al terminar la frase.'],
      fx: function () { return 'Paso: C – D – E · Bordadura: E – F – E'; },
      fig: function () { return lnStaff({ items: [{ n: 'C4', d: 'q' }, { n: 'D4', d: 'q', lab: 'paso' }, { n: 'E4', d: 'q' }, { bar: 1 }, { n: 'E4', d: 'q' }, { n: 'F4', d: 'q', lab: 'bordadura' }, { n: 'E4', d: 'q' }] }); },
      qs: function () { return lnRep(gNonChord, 4).concat(lnPool([
        ['Una nota ajena que llega por grado y se resuelve en el acorde siguiente, pero cae en tiempo fuerte, se llama…', 'apoyatura', ['nota de paso', 'bordadura', 'anticipación'], 'La apoyatura «se apoya» en tiempo fuerte y resuelve por grado.'],
        ['Una nota del acorde anterior que se queda sonando y choca antes de resolver es un…', 'retardo (suspensión)', ['floreo', 'paso', 'tritono'], 'Retardo: tensión que se suelta al resolver.'],
        ['La nota que llega antes de que cambie el acorde se llama…', 'anticipación', ['retardo', 'bordadura', 'paso'], 'Anticipa la nota del acorde que viene.'],
        ['Las notas ajenas conviene ponerlas en tiempos…', 'débiles', ['fuertes', 'ninguno', 'solo al final'], 'Los tiempos fuertes son para notas del acorde.']], 4)); } },
    { id: 'v5', tr: 'avz', lv: 3, t: 'Acordes prestados', d: 'Intercambio modal: tomar acordes del tono menor',
      intro: ['Un <b>acorde prestado</b> viene de la tonalidad <b>menor paralela</b> (la que tiene la misma tónica): en C mayor se «prestan» acordes de C menor.', 'Los más usados: <b>iv</b> (Fm en C): sonido de «amén» agridulce · <b>♭VII</b> (B♭): rock, gospel, victoria · <b>♭VI</b> (A♭): épico y emotivo · <b>♭III</b> (E♭): oscuro y poderoso.', 'Típico en alabanza: <b>I – IV – iv – I</b> (el IV mayor que se vuelve menor) o <b>I – ♭VII – IV</b> (sonido mixolidio).', 'Se escriben con ♭ delante del número romano y cambian el color sin cambiar de tono.'],
      fx: function () { return 'En C: iv = Fm · ♭VII = B♭ · ♭VI = A♭ · ♭III = E♭'; },
      demo: [{ l: 'C → F → Fm → C', ms: [[48, 64, 67, 72], [53, 65, 69, 72], [53, 65, 68, 72], [48, 64, 67, 72]] }, { l: 'C → B♭ → F', ms: [[48, 64, 67, 72], [46, 62, 65, 70], [53, 65, 69, 72]] }],
      qs: function () { return lnRep(gBorrow, 6).concat(lnPool([
        ['Un acorde prestado se toma de…', 'la tonalidad paralela (mayor ↔ menor)', ['otro instrumento', 'un tono vecino al azar', 'la escala cromática'], 'Misma tónica, otro modo.'],
        ['El iv de C mayor (Fm) suena…', 'agridulce, como un «amén» triste', ['alegre y brillante', 'tenso como un dominante', 'sin color'], 'Muy usado al final del canto o en la cadencia.']], 2)); } },
    { id: 'v6', tr: 'avz', lv: 3, t: 'Sustitución tritonal', d: 'Cambiar el V7 por el ♭II7',
      intro: ['El V7 y el <b>♭II7</b> comparten el mismo tritono (su 3.ª y su 7.ª se intercambian). Por eso se pueden <b>sustituir</b>.', 'En C: <b>G7</b> (B y F) puede cambiarse por <b>D♭7</b> (F y C♭=B). Ambos resuelven al I: G7 → C o D♭7 → C.', 'El bajo ahora baja por semitonos (D♭ → C) en lugar de saltar una 5.ª: suena más suave y jazzístico.', 'Ejemplo: Dm7 – <b>D♭7</b> – Cmaj7 (en vez de Dm7 – G7 – Cmaj7).'],
      fx: function () { return 'G7 ⇄ D♭7 (mismo tritono: B – F)'; },
      demo: [{ l: 'Dm7 – G7 – C', ms: [[50, 60, 65, 69], [43, 59, 62, 65], [48, 59, 64, 67]] }, { l: 'Dm7 – D♭7 – C', ms: [[50, 60, 65, 69], [49, 59, 63, 65], [48, 59, 64, 67]] }],
      qs: function () { return lnRep(gTriSub, 5).concat(lnPool([
        ['Dos dominantes que se pueden sustituir entre sí tienen en común…', 'el mismo tritono', ['la misma 5.ª', 'la misma raíz', 'ninguna nota'], 'Sus 3.ª y 7.ª se intercambian.'],
        ['Con la sustitución tritonal el bajo, al resolver, baja…', 'medio tono', ['una 5.ª', 'una 3.ª', 'una octava'], 'D♭ → C.'],
        ['El sustituto tritonal del V7 se llama…', '♭II7', ['♭VII', 'iv', 'vi7'], 'Está un semitono arriba de la tónica.']], 3)); } }
  ];
  LN_L = LN_L.concat(LN_ADV);

  /* --- conoce tu instrumento: teclado, guitarra y bajo (nombres de las notas, trastes y dedos) --- */
  var LN_BLK = { 1: 'C♯ / D♭', 3: 'D♯ / E♭', 6: 'F♯ / G♭', 8: 'G♯ / A♭', 10: 'A♯ / B♭' };
  var LN_SHN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  var LN_NATL = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };            // semitono -> letra (índice de LN_L7) solo para las naturales
  // teclado de dos octavas (C a B). hi: teclas marcadas (0–23); marks: {tecla: texto}; labC: pone «C» bajo las dos C; white / black: nombres en todas las teclas
  function lnKb(o) {
    var W = 24, N = 14, H = 90, BH = 54, bw = 14, svg = '<svg class="lnkb" viewBox="0 0 ' + (W * N + 2) + ' ' + (H + 6) + '" role="img" aria-label="' + (o.alt || 'Teclado de piano') + '">', i, wpc = [0, 2, 4, 5, 7, 9, 11], idx, mk;
    var hi = o.hi || [], marks = o.marks || {};
    for (i = 0; i < N; i++) {
      idx = wpc[i % 7] + 12 * Math.floor(i / 7);
      svg += '<rect x="' + (1 + i * W) + '" y="2" width="' + W + '" height="' + H + '" rx="2" fill="#f4f4f4" stroke="#111" stroke-width="1.2"/>';
      if (o.white || (o.labC && wpc[i % 7] === 0)) svg += '<text x="' + (1 + i * W + W / 2) + '" y="' + (H - 6) + '" font-size="10" text-anchor="middle" fill="#111" stroke="none" font-weight="700">' + LN_L7[LN_NATL[wpc[i % 7]]] + '</text>';
    }
    for (i = 0; i < N; i++) {
      var pc = wpc[i % 7] + 12 * Math.floor(i / 7) + 1; if (wpc[i % 7] === 4 || wpc[i % 7] === 11 || i === N - 1) continue;
      var bx = 1 + (i + 1) * W - bw / 2;
      svg += '<rect x="' + bx + '" y="2" width="' + bw + '" height="' + BH + '" rx="1.5" fill="#111" stroke="#111"/>';
      if (o.black) { var nm = LN_BLK[pc % 12].split(' / '); svg += '<text x="' + (bx + bw / 2) + '" y="' + (BH - 22) + '" font-size="8.5" text-anchor="middle" fill="#fff" stroke="none">' + nm[0] + '</text><text x="' + (bx + bw / 2) + '" y="' + (BH - 11) + '" font-size="8.5" text-anchor="middle" fill="#fff" stroke="none">' + nm[1] + '</text>'; }
    }
    // marcas encima: círculo con un número o vacío
    for (i = 0; i < N; i++) {
      var pw = wpc[i % 7], wi = pw + 12 * Math.floor(i / 7);
      [wi, wi + 1].forEach(function (k, j) {
        if (j === 1 && (pw === 4 || pw === 11 || i === N - 1)) return;
        if (hi.indexOf(k) < 0 && marks[k] == null) return;
        var cx = j === 0 ? 1 + i * W + W / 2 : 1 + (i + 1) * W, cy = j === 0 ? H - 28 : BH - 12;
        svg += '<circle cx="' + cx + '" cy="' + cy + '" r="8" ' + (j === 0 ? 'fill="#111" stroke="#111"' : 'fill="#fff" stroke="#fff"') + '/>';
        if (marks[k] != null) svg += '<text x="' + cx + '" y="' + (cy + 4) + '" font-size="11" font-weight="700" text-anchor="middle" ' + (j === 0 ? 'fill="#fff"' : 'fill="#111"') + ' stroke="none">' + marks[k] + '</text>';
      });
    }
    return svg + '</svg>';
  }
  // mástil de guitarra o bajo, de lado: la cuerda 1 va arriba. open: midi al aire de cada cuerda (de la 1.ª a la última); trastes 0–7
  function lnFret(o) {
    var ns = o.open.length, F = 7, x0 = 52, fw = 40, sy = 22, y0 = 18, W = x0 + F * fw + 10, Hh = y0 + (ns - 1) * sy + 38, s, f, svg;
    svg = '<svg class="lnfret" viewBox="0 0 ' + W + ' ' + Hh + '" role="img" aria-label="' + (o.alt || 'Mástil') + '"><g stroke="currentColor" fill="none" stroke-width="1.2">';
    for (s = 0; s < ns; s++) svg += '<line x1="' + x0 + '" y1="' + (y0 + s * sy) + '" x2="' + (x0 + F * fw) + '" y2="' + (y0 + s * sy) + '"/>';
    for (f = 0; f <= F; f++) svg += '<line x1="' + (x0 + f * fw) + '" y1="' + y0 + '" x2="' + (x0 + f * fw) + '" y2="' + (y0 + (ns - 1) * sy) + '"' + (f === 0 ? ' stroke-width="4"' : '') + '/>';
    svg += '</g>';
    for (f = 1; f <= F; f++) svg += '<text x="' + (x0 + (f - 0.5) * fw) + '" y="' + (y0 + (ns - 1) * sy + 20) + '" font-size="11" text-anchor="middle" fill="currentColor" opacity=".75" stroke="none">' + f + '</text>';
    svg += '<text x="' + (x0 - 14) + '" y="' + (y0 + (ns - 1) * sy + 20) + '" font-size="10" text-anchor="middle" fill="currentColor" opacity=".75" stroke="none">traste</text>';
    for (s = 0; s < ns; s++) {
      var pcO = o.open[s] % 12, nmO = LN_SHN[pcO];
      svg += '<text x="' + (x0 - 30) + '" y="' + (y0 + s * sy + 4) + '" font-size="11" text-anchor="end" fill="currentColor" stroke="none">' + (s + 1) + '.ª</text>';
      if (o.names) svg += '<text x="' + (x0 - 12) + '" y="' + (y0 + s * sy + 4) + '" font-size="12" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">' + nmO + '</text>';
      for (f = 0; f <= F; f++) {
        var pc = (o.open[s] + f) % 12, nat = LN_NATL[pc] != null, cx = f === 0 ? x0 - 12 : x0 + (f - 0.5) * fw, cy = y0 + s * sy;
        if (o.all && nat && f > 0) svg += '<circle cx="' + cx + '" cy="' + cy + '" r="8.5" style="fill:var(--card)" stroke="currentColor" stroke-width="1.2"/><text x="' + cx + '" y="' + (cy + 4) + '" font-size="11" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">' + LN_L7[LN_NATL[pc]] + '</text>';
        if (o.dot && o.dot[0] === s && o.dot[1] === f) svg += (f === 0 ? '<circle cx="' + (x0 - 12) + '" cy="' + cy + '" r="9" fill="none" stroke="currentColor" stroke-width="2.4"/>' : '<circle cx="' + cx + '" cy="' + cy + '" r="9" fill="currentColor"/>');
      }
    }
    return svg + '</svg>';
  }
  function lnNatNm(pc) { return lnNm(LN_NATL[pc]); }
  function lnNotesUp(openPc, f) { var out = [], k; for (k = 0; k <= f; k++) out.push(LN_SHN[(openPc + k) % 12]); return out.join(' → '); }
  function gKbWhite() {
    var pcs = [0, 2, 4, 5, 7, 9, 11], pc = lnPick(pcs), oct = lnR(2), l = LN_NATL[pc];
    var others = [0, 1, 2, 3, 4, 5, 6].filter(function (x) { return x !== l; });
    return lnFig(lnMc('¿Qué nota es la tecla marcada?', lnNm(l), others.map(lnNm), lnNm(l) + '. ' + (pc === 0 ? 'C está justo a la izquierda del grupo de 2 teclas negras.' : pc === 5 ? 'F está justo a la izquierda del grupo de 3 teclas negras.' : 'Cuenta desde la C más cercana a la izquierda: C D E F G A B.')), lnKb({ labC: true, hi: [pc + 12 * oct], alt: 'Teclado con una tecla blanca marcada' }));
  }
  function gKbBlack() {
    var pc = lnPick([1, 3, 6, 8, 10]), oct = lnR(2), right = LN_BLK[pc], wr = [1, 3, 6, 8, 10].filter(function (x) { return x !== pc; }).map(function (x) { return LN_BLK[x]; });
    return lnFig(lnMc('¿Cómo se llama la tecla negra marcada?', right, wr, 'Cada tecla negra tiene dos nombres: sube un semitono desde la blanca de su izquierda (♯) o baja un semitono desde la de su derecha (♭): ' + right + '.'), lnKb({ labC: true, hi: [pc + 12 * oct], alt: 'Teclado con una tecla negra marcada' }));
  }
  var LN_GOPEN = [64, 59, 55, 50, 45, 40], LN_BOPEN = [43, 38, 33, 28];
  function gStrOpen(open, nm, bass) {
    var s = lnR(open.length), pc = open[s] % 12, l = LN_NATL[pc], others = [0, 1, 2, 3, 4, 5, 6].filter(function (x) { return x !== l; });
    return lnFig(lnMc('¿Qué nota suena la <b>cuerda ' + (s + 1) + '.ª</b> al aire (sin pisar)?', lnNm(l), others.map(lnNm), 'La ' + (s + 1) + '.ª cuerda ' + (bass ? 'del bajo' : 'de la guitarra') + ' suena ' + LN_L7[l] + '. De la más grave a la más aguda: ' + nm + '.'), lnFret({ open: open, dot: [s, 0], alt: 'Mástil con una cuerda marcada' }));
  }
  function gStrFret(open) {
    var spots = [], s, f; for (s = 0; s < open.length; s++) for (f = 1; f <= 7; f++) if (LN_NATL[(open[s] + f) % 12] != null) spots.push([s, f]);
    var p = lnPick(spots), pc = (open[p[0]] + p[1]) % 12, l = LN_NATL[pc], others = [0, 1, 2, 3, 4, 5, 6].filter(function (x) { return x !== l; });
    return lnFig(lnMc('¿Qué nota es el punto marcado? (cuerda ' + (p[0] + 1) + '.ª, traste ' + p[1] + ')', lnNm(l), others.map(lnNm), 'Cuerda ' + (p[0] + 1) + '.ª al aire = ' + LN_SHN[open[p[0]] % 12] + '. Cada traste sube un semitono: ' + lnNotesUp(open[p[0]] % 12, p[1]) + '.'), lnFret({ open: open, names: true, dot: p, alt: 'Mástil con una nota marcada' }));
  }
  var LN_INSTR = [
    { id: 'a7', tr: 'arm', lv: 1, t: 'Tu teclado: las teclas y los dedos', d: 'Nombres de las teclas y numeración de los dedos',
      intro: ['Las teclas <b>blancas</b> son las notas naturales: C D E F G A B, y luego se repiten. Las <b>negras</b> son las alteradas (♯ y ♭): cada una tiene dos nombres.', 'Para ubicarte mira las teclas negras: van en grupos de <b>2</b> y de <b>3</b>. La nota <b>C</b> es la blanca que está justo a la izquierda del grupo de 2. La <b>F</b> está justo a la izquierda del grupo de 3.', 'Los dedos se numeran igual en las dos manos: <b>1 pulgar, 2 índice, 3 medio, 4 anular, 5 meñique</b>. Un acorde de tres notas se toca normalmente con los dedos <b>1 – 3 – 5</b>.', 'Entre <b>E–F</b> y <b>B–C</b> no hay tecla negra: son semitonos.'],
      fx: '1 pulgar · 2 índice · 3 medio · 4 anular · 5 meñique',
      fig: function () { return lnKb({ white: true, black: true, marks: { 0: '1', 4: '3', 7: '5' }, alt: 'Teclado con los nombres de las teclas; el acorde de C se toca con los dedos 1, 3 y 5' }) + '<div class="lncap nocaps">Las teclas con número son el acorde de C (C – E – G) con la mano derecha: dedos 1 – 3 – 5.</div>'; },
      demo: [{ l: 'Acorde de C (dedos 1 – 3 – 5)', m: [60, 64, 67] }, { l: 'Las teclas blancas, de C a C', r: 0, s: [0, 2, 4, 5, 7, 9, 11, 12] }],
      qs: function () { return lnRep(gKbWhite, 3).concat(lnRep(gKbBlack, 2), lnPool([
        ['La nota C es la tecla blanca que está justo a la izquierda del grupo de…', '2 teclas negras', ['3 teclas negras', '1 tecla negra', '4 teclas negras'], 'Las negras van en grupos de 2 y de 3. C está antes del grupo de 2 y F antes del de 3.'],
        ['En el piano, el dedo 1 es el…', 'pulgar', ['índice', 'medio', 'meñique'], 'Piano: 1 pulgar, 2 índice, 3 medio, 4 anular, 5 meñique.'],
        ['Un acorde de tres notas se toca normalmente con los dedos…', '1 – 3 – 5', ['1 – 2 – 3', '2 – 3 – 4', '3 – 4 – 5'], 'Se salta un dedo entre nota y nota: 1 – 3 – 5.'],
        ['Entre E y F…', 'no hay tecla negra: es un semitono', ['hay una tecla negra', 'hay dos teclas negras', 'hay un tono'], 'E–F y B–C son semitonos naturales.'],
        ['La tecla negra entre C y D se llama…', 'C♯ o D♭', ['solo C♯', 'E♭', 'B♯'], 'Es la misma tecla con dos nombres: C♯ si sube desde C, D♭ si baja desde D.']], 3)); } },
    { id: 'a8', tr: 'arm', lv: 1, t: 'Tu guitarra: cuerdas, trastes y dedos', d: 'Las 6 cuerdas, las notas del mástil y los dedos',
      intro: ['La guitarra tiene <b>6 cuerdas</b>, que se numeran de la más delgada (1.ª) a la más gruesa (6.ª). Al aire suenan, de la 6.ª a la 1.ª: <b>E – A – D – G – B – E</b>.', 'Cada <b>traste</b> (la división de metal) sube la nota un <b>semitono</b>. Ejemplo: la 5.ª cuerda (A) en el traste 2 suena B: A → A♯ → B. En el <b>traste 12</b> suena la misma nota que al aire, una octava más arriba.', 'La mano izquierda numera los dedos así: <b>1 índice, 2 medio, 3 anular, 4 meñique</b>. El pulgar queda detrás del mástil y no se numera.', '<b>Ojo:</b> en el piano el 1 es el pulgar; en la guitarra el 1 es el índice.'],
      fx: '6.ª E · 5.ª A · 4.ª D · 3.ª G · 2.ª B · 1.ª E',
      fig: function () { return lnFret({ open: LN_GOPEN, names: true, all: true, alt: 'Mástil de guitarra con las notas naturales hasta el traste 7' }) + '<div class="lncap nocaps">Notas naturales hasta el traste 7. Los lugares sin círculo son las notas con ♯ o ♭.</div>'; },
      demo: [{ l: 'Las 6 cuerdas al aire', m: LN_GOPEN.slice().reverse() }, { l: 'Cuerda 5 (A), de traste 0 a 5', r: 9, s: [0, 1, 2, 3, 4, 5] }],
      qs: function () { return lnRep(function () { return gStrOpen(LN_GOPEN, 'E A D G B E', false); }, 2).concat(lnRep(function () { return gStrFret(LN_GOPEN); }, 3), lnPool([
        ['Cada traste de la guitarra sube la nota…', 'un semitono', ['un tono', 'una 3.ª', 'una octava'], 'Un traste = un semitono; dos trastes = un tono.'],
        ['En la mano izquierda de la guitarra, el dedo 1 es el…', 'índice', ['pulgar', 'medio', 'meñique'], 'Guitarra: 1 índice, 2 medio, 3 anular, 4 meñique. El pulgar no se numera.'],
        ['La nota del traste 12 de una cuerda es…', 'la misma que al aire, una octava arriba', ['una 5.ª arriba', 'la nota siguiente', 'un semitono más abajo'], '12 trastes = 12 semitonos = una octava.'],
        ['Al aire, de la 6.ª a la 1.ª cuerda suenan…', 'E – A – D – G – B – E', ['E – B – G – D – A – E', 'A – D – G – C – E – A', 'E – A – D – G – C – F'], 'Mi, La, Re, Sol, Si, Mi.'],
        ['La cuerda más gruesa y grave es la…', '6.ª', ['1.ª', '3.ª', '4.ª'], 'Se numeran de la más delgada (1.ª) a la más gruesa (6.ª).']], 3)); } },
    { id: 'a9', tr: 'arm', lv: 1, t: 'Tu bajo: cuerdas y trastes', d: 'Las 4 cuerdas y dónde está cada nota',
      intro: ['El bajo tiene <b>4 cuerdas</b>: de la más grave a la más aguda suenan <b>E – A – D – G</b>. Son las mismas que las 4 cuerdas graves de la guitarra, pero una octava más abajo.', 'Funciona igual que la guitarra: cada <b>traste</b> sube un semitono y el traste 12 repite la nota una octava arriba. Aprende dónde están las notas de la 4.ª y la 3.ª cuerda: de ahí salen casi todas las raíces de los acordes.', 'El bajo toca la <b>raíz</b> del acorde en el primer tiempo; la 5.ª del acorde le da apoyo. Los dedos de la mano izquierda se numeran como en la guitarra: 1 índice, 2 medio, 3 anular, 4 meñique.'],
      fx: '4.ª E · 3.ª A · 2.ª D · 1.ª G',
      fig: function () { return lnFret({ open: LN_BOPEN, names: true, all: true, alt: 'Mástil de bajo con las notas naturales hasta el traste 7' }) + '<div class="lncap nocaps">Notas naturales hasta el traste 7. Los lugares sin círculo son las notas con ♯ o ♭.</div>'; },
      demo: [{ l: 'Las 4 cuerdas al aire', m: LN_BOPEN.slice().reverse() }, { l: 'Cuerda 3 (A), de traste 0 a 5', r: 9, s: [0, 1, 2, 3, 4, 5] }],
      qs: function () { return lnRep(function () { return gStrOpen(LN_BOPEN, 'E A D G', true); }, 2).concat(lnRep(function () { return gStrFret(LN_BOPEN); }, 3), lnPool([
        ['¿Cuántas cuerdas tiene el bajo?', '4', ['3', '5', '6'], 'Cuatro: E – A – D – G, de la más grave a la más aguda.'],
        ['Las cuerdas del bajo suenan igual que las 4 graves de la guitarra, pero…', 'una octava más abajo', ['una 5.ª más arriba', 'un tono más arriba', 'iguales, sin diferencia'], 'Por eso es el instrumento de los sonidos más graves.'],
        ['Dos trastes en el bajo suben la nota…', 'un tono', ['un semitono', 'una 3.ª', 'una octava'], 'Un traste = un semitono; dos = un tono.'],
        ['En el primer tiempo de cada acorde, el bajo toca normalmente…', 'la raíz del acorde', ['la 7.ª', 'una nota cualquiera', 'solo silencios'], 'La raíz da la base; la 5.ª le sirve de apoyo.']], 3)); } }
  ];
  // van al principio del módulo de armonía: primero conocer el instrumento
  (function () { var at = 0, i; for (i = 0; i < LN_L.length; i++) if (LN_L[i].id === 'a1') { at = i; break; } LN_L.splice.apply(LN_L, [at, 0].concat(LN_INSTR)); })();
  /* --- todas las armaduras (mayores y menores) --- */
  // [alteraciones (+♯ / −♭), mayor, relativa menor]; la lista sigue el orden del círculo de quintas
  var LN_ARM = [[0, 'Do', 'La'], [1, 'Sol', 'Mi'], [2, 'Re', 'Si'], [3, 'La', 'Fa♯'], [4, 'Mi', 'Do♯'], [5, 'Si', 'Sol♯'], [6, 'Fa♯', 'Re♯'], [7, 'Do♯', 'La♯'],
    [-1, 'Fa', 'Re'], [-2, 'Si♭', 'Sol'], [-3, 'Mi♭', 'Do'], [-4, 'La♭', 'Fa'], [-5, 'Re♭', 'Si♭'], [-6, 'Sol♭', 'Mi♭'], [-7, 'Do♭', 'La♭']];
  var LN_ARML = { Do: 'C', Re: 'D', Mi: 'E', Fa: 'F', Sol: 'G', La: 'A', Si: 'B' };
  function lnArmLet(es) { var base = es.replace(/[♯♭]/g, ''), a = es.indexOf('♯') >= 0 ? '♯' : es.indexOf('♭') >= 0 ? '♭' : ''; return es + ' (' + LN_ARML[base] + a + ')'; }
  function lnArmCount(n) { return n === 0 ? 'ninguna alteración' : Math.abs(n) + (Math.abs(n) === 1 ? (n > 0 ? ' sostenido' : ' bemol') : (n > 0 ? ' sostenidos' : ' bemoles')); }
  function gArmRead(minor) {
    var k = lnPick(LN_ARM.filter(function (x) { return x[0] !== 0 || lnR(4) === 0; })), name = minor ? k[2] : k[1], o = LN_ARM.filter(function (x) { return x !== k; }).map(function (x) { return lnArmLet(minor ? x[2] : x[1]) + (minor ? ' menor' : ' mayor'); });
    var why = (k[0] === 0 ? 'Sin alteraciones: ' : Math.abs(k[0]) + (k[0] > 0 ? ' ♯' : ' ♭') + ': ') + 'es ' + lnArmLet(k[1]) + ' mayor y, como su relativa, ' + lnArmLet(k[2]) + ' menor.';
    return lnFig(lnMc(minor ? '¿Qué tonalidad <b>menor</b> tiene esta armadura?' : '¿Qué tonalidad <b>mayor</b> tiene esta armadura?', lnArmLet(name) + (minor ? ' menor' : ' mayor'), o, why), lnStaff({ clef: lnPick(['sol', 'sol', 'fa']), key: k[0], items: [], alt: 'Armadura de clave' }));
  }
  function gArmCount() {
    var k = lnPick(LN_ARM), minor = lnR(2) === 0, nm = lnArmLet(minor ? k[2] : k[1]) + (minor ? ' menor' : ' mayor'), right = lnArmCount(k[0]);
    var others = LN_ARM.filter(function (x) { return x !== k; }).map(function (x) { return lnArmCount(x[0]); });
    return lnMc('¿Cuántas alteraciones tiene la armadura de <b>' + nm + '</b>?', right, others, nm + ' → ' + right + (k[0] === 0 ? '.' : '; ' + (minor ? 'comparte armadura con ' + lnArmLet(k[1]) + ' mayor.' : 'comparte armadura con ' + lnArmLet(k[2]) + ' menor.')));
  }
  var LN_ARMFIG = function () {
    var card = function (k) { return '<div style="text-align:center">' + lnStaff({ clef: 'sol', key: k[0], items: [], alt: 'Armadura de ' + k[1] + ' mayor y ' + k[2] + ' menor' }).replace(/viewBox="0 -8 ([\d.]+) 122" style="[^"]*"/, function (m, w) { return 'viewBox="0 -8 ' + w + ' 122" style="width:' + (w / 195 * 100).toFixed(1) + '%;max-width:' + Math.round(w * 1.6) + 'px"'; }) + '<div class="lncap nocaps" style="margin:0 0 10px"><b>' + k[1] + ' mayor</b> · ' + k[2] + ' menor</div></div>'; };
    var grid = function (cap, arr) { return '<div class="lncap" style="margin:8px 2px 4px">' + cap + '</div><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:4px 10px">' + arr.map(card).join('') + '</div>'; };
    return grid('Sin alteraciones', LN_ARM.slice(0, 1)) + grid('Con sostenidos (del 1.º al 7.º)', LN_ARM.slice(1, 8)) + grid('Con bemoles (del 1.º al 7.º)', LN_ARM.slice(8)) + '<div class="lncap nocaps" style="margin-top:6px">Cada armadura sirve para dos tonalidades: la mayor y su relativa menor. Tabla basada en el material «Armaduras» de Adoración Didáctica (Ángel G. Chacón, 2018).</div>';
  };
  LN_L.splice(LN_L.map(function (l) { return l.id; }).indexOf('p9') + 1, 0,
    { id: 'p14', tr: 'par', lv: 2, t: 'Todas las armaduras: mayores y menores', d: 'Las 15 armaduras, de 7 ♯ a 7 ♭, y su relativa menor',
      intro: ['Hay <b>15 armaduras</b>: una sin alteraciones, siete con sostenidos y siete con bemoles. Cada una sirve para <b>dos tonalidades</b>: una mayor y su <b>relativa menor</b>, que comparten las mismas notas.', '<b>Sostenidos</b> (se agregan en el orden F C G D A E B): la mayor está un <b>semitono arriba del último</b> sostenido. Con 2 sostenidos (F♯, C♯) el último es C♯, así que es <b>Re</b> mayor. <b>Bemoles</b> (B E A D G C F): la mayor es el <b>penúltimo bemol</b>; con un solo bemol, Fa mayor.', 'La <b>relativa menor</b> está <b>tres semitonos abajo</b> de la mayor (o en el 6.º grado): Do mayor → La menor, Sol mayor → Mi menor. Dato extra: con 5, 6 y 7 alteraciones hay tonalidades que suenan igual con otro nombre (Si mayor = Do♭ mayor, Fa♯ = Sol♭, Do♯ = Re♭): se llaman <b>enarmónicas</b>.'],
      fx: 'Mayor → su relativa menor: 3 semitonos abajo',
      fig: LN_ARMFIG,
      demo: [{ l: 'Sol mayor (1 ♯)', r: 7, s: [0, 2, 4, 5, 7, 9, 11, 12] }, { l: 'Mi menor (relativa, 1 ♯)', r: 4, s: [0, 2, 3, 5, 7, 8, 10, 12] }, { l: 'Fa mayor (1 ♭)', r: 5, s: [0, 2, 4, 5, 7, 9, 11, 12] }, { l: 'Re menor (relativa, 1 ♭)', r: 2, s: [0, 2, 3, 5, 7, 8, 10, 12] }],
      qs: function () { return lnRep(function () { return gArmRead(false); }, 3).concat(lnRep(function () { return gArmRead(true); }, 2), lnRep(gArmCount, 1), lnPool([
        ['Con <b>7 sostenidos</b> (F♯ C♯ G♯ D♯ A♯ E♯ B♯), la tonalidad mayor es…', 'Do♯ (C♯) mayor', ['Si (B) mayor', 'Fa♯ (F♯) mayor', 'Re♯ (D♯) mayor'], 'Un semitono arriba del último sostenido, B♯ → C♯.'],
        ['Con <b>6 bemoles</b> (B♭ E♭ A♭ D♭ G♭ C♭), la tonalidad mayor es…', 'Sol♭ (G♭) mayor', ['Re♭ (D♭) mayor', 'Do♭ (C♭) mayor', 'La♭ (A♭) mayor'], 'El penúltimo bemol es G♭.'],
        ['La relativa menor de <b>Fa mayor</b> es…', 'Re (D) menor', ['Sol (G) menor', 'La (A) menor', 'Si♭ (B♭) menor'], 'Tres semitonos abajo de Fa está Re, y comparten el 1 bemol.'],
        ['La relativa menor de <b>Si♭ mayor</b> es…', 'Sol (G) menor', ['Re (D) menor', 'Do (C) menor', 'Fa (F) menor'], 'Tres semitonos abajo de B♭ está G: ambas llevan 2 bemoles.'],
        ['Fa♯ mayor (6 ♯) y Sol♭ mayor (6 ♭) son…', 'enarmónicas: suenan igual y se escriben distinto', ['la misma armadura', 'relativas entre sí', 'una mayor y una menor'], 'Misma tecla del piano con otro nombre.']], 2)); } });
  /* --- ritmo y compases: simples, compuestos, amalgama, acentos, síncopa y tresillos --- */
  // patrón en tiempos: nb tiempos, un golpe cada «step» tiempos; el acento cae cada «acc» tiempos
  function lnRhy(nb, step, acc) { var ev = [], i, b; for (i = 0; i * step < nb - 1e-6; i++) { b = i * step; ev.push([b, Math.abs(b / acc - Math.round(b / acc)) < 1e-6 ? 2 : 1]); } return ev; }
  // patrón que se repite por compás: «bars» compases de «len» tiempos; at = [[posición, nivel], …]
  function lnPat(bars, len, at) { var ev = [], b; for (b = 0; b < bars; b++) at.forEach(function (a) { ev.push([b * len + a[0], a[1]]); }); return ev; }
  function lnBeats(n) { var a = [], i; for (i = 0; i < n; i++) a.push(i); return a; }
  function gMeterFig() {
    var t = lnPick([[2, 4], [3, 4], [4, 4], [6, 8], [9, 8]]), n = t[1] === 8 ? t[0] : t[0] * 2, items = [], i, right = String(t[1] === 8 ? t[0] / 3 : t[0]);
    for (i = 0; i < n; i++) items.push({ n: 'C5', d: 'e' });
    var why = t[1] === 8 ? t[0] + '/8 es un compás compuesto: las corcheas se agrupan de 3 en 3, así que hay ' + right + ' tiempos (cada uno con puntillo).' : t[0] + '/4 es un compás simple: el número de arriba dice los tiempos: ' + right + '.';
    return lnFig(lnMc('¿Cuántos <b>tiempos</b> se sienten en este compás?', right, ['2', '3', '4', '6', '9'].filter(function (x) { return x !== right; }), why), lnStaff({ time: t, items: items, alt: 'Un compás de ' + t[0] + '/' + t[1] }));
  }
  function gDivision() {
    var t = lnPick([[2, 4], [3, 4], [4, 4], [6, 8], [9, 8], [12, 8]]), comp = t[1] === 8, right = comp ? 'en 3 (división ternaria)' : 'en 2 (división binaria)';
    return lnMc('En un compás de <b>' + t[0] + '/' + t[1] + '</b>, cada tiempo se divide…', right, [comp ? 'en 2 (división binaria)' : 'en 3 (división ternaria)', 'en 4', 'no se divide'], comp ? 'Los compases compuestos (6/8, 9/8, 12/8) dividen cada tiempo en tres.' : 'Los compases simples (2/4, 3/4, 4/4) dividen cada tiempo en dos.');
  }
  function gUnit() {
    var t = lnPick([[2, 4], [3, 4], [4, 4], [6, 8], [9, 8], [12, 8], [3, 2]]), right = t[1] === 8 ? 'negra con puntillo' : t[1] === 4 ? 'negra' : 'blanca';
    return lnMc('¿Qué figura vale <b>un tiempo</b> en un compás de ' + t[0] + '/' + t[1] + '?', right, ['negra', 'blanca', 'negra con puntillo', 'corchea'].filter(function (x) { return x !== right; }), t[1] === 8 ? 'En los compuestos la unidad de tiempo es una figura con puntillo: tres corcheas = negra con puntillo.' : 'En los simples la unidad la marca el número de abajo (' + t[1] + ' = ' + right + ').');
  }
  function gAmalg() {
    var five = lnR(2) === 0, a = lnR(2) === 0, g = five ? (a ? [3, 2] : [2, 3]) : (a ? [4, 3] : [3, 4]), labs = [], i, j;
    g.forEach(function (n) { for (j = 1; j <= n; j++) labs.push(String(j)); });
    var items = labs.map(function (l) { return { n: 'B4', d: five ? 'q' : 'e', lab: l }; }), right = g[0] + ' + ' + g[1];
    var opts = five ? ['3 + 2', '2 + 3', '4 + 1', '1 + 4'] : ['4 + 3', '3 + 4', '5 + 2', '2 + 5'];
    return lnFig(lnMc('El <b>' + (five ? '5/4' : '7/8') + '</b> de este ejemplo está agrupado…', right, opts.filter(function (x) { return x !== right; }), 'Cada grupo vuelve a contar desde 1; el número de notas de cada grupo da la suma: ' + right + '.'), lnStaff({ time: five ? [5, 4] : [7, 8], items: items, alt: 'Compás de amalgama agrupado' }));
  }
  function gAccFig() {
    var k = lnPick([[[2, 4], ['F', 'D']], [[3, 4], ['F', 'D', 'D']], [[4, 4], ['F', 'D', 'SF', 'D']]]), items = k[1].map(function (l) { return { n: 'B4', d: 'q', lab: l }; });
    return lnFig(lnMc('¿Qué compás tiene este orden de acentos? (F fuerte · D débil · SF semifuerte)', k[0][0] + '/4', ['2/4', '3/4', '4/4', '6/8'].filter(function (x) { return x !== k[0][0] + '/4'; }), k[1].join(' – ') + ' corresponde a ' + k[0][0] + ' tiempos: ' + k[0][0] + '/4.'), lnStaff({ items: items, alt: 'Una negra por tiempo con su acento' }));
  }
  function gAccTxt() {
    var k = lnPick([[2, 'F – D'], [3, 'F – D – D'], [4, 'F – D – SF – D']]), all = ['F – D', 'F – D – D', 'F – D – SF – D', 'F – SF – D – D'];
    return lnMc('En un compás de <b>' + k[0] + '/4</b>, el orden de los acentos es…', k[1], all.filter(function (x) { return x !== k[1]; }), 'En ' + k[0] + '/4: ' + k[1] + '.');
  }
  function gSync() {
    var k = lnPick([
      ['síncopa', [{ n: 'C5', d: 'e' }, { n: 'C5', d: 'q' }, { n: 'C5', d: 'e' }], 'La negra empieza en el «y» (parte débil) y se estira sobre el segundo tiempo: eso es una síncopa.'],
      ['contratiempo', [{ r: 'e' }, { n: 'C5', d: 'e' }, { r: 'e' }, { n: 'C5', d: 'e' }], 'Los golpes caen en los «y», justo entre los tiempos, y los tiempos quedan en silencio: contratiempo.'],
      ['sin síncopa: los golpes caen en los tiempos', [{ n: 'C5', d: 'q' }, { n: 'C5', d: 'q' }], 'Cada nota cae en su tiempo, sin desplazar ningún acento.']]);
    var all = ['síncopa', 'contratiempo', 'sin síncopa: los golpes caen en los tiempos'];
    return lnFig(lnMc('¿Qué ritmo ves en este compás de 2/4?', k[0], all.filter(function (x) { return x !== k[0]; }), k[2]), lnStaff({ time: [2, 4], items: k[1], alt: 'Un compás de 2/4' }));
  }
  function gTup() {
    var tr = lnR(2) === 0, items = tr ? [{ n: 'C5', d: 'e', tup: 3, lab: '1' }, { n: 'D5', d: 'e', lab: 'la' }, { n: 'E5', d: 'e', tupEnd: 1, lab: 'li' }, { n: 'C5', d: 'q', lab: '2' }] : [{ n: 'C5', d: 'e', lab: '1' }, { n: 'D5', d: 'e', lab: 'y' }, { n: 'E5', d: 'q', lab: '2' }];
    var right = tr ? '3 (un tresillo)' : '2 (dos corcheas)';
    return lnFig(lnMc('¿Cuántas notas se tocan en el <b>primer tiempo</b> de este compás?', right, ['2 (dos corcheas)', '3 (un tresillo)', '4 (cuatro semicorcheas)', '5 (un quintillo)'].filter(function (x) { return x !== right; }), tr ? 'El corchete con el 3 junta tres notas en el tiempo de dos: es un tresillo.' : 'Sin corchete ni número, son dos corcheas normales por tiempo.'), lnStaff({ time: [2, 4], items: items, alt: 'Un compás de 2/4' }));
  }
  LN_L.splice(LN_L.map(function (l) { return l.id; }).indexOf('p6') + 1, 0,
    { id: 'p15', tr: 'par', lv: 2, t: 'Compases simples y compuestos', d: '2/4, 3/4, 4/4 frente a 6/8, 9/8, 12/8',
      intro: ['En un compás <b>simple</b> (2/4, 3/4, 4/4) cada tiempo se divide en <b>dos</b>: división <b>binaria</b>. El número de arriba son los tiempos y el de abajo la figura que vale un tiempo.', 'En un compás <b>compuesto</b> (6/8, 9/8, 12/8) cada tiempo se divide en <b>tres</b>: división <b>ternaria</b>. El tiempo es una figura <b>con puntillo</b> (negra con puntillo = tres corcheas), y el número de arriba cuenta <b>corcheas</b>, no tiempos: 6/8 = <b>2</b> tiempos, 9/8 = <b>3</b>, 12/8 = <b>4</b>.', 'Un compuesto «nace» de un simple: el de arriba × 3 y el de abajo × 2 (2/4 → 6/8, 3/4 → 9/8, 4/4 → 12/8). Se cuenta <b>«1-la-li, 2-la-li»</b>: es el balanceo de muchos cantos lentos de adoración.'],
      fx: '6/8 = 2 tiempos de ♩. · 9/8 = 3 · 12/8 = 4',
      fig: function () { return '<div class="lncap">Simple: 2/4, cada tiempo en 2</div>' + lnStaff({ time: [2, 4], items: [{ n: 'C5', d: 'e', lab: '1' }, { n: 'C5', d: 'e', lab: 'y' }, { n: 'C5', d: 'e', lab: '2' }, { n: 'C5', d: 'e', lab: 'y' }], alt: 'Compás de 2/4 en corcheas' }) + '<div class="lncap">Compuesto: 6/8, cada tiempo en 3</div>' + lnStaff({ time: [6, 8], items: [{ n: 'C5', d: 'e', lab: '1' }, { n: 'C5', d: 'e', lab: 'la' }, { n: 'C5', d: 'e', lab: 'li' }, { n: 'C5', d: 'e', lab: '2' }, { n: 'C5', d: 'e', lab: 'la' }, { n: 'C5', d: 'e', lab: 'li' }], alt: 'Compás de 6/8 en corcheas' }) + '<div class="lncap">Lo que se siente en 6/8: dos tiempos de negra con puntillo</div>' + lnStaff({ time: [6, 8], items: [{ n: 'C5', d: 'q', dot: 1, lab: '1' }, { n: 'C5', d: 'q', dot: 1, lab: '2' }], alt: 'Compás de 6/8 con dos negras con puntillo' }); },
      demo: [{ l: '4/4: cada tiempo en 2', rt: { bpm: 80, ev: lnRhy(8, 0.5, 1) } }, { l: '6/8: cada tiempo en 3', rt: { bpm: 60, ev: lnRhy(6, 1 / 3, 1) } }, { l: '12/8: cuatro tiempos de 3', rt: { bpm: 60, ev: lnRhy(8, 1 / 3, 1) } }],
      qs: function () { return lnRep(gMeterFig, 2).concat(lnRep(gDivision, 2), lnRep(gUnit, 1), lnPool([
        ['Si <b>3/4</b> es un compás simple, su compuesto equivalente es…', '9/8', ['6/8', '12/8', '3/8'], 'El de arriba × 3 y el de abajo × 2: 3 × 3 = 9 y 4 × 2 = 8.'],
        ['El 6/8 se cuenta como…', '2 tiempos de tres corcheas («1-la-li, 2-la-li»)', ['6 tiempos de corchea', '3 tiempos de negra', '4 tiempos'], 'Dos grupos de tres corcheas: dos tiempos con puntillo.'],
        ['El 12/8 se siente como…', '4 tiempos, cada uno dividido en 3', ['12 tiempos', '3 tiempos divididos en 4', '2 tiempos divididos en 6'], '12 corcheas ÷ 3 = 4 tiempos con puntillo.'],
        ['En un compás compuesto, la unidad de tiempo es una figura…', 'con puntillo', ['sin puntillo', 'siempre redonda', 'siempre semicorchea'], 'Una figura con puntillo es divisible en tres partes iguales.']], 3)); } },
    { id: 'p16', tr: 'par', lv: 2, t: 'Tiempos fuertes y débiles', d: 'Dónde pesa cada tiempo del compás',
      intro: ['En un compás los tiempos no pesan igual: hay tiempos <b>fuertes (F)</b>, <b>débiles (D)</b> y <b>semifuertes (SF)</b>. En <b>2/4</b>: F – D. En <b>3/4</b>: F – D – D. En <b>4/4</b>: F – D – SF – D.', 'Cada tiempo también se divide en una parte fuerte y otra débil: en «<b>1</b> y <b>2</b> y», los números son fuertes y los «y» son débiles. En 6/8, «<b>1</b>-la-li <b>2</b>-la-li»: la primera de cada grupo pesa más.', 'Casi nunca se nota, pero es la base del ritmo: <b>síncopa</b> y <b>contratiempo</b> son jugar con estos pesos. En el rock y la alabanza la caja cae en el 2 y el 4, tiempos <b>débiles</b>: por eso el ritmo «camina».'],
      fx: '2/4: F D · 3/4: F D D · 4/4: F D SF D',
      fig: function () { return '<div class="lncap">2/4</div>' + lnStaff({ time: [2, 4], items: [{ n: 'B4', d: 'q', lab: 'F' }, { n: 'B4', d: 'q', lab: 'D' }], alt: 'Compás de 2/4 con sus acentos' }) + '<div class="lncap">3/4</div>' + lnStaff({ time: [3, 4], items: [{ n: 'B4', d: 'q', lab: 'F' }, { n: 'B4', d: 'q', lab: 'D' }, { n: 'B4', d: 'q', lab: 'D' }], alt: 'Compás de 3/4 con sus acentos' }) + '<div class="lncap">4/4</div>' + lnStaff({ time: [4, 4], items: [{ n: 'B4', d: 'q', lab: 'F' }, { n: 'B4', d: 'q', lab: 'D' }, { n: 'B4', d: 'q', lab: 'SF' }, { n: 'B4', d: 'q', lab: 'D' }], alt: 'Compás de 4/4 con sus acentos' }); },
      demo: [{ l: '2/4: fuerte – débil', rt: { bpm: 90, ev: lnPat(4, 2, [[0, 2], [1, 1]]) } }, { l: '3/4: fuerte – débil – débil', rt: { bpm: 100, ev: lnPat(4, 3, [[0, 2], [1, 1], [2, 1]]) } }, { l: '4/4: F – D – SF – D', rt: { bpm: 90, ev: lnPat(3, 4, [[0, 2], [1, 1], [2, 1.5], [3, 1]]) } }],
      qs: function () { return lnRep(gAccFig, 2).concat(lnRep(gAccTxt, 1), lnPool([
        ['En 4/4, el tiempo <b>semifuerte</b> es el…', '3', ['1', '2', '4'], 'F – D – SF – D: el tercer tiempo es semifuerte.'],
        ['Al dividir un tiempo en «1 y», la parte <b>fuerte</b> es…', 'el número (1)', ['el «y»', 'las dos por igual', 'ninguna'], 'El principio del tiempo pesa más que el «y».'],
        ['En 6/8, contando «1-la-li 2-la-li», los acentos fuertes caen en…', 'el 1 y el 2', ['la y li', 'cada corchea', 'solo el 1'], 'La primera corchea de cada grupo de tres es la fuerte.'],
        ['En el rock la caja cae en el 2 y el 4, que son tiempos…', 'débiles', ['fuertes', 'siempre semifuertes', 'que no existen'], 'Es lo que da el efecto de «contra»: acentuar lo débil.'],
        ['El tiempo que suele marcar con más fuerza el bajo y el bombo es el…', '1', ['2', '4', 'el «y»'], 'El primer tiempo es el más fuerte del compás.']], 5)); } },
    { id: 'p17', tr: 'par', lv: 3, t: 'Compases de amalgama', d: '5/4, 7/8 y otros de grupos desiguales',
      intro: ['Los compases de <b>amalgama</b> tienen <b>5 o 7 tiempos</b> (o más) y no se sienten «parejo»: se <b>agrupan</b> en bloques de 2 y de 3. Se llaman así porque <b>amalgaman</b> la división binaria y la ternaria.', 'El <b>5</b> se agrupa <b>3 + 2</b> o <b>2 + 3</b>. El <b>7</b>, <b>4 + 3</b> o <b>3 + 4</b>. El acento fuerte cae al <b>inicio de cada grupo</b>, y por eso se cuenta «1-2-3, 1-2».', 'Fíjate en la partitura cómo están agrupadas las notas (o cuenta el grupo que indique el autor). Un ejemplo famoso en 5/4 es «Take Five». En los cantos de la iglesia casi no aparece, pero conviene reconocerlo.'],
      fx: '5 = 3 + 2 ó 2 + 3 · 7 = 4 + 3 ó 3 + 4',
      fig: function () { return '<div class="lncap">5/4 agrupado 3 + 2</div>' + lnStaff({ time: [5, 4], items: [1, 2, 3, 1, 2].map(function (n) { return { n: 'B4', d: 'q', lab: String(n) }; }), alt: 'Compás de 5/4' }) + '<div class="lncap">7/8 agrupado 4 + 3</div>' + lnStaff({ time: [7, 8], items: [1, 2, 3, 4, 1, 2, 3].map(function (n) { return { n: 'B4', d: 'e', lab: String(n) }; }), alt: 'Compás de 7/8' }); },
      demo: [{ l: '5/4 agrupado 3 + 2', rt: { bpm: 130, ev: lnPat(4, 5, [[0, 2], [1, 1], [2, 1], [3, 2], [4, 1]]) } }, { l: '5/4 agrupado 2 + 3', rt: { bpm: 130, ev: lnPat(4, 5, [[0, 2], [1, 1], [2, 2], [3, 1], [4, 1]]) } }, { l: '7/8 agrupado 4 + 3', rt: { bpm: 220, ev: lnPat(4, 7, [[0, 2], [1, 1], [2, 1], [3, 1], [4, 2], [5, 1], [6, 1]]) } }],
      qs: function () { return lnRep(gAmalg, 2).concat(lnPool([
        ['Un compás de 5 tiempos se agrupa normalmente como…', '3 + 2 o 2 + 3', ['4 + 1', '5 + 5', '2 + 2 + 2'], 'Combina un grupo de 3 con uno de 2.'],
        ['Un compás de 7 tiempos se agrupa como…', '4 + 3 o 3 + 4', ['5 + 2', '6 + 1', '2 + 2 + 2'], 'Un grupo de 4 y uno de 3, en cualquier orden.'],
        ['Se les llama «de amalgama» porque…', 'mezclan grupos de 2 y de 3 tiempos', ['llevan muchos instrumentos', 'no tienen barras de compás', 'se tocan siempre muy rápido'], 'Unen divisiones binarias y ternarias.'],
        ['¿Cuál de estos compases es de amalgama?', '5/4', ['4/4', '6/8', '3/4'], 'Los de amalgama tienen 5 o 7 tiempos (o más).'],
        ['En un 5/4 agrupado 3 + 2, el segundo acento cae en el tiempo…', '4', ['3', '5', '2'], '1-2-3 | 4-5: el segundo grupo empieza en el 4.'],
        ['En un 7/4 agrupado 4 + 3, el segundo acento cae en el tiempo…', '5', ['4', '6', '3'], '1-2-3-4 | 5-6-7: el segundo grupo empieza en el 5.']], 6)); } },
    { id: 'p18', tr: 'par', lv: 3, t: 'Síncopa y contratiempo', d: 'Acentuar lo débil: lo que hace que el ritmo «baile»',
      intro: ['La <b>síncopa</b> ocurre cuando una nota <b>empieza en un tiempo (o parte de tiempo) débil y se prolonga sobre el siguiente fuerte</b>, con una ligadura o con una figura larga. Parece que el acento se «corrió» de lugar.', 'El <b>contratiempo</b> también acentúa lo débil, pero <b>no se prolonga</b>: el tiempo fuerte queda en silencio. Contar «1 y 2 y» y tocar solo en los «y» es un contratiempo.', 'La síncopa es <b>regular</b> si las notas ligadas valen lo mismo (dos negras ligadas) e <b>irregular</b> si no (negra con corchea). Y puede ser <b>de compás</b> (con tiempos enteros) o <b>de tiempo</b> (dentro de un tiempo). Casi toda la música de alabanza las usa en la melodía y en el rasgueo.'],
      fx: 'Síncopa: empieza en lo débil y se estira · Contratiempo: no',
      fig: function () { return '<div class="lncap">Síncopa de tiempo</div>' + lnStaff({ time: [2, 4], items: [{ n: 'C5', d: 'e' }, { n: 'C5', d: 'q' }, { n: 'C5', d: 'e' }], alt: 'Síncopa en 2/4' }) + '<div class="lncap nocaps">Corchea, negra que empieza en el «y» y se estira sobre el 2, corchea.</div><div class="lncap">Contratiempo</div>' + lnStaff({ time: [2, 4], items: [{ r: 'e' }, { n: 'C5', d: 'e' }, { r: 'e' }, { n: 'C5', d: 'e' }], alt: 'Contratiempo en 2/4' }) + '<div class="lncap nocaps">Silencio en el tiempo y nota en el «y».</div><div class="lncap">Síncopa de compás</div>' + lnStaff({ time: [4, 4], items: [{ n: 'C5', d: 'q' }, { n: 'C5', d: 'h' }, { n: 'C5', d: 'q' }], alt: 'Síncopa en 4/4' }) + '<div class="lncap nocaps">La blanca empieza en el tiempo 2 (débil) y se estira sobre el 3.</div>'; },
      demo: [{ l: 'Síncopa (el pulso suena bajito)', rt: { bpm: 80, pulse: lnBeats(8), ev: lnPat(4, 2, [[0, 2], [0.5, 2], [1.5, 1]]) } }, { l: 'Contratiempo (solo en los «y»)', rt: { bpm: 80, pulse: lnBeats(8), ev: lnPat(4, 2, [[0.5, 2], [1.5, 2]]) } }, { l: 'Síncopa de compás en 4/4', rt: { bpm: 90, pulse: lnBeats(8), ev: lnPat(2, 4, [[0, 2], [1, 2], [3, 1]]) } }],
      qs: function () { return lnRep(gSync, 3).concat(lnPool([
        ['La síncopa se produce cuando una nota…', 'empieza en tiempo débil y se prolonga sobre el fuerte', ['cae siempre en el tiempo fuerte', 'dura menos de un tiempo', 'se toca más suave'], 'Eso desplaza el acento y da la sensación de «correrse».'],
        ['La diferencia con el contratiempo es que el contratiempo…', 'no se prolonga sobre el tiempo fuerte', ['no tiene acentos', 'solo existe en 3/4', 'siempre usa ligaduras'], 'Acentúa lo débil, pero el tiempo fuerte queda en silencio.'],
        ['Dos negras ligadas forman una síncopa…', 'regular (mismo valor)', ['irregular', 'de tiempo', 'que no existe'], 'Regular: las notas ligadas valen lo mismo.'],
        ['Una negra ligada a una corchea es una síncopa…', 'irregular', ['regular', 'de compás', 'de silencio'], 'Irregular: las notas ligadas tienen valores distintos.'],
        ['Contar «1 y 2 y 3 y 4 y» y tocar solo los «y» es…', 'un contratiempo', ['una síncopa de compás', 'un tresillo', 'un compás compuesto'], 'Se toca en lo débil y el tiempo fuerte queda libre.']], 5)); } },
    { id: 'p19', tr: 'par', lv: 3, t: 'Tresillos y valores irregulares', d: '3 notas en el lugar de 2 (y otros grupos)',
      intro: ['Un <b>tresillo</b> mete <b>3 notas en el tiempo de 2</b> iguales: tres corcheas de tresillo valen lo mismo que dos corcheas (una negra). Se marca con un <b>corchete y un 3</b>, y se cuenta «1-la-li».', 'Hay otros grupos <b>irregulares</b>: el <b>seisillo</b> (6 en lugar de 4) y el <b>quintillo</b> (5 en lugar de 4). Los más usados son el tresillo y el seisillo. Siempre se tocan dentro del tiempo que ocupa el grupo al que equivalen.', 'En los compases <b>compuestos</b> pasa al revés: ya hay tres por tiempo, así que el valor irregular es el <b>dosillo</b>: 2 notas en el lugar de 3. Las divisiones de tres son un poco más difíciles de tocar parejas que las de dos: practícalas con metrónomo.'],
      fx: 'Tresillo: 3 en el tiempo de 2 · Seisillo: 6 en el de 4',
      fig: function () { return '<div class="lncap">Dos corcheas por tiempo</div>' + lnStaff({ time: [2, 4], items: [{ n: 'C5', d: 'e', lab: '1' }, { n: 'D5', d: 'e', lab: 'y' }, { n: 'E5', d: 'q', lab: '2' }], alt: 'Dos corcheas y una negra' }) + '<div class="lncap">Tresillo: tres notas en el mismo tiempo</div>' + lnStaff({ time: [2, 4], items: [{ n: 'C5', d: 'e', tup: 3, lab: '1' }, { n: 'D5', d: 'e', lab: 'la' }, { n: 'E5', d: 'e', tupEnd: 1, lab: 'li' }, { n: 'C5', d: 'q', lab: '2' }], alt: 'Un tresillo de corcheas y una negra' }) + '<div class="lncap nocaps">Misma duración: cambia cuántas notas caben.</div>'; },
      demo: [{ l: 'Dos por tiempo', rt: { bpm: 70, pulse: lnBeats(4), ev: lnRhy(4, 0.5, 1) } }, { l: 'Tresillo: tres por tiempo', rt: { bpm: 70, pulse: lnBeats(4), ev: lnRhy(4, 1 / 3, 1) } }, { l: 'Alternando 2 y 3', rt: { bpm: 70, pulse: lnBeats(4), ev: [[0, 2], [0.5, 1], [1, 2], [1 + 1 / 3, 1], [1 + 2 / 3, 1], [2, 2], [2.5, 1], [3, 2], [3 + 1 / 3, 1], [3 + 2 / 3, 1]] } }],
      qs: function () { return lnRep(gTup, 2).concat(lnPool([
        ['Un tresillo de corcheas dura lo mismo que…', 'dos corcheas normales (una negra)', ['tres negras', 'una blanca', 'cuatro corcheas'], 'Tres notas en el espacio de dos.'],
        ['El número 3 sobre el corchete indica…', '3 notas en el tiempo que ocupan 2', ['3 tiempos de silencio', 'que se repite 3 veces', 'el compás de 3/4'], 'Es el signo de tresillo.'],
        ['Un seisillo de semicorcheas equivale a…', 'cuatro semicorcheas', ['seis corcheas', 'dos negras', 'tres corcheas'], 'Seis notas en el tiempo de cuatro.'],
        ['El quintillo mete…', '5 notas en el lugar de 4', ['5 notas en el lugar de 3', '3 notas en el lugar de 5', '5 notas en el lugar de 2'], 'Cinco notas en el tiempo de cuatro iguales.'],
        ['En un compás compuesto (6/8), el valor irregular es…', 'el dosillo (2 notas en el lugar de 3)', ['el tresillo', 'el quintillo', 'no hay valores irregulares'], 'Ya hay tres por tiempo, así que lo irregular es meter solo dos.'],
        ['Un tresillo de negras se toca en…', '2 tiempos', ['1 tiempo', '3 tiempos', '4 tiempos'], 'Tres negras en el tiempo de dos negras.']], 6)); } });
  /* --- progreso y pantallas --- */
  // respaldo del avance para pasarlo a otro teléfono: un texto que se manda por WhatsApp y se pega allá (se unen los avances, nunca se pierde el mejor)
  function lnBackup() { return 'APRENDE1:' + b64(JSON.stringify({ d: state.learn.done, t: (state.learn.days || []).slice(-120) })); }
  function sheetLnBackup() {
    var S = lnSum();
    var b = sheet('<h2>Respaldo de tu <i>avance</i></h2><p class="mut" style="font-size:14px;margin:0 0 12px">Tu avance se guarda solo en este teléfono. Para tenerlo en otro (o por si borras los datos), copia el respaldo, mándalo por WhatsApp y pégalo allá.</p>' +
      '<button class="btn" style="width:100%" data-lbk="copy"' + (S.done ? '' : ' disabled') + '>' + (S.done ? 'Copiar mi avance (' + S.done + (S.done === 1 ? ' lección' : ' lecciones') + ', ' + S.stars + ' ★)' : 'Todavía no hay avance que respaldar') + '</button>' +
      '<div class="lbl" style="margin-top:20px">Restaurar un respaldo</div><textarea id="lbtxt" class="ta" rows="4" placeholder="Pega aquí el respaldo (empieza con APRENDE1:)"></textarea>' +
      '<button class="btn ghost" style="width:100%;margin-top:10px" data-lbk="paste">Restaurar</button><button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) {
      var t = e.target; if (!t.getAttribute) return;
      if (t.hasAttribute('data-close')) { b.remove(); return; }
      var a = t.getAttribute('data-lbk');
      if (a === 'copy') {
        var txt = lnBackup();
        if (navigator.share) navigator.share({ text: txt }).catch(function () {});
        else copyText(txt, 'Respaldo copiado');
      } else if (a === 'paste') {
        var raw = ($('#lbtxt', b).value || '').trim(), m = /APRENDE1:([A-Za-z0-9_-]+)/.exec(raw), o = null;
        try { o = m ? JSON.parse(unb64(m[1])) : null; } catch (er) {}
        if (!o || !o.d || typeof o.d !== 'object') { toast('No reconozco ese respaldo. Pégalo completo.'); return; }
        var n = 0;
        Object.keys(o.d).forEach(function (k) { var v = +o.d[k]; if (lnFind(k) && v > 0 && v <= 100 && v > lnBest(k)) { state.learn.done[k] = Math.round(v); n++; } });
        var days = state.learn.days || (state.learn.days = []);
        (o.t || []).forEach(function (d) { if (/^\d{4}-\d{2}-\d{2}$/.test(d) && days.indexOf(d) < 0) days.push(d); });
        days.sort(); if (days.length > 120) days.splice(0, days.length - 120);
        LS.set('learn', state.learn); b.remove(); keepScroll(render);
        toast(n ? 'Avance restaurado (' + n + (n === 1 ? ' lección' : ' lecciones') + ' mejoradas)' : 'Ya tenías ese avance o uno mejor');
      }
    });
  }
  function lnFind(id) { return LN_L.filter(function (l) { return l.id === id; })[0] || null; }
  function lnBest(id) { return state.learn.done[id] || 0; }
  function lnStars(p) { return p >= 100 ? 3 : p >= 80 ? 2 : p >= 60 ? 1 : 0; }
  function lnStarTxt(p) { var s = lnStars(p); return '★★★'.slice(0, s) + '☆☆☆'.slice(0, 3 - s); }
  function lnSum() { var d = 0, st = 0; LN_L.forEach(function (l) { var s = lnStars(lnBest(l.id)); if (s) d++; st += s; }); return { done: d, total: LN_L.length, stars: st }; }
  function lnRank(n) { return n >= 30 ? 'Maestro' : n >= 20 ? 'Experto' : n >= 10 ? 'Músico' : n >= 3 ? 'Aprendiz' : 'Principiante'; }
  function lnStreak() {
    var set = {}, cur = new Date(), n = 0; (state.learn.days || []).forEach(function (x) { set[x] = 1; });
    if (!set[isoOf(cur)]) cur.setDate(cur.getDate() - 1);          // si hoy todavía no practica, cuenta desde ayer
    while (set[isoOf(cur)]) { n++; cur.setDate(cur.getDate() - 1); }
    return n;
  }
  function lnMine() { var g = (INSTR[G0] || {}).g; return VI || g === 'v' ? 'mel' : G0 === 'bateria' ? 'rit' : G0 === 'voz' ? 'teo' : 'arm'; }
  // la lección que sigue: primero lo básico de teoría y de tu instrumento, luego lo intermedio, luego lo avanzado
  function lnSuggest() {
    var mine = lnMine(), order = [], lv;
    for (lv = 1; lv <= 3; lv++) order = order.concat(LN_L.filter(function (l) { return l.lv === lv && l.tr === 'teo'; }), LN_L.filter(function (l) { return l.lv === lv && l.tr === 'par'; }), LN_L.filter(function (l) { return l.lv === lv && l.tr === mine; }), LN_L.filter(function (l) { return l.lv === lv && l.tr === 'avz'; }));
    return order.filter(function (l) { return !lnStars(lnBest(l.id)); })[0] || null;
  }
  // dar el tono: la nota (o el acorde) de la tónica del canto, larga y pareja, en el registro cómodo de una voz, para que se entonen antes de cantar
  function playTone(pc, minor, chord) {
    var ac = audio(); if (!ac) return;
    stopAudio(); master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
    var root = 60 + pc - (pc >= 6 ? 12 : 0), mids = chord ? [root, root + (minor ? 3 : 4), root + 7] : [root], t = ac.currentTime + 0.05, dur = chord ? 4.5 : 5.5;
    mids.forEach(function (m) {
      [[1, 0.9], [2, 0.2], [3, 0.06]].forEach(function (p) {
        var o = ac.createOscillator(), g = ac.createGain(), a = 0.24 * p[1] / Math.sqrt(mids.length);
        o.type = 'sine'; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12) * p[0]; o.connect(g); g.connect(master);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.08); g.gain.setValueAtTime(a, t + dur - 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.start(t); o.stop(t + dur + 0.05);
      });
    });
  }
  // ritmo con clics: d.rt ={ bpm, ev: [[tiempo, nivel], …], pulse: [tiempos] }  (nivel 2 = acento, 1 = normal; el pulso suena bajito de fondo)
  function playRhythm(rt) {
    var ac = audio(); if (!ac) return;
    stopAudio(); master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination);
    var spb = 60 / (rt.bpm || 80), t0 = ac.currentTime + 0.1;
    var click = function (t, f, a, type) {
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = f; o.connect(g); g.connect(master);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.start(t); o.stop(t + 0.1);
    };
    (rt.pulse || []).forEach(function (b) { click(t0 + b * spb, 260, 0.16, 'triangle'); });
    (rt.ev || []).forEach(function (e) { click(t0 + e[0] * spb, e[1] >= 2 ? 1250 : 820, e[1] >= 2 ? 0.5 : 0.34, 'sine'); });
  }
  function lnPlay(d) {
    if (d.rt) playRhythm(d.rt); else if (d.ms) playChordSeq(d.ms, 1.2); else if (d.m) playChordSeq([d.m], 1.8); else playSeq(d.r, d.s);
  }
  function lnResetQ(q) { q.sel = -1; q.fb = false; q.ok = false; q.tap = []; q.err = 0; q.bad = -1; }
  function lnFinish(q, L) {
    var n = q.qs.length, pct = Math.round(q.score * 100 / n), prev = lnBest(L.id);
    q.pct = pct; q.prev = prev;
    if (pct > prev) state.learn.done[L.id] = pct;
    var t = todayISO(), d = state.learn.days || (state.learn.days = []);
    if (d.indexOf(t) < 0) { d.push(t); if (d.length > 120) d.shift(); }
    LS.set('learn', state.learn);
  }
  function learnAct(a) {
    var p = a.split(':'), act = p[0], v = p[1], q = state.lq, L = q && lnFind(q.id); if (!L) return;
    if (act === 'start') { q.stage = 'quiz'; q.qs = L.qs(); q.i = 0; q.score = 0; lnResetQ(q); render(); window.scrollTo(0, 0); return; }
    if (act === 'intro') { q.stage = 'intro'; render(); window.scrollTo(0, 0); return; }
    if (act === 'demo') { var dm = L.demo[+v]; if (dm) lnPlay(dm); return; }
    if (q.stage !== 'quiz' || !q.qs) return;
    var Q = q.qs[q.i];
    if (act === 'hear') { if (Q.play) lnPlay(Q.play); return; }
    if (act === 'ans') { if (q.fb || Q.t !== 'mc') return; q.sel = +v; q.ok = q.sel === Q.a; if (q.ok) q.score++; q.fb = true; keepScroll(render); lnShowFb(); return; }
    if (act === 'tap') {
      if (q.fb || Q.t !== 'build') return;
      var pc = +v; if (q.tap.indexOf(pc) >= 0) return;
      var want = Q.ordered ? [Q.pcs[q.tap.length]] : Q.pcs.filter(function (x) { return q.tap.indexOf(x) < 0; });
      if (want.indexOf(pc) >= 0) {
        q.tap.push(pc); q.bad = -1; playSeq(pc, [0]);
        if (q.tap.length === Q.pcs.length) { q.fb = true; q.ok = q.err === 0; if (q.ok) q.score++; }
      } else { q.err++; q.bad = pc; }
      keepScroll(render); if (q.fb) lnShowFb(); return;
    }
    if (act === 'next') { q.i++; if (q.i >= q.qs.length) { lnFinish(q, L); q.stage = 'result'; } else lnResetQ(q); render(); window.scrollTo(0, 0); }
  }
  function lnShowFb() { setTimeout(function () { var f = $('.lnfb'); if (f && f.scrollIntoView) f.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 60); }

  function lnHome() {
    var S = lnSum(), mine = lnMine(), st = lnStreak(), nx = lnSuggest();
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Himnario</button><span class="barr"></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Aprender</div><h1>Lecciones de <i>música</i></h1><p class="sub">Lecciones cortas con práctica, desde lo básico hasta lo avanzado: teoría para todos y lo que necesita tu instrumento. Tu avance se guarda en este dispositivo.</p>';
    h += '<div class="lnstat"><div><b class="serif">' + lnRank(S.done) + '</b><small>Tu nivel</small></div><div><b class="serif">' + S.done + ' / ' + S.total + '</b><small>Lecciones</small></div><div><b class="serif">' + S.stars + ' ★</b><small>Estrellas</small></div><div><b class="serif">' + st + '</b><small>' + (st === 1 ? 'día seguido' : 'días seguidos') + '</small></div></div>';
    h += '<div class="lnpb"><i style="width:' + Math.round(S.done * 100 / S.total) + '%"></i></div>';
    if (nx) h += '<button class="card pubcard lnnext" data-go="aprende/' + nx.id + '"><span class="eyebrow">Sigue para ti</span><span class="pubd serif">' + esc(nx.t) + '</span><span class="mut">' + LN_LV[nx.lv] + ' · ' + esc(nx.d) + '</span></button>';
    else h += '<p class="cap">Completaste todas las lecciones. Repite las que quieras para sacar las 3 estrellas.</p>';
    var tracks = LN_TRACKS.filter(function (t) { return t[0] === mine; }).concat(LN_TRACKS.filter(function (t) { return t[0] === 'teo'; }), LN_TRACKS.filter(function (t) { return t[0] === 'par'; }), LN_TRACKS.filter(function (t) { return t[0] !== mine && t[0] !== 'teo' && t[0] !== 'par'; })).filter(function (t, i, a) { return a.indexOf(t) === i; });
    tracks.forEach(function (t) {
      var ls = LN_L.filter(function (l) { return l.tr === t[0]; }), dn = ls.filter(function (l) { return lnStars(lnBest(l.id)); }).length;
      h += '<div class="lsec"><div class="lsh"><h2>' + esc(t[1]) + (t[0] === mine ? ' <small class="mut">· para ti</small>' : '') + '</h2><span class="mut">' + dn + ' de ' + ls.length + '</span></div><p class="cap" style="margin:0 0 6px">' + esc(t[2]) + '</p>';
      ls.forEach(function (l, i) {
        var b = lnBest(l.id);
        h += '<button class="lnrow' + (nx && nx.id === l.id ? ' next' : '') + '" data-go="aprende/' + l.id + '"><span class="lnn">' + (i + 1) + '</span><span class="lnt"><b class="serif">' + esc(l.t) + '</b><small>' + LN_LV[l.lv] + ' · ' + esc(l.d) + '</small></span><span class="lns' + (lnStars(b) ? ' on' : '') + '">' + lnStarTxt(b) + '</span></button>';
      });
      h += '</div>';
    });
    return h + '<p class="cap" style="margin-top:18px">Cada lección tiene una explicación corta y 8 preguntas. Con 60 % ganas 1 estrella, con 80 % dos y con 100 % tres. Puedes repetirlas las veces que quieras.</p><div class="lbtns"><button class="btn ghost" data-act="ln-respaldo">Respaldo · pasar mi avance a otro teléfono</button></div></div>';
  }
  function lnLesson(L) {
    var q = state.lq, tr = LN_TRACKS.filter(function (x) { return x[0] === L.tr; })[0];
    // el botón de atrás va un paso atrás: en la práctica regresa a la explicación; en la explicación y el resultado, a la lista de lecciones
    var back = q.stage === 'quiz' ? '<button class="back" data-ln="intro">← Atrás</button>' : '<button class="back" data-act="aprende">← Lecciones</button>';
    var h = '<div class="bar"><div class="wrap">' + back + '<span class="barr"></span></div></div><div class="wrap song lnl">';
    if (q.stage === 'intro') {
      var intro = typeof L.intro === 'function' ? L.intro() : L.intro, fx = typeof L.fx === 'function' ? L.fx() : L.fx;
      h += '<div class="eyebrow">' + esc(tr[1]) + ' · ' + LN_LV[L.lv] + '</div><h1>' + esc(L.t) + '</h1>';
      intro.forEach(function (p, i) { h += '<p class="lnp">' + p + '</p>'; if (i === 1 && fx) h += '<div class="lnfx serif">' + fx + '</div>'; });
      if (intro.length < 2 && fx) h += '<div class="lnfx serif">' + fx + '</div>';
      if (L.fig) h += '<div class="lnfig">' + L.fig() + '</div>';
      if (L.demo && L.demo.length) h += '<div class="lbl">Escúchalo</div><div class="lndemo">' + L.demo.map(function (d, i) { return '<button class="chip big" data-ln="demo:' + i + '">▶︎ ' + esc(d.l) + '</button>'; }).join('') + '</div>';
      var b = lnBest(L.id);
      if (b) h += '<p class="cap">Tu mejor resultado: <b>' + lnStarTxt(b) + ' ' + b + ' %</b></p>';
      h += '<div class="lbtns"><button class="btn" data-ln="start">Empezar la práctica</button></div>';
    } else if (q.stage === 'quiz') {
      var Q = q.qs[q.i], n = q.qs.length;
      h += '<div class="eyebrow">Pregunta ' + (q.i + 1) + ' de ' + n + '</div><div class="lnpb"><i style="width:' + Math.round(q.i * 100 / n) + '%"></i></div>';
      h += '<div class="lnqt">' + Q.q + '</div>';
      if (Q.fig) h += '<div class="lnfig">' + Q.fig + '</div>';
      if (Q.play) h += '<button class="chip big lnhear" data-ln="hear">▶︎ Escuchar</button>';
      if (Q.t === 'mc') {
        h += '<div class="lnopts">' + Q.opts.map(function (o, i) {
          var c = q.fb ? (i === Q.a ? ' right' : i === q.sel ? ' wrong' : '') : '';
          return '<button class="lnopt' + c + '" data-ln="ans:' + i + '"' + (q.fb ? ' disabled' : '') + '>' + esc(o) + '</button>';
        }).join('') + '</div>';
      } else {
        var names = q.tap.map(function (pc, i) { return acc(Q.ordered ? Q.notes[i] : Q.notes[Q.pcs.indexOf(pc)]); });
        h += '<div class="lnslots">' + Q.pcs.map(function (x, i) { return '<span class="lnslot' + (names[i] ? ' on' : '') + '">' + (names[i] ? esc(names[i]) : '') + '</span>'; }).join('') + '</div>';
        h += '<div class="lnchips">' + LN_PC.map(function (nm, pc) {
          var pr = nm.split('|'), used = q.tap.indexOf(pc) >= 0;
          return '<button class="lnchip' + (used ? ' used' : '') + (q.bad === pc ? ' bad' : '') + '" data-ln="tap:' + pc + '"' + (q.fb || used ? ' disabled' : '') + '><b>' + esc(pr[0]) + '</b>' + (pr[1] ? '<small>' + esc(pr[1]) + '</small>' : '') + '</button>';
        }).join('') + '</div>';
        if (!q.fb && q.bad >= 0) h += '<div class="lnhint">Esa nota no va aquí. Inténtalo otra vez.</div>';
      }
      if (q.fb) h += '<div class="lnfb ' + (q.ok ? 'ok' : 'bad') + '"><b>' + (q.ok ? '¡Bien!' : (Q.t === 'build' ? 'Lo lograste, con ' + q.err + (q.err === 1 ? ' error.' : ' errores.') : 'Casi.')) + '</b> ' + esc(Q.why) + '</div><div class="lbtns"><button class="btn" data-ln="next">' + (q.i + 1 >= n ? 'Ver el resultado' : 'Siguiente') + '</button></div>';
    } else {
      var s = lnStars(q.pct), nxt = LN_L.filter(function (x) { return x.tr === L.tr; }), ni = nxt.indexOf(L), nl = ni >= 0 ? nxt[ni + 1] : null;
      h += '<div class="eyebrow">Resultado</div><h1>' + esc(L.t) + '</h1><div class="lnres"><div class="lnbig serif">' + lnStarTxt(q.pct) + '</div><div class="lnpct serif">' + q.score + ' de ' + q.qs.length + ' correctas · ' + q.pct + ' %</div><p class="lnp">' +
        (s === 3 ? '¡Perfecto! Dominaste esta lección.' : s === 2 ? '¡Muy bien! Con 100 % sacas la tercera estrella.' : s === 1 ? 'Bien, la lección cuenta como completada. Repítela para mejorar tus estrellas.' : 'Todavía no llegas al 60 %. Repasa la explicación y vuelve a intentarlo.') + '</p></div>';
      h += '<div class="lbtns">' + (s >= 1 && nl ? '<button class="btn" data-go="aprende/' + nl.id + '">Siguiente: ' + esc(nl.t) + '</button>' : '') + '<button class="btn ' + (s >= 1 && nl ? 'ghost' : '') + '" data-ln="start">Repetir la práctica</button></div>';
      h += '<div class="lbtns"><button class="btn ghost" data-ln="intro">Ver la explicación</button><button class="btn ghost" data-act="aprende">Todas las lecciones</button></div>';
    }
    return h + '</div>';
  }
  function viewAprende(id) {
    var L = id ? lnFind(id) : null;
    if (!L) { state.lq = null; return lnHome(); }
    if (!state.lq || state.lq.id !== id) state.lq = { id: id, stage: 'intro' };
    return lnLesson(L);
  }

  /* --- batería: la baterista arma cada canto por partes (ritmo + notas de cortes y acentos); se guarda sola en este dispositivo --- */
  state.drum = LS.get('drum', {});        // id del canto -> { steps: [{ p: parte, r: ritmo, n: notas }], nota: notas generales, bpm }
  state.drumx = LS.get('drumx', []);      // ritmos que la baterista agregó a mano
  var DRUM_R = ['Rock', 'Polka', 'Disco', 'Contratiempo', 'Marcha', 'Toms', 'Bombo', 'Hi-hat', 'Platillos', 'Sin batería'];
  var DRUM_P = ['Intro', 'Estrofa', 'Pre-coro', 'Coro', 'Puente', 'Interludio', 'Solo', 'Instrumental', 'Final'];
  // partes del canto, en el orden de la letra; en el medley cada parte lleva el nombre de su canto y trae las notas de cortes y acentos que ya tiene
  // el medley ya viene armado con el orden y los ritmos que se vieron en el ensayo (la baterista lo puede cambiar)
  var DRUM_MEDLEY = (function () {
    var out = [];
    function add(song, rows) { rows.forEach(function (x) { out.push({ p: song + ' · ' + x[0], r: x[1], n: x[2] || '' }); }); }
    add('Danza de amor', [
      ['Intro', 'Polka', 'Polka lento. Sube y termina en acentos.'], ['Intro (vientos)', 'Toms', 'Toms en 1 vuelta de vientos. Polka sin pausa en 2 vueltas de vientos.'],
      ['Verso', 'Bombo', '1.ª vuelta: bombo y hi-hat. 2.ª parte: toms y acentos.'], ['Coro', 'Polka'], ['Vientos', 'Toms', 'Pausado con toms. 2 vueltas: silencio y polka.'],
      ['Pre-coro', 'Toms', 'Toms, cortes y acentos.'], ['Coro', 'Polka'], ['Vientos', 'Toms', 'Pausados y toms. Después, silencio y polka.'],
      ['Coro', 'Toms', 'Toms, cortes y sube.'], ['Coro', 'Polka'], ['Instrumental', 'Toms', 'Acentos. Vientos con toms. Vientos: pausa y polka.'], ['Final y cambio', '', 'Remates.']]);
    add('Cantos de liberación', [
      ['Intro', 'Bombo', 'Vientos: acentos y polka.'], ['Verso', 'Bombo', 'Por definir: ¿silencio y después bombo?'], ['Coro', 'Polka'], ['Instrumental', '', 'Con acentos.'],
      ['Verso contra', 'Contratiempo'], ['Coro', 'Polka', 'Sube a instrumental con acentos.'], ['Vientos', 'Bombo', 'Bombo y toms.'], ['Final', 'Polka', '2 vueltas en polka con todos. 3.ª vuelta: vientos con toms rápidos.']]);
    add('La mesa', [
      ['Intro', '', 'Cortes y acentos. En 2: acentos y bombo. Acentos y silencio.'], ['Vientos', 'Disco'], ['Verso', 'Disco'], ['Pre-coro (se levanta…)', 'Bombo', 'Acentos con trompeta y contra.'],
      ['Coro', 'Disco'], ['Verso (reconocerán)', 'Disco'], ['Pre-coro', 'Bombo', 'Bombo y acentos.'], ['Vientos', 'Contratiempo', 'Entra ritmo contra.'], ['Coro', 'Polka'],
      ['Instrumental', 'Polka', 'Todos polka.'], ['Coro', 'Polka'], ['Instrumental', 'Polka', 'Silencio en vientos 1 vuelta. 2.ª vuelta: vientos con acentos y polka.'], ['Final', '', 'Acentos.']]);
    return out;
  })();
  // partes del canto, en el orden de la letra (en un medley, cada parte lleva el nombre de su canto)
  function drumParts(s) {
    if (/^Medley CCINT/i.test(s.titulo)) return DRUM_MEDLEY.map(function (x) { return { p: x.p, r: x.r, n: x.n }; });
    var out = [], title = '';
    (s.cuerpo || []).forEach(function (b) {
      var v = (b.v || '').trim(), m = b.k === 'label' || b.k === 'sub' ? /^\d+\s*·\s*(.+)$/.exec(v) : null;
      if (b.k === 'sub' || m) { title = m ? m[1] : v; return; }
      if (b.k === 'label' && v) out.push({ p: (title ? title + ' · ' : '') + v, r: '', n: '' });
    });
    return out.length ? out.slice(0, 30) : [{ p: 'Estrofa', r: '', n: '' }, { p: 'Coro', r: '', n: '' }];
  }
  function drumRec(id, create) {
    var k = String(id), d = state.drum[k];
    if (!d && create && state.byId[id]) d = state.drum[k] = { steps: drumParts(state.byId[id]), nota: '', bpm: '' };
    return d || null;
  }
  function drumSave() { LS.set('drum', state.drum); var el = $('#drsaved'); if (el) el.textContent = 'Guardado ✓'; }
  function drumDone(id) { var d = drumRec(id); return d ? d.steps.filter(function (x) { return x.r; }).length : 0; }
  function drumTag(id) {
    if (VI || G0 !== 'bateria') return '';
    var d = drumRec(id), n = drumDone(id);
    return '<span class="drs' + (n ? ' ok' : '') + '">' + (n ? '● Ritmo en ' + n + ' de ' + d.steps.length + ' partes' : 'Sin armar') + '</span>';
  }
  function drumSongText(s) {
    var d = drumRec(s.id), lines = [s.titulo + (d && d.bpm ? ' · ' + d.bpm + ' BPM' : '')];
    if (!d) { lines.push('(sin armar)'); return lines.join('\n'); }
    d.steps.forEach(function (x, i) { lines.push((i + 1) + '. ' + (x.p || 'Parte') + (x.r ? ' — ' + x.r : '') + (x.n && x.n.trim() ? ' (' + x.n.trim().replace(/\s*\n\s*/g, ' / ') + ')' : '')); });
    if (d.nota && d.nota.trim()) lines.push('Notas: ' + d.nota.trim().replace(/\s*\n\s*/g, ' / '));
    return lines.join('\n');
  }
  function drumListText() {
    var r = route(), ids = r.name === 'lista' ? orderedList() : (state.vcur || []).map(function (x) { return x.id; });
    ids = ids.filter(function (i) { return state.byId[i]; });
    return ['Batería · ' + (r.name === 'lista' ? dateLabel(curDate()) : 'lista')].concat(ids.map(function (i) { return '\n' + drumSongText(state.byId[i]); })).join('\n');
  }
  function copyText(t, msg) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(msg); }, function () { prompt('Copia el texto:', t); });
    else prompt('Copia el texto:', t);
  }
  // respaldo para pasar lo armado a otro teléfono: un texto que se manda por WhatsApp y se pega allá
  function drumBackup() { return 'BATERIA1:' + b64(JSON.stringify({ d: state.drum, x: state.drumx })); }
  function sheetDrumBackup() {
    var n = Object.keys(state.drum).length;
    var b = sheet('<h2>Respaldo de la <i>batería</i></h2><p class="mut" style="font-size:14px;margin:0 0 12px">Lo que armas se guarda solo en este teléfono. Para tenerlo en otro (o por si borras los datos), copia el respaldo, mándalo por WhatsApp y pégalo allá.</p>' +
      '<button class="btn" style="width:100%" data-dbk="copy"' + (n ? '' : ' disabled') + '>' + (n ? 'Copiar el respaldo (' + n + (n === 1 ? ' canto' : ' cantos') + ')' : 'Todavía no hay nada armado') + '</button>' +
      '<div class="lbl" style="margin-top:20px">Restaurar un respaldo</div><textarea id="dbtxt" class="ta" rows="4" placeholder="Pega aquí el respaldo (empieza con BATERIA1:)"></textarea>' +
      '<button class="btn ghost" style="width:100%;margin-top:10px" data-dbk="paste">Restaurar</button><button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) {
      var t = e.target; if (!t.getAttribute) return;
      if (t.hasAttribute('data-close')) { b.remove(); return; }
      var a = t.getAttribute('data-dbk');
      if (a === 'copy') {
        var txt = drumBackup();
        if (navigator.share) navigator.share({ text: txt }).catch(function () {});
        else copyText(txt, 'Respaldo copiado');
      } else if (a === 'paste') {
        var raw = ($('#dbtxt', b).value || '').trim(), m = /BATERIA1:([A-Za-z0-9_-]+)/.exec(raw), o = null;
        try { o = m ? JSON.parse(unb64(m[1])) : null; } catch (er) {}
        if (!o || !o.d || typeof o.d !== 'object') { toast('No reconozco ese respaldo. Pégalo completo.'); return; }
        var ids = Object.keys(o.d).filter(function (k) { return o.d[k] && Array.isArray(o.d[k].steps); });
        if (!ids.length) { toast('Ese respaldo no trae cantos'); return; }
        if (!confirm('Se van a restaurar ' + ids.length + (ids.length === 1 ? ' canto' : ' cantos') + '. Si ya tenías algo armado en esos cantos, se reemplaza. ¿Continuar?')) return;
        ids.forEach(function (k) { state.drum[k] = o.d[k]; });
        (o.x || []).forEach(function (r) { if (typeof r === 'string' && DRUM_R.concat(state.drumx).indexOf(r) < 0) state.drumx.push(r); });
        LS.set('drumx', state.drumx); drumSave(); b.remove(); keepScroll(render); toast('Respaldo restaurado');
      }
    });
  }
  function drumAct(a, i, v, id) {
    var s = state.byId[id]; if (!s) return;
    if (a === 'copy') { copyText(drumSongText(s), 'Estructura copiada'); return; }
    if (a === 'reset') {
      if (!drumRec(id)) { toast('Este canto todavía no tiene nada armado'); return; }
      if (!confirm('¿Borrar lo que armaste en este canto y empezar de nuevo desde la letra?')) return;
      delete state.drum[String(id)]; drumSave(); keepScroll(render); return;
    }
    var force = false;
    if (a === 'rx') {
      var nm = (prompt('Nombre del ritmo:', '') || '').replace(/[<>"]/g, '').trim();
      if (!nm) return;
      if (DRUM_R.concat(state.drumx).indexOf(nm) < 0) { state.drumx.push(nm); LS.set('drumx', state.drumx); }
      a = 'r'; v = nm; force = true;
    }
    var d = drumRec(id, true), x = d.steps[i];
    if (a === 'add') d.steps.push({ p: '', r: '', n: '' });
    else if (!x) return;
    else if (a === 'r') {
      var off = x.r === v && !force; x.r = off ? '' : v;
      // las demás partes con el mismo nombre y sin ritmo toman el mismo (por ejemplo, el coro que se repite)
      if (!off) d.steps.forEach(function (y, j) { if (j !== i && !y.r && y.p && x.p && y.p.trim().toLowerCase() === x.p.trim().toLowerCase()) y.r = v; });
    }
    else if (a === 'up' && i > 0) { d.steps[i] = d.steps[i - 1]; d.steps[i - 1] = x; }
    else if (a === 'down' && i < d.steps.length - 1) { d.steps[i] = d.steps[i + 1]; d.steps[i + 1] = x; }
    else if (a === 'dup') d.steps.splice(i + 1, 0, { p: x.p, r: x.r, n: x.n });
    else if (a === 'del') { if ((x.r || (x.n && x.n.trim())) && !confirm('¿Quitar esta parte?')) return; d.steps.splice(i, 1); }
    drumSave(); keepScroll(render);
  }
  // en vivo (batería): todo el canto en una sola pantalla (parte y ritmo grandes) para no tener que tocar nada mientras toca; solo se cambia de canto
  function drumLiveMove(d) {
    var s = state.byId[Number(route().id)]; if (!s || !state.pres) return;
    var all = liveIds(), si = all.indexOf(s.id);
    if (d < 0 && si <= 0) { toast('Inicio de la lista'); return; }
    presMove(d);
  }
  function viewDrumLive(s) {
    var d = drumRec(s.id) || { steps: drumParts(s), nota: '', bpm: '' }, st = d.steps;
    if (state.pres.pid !== s.id) { state.pres.pid = s.id; state.pres.pi = -1; }
    var all = liveIds(), si = all.indexOf(s.id), nS = si >= 0 ? state.byId[all[si + 1]] : null, cur = state.pres.pi, grp = '';
    var h = '<div class="drlive"><div class="drl-top"><button class="pb-x" data-act="salir-escenario" aria-label="Salir del modo en vivo">✕︎ Salir</button><span class="drl-pos">' + (si >= 0 ? 'Canto ' + (si + 1) + ' de ' + all.length : 'En vivo') + '</span></div>';
    h += '<div class="drl-song serif">' + esc(s.titulo) + (d.bpm ? ' <small>· ' + esc(d.bpm) + ' BPM</small>' : '') + '</div><div class="drl-rows">';
    st.forEach(function (x, i) {
      var pp = (x.p || 'Parte').split(' · '), part = pp.pop(), sub = pp.join(' · ');
      if (sub && sub !== grp) h += '<div class="drl-grp">' + esc(sub) + '</div>';
      grp = sub;
      h += '<button class="drl-row' + (i === cur ? ' cur' : '') + '" data-dlr="' + i + '"><span class="drl-p">' + esc(part) + '</span><span class="drl-rt' + (x.r ? '' : ' none') + '">' + esc(x.r || '—') + '</span>' + (x.n && x.n.trim() ? '<span class="drl-nt">' + esc(x.n.trim()).replace(/\n/g, ' · ') + '</span>' : '') + '</button>';
    });
    h += '</div>' + (d.nota && d.nota.trim() ? '<div class="drl-n">' + esc(d.nota.trim()).replace(/\n/g, '<br>') + '</div>' : '') + '</div>';
    h += '<div class="drl-nav"><button class="dlb prev" data-act="dl-prev" aria-label="Canto anterior"' + (si <= 0 ? ' disabled' : '') + '>◀︎</button><button class="dlb nx" data-act="dl-next"' + (nS ? '' : ' disabled') + '><small>' + (nS ? 'Siguiente canto ▶︎' : 'Último canto de la lista') + '</small>' + (nS ? '<b class="serif">' + esc(nS.titulo) + '</b>' : '') + '</button></div>';
    return h;
  }
  function viewDrum(s) {
    if (state.pres) return viewDrumLive(s);
    var rr = route(), org = state.origin || '', bk = /^#\/c\//.test(org) ? '' : org, bkLbl = bk === '#/lista' || (!bk && rr.lst) ? 'Lista del domingo' : /^#\/(g|h|x)\//.test(bk) || (!bk && rr.vl) ? 'Lista' : 'Himnario';
    var d = drumRec(s.id) || { steps: drumParts(s), nota: '', bpm: '' }, all = DRUM_R.concat(state.drumx);
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="volver">← ' + bkLbl + '</button><span class="barr"><button class="bartxt" data-act="ajustes-canto" title="Tamaño y tema">Aa</button></span></div></div>';
    h += '<div class="wrap song drum"><div class="eyebrow">Batería</div><h1>' + esc(s.titulo) + '</h1>';
    h += '<div class="tags"><span class="tag"><b>Tono ' + esc(keyTxt(kStart(s, shiftOf(s.id)))) + '</b></span><button class="tag vzt instt" data-act="instrumento" title="Cambiar de instrumento">Batería ⇄</button>' + (s.autor ? '<span class="tag hide mut">' + esc(s.autor) + '</span>' : '') + '</div>';
    h += '<div class="lbtns"><button class="btn" data-act="escenario">▶︎ En vivo: ver todo el canto</button></div>';
    h += '<p class="ckhint mut">Arma el canto por partes: elige el ritmo de cada una y anota cortes y acentos. Todo se guarda solo, en este dispositivo. <b id="drsaved">' + (drumRec(s.id) ? 'Guardado ✓' : '') + '</b></p>';
    h += '<label class="drbpm"><span>Tempo</span><input type="number" inputmode="numeric" min="30" max="260" data-drb="1" value="' + esc(d.bpm || '') + '" placeholder="' + esc(state.bpm[s.id] || '—') + '" autocomplete="off"><span>BPM</span></label>';
    h += '<datalist id="drparts">' + DRUM_P.map(function (p) { return '<option value="' + p + '">'; }).join('') + '</datalist>';
    d.steps.forEach(function (x, i) {
      var rs = x.r && all.indexOf(x.r) < 0 ? all.concat([x.r]) : all;
      h += '<div class="drstep"><div class="drh"><span class="drn">' + (i + 1) + '</span><input class="drp" list="drparts" data-drp="' + i + '" value="' + esc(x.p) + '" placeholder="Parte (Estrofa, Coro…)" autocomplete="off" autocapitalize="sentences" aria-label="Nombre de la parte">' +
        '<span class="mini"><button data-dr="up" data-i="' + i + '" aria-label="Subir"' + (i ? '' : ' disabled') + '>↑︎</button><button data-dr="down" data-i="' + i + '" aria-label="Bajar"' + (i < d.steps.length - 1 ? '' : ' disabled') + '>↓︎</button><button data-dr="dup" data-i="' + i + '" aria-label="Repetir esta parte" title="Repetir esta parte">⧉︎</button><button data-dr="del" data-i="' + i + '" aria-label="Quitar">✕︎</button></span></div>';
      h += '<div class="drch">' + rs.map(function (r) { return '<button class="chip' + (x.r === r ? ' on' : '') + '" data-dr="r" data-i="' + i + '" data-v="' + esc(r) + '">' + esc(r) + '</button>'; }).join('') + '<button class="chip" data-dr="rx" data-i="' + i + '">+ Otro</button></div>';
      h += '<textarea class="drnote" rows="2" data-drn="' + i + '" placeholder="Cortes, acentos, observaciones…">' + esc(x.n || '') + '</textarea></div>';
    });
    if (!d.steps.length) h += '<p class="empty small">Sin partes. Toca «Agregar parte».</p>';
    h += '<div class="lbtns"><button class="btn ghost" data-dr="add">+ Agregar parte</button></div>';
    h += '<div class="lbl" style="margin-top:22px">Notas del canto</div><textarea class="drnote" rows="3" data-drs="1" placeholder="Observaciones generales: entrada, final, cuántas vueltas…">' + esc(d.nota || '') + '</textarea>';
    h += '<div class="lbtns"><button class="btn" data-dr="copy">Copiar estructura</button><button class="btn danger" data-dr="reset">Empezar de nuevo</button></div><div class="lbtns"><button class="btn ghost" data-act="dr-respaldo">Respaldo · pasar a otro teléfono</button></div>';
    h += '<details class="drl"><summary>Ver la letra</summary>' + s.cuerpo.map(function (b) {
      if (b.k === 'label') return '<div class="sec">' + esc(b.v) + '</div>';
      if (b.k === 'sub') return '<div class="sub-t">' + esc(b.v) + '</div>';
      if (b.k === 'note') return '<div class="note-l' + (b.br ? ' br' : '') + '">' + esc(b.v) + '</div>';
      if (b.k === 'line') return '<div class="pl">' + esc(b.c ? b.t.replace(/\[[^\]]*\]/g, '') : b.t) + '</div>';
      return b.k === 'blank' ? '<div class="gap"></div>' : '';
    }).join('') + '</details>';
    h += '</div>';
    var nav = navRowHtml(s, false);
    if (nav) h += '<div class="tools nav"><div class="wrap"><div class="trow nav">' + nav + '</div></div></div>';
    return h;
  }

  /* --- canto --- */
  function viewSong(s) {
    if (!VI && G0 === 'bateria') return viewDrum(s);
    var LY = !VI && G0 === 'voz';   // voz: solo la letra, sin acordes ni herramientas de instrumento
    var shift = shiftOf(s.id), rr = route(), hym = !rr.lst;
    var ctx = ctxFor(s, shift, state.notation);
    var base = parseKey(s.tonos && s.tonos[0]);
    var kn = VI ? keyTxt(kStart(s, shift)) : keyName(ctx.tonic, base.minor, ctx);   // vientos: el tono se dice en sonido real (concierto); abajo se ve cómo se lee en cada instrumento
    var inList = state.list.indexOf(s.id) >= 0;
    var org = state.origin || '', bk = /^#\/c\//.test(org) ? '' : org, bkLbl = bk === '#/lista' || (!bk && rr.lst) ? 'Lista del domingo' : /^#\/(g|h|x)\//.test(bk) || (!bk && rr.vl) ? 'Lista' : 'Himnario';
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="volver">← ' + bkLbl + '</button><span class="barr"><button class="bartxt" data-act="ajustes-canto" title="Texto, modo y escenario">Aa</button><button class="iconbtn" data-act="star" aria-label="Lista del domingo" title="Agregar a la lista del domingo (S)">' + (inList ? '★︎' : '☆︎') + '</button></div></div>';
    // arriba solo lo indispensable (título, tono, instrumento y «Más»): las notas empiezan enseguida; todo lo demás vive en «Más»
    var vz = state.voz[s.id] || {}, more = !!(state.stage ? state.hdLive : state.hdOpen);
    var ks = (s.tonos || []).slice(1).map(function (t) { var k2 = parseKey(t), c2 = mk((k2.idx + shift + 120) % 12, k2.minor, shift, 'abc'); return keyName(c2.tonic, k2.minor, c2); });
    // un canto que ya trae sus voces escritas (rojo / azul, como el medley) no usa el selector: se ve tal cual
    var voxOn = VI && !s.cuerpo.some(function (b) { return b.k === 'line' && b.c && /\{[23]\}/.test(b.t); });
    // vientos: lo importante son las notas. gu = true: la pura letra se junta en una guía; null: el canto no trae notas (o no es la versión de vientos) y se ve completo
    var gu = VI && s.cuerpo.some(function (b) { return b.k === 'line' && b.c; }) && s.cuerpo.some(function (b) { return b.k === 'line' && !b.c; }) ? state.vlet === 'guia' : null;
    h += '<div class="wrap song"><div class="hdr"><h1>' + esc(s.titulo) + '</h1><div class="hd"><span class="hdt">Tono <b>' + esc(kn) + '</b>' + (ks.length ? ' <span class="mut">→ ' + esc(ks.join(' → ')) + '</span>' : '') + '</span>';
    if (!VI && G0) h += '<button class="tag vzt instt" data-act="instrumento" title="Cambiar de instrumento">' + esc(INSTR_SHORT[G0] || INSTR[G0].n) + ' ⇄</button>';
    if (VI) h += '<button class="tag vzt instt" data-act="inst" title="Cambiar de instrumento' + (s.wr && s.wr.length ? ' (lees en ' + esc(acc(viKey(s.wr[0], shift))) + ')' : '') + '">' + esc(VINST[state.inst].n) + (s.wr && s.wr.length ? ' · ' + esc(acc(viKey(s.wr[0], shift))) : '') + (voxOn && state.vox > 1 ? ' · ' + state.vox + '.ª voz' : '') + ' ⇄</button>';
    if (LY) h += '<button class="tag vzt" data-act="dar-tono" title="Escucha la nota del tono para entonarte">♪︎ Dar tono</button>';
    if (!state.pres && !LY) h += qkHtml('in');   // en tableta y compu las cuatro herramientas caben en la misma línea; en el celular van en «Más»
    h += '<button class="tag vzt hdb' + (more ? ' on' : '') + '" data-act="hd-mas" aria-expanded="' + more + '" title="Herramientas, voces, autor y ayuda de este canto">' + (more ? 'Menos ▴' : 'Más ▾') + '</button></div>';
    if (state.stage) h += '<div class="pgnav" id="pgnav" hidden></div>';
    h += '</div>';
    if (more) {
    h += '<div class="hdm">' + (!state.pres && !LY ? qkHtml(false) : '') + '<div class="tags">';
    if (!LY) h += '<button class="tag vzt" data-act="vista" title="Abrir este mismo canto en la otra versión">' + (VI ? 'Ver acordes' : 'Ver melodía') + ' ⇄</button>';
    if (s.partitura && !LY) h += '<button class="tag vzt" data-go="partitura/' + s.id + '" title="Ver y escuchar la partitura">♪︎ Partitura</button>';
    if (gu !== null) h += '<button class="tag vzt" data-act="vlet" title="Elegir cuánto se ve de la letra">' + (gu ? 'Ver toda la letra' : 'Primero las notas') + '</button>';
    if (voxOn) h += '<span class="voxg" title="Elige qué voz tocas: las notas se cambian solas, en el tono del canto">' + [1, 2, 3].map(function (v) { return '<button class="tag vzt' + (state.vox === v ? ' on' : '') + '" data-vox="' + v + '">' + v + '.ª voz</button>'; }).join('') + (state.vox === 3 ? '<button class="tag vzt' + (state.vfix.all[s.id] ? ' on' : '') + '" data-vfall="' + s.id + '" title="Quinta disminuida o justa en las notas marcadas de este canto">Quinta: ' + (state.vfix.all[s.id] ? 'justa' : 'escala') + '</button>' : '') + '</span>';
    if (vz.h != null) h += '<button class="tag vzt' + (vz.h === shift ? ' on' : '') + '" data-vz="apply:h" title="Aplicar el tono de hombre">♂︎ ' + esc(vozKey(s, vz.h)) + '</button>';
    if (vz.m != null) h += '<button class="tag vzt' + (vz.m === shift ? ' on' : '') + '" data-vz="apply:m" title="Aplicar el tono de mujer">♀︎ ' + esc(vozKey(s, vz.m)) + '</button>';
    h += '<button class="tag vzt" data-act="voz" title="Tono de hombre y de mujer">' + (LY ? 'Mi tono ♂︎♀︎' : 'Voz') + '</button>';
    if (LY) h += '<button class="tag vzt" data-act="dar-acorde" title="Escucha el acorde del tono">Acorde</button>';
    if (hym && inList) h += '<button class="tag vzt" data-go="c/' + s.id + '/l" title="Abrir este canto con el tono de la lista del domingo">En la lista · ' + esc(keyTxt(kStart(s, state.semis[s.id] || 0))) + '</button>';
    h += '</div>';
    var inf = []; if (shift) inf.push('Tono original: ' + acc(s.tonos[0])); if (s.autor) inf.push(s.autor);
    if (inf.length) h += '<p class="hdi mut">' + esc(inf.join(' · ')) + '</p>';

    h += LY ? '' : VI ? (voxOn && state.vox > 1 ? '<p class="ckhint mut"><b>' + state.vox + '.ª voz:</b> ' + (state.vox === 2 ? 'tercera' : 'quinta') + ' arriba, dentro del tono. Revísala de oído.' + (state.vox === 3 ? ' Las notas con puntitos son quinta disminuida: tócalas para hacerlas justas.' : '') + '</p>' : '') : '<p class="ckhint mut">Toca un acorde para ver cómo tocarlo en tu instrumento.</p>';
    h += '</div>';
    }
    // lo que trae el canto antes de la letra (intro, vientos…): es música, así que siempre se ve, en renglones chicos; si es largo se abre con un toque
    var enc = (s.encabezado || []).filter(function (l) { return !LY || /^Disco/.test(l); }), encMax = 3, encAll = more || enc.length <= encMax + 1;
    if (enc.length) h += '<div class="notes">' + (encAll ? enc : enc.slice(0, encMax)).map(function (l) { return '<div>' + esc(tx(l, ctx)) + '</div>'; }).join('') + (encAll ? '' : '<button class="hdv" data-act="hd-mas">Ver ' + (enc.length - encMax) + ' renglones más</button>') + '</div>';
    h += '<div class="songbody' + (gu ? ' vn' : '') + '">';
    var cur = ctx, bl = '', blOn = false, run = [];
    // cada parte (estrofa, coro…) va en su propio bloque: en doble página pasa completa de un lado, sin cortarse
    var blk = function () { flush(); ntFlush(); if (bl) h += '<div class="blk">' + bl + '</div>'; bl = ''; blOn = false; };
    // vientos, primero las notas: los renglones de pura letra se juntan en una sola línea de guía (cómo empieza y cómo termina la parte); se abre con un toque
    var flush = function () { if (run.length) { bl += guideHtml(run); blOn = true; run = []; } };
    // indicaciones (acentos, cortes, cambio de tono…): chicas y seguidas, una tras otra en el mismo renglón; si van solas después de una etiqueta (Intro) quedan junto a ella
    var nts = [], ntPut = function (v) { var x = /^([^:]{2,70}):\s+(\S.*)$/.exec(v); nts.push('<span class="itn">' + (x ? '<i>' + esc(x[1]) + '</i> <b>' + esc(x[2]) + '</b>' : esc(v)) + '</span>'); };
    var ntFlush = function () {
      if (!nts.length) return;
      var q = nts.join(''), sr = /<div class="sec">[^<]*<\/div>$/.exec(bl); nts = []; blOn = true;
      bl = sr ? bl.slice(0, sr.index) + '<div class="srow">' + sr[0] + '<div class="nts">' + q + '</div></div>' : bl + '<div class="nts nb">' + q + '</div>';
    };
    var stHtml = function (t, k) { return '<div class="sub-t">' + esc(t) + (k ? '<b>' + esc(k) + '</b>' : '') + '</div>'; }, stK = '';
    var vk = { tonic: ctx.tonic, minor: ctx.minor, flats: ctx.flats }, bi = 0, hideSec = false;   // vientos: tono (escrito) de la parte que se está leyendo, para armar la 2.ª y 3.ª voz
    s.cuerpo.forEach(function (b) {
      bi++; vk.id = s.id + ':' + bi;
      if ((b.k === 'label' || b.k === 'sub') && b.wk) { var wp = parseKey(b.wk), wt = (wp.idx + shift + 120) % 12; vk = { tonic: wt, minor: wp.minor, flats: useFlats(wt, wp.minor) }; vk.id = s.id + ':' + bi; }
      if (gu && isLyric(b)) { ntFlush(); run.push(b.t); return; }
      if (gu && b.k === 'blank' && run.length) { var nx = s.cuerpo.slice(bi).filter(function (x) { return x.k !== 'blank'; })[0]; if (nx && isLyric(nx)) return; }   // sigue la pura letra: es la misma guía
      flush(); if (b.k !== 'note') ntFlush();
      if (b.k === 'label') {
        if (blOn) blk();
        // voz: una parte que solo trae acordes (intro, instrumental) no se muestra, ni el espacio que le sigue
        hideSec = LY && !s.cuerpo.slice(bi).some(function (x, j, a) { return x.k === 'line' && x.t.replace(/\[[^\]]*\]/g, '').trim() && a.slice(0, j).every(function (y) { return y.k !== 'label'; }); });
        if (!hideSec) { var sc = '<div class="sec">' + esc(b.v) + '</div>'; bl = /^<div class="sec">[^<]*<\/div>$/.test(bl) ? '<div class="srow">' + bl + sc + '</div>' : bl + sc; }   // dos etiquetas seguidas (canto del medley + su introducción): un solo renglón
      }
      else if (b.k === 'blank') { if (blOn) { blk(); if (!hideSec) h += '<div class="gap"></div>'; } }
      else if (b.k === 'sub') { if (blOn) blk(); bl += stHtml(b.v, stK); stK = ''; }
      else if (b.k === 'note') { blOn = true; if (!LY) ntPut(tx(b.v, cur)); }   // con voz no se muestra
      else if (b.k === 'key') {
        var kk = parseKey(b.v);
        cur = mk((kk.idx + shift + 120) % 12, kk.minor, shift, state.notation);
        if (blOn) blk();
        // el tono va en el mismo renglón que el nombre del canto del medley; si no hay nombre, en su propia línea delgada
        var kt = keyName(cur.tonic, kk.minor, cur), sg = s.cuerpo.slice(bi).filter(function (x) { return x.k !== 'blank'; })[0], sp = /<div class="sub-t">([^<]*)<\/div>$/.exec(bl);
        if (sg && sg.k === 'sub') stK = kt;
        else if (sp) bl = bl.slice(0, sp.index) + '<div class="sub-t">' + sp[1] + '<b>' + esc(kt) + '</b></div>';
        else bl += '<div class="kc">Tono <span class="kn">' + esc(kt) + '</span></div>';
        if (!LY) (b.notes || []).forEach(function (n) { ntPut(tx(n, cur)); });
      } else if (b.k === 'line') {
        blOn = true;
        if (LY) { var ly = b.t.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim(); if (ly) bl += '<div class="pl">' + esc(ly) + '</div>'; }   // voz: la letra sin acordes (si la línea era solo de acordes, no se muestra)
        else bl += b.c ? chordLine(b.t, cur, voxOn ? vk : null) : '<div class="pl' + (VI && !isLyric(b) ? ' ins' : '') + '">' + esc(b.t) + '</div>';
      }
    });
    blk();
    h += '</div></div>';

    var delta = shift ? ((shift > 0 ? '+' : '') + shift) : 'original', live = !!state.pres;
    var tone = '<button class="tb" data-act="down" aria-label="Bajar medio tono" title="Bajar medio tono (−)">−</button>' +
      '<button class="tb key" data-act="reset" aria-label="Volver al tono original" title="Volver al tono original (0)">' + esc(kn) + '<span class="delta">' + delta + '</span></button>' +
      '<button class="tb" data-act="up" aria-label="Subir medio tono" title="Subir medio tono (+)">+</button>';
    var tools = '<button class="tb txt' + (state.panel === 'tempo' || mt.on ? ' on' : '') + '" data-act="tempo" title="Metrónomo (M)">♩︎<small>Tempo</small></button>' +
      (LY ? '<button class="tb txt" data-act="dar-tono" title="Escucha la nota del tono para entonarte">♪︎<small>Dar tono</small></button>' : '<button class="tb txt" data-act="notas" title="Cómo se escriben los acordes (N)">' + (state.notation === 'abc' ? 'C D E' : '1 4 5') + '<small>Notas</small></button>' +
      '<button class="tb txt' + (state.panel && state.panel !== 'tempo' ? ' on' : '') + '" data-act="panel-open" title="Acordes, grados, escalas y círculo de quintas (R)">♪︎<small>Recursos</small></button>');
    var nav = navRowHtml(s, live);
    // franja delgada (botones minimizados): el tono, la rayita para deslizar y lo que sigue
    var mAll = live ? liveIds() : navIds(), mI = mAll.indexOf(s.id), mN = mI >= 0 ? state.byId[mAll[mI + 1]] : (live && mAll.length ? state.byId[mAll[state.pres.pos + 1]] : null);
    var mini = '<button class="tgrab" data-act="barra" aria-label="Guardar los botones" title="Guardar los botones (desliza hacia abajo)"><i></i></button>' +
      '<div class="tmini"><button class="tm-k" data-act="barra" aria-label="Abrir los botones"><b class="serif">' + esc(kn) + '</b>' + (shift ? '<small>' + delta + '</small>' : '') + '</button>' +
      '<button class="tm-g" data-act="barra" aria-label="Abrir los botones" title="Desliza hacia arriba o toca para abrir los botones"><i></i></button>' +
      (mN ? '<button class="tm-n" data-act="' + (live ? 'pres-next' : 'nav-next') + '" aria-label="Canto siguiente: ' + esc(mN.titulo) + '"><span class="serif">' + esc(mN.titulo) + '</span> ▸</button>' :
        live ? '<span class="tm-n mut">' + (mI >= 0 ? 'Último canto' : '') + '</span>' : '<button class="tm-n" data-act="escenario">En vivo ▸</button>') + '</div>';
    var qkt = LY ? '' : qkHtml('tl');   // con los botones minimizados, Entrar, Escalas, Progresión y Círculo se abren junto con los demás
    if (state.pres) {
      // en vivo: arriba el siguiente canto, bien grande y lejos del + y el −; abajo el tono y las herramientas
      h += '<div class="tools live">' + mini + '<div class="wrap"><div class="trow nav">' + nav + '</div>' + qkt + '<div class="trow">' + tone + tools + '</div></div></div>';
    } else h += '<div class="tools' + (nav ? ' nav' : '') + '">' + mini + '<div class="wrap">' + qkt + (nav ? '<div class="trow nav">' + nav + '</div>' : '') + '<div class="trow">' + tone + tools + '<button class="tb txt" data-act="escenario" title="Letra grande y sigue la lista del domingo (E)">▶︎<small>En vivo</small></button></div></div></div>';
    if (state.panel && (!LY || state.panel === 'tempo')) { state.from = { id: s.id }; h += panelHtml(s, shift); }
    else if (state.cinta && !LY) h += cintaHtml(s, shift);
    if (state.pres) h += presBar(s);
    else if (state.stage) h += '<button class="stage-exit" data-act="salir-escenario">Salir</button>';
    return h;
  }
  // vientos: ¿es pura letra? Un renglón con notas sueltas (C# D E…) o con una indicación (Nota:, Sube de tono, Solo de…, x4, 2 vueltas) nunca se esconde en la guía
  function isLyric(b) {
    if (b.k !== 'line' || b.c) return false;
    var t = b.t, one = t.split(/[\s,()–—-]+/).filter(function (w) { return /^[^\wáéíóúñ]*[A-G](?:#|♯|b|♭)?[^\wáéíóúñ]*(?:x\d+)?$/.test(w); });
    if (/(^|[^A-Za-zÁÉÍÓÚÑáéíóúñ])[A-G](#|♯|♭)/.test(t) || one.length >= 3) return false;
    return !/^\W*nota\b|tono|se repite|repetir|\bx\s?\d|\d\s?x\b|\bvueltas?\b|\bvta|^\W*s[oó]lo (de |trompeta|sax|viol)|\b(primera|segunda|tercera) voz\b|\d\s?.?ª|^\W*(inicia|termina|para terminar|entra)\b|^\W*(pre\W*)?(coro|bater[ií]a|estrofa|puente|intro\w*|final|instrumental|melod[ií]a|voz coro|bajo|guitarra|viol[ií]n|piano|teclado|sax\w*|trompeta)\W*(\(.*)?$|voz coro con|:\s*$/i.test(t);
  }
  // vientos: varios renglones de pura letra en uno solo: las primeras y las últimas palabras (las que avisan que ya entran las notas)
  function guideHtml(run) {
    var cl = function (t) { return t.replace(/\/{2,}/g, ' ').replace(/\s+/g, ' ').trim(); }, ls = run.map(cl).filter(Boolean);
    if (!ls.length) return '';
    if (ls.length === 1) return '<div class="vg">' + esc(ls[0]) + '</div>';
    var a = ls[0].split(' ').slice(0, 5).join(' ').replace(/[,.;:]+$/, ''), z = ls[ls.length - 1].split(' ').slice(-5).join(' ');
    return '<details class="vg"><summary title="Toca para ver la letra completa de esta parte"><span class="va">' + esc(a) + '</span><span class="vz">… ' + esc(z) + '</span></summary>' + run.map(function (t) { return '<div class="vgl">' + esc(t) + '</div>'; }).join('') + '</details>';
  }
  // cada acorde se puede tocar: abre la ayuda de piano (el nombre real va en data-chord, aunque se vean números)
  function chordEl(shown, raw, kx, dm) {
    var st = shown.split(/(\s+)/), rt = (raw || '').split(/(\s+)/), col = '';
    if (st.length !== rt.length) return esc(shown);
    return st.map(function (tk, i) {
      if (/^\s*$/.test(tk)) return esc(tk);
      // 3.ª voz: la nota con quinta disminuida se toca para cambiarla a quinta justa (y de regreso)
      if (dm && dm[i]) return '<span class="ck dimn' + (isPerfectFix(dm[i]) ? ' fx' : '') + '" data-vf="' + esc(dm[i]) + '" role="button" tabindex="0" title="Quinta disminuida: toca para cambiarla a justa">' + esc(tk) + '</span>';
      // vientos: {2} ... {/} = notas de la segunda voz (rojo), {3} ... {/} = tercera voz (azul); se subrayan con su color
      var mk2 = /^\{([23\/])\}$/.exec(tk); if (mk2) { col = mk2[1] === '/' ? '' : mk2[1]; return ''; }
      var cl = col ? ' v' + col : '';
      return isChordTok(rt[i]) ? '<span class="ck' + cl + '" data-chord="' + esc(rt[i]) + '" data-kx="' + kx + '" role="button" tabindex="0">' + esc(tk) + '</span>' : (col ? '<span class="v' + col + '">' + esc(tk) + '</span>' : esc(tk));
    }).join('');
  }
  function chordLine(t, ctx, vk) {
    var parts = t.split(/\[([^\]]*)\]/), i, hasText = parts[0].trim() !== '';
    for (i = 2; i < parts.length; i += 2) if (parts[i].trim() !== '') hasText = true;
    var segs = [], actxc = { shift: ctx.shift, mode: 'abc', tonic: ctx.tonic, minor: ctx.minor, flats: ctx.flats, major: ctx.major };
    var kx = ctx.tonic + ':' + (ctx.minor ? 1 : 0);
    if (parts[0] !== '') segs.push({ c: '', t: parts[0] });
    var c0 = { shift: 0, mode: ctx.mode, tonic: ctx.tonic, minor: ctx.minor, flats: ctx.flats, major: ctx.major };
    for (i = 1; i < parts.length; i += 2) {
      var rw = unacc(tx(parts[i], actxc));
      if (vk && state.vox > 1) {
        var vt = voiceText(rw, vk.tonic, vk.minor, vk.flats, state.vox, function (n) { return vk.id + ':' + i + ':' + n; }, isPerfectFix);
        segs.push({ c: tx(vt.t, c0), raw: vt.t, t: parts[i + 1] || '', dm: vt.dm });
      } else segs.push({ c: tx(parts[i], ctx), raw: rw, t: parts[i + 1] || '' });
    }
    // se agrupan por palabra para que un acorde a mitad de palabra no la parta al cambiar de renglon
    var groups = [], cur = [];
    segs.forEach(function (s) {
      var c = s.c, raw = s.raw || '', dm = s.dm, txt = s.t, m;
      for (;;) {
        m = /\s+/.exec(txt);
        if (!m) { cur.push({ c: c, raw: raw, dm: dm, t: txt }); break; }
        var end = m.index + m[0].length;
        cur.push({ c: c, raw: raw, dm: dm, t: txt.slice(0, end) }); groups.push(cur); cur = [];
        txt = txt.slice(end); c = ''; raw = ''; dm = null;
        if (txt === '') break;
      }
    });
    if (cur.length) groups.push(cur);
    var out = groups.map(function (g) {
      return '<span class="wd">' + g.map(function (s) {
        return '<span class="sg"><span class="c">' + (s.c === '' ? ' ' : chordEl(s.c, s.raw, kx, s.dm)) + '</span><span class="w">' + (s.t === '' ? ' ' : esc(s.t)) + '</span></span>';
      }).join('') + '</span>';
    }).join('');
    return '<div class="ln' + (hasText ? '' : ' chords') + '">' + out + '</div>';
  }

  /* --- lista del domingo: alabanza y adoración, cambios de tono, listas anteriores --- */
  var DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function isoOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function nextSundayISO() { var d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return isoOf(d); }
  function dateLabel(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); if (!m) return 'Sin fecha';
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
  }
  function curDate() { return state.ldate || nextSundayISO(); }
  function secOf(id) { var s = state.byId[id]; return state.sec[id] || (s && (s.seccion === 'Adoración' || s.seccion === 'Ministración') ? 'D' : 'A'); }
  function validIds() { return state.list.filter(function (id) { return state.byId[id]; }); }
  var SECS = ['A', 'D', 'O'], SEC_N = { A: 'Alabanza', D: 'Adoración', O: 'Ofrendas' };
  var ROLES = [['dir', 'Dirección'], ['vientos', 'Vientos'], ['bajo', 'Bajo'], ['bateria', 'Batería'], ['coro', 'Coro'], ['teclado', 'Teclado'], ['guitarra', 'Guitarra']];
  function orderedList() { var ids = validIds(), out = []; SECS.forEach(function (c) { out = out.concat(ids.filter(function (i) { return secOf(i) === c; })); }); return out; }
  function nextSec(c) { return SECS[(SECS.indexOf(c) + 1) % SECS.length]; }
  // el tono de un canto se guarda solo si el canto está en la lista del domingo y se abrió desde la lista;
  // en el cancionero normal el cambio es temporal y se regresa al salir del canto
  function listCtx(id) {
    if (state.list.indexOf(Number(id)) < 0) return false;
    var r = route();
    return !(r.name === 'c' && String(r.id) === String(id) && !r.lst);
  }
  function vlSh(id) { var r = route(); if (r.name !== 'c' || !r.vl || !state.vlist) return 0; for (var i = 0; i < state.vlist.length; i++) if (String(state.vlist[i].id) === String(id)) return state.vlist[i].sh || 0; return 0; }
  function shiftOf(id) {
    if (listCtx(id)) return state.semis[id] || 0;
    if (state.tmpId === String(id) && state.tmp.hasOwnProperty(id)) return state.tmp[id];
    return vlSh(id);
  }
  function setShift(id, sh) {
    if (listCtx(id)) { if (!sh) delete state.semis[id]; else state.semis[id] = sh; }
    else { state.tmp = {}; state.tmpId = String(id); state.tmp[id] = sh; }
  }
  // los cantos de la lista en la que se abrió este canto (la de este domingo o una anterior), para ir al anterior y al siguiente
  function navIds() {
    var r = route();
    if (r.lst) return orderedList();
    if (r.vl && state.vlist) return state.vlist.map(function (x) { return x.id; });
    return [];
  }
  function keyTxt(k) { return acc(keyLabel(k.idx, k.minor)); }
  // "Tono D" o "Em → Gm" para cantos con cambio de tono, y el original si se movió
  function toneLine(s, sh) {
    var a = kStart(s, sh), b = kEnd(s, sh), t = 'Tono ' + keyTxt(a);
    if (!kSame(a, b)) t += ' → ' + keyTxt(b);
    if (sh) t += ' · original ' + acc(s.tonos[0]) + ' (' + (sh > 0 ? '+' : '') + sh + ')';
    return t;
  }
  function secName(c) { return SEC_N[c] || 'Alabanza'; }
  function noteOf(id) { return (state.inotes[id] || '').trim(); }

  function transHtml(ps, cs) {
    var a = kEnd(ps, shiftOf(ps.id)), b = kStart(cs, shiftOf(cs.id)), st = kSteps(a, b), same = kSame(a, b);
    var lv = same ? 0 : st === 0 ? 1 : st === 1 ? 2 : st === 2 ? 3 : 4, lvn = ['Mismo tono', 'Relativa', 'Fácil', 'Medio', 'Lejano'][lv];
    var key = ps.id + '-' + cs.id;
    var h = '<details class="tr" data-trk="' + key + '"' + (state.trOpen[key] ? ' open' : '') + '><summary><span class="trk">' + esc(keyTxt(a)) + ' <i>→</i> ' + esc(keyTxt(b)) + '</span><span class="trl l' + lv + '">' + lvn + '</span><span class="trh">Cambio de tono</span></summary><div class="trb">';
    var adj = adjustOptions(a, cs), shown = adj.slice(0, 4), cur = shiftOf(cs.id);
    var curO = adj.filter(function (o) { return o.sh === cur; })[0];
    if (curO && !shown.some(function (o) { return o.sh === cur; })) shown.push(curO);
    h += '<div class="lbl">Ajustar «' + esc(cs.titulo) + '»</div><div class="adj">';
    shown.forEach(function (o) {
      var tag = kSame(a, o.k) ? 'mismo tono' : o.st === 0 ? 'relativa' : o.st === 1 ? 'vecino' : o.st === 2 ? 'medio' : 'lejos';
      h += '<button class="adjb' + (o.sh === cur ? ' on' : '') + '" data-adj="' + cs.id + ':' + o.sh + '"><b>' + esc(keyTxt(o.k)) + '</b><small>' + tag + ' · ' + (o.sh ? (o.sh > 0 ? '+' : '') + o.sh : 'original') + '</small></button>';
    });
    h += '</div><div class="lbl">Cómo pasar de uno al otro</div>';
    transOptions(a, b).forEach(function (o) {
      h += '<div class="ot"><div class="otn">' + esc(o.t) + '</div><div class="otd">' + esc(o.d) + '</div><div class="pch">' + o.ch.map(function (c, i) { return (i ? '<span class="ar">→</span>' : '') + chordChip(c, b); }).join('') + '<button class="play" data-seq="' + esc(o.ch.join('|')) + '" data-kx="' + b.idx + ':' + (b.minor ? 1 : 0) + '">▶︎ Escuchar</button></div></div>';
    });
    return h + '</div></details>';
  }

  /* --- cómo entrar: del tono donde está este canto al del siguiente (o al tono que se elija), en el panel del lado --- */
  function transBody(a, b, cs) {
    var h = '';
    if (cs) {
      var adj = adjustOptions(a, cs), shown = adj.slice(0, 4), cur = shiftOf(cs.id);
      var curO = adj.filter(function (o) { return o.sh === cur; })[0];
      if (curO && !shown.some(function (o) { return o.sh === cur; })) shown.push(curO);
      h += '<div class="lbl">Tono de «' + esc(cs.titulo) + '» (toca para cambiarlo)</div><div class="adj">';
      shown.forEach(function (o) {
        var tag = kSame(a, o.k) ? 'mismo tono' : o.st === 0 ? 'relativa' : o.st === 1 ? 'vecino' : o.st === 2 ? 'medio' : 'lejos';
        h += '<button class="adjb' + (o.sh === cur ? ' on' : '') + '" data-adj="' + cs.id + ':' + o.sh + '"><b>' + esc(keyTxt(o.k)) + '</b><small>' + tag + ' · ' + (o.sh ? (o.sh > 0 ? '+' : '') + o.sh : 'original') + '</small></button>';
      });
      h += '</div>';
    }
    h += '<div class="lbl">Progresiones para pasar de ' + esc(keyTxt(a)) + ' a ' + esc(keyTxt(b)) + '</div>';
    transOptions(a, b).forEach(function (o, i) {
      h += '<div class="ot"><div class="otn">' + (i === 0 ? '<span class="mood">Recomendada</span> ' : '') + esc(o.t) + '</div><div class="otd">' + esc(o.d) + '</div><div class="pch">' + o.ch.map(function (c, n) { return (n ? '<span class="ar">→</span>' : '') + chordChip(c, b); }).join('') + '<button class="play" data-seq="' + esc(o.ch.join('|')) + '" data-kx="' + b.idx + ':' + (b.minor ? 1 : 0) + '">▶︎ Escuchar</button></div></div>';
    });
    return h;
  }
  function pasarHtml(s) {
    var all = state.pres ? liveIds() : navIds(), pi = all.indexOf(s.id);
    var prev = pi > 0 ? state.byId[all[pi - 1]] : null, next = pi >= 0 && pi < all.length - 1 ? state.byId[all[pi + 1]] : null;
    var dir = state.entDir === 'prev' && prev ? 'prev' : state.entDir === 'key' ? 'key' : next ? 'next' : 'key', ch = [];
    var h = '<p class="cap" style="margin-top:0">Para cambiar de canto sin que se note: se sale de un tono y se entra al otro con una progresión corta.</p>', a, b, cs = null;
    if (next) ch.push(['next', 'Al siguiente']);
    if (prev) ch.push(['prev', 'Desde el anterior']);
    ch.push(['key', 'A otro tono']);
    h += opts('entd', dir, ch);
    if (dir === 'next' && next) {
      a = kEnd(s, shiftOf(s.id)); b = kStart(next, shiftOf(next.id));
      h += '<p class="entl">Sales de «' + esc(s.titulo) + '» en <b>' + esc(keyTxt(a)) + '</b> y entras a «' + esc(next.titulo) + '» en <b>' + esc(keyTxt(b)) + '</b>.</p>';
      if (listCtx(next.id)) cs = next;
    } else if (dir === 'prev') {
      a = kEnd(prev, shiftOf(prev.id)); b = kStart(s, shiftOf(s.id)); cs = s;
      h += '<p class="entl">Vienes de «' + esc(prev.titulo) + '» en <b>' + esc(keyTxt(a)) + '</b> y entras a «' + esc(s.titulo) + '» en <b>' + esc(keyTxt(b)) + '</b>.</p>';
    } else {
      a = kEnd(s, shiftOf(s.id));
      var ek = state.entK || { idx: -1, minor: false };
      h += '<p class="entl">«' + esc(s.titulo) + '» termina en <b>' + esc(keyTxt(a)) + '</b>. ¿A qué tono vas?</p>' + opts('entm', ek.minor ? 'minor' : 'major', [['major', 'Mayor'], ['minor', 'Menor']]) + '<div class="rkeys">';
      for (var i = 0; i < 12; i++) h += '<button class="chip' + (ek.idx === i ? ' on' : '') + '" data-entk="' + i + '">' + esc(keyLabel(i, ek.minor)) + '</button>';
      h += '</div>';
      if (ek.idx < 0) return h;
      b = { idx: ek.idx, minor: ek.minor };
    }
    return h + transBody(a, b, cs);
  }

  /* --- íconos de línea (en vez de emojis): secciones de la lista, modos y grados --- */
  var ICO = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
    sunrise: '<path d="M3 19h18M6.5 19a5.5 5.5 0 0 1 11 0M12 5v4M5.2 9.2l1.7 1.7M18.8 9.2l-1.7 1.7"/>',
    flame: '<path d="M12 3c.5 3.2 4.5 5 4.5 10a4.5 4.5 0 0 1-9 0c0-2.2 1.1-3.6 2.3-4.8.2 1.4.9 2.2 1.7 2.6C11.6 8.6 11.3 5.8 12 3z"/>',
    sparkle: '<path d="M12 3l1.9 6.1L20 11l-6.1 1.9L12 19l-1.9-6.1L4 11l6.1-1.9z"/>',
    rain: '<path d="M7 15a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 8a3.5 3.5 0 0 1 0 7z"/><path d="M8 18.5l-1 2M12 18.5l-1 2M16 18.5l-1 2"/>',
    bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
    door: '<path d="M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21M3 21h18"/><path d="M14.5 12v.01"/>',
    drop: '<path d="M12 3c3.8 4.6 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.2 7.6 12 3z"/>',
    arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    wave: '<path d="M2.5 12c3-5 6-5 9.5 0s6.5 5 9.5 0"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.3a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8"/><path d="M12 16.8v.01"/>',
    note: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    heart: '<path d="M12 20.5s-8-4.9-8-10.7A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.8c0 5.8-8 10.7-8 10.7z"/>',
    gift: '<rect x="3.5" y="8" width="17" height="4.5" rx="1"/><path d="M12 8v13M5 12.5V21h14v-8.5"/><path d="M12 8c-1-3.5-5-3.5-5-1.5S10 8 12 8zM12 8c1-3.5 5-3.5 5-1.5S14 8 12 8z"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.5v.01"/>'
  };
  function ico(n, px) { px = px || 18; return '<svg class="ico" viewBox="0 0 24 24" width="' + px + '" height="' + px + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO[n] || '') + '</svg>'; }
  var MODE_IC = { 'Jónico': 'sun', 'Dórico': 'sunrise', 'Frigio': 'bolt', 'Lidio': 'sparkle', 'Mixolidio': 'flame', 'Eólico': 'rain', 'Locrio': 'moon' };
  var MODE_BR = { 'Lidio': 5, 'Jónico': 4, 'Mixolidio': 4, 'Dórico': 3, 'Eólico': 2, 'Frigio': 1, 'Locrio': 1 };
  var GR_IC_MAJ = ['home', 'arrow', 'wave', 'door', 'bolt', 'drop', 'help'], GR_IC_MIN = ['home', 'help', 'sun', 'door', 'wave', 'sunrise', 'arrow'];
  var SEC_IC = { A: 'note', D: 'heart', O: 'gift' };
  function dots(n) { var s = ''; for (var i = 0; i < 5; i++) s += i < n ? '●' : '○'; return '<span class="dots" aria-label="Brillo ' + n + ' de 5">' + s + '</span>'; }

  /* --- explicaciones cortas «¿Qué es esto?» que se abren y se cierran --- */
  var EXP = {
    acordes: ['¿Qué son los grados y las progresiones?', 'Cada acorde del tono tiene un número según su lugar: el I es la «casa» y desde ahí se cuenta. Cada grado cumple una función: reposar, abrir o crear tensión. Una <b>progresión</b> es una secuencia de acordes que se repite, normalmente un acorde por compás (4 tiempos). Es la base sobre la que se canta o se improvisa. Toca ▶ Escuchar para oírla.'],
    escalas: ['¿Qué es una escala?', 'Es el grupo de notas que «caben» en un tono. Para improvisar, tocas solo esas notas. La <b>pentatónica</b> tiene 5 y casi nunca suena mal: empieza por ahí. El <b>blues</b> le agrega una nota de paso con sabor. Cierra tus frases en una nota del acorde que suena y deja silencios.'],
    modos: ['¿Qué son los modos?', 'Son 7 «colores» que salen de las mismas notas de la escala mayor, empezando en otra nota. Mismas notas, distinto sentimiento. El ícono dice cómo se siente y los puntos qué tan brillante es: más puntos, más luminoso. Úsalos para dar el color que pide el canto.'],
    nuevo: ['¿Qué es un cántico nuevo?', 'Es cuando la adoración se improvisa: no hay letra escrita y el equipo canta lo que surge, sobre una progresión que se repite. Estas son esas bases: el teclado y la guitarra las repiten, el bajo toca la nota que va después de «/» y todos improvisan encima.'],
    jazz: ['¿Qué es el «aire de jazz»?', 'Son los mismos acordes con notas extra (7ª, 9ª, 13ª) que los hacen sonar más ricos, sin cambiar la melodía ni el tono. Sirve sobre todo para el piano.'],
    circulo: ['¿Qué es el círculo de quintas?', 'Es un mapa de los 12 tonos. Los vecinos, a un paso de distancia, comparten casi todas sus notas: por eso cambiar entre vecinos suena suave. Adentro está la relativa menor de cada tono mayor.']
  };

  /* --- armar la lista: fecha, tres partes y un buscador para ir agregando cantos --- */
  function secHead(c, n) { return '<div class="lsh"><h2><span class="sic">' + ico(SEC_IC[c], 22) + '</span>' + secName(c) + '</h2><span class="mut">' + n + (n === 1 ? ' canto' : ' cantos') + '</span></div>'; }
  function armRow(id, first, last) {
    var s = state.byId[id];
    return '<div class="item arm"><span class="t"><button data-go="c/' + id + '/l"><span class="name serif" style="font-size:19px">' + esc(s.titulo) + '</span><br><span class="mut" style="font-size:12px">Tono ' + esc(keyTxt(kStart(s, shiftOf(id)))) + '</span></button></span>' +
      '<span class="mini"><button data-mv="' + id + ':-1" aria-label="Subir"' + (first ? ' disabled' : '') + '>↑︎</button><button data-mv="' + id + ':1" aria-label="Bajar"' + (last ? ' disabled' : '') + '>↓︎</button><button data-rm="' + id + '" aria-label="Quitar">✕︎</button></span></div>';
  }
  function viewArmar() {
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Himnario</button><span class="barr"><button class="bartxt" data-act="lista">Ver lista</button></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Lista del domingo</div><h1>Armar la <i>lista</i></h1>';
    h += '<p class="sub">Elige la fecha y agrega los cantos de cada parte, uno por uno.</p>';
    h += '<div class="ldate"><label for="ldate">Fecha</label><input id="ldate" type="date" value="' + esc(curDate()) + '"></div>';
    var all = orderedList();
    SECS.forEach(function (c) {
      var part = all.filter(function (i) { return secOf(i) === c; });
      h += '<div class="lsec">' + secHead(c, part.length);
      part.forEach(function (id, i) { h += armRow(id, i === 0, i === part.length - 1); });
      h += '<button class="addbtn" data-add="' + c + '"><span>+</span> Agregar a ' + secName(c) + '</button></div>';
    });
    h += '<div class="lbtns"><button class="btn" data-act="lista">Ver la lista completa</button></div>';
    h += '<p class="cap" style="margin-top:18px">Los cantos se ordenan por parte: alabanza, adoración y ofrendas. Dentro de cada parte usa ↑ y ↓ para cambiar el orden. La estrella ☆ de un canto también lo agrega.</p>';
    return h + '</div>';
  }
  function sheetAddSong(c) {
    var b = sheet('<h2><span class="sic">' + ico(SEC_IC[c], 22) + '</span><span>Agregar a <i>' + secName(c) + '</i></span></h2><input class="search" id="addq" type="search" placeholder="Buscar un canto por nombre" autocomplete="off" autocapitalize="none" spellcheck="false"><p class="cap" id="addhint" style="margin:8px 0 6px"></p><div class="addres" id="addres"></div><button class="btn close" data-close>Listo</button>');
    var inp = b.querySelector('#addq'), res = b.querySelector('#addres'), hint = b.querySelector('#addhint');
    function draw() {
      var q = norm(inp.value || '').trim(), n = 0, rows = '', src = state.songs.filter(function (s) {
        if (q) return norm(s.titulo).indexOf(q) >= 0 || (s.autor && norm(s.autor).indexOf(q) >= 0);
        return c === 'O' ? true : (c === 'D') === (s.seccion === 'Adoración');
      });
      hint.textContent = q ? src.length + (src.length === 1 ? ' resultado' : ' resultados') : (c === 'O' ? 'Todos los cantos. Escribe para buscar.' : 'Cantos de ' + secName(c).toLowerCase() + '. Escribe para buscar en todos.');
      src.slice(0, 60).forEach(function (s) {
        var on = state.list.indexOf(s.id) >= 0, here = on && secOf(s.id) === c;
        rows += '<button class="addrow' + (here ? ' on' : '') + '" data-pick="' + s.id + '"><span class="name serif">' + esc(s.titulo) + '</span><span class="mut">' + esc(keyTxt(kStart(s, 0))) + (on ? (here ? ' · ✓ agregado' : ' · en ' + secName(secOf(s.id)).toLowerCase()) : '') + '</span></button>';
      });
      res.innerHTML = rows || '<p class="empty small">No hay cantos con ese nombre.</p>';
    }
    inp.addEventListener('input', draw);
    res.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-pick]') : null; if (!t) return;
      var id = Number(t.getAttribute('data-pick')), k = state.list.indexOf(id), y = res.scrollTop;
      if (k >= 0 && secOf(id) === c) { state.list.splice(k, 1); delete state.sec[id]; delete state.semis[id]; delete state.inotes[id]; }
      else { if (k < 0) state.list.push(id); state.sec[id] = c; }
      save(); keepScroll(function () {}); draw(); res.scrollTop = y;
    });
    b.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) b.remove(); });
    draw(); if (isWide()) inp.focus();
  }

  /* --- botón «?»: explica la pantalla o la pestaña que se está viendo, para no llenar de texto cada página --- */
  var HELP = {
    inicio: ['Himnario', 'Aquí están todos los cantos con letra y acordes.', ['Escribe en el buscador para encontrar un canto por su nombre o por una frase de su letra.', 'La lista empieza vacía: elige Alabanza, Adoración o Lista, y un tono (la nota y Mayor o Menor), o escribe una palabra. Con «Todos» ves el himnario completo.', '«Armar la lista» prepara la lista del domingo: fecha, cantos y orden.', '☰ Menú abre las listas, el metrónomo, los recursos y el círculo de quintas.', 'Toca un canto para abrirlo. En la vista Lista, toca ★ para quitarlo.']],
    cancion: ['Dentro de un canto', 'La letra con acordes, lista para tocar.', ['− y + suben o bajan medio tono. Si abriste el canto desde la lista del domingo, el tono se guarda ahí; en el himnario es temporal.', 'Toca un acorde para ver sus notas y cómo tocarlo en piano, guitarra, bajo, sax tenor o trompeta.', '«Más», junto al título, abre lo demás: ver acordes o melodía, partitura, voces y autor.', 'En el celular los botones de abajo se guardan solos: desliza la franja hacia arriba (o tócala) para abrirlos.', '«Voz» (en Más) guarda el tono de hombre y el de mujer.', 'Entrar: cómo pasar de este canto al siguiente.', 'Escalas y Progresión: abren una cinta delgada abajo, con las notas o los acordes del tono, sin tapar la letra.', 'Círculo: el círculo de quintas.', 'Tempo es el metrónomo. Notas cambia los acordes entre letras y números.', 'Recursos: acordes, escalas, jazz, círculo, tempo y entrar, en un panel.', 'En vivo: letra grande, pantalla encendida y el siguiente canto de la lista.', 'Aa: tamaño del texto y modo claro u oscuro.']],
    vivo: ['Modo en vivo', 'Pensado para tocar sin salir de la pantalla.', ['Toca el lado derecho del canto para avanzar y el izquierdo para regresar. También puedes deslizar con el dedo.', 'El botón grande de abajo primero pasa las hojas («Hoja 2 de 3») y, al terminar, el canto que sigue; el de la izquierda regresa.', 'Con teclado o pedal: flechas y espacio bajan la página y, al llegar al final, pasan de canto. Las teclas [ y ] cambian de canto.', 'La lupa (Buscar canto) salta a cualquier canto de la lista.', 'A− y A+ hacen la letra más chica o más grande; se queda guardado.', 'En el celular los botones de abajo se guardan solos: desliza la franja hacia arriba para abrirlos.', 'Abajo están − y + (tono), Tempo, Notas y Recursos.', 'La fila de arriba tiene Entrar, Escalas, Progresión y Círculo.', '«Más», junto al título, muestra la intro del canto y las demás opciones.', '✕ Salir regresa al canto normal.']],
    lista: ['Lista del domingo', 'Los cantos de este domingo, en orden.', ['Van por parte: alabanza, adoración y ofrendas.', 'Entre cada dos cantos, «Cambio de tono» ayuda a pasar de uno al otro.', '«Presentar la lista» abre el modo en vivo.', '⤴ comparte la lista y «Guardar en listas anteriores» la archiva.', '«Armar lista» es para agregar cantos uno por uno.']],
    practica: ['Práctica', 'Un lugar para practicar e improvisar en cualquier tono.', ['Elige el tono arriba y enciende el pad: suena una nota larga y suave de fondo. Puedes cambiar su volumen y su tipo (Base, Acorde o Suave).', 'Progresiones: elige una y toca «Tocar en bucle». Cada acorde dura 4 tiempos, el pad cambia solo y ves el acorde que suena, sus notas y la escala que va con él.', 'Escalas y Modos: las del tono que elegiste, con ▶ para escucharlas.', 'Vientos: elige trompeta B♭ o sax alto E♭ y te muestra el tono, las notas de cada acorde y la escala ya transpuestos, más ideas de figuras.', 'Círculo y Consejos: apoyo para decidir hacia dónde moverte y cómo practicar.', 'Al salir de esta pantalla el pad se apaga solo.']],
    armar: ['Armar la lista', 'Prepara la lista del domingo paso a paso.', ['Elige la fecha arriba.', 'En cada parte (alabanza, adoración, ofrendas) toca «Agregar» y busca el canto. Puedes agregar varios seguidos y tocar «Listo».', 'Dentro de cada parte, ↑ y ↓ cambian el orden y ✕ quita el canto.', '«Ver la lista completa» abre la lista para ajustar tonos y presentarla.']],
    listas: ['Listas anteriores', 'Las que guardaste y las del equipo.', ['Toca una para verla, abrir sus cantos o presentarla en vivo.', 'Los tonos y las notas se ven tal como se tocaron ese día.']],
    itemlista: ['Una lista', 'Los cantos de un día, con su tono.', ['Toca un canto para abrirlo con el tono de esa lista.', 'Con «Presentar» recorres la lista en modo en vivo.']],
    metronomo: ['Metrónomo', 'Un pulso para tocar a tiempo.', ['Cambia el tempo con − y + o con la barra. TAP marca el tempo al golpear.', 'Adoración suele ir de 60 a 72 BPM; alabanza, más rápido.', 'En un canto puedes guardar el tempo para ese canto.']],
    recursos: ['Recursos', 'Acordes, escalas y modos de cualquier tono.', ['Elige mayor o menor y el tono.', 'Abajo verás los acordes y sus grados, las escalas para improvisar, los modos y las progresiones de cántico nuevo.', 'Toca ▶ Escuchar para oír una escala o una progresión.', 'Dentro de un canto, el botón Recursos abre esto mismo ya en el tono del canto.']],
    nuevo: ['Cántico nuevo', 'Bases para improvisar adoración.', ['Elige el tono. Cada progresión es de 4 acordes, un acorde por compás.', 'Toca un acorde para ver cómo tocarlo y ▶ Escuchar para oírla, 4 tiempos por acorde.']],
    circulo: ['Círculo de quintas', 'Un mapa de los 12 tonos.', ['Toca un tono para ver su armadura, su relativa y sus acordes.', 'Los vecinos son los cambios de tono más suaves.']],
    'tab-acordes': ['Acordes y grados', EXP_P('acordes'), ['Cada fila es un grado del tono, con su función y cómo se siente.', 'Las progresiones muy usadas y las de cántico nuevo se pueden escuchar con ▶.', ['LEG_GR']], EXP_P('nuevo')],
    'tab-escalas': ['Escalas y modos', EXP_P('escalas'), [['LEG_MODOS']], EXP_P('modos')],
    'tab-jazz': ['Jazz', EXP_P('jazz'), ['Toca un acorde para ver las notas y el teclado.', '▶ Original y ▶ Jazz permiten comparar.']],
    'tab-circulo': ['Círculo de quintas', EXP_P('circulo'), ['Toca un tono para verlo. «Pasar el canto a…» lo cambia a ese tono.']],
    'tab-tempo': ['Tempo', 'El metrónomo del canto.', ['Cambia el tempo con − y +. TAP lo marca al golpear.', 'Puedes guardar el tempo para este canto.']],
    'tab-pasar': ['Entrar', 'Cómo pasar de un canto a otro sin que se note.', ['«Al siguiente»: desde donde termina este canto hasta donde empieza el que sigue.', '«Desde el anterior»: lo contrario.', '«A otro tono»: tú eliges el tono de llegada.', 'La progresión recomendada es la primera. ▶ Escuchar la toca.', 'Los tonos de arriba cambian el tono del canto que entra.']],
    'cinta-escalas': ['Cinta de escalas', EXP_P('escalas'), ['Muestra las notas de la escala en el tono actual del canto y se mueve si cambias el tono.', 'Elige otra escala con las opciones de abajo y ▶ la toca.']],
    'cinta-nuevo': ['Cinta de progresiones', EXP_P('nuevo'), ['Elige una progresión y toca los acordes en ese orden, un acorde por compás.', '«Común» es la que siempre tocamos y «La fácil» alterna solo el 4 y el 5.', '▶ la toca, 4 tiempos por acorde.']]
  };
  function EXP_P(k) { return EXP[k] ? EXP[k][1] : ''; }
  if (VI) {
    HELP.inicio = ['Cantos para vientos', 'Las melodías de los compendios de saxofón, con su letra.', ['Elige tu instrumento arriba: sax alto (Mi♭) o trompeta (Si♭). Las notas se escriben para ese instrumento. «Concierto» muestra el sonido real, para piano, flauta o violín.', 'El tono que se ve en cada canto es el de la banda (sonido real). Dentro del canto, «lees en…» dice el tono que te toca leer.', 'Júbilo, Adoración y Ministración son los tres compendios.', 'Toca un canto para abrirlo. Con ☰ Menú están las listas, el metrónomo y los recursos.']];
    HELP.cancion = ['Dentro de un canto', 'Las notas de la melodía, colocadas sobre la letra donde entran.', ['La etiqueta con tu instrumento cambia entre sax alto, trompeta y concierto; las notas se vuelven a escribir solas.', '− y + suben o bajan medio tono y las notas se transponen.', 'Primero las notas: la pura letra se junta en una línea de guía (cómo empieza y cómo termina la parte); tócala para abrirla. En «Más» puedes ver toda la letra.', 'En «Más» también eliges 1.ª, 2.ª o 3.ª voz: la 2.ª es la tercera de arriba y la 3.ª la quinta, dentro del tono.', 'En el celular los botones de abajo se guardan solos: desliza la franja hacia arriba para abrirlos.', '«Notas» cambia entre letras (A B C) y números de grado (1 2 3).', 'Los signos que acompañan a las notas (_, ´, x4) son los del compendio original.', 'Tempo es el metrónomo. En vivo: letra grande y el siguiente canto de la lista.']];
  }
  function helpLegend(tag) {
    var h = '';
    if (tag === 'LEG_GR') {
      h += '<div class="lbl">Qué significa cada ícono</div><ul class="hlg">' + [['home', 'Casa: reposo, donde empieza y termina'], ['door', 'Se abre, como un «amén»'], ['bolt', 'Tensión: pide volver a casa'], ['drop', 'Íntimo y emotivo'], ['arrow', 'Lleva hacia adelante'], ['wave', 'Suave, de paso'], ['help', 'Inestable, casi no se usa']].map(function (x) { return '<li>' + ico(x[0], 18) + '<span>' + x[1] + '</span></li>'; }).join('') + '</ul>';
    } else if (tag === 'LEG_MODOS') {
      h += '<div class="lbl">Qué significa cada ícono</div><ul class="hlg">' + MODES.map(function (m) { return '<li>' + ico(MODE_IC[m.n], 18) + '<span><b>' + esc(m.n) + '</b> · ' + esc(m.b) + ' ' + dots(MODE_BR[m.n]) + '</span></li>'; }).join('') + '</ul>';
    }
    return h;
  }
  function helpEntry(k) {
    var e = HELP[k]; if (!e) return '';
    var h = '<h3 class="hh">' + esc(e[0]) + '</h3><p class="hp">' + (/</.test(e[1]) ? e[1] : esc(e[1])) + '</p>', ul = '';
    e[2].forEach(function (x) { if (typeof x === 'string') ul += '<li>' + esc(x) + '</li>'; else h += ''; });
    if (ul) h += '<ul class="dash">' + ul + '</ul>';
    e[2].forEach(function (x) { if (typeof x !== 'string') h += helpLegend(x[0]); });
    if (e[3]) h += '<p class="hp">' + e[3] + '</p>';
    return h;
  }
  function helpKeys(kind) {
    var r = route(), pg = r.name === 'c' ? (state.pres ? 'vivo' : 'cancion') : (r.name === 'h' || r.name === 'g' || r.name === 'x') ? 'itemlista' : (HELP[r.name] ? r.name : 'inicio');
    if (kind === 'tab' && r.name === 'c') {
      if (state.panel) return ['tab-' + state.panel];
      if (state.cinta) return ['cinta-' + state.cinta];
    }
    return [pg];
  }
  function sheetHelp(kind) {
    var ks = helpKeys(kind), inner = '<h2><span class="sic">' + ico('info', 22) + '</span><span>¿Qué es <i>esto</i>?</span></h2><div class="helpbody">' + ks.map(helpEntry).join('') + '</div><button class="btn close" data-close>Entendido</button>';
    var b = sheet(inner); b.classList.add('helpsh');
    b.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) b.remove(); });
  }
  function helpBtn(kind, cls) { return '<button class="iconbtn ' + (cls || 'helpbtn') + '" data-help="' + (kind || 'page') + '" aria-label="Ayuda: qué es esto" title="Ayuda: qué es esto">?</button>'; }
  // pone el «?» en la barra de arriba de cada página
  function addHelpButtons() {
    var ws = document.querySelectorAll('.bar .wrap'), i, w, br, last;
    for (i = 0; i < ws.length; i++) {
      w = ws[i]; if (w.querySelector('[data-help]')) continue;
      br = w.querySelector('.barr');
      if (br) br.insertAdjacentHTML('afterbegin', helpBtn('page'));
      else { last = w.lastElementChild; if (last && last.tagName === 'SPAN' && !last.children.length && !last.textContent.trim()) last.innerHTML = helpBtn('page'); else w.insertAdjacentHTML('beforeend', helpBtn('page')); }
    }
  }

  /* --- Práctica: pad de fondo, progresiones en bucle, escalas, modos, círculo y guía para vientos --- */
  var PR = state.prac = { idx: 7, minor: false, tab: 'prog', pad: 'acorde', vol: 0.6, inst: 'C', bpm: 70, prog: 0, click: true, on: false, dur: 'p' };
  var INST = { C: { n: 'Concierto (C)', off: 0 }, Bb: { n: 'Trompeta B♭', off: 2 }, Eb: { n: 'Sax alto E♭', off: 9 } };
  // vientos: la pestaña «Vientos» de Práctica abre ya en el instrumento elegido
  function syncPrInst() { if (VI) PR.inst = ({ alto: 'Eb', tenor: 'Bb', soprano: 'Bb', trompeta: 'Bb' })[state.inst] || 'C'; }
  syncPrInst();
  var PAD_K = [['base', 'Base'], ['acorde', 'Acorde'], ['sus2', 'Suave']];
  var padOut = null, padCur = null, plTimer = null, plBeat = 0, plIdx = -1;
  function pracRoot() { return PR.minor ? MIN_NAME[PR.idx] : MAJ_NAME[PR.idx]; }
  // el pad: notas largas y suaves (raíz, quinta y octava; con tercera o con segunda según el tipo)
  // r = raíz del acorde; bass = nota del bajo si el acorde lleva «/» (D/F♯ suena con F♯ abajo y el acorde de D arriba)
  function padNotes(r, minor, kind, bass) {
    var b = bass == null ? r : bass, n = [36 + b, 48 + r, 55 + r];
    if (kind === 'acorde') n.push(60 + r + (minor ? 3 : 4)); else if (kind === 'sus2') n.push(62 + r);
    return n;
  }
  // el acorde que sale se apaga mientras el nuevo entra (cruce suave, sin hueco de silencio)
  function padFade(when, dur) {
    if (!padCur || !actx) return;
    var t = when || actx.currentTime, d = dur || 1.2, c = padCur; padCur = null;
    try {
      var v = c.g.gain.value;
      c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(v, t); c.g.gain.linearRampToValueAtTime(0, t + d);
      c.oscs.forEach(function (o) { o.stop(t + d + 0.15); });
    } catch (e) {}
  }
  function padSet(r, minor, bass) {
    var ac = audio(); if (!ac) return;
    if (!padOut) { padOut = ac.createGain(); padOut.connect(ac.destination); }
    padOut.gain.setTargetAtTime(PR.vol * 0.35, ac.currentTime, 0.05);
    var t = ac.currentTime + 0.02, g = ac.createGain(), lp = ac.createBiquadFilter(), oscs = [], xf = padCur ? 0.9 : 1.2;
    lp.type = 'lowpass'; lp.frequency.value = 1100; lp.Q.value = 0.4;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + xf);
    g.connect(lp); lp.connect(padOut);
    padNotes(r, minor, PR.pad, bass).forEach(function (m) {
      var f = 440 * Math.pow(2, (m - 69) / 12);
      [['sawtooth', -7, 0.12], ['triangle', 6, 0.3]].forEach(function (p) {
        var o = ac.createOscillator(), og = ac.createGain(); o.type = p[0]; o.frequency.value = f; o.detune.value = p[1]; og.gain.value = p[2] / 2.2;
        o.connect(og); og.connect(g); o.start(t); oscs.push(o);
      });
    });
    padFade(t, xf); padCur = { g: g, oscs: oscs };
  }
  function plClick(strong) {
    var ac = audio(); if (!ac) return; var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.frequency.value = strong ? 1500 : 1000; o.connect(g); g.connect(ac.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); o.start(t); o.stop(t + 0.09);
  }
  function pracList() {
    var root = pracRoot(), minor = PR.minor, rows = diatonic(root, minor), out = nuevoProgs(root, minor);
    out.forEach(function (p) { p.grp = 'nuevo'; });
    (minor ? PROG_G_MIN : PROG_G_MAJ).forEach(function (p) {
      var ch = p[0].map(function (d) { var r = rows[d - 1], v = minor && d === 5; return { n: v ? r.root : r.root + r.tri, r: r.root, tri: v ? '' : r.tri, rom: v ? 'V' : r.roman, deg: d - 1, bass: null }; });
      var rom = ch.map(function (c) { return c.rom; }).join(' – ');
      if (!out.some(function (o) { return o.rom === rom || o.rom.replace(/ ×2/g, '') === rom; })) out.push({ rom: rom, tag: '', ch: ch, grp: 'comun' });
    });
    return out;
  }
  function pracCur() { var l = pracList(); return l[Math.min(PR.prog, l.length - 1)]; }
  // cuánto dura cada acorde: lo que marca la progresión (algunos llevan 2 compases) o fijo en 4 u 8 tiempos
  var plLeft = 0, plPadWas = false;
  function plBeats(c) { return PR.dur === 'p' ? 4 * (c.bars || 1) : +PR.dur; }
  function plTick() {
    var p = pracCur(), b = plBeat % 4;
    if (plLeft <= 0) { plIdx = (plIdx + 1) % p.ch.length; var c = p.ch[plIdx]; padSet(noteIdx(c.r), c.tri === 'm' || c.tri === 'dim', c.bass ? noteIdx(c.bass) : null); PR.on = true; plLeft = plBeats(c); }
    if (PR.click) plClick(b === 0);
    plLeft--; plBeat++; plUi();
  }
  function plStart() { var was = plTimer ? plPadWas : PR.on; plStop(true); plPadWas = was; plBeat = 0; plIdx = -1; plLeft = 0; plTick(); plTimer = setInterval(plTick, 60000 / PR.bpm); }
  // al detener el bucle, el pad vuelve a como estaba: si no estaba encendido antes, se apaga con él
  function plStop(silent) {
    if (plTimer) { clearInterval(plTimer); plTimer = null; }
    plIdx = -1; plBeat = 0; plLeft = 0;
    if (!silent && PR.on) { if (plPadWas) padSet(PR.idx, PR.minor); else { padFade(); PR.on = false; } }
    plUi();
  }
  function pracLeave() { if (plTimer || padCur || PR.on) { plStop(true); padFade(); PR.on = false; } }
  function pracRowsT() { var t = (PR.idx + INST[PR.inst].off) % 12; return diatonic(PR.minor ? MIN_NAME[t] : MAJ_NAME[t], PR.minor); }
  // notas del acorde y escala que va con él, escritas para el instrumento elegido
  function chordInfo(c) {
    var r = pracRowsT()[c.deg], rn = r.notes[0], minorTri = c.tri === 'm' || c.tri === 'dim', mode = r.mode, notes = r.notes;
    if (PR.minor && c.deg === 4 && c.tri === '') { var mx = MODES.filter(function (m) { return m.n === 'Mixolidio'; })[0]; mode = mx.n; notes = notesOf(rn, mx.d); }
    return { name: acc(rn + (c.tri === 'dim' ? 'dim' : c.tri)), tones: [rn, spellDeg(rn, 3, minorTri ? 3 : 4), spellDeg(rn, 5, c.tri === 'dim' ? 6 : 7)].map(acc), mode: mode, scale: notes.map(acc) };
  }
  function plNowHtml(p, idx) {
    if (idx < 0) return '<p class="cap" style="margin:0">Toca «Tocar en bucle» y aquí verás el acorde que suena, sus notas y la escala que va con él.</p>';
    var c = p.ch[idx], nx = p.ch[(idx + 1) % p.ch.length], ci = chordInfo(c), ni = chordInfo(nx), beat = (plBeat - 1) % 4;
    return '<div class="plbeats">' + [0, 1, 2, 3].map(function (i) { return '<i class="' + (i === beat ? 'on' : '') + '"></i>'; }).join('') + '</div>' +
      '<div class="plch serif">' + esc(ci.name) + '<small>' + esc(c.rom) + '</small></div>' +
      '<div class="plrow"><span>Notas del acorde' + (PR.inst !== 'C' ? ' · ' + esc(INST[PR.inst].n) : '') + '</span><b>' + esc(ci.tones.join('  ')) + '</b></div>' +
      '<div class="plrow"><span>Escala o modo</span><b>' + esc(ci.mode) + ' · ' + esc(ci.scale.join(' ')) + '</b></div>' +
      '<div class="plrow"><span>Sigue</span><b>' + esc(ni.name) + '</b></div>';
  }
  function plUi() {
    var el = document.getElementById('plnow'); if (!el) return;
    var p = pracCur(), st = document.querySelectorAll('.pstep'), i;
    for (i = 0; i < st.length; i++) st[i].classList.toggle('on', !!plTimer && i === plIdx);
    el.innerHTML = plNowHtml(p, plTimer ? plIdx : -1);
    var lb = document.getElementById('plbtn'); if (lb) { lb.classList.toggle('on', !!plTimer); lb.innerHTML = plTimer ? '■ Detener' : '▶︎ Tocar en bucle'; }
  }
  function pracAct(a) {
    var p = a.split(':'), k = p[0], v = p[1];
    if (k === 'key') { PR.idx = +v; pracRekey(); }
    else if (k === 'mode') { PR.minor = v === 'minor'; PR.prog = 0; pracRekey(); }
    else if (k === 'tab') PR.tab = v;
    else if (k === 'inst') PR.inst = v;
    else if (k === 'padk') { PR.pad = v; if (PR.on && !plTimer) padSet(PR.idx, PR.minor); }
    else if (k === 'pad') { if (PR.on) { plStop(true); padFade(); PR.on = false; } else { PR.on = true; padSet(PR.idx, PR.minor); } }
    else if (k === 'prog') { PR.prog = +v; if (plTimer) plStart(); }
    else if (k === 'loop') { if (plTimer) plStop(); else plStart(); }
    else if (k === 'bpm') { PR.bpm = Math.max(40, Math.min(140, PR.bpm + (+v))); if (plTimer) { clearInterval(plTimer); plTimer = setInterval(plTick, 60000 / PR.bpm); } }
    else if (k === 'click') PR.click = !PR.click;
    else if (k === 'dur') PR.dur = v === 'p' ? 'p' : +v;
    state.ck = { k: ckPos(PR.idx, PR.minor), minor: PR.minor };
    keepScroll(function () {});
  }
  function pracRekey() { if (plTimer) plStart(); else if (PR.on) padSet(PR.idx, PR.minor); }
  var PRAC_TABS = [['prog', 'Progresiones'], ['esc', 'Escalas'], ['modos', 'Modos'], ['vientos', 'Vientos'], ['circ', 'Círculo'], ['cons', 'Consejos']];
  var PRAC_TIPS = ['Empieza solo con el pad: escucha el tono antes de tocar.', 'Toca primero la pentatónica. Si dudas, quédate en las notas del acorde que suena.', 'Notas largas y silencios: improvisar no es llenar de notas.', 'Repite una frase corta y varíala: mismo ritmo, otra nota.', 'Cierra cada frase en una nota del acorde (la 1, la 3 o la 5).', 'Practica lento, entre 60 y 72 BPM, y sube poco a poco.', 'Canta lo que vas a tocar antes de tocarlo.', 'Al cambiar de acorde, mueve la nota lo mínimo hacia la nota más cercana del acorde nuevo.', 'Escucha el bajo: la nota después de «/» marca hacia dónde va la progresión.', 'En grupo: uno improvisa a la vez; los demás sostienen y dejan espacio.'];
  var PRAC_FIG = ['Notas largas: sostén la 3ª o la 5ª del acorde durante todo el compás.', 'Arpegio: toca 1 – 3 – 5 subiendo, una nota por tiempo.', 'Frase corta: 2 o 3 notas, descansa, y repítela en el acorde siguiente.', 'Aproximación: llega a una nota del acorde desde medio tono arriba o abajo.', 'Eco: repite lo que tocó el piano o la guitarra, una octava arriba.'];
  function viewPractica() {
    var root = pracRoot(), minor = PR.minor, h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Himnario</button><span class="barr"></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Práctica</div><h1>Practicar e <i>improvisar</i></h1><p class="sub">Elige un tono, enciende el pad y practica con las escalas, los modos y las progresiones.</p>';
    h += '<div class="lbl">Tono</div><div class="opt" style="max-width:360px"><button data-pr="mode:major" class="' + (!minor ? 'on' : '') + '">Mayor</button><button data-pr="mode:minor" class="' + (minor ? 'on' : '') + '">Menor</button></div><div class="rkeys">';
    for (var i = 0; i < 12; i++) h += '<button class="chip' + (PR.idx === i ? ' on' : '') + '" data-pr="key:' + i + '">' + esc(keyLabel(i, minor)) + '</button>';
    h += '</div>';
    h += '<div class="padcard"><button class="padbtn' + (PR.on ? ' on' : '') + '" data-pr="pad">' + ico('wave', 26) + '<span class="pt2"><b class="serif">Pad ' + (PR.on ? 'encendido' : 'apagado') + '</b><small>' + (PR.on ? 'Suena en ' + esc(keyLabel(PR.idx, minor)) : 'Toca para que suene en ' + esc(keyLabel(PR.idx, minor))) + '</small></span><span class="sw' + (PR.on ? ' on' : '') + '"></span></button>' +
      '<div class="pvol"><label for="padvol">Volumen</label><input id="padvol" type="range" min="0" max="100" value="' + Math.round(PR.vol * 100) + '"></div>' +
      '<div class="opt">' + PAD_K.map(function (x) { return '<button data-pr="padk:' + x[0] + '" class="' + (PR.pad === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div></div>';
    h += '<div class="ptabs">' + PRAC_TABS.map(function (x) { return '<button data-pr="tab:' + x[0] + '" class="' + (PR.tab === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var tab = PR.tab;
    if (tab === 'esc') h += vBanner(PR.idx, minor) + scalesHtml(vRoot(root, minor), minor);
    else if (tab === 'modos') h += vBanner(PR.idx, minor) + modesHtml(vRoot(root, minor), minor);
    else if (tab === 'circ') { if (!state.ck) state.ck = { k: ckPos(PR.idx, minor), minor: minor }; h += circleSvg(state.ck, null) + circleInfo(state.ck, null) + circleHowto(); }
    else if (tab === 'cons') h += '<ul class="dash">' + PRAC_TIPS.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    else if (tab === 'vientos') h += ventHtml();
    else {
      var list = pracList(), p = pracCur(), grp = function (g, t) { return '<div class="lbl">' + t + '</div><div class="pprogs">' + list.map(function (x, n) { return x.grp === g ? '<button data-pr="prog:' + n + '" class="' + (PR.prog === n ? 'on' : '') + '" title="' + esc(x.rom) + '">' + esc(x.tag || x.rom) + '</button>' : ''; }).join('') + '</div>'; };
      h += grp('nuevo', 'Cántico nuevo') + grp('comun', 'Progresiones comunes');
      h += '<div class="psteps">' + p.ch.map(function (c, n) { return '<div class="pstep' + (plTimer && n === plIdx ? ' on' : '') + '"><b class="serif">' + esc(acc(c.n)) + '</b><small>' + esc(c.rom) + (PR.dur === 'p' && c.bars > 1 ? ' · ' + c.bars + ' compases' : '') + '</small></div>'; }).join('') + '</div>';
      h += '<div class="lbl">Cada acorde dura</div><div class="opt">' + [['p', 'Como la progresión'], ['4', '4 tiempos (1 compás)'], ['8', '8 tiempos (2 compases)']].map(function (x) { return '<button data-pr="dur:' + x[0] + '" class="' + (String(PR.dur) === x[0] ? 'on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div>';
      h += '<div class="pctl"><div class="bpmc"><button data-pr="bpm:-5">−5</button><button data-pr="bpm:-1" aria-label="Más lento">−</button><span><b>' + PR.bpm + '</b><small>BPM</small></span><button data-pr="bpm:1" aria-label="Más rápido">+</button><button data-pr="bpm:5">+5</button></div>' +
        '<button class="pclick' + (PR.click ? ' on' : '') + '" data-pr="click">Clic ' + (PR.click ? 'sí' : 'no') + '</button></div>';
      h += '<button class="btn ploop" id="plbtn" data-pr="loop">▶︎ Tocar en bucle</button>';
      h += '<div class="plnow" id="plnow"></div>';
      h += '<p class="cap">«Como la progresión» respeta los compases que lleva cada acorde (normalmente 1; algunos llevan 2). Con 4 u 8 tiempos, todos duran lo mismo. El pad cambia solo de acorde. Cambia el tono arriba y todo se transpone.</p>';
    }
    return h + '</div>';
  }
  function ventHtml() {
    var p = pracCur(), I = INST[PR.inst], rowsT = pracRowsT(), t = (PR.idx + I.off) % 12, minor = PR.minor;
    var h = '<div class="lbl">Instrumento</div><div class="opt">' + Object.keys(INST).map(function (k) { return '<button data-pr="inst:' + k + '" class="' + (PR.inst === k ? 'on' : '') + '">' + esc(INST[k].n) + '</button>'; }).join('') + '</div>';
    h += '<p class="entl">El canto está en <b>' + esc(keyLabel(PR.idx, minor)) + '</b>' + (I.off ? ' (suena en concierto). Para ' + esc(I.n) + ' se lee y se toca en <b>' + esc(keyLabel(t, minor)) + '</b>.' : '. En concierto no se transpone nada.') + '</p>';
    h += '<div class="lbl">Escala segura (pentatónica)</div>' + noteChips(scalesFor(minor ? MIN_NAME[t] : MAJ_NAME[t], minor)[0].notes);
    h += '<div class="lbl">Progresión</div><div class="pprogs">' + pracList().map(function (x, n) { return '<button data-pr="prog:' + n + '" class="' + (PR.prog === n ? 'on' : '') + '" title="' + esc(x.rom) + '">' + esc(x.tag || x.rom) + '</button>'; }).join('') + '</div>';
    h += '<div class="vtbl">' + p.ch.map(function (c) { var ci = chordInfo(c); return '<div class="vrow"><div class="vch serif">' + esc(ci.name) + '<small>' + esc(c.rom) + '</small></div><div class="vin"><span>Notas del acorde</span><b>' + esc(ci.tones.join('  ')) + '</b><span>Escala o modo</span><b>' + esc(ci.mode) + ' · ' + esc(ci.scale.join(' ')) + '</b></div></div>'; }).join('') + '</div>';
    h += '<div class="lbl">Ideas de figuras</div><ul class="dash">' + PRAC_FIG.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
    return h;
  }

  /* --- herramientas rápidas (Entrar, Escalas, Progresión, Círculo) y la cinta delgada que no tapa la letra --- */
  function svgIco(p) { return '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + p + '</svg>'; }
  var ICO_ENTRAR = svgIco('<path d="M3 12h11"/><path d="M10 7l5 5-5 5"/><path d="M19 5v14"/>');
  var ICO_ESC = svgIco('<path d="M3 19h4v-4h4v-4h4V7h5"/>');
  var ICO_LADO = svgIco('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/>');
  var ICO_PROG = svgIco('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4.5h-4.5"/>');
  function qkHtml(fix) {
    function b(act, ico, lbl, on, ttl) { return '<button class="qkb' + (on ? ' on' : '') + '" data-act="' + act + '" title="' + ttl + '" aria-label="' + ttl + '">' + ico + '<small>' + lbl + '</small></button>'; }
    return '<div class="qk' + (fix === true ? ' fix' : fix ? ' ' + fix : '') + '">' +
      b('entrada', ICO_ENTRAR, 'Entrar', state.panel === 'pasar', 'Cómo entrar: pasar de este canto al siguiente') +
      b('cinta-escalas', ICO_ESC, 'Escalas', state.cinta === 'escalas', 'Escalas para improvisar, en una cinta que no tapa la letra') +
      b('cinta-nuevo', ICO_PROG, 'Progresión', state.cinta === 'nuevo', 'Progresiones para un cántico nuevo, en una cinta que no tapa la letra') +
      b('panel-circulo', CIRC_ICON, 'Círculo', state.panel === 'circulo', 'Círculo de quintas (C)') + '</div>';
  }
  function cintaKeys(s, shift) {
    var keys = [];
    (s.tonos || []).forEach(function (t) {
      var k = parseKey(t), idx = (k.idx + shift + 120) % 12, key = idx + (k.minor ? 'm' : '');
      if (keys.every(function (x) { return x.key !== key; })) keys.push({ idx: idx, minor: k.minor, key: key });
    });
    if (!keys.length) keys.push({ idx: 0, minor: false, key: '0' });
    if (state.pkSong !== s.id) { state.pkSong = s.id; state.pk = 0; }
    return keys;
  }
  function nuevoProgs(root, minor) {
    var rows = diatonic(root, minor);
    return (minor ? PROG_MIN : PROG_MAJ).map(function (p) {
      return {
        rom: p.s.map(function (x) { return rows[x[0]].roman + (x[1] != null ? '/' + (x[1] + 1) : '') + (x[2] > 1 ? ' ×' + x[2] : ''); }).join(' – '),
        tag: p.tag || '',
        ch: p.s.map(function (x) { var r = rows[x[0]], nm = r.root + r.tri; return { n: x[1] != null ? nm + '/' + rows[x[1]].root : nm, r: r.root, tri: r.tri, rom: r.roman, deg: x[0], bass: x[1] != null ? rows[x[1]].root : null, bars: x[2] || 1 }; })
      };
    });
  }
  var ESC_CORTO = { major: ['Pentatónica', 'Pent. menor', 'Blues', 'Blues mayor'], minor: ['Pentatónica', 'Pent. mayor', 'Blues', 'Armónica', 'Melódica'] };
  // cinta pegada arriba de la barra de abajo: muestra las notas o los acordes del tono actual del canto y se mueve con él
  function cintaHtml(s, shift) {
    var keys = cintaKeys(s, shift), K = keys[Math.min(state.pk || 0, keys.length - 1)], tab = state.cinta;
    var root = K.minor ? MIN_NAME[K.idx] : MAJ_NAME[K.idx], rootD = vRoot(root, K.minor), kk = { idx: K.idx, minor: K.minor }, play, opts, body, cap;
    if (tab === 'escalas') {
      var sc = scalesFor(rootD, K.minor), i = Math.min(state.cEsc || 0, sc.length - 1), cur = sc[i], sh = ESC_CORTO[K.minor ? 'minor' : 'major'];
      play = '<button class="iconbtn" data-play="' + cur.semis.join(',') + '" data-root="' + ((cur.ri - vW() + 120) % 12) + '" aria-label="Escuchar la escala" title="Escuchar la escala">▶︎</button>';
      opts = sc.map(function (x, j) { return '<button class="' + (j === i ? 'on' : '') + '" data-cs="' + j + '">' + esc(sh[j] || x.n) + '</button>'; }).join('');
      body = noteChips(cur.notes);
      cap = cur.n + ' · sirve sobre todos los acordes del tono';
    } else {
      var pr = nuevoProgs(root, K.minor), prD = nuevoProgs(rootD, K.minor), j2 = Math.min(state.cNew || 0, pr.length - 1), p = pr[j2], pD = prD[j2];
      play = '<button class="iconbtn" data-seq="' + esc(p.ch.reduce(function (a, c) { for (var q = 0; q < (c.bars || 1); q++) a.push(c.n); return a; }, []).join('|')) + '" data-beats="4" data-kx="' + kk.idx + ':' + (kk.minor ? 1 : 0) + '" aria-label="Escuchar la progresión" title="Escuchar la progresión">▶︎</button>';
      opts = pr.map(function (x, m) { return '<button class="' + (m === j2 ? 'on' : '') + '" data-cp="' + m + '" title="' + esc(x.rom) + '">' + esc(x.tag || x.rom) + '</button>'; }).join('');
      body = '<div class="pch">' + p.ch.map(function (c, n) { return (n ? '<span class="ar">→</span>' : '') + chordChip(c.n, kk, null, pD.ch[n].n) + (c.bars > 1 ? '<small class="x2">×' + c.bars + '</small>' : ''); }).join('') + '</div>';
      cap = 'Un acorde por compás (algunos, 2) · toca un acorde para ver cómo tocarlo';
    }
    var keyEl = keys.length > 1 ? '<button class="ckey" data-pk="' + (((state.pk || 0) + 1) % keys.length) + '" title="Cambiar de tono">' + esc(vKey(K.idx, K.minor)) + ' ⇄</button>' : '<span class="ckey">' + esc(vKey(K.idx, K.minor)) + '</span>';
    return '<div class="cinta"><div class="cwrap"><div class="crow"><div class="cseg"><button class="' + (tab === 'escalas' ? 'on' : '') + '" data-cintatab="escalas">Escalas</button><button class="' + (tab === 'nuevo' ? 'on' : '') + '" data-cintatab="nuevo">Progresión</button></div>' +
      keyEl + play + helpBtn('tab', '') + '<button class="iconbtn" data-act="cinta-close" aria-label="Cerrar la cinta" title="Cerrar (Esc)">✕︎</button></div>' +
      '<div class="copts">' + opts + '</div><div class="cbody" title="' + esc(cap) + '">' + body + '</div></div></div>';
  }
  function retLbl() { return state.ret ? '← Canto' : '← Himnario'; }
  var CIRC_ICON = (function () {
    var s = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.2"/>';
    for (var k = 0; k < 12; k++) { var an = k * Math.PI / 6; s += '<circle cx="' + (12 + 9 * Math.sin(an)).toFixed(2) + '" cy="' + (12 - 9 * Math.cos(an)).toFixed(2) + '" r="1.4" fill="currentColor"/>'; }
    return s + '</svg>';
  })();

  function itemRow(id, n, first, last) {
    var s = state.byId[id], sh = shiftOf(id), sec = secOf(id);
    var nt = noteOf(id), vz = state.voz[id] || {};
    return '<div class="item"><span class="num">' + n + '</span><span class="t"><button data-go="c/' + id + '/l"><span class="name serif" style="font-size:19px">' + esc(s.titulo) + '</span><br><span class="mut" style="font-size:12px">' + esc(toneLine(s, sh)) + '</span></button>' + drumTag(id) + (nt ? '<span class="inote">' + esc(nt) + '</span>' : '') + '</span>' +
      '<span class="mini"><button data-mv="' + id + ':-1" aria-label="Subir en la lista"' + (first ? ' disabled' : '') + '>↑︎</button><button data-mv="' + id + ':1" aria-label="Bajar en la lista"' + (last ? ' disabled' : '') + '>↓︎</button><button data-note="' + id + '" aria-label="Nota del canto" title="Nota del canto (por ejemplo: solo coro)">nota</button><button data-sw="' + id + '" aria-label="Pasar a ' + secName(nextSec(sec)) + '" title="Pasar a ' + secName(nextSec(sec)) + '">⇅︎</button><button data-rm="' + id + '" aria-label="Quitar">✕︎</button></span></div>';
  }
  function viewList() {
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Himnario</button><span class="barr"><button class="bartxt" data-act="listas">Anteriores</button><button class="iconbtn" data-act="compartir" aria-label="Compartir lista" title="Compartir lista">⤴︎</button></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Lista del domingo</div><h1>Para el <i>domingo</i></h1>';
    h += '<div class="ldate"><label for="ldate">Fecha</label><input id="ldate" type="date" value="' + esc(curDate()) + '"></div>';
    var ids = validIds(), all = orderedList(), n = 0, prev = null;
    if (!ids.length) {
      h += '<p class="empty">Todavía no hay cantos. Toca «Armar lista» para ir agregándolos por parte, o abre un canto y toca ☆. También puedes pegar una lista que ya tengas.</p>';
    } else {
      SECS.forEach(function (c) {
        var part = all.filter(function (i) { return secOf(i) === c; });
        if (c === 'O' && !part.length) return;
        h += '<div class="lsec">' + secHead(c, part.length);
        if (!part.length) h += '<p class="empty small">Sin cantos en esta parte.</p>';
        part.forEach(function (id, i) {
          if (prev) h += transHtml(state.byId[prev], state.byId[id]);
          n++; h += itemRow(id, n, i === 0, i === part.length - 1); prev = id;
        });
        h += '</div>';
      });
    }
    h += '<div class="lsec"><div class="lsh"><h2>Privilegios</h2><span class="mut">quién toca qué</span></div><div class="roles">' + ROLES.map(function (r) {
      return '<label class="role"><span>' + r[1] + '</span><input type="text" data-role="' + r[0] + '" value="' + esc(state.roles[r[0]] || '') + '" autocomplete="off" autocapitalize="words"></label>';
    }).join('') + '</div></div>';
    if (ids.length && !VI && G0 === 'bateria') h += '<div class="lbtns"><button class="btn" data-go="c/' + all[0] + '/l">Armar la batería, canto por canto</button><button class="btn ghost" data-act="dr-lista">Copiar las estructuras</button><button class="btn ghost" data-act="dr-respaldo">Respaldo</button></div>';
    if (ids.length) h += '<div class="lbtns"><button class="btn' + (!VI && G0 === 'bateria' ? ' ghost' : '') + '" data-act="presentar">Presentar la lista</button></div>';
    h += '<div class="lbtns"><button class="btn ' + (ids.length ? 'ghost' : '') + '" data-act="armar">Armar lista</button><button class="btn ghost" data-act="pegar">Pegar una lista</button></div>';
    if (ids.length > 1) h += '<div class="lbtns"><button class="btn ghost" data-act="auto-ajuste">Ajustar tonos para que fluyan</button><button class="btn ghost" data-act="orig-tonos">Tonos originales</button></div>';
    if (ids.length) h += '<div class="lbtns"><button class="btn ghost" data-act="voz-h">Aplicar tonos de hombre</button><button class="btn ghost" data-act="voz-m">Aplicar tonos de mujer</button></div>';
    if (ids.length) h += '<div class="lbtns"><button class="btn ghost" data-act="guardar-lista">Guardar en listas anteriores</button><button class="btn danger" data-act="vaciar">Vaciar lista</button></div>';
    h += '<p class="cap" style="margin-top:18px">Los cantos se ordenan por parte: primero alabanza y luego adoración. Entre cada par de cantos, toca «Cambio de tono» para ver cómo pasar de uno al otro y ajustar el tono.</p>';
    return h + '</div>';
  }
  function curItems() { return orderedList().map(function (id) { return { id: id, sh: shiftOf(id), sec: secOf(id), n: noteOf(id) }; }); }
  function rolesText(roles) {
    var r = ROLES.filter(function (x) { return roles && roles[x[0]]; }).map(function (x) { return x[1] + ': ' + roles[x[0]]; });
    return r.length ? ['', 'Privilegios'].concat(r) : [];
  }
  function listText(items, date, roles) {
    items = items || curItems(); if (!roles) roles = state.roles;
    var lines = ['Lista · ' + dateLabel(date || curDate())], n = 0;
    SECS.forEach(function (c) {
      var part = items.filter(function (x) { return x.sec === c && (state.byId[x.id] || x.t); });
      if (!part.length) return;
      lines.push('', secName(c));
      part.forEach(function (x) {
        var s = state.byId[x.id]; n++;
        lines.push(n + '. ' + (s ? s.titulo + ' — ' + toneLine(s, x.sh).replace(/ · original.*$/, '') : x.t + (x.tono ? ' — Tono ' + acc(x.tono) : '')) + (x.n ? ' (' + x.n + ')' : ''));
      });
    });
    return lines.concat(rolesText(roles)).join('\n');
  }
  function snapshot() { return { id: Date.now(), date: curDate(), items: curItems(), roles: JSON.parse(JSON.stringify(state.roles)), saved: Date.now() }; }
  function clearCurrent() { state.list = []; state.sec = {}; state.ldate = ''; state.inotes = {}; state.semis = {}; }
  function loadItems(items, date, roles) {
    state.list = []; state.sec = {}; state.inotes = {}; state.semis = {};
    items.forEach(function (x) { if (!state.byId[x.id] || state.list.indexOf(x.id) >= 0) return; state.list.push(x.id); state.sec[x.id] = x.sec; setShift(x.id, x.sh || 0); if (x.n) state.inotes[x.id] = x.n; });
    state.ldate = date || '';
    if (roles) state.roles = JSON.parse(JSON.stringify(roles));
    save();
  }

  /* --- listas del equipo: las publica el área en el archivo listas.json y todos las ven al abrir el himnario --- */
  function todayISO() { return isoOf(new Date()); }
  function pubItems(l) {
    return (l.items || []).map(function (x) {
      var s = findSong(x.t, x.a), sh = 0;
      if (s && x.tono) { var k = parseKey(x.tono), b = parseKey(s.tonos && s.tonos[0]); sh = (k.idx - b.idx + 12) % 12; if (sh > 6) sh -= 12; }
      return { id: s ? s.id : null, t: x.t, tono: x.tono || '', sh: sh, sec: SEC_N[x.sec] ? x.sec : 'A', n: x.n || '' };
    });
  }
  function pubRec(l) { return { id: l.fecha, date: l.fecha, items: pubItems(l), roles: l.privilegios || {}, pub: true }; }
  function pubList() { return (state.pub || []).filter(function (l) { return l && l.fecha; }).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; }); }
  function pubUpcoming() { var l = pubList().filter(function (x) { return x.fecha >= todayISO(); }).pop(); return l || null; }
  function loadPub() {
    try {
      fetch(window.APP_LISTAS || 'listas.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (d && d.listas && JSON.stringify(d.listas) !== JSON.stringify(state.pub)) { state.pub = d.listas; LS.set('pubcache', d.listas); if (!$('.sheet-bg')) render(); }
      }).catch(function () {});
    } catch (e) {}
  }

  /* --- listas anteriores --- */
  function histRow(h, kind) {
    var items = h.items.filter(function (x) { return state.byId[x.id] || x.t; });
    var names = items.slice(0, 3).map(function (x) { return state.byId[x.id] ? state.byId[x.id].titulo : x.t; }).join(' · ');
    return '<li><button class="row" data-go="' + (kind === 'g' ? 'g/' : 'h/') + h.id + '"><span class="t"><span class="name">' + esc(dateLabel(h.date)) + '</span><span class="meta">' + items.length + ' cantos' + (names ? ' · ' + esc(names) + (items.length > 3 ? '…' : '') : '') + '</span></span></button></li>';
  }
  function viewHist() {
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="lista">← Lista del domingo</button><span></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Historial</div><h1>Listas <i>anteriores</i></h1>';
    var pub = pubList().map(pubRec);
    if (pub.length) h += '<div class="lbl">Del equipo</div><ul class="list">' + pub.map(function (r) { return histRow(r, 'g'); }).join('') + '</ul>';
    h += '<div class="lbl">Guardadas en este teléfono</div>';
    if (!state.hist.length) h += '<p class="empty small">Todavía no hay listas guardadas. En la lista del domingo, toca «Guardar en listas anteriores» cuando termine el servicio.</p>';
    else h += '<ul class="list">' + state.hist.slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id; }).map(function (r) { return histRow(r, 'h'); }).join('') + '</ul>';
    return h + '</div>';
  }
  function rolesView(roles) {
    var r = ROLES.filter(function (x) { return roles && roles[x[0]]; });
    if (!r.length) return '';
    return '<div class="lsec"><div class="lsh"><h2>Privilegios</h2></div><div class="rview">' + r.map(function (x) { return '<div><span>' + x[1] + '</span><b>' + esc(roles[x[0]]) + '</b></div>'; }).join('') + '</div></div>';
  }
  function itemsView(items, roles) {
    var h = '', n = 0; state.vcur = [];
    SECS.forEach(function (c) {
      var part = items.filter(function (x) { return x.sec === c && (state.byId[x.id] || x.t); });
      if (!part.length) return;
      part.forEach(function (x) { if (state.byId[x.id]) state.vcur.push({ id: x.id, sh: x.sh || 0 }); });
      h += '<div class="lsec"><div class="lsh"><h2>' + secName(c) + '</h2><span class="mut">' + part.length + (part.length === 1 ? ' canto' : ' cantos') + '</span></div>';
      part.forEach(function (x) {
        var s = state.byId[x.id]; n++;
        var sub = s ? toneLine(s, x.sh) : (x.tono ? 'Tono ' + acc(x.tono) + ' · ' : '') + 'no está en el himnario';
        h += '<div class="item"><span class="num">' + n + '</span><span class="t">' + (s ? '<button data-vl="' + x.id + '">' : '<span class="nolink">') + '<span class="name serif" style="font-size:19px">' + esc(s ? s.titulo : x.t) + '</span><br><span class="mut" style="font-size:12px">' + esc(sub) + '</span>' + (s ? '</button>' : '</span>') + (s ? drumTag(x.id) : '') + (x.n ? '<span class="inote">' + esc(x.n) + '</span>' : '') + '</span></div>';
      });
      h += '</div>';
    });
    return (n ? h : '<p class="empty">Esta lista no tiene cantos disponibles en este dispositivo.</p>') + rolesView(roles);
  }
  function viewHistItem(id, kind) {
    var pub = kind === 'g', rec = pub ? pubList().filter(function (x) { return x.fecha === id; }).map(pubRec)[0] : state.hist.filter(function (x) { return String(x.id) === String(id); })[0];
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="listas">← Anteriores</button><span></span></div></div>';
    if (!rec) return h + '<div class="wrap song"><h1>Lista no encontrada</h1></div>';
    h += '<div class="wrap song"><div class="eyebrow">' + (pub ? 'Lista del equipo' : 'Lista guardada') + '</div><h1>' + esc(dateLabel(rec.date)) + '</h1>' + itemsView(rec.items, rec.roles);
    if (!VI && G0 === 'bateria' && state.vcur && state.vcur.length) h += '<div class="lbtns"><button class="btn" data-vl="' + state.vcur[0].id + '">Armar la batería, canto por canto</button><button class="btn ghost" data-act="dr-lista">Copiar las estructuras</button><button class="btn ghost" data-act="dr-respaldo">Respaldo</button></div>';
    h += '<div class="lbtns"><button class="btn' + (!VI && G0 === 'bateria' ? ' ghost' : '') + '" data-act="en-vivo-lista">En vivo con esta lista</button></div>';
    h += '<div class="lbtns"><button class="btn ghost" data-act="h-usar">Usar otra vez</button><button class="btn ghost" data-act="h-copiar">Copiar texto</button></div>';
    if (!pub) h += '<div class="lbtns"><button class="btn danger" data-act="h-borrar">Eliminar de las anteriores</button></div>';
    return h + '</div>';
  }
  function histFind(id) {
    var p = pubList().filter(function (x) { return x.fecha === id; }).map(pubRec)[0];
    return p || state.hist.filter(function (x) { return String(x.id) === String(id); })[0];
  }

  /* --- enlace para compartir la lista --- */
  function b64(s) { return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return decodeURIComponent(escape(atob(s))); }
  function shareLink() {
    var o = { d: curDate(), i: curItems().map(function (x) { return [x.id, x.sh, x.sec, x.n || '']; }), r: state.roles };
    return location.href.split('#')[0] + '#/x/' + b64(JSON.stringify(o));
  }
  function decodeShared(p) {
    try { var o = JSON.parse(unb64(p)); return { date: o.d, roles: o.r || {}, items: o.i.map(function (x) { return { id: +x[0], sh: +x[1] || 0, sec: SEC_N[x[2]] ? x[2] : 'A', n: x[3] || '' }; }) }; } catch (e) { return null; }
  }
  function viewShared(p) {
    var rec = decodeShared(p), h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Himnario</button><span></span></div></div>';
    if (!rec) return h + '<div class="wrap song"><h1>Enlace no válido</h1><p class="sub">Pide que te vuelvan a mandar la lista.</p></div>';
    h += '<div class="wrap song"><div class="eyebrow">Lista recibida</div><h1>' + esc(dateLabel(rec.date)) + '</h1>' + itemsView(rec.items, rec.roles);
    if (!VI && G0 === 'bateria' && state.vcur && state.vcur.length) h += '<div class="lbtns"><button class="btn" data-vl="' + state.vcur[0].id + '">Armar la batería, canto por canto</button><button class="btn ghost" data-act="dr-lista">Copiar las estructuras</button><button class="btn ghost" data-act="dr-respaldo">Respaldo</button></div>';
    h += '<div class="lbtns"><button class="btn' + (!VI && G0 === 'bateria' ? ' ghost' : '') + '" data-act="en-vivo-lista">En vivo con esta lista</button></div>';
    h += '<div class="lbtns"><button class="btn ghost" data-act="x-usar">Usar como lista del domingo</button><button class="btn ghost" data-act="x-guardar">Guardar en anteriores</button></div>';
    return h + '</div>';
  }

  /* --- pegar una lista (por ejemplo la que arma el líder) --- */
  function cleanQ(s) { return norm(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function findSong(q, au) {
    var nq = cleanQ(q); if (!nq) return null;
    var qw = nq.split(' '), best = null, bs = 0, na = au ? cleanQ(au) : '';
    state.songs.forEach(function (s) {
      var nt = cleanQ(s.titulo), sc = 0;
      if (nt === nq) sc = 100;
      else if (nt.indexOf(nq) === 0) sc = 85 - Math.min(20, nt.length - nq.length);
      else if (nq.indexOf(nt) === 0 && nt.length > 4) sc = 75;
      else if (nt.indexOf(nq) >= 0 && nq.length > 4) sc = 60;
      else {
        var tw = nt.split(' '), common = qw.filter(function (w) { return tw.indexOf(w) >= 0; }).length, r = common / Math.max(qw.length, tw.length);
        if (r >= 0.7) sc = 45 + 20 * r;
      }
      if (sc && na && s.autor && cleanQ(s.autor).indexOf(na) >= 0) sc += 10;   // varias versiones del mismo canto: gana la del autor indicado en la lista
      if (sc > bs) { bs = sc; best = s; }
    });
    return bs >= 50 ? best : null;
  }
  var MES_N = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
  function parseDateLine(t) {
    var nt = norm(t), m, d, mo, y = new Date().getFullYear();
    if ((m = /(\d{1,2})\s*(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?:\s*(?:de\s+)?(\d{4}))?/.exec(nt))) { d = +m[1]; mo = MES_N[m[2]]; if (m[3]) y = +m[3]; }
    else if ((m = /(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?/.exec(nt))) { d = +m[1]; mo = +m[2]; if (m[3]) y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
    else return null;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return y + '-' + pad2(mo) + '-' + pad2(d);
  }
  function parsePaste(text) {
    var cur = null, items = [], miss = [], date = null;
    text.split(/\r?\n/).forEach(function (raw) {
      var t = raw.trim(); if (!t) return;
      var nt = cleanQ(t);
      if (/^alabanzas?$/.test(nt)) { cur = 'A'; return; }
      if (/^adoracion(es)?$/.test(nt)) { cur = 'D'; return; }
      if (/^ofrendas?$/.test(nt)) { cur = 'O'; return; }
      if (/^privilegios?$/.test(nt)) { cur = null; return; }
      t = t.replace(/^\s*(?:\d+\s*[.)\-:]|[-•*·–—])\s*/, '');
      var tone = null, mt = /\s*(?:[—–\-:·]|\(|\b[Tt]ono\b|\b[Ee]n\b)\s*([A-G](?:#|b|♯|♭)?m?)\)?\s*$/.exec(t);
      if (mt) { tone = unacc(mt[1]); t = t.slice(0, mt.index); }
      var s = findSong(t) || (mt ? findSong(t + ' ' + mt[0]) : null);
      if (!s) { var dt = parseDateLine(raw); if (dt) { date = dt; return; } miss.push(raw.trim()); return; }
      var sh = 0;
      if (tone) { var k = parseKey(tone), b = parseKey(s.tonos && s.tonos[0]); sh = ((k.idx - b.idx + 12) % 12); if (sh > 6) sh -= 12; }
      if (items.some(function (x) { return x.id === s.id; })) return;
      items.push({ id: s.id, sh: sh, sec: cur || (s.seccion === 'Adoración' ? 'D' : 'A') });
    });
    return { items: items, miss: miss, date: date };
  }
  function sheetPegar() {
    var res = null;
    var b = sheet('<h2>Pegar una <i>lista</i></h2><p class="mut" style="font-size:14px;margin:0 0 10px">Un canto por renglón. Puedes poner el tono al final («Abran paso - D»), escribir «Alabanza» o «Adoración» como título de cada parte, y una fecha como «Domingo 7 de diciembre».</p>' +
      '<textarea id="ptxt" class="ta" rows="9" placeholder="Domingo 7 de diciembre&#10;Alabanza&#10;1. Abran paso - D&#10;Adoración&#10;2. Santo - G"></textarea><div id="pres"></div>' +
      '<button class="btn" style="width:100%;margin-top:10px" data-pgo>Revisar la lista</button><button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) {
      var t = e.target;
      if (t.hasAttribute('data-close')) { b.remove(); return; }
      if (t.hasAttribute('data-pgo')) {
        res = parsePaste($('#ptxt', b).value);
        var h = '';
        if (res.date) h += '<p class="mut" style="margin:10px 0 4px">Fecha: ' + esc(dateLabel(res.date)) + '</p>';
        h += '<ul class="dash">' + res.items.map(function (x) { var s = state.byId[x.id]; return '<li>' + esc(s.titulo) + ' · ' + esc(toneLine(s, x.sh).replace(/ · original.*$/, '')) + ' · ' + secName(x.sec) + '</li>'; }).join('') + res.miss.map(function (m) { return '<li class="miss">No encontré: «' + esc(m) + '»</li>'; }).join('') + '</ul>';
        if (!res.items.length) h = '<p class="mut" style="margin-top:10px">No encontré ningún canto. Revisa que los nombres estén como en el himnario.</p>';
        else h += '<button class="btn" style="width:100%;margin-top:6px" data-puse>Usar como lista del domingo</button>';
        $('#pres', b).innerHTML = h;
      } else if (t.hasAttribute('data-puse') && res) {
        if (state.list.length && !confirm('Esto reemplaza la lista actual. ¿Continuar?')) return;
        loadItems(res.items, res.date); b.remove(); if (route().name !== 'lista') go('/lista'); else render();
      }
    });
  }

  /* --- cómo se toca un acorde en cada instrumento: piano, guitarra, bajo, sax tenor y trompeta --- */
  var CH_INST = [['piano', 'Piano'], ['guitarra', 'Guitarra'], ['bajo', 'Bajo'], ['tenor', 'Sax tenor'], ['trompeta', 'Trompeta']];
  function chInstDef() { var g = state.cinst || G0; return CH_INST.some(function (x) { return x[0] === g; }) ? g : 'piano'; }
  function chPcs(ch) { var r = noteIdx(ch.root); return ch.tones.map(function (t) { return { pc: (r + t.s) % 12, t: t }; }); }

  // guitarra: busca una digitación cómoda (afinación estándar) que tenga las notas importantes y el bajo correcto
  var GTR_OPEN = [40, 45, 50, 55, 59, 64];
  function gtrSolve(ch) {
    var tn = chPcs(ch), rootPc = noteIdx(ch.root), bassPc = ch.bass ? noteIdx(ch.bass) : rootPc, allow = {}, req = [], opt5 = null;
    tn.forEach(function (x) { allow[x.pc] = 1; if (x.t.d === 5 && tn.length > 3 && !ch.bass) opt5 = x.pc; else if (x.t.s <= 11 || x.t.d === 6) req.push(x.pc); });
    allow[bassPc] = 1; if (req.indexOf(bassPc) < 0) req.push(bassPc);
    var best = null, bestC = 1e9, lo, fr = [-1, -1, -1, -1, -1, -1];
    function evalShape() {
      var first = -1, last = -1, i, snd = 0, have = {}, mutes = 0, opens = 0, minF = 99, atMin = 0, hi = 0, tot = 0, nF = 0;
      for (i = 0; i < 6; i++) if (fr[i] >= 0) { if (first < 0) first = i; last = i; }
      if (first < 0) return;
      for (i = first; i <= last; i++) if (fr[i] < 0) return;      // sin cuerdas mudas en medio
      for (i = first; i <= last; i++) {
        var m = (GTR_OPEN[i] + fr[i]) % 12; if (!allow[m]) return; have[m] = 1; snd++;
        if (fr[i] === 0) opens++; else { nF++; tot += fr[i]; if (fr[i] < minF) minF = fr[i]; if (fr[i] > hi) hi = fr[i]; }
      }
      if (snd < 4 || (GTR_OPEN[first] + fr[first]) % 12 !== bassPc) return;
      for (i = 0; i < req.length; i++) if (!have[req[i]]) return;
      mutes = 6 - snd;
      var fingers = nF, barre = false;
      if (nF) {
        for (i = first; i <= last; i++) if (fr[i] === minF) atMin++;
        var fb = -1, lb = -1, ok = atMin >= 2;
        for (i = first; i <= last; i++) if (fr[i] === minF) { if (fb < 0) fb = i; lb = i; }
        if (ok) for (i = fb; i <= lb; i++) if (fr[i] < minF) ok = false;
        if (ok && nF > 4) { barre = true; fingers = 1 + nF - atMin; }
      }
      if (fingers > 4) return;
      var c = fingers * 2.2 + mutes * 3.6 + (barre ? 3 : 0) + (nF ? tot / nF * 0.8 : 0) + (opt5 != null && !have[opt5] ? 2.5 : 0) - opens * 0.7;
      if (c < bestC) { bestC = c; best = { fr: fr.slice(), barre: barre, minF: minF, lo: lo }; }
    }
    function rec(i) {
      if (i === 6) { evalShape(); return; }
      var f;
      fr[i] = -1; rec(i + 1);
      if (lo <= 2) { fr[i] = 0; rec(i + 1); }
      for (f = lo; f <= lo + 3 && f <= 15; f++) { fr[i] = f; rec(i + 1); }
    }
    for (lo = 1; lo <= 10; lo++) { rec(0); if (best && lo >= 3) break; }
    return best;
  }
  // formas conocidas: acordes abiertos y formas móviles (con cejilla); lo demás lo resuelve gtrSolve
  var GTR_LIB = (function () {
    var L = {}, src = 'C x32010|D xx0232|E 022100|G 320003|A x02220|Am x02210|Dm xx0231|Em 022000|C7 x32310|D7 xx0212|E7 020100|G7 320001|A7 x02020|B7 x21202|Cmaj7 x32000|Dmaj7 xx0222|Emaj7 021100|Gmaj7 320002|Amaj7 x02120|Fmaj7 xx3210|Am7 x02010|Dm7 xx0211|Em7 022030|Bm7 x20202|Dsus4 xx0233|Asus4 x02230|Esus4 022200|Dsus2 xx0230|Asus2 x02200|Cadd9 x32030|Gadd9 320203|Dadd9 xx0230|Aadd9 x02420|Eadd9 024100|C6 x32210|G6 320000|A6 x02222|D6 xx0202|E6 022120|D/F# 200232|G/B x20003|C/E 032010|C/G 332010|G/D xx0003|D/A x00232|Am/G 320010|Am/C x32210|F/C x33211|Em/G 322000|Em/B x22000|E/G# 422100|A/E 002220|C/D xx0010';
    src.split('|').forEach(function (e) { var p = e.split(' '), c = parseChord(p[0]); if (!c) return; L[noteIdx(c.root) + '|' + c.suf + '|' + (c.bass ? noteIdx(c.bass) : '')] = p[1].split('').map(function (x) { return x === 'x' ? -1 : +x; }); });
    return L;
  })();
  var GTR_E = { '': [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, 2, 1, 1, 0, 0], sus4: [0, 2, 2, 2, 0, 0] };
  var GTR_A = { '': [-1, 0, 2, 2, 2, 0], m: [-1, 0, 2, 2, 1, 0], '7': [-1, 0, 2, 0, 2, 0], m7: [-1, 0, 2, 0, 1, 0], maj7: [-1, 0, 2, 1, 2, 0], sus4: [-1, 0, 2, 2, 3, 0], sus2: [-1, 0, 2, 2, 0, 0] };
  function gtrSuf(s) { return s.replace(/^(min|-)/, 'm').replace(/^(M7|Δ7?|maj)$/, 'maj7').replace(/^sus$/, 'sus4').replace(/^(major|M)$/, ''); }
  function gtrShape(ch) {
    var pc = noteIdx(ch.root), suf = gtrSuf(ch.suf), bass = ch.bass ? noteIdx(ch.bass) : '', fr = GTR_LIB[pc + '|' + suf + '|' + bass];
    if (!fr && bass === '') {
      var fe = (pc - 4 + 12) % 12, fa = (pc - 9 + 12) % 12, useE = GTR_E[suf] && fe >= 1 && (fe <= fa || !GTR_A[suf] || fa < 1), useA = !useE && GTR_A[suf] && fa >= 1;
      if (useE) fr = GTR_E[suf].map(function (x) { return x + fe; });
      else if (useA) fr = GTR_A[suf].map(function (x) { return x < 0 ? -1 : x + fa; });
    }
    if (fr) {
      var mn = 99, c = 0; fr.forEach(function (f) { if (f > 0 && f < mn) mn = f; });
      fr.forEach(function (f) { if (f === mn) c++; });
      return { fr: fr.slice(), barre: mn < 99 && c >= 2 && fr.indexOf(0) < 0, minF: mn, lo: mn };
    }
    return gtrSolve(ch);
  }
  function gtrSvg(sh, rootPc) {
    var fmax = 0, i, rows = 5, x0 = 34, dx = 22, y0 = 30, dy = 26, base = 1, h, nm = ['E', 'A', 'D', 'G', 'B', 'e'];
    sh.fr.forEach(function (f) { if (f > fmax) fmax = f; });
    if (fmax > 4) { var mn = 99; sh.fr.forEach(function (f) { if (f > 0 && f < mn) mn = f; }); base = mn; }
    h = '<svg class="gtr" viewBox="0 0 190 ' + (y0 + rows * dy + 26) + '" role="img" aria-label="Diagrama de guitarra"><g stroke="currentColor" fill="none" stroke-width="1.3">';
    for (i = 0; i <= rows; i++) h += '<line x1="' + x0 + '" y1="' + (y0 + i * dy) + '" x2="' + (x0 + 5 * dx) + '" y2="' + (y0 + i * dy) + '"' + (i === 0 && base === 1 ? ' stroke-width="4"' : '') + '/>';
    for (i = 0; i < 6; i++) h += '<line x1="' + (x0 + i * dx) + '" y1="' + y0 + '" x2="' + (x0 + i * dx) + '" y2="' + (y0 + rows * dy) + '"/>';
    h += '</g>';
    if (base > 1) h += '<text x="' + (x0 - 12) + '" y="' + (y0 + dy / 2 + 5) + '" class="gtl" text-anchor="end">' + base + ' tr.</text>';
    if (sh.barre) {
      var bs = -1, be = -1; sh.fr.forEach(function (f, k) { if (f === sh.minF) { if (bs < 0) bs = k; be = k; } });
      h += '<rect x="' + (x0 + bs * dx - 8) + '" y="' + (y0 + (sh.minF - base) * dy + dy / 2 - 8) + '" width="' + ((be - bs) * dx + 16) + '" height="16" rx="8" class="gtd"/>';
    }
    sh.fr.forEach(function (f, k) {
      var x = x0 + k * dx;
      if (f < 0) h += '<text x="' + x + '" y="' + (y0 - 9) + '" class="gtl" text-anchor="middle">×</text>';
      else if (f === 0) h += '<circle cx="' + x + '" cy="' + (y0 - 12) + '" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/>';
      else h += '<circle cx="' + x + '" cy="' + (y0 + (f - base) * dy + dy / 2) + '" r="8.5" class="gtd' + ((GTR_OPEN[k] + f) % 12 === rootPc ? ' rt' : '') + '"/>';
      h += '<text x="' + x + '" y="' + (y0 + rows * dy + 18) + '" class="gtl" text-anchor="middle">' + nm[k] + '</text>';
    });
    return h + '</svg>';
  }
  function gtrHtml(ch) {
    var sh = gtrShape(ch), r = noteIdx(ch.root);
    if (!sh) return '<p class="mut" style="font-size:14px">No encontré una digitación sencilla para este acorde. Prueba con la raíz y la 3.ª en las cuerdas graves.</p>';
    var txt = sh.fr.map(function (f) { return f < 0 ? '×' : f; }).join(' ');
    var ns = sh.fr.map(function (f, k) { return f < 0 ? '' : acc(spell((GTR_OPEN[k] + f) % 12, /b/.test(ch.root) || /^(F|Bb|Eb|Ab|Db|Gb)/.test(ch.root))); }).filter(Boolean).join(' – ');
    return '<div class="gtrw">' + gtrSvg(sh, r) + '</div><p class="chs" style="text-align:center">Cuerdas (6.ª a 1.ª): <b>' + txt + '</b></p><p class="mut" style="font-size:13px;margin:4px 0">Suena: ' + esc(ns) + (sh.barre ? '. Con cejilla (índice sobre las cuerdas del traste ' + sh.minF + ').' : '.') + ' El punto lleno es la raíz. × = no se toca, ○ = al aire.</p>';
  }
  function gtrMidis(ch) { var sh = gtrShape(ch); return sh ? sh.fr.map(function (f, k) { return f < 0 ? null : GTR_OPEN[k] + f; }).filter(function (x) { return x != null; }) : []; }

  // bajo: dónde están la raíz, la 3.ª y la 5.ª en el mástil (4 cuerdas, hasta el traste 12)
  var BASS_OPEN = [28, 33, 38, 43];
  function bassHtml(ch) {
    var tn = chPcs(ch).filter(function (x) { return x.t.d === 1 || x.t.d === 3 || x.t.d === 5 || (x.t.d === 7 && x.t.s < 12); }), bassPc = ch.bass ? noteIdx(ch.bass) : noteIdx(ch.root);
    var W = 40 + 13 * 25, svg = '<svg class="bsv" viewBox="0 0 ' + W + ' 150" role="img" aria-label="Diagrama de bajo"><g stroke="currentColor" fill="none" stroke-width="1.2">', s, f, lab = '';
    for (s = 0; s < 4; s++) svg += '<line x1="34" y1="' + (28 + s * 26) + '" x2="' + (34 + 12 * 25) + '" y2="' + (28 + s * 26) + '"/>';
    for (f = 0; f <= 12; f++) svg += '<line x1="' + (34 + f * 25) + '" y1="28" x2="' + (34 + f * 25) + '" y2="106"' + (f === 0 ? ' stroke-width="4"' : '') + '/>';
    svg += '</g>';
    [3, 5, 7, 9, 12].forEach(function (n) { svg += '<text x="' + (34 + n * 25 - 12.5) + '" y="126" class="gtl" text-anchor="middle">' + n + '</text>'; });
    ['G', 'D', 'A', 'E'].forEach(function (nm, i) { svg += '<text x="14" y="' + (32 + i * 26) + '" class="gtl" text-anchor="middle">' + nm + '</text>'; });
    for (s = 0; s < 4; s++) for (f = 0; f <= 12; f++) {
      var pc = (BASS_OPEN[3 - s] + f) % 12, hit = null;
      tn.forEach(function (x) { if (x.pc === pc) hit = x; });
      if (pc === bassPc && !hit) hit = { t: { l: '1', d: 1 } };
      if (!hit) continue;
      var cx = f === 0 ? 20 : 34 + f * 25 - 12.5, isR = pc === bassPc;
      svg += '<circle cx="' + cx + '" cy="' + (28 + s * 26) + '" r="9.5" class="gtd' + (isR ? ' rt' : ' hol') + '"/><text x="' + cx + '" y="' + (32 + s * 26) + '" class="gtn' + (isR ? ' rt' : '') + '" text-anchor="middle">' + esc(hit.t.l.replace('♭', 'b')) + '</text>';
    }
    var r1 = [];
    for (s = 0; s < 4; s++) for (f = 0; f <= 12; f++) if ((BASS_OPEN[3 - s] + f) % 12 === bassPc && f <= 7) r1.push(['G', 'D', 'A', 'E'][s] + ' traste ' + f);
    return '<div class="gtrw">' + svg + '</svg></div><p class="chs" style="text-align:center">Raíz: <b>' + esc(acc(ch.bass || ch.root)) + '</b> · ' + esc(r1.join(' · ')) + '</p><p class="mut" style="font-size:13px;margin:4px 0">Los números son el lugar de cada nota en el acorde: 1 = raíz (punto lleno), 3 = tercera, 5 = quinta. Para tocar el acorde en bajo: toca la raíz en el tiempo 1 y apóyate en la quinta.</p>';
  }
  function bassMidi(ch) { var pc = ch.bass ? noteIdx(ch.bass) : noteIdx(ch.root), m = 28; while (m % 12 !== pc || m < 33) m++; return m; }

  // vientos en Si♭ (sax tenor y trompeta): lees un tono más arriba de lo que suena
  function windNotes(ch) {
    var rp = (noteIdx(ch.root) + 2) % 12, m0 = 62; while (m0 % 12 !== rp) m0++;
    var out = [];
    ch.tones.forEach(function (t) {
      if (t.s > 12 && t.d !== 2) return;
      var m = m0 + t.s, nm = acc(spellDeg(toneName(ch, t), 2, 2));
      out.push({ m: m, n: nm, l: t.l, sound: m - 2 });
    });
    return out;
  }
  function trumpetFing(m) {
    var P = [60, 67, 72, 76, 79, 82, 84], i, d = -1, tb = ['0', '2', '1', '1·2', '2·3', '1·3', '1·2·3'];
    for (i = 0; i < P.length; i++) if (P[i] >= m && P[i] - m <= 6) { d = P[i] - m; break; }
    if (m < 54 || d < 0) return null;
    return { v: d === 0 ? [] : tb[d].split('·').map(Number), txt: tb[d] };
  }
  var SAX_FING = [
    { l: [1, 2, 3], r: [1, 2, 3] }, { l: [1, 2, 3], r: [1, 2, 3], k: 'Mi♭' }, { l: [1, 2, 3], r: [1, 2] }, { l: [1, 2, 3], r: [1] }, { l: [1, 2, 3], r: [2] }, { l: [1, 2, 3], r: [] },
    { l: [1, 2, 3], r: [], k: 'Sol♯' }, { l: [1, 2], r: [] }, { l: [1], r: [], k: 'bis (Si♭)' }, { l: [1], r: [] }, { l: [2], r: [] }, { l: [], r: [] }
  ];
  function saxFing(m) {
    if (m < 62) return { l: [1, 2, 3], r: [1, 2, 3], k: 'llave grave (meñique izq.)' };
    if (m > 85) return null;
    var f = SAX_FING[(m - 62) % 12], o = {}; for (var q in f) o[q] = f[q];
    o.oct = m >= 74; return o;
  }
  function valveSvg(v) {
    var s = '<svg class="vlv" viewBox="0 0 66 30" aria-hidden="true">';
    for (var i = 1; i <= 3; i++) s += '<circle cx="' + (11 + (i - 1) * 22) + '" cy="15" r="8.5" class="gtd' + (v.indexOf(i) >= 0 ? '' : ' hol') + '"/>';
    return s + '</svg>';
  }
  function saxSvg(f) {
    var s = '<svg class="sxf" viewBox="0 0 70 62" aria-hidden="true">', i;
    for (i = 1; i <= 3; i++) {
      s += '<circle cx="16" cy="' + (8 + (i - 1) * 17) + '" r="6.5" class="gtd' + (f.l.indexOf(i) >= 0 ? '' : ' hol') + '"/>';
      s += '<circle cx="54" cy="' + (8 + (i - 1) * 17) + '" r="6.5" class="gtd' + (f.r.indexOf(i) >= 0 ? '' : ' hol') + '"/>';
    }
    return s + '</svg>';
  }
  function windHtml(ch, inst) {
    var ns = windNotes(ch), tr = inst === 'trompeta';
    var h = '<p class="mut" style="font-size:13px;margin:4px 0 8px">Notas del acorde, <b>escritas para ' + (tr ? 'trompeta' : 'sax tenor') + '</b> (instrumento en Si♭: suena un tono más grave de lo escrito' + (tr ? '' : ', más una octava') + '). ' + (tr ? 'Los círculos llenos son los pistones que se bajan.' : 'Círculos llenos = dedos abajo (columna izquierda: mano izquierda; derecha: mano derecha).') + '</p><div class="wnl">';
    ns.forEach(function (x, i) {
      var f = tr ? trumpetFing(x.m) : saxFing(x.m), inner;
      if (!f) inner = '<small class="mut">registro agudo<br>(altísimo)</small>';
      else if (tr) inner = valveSvg(f.v) + '<small>' + (f.v.length ? 'pistones ' + f.txt.replace(/·/g, '–') : 'al aire (sin pistones)') + '</small>';
      else inner = saxSvg(f) + '<small>' + (f.oct ? 'llave de octava' + (f.k ? ' + ' : '') : '') + (f.k ? esc(f.k) : '') + (!f.oct && !f.k ? 'sin llaves extra' : '') + '</small>';
      h += '<div class="wn' + (i === 0 ? ' root' : '') + '"><b class="serif">' + esc(x.n) + '</b><span class="wl">' + esc(x.l) + '</span>' + inner + '</div>';
    });
    return h + '</div>' + (tr ? '' : '<p class="mut" style="font-size:12px;margin:8px 0 0">«Llave de octava»: se pulsa con el pulgar izquierdo.</p>');
  }
  function chInstMidis(ch, inst, style, k) {
    if (inst === 'guitarra') return gtrMidis(ch);
    if (inst === 'bajo') return [bassMidi(ch) + 12];
    if (inst === 'tenor' || inst === 'trompeta') return windNotes(ch).map(function (x) { return x.sound; });
    return midisOf(voicing(ch, style, k));
  }

  /* --- ayuda al tocar un acorde: piano, guitarra, bajo, sax tenor o trompeta --- */
  function chordSheetHtml() {
    var cs = state.cs, ch = parseChord(cs.name), inst = cs.inst || chInstDef();
    if (!ch) return '<h2>' + esc(acc(cs.name)) + '</h2><p class="mut">No pude leer este acorde.</p><button class="btn ghost close" data-close>Cerrar</button>';
    var kp = cs.kx ? cs.kx.split(':') : null, k = kp ? { idx: +kp[0], minor: kp[1] === '1' } : null;
    var v = voicing(ch, inst === 'piano' ? cs.style : 'basic', k), names = v.tones.map(function (t) { return acc(t.n); }).join(' – ');
    var h = '<h2 class="chn">' + esc(acc(ch.raw)) + (inst === 'piano' && cs.style === 'jazz' && v.name !== ch.raw ? ' <i>→ ' + esc(acc(v.name)) + '</i>' : '') + '</h2>';
    h += '<p class="chs">' + esc(acc(v.name)) + ' = ' + esc(names) + '</p>';
    h += '<div class="opt chi">' + CH_INST.map(function (o) { return '<button data-cinst="' + o[0] + '" class="' + (inst === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
    if (inst === 'guitarra') h += gtrHtml(ch);
    else if (inst === 'bajo') h += bassHtml(ch);
    else if (inst === 'tenor' || inst === 'trompeta') h += windHtml(ch, inst);
    else {
      h += opts('vstyle', cs.style, [['basic', 'Básico'], ['pad', 'Con 9ª'], ['jazz', 'Jazz']]);
      h += '<div class="nts">' + v.tones.map(function (t, i) { return '<span class="nt' + (i === 0 ? ' root' : '') + '">' + esc(acc(t.n)) + '<small>' + esc(t.l) + '</small></span>'; }).join('') + '</div>';
      h += '<div class="hands"><div><span class="dot r"></span><b>Mano derecha</b> ' + esc(joinNames(v.rh)) + '</div><div><span class="dot l"></span><b>Mano izquierda</b> ' + esc(joinNames(v.lh)) + '</div></div>';
      h += '<div class="lbl sm">Mano derecha (agudos)</div>' + kbSvg(v.rh[0].m >= 60 ? 60 : 48, marksOf(v.rh), 'r');
      h += '<div class="lbl sm">Mano izquierda (graves)</div>' + kbSvg(36, marksOf(v.lh), 'l');
      var tip = cs.style === 'basic' ? 'La derecha toca todas las notas del acorde juntas; la izquierda, la raíz y la quinta, más grave.'
        : cs.style === 'pad' ? 'Pad de adoración: la izquierda sostiene raíz y quinta; la derecha toca 3ª, 5ª y la 9ª. Suena abierto y amplio.'
        : 'Jazz: la izquierda toca raíz y 7ª; la derecha toca 3ª, 5ª (o 13ª) y 9ª, sin repetir la raíz. Suena más ligero y rico.';
      h += '<p class="mut" style="font-size:14px;margin:12px 0 4px">' + esc(tip) + '</p>';
    }
    h += '<p class="mut" style="font-size:12px;margin:0 0 10px">Si no suena en el iPhone, quita el modo silencio.</p>';
    h += '<button class="btn" style="width:100%;margin-bottom:8px" data-vplay>▶︎ Escuchar</button><button class="btn ghost close" data-close>Cerrar</button>';
    return h;
  }
  function showChord(keep) {
    var old = $('.sheet-bg'), st = old && keep ? ($('.sheet', old) || {}).scrollTop || 0 : 0;
    if (old) old.remove();
    var b = sheet(chordSheetHtml()); b.classList.add('chsh');
    var sh = $('.sheet', b); if (sh) sh.scrollTop = st;
    b.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) { stopAudio(); b.remove(); } });
  }

  /* --- avisos breves --- */
  function toast(msg) {
    var old = $('.toast'); if (old) old.remove();
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2200);
  }

  /* --- modo presentación de la lista: siguiente / anterior, con teclas o pedal --- */
  function presStart() {
    var all = orderedList(); if (!all.length) return;
    liveStart(all[0], false);
  }
  // cambia de canto sin llenar el historial: así el botón de volver siempre sale en un solo toque
  function goReplace(h) { var t = '#/' + h.replace(/^[#\/]+/, ''); if (location.hash === t) render(); else location.replace(t); }
  // los cantos del modo en vivo: la lista de este domingo o la lista anterior / del equipo desde la que se empezó
  function liveIds() { return state.pres && state.pres.vl ? (state.vlist || []).map(function (x) { return x.id; }) : orderedList(); }
  // modo en vivo: letra grande, pantalla encendida y siguiente canto según la lista; se puede empezar desde cualquier canto
  function liveStart(id, vl) {
    state.pres = { pos: 0, vl: !!vl }; state.stage = true; state.hdLive = false; state.barOpen = false;
    var all = liveIds(), i = all.indexOf(Number(id)); state.pres.pos = i >= 0 ? i : 0;
    if (!state.prevSize) { state.prevSize = state.size; var minS = window.innerWidth >= 700 ? 19 : 22; if (state.size < minS) state.size = minS; }   // tableta: más chica que en el celular; en horizontal se ajusta sola a las dos páginas
    wakeOn(); goReplace('/c/' + id + (vl ? '/v' : '/l'));
    warmAsk(warmKey(id, vl));
  }
  function presCleanup() { state.pres = null; state.stage = false; state.hdLive = false; if (state.prevSize) { state.size = state.prevSize; state.prevSize = 0; } wakeOff(); }
  function presEnd() { presCleanup(); go('/lista'); }
  function presMove(d) {
    var all = liveIds(), r = route(), cur = all.indexOf(Number(r.id)), pos = cur >= 0 ? cur : state.pres.pos, t;
    t = cur >= 0 ? pos + d : (d > 0 ? pos + 1 : pos);
    if (t < 0 || t >= all.length) { toast(d > 0 ? 'Fin de la lista' : 'Inicio de la lista'); return; }
    state.pres.pos = t; state.hdLive = false; goReplace('/c/' + all[t] + (state.pres.vl ? '/v' : '/l'));
  }
  // pedal o tecla "siguiente": primero baja la página; al llegar al final pasa al siguiente canto
  function presKey(dir) {
    if (!VI && G0 === 'bateria') { drumLiveMove(dir); return; }
    if (document.body.classList.contains('pg2') && state.pgS && state.pgS.n > 1) { if (!pgMove(dir)) presMove(dir); return; }   // doble página: primero se pasa de hoja, y al final, de canto
    var el = document.scrollingElement || document.documentElement, vh = window.innerHeight, max = el.scrollHeight - vh;
    if (dir > 0 && el.scrollTop < max - 8) { window.scrollBy({ top: vh * 0.8, behavior: 'smooth' }); return; }
    if (dir < 0 && el.scrollTop > 8) { window.scrollBy({ top: -vh * 0.8, behavior: 'smooth' }); return; }
    presMove(dir);
  }
  function presBar(s) {
    var all = liveIds(), i = all.indexOf(s.id);
    return '<div class="presbar"><button class="pb-x" data-act="salir-escenario" aria-label="Salir del modo en vivo">✕︎ Salir</button>' +
      '<div class="pb-t"><b>' + (i >= 0 ? (i + 1) + ' de ' + all.length : 'Fuera de la lista') + '</b><small>' + esc(state.pres.vl ? 'Lista anterior' : secName(secOf(s.id))) + ' · en vivo</small></div>' +
      '<span class="pb-z"><button data-act="lz-menos" aria-label="Letra más chica" title="Letra más chica">A−</button><button data-act="lz-mas" aria-label="Letra más grande" title="Letra más grande">A+</button></span>' +
      '<button class="pb-s" data-act="pres-jump" aria-label="Buscar canto" title="Buscar canto">' + svgIco('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>') + '<span>Buscar canto</span></button><button class="pb-h" data-help="page" aria-label="Ayuda: qué es esto" title="Ayuda">?</button></div>' + qkHtml(true);
  }
  function prow(s, num) {
    return '<button class="prow" data-pjump="' + s.id + '"><span class="pn">' + num + '</span><span class="name serif">' + esc(s.titulo) + '</span><span class="tone">' + esc(keyTxt(kStart(s, shiftOf(s.id)))) + '</span></button>';
  }
  function searchHtml(q) {
    q = norm(q || '').trim();
    var rows = '', n = 0;
    if (!q) liveIds().forEach(function (id, i) { rows += prow(state.byId[id], (i + 1) + '.'); });
    else {
      state.songs.forEach(function (s) { if (n < 30 && (norm(s.titulo).indexOf(q) >= 0 || (s.autor && norm(s.autor).indexOf(q) >= 0))) { rows += prow(s, ''); n++; } });
      if (!n) rows = '<p class="empty small">No hay cantos con ese nombre.</p>';
    }
    return rows;
  }
  function sheetJump() {
    var b = sheet('<h2>Ir a un <i>canto</i></h2><input id="pq" class="search" type="search" placeholder="Buscar en todo el himnario" autocomplete="off" autocapitalize="none" spellcheck="false"><div class="lbl">' + (state.pres ? 'La lista, en orden' : 'La lista') + '</div><div id="pres-res" class="pres-res">' + searchHtml('') + '</div><button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) b.remove(); });
    setTimeout(function () { var q = $('#pq', b); if (q) q.focus(); }, 60);
  }

  /* --- tono de hombre y de mujer --- */
  function normShift(n) { n = ((n % 12) + 12) % 12; return n > 6 ? n - 12 : n; }
  function vozKey(s, sh) { return keyTxt(kStart(s, sh)); }
  function vozHtml(s) {
    var v = state.voz[s.id] || {}, cur = shiftOf(s.id), base = v.h != null ? v.h : cur, fromH = v.h != null || v.m == null;
    var h = '<h2>Tono por <i>voz</i></h2><p class="mut" style="font-size:14px;margin:0 0 12px">Guarda el tono que le queda bien a cada voz en este canto y cámbialo con un toque, aquí o en la lista del domingo. Ahora está en <b>' + esc(vozKey(s, cur)) + '</b>.</p>';
    [['h', 'Hombre'], ['m', 'Mujer']].forEach(function (x) {
      var has = v[x[0]] != null;
      h += '<div class="vzr"><span class="vzn">' + x[1] + '</span><span class="vzk">' + (has ? esc(vozKey(s, v[x[0]])) : 'sin guardar') + '</span>' +
        (has ? '<button class="chip" data-vz="apply:' + x[0] + '">Aplicar</button>' : '') + '<button class="chip' + (has && v[x[0]] === cur ? ' on' : '') + '" data-vz="save:' + x[0] + '">' + (has && v[x[0]] === cur ? 'Guardado ✓' : 'Guardar el actual') + '</button></div>';
    });
    var ref = fromH ? 'hombre' : 'mujer', steps = fromH ? [3, 4, 5] : [-3, -4, -5];
    h += '<div class="lbl">Para ' + (fromH ? 'mujer' : 'hombre') + ', partiendo del tono de ' + ref + ' (' + esc(vozKey(s, base)) + ')</div><div class="adj">';
    steps.forEach(function (n) {
      var sh = normShift(base + n);
      h += '<button class="adjb' + (sh === cur ? ' on' : '') + '" data-vzs="' + sh + '"><b>' + esc(vozKey(s, sh)) + '</b><small>' + (n > 0 ? '+' : '') + n + ' semitonos</small></button>';
    });
    h += '</div><p class="mut" style="font-size:13px;margin:12px 0 4px">Regla práctica, no un estándar exacto: la voz de mujer suele quedar entre 3 y 5 semitonos (de una 3ª menor a una 4ª) más arriba que la de hombre. Se decide con la nota más alta del canto: cántala y ajusta de medio en medio tono.</p>';
    return h + '<button class="btn ghost close" data-close>Cerrar</button>';
  }
  function showVoz(id, keep) {
    var s = state.byId[id]; if (!s) return;
    var old = $('.sheet-bg'), st = old && keep ? ($('.sheet', old) || {}).scrollTop || 0 : 0;
    if (old) old.remove();
    var b = sheet(vozHtml(s)); b.classList.add('vzsh'); var sh = $('.sheet', b); if (sh) sh.scrollTop = st;
    b.addEventListener('click', function (e) { if (e.target.hasAttribute && e.target.hasAttribute('data-close')) b.remove(); });
  }

  /* --- metrónomo --- */
  var mt = { on: false, nextT: 0, beat: 0, timer: 0, taps: [] };
  function tempoName(b) { return b <= 60 ? 'Muy lento' : b <= 76 ? 'Adoración' : b <= 96 ? 'Medio lento' : b <= 120 ? 'Medio' : b <= 144 ? 'Alabanza' : 'Rápido'; }
  function mInterval() { var m = state.metro; return m.beats === 6 ? 60 / (m.bpm * 3) : 60 / m.bpm; }
  function mClick(t, beat) {
    var m = state.metro, strong = beat === 0, mid = m.beats === 6 && beat === 3;
    var o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.value = strong ? 1600 : mid ? 1200 : 900; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(strong ? 0.8 : 0.5, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    o.start(t); o.stop(t + 0.07);
  }
  function mFlash(beat) {
    var d = document.querySelectorAll('.mdot');
    for (var i = 0; i < d.length; i++) d[i].classList.toggle('on', i === beat);
  }
  function mTick() {
    if (!mt.on || !actx) return;
    var n = state.metro.beats;
    while (mt.nextT < actx.currentTime + 0.12) {
      (function (b, t) { mClick(t, b); setTimeout(function () { if (mt.on) mFlash(b); }, Math.max(0, (t - actx.currentTime) * 1000)); })(mt.beat, mt.nextT);
      mt.beat = (mt.beat + 1) % n; mt.nextT += mInterval();
    }
  }
  function metroStart() { var ac = audio(); if (!ac) { toast('Este navegador no puede reproducir sonido.'); return; } mt.on = true; mt.beat = 0; mt.nextT = ac.currentTime + 0.06; clearInterval(mt.timer); mt.timer = setInterval(mTick, 25); mUi(); }
  function metroStop() { mt.on = false; clearInterval(mt.timer); mFlash(-1); mUi(); }
  function setBpm(v) { state.metro.bpm = Math.max(30, Math.min(240, Math.round(v))); save(); mUi(); }
  function mUi() {
    var m = state.metro, i, a;
    a = document.querySelectorAll('.mbpm'); for (i = 0; i < a.length; i++) a[i].textContent = m.bpm;
    a = document.querySelectorAll('.mname'); for (i = 0; i < a.length; i++) a[i].textContent = tempoName(m.bpm);
    a = document.querySelectorAll('#mslider'); for (i = 0; i < a.length; i++) a[i].value = m.bpm;
    a = document.querySelectorAll('.mgo'); for (i = 0; i < a.length; i++) a[i].textContent = mt.on ? '■ Detener' : '▶︎ Iniciar';
  }
  function metroTap() {
    var now = Date.now(); if (mt.taps.length && now - mt.taps[mt.taps.length - 1] > 2000) mt.taps = [];
    mt.taps.push(now); if (mt.taps.length > 5) mt.taps.shift();
    if (mt.taps.length >= 2) { var sum = 0; for (var i = 1; i < mt.taps.length; i++) sum += mt.taps[i] - mt.taps[i - 1]; setBpm(60000 / (sum / (mt.taps.length - 1))); }
  }
  // tempo de un canto: el que guardaron; si no, 70 en adoración y 155 en alabanza
  function songBpm(id) { var s = state.byId[id]; return state.bpm[id] || (s && s.seccion === 'Adoración' ? 70 : 155); }
  function metroHtml(songId) {
    if (songId && state.metroSong !== songId && !mt.on) { state.metro.bpm = songBpm(songId); state.metroSong = songId; }
    var m = state.metro, saved = songId ? state.bpm[songId] : null, h = '<div class="metro">';
    h += '<div class="mbig"><button class="mstep" data-mt="-5">−5</button><button class="mstep" data-mt="-1" aria-label="Más lento">−</button><div class="mnum"><span class="mbpm">' + m.bpm + '</span><small>BPM · <span class="mname">' + tempoName(m.bpm) + '</span></small></div><button class="mstep" data-mt="+1" aria-label="Más rápido">+</button><button class="mstep" data-mt="+5">+5</button></div>';
    h += '<input id="mslider" type="range" min="30" max="240" value="' + m.bpm + '" aria-label="Tempo">';
    h += '<div class="mdots">' + Array.apply(null, Array(m.beats)).map(function () { return '<span class="mdot"></span>'; }).join('') + '</div>';
    h += opts('mtb', String(m.beats), [['2', '2/4'], ['3', '3/4'], ['4', '4/4'], ['6', '6/8']]);
    h += '<div class="mrow"><button class="btn mgo" data-mt="toggle">' + (mt.on ? '■ Detener' : '▶︎ Iniciar') + '</button><button class="btn ghost" data-mt="tap">TAP</button></div>';
    h += '<div class="lbl sm">Tempos comunes</div><div class="pch">' + [[60, 'Muy lento'], [68, 'Adoración'], [84, 'Medio lento'], [100, 'Medio'], [120, 'Alabanza'], [140, 'Rápido']].map(function (x) { return '<button class="cch" data-mt="p' + x[0] + '">' + x[0] + '<small> ' + x[1] + '</small></button>'; }).join('') + '</div>';
    if (songId) h += '<div class="pbt">' + (saved ? '<button class="play" data-mt="use">Usar el tempo guardado (' + saved + ')</button>' : '') + '<button class="play" data-mt="save">Guardar ' + m.bpm + ' para este canto</button></div>';
    h += '<p class="cap">Predeterminado: 155 BPM (70 en los cantos de adoración). TAP: toca cuatro veces al ritmo del canto y el tempo se ajusta solo. En 6/8 el tempo cuenta de tres en tres corcheas (negra con puntillo). Si no suena en el iPhone, quita el modo silencio.</p></div>';
    return h;
  }
  /* --- Calentar: ejercicios de batería, voz, piano y vientos. Vive en calentar.js, que se baja solo la primera vez que se abre --- */
  window.AXB = {
    LS: LS, esc: esc, audio: audio, stopAudio: stopAudio, toast: toast, staff: lnStaff, keep: keepScroll, go: go, retLbl: retLbl,
    instr: function () { return G0; },
    vinst: function () { return VINST[VINST[G0] ? G0 : state.inst] || VINST.alto; }
  };
  var calLoad = 0;
  function viewCalentar(sub) {
    if (window.AXCAL) return window.AXCAL.view(sub);
    if (calLoad === 0) {
      calLoad = 1;
      var s = document.createElement('script'); s.src = (VI ? '../' : '') + 'calentar.js?v=' + APP_VER;
      s.onload = function () { calLoad = 2; if (route().name === 'calentar') render(); };
      s.onerror = function () { calLoad = 3; if (route().name === 'calentar') render(); };
      document.head.appendChild(s);
    }
    return '<div class="bar"><div class="wrap"><button class="back" data-act="home">' + retLbl() + '</button><span></span></div></div><div class="wrap song"><div class="eyebrow">Antes de tocar</div><h1>Calen<i>tar</i></h1><p class="sub">' +
      (calLoad === 3 ? 'No se pudo abrir esta parte. Necesita internet la primera vez; conéctate y vuelve a intentar.' : 'Abriendo los ejercicios…') + '</p></div>';
  }
  /* ventana «No te olvides de calentar»: sale al lanzar el modo en vivo, una sola vez por lista o sesión y por día */
  function warmKey(id, vl) {
    var ids = liveIds(), i = ids.indexOf(Number(id));
    if (vl) return 'v:' + ids.length + ':' + ids.slice(0, 4).join('.');
    return i >= 0 ? 'l:' + curDate() : 'c:hoy';   // un canto suelto (fuera de la lista) cuenta como una sola sesión al día
  }
  function warmAsk(key) {
    var seen = LS.get('wuseen', {}), today = todayISO(), k, n = 0;
    for (k in seen) if (seen[k] !== today) delete seen[k];
    if (seen[key]) return;
    seen[key] = today; LS.set('wuseen', seen);
    setTimeout(function () {
      if (!state.pres) return;
      var b = sheet('<div class="wu-pop"><div class="wu-ico" aria-hidden="true">♪</div><h2>¡No te olvides de <i>calentar</i> antes de tocar!</h2><p class="mut">Unos minutos de ejercicios cuidan tu voz y tus manos, y se nota en cómo suena todo el equipo.</p>' +
        '<button class="btn" data-act="calentar" data-close>Calentar ahora</button><button class="btn ghost close" data-close>Ya calenté, seguir</button></div>');
      b.addEventListener('click', function (e) { var t = e.target; if (t.closest && t.closest('[data-act],[data-close]')) b.remove(); });
    }, 350);
  }

  function viewMetro() {
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">' + retLbl() + '</button><span></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Recursos</div><h1>Metró<i>nomo</i></h1><p class="sub">Para ensayar y para marcar el tempo antes de entrar a un canto.</p>' + metroHtml(null) + '</div>';
    return h;
  }
  function doMt(a, id) {
    if (a === 'toggle') { if (mt.on) metroStop(); else metroStart(); }
    else if (a === 'tap') metroTap();
    else if (/^[+-]\d+$/.test(a)) setBpm(state.metro.bpm + parseInt(a, 10));
    else if (/^p\d+$/.test(a)) setBpm(parseInt(a.slice(1), 10));
    else if (a === 'save' && id) { state.bpm[id] = state.metro.bpm; save(); keepScroll(function () {}); toast('Tempo guardado para este canto'); }
    else if (a === 'use' && id && state.bpm[id]) setBpm(state.bpm[id]);
  }

  /* --- progresiones para un cántico nuevo (adoración) --- */
  var PROG_MAJ = [
    { n: 'IV – I/3 – ii – V', tag: 'Común', s: [[3], [0, 2], [1], [4]], d: 'La que siempre tocamos: en D es G – D/F♯ – Em – A. Arranca en el IV y el bajo baja por grados hasta el V, que pide volver. Muy buena para estrofas suaves.' },
    { n: 'IV – V – IV – V', tag: 'La fácil', s: [[3], [4], [3], [4]], d: 'Solo dos acordes, el 4 y el 5, alternando: en G es C – D – C – D. Lo más fácil de tocar y de seguir; ideal para empezar a improvisar.' },
    { n: 'IV ×2 – vi – iii', tag: 'Con espacio', s: [[3, null, 2], [5], [2]], d: 'En G es C (2 compases) – Em – Bm. El primer acorde dura dos compases y deja respirar; sonido abierto, sin el V. Para adoración suave.' },
    { n: 'IV – vi – I – iii', tag: 'Flotante', s: [[3], [5], [0], [2]], d: 'En G es C – Em – G – Bm. Evita el V, así que no «cierra»: se siente suspendida y luminosa. Ideal para entrar en la presencia.' },
    { n: 'I – iii – IV – vi', tag: 'Ascendente', s: [[0], [2], [3], [5]], d: 'En G es G – Bm – C – Em. Los mismos acordes de la anterior, pero el bajo sube por grados (G–B–C–E): crece poco a poco.' },
    { n: 'IV – I/3 – vi – iii', tag: 'Bajo que baja', s: [[3], [0, 2], [5], [2]], d: 'En G es C – G/B – Em – Bm. Mismo ambiente, con el bajo moviéndose (C–B–E–B) como en la que siempre tocamos. Muy buena para estrofas.' },
    { n: 'I – V/7 – vi – IV', s: [[0], [4, 6], [5], [3]], d: 'La progresión más usada en adoración. El bajo baja casi por grados y sirve igual para estrofa y coro.' },
    { n: 'vi – IV – I – V', s: [[5], [3], [0], [4]], d: 'Empieza en el relativo menor: más íntima y solemne. Buena para entrar en oración o para una estrofa.' }
  ];
  var PROG_MIN = [
    { n: 'i – iv – v – i', tag: 'La fácil', s: [[0], [3], [4], [0]], d: 'Solo el 1, el 4 y el 5 del tono menor: simple y recogida. Ideal para empezar a improvisar.' },
    { n: 'i – VI – III – VII', s: [[0], [5], [2], [6]], d: 'La clásica de adoración en menor: amplia y de entrega.' },
    { n: 'i – iv – VI – VII', s: [[0], [3], [5], [6]], d: 'Va subiendo y abre al final: sirve para llevar el canto hacia el coro.' },
    { n: 'VI – III – VII – i', s: [[5], [2], [6], [0]], d: 'Empieza en lo mayor y cae en el menor: sensación de anhelo y esperanza.' }
  ];
  function nuevoHtml(root, minor, croot) {
    var rows = diatonic(root, minor), rowsC = croot ? diatonic(croot, minor) : rows, kk = { idx: noteIdx(croot || root), minor: minor }, list = minor ? PROG_MIN : PROG_MAJ;
    var h = '<p class="cap" style="margin-top:0">Progresiones para adoración en ' + esc(keyLabel(noteIdx(root), minor)) + ', de cuatro compases (un acorde por compás, 4 tiempos; algunos llevan un acorde de 2 compases). ' + (VI ? 'Toca ▶︎ Escuchar para oírla en concierto.' : 'Toca un acorde para ver cómo tocarlo en tu instrumento.') + '</p>';
    list.forEach(function (p) {
      var ch = p.s.map(function (x) { var r = rows[x[0]], nm = r.root + r.tri, rc = rowsC[x[0]], nc = rc.root + rc.tri; return { n: x[1] != null ? nc + '/' + rowsC[x[1]].root : nc, t: x[1] != null ? nm + '/' + rows[x[1]].root : nm, bass: x[1] != null ? rows[x[1]].root : r.root, bars: x[2] || 1 }; });
      var rom = p.s.map(function (x) { return rows[x[0]].roman + (x[1] != null ? '/' + (x[1] + 1) : '') + (x[2] > 1 ? ' ×' + x[2] : ''); }).join(' – ');
      var seq = []; ch.forEach(function (c) { for (var q = 0; q < c.bars; q++) seq.push(c.n); });
      h += '<div class="scl"><div class="sh"><span class="sn">' + (p.tag ? '<span class="mood">' + esc(p.tag) + '</span> ' : '') + esc(rom) + '</span><button class="play" data-seq="' + esc(seq.join('|')) + '" data-beats="4" data-kx="' + kk.idx + ':' + (minor ? 1 : 0) + '">▶︎ Escuchar</button></div>' +
        '<div class="pch">' + ch.map(function (c, i) { return (i ? '<span class="ar">→</span>' : '') + chordChip(c.n, kk, null, c.t) + (c.bars > 1 ? '<small class="x2">' + c.bars + ' compases</small>' : ''); }).join('') + '</div>' +
        '<div class="fm">Bajo: ' + esc(ch.map(function (c) { return acc(c.bass); }).join(' – ')) + '</div><div class="hint">' + esc(p.d) + '</div></div>';
    });
    return h + '<ul class="dash"><li>Tempo de adoración: entre 60 y 72 BPM (abre el metrónomo).</li><li>Para color sin cambiar la progresión, usa sus2 o add9 (por ejemplo Dsus2 o Gadd9).</li><li>Repite el ciclo en la estrofa y refuérzalo en el coro; para volver al inicio, deja el V al final.</li><li>Si el canto se siente plano, cambia solo el bajo (el acorde con «/») y deja la mano derecha igual.</li></ul>';
  }
  function viewNuevo() {
    var rs = state.res, root = rootNameOf(rs), minor = rs.minor;
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">' + retLbl() + '</button><span></span></div></div>';
    h += '<div class="wrap song"><div class="eyebrow">Recursos</div><h1>Cántico <i>nuevo</i></h1><p class="sub">Progresiones recomendadas para escribir o arreglar un canto de adoración.</p>';
    h += '<div class="lbl">' + (VI ? 'Tono del canto (concierto)' : 'Tonalidad') + '</div><div class="opt" style="max-width:360px"><button data-rmode="major" class="' + (!minor ? 'on' : '') + '">Mayor</button><button data-rmode="minor" class="' + (minor ? 'on' : '') + '">Menor</button></div><div class="rkeys">';
    for (var i = 0; i < 12; i++) h += '<button class="chip' + (rs.idx === i ? ' on' : '') + '" data-rk="' + i + '">' + esc(keyLabel(i, minor)) + '</button>';
    return h + '</div>' + vBanner(rs.idx, minor) + nuevoHtml(vRoot(root, minor), minor, root) + '</div>';
  }

  /* --- hojas (ajustes) --- */
  function sheet(inner) {
    var bg = document.createElement('div'); bg.className = 'sheet-bg';
    bg.innerHTML = '<div class="sheet" role="dialog">' + inner + '</div>';
    bg.addEventListener('click', function (e) { if (e.target === bg) bg.remove(); });
    document.body.appendChild(bg); return bg;
  }
  function opts(name, cur, list) {
    return '<div class="opt">' + list.map(function (o) { return '<button data-' + name + '="' + o[0] + '" class="' + (cur === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function sheetNotas() {
    var b = sheet('<h2>Cómo se escriben los <i>acordes</i></h2><p class="mut" style="font-size:14px;margin:0 0 12px">C D E F es el cifrado americano. Los números (1 4 5) sirven para cambiar de tono sin pensar en letras.</p>' + opts('nota', state.notation, [['abc', 'C D E F'], ['num', '1 4 5']]) +
      '<p class="mut" style="font-size:14px;margin:0 0 6px">Los números cuentan desde el tono del canto: 1 es el tono; en tono menor, 6m es el acorde base.</p><button class="btn close" data-close>Listo</button>');
    b.addEventListener('click', function (e) { var n = e.target.getAttribute && e.target.getAttribute('data-nota'); if (n) { state.notation = n; save(); b.remove(); render(); } if (e.target.hasAttribute && e.target.hasAttribute('data-close')) b.remove(); });
  }
  function sheetTexto() {
    var b = sheet('<h2>Texto y <i>pantalla</i></h2><div class="lbl">Tamaño de la letra</div><div class="step"><button data-sz="-1">A−</button><span>' + state.size + ' pt</span><button data-sz="1">A+</button></div>' +
      '<div class="lbl">Separación entre letras</div>' + opts('lsp', String(state.lsp), [['0', 'Normal'], ['1', 'Amplia'], ['2', 'Más amplia'], ['3', 'Máxima']]) +
      '<div class="lbl">Separación entre renglones</div>' + opts('lgap', String(state.lgap), [['0', 'Normal'], ['1', 'Amplia'], ['2', 'Más amplia']]) +
      '<p class="mut" style="font-size:13px;margin:-6px 0 14px">Abre la letra sin mover los acordes: cada uno queda sobre su sílaba.</p>' +
      '<div class="lbl">Modo</div>' + opts('tema', state.theme, THEMES) +
      '<div class="lbl">Renglones</div>' + opts('fit', state.fit ? '1' : '0', [['1', 'Ajustar al ancho'], ['0', 'Partir renglones']]) +
      '<p class="mut" style="font-size:13px;margin:-6px 0 14px">Ajustar al ancho reduce un poco la letra para que cada renglón quepa entero y los acordes queden siempre sobre su sílaba.</p>' +
      '<button class="btn ghost" style="width:100%;margin-bottom:10px" data-apar>Más apariencia: acento, interfaz y doble página</button>' +
      '<button class="btn" style="width:100%;margin-bottom:10px" data-escenario>Modo en vivo</button><p class="mut" style="font-size:13px;margin:0 0 6px">Letra grande, pantalla siempre encendida y botón para pasar al siguiente canto de la lista.</p><button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) {
      var t = e.target, a;
      if ((a = t.getAttribute('data-sz'))) { state.size = Math.max(13, Math.min(30, state.size + parseInt(a, 10))); save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-lsp'))) { state.lsp = +a; save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-lgap'))) { state.lgap = +a; save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-tema'))) { setAp('tema', a); save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-fit'))) { state.fit = a === '1'; save(); b.remove(); render(); sheetTexto(); }
      else if (t.hasAttribute('data-apar')) { b.remove(); sheetApariencia(); }
      else if (t.hasAttribute('data-escenario')) { b.remove(); doAct('escenario', route().id); }
      else if (t.hasAttribute('data-close')) b.remove();
    });
  }
  /* apariencia: modo, acento del libro de marca, tamaño de la interfaz, letra del canto y vista en vivo; todo se ve al momento y se guarda solo */
  function sheetApariencia() {
    var sw = function (c, t) { return '<span class="asw ' + c + '"></span>' + t; };
    var prev = '<div class="aprev"><div class="eyebrow">Vista previa</div><div class="serif aprev-t">Tu <i>canto</i></div><div class="sec">Coro</div><div class="songbody" style="--bfs:18px"><div class="ln"><span class="wd"><span class="sg"><span class="c">Am</span><span class="w">La voz de mi amado</span></span></span></div><div class="ln"><span class="wd"><span class="sg"><span class="c">F</span><span class="w">Ya viene saltando</span></span></span></div></div></div>';
    var b = sheet('<h2>Apariencia</h2>' + prev +
      '<div class="lbl">Modo</div>' + opts('tema', state.theme, THEMES) +
      '<div class="lbl">Acento</div>' + opts('acc', state.acc, [['', sw('', 'Sin acento')], ['vino', sw('vino', 'Vino')], ['azul', sw('azul', 'Azul noche')]]) +
      '<p class="mut ap-n">El libro de marca es negro y blanco: el acento es opcional y solo marca etiquetas, filetes y números.</p>' +
      '<div class="lbl">Tamaño de la interfaz</div>' + opts('ui', state.ui, [['auto', 'Automático'], ['s', 'Compacta'], ['m', 'Normal'], ['l', 'Amplia']]) +
      '<p class="mut ap-n">Automático usa la compacta en tableta y la normal en el celular.</p>' +
      '<div class="lbl">Letra de los cantos</div>' + opts('sfont', state.sfont, [['sans', 'Arial'], ['serif', 'Georgia']]) +
      '<div class="lbl">Botones del canto</div>' + opts('bar', state.bar, [['auto', 'Automático'], ['full', 'Siempre a la vista'], ['min', 'Minimizados']]) +
      '<p class="mut ap-n">Automático: en el celular quedan en una franja delgada y se abren al deslizar hacia arriba.</p>' +
      '<div class="lbl">En vivo en tableta</div>' + opts('vmode', state.vmode, [['auto', 'Automático'], ['1', 'Una página'], ['2', 'Doble página']]) +
      '<p class="mut ap-n">Automático: doble página con la tableta en horizontal y una sola en vertical. Con doble página se pasa de hoja tocando el lado derecho del canto, deslizando o con el botón grande de abajo.</p>' +
      '<button class="btn ghost" style="width:100%;margin-bottom:10px" data-txt>Tamaño y separación de la letra</button><button class="btn close" data-close>Listo</button>');
    b.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : null; if (!t) return;
      if (t.hasAttribute('data-close')) { b.remove(); return; }
      if (t.hasAttribute('data-txt')) { b.remove(); sheetTexto(); return; }
      var k = ['tema', 'acc', 'ui', 'sfont', 'vmode', 'bar'].filter(function (x) { return t.hasAttribute('data-' + x); })[0]; if (!k) return;
      var v = t.getAttribute('data-' + k);
      setAp(k, v); if (k === 'tema') save();
      [].forEach.call(t.parentNode.children, function (x) { x.classList.toggle('on', x === t); });
      applyTheme();
      if (k === 'ui' || k === 'sfont' || k === 'vmode' || k === 'bar') render();
    });
  }
  // actualización a la fuerza: baja de nuevo la app saltándose cualquier copia vieja (del teléfono y del navegador), borra las copias guardadas y se reinicia
  function hardUpdate(btn) {
    var say = function (t) { if (btn) btn.textContent = t; }, back = function (t) { say(t); if (btn) setTimeout(function () { btn.disabled = false; say('Actualizar la app'); }, 3500); };
    if (btn) btn.disabled = true;
    if (navigator.onLine === false) { back('Sin internet: conéctate y vuelve a intentar'); return; }
    say('Descargando lo más nuevo…');
    var abs = function (u) { try { return new URL(u, location.href).href; } catch (e) { return ''; } };
    var urls = [].slice.call(document.querySelectorAll('script[src],link[rel=stylesheet],link[rel=manifest]')).map(function (n) { return n.src || n.href; })
      .concat([location.href.split('#')[0], abs('sw.js'), abs('cantos.cifrado.json'), abs(VI ? '../listas.json' : 'listas.json')]);
    var got = 0;
    Promise.all(urls.filter(Boolean).map(function (u) { return fetch(u, { cache: 'reload' }).then(function (r) { if (r && r.ok) got++; }).catch(function () {}); })).then(function () {
      if (!got) { back('No se pudo descargar. Revisa tu internet'); return; }
      say('Borrando copias viejas…');
      var regs = navigator.serviceWorker && navigator.serviceWorker.getRegistrations ? navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }) : Promise.resolve();
      var cch = window.caches && caches.keys ? caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return /^(cancionero|vientos)-/.test(k); }).map(function (k) { return caches.delete(k); })); }) : Promise.resolve();
      return Promise.all([regs, cch]).then(function () {
        say('Reiniciando…');
        try { sessionStorage.setItem('c_justupd', '1'); } catch (e) {}
        setTimeout(function () { location.reload(); }, 400);
      });
    }).catch(function () { back('No se pudo actualizar. Intenta otra vez'); });
  }
  function sheetAjustes() {
    var b = sheet('<h2>Ajustes</h2><div class="lbl">Modo</div>' + opts('tema', state.theme, THEMES) + '<button class="btn ghost" style="width:100%;margin:-4px 0 6px" data-apar>Apariencia: acento, interfaz y letra</button><div class="lbl">Versión de la app</div><div class="ver-row">Tienes la <b>v' + APP_VER + '</b> <span class="ver-msg" data-vermsg>Comprobando…</span></div><button class="btn" data-actualizar>Actualizar la app</button><p class="mut ver-help">Si algo no carga bien o ves una versión vieja, toca aquí: borra las copias guardadas de la app, baja lo último de internet y se reinicia sola. Tus cantos, tu lista y tus ajustes se quedan.</p><button class="btn ghost close" data-close>Cerrar</button>');
    // compara con la versión publicada (sw.js, siempre pidiéndolo a internet)
    var vm = b.querySelector('[data-vermsg]'), vb = b.querySelector('[data-actualizar]');
    fetch((VI ? '../' : '') + 'sw.js?v=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : Promise.reject(); }).then(function (txt) {
      var m = /cancionero-v(\d+)/.exec(txt); if (!m) return Promise.reject();
      var live = parseInt(m[1], 10);
      if (live > APP_VER) { vm.textContent = '· hay una nueva (v' + live + ')'; vb.textContent = 'Actualizar a la v' + live; }
      else vm.textContent = '· estás al día ✓';
    }).catch(function () { vm.textContent = '· sin internet, no se pudo comprobar'; });
    b.addEventListener('click', function (e) {
      var t = e.target, a;
      if (t.hasAttribute('data-actualizar')) {
        hardUpdate(t);
      }
      else if ((a = t.getAttribute('data-tema'))) { setAp('tema', a); save(); b.remove(); render(); sheetAjustes(); }
      else if (t.hasAttribute('data-apar')) { b.remove(); sheetApariencia(); }
      else if (t.hasAttribute('data-borrar')) { if (confirm('¿Borrar los cantos guardados en este dispositivo? Podrás volver a importarlos.')) { LS.del('cantos'); LS.del('ckey'); state.songs = []; state.byId = {}; state.total = 0; b.remove(); render(); } }
      else if (t.hasAttribute('data-close')) b.remove();
    });
  }

  /* ---------- acciones y eventos ---------- */
  function keepScroll(fn) { var y = window.scrollY; fn(); render(); window.scrollTo(0, y); }
  function neighbor(id, d) {
    var i = -1; state.songs.forEach(function (s, k) { if (String(s.id) === String(id)) i = k; });
    var j = i + d; if (i < 0 || j < 0 || j >= state.songs.length) return null;
    return state.songs[j];
  }
  // abre Recursos o el circulo con la tonalidad actual del canto
  function openTheory(where, id) {
    var s = state.byId[id]; if (!s) { go('/' + where); return; }
    var k = parseKey(s.tonos && s.tonos[0]), idx = (k.idx + shiftOf(s.id) + 120) % 12;
    state.from = { id: s.id }; state.res = { idx: idx, minor: k.minor }; state.ck = { k: ckPos(idx, k.minor), minor: k.minor }; save();
    go('/' + where);
  }
  // abre Recursos o el circulo con la tonalidad actual del canto
  function openTheory(where, id) {
    var s = state.byId[id]; if (!s) { go('/' + where); return; }
    var k = parseKey(s.tonos && s.tonos[0]), idx = (k.idx + shiftOf(s.id) + 120) % 12;
    state.from = { id: s.id }; state.res = { idx: idx, minor: k.minor }; state.ck = { k: ckPos(idx, k.minor), minor: k.minor }; save();
    go('/' + where);
  }
  function doAct(a, id) {
    var r = route();
    // directo al inicio (con history.back() se hacía un bucle); desde Recursos, el círculo o el metrónomo regresa al canto de donde se abrieron
    if (a === 'home') { var rt = state.ret; if (rt && /^(recursos|circulo|metronomo|nuevo)$/.test(r.name)) { state.ret = null; go(rt); } else go('/'); }
    else if (a === 'entrada') { state.panel = state.panel === 'pasar' ? null : 'pasar'; keepScroll(function () {}); }
    else if (a === 'lista') go('/lista');
    else if (a === 'armar') go('/armar');
    else if (a === 'practica') go('/practica');
    else if (a === 'aprende') go('/aprende');
    else if (a === 'calentar') go('/calentar');
    else if (a === 'recursos') { state.from = null; state.ret = r.name === 'c' ? location.hash : null; go('/recursos'); }
    else if (a === 'circulo') { state.from = null; state.ret = r.name === 'c' ? location.hash : null; go('/circulo'); }
    else if (a === 'panel-open') { state.panel = state.panel ? null : (state.lastTab || 'acordes'); if (state.panel) state.lastTab = state.panel; keepScroll(function () {}); }
    else if (a === 'panel-circulo') { state.panel = state.panel === 'circulo' ? null : 'circulo'; if (state.panel) state.lastTab = 'circulo'; keepScroll(function () {}); }
    else if (a === 'panel-close') { state.panel = null; keepScroll(function () {}); }
    else if (a === 'cinta-escalas' || a === 'cinta-nuevo') { var cn = a === 'cinta-escalas' ? 'escalas' : 'nuevo'; state.cinta = state.cinta === cn ? null : cn; if (state.cinta) state.panel = null; keepScroll(function () {}); }
    else if (a === 'cinta-close') { state.cinta = null; keepScroll(function () {}); }
    else if (a === 'panel-big') { state.panelBig = !state.panelBig; keepScroll(function () {}); }
    else if (a === 'circ-res') { state.res = { idx: state.ck.minor ? ckMinIdx(state.ck.k) : ckMajIdx(state.ck.k), minor: state.ck.minor }; save(); go('/recursos'); }
    else if (a === 'ajustes') sheetAjustes();
    else if (a === 'apariencia') sheetApariencia();
    else if (a === 'barra') barSet(document.body.classList.contains('barmin') && !state.barOpen);
    else if (a === 'lado') { setAp('side', state.side === 'off' ? 'on' : 'off'); keepScroll(function () {}); }
    else if (a === 'vlet') { state.vlet = state.vlet === 'toda' ? 'guia' : 'toda'; LS.set('vlet', state.vlet); keepScroll(function () {}); toast(state.vlet === 'toda' ? 'Letra completa' : 'Primero las notas; la letra, de guía'); }
    else if (a === 'lz-menos' || a === 'lz-mas') {
      state.lz = Math.max(0.6, Math.min(2, Math.round((state.lz + (a === 'lz-mas' ? 0.1 : -0.1)) * 10) / 10)); LS.set('lz', state.lz);
      var sEl = document.scrollingElement || document.documentElement, sR = sEl.scrollTop / Math.max(1, sEl.scrollHeight); fitSong(); if (!document.body.classList.contains('pg2')) window.scrollTo(0, sR * sEl.scrollHeight);
      toast(state.lz === 1 ? 'Letra: tamaño automático' : 'Letra al ' + Math.round(state.lz * 100) + ' %');
    }
    else if (a === 'hd-mas') { if (state.stage) state.hdLive = !state.hdLive; else { state.hdOpen = !state.hdOpen; LS.set('hd', state.hdOpen); } keepScroll(function () {}); }
    else if (a === 'otra-app') location.href = VI ? '../' : 'vientos/';
    else if (a === 'instrumento') showChooser(false);
    else if (a === 'vista') {
      var vs = state.byId[id];
      try { if (vs) sessionStorage.setItem('c_goto', JSON.stringify({ t: vs.titulo, a: vs.autor || '' })); sessionStorage.setItem('c_noredir', '1'); } catch (e) {}
      location.href = VI ? '../' : 'vientos/';
    }
    else if (a === 'inst') showChooser(false);
    else if (a === 'inst-toggle') { state.instOpen = !state.instOpen; var ib = $('.instbar'); if (ib) ib.outerHTML = instQuick(); }
    else if (a === 'notas') sheetNotas();
    else if (a === 'notas-ciclo') { state.notation = state.notation === 'abc' ? 'num' : 'abc'; save(); keepScroll(function () {}); }
    else if (a === 'ajustes-canto') sheetTexto();
    else if (a === 'dar-tono' || a === 'dar-acorde') { var sgn = state.byId[id]; if (sgn) { var cxn = ctxFor(sgn, shiftOf(id), state.notation); playTone(cxn.tonic, cxn.minor, a === 'dar-acorde'); } }
    else if (a === 'up' || a === 'down') keepScroll(function () { var cur = shiftOf(id); cur += a === 'up' ? 1 : -1; if (cur > 11) cur -= 12; if (cur < -11) cur += 12; setShift(id, cur); save(); });
    else if (a === 'reset') keepScroll(function () { setShift(id, 0); save(); });
    else if (a === 'star') keepScroll(function () {
      var nid = Number(id), k = state.list.indexOf(nid);
      if (k >= 0) { state.list.splice(k, 1); delete state.sec[nid]; delete state.semis[nid]; }
      else { var sh0 = shiftOf(nid); state.list.push(nid); if (sh0 && listCtx(nid)) state.semis[nid] = sh0; }
      save();
    });
    else if (a === 'menu') sheetMenu();
    else if (a === 'tempo') { state.panel = state.panel === 'tempo' ? null : 'tempo'; if (state.panel) state.lastTab = 'tempo'; keepScroll(function () {}); }
    else if (a === 'vaciar') { if (confirm('¿Vaciar la lista del domingo?')) { clearCurrent(); save(); render(); } }
    else if (a === 'listas') go('/listas');
    else if (a === 'unlock') { var pw = $('#pw'); if (pw && pw.value.trim()) unlock(pw.value); else { state.msg = 'Escribe la contraseña del grupo.'; render(); } }
    else if (a === 'metronomo') { go('/metronomo'); }
    else if (a === 'nuevo') go('/nuevo');
    else if (a === 'presentar') presStart();
    else if (a === 'pres-next') liveStep(1);
    else if (a === 'pres-prev') liveStep(-1);
    else if (a === 'nav-next') navMove(1);
    else if (a === 'nav-prev') navMove(-1);
    else if (a === 'pres-jump') sheetJump();
    else if (a === 'voz') showVoz(Number(id), false);
    else if (a === 'voz-h' || a === 'voz-m') {
      var vk = a === 'voz-h' ? 'h' : 'm', cnt = 0, vids = validIds();
      keepScroll(function () { vids.forEach(function (i) { var v = state.voz[i]; if (v && v[vk] != null) { setShift(i, v[vk]); cnt++; } }); save(); });
      toast(cnt ? 'Tono de ' + (vk === 'h' ? 'hombre' : 'mujer') + ' aplicado a ' + cnt + ' de ' + vids.length + ' cantos' : 'Ningún canto de la lista tiene guardado tono de ' + (vk === 'h' ? 'hombre' : 'mujer') + ' todavía');
    }
    else if (a === 'dl-next') drumLiveMove(1);
    else if (a === 'dl-prev') drumLiveMove(-1);
    else if (a === 'dr-respaldo') sheetDrumBackup();
    else if (a === 'ln-respaldo') sheetLnBackup();
    else if (a === 'k-toggle') { state.kOpen = !state.kOpen; refreshList(); }
    else if (a === 'k-clear') { state.kf = ''; state.kq = ''; state.kOpen = false; refreshList(); }
    else if (a === 'dr-lista') copyText(drumListText(), 'Estructuras copiadas');
    else if (a === 'agregar') { state.filter = 'todos'; go('/'); }
    else if (a === 'pegar') sheetPegar();
    else if (a === 'guardar-lista') {
      if (!validIds().length) return;
      state.hist.unshift(snapshot()); state.hist = state.hist.slice(0, 300);
      var fresh = confirm('Lista guardada en «Listas anteriores».\n\n¿Empezar una lista nueva ahora? (Aceptar = vaciar la lista actual; Cancelar = dejarla como está)');
      if (fresh) clearCurrent();
      save(); render();
    }
    else if (a === 'auto-ajuste') keepScroll(function () {
      var all = orderedList();
      for (var i = 1; i < all.length; i++) {
        var pe = kEnd(state.byId[all[i - 1]], shiftOf(all[i - 1])), s = state.byId[all[i]], cur = kStart(s, shiftOf(all[i]));
        if (kSteps(pe, cur) <= 1) continue;
        var cand = adjustOptions(pe, s).filter(function (o) { return Math.abs(o.sh) <= 3; })[0];
        if (cand) setShift(all[i], cand.sh);
      }
      save();
    });
    else if (a === 'orig-tonos') keepScroll(function () { validIds().forEach(function (i) { delete state.semis[i]; }); save(); });
    else if (a === 'h-usar' || a === 'x-usar') {
      var rec = a === 'h-usar' ? histFind(id) : decodeShared(id);
      if (!rec) return;
      if (validIds().length && !confirm('Esto reemplaza la lista actual. ¿Continuar?')) return;
      loadItems(rec.items, a === 'h-usar' ? '' : rec.date, rec.roles); go('/lista');
    }
    else if (a === 'x-guardar') {
      var r2 = decodeShared(id); if (!r2) return;
      state.hist.unshift({ id: Date.now(), date: r2.date, items: r2.items, roles: r2.roles, saved: Date.now() }); save(); go('/listas');
    }
    else if (a === 'h-copiar') {
      var r3 = histFind(id); if (!r3) return;
      var tx3 = listText(r3.items, r3.date, r3.roles);
      if (navigator.clipboard) navigator.clipboard.writeText(tx3).then(function () { alert('Lista copiada.'); }); else prompt('Copia la lista:', tx3);
    }
    else if (a === 'h-borrar') { if (confirm('¿Eliminar esta lista de las anteriores?')) { state.hist = state.hist.filter(function (x) { return String(x.id) !== String(id); }); save(); go('/listas'); } }
    else if (a === 'compartir') {
      var text = listText(), link = shareLink();
      if (navigator.share) navigator.share({ text: text, url: /^https?:/.test(link) ? link : undefined }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text + (/^https?:/.test(link) ? '\n\n' + link : '')).then(function () { alert('Lista copiada.'); });
    }
    else if (a === 'escenario') liveStart(id, r.vl);
    else if (a === 'en-vivo-lista') { state.vlist = state.vcur || []; if (state.vlist.length) liveStart(state.vlist[0].id, true); else toast('Esta lista no tiene cantos en este dispositivo'); }
    else if (a === 'volver') {
      var org = state.origin || '';
      if (!org || /^#\/c\//.test(org)) org = r.lst ? '#/lista' : r.vl ? '#/listas' : '#/';
      go(org);
    }
    else if (a === 'salir-escenario') {
      if (state.pres) { var cid = route().id, pvl = state.pres.vl; presCleanup(); goReplace(pvl ? '/c/' + cid + '/v' : (state.list.indexOf(Number(cid)) >= 0 ? '/c/' + cid + '/l' : '/c/' + cid)); return; }
      state.stage = false; if (state.prevSize) { state.size = state.prevSize; state.prevSize = 0; } wakeOff(); render();
    }
  }
  /* --- partituras: un canto puede traer su partitura (compases, notas y acordes). La app la dibuja y la toca: sola, nota por nota o por secciones --- */
  var SC_LET = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }, SC_SEMI = [0, 2, 4, 5, 7, 9, 11], SC_FL = 'BEADGCF', SC_SH = 'FCGDAEB', SC_D = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };
  var SC_KFL = [34, 37, 33, 36, 32, 35, 31], SC_KSH = [38, 35, 39, 36, 33, 37, 34];      // en qué línea o espacio va cada bemol y sostenido de la armadura (clave de Sol)
  var SC_VOL = { pp: 0.35, p: 0.45, mp: 0.58, mf: 0.78, f: 0.92, ff: 1 }, SC_W = 460;
  function scDoc(id) { var s = state.byId[id]; return s && s.partitura ? s : null; }
  function scPart(P, id) { return P.parts.filter(function (p) { return p.id === id; })[0] || P.parts[0]; }
  // cada compás sabe si abre o cierra una repetición, su casilla (1., 2., 3.), su letra de ensayo y su compás (2/4, 4/4…)
  function scBars(P) {
    if (P._bars) return P._bars;
    var out = [], ts = P.ts || [4, 4];
    P.st.forEach(function (en) {
      var b, last = en.b + en.n - 1;
      if (en.ts) ts = en.ts;
      for (b = en.b; b <= last; b++) out.push({ b: b, sec: b === en.b ? en.sec : null, rs: b === en.b && !!en.rs, re: b === last && !!en.re, vo: en.vo || null, ts: ts, tsShow: (b === en.b && !!en.ts) || out.length === 0, beats: ts[0] * 4 / ts[1] });
    });
    return (P._bars = out);
  }
  function scSecs(P) {
    var bars = scBars(P), out = [], cur = null;
    bars.forEach(function (m, i) { if (m.sec) { cur = { k: m.sec, i0: i, i1: i }; out.push(cur); } else if (cur) cur.i1 = i; });
    return out;
  }
  // el orden en que suenan los compases, con repeticiones y casillas
  function scUnroll(bars, i0, i1) {
    var out = [], i = i0, start = i0, pass = 1, seen = {}, guard = 0, j, m, mx;
    while (i <= i1 && guard++ < 3000) {
      m = bars[i];
      if (m.rs && !seen[i]) { seen[i] = 1; start = i; pass = 1; }
      if (m.vo && m.vo.indexOf(pass) < 0) { i++; continue; }
      out.push(i);
      if (m.re) {
        mx = 0;
        for (j = start; j <= i1; j++) {
          if (j > start && bars[j].rs) break;
          if (bars[j].vo) { mx = Math.max(mx, bars[j].vo[bars[j].vo.length - 1]); } else if (mx && j > i) break;
        }
        if (pass < Math.max(mx, 2)) { pass++; i = start; continue; }
      }
      i++;
    }
    return out;
  }
  function scParse(str, key) {
    var ev = [], t = 0, dyn = '', m, d;
    String(str).split(/\s+/).forEach(function (tk) {
      if (!tk) return;
      if (tk.charAt(0) === '!') { dyn = tk.slice(1); return; }
      if ((m = /^r([whqes])(\.?)$/.exec(tk))) { d = SC_D[m[1]] * (m[2] ? 1.5 : 1); ev.push({ k: 'r', t: t, d: d, dur: m[1], dot: !!m[2] }); t += d; return; }
      if ((m = /^([A-G])([#bn]?)(\d)([whqes])(\.?)(_?)(\^?)$/.exec(tk))) {
        var L = m[1], o = +m[3], acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
        if (!m[2]) { if (key < 0 && SC_FL.slice(0, -key).indexOf(L) >= 0) acc = -1; else if (key > 0 && SC_SH.slice(0, key).indexOf(L) >= 0) acc = 1; }
        d = SC_D[m[4]] * (m[5] ? 1.5 : 1);
        ev.push({ k: 'n', t: t, d: d, dd: o * 7 + SC_LET[L], midi: (o + 1) * 12 + SC_SEMI[SC_LET[L]] + acc, acc: m[2], dur: m[4], dot: !!m[5], tie: !!m[6], fer: !!m[7], dyn: dyn });
        dyn = ''; t += d;
      }
    });
    return ev;
  }
  // parte de acordes: "F(sus4) / / A / /" = un acorde nuevo, una barra por tiempo; "=h" es una figura larga (rombo) de 2 tiempos
  function scParseCh(str) {
    var ev = [], t = 0, ch = null, m, d;
    String(str).split(/\s+/).forEach(function (tk) {
      if (!tk) return;
      if (tk === '/') { ev.push({ k: 's', t: t, d: 1, ch: ch }); ch = null; t += 1; return; }
      if ((m = /^=([whq])$/.exec(tk))) { d = SC_D[m[1]]; ev.push({ k: 'd', t: t, d: d, ch: ch, dur: m[1] }); ch = null; t += d; return; }
      ch = tk;
    });
    return ev;
  }
  function scEv(P, part, b) {
    var key = part.id + ':' + b, str = part.bars ? part.bars[b] : null;
    P._c = P._c || {};
    if (P._c[key] === undefined) P._c[key] = str == null ? null : part.fmt === 'ch' ? scParseCh(str) : scParse(str, part.key || 0);
    return P._c[key];
  }
  function scChordMidi(name) {
    var m = /^([A-G])([#b]?)([^\/]*)(?:\/([A-G][#b]?))?$/.exec(name || ''); if (!m) return null;
    var pc = (SC_SEMI[SC_LET[m[1]]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12, q = m[3], minor = /^m(?!aj)/.test(q), third = /sus/.test(q) ? 5 : minor ? 3 : 4;
    var r = 60 + ((pc + 6) % 12) - 6, tones = [r], bp = pc;
    if (!/omit3/.test(q)) tones.push(r + third);
    tones.push(r + 7);
    if (/maj7/.test(q)) tones.push(r + 11); else if (/7/.test(q)) tones.push(r + 10);
    if (/add2|add9/.test(q)) tones.push(r + 14);
    if (/b9/.test(q)) tones.push(r + 13);
    if (m[4]) bp = (SC_SEMI[SC_LET[m[4].charAt(0)]] + (m[4].charAt(1) === '#' ? 1 : m[4].charAt(1) === 'b' ? -1 : 0) + 12) % 12;
    return [36 + bp].concat(tones);
  }
  // línea de tiempo de una parte: sus eventos con el tiempo absoluto (en tiempos), siguiendo el orden de compases dado
  function scTimeline(P, partId, order) {
    var bars = scBars(P), part = scPart(P, partId), t = 0, evs = [], bt = [];
    order.forEach(function (bi) {
      var bar = bars[bi], ev = scEv(P, part, bar.b);
      bt.push({ b: bar.b, t: t, beats: bar.beats });
      if (ev) ev.forEach(function (e, k) {
        if (e.k !== 'r') evs.push({ id: bar.b + '.' + k, bar: bar.b, t: t + e.t, d: e.d, midi: e.midi == null ? null : e.midi + (part.tr || 0), ch: e.ch, tie: e.tie, dyn: e.dyn });
      });
      t += bar.beats;
    });
    evs.total = t; evs.bt = bt;
    return evs;
  }
  // une las notas ligadas en una sola; en la parte de acordes, cada acorde dura hasta el siguiente
  function scFinish(evs, isCh) {
    var out = [], i, j, e, nx, cs;
    if (isCh) {
      cs = evs.filter(function (x) { return x.ch; });
      cs.forEach(function (c, n) { c.d = (n + 1 < cs.length ? cs[n + 1].t : evs.total) - c.t; });
      cs.total = evs.total; cs.bt = evs.bt; return cs;
    }
    for (i = 0; i < evs.length; i++) {
      e = evs[i]; if (e.skip) continue;
      out.push(e); j = i;
      while (evs[j].tie) { nx = evs[j + 1]; if (!nx || nx.midi !== evs[j].midi) break; e.d += nx.d; nx.skip = true; j++; }
    }
    out.total = evs.total; out.bt = evs.bt; return out;
  }
  function scOrder(P, S) {
    var bars = scBars(P), i0 = 0, i1 = bars.length - 1, sc;
    if (S.sec !== 'all') { sc = scSecs(P).filter(function (x) { return x.k === S.sec; })[0]; if (sc) { i0 = sc.i0; i1 = sc.i1; } }
    return scUnroll(bars, i0, i1);
  }

  /* sonidos: una voz suave (violín, flauta o sax) y un colchón para los acordes */
  function scVoice(m, t, dur, vol, kind) {
    var ac = actx, f = 440 * Math.pow(2, (m - 69) / 12), g = ac.createGain(), lp = ac.createBiquadFilter(), o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain();
    var end = t + Math.max(dur, 0.15), a = 0.16 * vol * (kind === 'vl' ? 0.8 : 1), at = kind === 'vl' ? 0.06 : 0.03;
    o.type = kind === 'vl' ? 'sawtooth' : kind === 'sx' ? 'square' : 'triangle'; o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.value = Math.min(6000, f * (kind === 'fl' ? 4 : 3));
    lfo.frequency.value = 5.2; lg.gain.value = f * 0.006; lfo.connect(lg); lg.connect(o.frequency);
    o.connect(lp); lp.connect(g); g.connect(master);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + at); g.gain.setValueAtTime(a * 0.85, Math.max(t + at + 0.01, end - 0.1)); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.06);
    o.start(t); lfo.start(t); o.stop(end + 0.1); lfo.stop(end + 0.1);
  }
  function scPad(mids, t, dur, vol) {
    var ac = actx;
    mids.forEach(function (m, i) {
      var f = 440 * Math.pow(2, (m - 69) / 12), o = ac.createOscillator(), g = ac.createGain(), a = (i === 0 ? 0.11 : 0.06) * vol;
      o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(master);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.12); g.gain.setValueAtTime(a, Math.max(t + 0.13, t + dur - 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }
  function scMaster(ac) { if (!master) { master = ac.createGain(); master.gain.value = 1; master.connect(ac.destination); } }

  /* piano de balada (de cola, cálido, con reverb de salón): se sintetiza en el aparato, sin archivos ni costo.
     Cada nota se arma parcial por parcial, como una cuerda real: los armónicos se desafinan un poco hacia arriba (inarmonicidad),
     los agudos se apagan antes que los graves, el martillo (de fieltro) golpea a 1/9 de la cuerda y cada toque sale un poco distinto */
  function scAcc() { var v = 'pad'; try { v = localStorage.getItem('c_scacc') || 'pad'; } catch (e) {} return v === 'mix' || v === 'pno' ? v : 'pad'; }
  function scPnBus(ac) {
    if (master._pn) return master._pn;
    var bus = ac.createGain(), dry = ac.createGain(), send = ac.createGain(), cv = ac.createConvolver(), ir, len, ch, d, i, k, y, c;
    if (!ac._pnir) {
      len = Math.floor(ac.sampleRate * 2.6); ir = ac.createBuffer(2, len, ac.sampleRate);
      for (ch = 0; ch < 2; ch++) { d = ir.getChannelData(ch); y = 0; for (i = 0; i < len; i++) { k = i / len; c = 0.55 * Math.pow(1 - k, 1.6) + 0.04; y += ((Math.random() * 2 - 1) - y) * c; d[i] = y * Math.pow(1 - k, 2.6) * Math.min(1, i / (ac.sampleRate * 0.012)); } }   // cola de salón oscura: los agudos mueren primero
      ac._pnir = ir;
    }
    cv.buffer = ac._pnir; dry.gain.value = 1; send.gain.value = 0.3;
    bus.connect(dry); dry.connect(master); bus.connect(send); send.connect(cv); cv.connect(master);
    return (master._pn = bus);
  }
  function scPnNote(m, t, dur, vel) {
    var ac = actx, bus = scPnBus(ac), f = 440 * Math.pow(2, (m - 69) / 12), reg = Math.max(0, Math.min(1, (m - 28) / 60)), mine = master;
    var tau = 14 * Math.exp(-reg * 1.7) + 1.4, end = t + Math.max(dur, 0.6), B = Math.min(0.02, 0.00007 * Math.pow(f / 110, 2));
    var nmax = f < 160 ? 12 : f < 330 ? 9 : f < 700 ? 7 : f < 1400 ? 5 : 3, rel = ac.createGain(), lp = ac.createBiquadFilter(), n, fn, a, g, o, T, tail, p, pk = 0.24 * vel * (1.2 - reg * 0.5);
    lp.type = 'lowpass'; lp.Q.value = 0.2;
    lp.frequency.setValueAtTime(Math.min(7000, f * (2.2 + vel * 7)), t); lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.5, 420), t + 1.1);
    rel.gain.setValueAtTime(1, end); rel.gain.exponentialRampToValueAtTime(0.0001, end + 1); lp.connect(rel); rel.connect(bus);
    for (n = 1; n <= nmax; n++) {
      fn = n * f * Math.sqrt(1 + B * n * n); if (fn > 8000) break;
      a = pk * Math.abs(Math.sin(Math.PI * n * 0.111)) / Math.pow(n, 1.05) * Math.exp(-(n - 1) * (0.5 - 0.3 * vel));   // martillo suave: pocos armónicos altos
      if (a < 0.0004) continue;
      T = tau / (1 + 0.75 * (n - 1)); tail = a * 0.0006;
      for (p = 0; p < (n <= 2 ? 2 : 1); p++) {                     // las dos primeras parciales: dos cuerdas casi iguales que laten despacio
        o = ac.createOscillator(); g = ac.createGain(); o.type = 'sine';
        o.frequency.value = fn + (p ? (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.5) : 0);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(a * (p ? 0.7 : 1), t + 0.004 + 0.003 * n);
        g.gain.exponentialRampToValueAtTime(a * (p ? 0.7 : 1) * 0.45, t + 0.4); g.gain.exponentialRampToValueAtTime(Math.max(tail, 0.00005), t + 0.4 + T);
        o.connect(g); g.connect(lp); o.start(t); o.stop(end + 1.05);
      }
    }
    // golpe de fieltro: un soplo grave y breve
    var nb = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.05), ac.sampleRate), nd = nb.getChannelData(0), i, ns = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain();
    for (i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / nd.length, 3);
    ns.buffer = nb; bp.type = 'bandpass'; bp.frequency.value = Math.min(1400, f * 1.8 + 120); bp.Q.value = 0.7; ng.gain.value = 0.1 * vel;
    ns.connect(bp); bp.connect(ng); ng.connect(rel); ns.start(t);
  }
  // un acorde tocado como en una balada, suave: bajo, acorde arriba abierto con un arpegio breve y cada toque un poco distinto; si es largo se vuelve a tocar cada 4 tiempos
  function scPnChord(mids, t, dur, vol, spb) {
    var bass = mids[0], up = mids.slice(1).map(function (m) { return m > 65 ? m - 12 : m; }), hits = Math.max(1, Math.round(dur / (4 * spb) - 0.2)), step = dur / hits, h, i, tt, j = function (x) { return x * (0.85 + Math.random() * 0.3); };
    for (h = 0; h < hits; h++) {
      tt = t + h * step;
      scPnNote(bass, tt, step, j(h ? 0.34 : 0.5) * vol);
      for (i = 0; i < up.length; i++) scPnNote(up[i], tt + 0.025 + i * (0.014 + Math.random() * 0.012), step, j(h ? 0.27 : 0.4) * vol);
    }
  }
  // el sonido de los acordes según la opción elegida: pad, pad + piano, o solo piano
  function scChord(mids, t, dur, vol, spb) {
    var a = scAcc(), mine = master;
    if (a !== 'pno') scPad(mids, t, dur, a === 'mix' ? vol * 0.4 : vol);
    if (a === 'pad') return;
    // el piano se arma poco antes de sonar (así no se crean miles de notas de golpe en el teléfono); si se detiene, ya no se arma
    var wait = (t - actx.currentTime - 2) * 1000;
    if (wait <= 0) scPnChord(mids, t, dur, vol, spb || 0.8);
    else setTimeout(function () { if (master === mine && mine) scPnChord(mids, t, dur, vol, spb || 0.8); }, wait);
  }

  /* dibujo */
  function scW(d) { return 14 + 22 * Math.sqrt(d); }
  function scChordSvg(name, x, y) {
    var m = /^([A-G])([#b]?)(m(?!aj))?([^\/]*)(?:\/([A-G][#b]?))?$/.exec(name), fx = function (s) { return String(s).replace(/b/g, '♭').replace(/#/g, '♯'); };
    if (!m) return '<text x="' + x + '" y="' + y + '" font-size="13.5" font-family="Georgia,serif" stroke="none">' + esc(name) + '</text>';
    return '<text x="' + x + '" y="' + y + '" font-size="13.5" font-family="Georgia,serif" stroke="none">' + m[1] + (m[2] ? fx(m[2]) : '') + (m[3] || '') + (m[4] ? '<tspan font-size="9.5" dy="-5">' + fx(m[4]) + '</tspan>' : '') + (m[5] ? '<tspan dy="' + (m[4] ? 5 : 0) + '">/' + fx(m[5]) + '</tspan>' : '') + '</text>';
  }
  function scRestSvg(r, cx) {
    var g = '';
    if (r === 'w') g = '<rect x="' + (cx - 7) + '" y="40" width="14" height="5"/>';
    else if (r === 'h') g = '<rect x="' + (cx - 7) + '" y="45" width="14" height="5"/>';
    else if (r === 'q') g = '<path fill="none" stroke-width="2.6" d="M' + (cx - 2) + ' 30L' + (cx + 4) + ' 40L' + (cx - 3) + ' 49L' + (cx + 3) + ' 58C' + (cx - 5) + ' 56 ' + (cx - 6) + ' 65 ' + (cx + 1) + ' 67"/>';
    else { g = '<circle cx="' + (cx - 3) + '" cy="44" r="3"/><path fill="none" stroke-width="2.2" d="M' + (cx - 3) + ' 46C' + (cx + 2) + ' 47 ' + (cx + 5) + ' 43 ' + (cx + 6) + ' 38L' + (cx - 2) + ' 64"/>'; if (r === 's') g += '<circle cx="' + (cx - 5) + '" cy="52" r="3"/>'; }
    return '<g transform="translate(0 22)">' + g + '</g>';
  }
  function scMeasures(P, part) {
    var bars = scBars(P), out = [], isCh = part.fmt === 'ch';
    bars.forEach(function (bi) {
      var ev = scEv(P, part, bi.b), prev = out[out.length - 1];
      if (!ev && prev && prev.rest && !prev.re && !bi.sec && !bi.rs && !bi.tsShow && String(prev.vo) === String(bi.vo)) { prev.n++; prev.b2 = bi.b; prev.re = bi.re; return; }
      var M = { b1: bi.b, b2: bi.b, n: 1, rest: !ev, ev: ev || [], beats: bi.beats, sec: bi.sec, rs: bi.rs, re: bi.re, vo: bi.vo, ts: bi.ts, tsShow: bi.tsShow, w0: 0, lead: 8 + (bi.rs ? 12 : 0) };
      out.push(M);
    });
    out.forEach(function (M) {
      if (M.rest) M.w0 = M.lead + (M.n > 1 ? 96 : 56);
      else { M.w0 = M.lead + 10; M.ev.forEach(function (e) { M.w0 += scW(e.d); }); }
      if (M.w0 < 70) M.w0 = 70;
    });
    return out;
  }
  function scStaffRow(P, part, row, first, lastRow, isEnd, W) {
    var key = part.key || 0, hdr = 48 + 11 * Math.abs(key) + 8, g = '', x, i, k, M, f, sum = 0, avail, e, y, cx, up, st, gl = [];
    if (row[0].tsShow) hdr += 26;
    avail = W - hdr - 8;
    row.forEach(function (m, idx) { m.w = m.w0 + (m.tsShow && idx > 0 ? 26 : 0); sum += m.w; });
    f = Math.min(avail / sum, lastRow ? 1.4 : 2.4);
    var xEnd = hdr + sum * f;
    // clave, armadura y compás
    g += '<g transform="translate(0 22)"><path fill="none" stroke-width="2.4" transform="translate(0 10)" d="M18 74C18 80 29 80 29 72L33 22C34 8 44 6 43 16C42 26 24 36 23 48C23 62 42 62 42 52C42 42 28 42 27 51C27 56 35 56 36 52"/></g>';
    x = 48;
    for (i = 0; i < Math.abs(key); i++) { g += '<text x="' + (x + 5) + '" y="' + (92 - ((key < 0 ? SC_KFL : SC_KSH)[i] - 30) * 5 + (key < 0 ? 4 : 0)) + '" font-size="26" text-anchor="middle" dominant-baseline="central" stroke="none">' + (key < 0 ? '♭' : '♯') + '</text>'; x += 11; }
    if (row[0].tsShow) g += '<text x="' + (x + 14) + '" y="71" font-size="27" font-weight="700" text-anchor="middle" font-family="Georgia,serif" stroke="none">' + row[0].ts[0] + '</text><text x="' + (x + 14) + '" y="91" font-size="27" font-weight="700" text-anchor="middle" font-family="Georgia,serif" stroke="none">' + row[0].ts[1] + '</text>';
    if (first && P.tempoTxt) g += '<text x="' + hdr + '" y="14" font-size="12.5" font-weight="700" stroke="none" font-family="Arial,sans-serif">' + esc(P.tempoTxt) + '</text>';
    x = hdr; var prevVo = '';
    for (k = 0; k < row.length; k++) {
      M = row[k]; var x0 = x, w = M.w * f, x1 = x0 + w, lead = M.lead + (M.tsShow && k > 0 ? 26 : 0), cum = lead, vk = M.vo ? M.vo.join('.') : '';
      g += '<rect class="scbg" data-b1="' + M.b1 + '" data-b2="' + M.b2 + '" x="' + x0 + '" y="44" width="' + w + '" height="56" rx="2" stroke="none"/>';
      if (M.tsShow && k > 0) g += '<text x="' + (x0 + 14) + '" y="71" font-size="27" font-weight="700" text-anchor="middle" font-family="Georgia,serif" stroke="none">' + M.ts[0] + '</text><text x="' + (x0 + 14) + '" y="91" font-size="27" font-weight="700" text-anchor="middle" font-family="Georgia,serif" stroke="none">' + M.ts[1] + '</text>';
      if (M.sec && String(M.sec).length === 1) g += '<rect x="' + (x0 + 3) + '" y="4" width="20" height="20" fill="none" stroke-width="1.4"/><text x="' + (x0 + 13) + '" y="19.5" font-size="15" font-weight="700" text-anchor="middle" font-family="Arial,sans-serif" stroke="none">' + esc(M.sec) + '</text>';
      if (M.vo) { g += '<line x1="' + (x0 + 3) + '" y1="28" x2="' + (x1 - 3) + '" y2="28" stroke-width="1.2"/>'; if (vk !== prevVo || k === 0) g += '<line x1="' + (x0 + 3) + '" y1="28" x2="' + (x0 + 3) + '" y2="36" stroke-width="1.2"/><text x="' + (x0 + 8) + '" y="39" font-size="11.5" stroke="none" font-family="Arial,sans-serif">' + vk + '.</text>'; }
      prevVo = vk;
      if (M.sec && !(first && k === 0)) g += '<line x1="' + (x0 + 3.5) + '" y1="52" x2="' + (x0 + 3.5) + '" y2="92" stroke-width="1.2"/>';
      if (M.rs) g += '<line x1="' + (x0 + 2) + '" y1="52" x2="' + (x0 + 2) + '" y2="92" stroke-width="4"/><line x1="' + (x0 + 7.5) + '" y1="52" x2="' + (x0 + 7.5) + '" y2="92" stroke-width="1.2"/><circle cx="' + (x0 + 12.5) + '" cy="67" r="1.9"/><circle cx="' + (x0 + 12.5) + '" cy="77" r="1.9"/>';
      if (M.re) g += '<line x1="' + (x1 - 2) + '" y1="52" x2="' + (x1 - 2) + '" y2="92" stroke-width="4"/><line x1="' + (x1 - 7.5) + '" y1="52" x2="' + (x1 - 7.5) + '" y2="92" stroke-width="1.2"/><circle cx="' + (x1 - 12.5) + '" cy="67" r="1.9"/><circle cx="' + (x1 - 12.5) + '" cy="77" r="1.9"/>';
      else if (isEnd && k === row.length - 1) g += '<line x1="' + (x1 - 7) + '" y1="52" x2="' + (x1 - 7) + '" y2="92" stroke-width="1.2"/><line x1="' + (x1 - 2) + '" y1="52" x2="' + (x1 - 2) + '" y2="92" stroke-width="4"/>';
      else g += '<line x1="' + x1 + '" y1="52" x2="' + x1 + '" y2="92" stroke-width="1.3"/>';
      if (M.rest) {
        if (M.n > 1) g += '<rect x="' + (x0 + lead + 6) + '" y="69" width="' + (w - lead - 12 - 6) + '" height="6" stroke="none"/><line x1="' + (x0 + lead + 6) + '" y1="62" x2="' + (x0 + lead + 6) + '" y2="82" stroke-width="1.6"/><line x1="' + (x1 - 12) + '" y1="62" x2="' + (x1 - 12) + '" y2="82" stroke-width="1.6"/><text x="' + ((x0 + lead + x1) / 2 - 3) + '" y="52" font-size="19" font-weight="700" text-anchor="middle" font-family="Georgia,serif" stroke="none">' + M.n + '</text>';
        else g += scRestSvg('w', (x0 + lead + x1) / 2 - 2);
        x = x1; continue;
      }
      // notas, silencios, barras y rombos del compás
      var pos = [], groups = [], cur = null;
      M.ev.forEach(function (ev, n) {
        var cxn = x0 + (cum + 10) * f; cum += scW(ev.d);
        pos[n] = { cx: cxn, y: ev.k === 'n' ? 92 - (ev.dd - 30) * 5 : 72, up: ev.k === 'n' ? ev.dd < 34 : true };
        if (ev.k === 'n' && (ev.dur === 'e' || ev.dur === 's')) {
          if (cur && Math.floor(cur.beat + 1e-6) === Math.floor(ev.t + 1e-6)) cur.ix.push(n); else { cur = { beat: ev.t, ix: [n] }; groups.push(cur); }
        } else cur = null;
      });
      groups = groups.filter(function (gr) { return gr.ix.length > 1; });
      groups.forEach(function (gr) {
        var far = gr.ix[0], ys = [];
        gr.ix.forEach(function (n) { ys.push(pos[n].y); if (Math.abs(M.ev[n].dd - 34) > Math.abs(M.ev[far].dd - 34)) far = n; });
        gr.up = M.ev[far].dd < 34; gr.yb = gr.up ? Math.min.apply(null, ys) - 30 : Math.max.apply(null, ys) + 30;
        gr.ix.forEach(function (n) { pos[n].up = gr.up; pos[n].yb = gr.yb; pos[n].gr = gr; });
      });
      M.ev.forEach(function (ev, n) {
        var p = pos[n], cxn = p.cx, yy = p.y, id = M.b1 + '.' + n, s = '';
        if (ev.ch) s += scChordSvg(ev.ch, cxn - 8, 47);
        if (ev.k === 'r') { s += scRestSvg(ev.dur, cxn); }
        else if (ev.k === 's') s += '<line x1="' + (cxn - 7) + '" y1="79" x2="' + (cxn + 7) + '" y2="62" stroke-width="2.8"/>';
        else if (ev.k === 'd') s += '<path d="M' + cxn + ' 64.5L' + (cxn + 6.5) + ' 72L' + cxn + ' 79.5L' + (cxn - 6.5) + ' 72Z" fill="none" stroke-width="2"/>';
        else {
          var hollow = ev.dur === 'w' || ev.dur === 'h', sx = p.up ? cxn + 5.8 : cxn - 5.8, ey = p.yb != null ? p.yb : (p.up ? yy - 30 : yy + 30), dirs = p.up ? 1 : -1;
          for (var sl = 102; sl <= 150 && yy >= sl - 2.5; sl += 10) s += '<line x1="' + (cxn - 11) + '" y1="' + sl + '" x2="' + (cxn + 11) + '" y2="' + sl + '"/>';
          for (var su = 42; su >= 0 && yy <= su + 2.5; su -= 10) s += '<line x1="' + (cxn - 11) + '" y1="' + su + '" x2="' + (cxn + 11) + '" y2="' + su + '"/>';
          if (ev.acc) s += '<text x="' + (cxn - 17) + '" y="' + (ev.acc === 'b' ? yy + 3 : yy - 1) + '" font-size="24" text-anchor="middle" dominant-baseline="central" stroke="none">' + (ev.acc === '#' ? '♯' : ev.acc === 'b' ? '♭' : '♮') + '</text>';
          s += '<ellipse cx="' + cxn + '" cy="' + yy + '" rx="' + (ev.dur === 'w' ? 7.6 : 6.4) + '" ry="4.7" transform="rotate(-20 ' + cxn + ' ' + yy + ')" fill="' + (hollow ? 'none' : 'currentColor') + '" stroke-width="1.8"/>';
          if (ev.dur !== 'w') {
            s += '<line x1="' + sx + '" y1="' + yy + '" x2="' + sx + '" y2="' + ey + '" stroke-width="1.6"/>';
            if (!p.gr && (ev.dur === 'e' || ev.dur === 's')) { var nf = ev.dur === 's' ? 2 : 1, q; for (q = 0; q < nf; q++) { var fy = ey + dirs * q * 7; s += '<path fill="none" stroke-width="2" d="M' + sx + ' ' + fy + 'C' + (sx + 1) + ' ' + (fy + dirs * 7) + ' ' + (sx + 11) + ' ' + (fy + dirs * 10) + ' ' + (sx + 9) + ' ' + (fy + dirs * 22) + '"/>'; } }
          }
          if (ev.dot) s += '<circle cx="' + (cxn + 12) + '" cy="' + (Math.round((92 - yy) / 5) % 2 === 0 ? yy - 5 : yy) + '" r="2"/>';
          if (ev.fer) s += '<path fill="none" stroke-width="1.8" d="M' + (cxn - 9) + ' ' + (Math.min(yy - 10, 42)) + 'Q' + cxn + ' ' + ((Math.min(yy - 10, 42) - 16)) + ' ' + (cxn + 9) + ' ' + (Math.min(yy - 10, 42)) + '"/><circle cx="' + cxn + '" cy="' + ((Math.min(yy - 10, 42) - 4)) + '" r="1.8"/>';
          if (ev.dyn) s += '<text x="' + (cxn - 7) + '" y="113" font-size="15" font-style="italic" font-weight="700" font-family="Georgia,serif" stroke="none">' + esc(ev.dyn) + '</text>';
          var nx = M.ev[n + 1];
          if (ev.tie && nx && nx.k === 'n' && nx.dd === ev.dd) { var nxc = pos[n + 1].cx, sg = p.up ? 1 : -1; s += '<path fill="none" stroke-width="1.6" d="M' + cxn + ' ' + (yy + sg * 9) + 'Q' + ((cxn + nxc) / 2) + ' ' + (yy + sg * 21) + ' ' + nxc + ' ' + (yy + sg * 9) + '"/>'; }
        }
        g += '<g class="sce" data-e="' + id + '">' + s + '</g>';
      });
      groups.forEach(function (gr) {
        var a = pos[gr.ix[0]], z = pos[gr.ix[gr.ix.length - 1]], sd = gr.up ? 1 : -1, xa = gr.up ? a.cx + 5.8 : a.cx - 5.8, xz = gr.up ? z.cx + 5.8 : z.cx - 5.8;
        g += '<polygon stroke="none" points="' + xa + ',' + gr.yb + ' ' + (xz + 1) + ',' + gr.yb + ' ' + (xz + 1) + ',' + (gr.yb + 4 * sd) + ' ' + xa + ',' + (gr.yb + 4 * sd) + '"/>';
        gr.ix.forEach(function (n, j) {
          if (M.ev[n].dur !== 's') return;
          var nxn = gr.ix[j + 1], pvn = gr.ix[j - 1], sxn = gr.up ? pos[n].cx + 5.8 : pos[n].cx - 5.8, yb2 = gr.yb + 7 * sd, xa2, xb2;
          if (nxn != null && M.ev[nxn].dur === 's') { xa2 = sxn; xb2 = gr.up ? pos[nxn].cx + 5.8 : pos[nxn].cx - 5.8; }
          else if (pvn != null && M.ev[pvn].dur === 's') return;
          else if (pvn != null) { xa2 = sxn - 9; xb2 = sxn; }
          else { xa2 = sxn; xb2 = sxn + 9; }
          g += '<polygon stroke="none" points="' + xa2 + ',' + yb2 + ' ' + (xb2 + 1) + ',' + yb2 + ' ' + (xb2 + 1) + ',' + (yb2 + 3.5 * sd) + ' ' + xa2 + ',' + (yb2 + 3.5 * sd) + '"/>';
        });
      });
      x = x1;
    }
    var lines = '<line x1="6" y1="52" x2="6" y2="92" stroke-width="1.3"/>';
    for (i = 0; i < 5; i++) lines += '<line x1="6" y1="' + (52 + i * 10) + '" x2="' + xEnd + '" y2="' + (52 + i * 10) + '" stroke-width="1.1"/>';
    return '<svg class="scsys" viewBox="0 0 ' + W + ' 122" role="img" aria-label="Pentagrama"><g stroke="currentColor" fill="currentColor" stroke-width="1.4">' + lines + g + '</g></svg>';
  }
  function scWidth() { return window.innerWidth >= 700 ? 620 : SC_W; }   // en tableta y computadora caben más compases por renglón y la partitura no se ve gigante
  function scBpr() { var v = 0; try { v = parseInt(localStorage.getItem('c_scbpr') || '0', 10) || 0; } catch (e) {} return v >= 2 && v <= 5 ? v : 0; }
  function scScoreHtml(P, part) {
    var ms = scMeasures(P, part), rows = [], cur = [], sum = 0, hdr, avail, out = '', i, W = scWidth(), N = scBpr(), kw = 48 + 11 * Math.abs(part.key || 0) + 8;
    if (N) {   // el usuario eligió cuántos compases por renglón: se agrupan así y la hoja se ensancha lo necesario para que quepan
      ms.forEach(function (M, idx) { if (cur.length >= N) { rows.push(cur); cur = []; } cur.push(M); });
      if (cur.length) rows.push(cur);
      W = 380;
      rows.forEach(function (r) { var need = kw + (r[0].tsShow ? 26 : 0) + 8; r.forEach(function (M, k) { need += M.w0 + (k && M.tsShow ? 26 : 0); }); if (need + 8 > W) W = need + 8; });
      W = Math.ceil(W);
    } else {
      ms.forEach(function (M, idx) {
        hdr = kw + ((cur[0] ? cur[0].tsShow : M.tsShow) ? 26 : 0); avail = W - hdr - 8;
        var w = M.w0 + (M.tsShow && cur.length ? 26 : 0);
        if (cur.length && sum + w > avail) { rows.push(cur); cur = []; sum = 0; w = M.w0; }
        cur.push(M); sum += w;
      });
      if (cur.length) rows.push(cur);
    }
    rows.forEach(function (r, n) { out += scStaffRow(P, part, r, n === 0, n === rows.length - 1, n === rows.length - 1, W); });
    return out;
  }

  /* pantalla y acciones */
  function scState(s) {
    var P = s.partitura, S = state.sc, def;
    if (!S || S.id !== s.id) {
      def = VI ? (state.inst === 'flauta' ? 'fl' : state.inst === 'soprano' ? 'sx' : 'vl') : (G0 === 'piano' || G0 === 'guitarra' || G0 === 'bajo' ? 'ac' : 'vl');
      if (!scPart(P, def) || scPart(P, def).id !== def) def = P.parts[0].id;
      S = state.sc = { id: s.id, part: def, sec: 'all', mode: 'auto', tempo: P.tempo || 60, back: true, tap: 0, tapList: null, playing: false, run: null };
    }
    return S;
  }
  function viewScore(id) {
    var s = scDoc(id);
    if (!s) return '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Himnario</button><span class="barr"></span></div></div><div class="wrap song"><h1>Partitura</h1><p class="sub">Este canto no trae partitura.</p></div>';
    var P = s.partitura, S = scState(s), part = scPart(P, S.part), secs = scSecs(P), h, chip = function (on, act, txt) { return '<button class="chip' + (on ? ' on' : '') + '" data-sc="' + act + '">' + txt + '</button>'; };
    h = '<div class="bar"><div class="wrap"><button class="back" data-go="c/' + s.id + '">← ' + esc(s.titulo) + '</button><span class="barr"></span></div></div>';
    h += '<div class="wrap song scwrap"><div class="eyebrow">Partitura</div><h1>' + esc(s.titulo) + '</h1><p class="sub">' + esc(P.sub || '') + '</p>';
    h += '<div class="lbl">Parte</div><div class="scctl">' + P.parts.map(function (p) { return chip(p.id === S.part, 'part:' + p.id, esc(p.n)); }).join('') + '</div>';
    if (part.note) h += '<p class="mut scnote">' + esc(part.note) + '</p>';
    h += '<div class="lbl">Qué tocar</div><div class="scctl">' + chip(S.sec === 'all', 'sec:all', 'Todo') + secs.map(function (x) { return chip(S.sec === x.k, 'sec:' + x.k, esc(x.k)); }).join('') + '</div>';
    h += '<div class="lbl">Compases por renglón</div><div class="scctl">' + chip(!scBpr(), 'bpr:0', 'Automático') + [3, 4, 5].map(function (n) { return chip(scBpr() === n, 'bpr:' + n, String(n)); }).join('') + '</div>';
    if (S.part === 'ac' || S.back) h += '<div class="lbl">Sonido de los acordes</div><div class="scctl">' + chip(scAcc() === 'pad', 'acc:pad', 'Pad') + chip(scAcc() === 'mix', 'acc:mix', 'Pad + piano') + chip(scAcc() === 'pno', 'acc:pno', 'Piano') + '</div>';
    h += '<div class="lbl">Cómo</div><div class="scctl">' + chip(S.mode === 'auto', 'mode:auto', 'La app la toca') + chip(S.mode === 'tap', 'mode:tap', 'Yo la toco, nota por nota') + '</div>';
    h += '<div class="scctl"><button class="chip" data-sc="tempo:-5" aria-label="Más lento">−</button><span class="scbpm">♩ = ' + S.tempo + '</span><button class="chip" data-sc="tempo:5" aria-label="Más rápido">+</button>' + (S.part === 'ac' ? '' : chip(S.back, 'back', 'Con acordes de fondo')) + '</div>';
    if (S.mode === 'auto') h += '<div class="scact"><button class="btn" id="scgo" data-sc="go">' + (S.playing ? '■ Detener' : '▶ Escuchar') + '</button></div>';
    else h += '<div class="scact"><button class="btn" id="sctap" data-sc="tap">Tocar la siguiente nota</button><button class="chip" data-sc="reset">Empezar de nuevo</button><span class="mut" id="sctapn"></span></div><p class="mut scnote">Cada toque suena la siguiente nota, y tú marcas el ritmo. También sirve la barra espaciadora. Los silencios se saltan solos.</p>';
    h += '<div class="scscore">' + scScoreHtml(P, part) + '</div>';
    if (P.credit) h += '<p class="mut scnote">' + esc(P.credit) + '</p>';
    return h + '</div>';
  }
  function scMark(id, bar, scroll) {
    var S = state.sc, i, l, el;
    l = document.querySelectorAll('.sce.on, .sce.nx'); for (i = 0; i < l.length; i++) l[i].classList.remove('on', 'nx');
    if (id) { el = document.querySelector('.sce[data-e="' + id + '"]'); if (el) el.classList.add('on'); }
    if (S && S.nxId) { el = document.querySelector('.sce[data-e="' + S.nxId + '"]'); if (el) el.classList.add('nx'); }
    l = document.querySelectorAll('.scbg'); var hit = null;
    for (i = 0; i < l.length; i++) { var on = !!bar && +l[i].getAttribute('data-b1') <= bar && bar <= +l[i].getAttribute('data-b2'); l[i].classList.toggle('on', on); if (on) hit = l[i]; }
    if (scroll && (hit || el)) { var t = (hit || el).getBoundingClientRect(); if (t.top < 90 || t.bottom > window.innerHeight - 70) (hit || el).scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  function scUi() {
    var S = state.sc, b = document.getElementById('scgo'), n = document.getElementById('sctapn');
    if (b) b.textContent = S && S.playing ? '■ Detener' : '▶ Escuchar';
    if (n && S) n.textContent = S.tapList ? (S.tap >= S.tapList.length ? 'Fin · toca otra vez para repetir' : 'Notas tocadas: ' + S.tap + ' de ' + S.tapList.length) : '';
  }
  function scStopRun() {
    var S = state.sc;
    if (S && S.run && S.run.raf) cancelAnimationFrame(S.run.raf);
    if (S) { S.run = null; S.playing = false; }
    if (document.querySelector('.scbg.on, .sce.on')) scMark('', 0);
  }
  function scStop() { if (state.sc && (state.sc.playing || state.sc.run)) { scStopRun(); stopAudio(); } }
  function scPlay() {
    var S = state.sc, s = state.byId[S.id], P = s.partitura, ac = audio(); if (!ac) return;
    scStopRun(); stopAudio();
    var order = scOrder(P, S), isCh = S.part === 'ac', mel = scFinish(scTimeline(P, S.part, order), isCh), back = S.back && !isCh ? scFinish(scTimeline(P, 'ac', order), true) : [];
    var skip = 0, bt = mel.bt;
    if (!back.length && mel.length) { bt.forEach(function (x) { if (x.t <= mel[0].t + 1e-6) skip = x.t; }); }   // sin acordes de fondo no se espera en silencio: empieza en el compás de la primera nota
    if (!mel.length && !back.length) return;
    scMaster(ac);
    var spb = 60 / S.tempo, T = ac.currentTime + 0.15, vol = 0.78, part = S.part;
    mel.forEach(function (e) {
      var at = T + (e.t - skip) * spb;
      if (isCh) { var cm = scChordMidi(e.ch); if (cm) scChord(cm, at, Math.max(0.4, e.d * spb), 1, spb); return; }
      if (e.dyn && SC_VOL[e.dyn]) vol = SC_VOL[e.dyn];
      if (e.midi != null) scVoice(e.midi, at, e.d * spb * 0.96, vol, part);
    });
    back.forEach(function (e) { var cm = scChordMidi(e.ch); if (cm) scChord(cm, T + (e.t - skip) * spb, Math.max(0.4, e.d * spb), 0.8, spb); });
    S.run = { T: T, spb: spb, mel: mel, bt: bt, skip: skip, mi: 0, bi: 0, end: T + (mel.total - skip) * spb + 0.8, raf: 0, last: '' };
    S.playing = true; scUi();
    var tick = function () {
      var R = state.sc && state.sc.run; if (!R) return;
      var now = (actx.currentTime - R.T) / R.spb + R.skip, bar = 0, on = '', e;
      if (now >= R.skip) {
        while (R.mi + 1 < R.mel.length && R.mel[R.mi + 1].t <= now) R.mi++;
        e = R.mel[R.mi]; if (e && now >= e.t && now < e.t + e.d) on = e.id;
        while (R.bi + 1 < R.bt.length && R.bt[R.bi + 1].t <= now) R.bi++;
        bar = R.bt[R.bi] ? R.bt[R.bi].b : 0;
        if (on + '|' + bar !== R.last) { R.last = on + '|' + bar; scMark(on, bar, true); }
      }
      if (actx.currentTime > R.end) { scStopRun(); scUi(); return; }
      R.raf = requestAnimationFrame(tick);
    };
    S.run.raf = requestAnimationFrame(tick);
  }
  // modo «yo la toco»: cada toque suena la nota (o el acorde) que sigue
  function scTap() {
    var S = state.sc, s = state.byId[S.id], P = s.partitura, ac = audio(); if (!ac) return;
    var isCh = S.part === 'ac', spb = 60 / S.tempo, e, cm;
    if (!S.tapList) {
      var order = scOrder(P, S), mel = scFinish(scTimeline(P, S.part, order), isCh);
      S.tapList = mel.filter(function (x) { return isCh ? !!x.ch : x.midi != null; });
      S.tapBack = S.back && !isCh ? scFinish(scTimeline(P, 'ac', order), true) : []; S.tap = 0; S.tapChord = -1;
    }
    if (!S.tapList.length) { var n0 = document.getElementById('sctapn'); if (n0) n0.textContent = 'Esta parte no tiene notas aquí.'; return; }
    if (S.tap >= S.tapList.length) { S.tap = 0; S.tapChord = -1; }
    scMaster(ac); e = S.tapList[S.tap++];
    if (isCh) { cm = scChordMidi(e.ch); if (cm) scChord(cm, ac.currentTime + 0.02, Math.max(1.2, e.d * spb), 1, spb); }
    else {
      scVoice(e.midi, ac.currentTime + 0.02, Math.max(0.6, e.d * spb), SC_VOL[e.dyn] || 0.78, S.part);
      var bi = -1; S.tapBack.forEach(function (c, i) { if (c.t <= e.t + 1e-6) bi = i; });
      if (bi >= 0 && bi !== S.tapChord) { S.tapChord = bi; cm = scChordMidi(S.tapBack[bi].ch); if (cm) scChord(cm, ac.currentTime + 0.02, Math.max(2, S.tapBack[bi].d * spb), 0.8, spb); }
    }
    S.nxId = S.tap < S.tapList.length ? S.tapList[S.tap].id : '';
    scMark(e.id, e.bar, true); scUi();
  }
  function scAct(a) {
    var p = a.split(':'), act = p[0], v = p[1], S = state.sc; if (!S || !state.byId[S.id]) return;
    if (act === 'go') { if (S.playing) { scStopRun(); stopAudio(); scUi(); } else scPlay(); return; }
    if (act === 'tap') { scTap(); return; }
    if (act === 'reset') { S.tap = 0; S.tapList = null; S.nxId = ''; S.tapChord = -1; scMark('', 0); scUi(); return; }
    scStopRun(); stopAudio();
    if (act === 'part') S.part = v;
    else if (act === 'sec') S.sec = v;
    else if (act === 'mode') S.mode = v;
    else if (act === 'tempo') S.tempo = Math.max(30, Math.min(140, S.tempo + (+v)));
    else if (act === 'back') S.back = !S.back;
    else if (act === 'acc') { try { if (v === 'pad') localStorage.removeItem('c_scacc'); else localStorage.setItem('c_scacc', v); } catch (e) {} }
    else if (act === 'bpr') { try { if (+v) localStorage.setItem('c_scbpr', v); else localStorage.removeItem('c_scbpr'); } catch (e) {} }
    S.tapList = null; S.tap = 0; S.nxId = '';
    keepScroll(render);
  }

  function bind(r) {
    var q = $('#q'); if (q) q.addEventListener('input', function () { state.q = q.value; refreshList(); });
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-sc],[data-go],[data-filter],[data-kf],[data-kq],[data-cinst],[data-act],[data-mv],[data-rm],[data-rk],[data-rmode],[data-ck],[data-play],[data-ckapply],[data-ptab],[data-pr],[data-help],[data-add],[data-pk],[data-cintatab],[data-cs],[data-cp],[data-entk],[data-entm],[data-entd],[data-chord],[data-vstyle],[data-vplay],[data-seq],[data-pseq],[data-adj],[data-sw],[data-note],[data-vz],[data-vzs],[data-pjump],[data-mt],[data-mtb],[data-vl],[data-unstar],[data-inst],[data-vox],[data-vf],[data-vfall],[data-dr],[data-dlr],[data-ln]') : null;
    if (!el) return;
    var r = route(), a;
    if ((a = el.getAttribute('data-ln'))) { learnAct(a); return; }
    if ((a = el.getAttribute('data-sc'))) { scAct(a); return; }
    if ((a = el.getAttribute('data-dlr'))) { if (state.pres) { state.pres.pi = state.pres.pi === +a ? -1 : +a; keepScroll(render); } return; }
    if ((a = el.getAttribute('data-dr'))) { drumAct(a, +el.getAttribute('data-i'), el.getAttribute('data-v') || '', Number(r.id)); return; }
    if ((a = el.getAttribute('data-unstar'))) { var uid = Number(a); keepScroll(function () { state.list = state.list.filter(function (x) { return x !== uid; }); delete state.sec[uid]; delete state.semis[uid]; delete state.inotes[uid]; save(); }); toast('Quitado de la lista'); return; }
    if ((a = el.getAttribute('data-vl'))) { if (r.name !== 'c') state.origin = location.hash || '#/'; state.vlist = state.vcur || []; go('/c/' + a + '/v'); return; }
    if ((a = el.getAttribute('data-inst'))) { setInst(a); return; }
    if ((a = el.getAttribute('data-vf'))) { state.vfix.n[a] = !isPerfectFix(a); LS.set('vfix', state.vfix); keepScroll(render); return; }
    if ((a = el.getAttribute('data-vfall'))) { var nv = !state.vfix.all[a]; state.vfix.all[a] = nv; Object.keys(state.vfix.n).forEach(function (k) { if (k.split(':')[0] === a) delete state.vfix.n[k]; }); LS.set('vfix', state.vfix); keepScroll(render); return; }
    if ((a = el.getAttribute('data-vox'))) { state.vox = +a; LS.set('vox', state.vox); keepScroll(render); return; }
    if ((a = el.getAttribute('data-chord'))) { if (VI) return; state.cs = { name: a, style: el.getAttribute('data-vs') || state.vstyle, kx: el.getAttribute('data-kx') || '' }; showChord(false); return; }
    if ((a = el.getAttribute('data-cinst'))) { if (state.cs) { state.cs.inst = a; state.cinst = a; LS.set('cinst', a); showChord(true); } return; }
    if ((a = el.getAttribute('data-vstyle'))) { if (state.cs) { state.cs.style = a; state.vstyle = a; save(); showChord(true); } return; }
    if (el.hasAttribute('data-vplay')) {
      var cc = state.cs && parseChord(state.cs.name);
      if (cc) { var kp = state.cs.kx ? state.cs.kx.split(':') : null, ci = state.cs.inst || chInstDef(), cm = chInstMidis(cc, ci, state.cs.style, kp ? { idx: +kp[0], minor: kp[1] === '1' } : null); if (ci === 'tenor' || ci === 'trompeta') playChordSeq(cm.map(function (x) { return [x]; }), 0.55); else playChordSeq([cm], 2.4); }
      return;
    }
    if ((a = el.getAttribute('data-seq'))) {
      var sk = (el.getAttribute('data-kx') || '').split(':'), kk = sk.length > 1 ? { idx: +sk[0], minor: sk[1] === '1' } : null;
      // las progresiones de un acorde por compás suenan 4 tiempos cada acorde, al tempo de adoración (50 a 100 BPM; si no, 70)
      var bt = +el.getAttribute('data-beats') || 0, bpm0 = state.metro && state.metro.bpm >= 50 && state.metro.bpm <= 100 ? state.metro.bpm : 70;
      playChordSeq(a.split('|').map(function (n) { var p = parseChord(n); return p ? midisOf(voicing(p, 'basic', kk)) : []; }), bt ? bt * 60 / bpm0 : 1.5);
      return;
    }
    if ((a = el.getAttribute('data-pseq'))) {
      var pp = a.split(':'), g = state.pg[+pp[0]];
      if (g) playChordSeq(g.ch.map(function (c) { var p = parseChord(c.n); return p ? midisOf(voicing(p, pp[1], c.k)) : []; }), 1.6);
      return;
    }
    if ((a = el.getAttribute('data-adj'))) { var ap = a.split(':'); var sb2 = $('.sheet-bg'); if (sb2) sb2.remove(); keepScroll(function () { setShift(+ap[0], +ap[1]); save(); }); return; }
    if ((a = el.getAttribute('data-sw'))) {
      var sid = Number(a); keepScroll(function () { state.sec[sid] = nextSec(secOf(sid)); save(); });
      return;
    }
    if ((a = el.getAttribute('data-vz'))) {
      var vp = a.split(':'), vid = Number(r.id), vs = state.byId[vid];
      if (!vs) return;
      var vv = state.voz[vid] || (state.voz[vid] = {});
      if (vp[0] === 'save') { vv[vp[1]] = shiftOf(vid); save(); keepScroll(function () {}); showVoz(vid, true); }
      else if (vv[vp[1]] != null) { setShift(vid, vv[vp[1]]); save(); var sb0 = $('.sheet-bg'); if (sb0) sb0.remove(); keepScroll(function () {}); }
      return;
    }
    if ((a = el.getAttribute('data-vzs'))) { var zid = Number(r.id); setShift(zid, +a); save(); keepScroll(function () {}); showVoz(zid, true); return; }
    if ((a = el.getAttribute('data-pjump'))) { var sb1 = $('.sheet-bg'); if (sb1) sb1.remove(); goReplace('/c/' + a + (state.pres ? (state.pres.vl ? '/v' : '/l') : '')); return; }
    if ((a = el.getAttribute('data-mt'))) { doMt(a, r.name === 'c' ? Number(r.id) : 0); return; }
    if ((a = el.getAttribute('data-mtb'))) { state.metro.beats = +a; mt.beat = 0; save(); keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-note'))) {
      var nid = Number(a), nv = prompt('Nota para «' + (state.byId[nid] ? state.byId[nid].titulo : '') + '» (por ejemplo: solo coro, solo puente):', state.inotes[nid] || '');
      if (nv !== null) keepScroll(function () { if (nv.trim()) state.inotes[nid] = nv.trim(); else delete state.inotes[nid]; save(); });
      return;
    }
    if ((a = el.getAttribute('data-go'))) {
      if (r.name === 'inicio') state.homeY = window.scrollY;
      if (r.name !== 'c' && r.name !== 'partitura') state.origin = location.hash || '#/'; else if (el.closest('.side')) state.origin = '#/';
      go('/' + a); return;
    }
    if ((a = el.getAttribute('data-filter'))) { state.filter = a; refreshList(); return; }
    if (el.hasAttribute('data-kf')) { var kv = el.getAttribute('data-kf'); state.kf = state.kf === kv ? '' : kv; state.kOpen = false; refreshList(); return; }
    if (el.hasAttribute('data-kq')) { var qv = el.getAttribute('data-kq'); state.kq = state.kq === qv ? '' : qv; refreshList(); return; }
    if ((a = el.getAttribute('data-mv'))) {
      var p = a.split(':'), mid = Number(p[0]), dir = parseInt(p[1], 10), sc = secOf(mid);
      var i = state.list.indexOf(mid), j = i + dir;
      while (j >= 0 && j < state.list.length && (!state.byId[state.list[j]] || secOf(state.list[j]) !== sc)) j += dir;   // el vecino de la misma parte
      if (i >= 0 && j >= 0 && j < state.list.length) { var t = state.list[i]; state.list[i] = state.list[j]; state.list[j] = t; save(); keepScroll(function () {}); } return;
    }
    if ((a = el.getAttribute('data-rm'))) { state.list = state.list.filter(function (x) { return x !== Number(a); }); delete state.sec[Number(a)]; delete state.semis[Number(a)]; save(); keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-ptab'))) { state.panel = a; state.lastTab = a; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-pk'))) { state.pk = +a; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-pr'))) { pracAct(a); return; }
    if ((a = el.getAttribute('data-help'))) { sheetHelp(a); return; }
    if ((a = el.getAttribute('data-add'))) { sheetAddSong(a); return; }
    if ((a = el.getAttribute('data-entk'))) { state.entK = { idx: +a, minor: !!(state.entK && state.entK.minor) }; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-entm'))) { state.entK = { idx: state.entK ? state.entK.idx : -1, minor: a === 'minor' }; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-entd'))) { state.entDir = a; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-cintatab'))) { state.cinta = a; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-cs'))) { state.cEsc = +a; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-cp'))) { state.cNew = +a; keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-rk'))) { state.res.idx = +a; save(); keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-rmode'))) { state.res.minor = a === 'minor'; save(); keepScroll(function () {}); return; }
    if ((a = el.getAttribute('data-ck'))) { state.ck = { k: +a.slice(1), minor: a.charAt(0) === 'm' }; save(); keepScroll(function () {}); return; }
    if (el.hasAttribute('data-play')) { playSeq(+el.getAttribute('data-root'), el.getAttribute('data-play').split(',').map(Number)); return; }
    if (el.hasAttribute('data-ckapply')) {
      var fk = state.from ? songKeyPos(state.from) : null;
      if (fk) {
        var tIdx = fk.minor ? ckMinIdx(state.ck.k) : ckMajIdx(state.ck.k), bk = parseKey(fk.s.tonos && fk.s.tonos[0]);
        var sh = (tIdx - bk.idx + 120) % 12; if (sh > 6) sh -= 12;
        setShift(fk.s.id, sh);
        save(); go('/c/' + fk.s.id + (route().lst || (route().name !== 'c' && state.list.indexOf(fk.s.id) >= 0) ? '/l' : ''));
      }
      return;
    }
    doAct(el.getAttribute('data-act'), r.id);
  });
  document.addEventListener('keydown', function (e) {
    var t = e.target, tag = (t && t.tagName) || '', typing = tag === 'INPUT' || tag === 'TEXTAREA';
    if (e.key === 'Enter' && t && t.id === 'pw') { e.preventDefault(); doAct('unlock'); return; }
    if (e.key === 'Escape') {
      var sh = $('.sheet-bg'); if (sh) { sh.remove(); return; }
      if (state.panel) { doAct('panel-close'); return; }
      if (state.cinta) { doAct('cinta-close'); return; }
      if (state.stage || state.pres) { doAct('salir-escenario', route().id); return; }
      if (typing && t.blur) t.blur();
      return;
    }
    if (e.key === '/' && !typing) { if (state.pres) { e.preventDefault(); sheetJump(); return; } var q = $('#q'); if (q) { e.preventDefault(); q.focus(); q.select(); } return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    var r = route(), k = e.key;
    if (r.name === 'partitura' && k === ' ' && !typing && !(t && t.closest && t.closest('button'))) { e.preventDefault(); if (state.sc && state.sc.mode === 'tap') scAct('tap'); else if (state.sc) scAct('go'); return; }
    if (state.pres && !$('.sheet-bg')) {
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); presKey(1); return; }
      if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); presKey(-1); return; }
    }
    if (k === 'm' || k === 'M') { if (r.name === 'c' && state.byId[r.id]) { state.panel = 'tempo'; state.lastTab = 'tempo'; keepScroll(function () {}); } else go('/metronomo'); return; }
    if (!VI && G0 === 'voz' && r.name === 'c' && (k === 'r' || k === 'R' || k === 'c' || k === 'C')) return;
    if (k === 'r' || k === 'R') { doAct(r.name === 'c' && state.byId[r.id] ? 'panel-open' : 'recursos', r.id); return; }
    if (k === 'c' || k === 'C') { doAct(r.name === 'c' && state.byId[r.id] ? 'panel-circulo' : 'circulo', r.id); return; }
    if (r.name !== 'c' || !state.byId[r.id]) return;
    if (!VI && G0 === 'bateria' && k !== ']' && k !== '[') return;   // la vista de batería no usa los atajos de tono ni de escenario
    if (!VI && G0 === 'voz' && (k === 'n' || k === 'N')) return;   // con voz no hay acordes que escribir de otra forma
    if (k === '+' || k === '=') { e.preventDefault(); doAct('up', r.id); }
    else if (k === '-' || k === '_' || k === '−') { e.preventDefault(); doAct('down', r.id); }
    else if (k === '0') doAct('reset', r.id);
    else if (k === 'n' || k === 'N') doAct('notas-ciclo', r.id);
    else if (k === 'e' || k === 'E') doAct(state.stage ? 'salir-escenario' : 'escenario', r.id);
    else if (k === 's' || k === 'S') doAct('star', r.id);
    else if (k === 'v' || k === 'V') doAct(state.pres ? 'salir-escenario' : 'escenario', r.id);
    else if (k === ']' || k === '[') {
      if (state.pres) presMove(k === ']' ? 1 : -1);
      else if (r.lst || r.vl) navMove(k === ']' ? 1 : -1);
      else { var nb = neighbor(r.id, k === ']' ? 1 : -1); if (nb) goReplace('/c/' + nb.id); }
    }
  });
  window.addEventListener('hashchange', function () { var r = route(); render(); window.scrollTo(0, r.name === 'inicio' && !isWide() ? (state.homeY || 0) : 0); });
  document.addEventListener('input', function (e) { var t = e.target; if (t && t.id === 'padvol') { PR.vol = (+t.value) / 100; if (padOut && actx) padOut.gain.setTargetAtTime(PR.vol * 0.35, actx.currentTime, 0.05); } });
  document.addEventListener('change', function (e) { var t = e.target; if (t && t.id === 'ldate') { state.ldate = t.value; save(); } });
  document.addEventListener('input', function (e) {
    var t = e.target; if (!t || !t.getAttribute) return;
    var dn = t.getAttribute('data-drn'), dp = t.getAttribute('data-drp');
    if (dn !== null || dp !== null || t.hasAttribute('data-drs') || t.hasAttribute('data-drb')) {
      var rid = Number(route().id), dd = drumRec(rid, true);
      if (dd) {
        if (dn !== null) { if (dd.steps[+dn]) dd.steps[+dn].n = t.value; }
        else if (dp !== null) { if (dd.steps[+dp]) dd.steps[+dp].p = t.value; }
        else if (t.hasAttribute('data-drs')) dd.nota = t.value;
        else dd.bpm = t.value.replace(/\D/g, '').slice(0, 3);
        drumSave();
      }
      return;
    }
    var r = t.getAttribute('data-role');
    if (r) { if (t.value.trim()) state.roles[r] = t.value; else delete state.roles[r]; save(); return; }
    if (t.id === 'mslider') { setBpm(+t.value, true); return; }
    if (t.id === 'pq') { var box = $('#pres-res'); if (box) box.innerHTML = searchHtml(t.value); }
  });
  document.addEventListener('toggle', function (e) { var t = e.target; if (t && t.classList && t.classList.contains('vg') && document.body.classList.contains('pg2')) { fitSong(); return; } if (t && t.getAttribute && t.getAttribute('data-trk')) state.trOpen[t.getAttribute('data-trk')] = t.open; }, true);
  document.addEventListener('keydown', function (e) { var t = e.target; if (t && t.classList && t.classList.contains('ck') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.click(); } });
  var wasWide = isWide(), fitT = 0;
  var wasSc = scWidth();
  // doble página en vivo: deslizar a los lados, tocar las flechas o las teclas
  document.addEventListener('click', function (e) { var t = e.target && e.target.closest ? e.target.closest('[data-pg]') : null; if (t) pgMove(parseInt(t.getAttribute('data-pg'), 10)); else liveTap(e); });
  (function () {
    var sx = 0, sy = 0, on = false;
    document.addEventListener('touchstart', function (e) { var t = e.touches && e.touches[0]; on = !!(t && document.body.classList.contains('pg2') && e.target.closest && e.target.closest('.song') && !e.target.closest('.tools,.panel,.cinta,.presbar')); if (on) { sx = t.clientX; sy = t.clientY; } }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (!on) return; on = false; var t = e.changedTouches && e.changedTouches[0]; if (!t) return;
      var dx = t.clientX - sx, dy = t.clientY - sy; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) pgMove(dx < 0 ? 1 : -1);
    }, { passive: true });
  })();
  // botones de abajo: deslizar hacia arriba los abre, hacia abajo los guarda; al seguir leyendo se guardan solos
  (function () {
    var y0 = 0, x0 = 0, on = false;
    document.addEventListener('touchstart', function (e) { var t = e.touches && e.touches[0]; on = !!(t && e.target.closest && e.target.closest('.tools')); if (on) { y0 = t.clientY; x0 = t.clientX; } }, { passive: true });
    document.addEventListener('touchend', function (e) {
      if (!on) return; on = false; var t = e.changedTouches && e.changedTouches[0]; if (!t) return;
      var dy = t.clientY - y0, dx = t.clientX - x0, cerrada = document.body.classList.contains('barmin') && !state.barOpen;
      if (Math.abs(dy) < 16 || Math.abs(dy) < Math.abs(dx)) return;
      if (dy < 0 && cerrada) barSet(true); else if (dy > 0 && !cerrada) barSet(false);
    }, { passive: true });
    window.addEventListener('scroll', function () { if (state.barOpen && Math.abs(window.scrollY - (state.barY || 0)) > 40) barSet(false); }, { passive: true });
  })();
  window.addEventListener('beforeprint', function () { [].forEach.call(document.querySelectorAll('details.vg'), function (d) { d.open = true; }); });
  window.addEventListener('resize', function () {
    if (state.ui === 'auto') applyTheme();   // al girar la tableta cambia entre interfaz compacta y normal
    var pgNow = pgOn(); if (pgNow !== document.body.classList.contains('pg2')) { render(); return; }
    var w = isWide(); if (w !== wasWide) { wasWide = w; render(); return; }
    var sw = scWidth(); if (sw !== wasSc) { wasSc = sw; if (route().name === 'partitura') { render(); return; } }
    barUi(); clearTimeout(fitT); fitT = setTimeout(fitSong, 120);   // al hacer zoom o girar la pantalla se vuelve a ajustar
  });
  if (window.matchMedia) { try { window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', function () { if (state.theme === 'auto') applyTheme(); }); } catch (e) {} }

  /* ---------- arranque ---------- */
  if (VI) document.documentElement.classList.add('vi');
  loadSongs();
  // el tono guardado solo vale para los cantos de la lista del domingo; lo demás de versiones anteriores se descarta
  (function () { var ch = false; Object.keys(state.semis).forEach(function (k) { if (state.list.indexOf(Number(k)) < 0) { delete state.semis[k]; ch = true; } }); if (ch) save(); })();
  // el instrumento se pregunta la primera vez; la otra versión abre con la misma contraseña, sin pedirla de nuevo
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-pickinst],[data-pickclose]') : null; if (!t) return;
    if (t.hasAttribute('data-pickclose')) { var o = $('.pick'); if (o) o.remove(); return; }
    pickInst(t.getAttribute('data-pickinst'));
  });
  render();
  if (!G0) showChooser(true);
  if (!state.total) { var gp = ''; try { gp = localStorage.getItem('c_gpw') || ''; } catch (e) {} if (gp && hasCrypto() && !(window.CANTOS_PRELOAD)) unlock(gp); } else tryGoto();
  loadPub();
  try { if (sessionStorage.getItem('c_justupd')) { sessionStorage.removeItem('c_justupd'); setTimeout(function () { toast('Lista: ya tienes la v' + APP_VER); }, 700); } } catch (e) {}
  setTimeout(function () { refreshCantos(false); }, 1500);   // la revisión de cantos nuevos espera a que la pantalla ya esté lista
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    var hadCtl = !!navigator.serviceWorker.controller, t0 = Date.now();
    // cuando llega una versión nueva: si la app acaba de abrirse se reinicia sola con lo nuevo; si ya llevas rato usándola, solo avisa
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (!hadCtl) return; if (Date.now() - t0 < 15000) location.reload(); else toast('Hay una versión nueva. Ciérrala y ábrela, o toca «Actualizar la app» en Ajustes'); });
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) { document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); }); }).catch(function () {}); });
  }
})();
