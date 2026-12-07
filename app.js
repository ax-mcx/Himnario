/* Cancionero · Área de alabanza
   Sin servidor y sin cuentas. Los cantos se importan desde un archivo y se guardan solo en este teléfono. */
(function () {
  'use strict';

  /* ---------- versión para vientos: la misma app, con las notas del compendio en lugar de los acordes ---------- */
  var VI = window.APP_MODE === 'vientos', NS = window.APP_NS || '';
  // instrumento: las notas del compendio están escritas para sax alto (Mi♭); w = semitonos del sonido real a lo escrito; off = semitonos desde lo escrito para sax alto
  var VINST = { alto: { n: 'Sax alto', t: 'Mi♭', w: 9, off: 0 }, tenor: { n: 'Sax tenor', t: 'Si♭', w: 2, off: 5 }, soprano: { n: 'Sax soprano', t: 'Si♭', w: 2, off: 5 }, trompeta: { n: 'Trompeta', t: 'Si♭', w: 2, off: 5 }, flauta: { n: 'Flauta', t: 'Do', w: 0, off: 3 }, concierto: { n: 'Concierto', t: 'Do', w: 0, off: 3 } };
  var VINST_ORDER = ['alto', 'tenor', 'soprano', 'trompeta', 'flauta'];
  // instrumento que eligió la persona (compartido por las dos versiones): piano, guitarra y bajo abren los acordes; los vientos abren las notas en su tono
  var INSTR = {
    piano: { n: 'Piano o teclado', d: 'Acordes y cómo tocarlos', g: 'a' }, guitarra: { n: 'Guitarra', d: 'Letra con acordes', g: 'a' }, bajo: { n: 'Bajo', d: 'Letra con acordes', g: 'a' },
    alto: { n: 'Sax alto', d: 'Notas en Mi♭', g: 'v' }, tenor: { n: 'Sax tenor', d: 'Notas en Si♭', g: 'v' }, soprano: { n: 'Sax soprano', d: 'Notas en Si♭', g: 'v' }, trompeta: { n: 'Trompeta', d: 'Notas en Si♭', g: 'v' }, flauta: { n: 'Flauta', d: 'Notas en Do', g: 'v' },
    bateria: { n: 'Batería', d: 'Arma el ritmo de cada parte', g: 'a' }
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
    q: '', filter: 'todos', kf: '',          // kf: filtro por tono ('' = todos; '4m' = Em)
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
  function setSongs(doc) {
    state.rawDoc = doc;
    var arr = (doc && doc.cantos) || [];
    if (VI) arr = arr.map(viSong);
    // "Em, Fm, Gm" o "Gm – Am" vienen en un solo texto: se separan para que cada tono cuente
    arr.forEach(function (s) {
      var out = [];
      (s.tonos || []).forEach(function (t) { String(t).split(/\s*[,;–—]\s*|\s+-\s+/).forEach(function (p) { if (p.trim()) out.push(p.trim()); }); });
      s.tonos = out;
    });
    state.songs = arr.slice().sort(function (a, b) { return sortKey(a.titulo).localeCompare(sortKey(b.titulo), 'es'); });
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
    var t = state.theme;
    if (t === 'auto') t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    var m = $('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'light' ? '#ffffff' : '#111111');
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
    h += '</table></div><p class="cap">Toca un acorde para ver las notas y cómo tocarlo en el piano. ' + (minor ?'En tonalidades menores el acorde V suele tocarse mayor (por ejemplo ' + esc(acc(spellDeg(root, 5, 7))) + ' o ' + esc(acc(spellDeg(root, 5, 7))) + '7): viene de la menor armónica.' : 'Las notas del modo son las mismas de la escala; solo cambia la nota donde empiezas.') + '</p>';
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
    if (state.panel && state.cinta) state.cinta = null;   // el panel grande y la cinta no van juntos
    if (state.pres && r.name !== 'c') presCleanup();   // al salir del canto termina la presentación
    if (r.name !== 'c' || String(r.id) !== state.tmpId) { state.tmp = {}; state.tmpId = null; }   // el tono movido en el cancionero normal se regresa al salir del canto
    document.documentElement.style.setProperty('--fs', state.size + 'px');
    document.documentElement.style.setProperty('--lsp', [0, 0.04, 0.08, 0.14][state.lsp] + 'em');
    document.documentElement.style.setProperty('--lgap', [0, 8, 16][state.lgap] + 'px');
    if (r.name === 'c' && state.byId[r.id]) main = viewSong(state.byId[r.id]);
    else if (r.name === 'lista') main = viewList();
    else if (r.name === 'armar') main = viewArmar();
    else if (r.name === 'practica') main = viewPractica();
    else if (r.name === 'listas') main = viewHist();
    else if (r.name === 'h') main = viewHistItem(r.id, 'h');
    else if (r.name === 'g') main = viewHistItem(r.id, 'g');
    else if (r.name === 'metronomo') main = viewMetro();
    else if (r.name === 'nuevo') main = viewNuevo();
    else if (r.name === 'x') main = viewShared(r.id);
    else if (r.name === 'recursos') main = viewRecursos();
    else if (r.name === 'circulo') main = viewCirculo();
    var sd = $('#side'), st = sd ? sd.scrollTop : 0, pn = $('.panel'), pst = pn ? pn.scrollTop : 0;
    if (!state.total) html = '<div class="wrap">' + homeBody() + '</div>' + foot();
    else if (wide) html = '<div class="split"><aside class="side" id="side"><div class="sidein">' + homeBody() + '</div></aside><main class="main">' + (main || placeholder()) + '</main></div>';
    else html = main ? main : '<div class="wrap">' + homeBody() + '</div>' + foot();
    app.innerHTML = html;
    var sd2 = $('#side'); if (sd2) sd2.scrollTop = st;
    var pn2 = $('.panel'); if (pn2) pn2.scrollTop = pst;
    document.body.classList.toggle('stage', !!(state.stage && r.name === 'c'));
    document.body.classList.toggle('wide', wide);
    document.body.classList.toggle('pres', !!(state.pres && r.name === 'c'));
    document.body.classList.toggle('hasnav', !!$('.tools.nav'));
    document.body.classList.toggle('panelbig', !!state.panelBig);
    document.body.classList.toggle('haspanel', !!(state.panel && r.name === 'c'));
    document.body.classList.toggle('hascinta', !!(state.cinta && !state.panel && r.name === 'c'));
    measureTools();
    addHelpButtons();
    if (r.name === 'practica') plUi();
    bind(r);
    if (r.name === 'c') { fitSong(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSong); }
    if (r.name !== 'c' || !state.stage) wakeOff();
  }
  // la altura real de la barra de abajo: la cinta y el panel se pegan justo arriba de ella, sin taparla
  function measureTools() { var tl = $('.tools'); document.documentElement.style.setProperty('--tb', tl ? tl.offsetHeight + 'px' : '0px'); }
  // que cada renglón quepa completo: así los acordes nunca se separan de su sílaba al cambiar el ancho o el zoom
  function fitSong() {
    var b = $('.songbody'); if (!b) return;
    b.style.removeProperty('--k'); b.classList.remove('fit'); b.classList.add('measure');
    spaceChords(b);
    var mx = 0, avail = 0, ls = b.querySelectorAll('.ln,.pl');
    if (state.fit) {
      var cols = parseInt(window.getComputedStyle(b).columnCount, 10) > 1 ? 2 : 1;
      avail = cols === 2 ? (b.clientWidth - 64) / 2 : b.clientWidth;
      for (var i = 0; i < ls.length; i++) mx = Math.max(mx, ls[i].offsetWidth);
    }
    b.classList.remove('measure');
    if (state.fit && avail > 0 && mx > avail) {
      var k = avail / mx;
      if (k >= 0.72) { b.style.setProperty('--k', (Math.floor(k * 1000) / 1000 - 0.004).toFixed(3)); b.classList.add('fit'); }
    }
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
      var fs = parseFloat(window.getComputedStyle(ln).fontSize) || 16, end = sgs[sgs.length - 1].getBoundingClientRect().right, pads = [];
      for (j = 0; j < items.length; j++) {
        var nextLeft = j + 1 < items.length ? items[j + 1].r.left : end, need = items[j].r.right + GAP * fs - nextLeft;
        pads.push(need > 0.5 ? need / fs : 0);
      }
      for (j = 0; j < items.length; j++) if (pads[j]) items[j].sg.querySelector('.w').style.paddingRight = pads[j].toFixed(3) + 'em';
    }
  }

  function row(s, curId) {
    var inL = state.filter === 'lista', sh = inL ? (state.semis[s.id] || 0) : (String(s.id) === String(curId) ? shiftOf(s.id) : 0);
    var base = s.tonos && s.tonos[0] ? s.tonos[0] : '';
    var tone = base;
    if (sh) { var k = parseKey(base); var c = mk((k.idx + sh + 120) % 12, k.minor, sh, 'abc'); tone = keyName(c.tonic, k.minor, c); }
    var star = state.list.indexOf(s.id) >= 0 ? '<span class="star" data-unstar="' + s.id + '" role="button" aria-label="Quitar de la lista" title="Quitar de la lista del domingo">★</span>' : '';
    return '<li><button class="row' + (String(s.id) === String(curId) ? ' cur' : '') + '" data-go="c/' + s.id + (inL ? '/l' : '') + '"><span class="t"><span class="name">' + esc(s.titulo) + '</span><span class="meta">' + esc(s.seccion) + (s.autor ? ' · ' + esc(s.autor) : '') + '</span></span>' + star + '<span class="tone">' + esc(acc(tone)) + (sh ? '<small>' + (sh > 0 ? '+' : '') + sh + '</small>' : '') + '</span></button></li>';
  }
  function chip(v, label) { return '<button class="chip' + (state.filter === v ? ' on' : '') + '" data-filter="' + esc(v) + '">' + esc(label) + '</button>'; }
  function chipsHtml() {
    if (VI) return chip('todos', 'Todos') + chip('Júbilo', 'Júbilo') + chip('Adoración', 'Adoración') + chip('Ministración', 'Ministración') + chip('lista', 'Lista (' + state.list.length + ')');
    return chip('todos', 'Todos') + chip('Alabanza', 'Alabanza') + chip('Adoración', 'Adoración') + chip('lista', 'Lista (' + state.list.length + ')');
  }
  /* filtro por tono: solo salen los tonos que de verdad tienen cantos, con cuántos hay en cada uno */
  function keyId(t) { var k = parseKey(t); return k.idx + (k.minor ? 'm' : ''); }
  function keyChipsHtml() {
    var cnt = {};
    state.songs.forEach(function (s) {
      var seen = {};
      (s.tonos || []).forEach(function (t) { var id = keyId(t); if (seen[id]) return; seen[id] = 1; var k = parseKey(t); (cnt[id] = cnt[id] || { n: 0, idx: k.idx, minor: k.minor }).n++; });
    });
    var ids = Object.keys(cnt).sort(function (a, b) { var x = cnt[a], y = cnt[b]; return (x.minor ? 1 : 0) - (y.minor ? 1 : 0) || x.idx - y.idx; });
    return '<button class="chip' + (!state.kf ? ' on' : '') + '" data-kf="">Todos</button>' + ids.map(function (id) {
      var x = cnt[id];
      return '<button class="chip' + (state.kf === id ? ' on' : '') + '" data-kf="' + id + '" aria-label="Tono ' + esc(keyLabel(x.idx, x.minor)) + ', ' + x.n + ' cantos">' + esc(keyLabel(x.idx, x.minor)) + '<small>' + x.n + '</small></button>';
    }).join('');
  }
  // cambio rápido de instrumento, de un toque: acordes (piano, guitarra, bajo) y vientos juntos; si es de la otra versión, la abre
  var INSTR_SHORT = { piano: 'Teclado', guitarra: 'Guitarra', bajo: 'Bajo', alto: 'Sax alto', tenor: 'Sax tenor', soprano: 'Sax soprano', trompeta: 'Trompeta', flauta: 'Flauta', bateria: 'Batería' };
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
    el.innerHTML = '<div class="pickin"><div class="eyebrow">Área de alabanza</div><h1>¿Qué <i>tocas</i>?</h1><p class="sub">Elige tu instrumento y el cancionero se abre listo para ti. Lo puedes cambiar cuando quieras desde el menú.</p>' +
      '<div class="lbl">Acordes</div><div class="pkg">' + ['piano', 'guitarra', 'bajo'].map(btn).join('') + '</div>' +
      '<div class="lbl">Vientos · las notas en tu tono</div><div class="pkg">' + VINST_ORDER.map(btn).join('') + '</div>' +
      '<div class="lbl">Ritmo</div><div class="pkg">' + btn('bateria') + '</div>' +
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
    var q = norm(state.q).trim(), n = 0, out = '', last = '', r = route(), curId = r.name === 'c' ? r.id : '';
    state.songs.forEach(function (s) {
      if (state.filter === 'lista' && state.list.indexOf(s.id) < 0) return;
      if (state.filter !== 'todos' && state.filter !== 'lista' && s.seccion !== state.filter) return;
      if (q && norm(s.titulo).indexOf(q) < 0 && !(s.autor && norm(s.autor).indexOf(q) >= 0)) return;
      if (state.kf && !(s.tonos || []).some(function (t) { return keyId(t) === state.kf; })) return;
      var L = sortKey(s.titulo).charAt(0).toUpperCase();
      if (!q && L !== last) { out += '<li class="letter" aria-hidden="true">' + esc(L) + '</li>'; last = L; }
      out += row(s, curId); n++;
    });
    return n ? out : '<li class="empty">' + (state.kf ? 'No hay cantos con ese nombre en ese tono.' : 'No hay cantos con ese nombre.') + '</li>';
  }
  function refreshList() {
    var l = $('#list'); if (l) l.innerHTML = listHtml();
    var c = $('#chips'); if (c) c.innerHTML = chipsHtml();
    var k = $('#kchips'); if (k) k.innerHTML = keyChipsHtml();
  }

  function homeBody() {
    var h = '<div class="top"><svg class="ic" aria-label="Área de alabanza"><use href="#ic"/></svg><div class="top-actions"><button class="menubtn" data-act="menu" aria-label="Menú" title="Listas y herramientas">☰︎ Menú</button>' + helpBtn('page') + '<button class="iconbtn" data-act="ajustes" aria-label="Ajustes" title="Ajustes">⚙︎</button></div></div>';
    h += '<div class="eyebrow">Área de alabanza' + (VI ? ' · Vientos' : '') + '</div><h1>' + (VI ? 'Cantos para <i>vientos</i>' : 'Nuestros <i>cantos</i>') + '</h1>';
    if (!state.total) return h + '<p class="sub">Todavía no hay cantos en este dispositivo.</p>' + importCard();
    h += instQuick();
    var up = pubUpcoming();
    if (up) h += '<button class="card pubcard" data-go="g/' + esc(up.fecha) + '"><span class="eyebrow">Lista del equipo</span><span class="pubd serif">' + esc(dateLabel(up.fecha)) + '</span><span class="mut">' + (up.items || []).length + ' cantos · toca para verla</span></button>';
    var nl = validIds().length;
    h += '<div class="armrow"><button class="armbtn" data-act="armar"><span class="ai">' + ico('list', 22) + '</span><span class="at"><b class="serif">Armar la lista</b><small>' + nl + (nl === 1 ? ' canto' : ' cantos') + ' · ' + esc(dateLabel(curDate()).replace(/^\S+ /, '').replace(' de 20', ' 20')) + '</small></span></button><button class="armbtn" data-act="practica"><span class="ai">' + ico('wave', 22) + '</span><span class="at"><b class="serif">Práctica</b><small>Pad, escalas y progresiones</small></span></button></div>';
    h += '<input id="q" class="search" type="search" placeholder="Buscar por nombre" value="' + esc(state.q) + '" autocomplete="off" autocapitalize="none" spellcheck="false">';
    h += '<div class="chips" id="chips">' + chipsHtml() + '</div>';
    h += '<div class="lbl kflbl">Tono' + (VI ? ' (en concierto)' : '') + '</div><div class="chips kchips" id="kchips">' + keyChipsHtml() + '</div>';
    h += '<ul class="list" id="list">' + listHtml() + '</ul>';
    return h;
  }
  function foot() { return '<div class="wrap"><div class="foot"><span>Área de alabanza</span></div></div>'; }
  // menú: las listas y las herramientas, fuera de la pantalla principal
  function sheetMenu() {
    var it = function (act, t, d) { return '<button class="mitem" data-act="' + act + '"><span class="serif">' + t + '</span><small>' + d + '</small></button>'; };
    var b = sheet('<h2>Menú</h2><div class="lbl">Listas</div>' + it('armar', 'Armar lista', 'Elige la fecha y agrega los cantos por parte') + it('lista', 'Lista del domingo', 'Ver la lista, cambios de tono y presentarla') + it('listas', 'Listas anteriores', 'Las del equipo y las que guardaste') +
      '<div class="lbl">Herramientas</div>' + it('practica', 'Práctica', 'Pad, escalas, modos y progresiones para improvisar') + it('metronomo', 'Metrónomo', 'Tempo, compás y TAP') + it('recursos', 'Recursos', 'Acordes, grados, escalas, modos y cántico nuevo') + it('circulo', 'Círculo de quintas', 'Tonos vecinos y relativas') + it('instrumento', 'Tu instrumento' + (G0 ? ': ' + esc(INSTR[G0].n) : ''), 'Cambia entre acordes y notas de vientos; se abre en tu tono') +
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
  // en vivo (batería): una sola parte a la vez con el canto, la parte y el ritmo; al terminar el canto pasa al siguiente de la lista
  function drumLiveMove(d) {
    var s = state.byId[Number(route().id)]; if (!s || !state.pres) return;
    var rec = drumRec(s.id), n = (rec ? rec.steps : drumParts(s)).length, pi = state.pres.pi || 0, all = liveIds(), si = all.indexOf(s.id);
    if (d > 0 && pi < n - 1) state.pres.pi = pi + 1;
    else if (d < 0 && pi > 0) state.pres.pi = pi - 1;
    else {
      if (d < 0) { if (si <= 0) { toast('Inicio de la lista'); return; } state.pres.last = true; } else state.pres.last = false;
      presMove(d); return;
    }
    render(); window.scrollTo(0, 0);
  }
  function viewDrumLive(s) {
    var d = drumRec(s.id) || { steps: drumParts(s), nota: '', bpm: '' }, st = d.steps, n = st.length;
    if (state.pres.pid !== s.id) { state.pres.pid = s.id; state.pres.pi = state.pres.last ? n - 1 : 0; state.pres.last = false; }
    var pi = Math.max(0, Math.min(n - 1, state.pres.pi || 0)); state.pres.pi = pi;
    var all = liveIds(), si = all.indexOf(s.id), nS = si >= 0 ? state.byId[all[si + 1]] : null, x = st[pi] || { p: '', r: '', n: '' };
    var pp = (x.p || 'Parte').split(' · '), part = pp.pop(), sub = pp.join(' · ');
    function short(p) { var a = (p || 'Parte').split(' · '); return a.length > 1 && a.slice(0, -1).join(' · ') === sub ? a[a.length - 1] : (p || 'Parte'); }
    var nx = st[pi + 1], nxt = nx ? short(nx.p) + (nx.r ? ' · ' + nx.r : '') : (nS ? 'Siguiente canto: ' + nS.titulo : 'Fin de la lista');
    var h = '<div class="drlive"><div class="drl-top"><button class="pb-x" data-act="salir-escenario" aria-label="Salir del modo en vivo">✕︎ Salir</button><span class="drl-pos">' + (si >= 0 ? 'Canto ' + (si + 1) + ' de ' + all.length : 'En vivo') + '</span></div>';
    h += '<div class="drl-song serif">' + esc(s.titulo) + (d.bpm ? ' <small>· ' + esc(d.bpm) + ' BPM</small>' : '') + '</div>';
    h += '<div class="drl-bar"><i style="width:' + Math.round((pi + 1) * 100 / Math.max(1, n)) + '%"></i></div><div class="drl-cnt">Parte ' + (pi + 1) + ' de ' + n + '</div>';
    h += (sub ? '<div class="drl-sub">' + esc(sub) + '</div>' : '') + '<div class="drl-part serif">' + esc(part) + '</div>';
    h += '<div class="drl-r' + (x.r ? '' : ' none') + '">' + esc(x.r || 'Sin ritmo marcado') + '</div>';
    if (x.n && x.n.trim()) h += '<div class="drl-n">' + esc(x.n.trim()).replace(/\n/g, '<br>') + '</div>';
    h += '<div class="drl-next"><small>Sigue</small>' + esc(nxt) + '</div></div>';
    h += '<div class="drl-nav"><button class="dlb prev" data-act="dl-prev" aria-label="Parte anterior"' + (pi === 0 && si <= 0 ? ' disabled' : '') + '>◀︎</button><button class="dlb nx" data-act="dl-next"' + (pi >= n - 1 && !nS ? ' disabled' : '') + '>' + (pi >= n - 1 ? (nS ? 'Siguiente canto' : 'Fin') : 'Siguiente parte') + ' ▶︎</button></div>';
    return h;
  }
  function viewDrum(s) {
    if (state.pres) return viewDrumLive(s);
    var rr = route(), org = state.origin || '', bk = /^#\/c\//.test(org) ? '' : org, bkLbl = bk === '#/lista' || (!bk && rr.lst) ? 'Lista del domingo' : /^#\/(g|h|x)\//.test(bk) || (!bk && rr.vl) ? 'Lista' : 'Cancionero';
    var d = drumRec(s.id) || { steps: drumParts(s), nota: '', bpm: '' }, all = DRUM_R.concat(state.drumx);
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="volver">← ' + bkLbl + '</button><span class="barr"><button class="bartxt" data-act="ajustes-canto" title="Tamaño y tema">Aa</button></span></div></div>';
    h += '<div class="wrap song drum"><div class="eyebrow">Batería</div><h1>' + esc(s.titulo) + '</h1>';
    h += '<div class="tags"><span class="tag"><b>Tono ' + esc(keyTxt(kStart(s, shiftOf(s.id)))) + '</b></span><button class="tag vzt instt" data-act="instrumento" title="Cambiar de instrumento">Batería ⇄</button>' + (s.autor ? '<span class="tag hide mut">' + esc(s.autor) + '</span>' : '') + '</div>';
    h += '<div class="lbtns"><button class="btn" data-act="escenario">▶︎ En vivo: parte por parte</button></div>';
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
    var shift = shiftOf(s.id), rr = route(), hym = !rr.lst;
    var ctx = ctxFor(s, shift, state.notation);
    var base = parseKey(s.tonos && s.tonos[0]);
    var kn = VI ? keyTxt(kStart(s, shift)) : keyName(ctx.tonic, base.minor, ctx);   // vientos: el tono se dice en sonido real (concierto); abajo se ve cómo se lee en cada instrumento
    var inList = state.list.indexOf(s.id) >= 0;
    var org = state.origin || '', bk = /^#\/c\//.test(org) ? '' : org, bkLbl = bk === '#/lista' || (!bk && rr.lst) ? 'Lista del domingo' : /^#\/(g|h|x)\//.test(bk) || (!bk && rr.vl) ? 'Lista' : 'Cancionero';
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="volver">← ' + bkLbl + '</button><span class="barr"><button class="bartxt" data-act="ajustes-canto" title="Texto, modo y escenario">Aa</button><button class="iconbtn" data-act="star" aria-label="Lista del domingo" title="Agregar a la lista del domingo (S)">' + (inList ? '★︎' : '☆︎') + '</button></div></div>';
    h += '<div class="wrap song"><h1>' + esc(s.titulo) + '</h1>';
    var vz = state.voz[s.id] || {};
    h += '<div class="tags"><span class="tag"><b>Tono ' + esc(kn) + '</b></span>';
    h += '<button class="tag vzt" data-act="vista" title="Abrir este mismo canto en la otra versión">' + (VI ? 'Ver acordes' : 'Ver melodía') + ' ⇄</button>';
    if (!VI && G0) h += '<button class="tag vzt instt" data-act="instrumento" title="Cambiar de instrumento">' + esc(INSTR_SHORT[G0] || INSTR[G0].n) + ' ⇄</button>';
    if (VI) h += '<button class="tag vzt instt" data-act="inst" title="Cambiar de instrumento">' + esc(VINST[state.inst].n) + (s.wr && s.wr.length ? ' · lees en ' + esc(acc(viKey(s.wr[0], shift))) : '') + ' ⇄</button>';
    // un canto que ya trae sus voces escritas (rojo / azul, como el medley) no usa el selector: se ve tal cual
    var voxOn = VI && !s.cuerpo.some(function (b) { return b.k === 'line' && b.c && /\{[23]\}/.test(b.t); });
    if (voxOn) h += '<span class="voxg" title="Elige qué voz tocas: las notas se cambian solas, en el tono del canto">' + [1, 2, 3].map(function (v) { return '<button class="tag vzt' + (state.vox === v ? ' on' : '') + '" data-vox="' + v + '">' + v + '.ª voz</button>'; }).join('') + (state.vox === 3 ? '<button class="tag vzt' + (state.vfix.all[s.id] ? ' on' : '') + '" data-vfall="' + s.id + '" title="Quinta disminuida o justa en las notas marcadas de este canto">Quinta ' + (state.vfix.all[s.id] ? 'justa' : 'según escala') + '</button>' : '') + '</span>';
    if (vz.h != null) h += '<button class="tag vzt' + (vz.h === shift ? ' on' : '') + '" data-vz="apply:h" title="Aplicar el tono de hombre">♂︎ ' + esc(vozKey(s, vz.h)) + '</button>';
    if (vz.m != null) h += '<button class="tag vzt' + (vz.m === shift ? ' on' : '') + '" data-vz="apply:m" title="Aplicar el tono de mujer">♀︎ ' + esc(vozKey(s, vz.m)) + '</button>';
    h += '<button class="tag vzt" data-act="voz" title="Tono de hombre y de mujer">Voz</button>';
    if (hym && inList) h += '<button class="tag vzt" data-go="c/' + s.id + '/l" title="Abrir este canto con el tono de la lista del domingo">En la lista · ' + esc(keyTxt(kStart(s, state.semis[s.id] || 0))) + '</button>';
    if (shift) h += '<span class="tag hide mut">original ' + esc(acc(s.tonos[0])) + '</span>';
    else if (s.tonos && s.tonos.length > 1) h += '<span class="tag hide mut">luego ' + esc(s.tonos.slice(1).map(acc).join(', ')) + '</span>';
    if (s.autor) h += '<span class="tag hide mut">' + esc(s.autor) + '</span>';
    h += '</div>';
    if (!state.pres) h += qkHtml(false);
    if (s.encabezado && s.encabezado.length) h += '<div class="notes">' + s.encabezado.map(function (l) { return '<div>' + esc(tx(l, ctx)) + '</div>'; }).join('') + '</div>';

    var cur = ctx;
    h += VI ? '<p class="ckhint mut">Notas para ' + esc(VINST[state.inst].n.toLowerCase()) + ' (' + esc(VINST[state.inst].t) + '). Con − y + subes o bajas el tono. Cada línea de notas va sobre la letra, en el lugar donde entra.' + (voxOn && state.vox > 1 ? ' <b>' + state.vox + '.ª voz:</b> cada nota es la ' + (state.vox === 2 ? 'tercera' : 'quinta') + ' de arriba dentro del tono del canto (revísala de oído).' + (state.vox === 3 ? ' Las notas con punteado tienen quinta disminuida: tócalas para cambiarlas a quinta justa (o usa «Quinta» para todas).' : '') : '') + '</p>' : '<p class="ckhint mut">Toca un acorde para ver cómo tocarlo en el piano.</p>';
    h += '<div class="songbody">';
    var vk = { tonic: ctx.tonic, minor: ctx.minor, flats: ctx.flats }, bi = 0;   // vientos: tono (escrito) de la parte que se está leyendo, para armar la 2.ª y 3.ª voz
    s.cuerpo.forEach(function (b) {
      bi++; vk.id = s.id + ':' + bi;
      if ((b.k === 'label' || b.k === 'sub') && b.wk) { var wp = parseKey(b.wk), wt = (wp.idx + shift + 120) % 12; vk = { tonic: wt, minor: wp.minor, flats: useFlats(wt, wp.minor) }; vk.id = s.id + ':' + bi; }
      if (b.k === 'label') h += '<div class="sec">' + esc(b.v) + '</div>';
      else if (b.k === 'blank') h += '<div class="gap"></div>';
      else if (b.k === 'sub') h += '<div class="sub-t">' + esc(b.v) + '</div>';
      else if (b.k === 'note') h += '<div class="note-l' + (b.br ? ' br' : '') + '">' + esc(tx(b.v, cur)) + '</div>';   // br = puente de armonía: se marca para que se vea dónde va
      else if (b.k === 'key') {
        var kk = parseKey(b.v);
        cur = mk((kk.idx + shift + 120) % 12, kk.minor, shift, state.notation);
        h += '<div class="kc">Tono <span class="kn">' + esc(keyName(cur.tonic, kk.minor, cur)) + '</span></div>';
        (b.notes || []).forEach(function (n) { h += '<div class="note-l">' + esc(tx(n, cur)) + '</div>'; });
      } else if (b.k === 'line') h += b.c ? chordLine(b.t, cur, voxOn ? vk : null) :'<div class="pl">' + esc(b.t) + '</div>';
    });
    h += '</div></div>';

    var delta = shift ? ((shift > 0 ? '+' : '') + shift) : 'original';
    var tone = '<button class="tb" data-act="down" aria-label="Bajar medio tono" title="Bajar medio tono (−)">−</button>' +
      '<button class="tb key" data-act="reset" aria-label="Volver al tono original" title="Volver al tono original (0)">' + esc(kn) + '<span class="delta">' + delta + '</span></button>' +
      '<button class="tb" data-act="up" aria-label="Subir medio tono" title="Subir medio tono (+)">+</button>';
    var tools = '<button class="tb txt' + (state.panel === 'tempo' || mt.on ? ' on' : '') + '" data-act="tempo" title="Metrónomo (M)">♩︎<small>Tempo</small></button>' +
      '<button class="tb txt" data-act="notas" title="Cómo se escriben los acordes (N)">' + (state.notation === 'abc' ? 'C D E' : '1 4 5') + '<small>Notas</small></button>' +
      '<button class="tb txt' + (state.panel && state.panel !== 'tempo' ? ' on' : '') + '" data-act="panel-open" title="Acordes, grados, escalas y círculo de quintas (R)">♪︎<small>Recursos</small></button>';
    var nav = navRowHtml(s, !!state.pres);
    if (state.pres) {
      // en vivo: arriba el siguiente canto, bien grande y lejos del + y el −; abajo el tono y las herramientas
      h += '<div class="tools live"><div class="wrap"><div class="trow nav">' + nav + '</div><div class="trow">' + tone + tools + '</div></div></div>';
    } else h += '<div class="tools' + (nav ? ' nav' : '') + '"><div class="wrap">' + (nav ? '<div class="trow nav">' + nav + '</div>' : '') + '<div class="trow">' + tone + tools + '<button class="tb txt" data-act="escenario" title="Letra grande y sigue la lista del domingo (E)">▶︎<small>En vivo</small></button></div></div></div>';
    if (state.panel) { state.from = { id: s.id }; h += panelHtml(s, shift); }
    else if (state.cinta) h += cintaHtml(s, shift);
    if (state.pres) h += presBar(s);
    else if (state.stage) h += '<button class="stage-exit" data-act="salir-escenario">Salir</button>';
    return h;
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
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Cancionero</button><span class="barr"><button class="bartxt" data-act="lista">Ver lista</button></span></div></div>';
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
    inicio: ['Cancionero', 'Aquí están todos los cantos con letra y acordes.', ['Escribe en el buscador para encontrar un canto por nombre.', 'Todos, Alabanza, Adoración y Lista filtran los cantos.', '«Armar la lista» prepara la lista del domingo: fecha, cantos y orden.', '☰ Menú abre las listas, el metrónomo, los recursos y el círculo de quintas.', 'Toca un canto para abrirlo. En la vista Lista, toca ★ para quitarlo.']],
    cancion: ['Dentro de un canto', 'La letra con acordes, lista para tocar.', ['− y + suben o bajan medio tono. Si abriste el canto desde la lista del domingo, el tono se guarda ahí; en el cancionero es temporal.', 'Toca un acorde para ver sus notas y cómo tocarlo en el piano.', '«Voz» guarda el tono de hombre y el de mujer.', 'Entrar: cómo pasar de este canto al siguiente.', 'Escalas y Progresión: abren una cinta delgada abajo, con las notas o los acordes del tono, sin tapar la letra.', 'Círculo: el círculo de quintas.', 'Tempo es el metrónomo. Notas cambia los acordes entre letras y números.', 'Recursos: acordes, escalas, jazz, círculo, tempo y entrar, en un panel.', 'En vivo: letra grande, pantalla encendida y el siguiente canto de la lista.', 'Aa: tamaño del texto y modo claro u oscuro.']],
    vivo: ['Modo en vivo', 'Pensado para tocar sin salir de la pantalla.', ['El botón grande «Siguiente» pasa al canto que sigue; Anterior regresa.', 'Con teclado o pedal: flechas y espacio bajan la página y, al llegar al final, pasan de canto. Las teclas [ y ] cambian de canto.', '«Buscar canto» salta a cualquier canto de la lista.', 'Abajo están − y + (tono), Tempo, Notas y Recursos.', 'La fila de arriba tiene Entrar, Escalas, Progresión y Círculo.', '✕ Salir regresa al canto normal.']],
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
    'cinta-nuevo': ['Cinta de progresiones', EXP_P('nuevo'), ['Elige una progresión y toca los acordes en ese orden, un acorde por compás.', '«Tu ejemplo» es la del equipo y «La fácil» usa el 1, el 4 y el 5.', '▶ la toca, 4 tiempos por acorde.']]
  };
  function EXP_P(k) { return EXP[k] ? EXP[k][1] : ''; }
  if (VI) {
    HELP.inicio = ['Cantos para vientos', 'Las melodías de los compendios de saxofón, con su letra.', ['Elige tu instrumento arriba: sax alto (Mi♭) o trompeta (Si♭). Las notas se escriben para ese instrumento. «Concierto» muestra el sonido real, para piano, flauta o violín.', 'El tono que se ve en cada canto es el de la banda (sonido real). Dentro del canto, «lees en…» dice el tono que te toca leer.', 'Júbilo, Adoración y Ministración son los tres compendios.', 'Toca un canto para abrirlo. Con ☰ Menú están las listas, el metrónomo y los recursos.']];
    HELP.cancion = ['Dentro de un canto', 'Las notas de la melodía, colocadas sobre la letra donde entran.', ['La etiqueta con tu instrumento cambia entre sax alto, trompeta y concierto; las notas se vuelven a escribir solas.', '− y + suben o bajan medio tono y las notas se transponen.', '«Notas» cambia entre letras (A B C) y números de grado (1 2 3).', 'Los signos que acompañan a las notas (_, ´, x4) son los del compendio original.', 'Tempo es el metrónomo. En vivo: letra grande y el siguiente canto de la lista.']];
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
  var PR = state.prac = { idx: 7, minor: false, tab: 'prog', pad: 'acorde', vol: 0.6, inst: 'C', bpm: 70, prog: 0, click: true, on: false };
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
      if (!out.some(function (o) { return o.rom === rom; })) out.push({ rom: rom, tag: '', ch: ch, grp: 'comun' });
    });
    return out;
  }
  function pracCur() { var l = pracList(); return l[Math.min(PR.prog, l.length - 1)]; }
  function plTick() {
    var p = pracCur(), b = plBeat % 4;
    if (b === 0) { plIdx = (plIdx + 1) % p.ch.length; var c = p.ch[plIdx]; padSet(noteIdx(c.r), c.tri === 'm' || c.tri === 'dim', c.bass ? noteIdx(c.bass) : null); PR.on = true; }
    if (PR.click) plClick(b === 0);
    plBeat++; plUi();
  }
  function plStart() { plStop(true); plBeat = 0; plIdx = -1; plTick(); plTimer = setInterval(plTick, 60000 / PR.bpm); }
  function plStop(silent) {
    if (plTimer) { clearInterval(plTimer); plTimer = null; }
    plIdx = -1; plBeat = 0;
    if (!silent && PR.on) padSet(PR.idx, PR.minor);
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
    state.ck = { k: ckPos(PR.idx, PR.minor), minor: PR.minor };
    keepScroll(function () {});
  }
  function pracRekey() { if (plTimer) plStart(); else if (PR.on) padSet(PR.idx, PR.minor); }
  var PRAC_TABS = [['prog', 'Progresiones'], ['esc', 'Escalas'], ['modos', 'Modos'], ['vientos', 'Vientos'], ['circ', 'Círculo'], ['cons', 'Consejos']];
  var PRAC_TIPS = ['Empieza solo con el pad: escucha el tono antes de tocar.', 'Toca primero la pentatónica. Si dudas, quédate en las notas del acorde que suena.', 'Notas largas y silencios: improvisar no es llenar de notas.', 'Repite una frase corta y varíala: mismo ritmo, otra nota.', 'Cierra cada frase en una nota del acorde (la 1, la 3 o la 5).', 'Practica lento, entre 60 y 72 BPM, y sube poco a poco.', 'Canta lo que vas a tocar antes de tocarlo.', 'Al cambiar de acorde, mueve la nota lo mínimo hacia la nota más cercana del acorde nuevo.', 'Escucha el bajo: la nota después de «/» marca hacia dónde va la progresión.', 'En grupo: uno improvisa a la vez; los demás sostienen y dejan espacio.'];
  var PRAC_FIG = ['Notas largas: sostén la 3ª o la 5ª del acorde durante todo el compás.', 'Arpegio: toca 1 – 3 – 5 subiendo, una nota por tiempo.', 'Frase corta: 2 o 3 notas, descansa, y repítela en el acorde siguiente.', 'Aproximación: llega a una nota del acorde desde medio tono arriba o abajo.', 'Eco: repite lo que tocó el piano o la guitarra, una octava arriba.'];
  function viewPractica() {
    var root = pracRoot(), minor = PR.minor, h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Cancionero</button><span class="barr"></span></div></div>';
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
      h += '<div class="psteps">' + p.ch.map(function (c, n) { return '<div class="pstep' + (plTimer && n === plIdx ? ' on' : '') + '"><b class="serif">' + esc(acc(c.n)) + '</b><small>' + esc(c.rom) + '</small></div>'; }).join('') + '</div>';
      h += '<div class="pctl"><div class="bpmc"><button data-pr="bpm:-5">−5</button><button data-pr="bpm:-1" aria-label="Más lento">−</button><span><b>' + PR.bpm + '</b><small>BPM</small></span><button data-pr="bpm:1" aria-label="Más rápido">+</button><button data-pr="bpm:5">+5</button></div>' +
        '<button class="pclick' + (PR.click ? ' on' : '') + '" data-pr="click">Clic ' + (PR.click ? 'sí' : 'no') + '</button></div>';
      h += '<button class="btn ploop" id="plbtn" data-pr="loop">▶︎ Tocar en bucle</button>';
      h += '<div class="plnow" id="plnow"></div>';
      h += '<p class="cap">Cada acorde dura 4 tiempos. El pad cambia solo de acorde. Cambia el tono arriba y todo se transpone.</p>';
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
  var ICO_PROG = svgIco('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4.5h-4.5"/>');
  function qkHtml(fix) {
    function b(act, ico, lbl, on, ttl) { return '<button class="qkb' + (on ? ' on' : '') + '" data-act="' + act + '" title="' + ttl + '" aria-label="' + ttl + '">' + ico + '<small>' + lbl + '</small></button>'; }
    return '<div class="qk' + (fix ? ' fix' : '') + '">' +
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
        rom: p.s.map(function (x) { return rows[x[0]].roman + (x[1] != null ? '/' + (x[1] + 1) : ''); }).join(' – '),
        tag: p.tag || '',
        ch: p.s.map(function (x) { var r = rows[x[0]], nm = r.root + r.tri; return { n: x[1] != null ? nm + '/' + rows[x[1]].root : nm, r: r.root, tri: r.tri, rom: r.roman, deg: x[0], bass: x[1] != null ? rows[x[1]].root : null }; })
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
      play = '<button class="iconbtn" data-seq="' + esc(p.ch.map(function (c) { return c.n; }).join('|')) + '" data-beats="4" data-kx="' + kk.idx + ':' + (kk.minor ? 1 : 0) + '" aria-label="Escuchar la progresión" title="Escuchar la progresión">▶︎</button>';
      opts = pr.map(function (x, m) { return '<button class="' + (m === j2 ? 'on' : '') + '" data-cp="' + m + '" title="' + esc(x.rom) + '">' + esc(x.tag || x.rom) + '</button>'; }).join('');
      body = '<div class="pch">' + p.ch.map(function (c, n) { return (n ? '<span class="ar">→</span>' : '') + chordChip(c.n, kk, null, pD.ch[n].n); }).join('') + '</div>';
      cap = 'Un acorde por compás · toca un acorde para ver cómo tocarlo';
    }
    var keyEl = keys.length > 1 ? '<button class="ckey" data-pk="' + (((state.pk || 0) + 1) % keys.length) + '" title="Cambiar de tono">' + esc(vKey(K.idx, K.minor)) + ' ⇄</button>' : '<span class="ckey">' + esc(vKey(K.idx, K.minor)) + '</span>';
    return '<div class="cinta"><div class="cwrap"><div class="crow"><div class="cseg"><button class="' + (tab === 'escalas' ? 'on' : '') + '" data-cintatab="escalas">Escalas</button><button class="' + (tab === 'nuevo' ? 'on' : '') + '" data-cintatab="nuevo">Progresión</button></div>' +
      keyEl + play + helpBtn('tab', '') + '<button class="iconbtn" data-act="cinta-close" aria-label="Cerrar la cinta" title="Cerrar (Esc)">✕︎</button></div>' +
      '<div class="copts">' + opts + '</div><div class="cbody" title="' + esc(cap) + '">' + body + '</div></div></div>';
  }
  function retLbl() { return state.ret ? '← Canto' : '← Cancionero'; }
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
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Cancionero</button><span class="barr"><button class="bartxt" data-act="listas">Anteriores</button><button class="iconbtn" data-act="compartir" aria-label="Compartir lista" title="Compartir lista">⤴︎</button></span></div></div>';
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

  /* --- listas del equipo: las publica el área en el archivo listas.json y todos las ven al abrir el cancionero --- */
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
        var sub = s ? toneLine(s, x.sh) : (x.tono ? 'Tono ' + acc(x.tono) + ' · ' : '') + 'no está en el cancionero';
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
    var rec = decodeShared(p), h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">← Cancionero</button><span></span></div></div>';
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
        if (!res.items.length) h = '<p class="mut" style="margin-top:10px">No encontré ningún canto. Revisa que los nombres estén como en el cancionero.</p>';
        else h += '<button class="btn" style="width:100%;margin-top:6px" data-puse>Usar como lista del domingo</button>';
        $('#pres', b).innerHTML = h;
      } else if (t.hasAttribute('data-puse') && res) {
        if (state.list.length && !confirm('Esto reemplaza la lista actual. ¿Continuar?')) return;
        loadItems(res.items, res.date); b.remove(); if (route().name !== 'lista') go('/lista'); else render();
      }
    });
  }

  /* --- ayuda de piano al tocar un acorde --- */
  function chordSheetHtml() {
    var cs = state.cs, ch = parseChord(cs.name);
    if (!ch) return '<h2>' + esc(acc(cs.name)) + '</h2><p class="mut">No pude leer este acorde.</p><button class="btn ghost close" data-close>Cerrar</button>';
    var kp = cs.kx ? cs.kx.split(':') : null, k = kp ? { idx: +kp[0], minor: kp[1] === '1' } : null;
    var v = voicing(ch, cs.style, k), names = v.tones.map(function (t) { return acc(t.n); }).join(' – ');
    var h = '<h2 class="chn">' + esc(acc(ch.raw)) + (cs.style === 'jazz' && v.name !== ch.raw ? ' <i>→ ' + esc(acc(v.name)) + '</i>' : '') + '</h2>';
    h += '<p class="chs">' + esc(acc(v.name)) + ' = ' + esc(names) + '</p>';
    h += opts('vstyle', cs.style, [['basic', 'Básico'], ['pad', 'Con 9ª'], ['jazz', 'Jazz']]);
    h += '<div class="nts">' + v.tones.map(function (t, i) { return '<span class="nt' + (i === 0 ? ' root' : '') + '">' + esc(acc(t.n)) + '<small>' + esc(t.l) + '</small></span>'; }).join('') + '</div>';
    h += '<div class="hands"><div><span class="dot r"></span><b>Mano derecha</b> ' + esc(joinNames(v.rh)) + '</div><div><span class="dot l"></span><b>Mano izquierda</b> ' + esc(joinNames(v.lh)) + '</div></div>';
    h += '<div class="lbl sm">Mano derecha (agudos)</div>' + kbSvg(v.rh[0].m >= 60 ? 60 : 48, marksOf(v.rh), 'r');
    h += '<div class="lbl sm">Mano izquierda (graves)</div>' + kbSvg(36, marksOf(v.lh), 'l');
    var tip = cs.style === 'basic' ? 'La derecha toca todas las notas del acorde juntas; la izquierda, la raíz y la quinta, más grave.'
      : cs.style === 'pad' ? 'Pad de adoración: la izquierda sostiene raíz y quinta; la derecha toca 3ª, 5ª y la 9ª. Suena abierto y amplio.'
      : 'Jazz: la izquierda toca raíz y 7ª; la derecha toca 3ª, 5ª (o 13ª) y 9ª, sin repetir la raíz. Suena más ligero y rico.';
    h += '<p class="mut" style="font-size:14px;margin:12px 0 4px">' + esc(tip) + '</p><p class="mut" style="font-size:12px;margin:0 0 10px">Si no suena en el iPhone, quita el modo silencio.</p>';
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
    state.pres = { pos: 0, vl: !!vl }; state.stage = true;
    var all = liveIds(), i = all.indexOf(Number(id)); state.pres.pos = i >= 0 ? i : 0;
    if (!state.prevSize) { state.prevSize = state.size; if (state.size < 22) state.size = 22; }
    wakeOn(); goReplace('/c/' + id + (vl ? '/v' : '/l'));
  }
  function presCleanup() { state.pres = null; state.stage = false; if (state.prevSize) { state.size = state.prevSize; state.prevSize = 0; } wakeOff(); }
  function presEnd() { presCleanup(); go('/lista'); }
  function presMove(d) {
    var all = liveIds(), r = route(), cur = all.indexOf(Number(r.id)), pos = cur >= 0 ? cur : state.pres.pos, t;
    t = cur >= 0 ? pos + d : (d > 0 ? pos + 1 : pos);
    if (t < 0 || t >= all.length) { toast(d > 0 ? 'Fin de la lista' : 'Inicio de la lista'); return; }
    state.pres.pos = t; goReplace('/c/' + all[t] + (state.pres.vl ? '/v' : '/l'));
  }
  // pedal o tecla "siguiente": primero baja la página; al llegar al final pasa al siguiente canto
  function presKey(dir) {
    if (!VI && G0 === 'bateria') { drumLiveMove(dir); return; }
    var el = document.scrollingElement || document.documentElement, vh = window.innerHeight, max = el.scrollHeight - vh;
    if (dir > 0 && el.scrollTop < max - 8) { window.scrollBy({ top: vh * 0.8, behavior: 'smooth' }); return; }
    if (dir < 0 && el.scrollTop > 8) { window.scrollBy({ top: -vh * 0.8, behavior: 'smooth' }); return; }
    presMove(dir);
  }
  function presBar(s) {
    var all = liveIds(), i = all.indexOf(s.id);
    return '<div class="presbar"><button class="pb-x" data-act="salir-escenario" aria-label="Salir del modo en vivo">✕︎ Salir</button>' +
      '<div class="pb-t"><b>' + (i >= 0 ? (i + 1) + ' de ' + all.length : 'Fuera de la lista') + '</b><small>' + esc(state.pres.vl ? 'Lista anterior' : secName(secOf(s.id))) + ' · en vivo</small></div>' +
      '<button class="pb-s" data-act="pres-jump">Buscar canto</button><button class="pb-h" data-help="page" aria-label="Ayuda: qué es esto" title="Ayuda">?</button></div>' + qkHtml(true);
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
    var b = sheet('<h2>Ir a un <i>canto</i></h2><input id="pq" class="search" type="search" placeholder="Buscar en todo el cancionero" autocomplete="off" autocapitalize="none" spellcheck="false"><div class="lbl">' + (state.pres ? 'La lista, en orden' : 'La lista') + '</div><div id="pres-res" class="pres-res">' + searchHtml('') + '</div><button class="btn ghost close" data-close>Cerrar</button>');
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
    { n: 'IV – I/3 – ii – V', tag: 'Tu ejemplo', s: [[3], [0, 2], [1], [4]], d: 'La del equipo: en D es G – D/F♯ – Em – A. Arranca en el IV y el bajo baja por grados hasta el V, que pide volver. Muy buena para estrofas suaves.' },
    { n: 'I – IV – V – I', tag: 'La fácil', s: [[0], [3], [4], [0]], d: 'Solo el 1, el 4 y el 5: los acordes más fáciles de tocar y de seguir. Ideal para empezar a improvisar.' },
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
    var h = '<p class="cap" style="margin-top:0">Cuatro progresiones para adoración en ' + esc(keyLabel(noteIdx(root), minor)) + ', de cuatro acordes (un acorde por compás, 4 tiempos). ' + (VI ? 'Toca ▶︎ Escuchar para oírla en concierto.' : 'Toca un acorde para ver cómo tocarlo en el piano.') + '</p>';
    list.forEach(function (p) {
      var ch = p.s.map(function (x) { var r = rows[x[0]], nm = r.root + r.tri, rc = rowsC[x[0]], nc = rc.root + rc.tri; return { n: x[1] != null ? nc + '/' + rowsC[x[1]].root : nc, t: x[1] != null ? nm + '/' + rows[x[1]].root : nm, bass: x[1] != null ? rows[x[1]].root : r.root }; });
      var rom = p.s.map(function (x) { return rows[x[0]].roman + (x[1] != null ? '/' + (x[1] + 1) : ''); }).join(' – ');
      h += '<div class="scl"><div class="sh"><span class="sn">' + (p.tag ? '<span class="mood">' + esc(p.tag) + '</span> ' : '') + esc(rom) + '</span><button class="play" data-seq="' + esc(ch.map(function (c) { return c.n; }).join('|')) + '" data-beats="4" data-kx="' + kk.idx + ':' + (minor ? 1 : 0) + '">▶︎ Escuchar</button></div>' +
        '<div class="pch">' + ch.map(function (c, i) { return (i ? '<span class="ar">→</span>' : '') + chordChip(c.n, kk, null, c.t); }).join('') + '</div>' +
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
      '<div class="lbl">Modo</div>' + opts('tema', state.theme, [['dark', 'Nocturno'], ['light', 'Claro'], ['auto', 'Automático']]) +
      '<div class="lbl">Renglones</div>' + opts('fit', state.fit ? '1' : '0', [['1', 'Ajustar al ancho'], ['0', 'Partir renglones']]) +
      '<p class="mut" style="font-size:13px;margin:-6px 0 14px">Ajustar al ancho reduce un poco la letra para que cada renglón quepa entero y los acordes queden siempre sobre su sílaba.</p>' +
      '<button class="btn" style="width:100%;margin-bottom:10px" data-escenario>Modo en vivo</button><p class="mut" style="font-size:13px;margin:0 0 6px">Letra grande, pantalla siempre encendida y botón para pasar al siguiente canto de la lista.</p><button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) {
      var t = e.target, a;
      if ((a = t.getAttribute('data-sz'))) { state.size = Math.max(13, Math.min(30, state.size + parseInt(a, 10))); save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-lsp'))) { state.lsp = +a; save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-lgap'))) { state.lgap = +a; save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-tema'))) { state.theme = a; save(); b.remove(); render(); sheetTexto(); }
      else if ((a = t.getAttribute('data-fit'))) { state.fit = a === '1'; save(); b.remove(); render(); sheetTexto(); }
      else if (t.hasAttribute('data-escenario')) { b.remove(); doAct('escenario', route().id); }
      else if (t.hasAttribute('data-close')) b.remove();
    });
  }
  function sheetAjustes() {
    var b = sheet('<h2>Ajustes</h2><div class="lbl">Modo</div>' + opts('tema', state.theme, [['dark', 'Nocturno'], ['light', 'Claro'], ['auto', 'Automático']]) + '<button class="btn ghost close" data-close>Cerrar</button>');
    b.addEventListener('click', function (e) {
      var t = e.target, a;
      if ((a = t.getAttribute('data-tema'))) { state.theme = a; save(); b.remove(); render(); sheetAjustes(); }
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
    else if (a === 'pres-next') presMove(1);
    else if (a === 'pres-prev') presMove(-1);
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
  function bind(r) {
    var q = $('#q'); if (q) q.addEventListener('input', function () { state.q = q.value; refreshList(); });
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-go],[data-filter],[data-kf],[data-act],[data-mv],[data-rm],[data-rk],[data-rmode],[data-ck],[data-play],[data-ckapply],[data-ptab],[data-pr],[data-help],[data-add],[data-pk],[data-cintatab],[data-cs],[data-cp],[data-entk],[data-entm],[data-entd],[data-chord],[data-vstyle],[data-vplay],[data-seq],[data-pseq],[data-adj],[data-sw],[data-note],[data-vz],[data-vzs],[data-pjump],[data-mt],[data-mtb],[data-vl],[data-unstar],[data-inst],[data-vox],[data-vf],[data-vfall],[data-dr]') : null;
    if (!el) return;
    var r = route(), a;
    if ((a = el.getAttribute('data-dr'))) { drumAct(a, +el.getAttribute('data-i'), el.getAttribute('data-v') || '', Number(r.id)); return; }
    if ((a = el.getAttribute('data-unstar'))) { var uid = Number(a); keepScroll(function () { state.list = state.list.filter(function (x) { return x !== uid; }); delete state.sec[uid]; delete state.semis[uid]; delete state.inotes[uid]; save(); }); toast('Quitado de la lista'); return; }
    if ((a = el.getAttribute('data-vl'))) { if (r.name !== 'c') state.origin = location.hash || '#/'; state.vlist = state.vcur || []; go('/c/' + a + '/v'); return; }
    if ((a = el.getAttribute('data-inst'))) { setInst(a); return; }
    if ((a = el.getAttribute('data-vf'))) { state.vfix.n[a] = !isPerfectFix(a); LS.set('vfix', state.vfix); keepScroll(render); return; }
    if ((a = el.getAttribute('data-vfall'))) { var nv = !state.vfix.all[a]; state.vfix.all[a] = nv; Object.keys(state.vfix.n).forEach(function (k) { if (k.split(':')[0] === a) delete state.vfix.n[k]; }); LS.set('vfix', state.vfix); keepScroll(render); return; }
    if ((a = el.getAttribute('data-vox'))) { state.vox = +a; LS.set('vox', state.vox); keepScroll(render); return; }
    if ((a = el.getAttribute('data-chord'))) { if (VI) return; state.cs = { name: a, style: el.getAttribute('data-vs') || state.vstyle, kx: el.getAttribute('data-kx') || '' }; showChord(false); return; }
    if ((a = el.getAttribute('data-vstyle'))) { if (state.cs) { state.cs.style = a; state.vstyle = a; save(); showChord(true); } return; }
    if (el.hasAttribute('data-vplay')) {
      var cc = state.cs && parseChord(state.cs.name);
      if (cc) { var kp = state.cs.kx ? state.cs.kx.split(':') : null; playChordSeq([midisOf(voicing(cc, state.cs.style, kp ? { idx: +kp[0], minor: kp[1] === '1' } : null))], 2.4); }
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
      if (r.name !== 'c') state.origin = location.hash || '#/'; else if (el.closest('.side')) state.origin = '#/';
      go('/' + a); return;
    }
    if ((a = el.getAttribute('data-filter'))) { state.filter = a; refreshList(); return; }
    if (el.hasAttribute('data-kf')) { state.kf = el.getAttribute('data-kf'); refreshList(); return; }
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
    if (state.pres && !$('.sheet-bg')) {
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); presKey(1); return; }
      if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); presKey(-1); return; }
    }
    if (k === 'm' || k === 'M') { if (r.name === 'c' && state.byId[r.id]) { state.panel = 'tempo'; state.lastTab = 'tempo'; keepScroll(function () {}); } else go('/metronomo'); return; }
    if (k === 'r' || k === 'R') { doAct(r.name === 'c' && state.byId[r.id] ? 'panel-open' : 'recursos', r.id); return; }
    if (k === 'c' || k === 'C') { doAct(r.name === 'c' && state.byId[r.id] ? 'panel-circulo' : 'circulo', r.id); return; }
    if (r.name !== 'c' || !state.byId[r.id]) return;
    if (!VI && G0 === 'bateria' && k !== ']' && k !== '[') return;   // la vista de batería no usa los atajos de tono ni de escenario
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
  document.addEventListener('toggle', function (e) { var t = e.target; if (t && t.getAttribute && t.getAttribute('data-trk')) state.trOpen[t.getAttribute('data-trk')] = t.open; }, true);
  document.addEventListener('keydown', function (e) { var t = e.target; if (t && t.classList && t.classList.contains('ck') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); t.click(); } });
  var wasWide = isWide(), fitT = 0;
  window.addEventListener('resize', function () {
    var w = isWide(); if (w !== wasWide) { wasWide = w; render(); return; }
    measureTools(); clearTimeout(fitT); fitT = setTimeout(fitSong, 120);   // al hacer zoom o girar la pantalla se vuelve a ajustar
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
  refreshCantos(false);
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
