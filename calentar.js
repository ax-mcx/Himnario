/* Calentar: ejercicios para soltar antes de tocar o cantar (batería, voz, piano y vientos).
   Se baja solo cuando alguien abre «Calentar», así no pesa en la carga normal de la app. Todo funciona sin internet y sin archivos de audio. */
(function () {
  'use strict';
  var B = window.AXB; if (!B || window.AXCAL) return;
  var LS = B.LS, esc = B.esc;
  var NAMES = ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'];
  function nn(m) { return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }
  var MAJ = [0, 2, 4, 5, 7, 9, 11], LET = 'CDEFGAB';

  /* ---------- lo que se guarda en este dispositivo ---------- */
  var S = LS.get('wu', null) || {};
  S.bpm = S.bpm || { bat: 80, pia: 60, vie: 72 };
  if (S.pulse === undefined) S.pulse = true;
  S.pkey = S.pkey || 0; S.wkey = S.wkey || 0; S.phands = S.phands || 'ab'; S.pex = S.pex || 'han'; S.wex = S.wex || 'esc'; S.vroot = S.vroot || 0;
  function save() { LS.set('wu', S); }

  /* ---------- sonido: todo sale por una sola salida para poder callarlo de golpe ---------- */
  var out = null, nbuf = null;
  function ctx() {
    var a = B.audio(); if (!a) { B.toast('Este navegador no puede reproducir sonido.'); return null; }
    if (!out || out.context !== a) { out = a.createGain(); out.gain.value = 1.8; var lim = a.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 6; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.15; out.connect(lim); lim.connect(a.destination); nbuf = null; /* más volumen con límite, para que no sature */ }
    return a;
  }
  function noise(a) { if (!nbuf) { nbuf = a.createBuffer(1, Math.floor(a.sampleRate * 0.15), a.sampleRate); var d = nbuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } return nbuf; }
  function toOut(a, node, p) { if (a.createStereoPanner && p) { var sp = a.createStereoPanner(); sp.pan.value = p; node.connect(sp); sp.connect(out); } else node.connect(out); }
  // golpe de baqueta: un soplo de ruido y un cuerpo breve; R suena a la derecha y L a la izquierda
  function stroke(a, t, hand, acc) {
    var vol = acc ? 0.95 : 0.55, p = hand === 'L' ? -0.45 : 0.45, g = a.createGain(), s = a.createBufferSource(), bp = a.createBiquadFilter(), o = a.createOscillator(), og = a.createGain();
    s.buffer = noise(a); bp.type = 'bandpass'; bp.frequency.value = hand === 'L' ? 1500 : 1900; bp.Q.value = 0.9;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    s.connect(bp); bp.connect(g); toOut(a, g, p); s.start(t); s.stop(t + 0.12);
    o.type = 'triangle'; o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.06);
    og.gain.setValueAtTime(vol * 0.45, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08); o.connect(og); toOut(a, og, p); o.start(t); o.stop(t + 0.1);
  }
  function tick(a, t, strong, vol) {
    var o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = strong ? 1600 : 1000; o.connect(g); g.connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); o.start(t); o.stop(t + 0.06);
  }
  // piano ligero (dos osciladores por nota) para los ejercicios: suena limpio aunque salgan muchas notas por segundo
  function pn(a, m, t, dur, vel) {
    // los graves casi no se oyen en las bocinas del celular: se refuerzan sus armónicos (2.º a 5.º) y se sube un poco el volumen de las notas bajas
    var f = 440 * Math.pow(2, (m - 69) / 12), g = a.createGain(), end = t + Math.max(dur, 0.3), boost = 1 + Math.max(0, 64 - m) / 20, amps = [1, 0.7, 0.5, 0.3, 0.15], k, o, og;
    for (k = 0; k < amps.length; k++) { o = a.createOscillator(); og = a.createGain(); o.type = "sine"; o.frequency.value = f * (k + 1); og.gain.value = amps[k]; o.connect(og); og.connect(g); o.start(t); o.stop(end + 0.3); }
    g.connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.min(0.4, 0.16 * vel * boost), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.25);
  }
  // nota de viento: diente de sierra suave con vibrato leve
  function wind(a, m, t, dur, vol) {
    var f = 440 * Math.pow(2, (m - 69) / 12), g = a.createGain(), lp = a.createBiquadFilter(), o = a.createOscillator(), lfo = a.createOscillator(), lg = a.createGain(), end = t + Math.max(dur, 0.12);
    o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = Math.min(4200, f * 3.2); lp.Q.value = 0.5;
    lfo.frequency.value = 5; lg.gain.value = f * 0.004; lfo.connect(lg); lg.connect(o.frequency);
    o.connect(lp); lp.connect(g); g.connect(out);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16 * vol, t + 0.04); g.gain.setValueAtTime(0.14 * vol, Math.max(t + 0.05, end - 0.08)); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.06);
    o.start(t); lfo.start(t); o.stop(end + 0.1); lfo.stop(end + 0.1);
  }
  // guía para la voz: onda con muchos armónicos y una octava arriba suave; así se oye y se distingue la nota aun en las bocinas pequeñas, que casi no reproducen los graves
  function vg(a, m, t, dur, vel) {
    var f = 440 * Math.pow(2, (m - 69) / 12), g = a.createGain(), lp = a.createBiquadFilter(), end = t + Math.max(dur, 0.25), k, o, og, sp = [[f, "sawtooth", -6, 0.5], [f, "sawtooth", 6, 0.5], [f * 2, "triangle", 0, 0.45]];
    lp.type = "lowpass"; lp.frequency.value = Math.min(3200, f * 7); lp.Q.value = 0.3; lp.connect(g); g.connect(out);
    for (k = 0; k < sp.length; k++) { o = a.createOscillator(); og = a.createGain(); o.type = sp[k][1]; o.frequency.value = sp[k][0]; o.detune.value = sp[k][2]; og.gain.value = sp[k][3]; o.connect(og); og.connect(lp); o.start(t); o.stop(end + 0.15); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.42 * vel, t + 0.02); g.gain.setValueAtTime(0.38 * vel, Math.max(t + 0.03, end - 0.1)); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.08);
  }
  function glide(a, m1, m2, t, dur) {
    var o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter(); o.type = "sawtooth"; lp.type = "lowpass"; lp.frequency.value = 2600;
    o.frequency.setValueAtTime(440 * Math.pow(2, (m1 - 69) / 12), t); o.frequency.exponentialRampToValueAtTime(440 * Math.pow(2, (m2 - 69) / 12), t + dur / 2); o.frequency.exponentialRampToValueAtTime(440 * Math.pow(2, (m1 - 69) / 12), t + dur);
    o.connect(lp); lp.connect(g); g.connect(out); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.42, t + 0.1); g.gain.setValueAtTime(0.42, t + dur - 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.start(t); o.stop(t + dur + 0.05);
  }

  /* ---------- reproductor de eventos (piano, viento, voz) y de la batería ---------- */
  var PL = { on: false, tag: '', timer: 0, ev: [], i: 0, t0: 0, end: 0 };
  function busy() { return PL.on || D.on || MIC.on || BR.on; }
  var D = { on: false, id: '', timer: 0, nextT: 0, bar: -1, bpm: 0 };
  var MIC = { on: false, stream: null, src: null, an: null, buf: null, timer: 0, hist: [], lo: null, hi: null, cur: null, ac: null };
  var BR = { on: false, timer: 0 };
  function syncPlay() {
    var els = document.querySelectorAll('[data-wuplay]');
    for (var i = 0; i < els.length; i++) {
      var tag = els[i].getAttribute('data-wuplay'), on = (PL.on && PL.tag === tag) || (D.on && D.id === tag);
      els[i].textContent = on ? '■ Detener' : (els[i].getAttribute('data-lbl') || '▶︎ Tocar');
    }
  }
  function stopPlay() { clearInterval(PL.timer); PL.on = false; PL.tag = ''; PL.ev = []; }
  function stopDrums() { clearInterval(D.timer); D.on = false; D.id = ''; var st = document.getElementById('wu-st'); if (st) st.textContent = ''; }
  function stopBreath() { clearInterval(BR.timer); BR.on = false; var b = document.getElementById('wu-br'); if (b) b.innerHTML = 'Toca «Empezar» y sigue el conteo.'; var g = document.querySelector('[data-wu="br"]'); if (g) g.textContent = 'Empezar'; }
  function stopAll() {
    stopPlay(); stopDrums(); micStop(); stopBreath(); B.stopAudio();
    if (out) { try { out.disconnect(); } catch (e) {} out = null; }
    syncPlay();
  }
  function plTick() {
    var a = B.audio(); if (!PL.on || !a) return;
    var lim = a.currentTime + 1.5;
    while (PL.i < PL.ev.length && PL.t0 + PL.ev[PL.i].t < lim) { var e = PL.ev[PL.i++]; e.f(a, PL.t0 + e.t); }
    if (PL.i >= PL.ev.length && a.currentTime > PL.t0 + PL.end) { stopPlay(); syncPlay(); }
  }
  function playEvents(ev, end, tag) {
    stopPlay(); stopDrums(); var a = ctx(); if (!a) return;
    PL = { on: true, tag: tag, timer: 0, ev: ev, i: 0, t0: a.currentTime + 0.12, end: end };
    PL.timer = setInterval(plTick, 120); plTick(); syncPlay();
  }

  /* ---------- tonalidades: nombre de nota para el pentagrama y número MIDI ---------- */
  // L = letra de la tónica (0 = Do), pc = nota de 0 a 11, ks = armadura (+ sostenidos, − bemoles)
  var KEYS = [{ n: 'Do', pc: 0, L: 0, ks: 0 }, { n: 'Sol', pc: 7, L: 4, ks: 1 }, { n: 'Re', pc: 2, L: 1, ks: 2 }, { n: 'La', pc: 9, L: 5, ks: 3 }, { n: 'Fa', pc: 5, L: 3, ks: -1 }, { n: 'Si♭', pc: 10, L: 6, ks: -2 }, { n: 'Mi♭', pc: 3, L: 2, ks: -3 }];
  var POCT = [4, 3, 4, 3, 4, 3, 4];     // octava de la tónica en piano (mano derecha): que casi todo caiga cerca del Do central
  function dMidi(key, oct, d) { return 12 * (oct + 1) + key.pc + 12 * Math.floor(d / 7) + MAJ[((d % 7) + 7) % 7]; }
  function dNote(key, oct, d) { var x = key.L + d; return LET[((x % 7) + 7) % 7] + (oct + Math.floor(x / 7)); }

  /* ---------- BATERÍA ---------- */
  // spec: n golpes por tiempo, mask = cuáles de esos golpes suenan, stick = manos que se repiten, acc = cada cuántos golpes lleva acento (0 = solo el primero de cada tiempo)
  function sp(n, mask, stick, acc) { return { n: n, mask: mask || null, stick: stick || 'RL', acc: acc || 0 }; }
  var DRX = [
    { id: 'esc', n: 'Escalera de subdivisiones', d: 'Un compás de negras, uno de corcheas, uno de tresillos y uno de semicorcheas; luego vuelve a empezar. Sube el tempo de a 5 cuando salga parejo.', bars: [sp(1), sp(2), sp(3, null, 'RLRLRL'), sp(4)], show: 'esc' },
    { id: 'neg', n: 'Negras', d: 'Un golpe en cada tiempo, alternando las manos. Que cada golpe suene igual de fuerte.', bars: [sp(1)], show: 'bar1' },
    { id: 'cor', n: 'Corcheas', d: 'Dos golpes por tiempo, alternando las manos.', bars: [sp(2)], show: 'bar2' },
    { id: 'tres', n: 'Tresillos de corchea', d: 'Tres golpes por tiempo (cuenta «tri-ple-te»). La mano que empieza cada tiempo va cambiando: derecha, izquierda, derecha | izquierda, derecha, izquierda.', bars: [sp(3, null, 'RLRLRL')], show: 'beat3' },
    { id: 'sem', n: 'Semicorcheas', d: 'Cuatro golpes por tiempo, alternando las manos (cuenta «1-e-y-a»).', bars: [sp(4)], show: 'beat4' },
    { id: 'gal', n: 'Galope (corchea y dos semicorcheas)', d: 'Un golpe largo y dos cortos en cada tiempo.', bars: [sp(4, [0, 2, 3], 'RLRLRL')], show: 'gal' },
    { id: 'shu', n: 'Shuffle', d: 'Es un tresillo en el que no suena el golpe de en medio. Es el balanceo del blues y de muchas baladas.', bars: [sp(3, [0, 2], 'RL')], show: 'shu' },
    { id: 'dob', n: 'Dobles (RRLL)', d: 'Dos golpes con cada mano. Los dos deben sonar iguales. Acento en el primero de cada pareja.', bars: [sp(4, null, 'RRLL', 2)], show: 'beat4' },
    { id: 'par', n: 'Paradiddle (RLRR LRLL)', d: 'Uno de los rudimentos más usados. Acento en el primer golpe de cada grupo de cuatro.', bars: [sp(4, null, 'RLRRLRLL', 4)], show: 'par' }
  ];
  function evOf(s) {
    var ev = [], i = 0, b, k;
    for (b = 0; b < 4; b++) for (k = 0; k < s.n; k++) {
      if (s.mask && s.mask.indexOf(k) < 0) continue;
      ev.push({ t: b + k / s.n, h: s.stick.charAt(i % s.stick.length), a: s.acc ? (i % s.acc === 0) : k === 0 }); i++;
    }
    return ev;
  }
  function drStaff(x) {
    var items = [], i, b, k, dd = { 1: 'q', 2: 'e', 3: 'e', 4: 's' }, N = 'B4', lab = function (s, j) { return s.stick.charAt(j % s.stick.length); };
    var run = function (s, beats, startIdx) {
      var j = startIdx || 0;
      for (b = 0; b < beats; b++) for (k = 0; k < s.n; k++) {
        var it = { n: N, d: dd[s.n], lab: lab(s, j) }; j++;
        if (s.n === 3) { if (k === 0) it.tup = 3; if (k === 2) it.tupEnd = true; }
        items.push(it);
      }
      return j;
    };
    if (x.show === 'bar1') { run(x.bars[0], 4); items.push({ bar: 1 }); }
    else if (x.show === 'bar2') { run(x.bars[0], 4); items.push({ bar: 1 }); }
    else if (x.show === 'beat3' || x.show === 'beat4') run(x.bars[0], 1);
    else if (x.show === 'par') run(x.bars[0], 2);
    else if (x.show === 'esc') { for (i = 0; i < 4; i++) { run(x.bars[i], 1); if (i < 3) items.push({ bar: 1 }); } }
    else if (x.show === 'gal') { items.push({ n: N, d: 'e', lab: 'R' }, { n: N, d: 's', lab: 'L' }, { n: N, d: 's', lab: 'R' }); }
    else if (x.show === 'shu') { items.push({ n: N, d: 'e', tup: 3, lab: 'R' }, { r: 'e' }, { n: N, d: 'e', tupEnd: true, lab: 'L' }); }
    return B.staff({ time: x.show === 'bar1' || x.show === 'bar2' ? [4, 4] : null, items: items, end: x.show === 'bar1' || x.show === 'bar2', alt: 'Cómo se escribe el ejercicio' });
  }
  var STAFF_NOTE = { esc: 'Se muestra un tiempo de cada uno: negra, corcheas, tresillo y semicorcheas.', beat3: 'Se muestra un tiempo; se repite en cada tiempo del compás.', beat4: 'Se muestra un tiempo; se repite en cada tiempo del compás.', par: 'Se muestran dos tiempos; se repiten en el compás.', gal: 'Se muestra un tiempo; se repite en cada tiempo del compás.', shu: 'Se muestra un tiempo; se repite en cada tiempo del compás.', bar1: 'Un compás de 4/4.', bar2: 'Un compás de 4/4.' };
  function drumStart(id) {
    var a = ctx(); if (!a) return; stopPlay(); stopDrums();
    var ex = null, i; for (i = 0; i < DRX.length; i++) if (DRX[i].id === id) ex = DRX[i];
    if (!ex) return;
    D = { on: true, id: id, timer: 0, nextT: a.currentTime + 0.1, bar: -1, ex: ex, evs: ex.bars.map(evOf) };
    D.timer = setInterval(drumTick, 25); drumTick(); syncPlay();
  }
  function drumTick() {
    var a = B.audio(); if (!D.on || !a) return;
    while (D.nextT < a.currentTime + 0.18) {
      var spb = 60 / S.bpm.bat, t0 = D.nextT, i, ev;
      if (D.bar < 0) { for (i = 0; i < 4; i++) tick(a, t0 + i * spb, i === 0, 0.7); setSt('Entrada: cuenta 1 2 3 4'); }
      else {
        ev = D.evs[D.bar % D.evs.length];
        for (i = 0; i < ev.length; i++) stroke(a, t0 + ev[i].t * spb, ev[i].h, ev[i].a);
        if (S.pulse) for (i = 0; i < 4; i++) tick(a, t0 + i * spb, false, 0.12);
        setSt('Compás ' + (D.bar + 1) + (D.ex.bars.length > 1 ? ' · ' + (D.ex.id === 'esc' ? ['negras', 'corcheas', 'tresillos', 'semicorcheas'][D.bar % 4] : '') : ''), t0 - a.currentTime);
      }
      D.nextT += 4 * spb; D.bar++;
    }
  }
  function setSt(txt, wait) { setTimeout(function () { var st = document.getElementById('wu-st'); if (st && D.on) st.textContent = txt; }, Math.max(0, (wait || 0) * 1000)); }

  /* ---------- PIANO ---------- */
  var PIX = [
    { id: 'han', n: 'Tipo Hanon', d: 'Un grupo de 8 semicorcheas (1 3 4 5 6 5 4 3, contando los grados de la escala) que se repite subiendo un grado cada vez durante casi dos octavas, y luego baja. Las dos manos tocan lo mismo con una octava de distancia. Es un ejercicio inspirado en el n.º 1 de «El pianista virtuoso» de Hanon (dominio público): el original está en IMSLP.' },
    { id: 'esc', n: 'Escala de dos octavas', d: 'La escala mayor subiendo y bajando dos octavas, con las dos manos a la octava. Parejo y sin acentos.' },
    { id: 'arp', n: 'Arpegios', d: 'Tónica, tercera, quinta y octava, subiendo y bajando dos octavas. Cada nota suena clara, sin pisar la anterior.' }
  ];
  function pDegs(id) {
    var out = [], s, i;
    if (id === 'han') {
      for (s = 0; s <= 8; s++) out.push([s, s + 2, s + 3, s + 4, s + 5, s + 4, s + 3, s + 2]);
      for (s = 8; s >= 0; s--) out.push([s + 5, s + 3, s + 2, s + 1, s, s + 1, s + 2, s + 3]);
      out.push([0]);
    } else if (id === 'esc') {
      var up = []; for (i = 0; i <= 14; i++) up.push(i); out.push(up); var dn = []; for (i = 13; i >= 0; i--) dn.push(i); out.push(dn);
    } else {
      var a1 = [0, 2, 4, 7, 9, 11, 14], a2 = [11, 9, 7, 4, 2, 0]; out.push(a1); out.push(a2);
    }
    return out;
  }
  function pianoPlay() {
    var key = KEYS[S.pkey], oct = POCT[S.pkey], ex = S.pex, hands = S.phands, bpm = S.bpm.pia, cells = pDegs(ex), ev = [], t = 0;
    var step = ex === 'han' ? 15 / bpm : ex === 'esc' ? 30 / bpm : 30 / bpm;    // semicorchea (Hanon) o corchea
    cells.forEach(function (c, ci) {
      c.forEach(function (d) {
        (function (tt, dd, last) {
          ev.push({ t: tt, f: function (a, T) {
            if (hands !== 'i') pn(a, dMidi(key, oct, dd), T, step * 1.6, 0.85);
            if (hands !== 'd') pn(a, dMidi(key, oct, dd) - 12, T, step * 1.6, 0.85);
          } });
        })(t, d); t += step;
      });
    });
    ev.push({ t: t, f: function () {} });
    playEvents(ev, t + 0.8, 'pia');
  }
  function pianoStaffs() {
    var key = KEYS[S.pkey], oct = POCT[S.pkey], ex = S.pex, fing = S.pkey === 0, degs = ex === 'han' ? [0, 2, 3, 4, 5, 4, 3, 2] : ex === 'esc' ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 7, 4, 2, 0], d = ex === 'han' ? 's' : 'e';
    var fR = ex === 'han' ? ['1', '2', '3', '4', '5', '4', '3', '2'] : ex === 'esc' ? ['1', '2', '3', '1', '2', '3', '4', '5'] : null;
    var fL = ex === 'han' ? ['5', '4', '3', '2', '1', '2', '3', '4'] : ex === 'esc' ? ['5', '4', '3', '2', '1', '3', '2', '1'] : null;
    var mk = function (o, f) { return degs.map(function (x, i) { var it = { n: dNote(key, o, x), d: d }; if (fing && f) it.lab = f[i]; return it; }); };
    var h = '<div class="lbl sm">Mano derecha</div>' + B.staff({ key: key.ks, items: mk(oct, fR), alt: 'Mano derecha' });
    h += '<div class="lbl sm">Mano izquierda (una octava abajo)</div>' + B.staff({ clef: 'fa', key: key.ks, items: mk(oct - 1, fL), alt: 'Mano izquierda' });
    h += '<p class="cap">Se muestra el primer grupo de notas' + (fing ? ' con la digitación (1 = pulgar, 5 = meñique).' : '. La digitación se muestra en Do; en los otros tonos puede cambiar según las teclas negras.') + '</p>';
    return h;
  }

  /* ---------- VIENTOS ---------- */
  var WIX = [
    { id: 'lar', s: 'Largas', n: 'Notas largas', d: 'Cada nota dura 4 tiempos, bajando de la quinta a la tónica. Aire parejo, sonido sin temblar. Escucha la guía y trata de igualarla.' },
    { id: 'esc', s: 'Escala', n: 'Escala mayor, ligada', d: 'Una octava subiendo y bajando, con el aire seguido entre una nota y otra.' },
    { id: 'arp', s: 'Arpegio', n: 'Arpegio', d: 'Tónica, tercera, quinta y octava, subiendo y bajando.' },
    { id: 'ter', s: 'Terceras', n: 'Escala en terceras', d: 'Saltos de tercera dentro de la escala: 1-3, 2-4, 3-5… Ayuda a que los dedos y los intervalos salgan sin pensar.' },
    { id: 'sta', s: 'Picado', n: 'Articulación (picado)', d: 'La misma nota con la lengua: «ta-ta-ta-ta». Parejo y ligero; acento en el primero de cada cuatro.' }
  ];
  function wDegs(id) {
    var o = [], i;
    if (id === 'lar') return [[4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];      // [grado, tiempos en corcheas]
    if (id === 'esc') { for (i = 0; i <= 7; i++) o.push([i, 1]); for (i = 6; i >= 0; i--) o.push([i, 1]); o[o.length - 1][1] = 2; return o; }
    if (id === 'arp') { [0, 2, 4, 7, 4, 2, 0].forEach(function (x, j) { o.push([x, j === 6 ? 2 : 1]); }); return o; }
    if (id === 'ter') { for (i = 0; i <= 5; i++) { o.push([i, 1]); o.push([i + 2, 1]); } for (i = 5; i >= 0; i--) { o.push([i + 2, 1]); o.push([i, 1]); } o[o.length - 1][1] = 2; return o; }
    for (i = 0; i < 16; i++) o.push([4, 1]);
    return o;
  }
  function windMidi(key, d) { var vi = B.vinst(), m = dMidi(key, 4, d) - vi.w; while (m < 46) m += 12; while (m > 86) m -= 12; return m; }     // lo que suena en realidad (el instrumento escribe en otro tono)
  function windPlay() {
    var key = KEYS[S.wkey], ex = S.wex, list = wDegs(ex), bpm = S.bpm.vie, spb = 60 / bpm, ev = [], t = 0, i;
    list.forEach(function (x, j) {
      var dur = ex === 'lar' ? x[1] / 2 * spb : x[1] * spb / 2;
      (function (tt, dd, du, jj) {
        ev.push({ t: tt, f: function (a, T) { wind(a, windMidi(key, dd), T, ex === 'sta' ? du * 0.45 : du * 0.97, ex === 'sta' && jj % 4 === 0 ? 1.1 : 0.9); } });
      })(t, x[0], dur, j); t += dur;
    });
    ev.push({ t: t, f: function () {} });
    playEvents(ev, t + 0.4, 'vie');
  }
  function windStaff() {
    var key = KEYS[S.wkey], ex = S.wex, items = [], list = wDegs(ex), vi = B.vinst();
    if (ex === 'lar') list.forEach(function (x) { items.push({ n: dNote(key, 4, x[0]), d: 'w' }); });
    else if (ex === 'esc') for (var i = 0; i <= 7; i++) items.push({ n: dNote(key, 4, i), d: 'e' });
    else if (ex === 'arp') [0, 2, 4, 7].forEach(function (x) { items.push({ n: dNote(key, 4, x), d: 'e' }); });
    else if (ex === 'ter') [[0, 2], [1, 3], [2, 4], [3, 5]].forEach(function (p) { items.push({ n: dNote(key, 4, p[0]), d: 'e' }, { n: dNote(key, 4, p[1]), d: 'e' }); });
    else for (var j = 0; j < 4; j++) items.push({ n: dNote(key, 4, 4), d: 'e', lab: j === 0 ? '>' : '' });
    return B.staff({ key: key.ks, items: items, alt: 'Las primeras notas del ejercicio' }) + '<p class="cap">Tono escrito: ' + esc(key.n) + ' mayor, tal como lo lees en ' + esc(vi.n) + '. La guía suena a la altura real de tu instrumento. Se muestran las primeras notas; el ejercicio sigue igual y baja.</p>';
  }

  /* ---------- VOZ: registro vocal con el micrófono y calentamiento ---------- */
  var VT = [['Bajo', 40, 64], ['Barítono', 45, 69], ['Tenor', 48, 72], ['Contralto', 53, 77], ['Mezzosoprano', 57, 81], ['Soprano', 60, 84]];
  function vtype(lo, hi) {
    var c = (lo + hi) / 2, best = 0, bd = 99, i;
    for (i = 0; i < VT.length; i++) { var d = Math.abs((VT[i][1] + VT[i][2]) / 2 - c); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  // tono de la voz por autocorrelación normalizada (método de McLeod): da la frecuencia y qué tan clara es
  function detect(buf, sr) {
    var n = buf.length, i, rms = 0;
    for (i = 0; i < n; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / n); if (rms < 0.01) return null;
    var minL = Math.floor(sr / 1100), maxL = Math.min(Math.floor(sr / 65), n >> 1), nsdf = new Float32Array(maxL + 2), tau, acf, m, j;
    for (tau = 0; tau <= maxL + 1; tau++) {
      acf = 0; m = 0;
      for (j = 0; j < n - tau; j++) { acf += buf[j] * buf[j + tau]; m += buf[j] * buf[j] + buf[j + tau] * buf[j + tau]; }
      nsdf[tau] = m > 0 ? 2 * acf / m : 0;
    }
    var peaks = [], pos = 0, bp = -1;
    for (tau = 1; tau <= maxL; tau++) {
      if (nsdf[tau - 1] < 0 && nsdf[tau] >= 0) { pos = 1; bp = -1; }
      if (pos) {
        if (bp < 0 || nsdf[tau] > nsdf[bp]) bp = tau;
        if (nsdf[tau] > 0 && nsdf[tau + 1] < nsdf[tau] && nsdf[tau] >= nsdf[tau - 1] && tau >= minL) { /* máximo local */ }
        if (nsdf[tau + 1] < 0 || tau === maxL) { if (bp >= minL) peaks.push(bp); pos = 0; bp = -1; }
      }
    }
    if (!peaks.length) return null;
    var hi = 0; peaks.forEach(function (p) { if (nsdf[p] > hi) hi = nsdf[p]; });
    if (hi < 0.8) return null;
    var pk = peaks[0]; for (i = 0; i < peaks.length; i++) if (nsdf[peaks[i]] >= 0.9 * hi) { pk = peaks[i]; break; }
    var a0 = nsdf[pk - 1], a1 = nsdf[pk], a2 = nsdf[pk + 1], den = a0 - 2 * a1 + a2, shift = den ? 0.5 * (a0 - a2) / den : 0;
    return { f: sr / (pk + shift), c: nsdf[pk] };
  }
  function f2m(f) { return 69 + 12 * Math.log(f / 440) / Math.LN2; }
  function micStart() {
    if (MIC.on) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { B.toast('Este navegador no deja usar el micrófono. Elige tu tipo de voz a mano.'); return; }
    stopPlay(); stopDrums();
    var a = B.audio(); if (!a) return;
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (stream) {
      MIC.on = true; MIC.stream = stream; MIC.ac = a; MIC.src = a.createMediaStreamSource(stream); MIC.an = a.createAnalyser(); MIC.an.fftSize = 2048; MIC.src.connect(MIC.an);
      MIC.buf = new Float32Array(MIC.an.fftSize); MIC.hist = []; MIC.lo = null; MIC.hi = null; MIC.cur = null;
      MIC.timer = setInterval(micTick, 60); micUi();
    }).catch(function () { B.toast('No se pudo usar el micrófono. Revisa el permiso del navegador o elige tu tipo de voz a mano.'); });
  }
  function micTick() {
    if (!MIC.on) return;
    MIC.an.getFloatTimeDomainData(MIC.buf);
    var r = detect(MIC.buf, MIC.ac.sampleRate), m = r ? f2m(r.f) : null;
    if (m !== null && (m < 36 || m > 90)) m = null;
    MIC.hist.push(m); if (MIC.hist.length > 6) MIC.hist.shift();
    var ok = MIC.hist.length === 6 && MIC.hist.every(function (x) { return x !== null; }), mn = 0, mx = 0, md = null;
    if (ok) { mn = Math.min.apply(null, MIC.hist); mx = Math.max.apply(null, MIC.hist); ok = mx - mn <= 0.8; }
    if (ok) { md = Math.round((mn + mx) / 2); MIC.cur = md; if (MIC.lo === null || md < MIC.lo) MIC.lo = md; if (MIC.hi === null || md > MIC.hi) MIC.hi = md; }
    else if (m === null) MIC.cur = null;
    micUi();
  }
  function micUi() {
    var el = document.getElementById('wu-note'); if (!el) return;
    el.textContent = MIC.cur !== null ? nn(MIC.cur) : (MIC.on ? 'Canta…' : '—');
    var l = document.getElementById('wu-lo'), h = document.getElementById('wu-hi');
    if (l) l.textContent = MIC.lo !== null ? nn(MIC.lo) : '—';
    if (h) h.textContent = MIC.hi !== null ? nn(MIC.hi) : '—';
  }
  function micStop() {
    clearInterval(MIC.timer);
    try { if (MIC.stream) MIC.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
    try { if (MIC.src) MIC.src.disconnect(); } catch (e) {}
    MIC.on = false; MIC.stream = null; MIC.src = null;
  }
  function micFinish() {
    var lo = MIC.lo, hi = MIC.hi; micStop();
    if (lo === null || hi === null || hi - lo < 5) { B.toast('Casi no se escuchó tu voz. Acércate al micrófono y canta de grave a agudo.'); B.keep(function () {}); return; }
    S.voz = { lo: lo, hi: hi, tipo: vtype(lo, hi), src: 'mic' }; S.vroot = 0; save(); B.keep(function () {});
  }
  var VEX = [
    { id: 'cin', n: 'Cinco notas', d: 'Sube y baja cinco notas seguidas con «ma-ma-ma-ma-ma-ma-ma-ma-ma». Boca suelta, mandíbula relajada.', p: [0, 2, 4, 5, 7, 5, 4, 2, 0], step: 0.42, span: 7 },
    { id: 'arp', n: 'Arpegio', d: 'Tónica, tercera, quinta y vuelta, con «mi-a-mi-a-mi». Mantén el aire parejo.', p: [0, 4, 7, 4, 0], step: 0.5, span: 7 },
    { id: 'oct', n: 'Octava', d: 'Salto de octava con «u-a-u» (sube y baja). Piensa en bostezar para dar espacio arriba.', p: [0, 7, 12, 7, 0], step: 0.6, span: 12 },
    { id: 'sir', n: 'Sirena (labios o «ng»)', d: 'Un deslizamiento suave hacia arriba y hacia abajo con labios vibrando («brrr») o con «ng». Sin saltos, como una sirena.', glide: true, span: 7 }
  ];
  function vRange() { var v = S.voz; return v ? { lo: v.lo, hi: v.hi } : null; }
  function vRootLimits(span) { var r = vRange(); if (!r) return null; var lo = r.lo + 3, hi = Math.max(lo, r.hi - span - 2); return { lo: lo, hi: hi }; }
  function vRootNow(span) { var l = vRootLimits(span); if (!l) return null; return Math.max(l.lo, Math.min(l.hi, l.lo + (S.vroot || 0))); }
  function voicePlay(id, series) {
    var ex = null, i; for (i = 0; i < VEX.length; i++) if (VEX[i].id === id) ex = VEX[i];
    if (!ex) return;
    var l = vRootLimits(ex.span); if (!l) { B.toast('Primero mide tu voz o elige tu tipo de voz.'); return; }
    var roots = series ? [] : [vRootNow(ex.span)], r, ev = [], t = 0;
    if (series) for (r = vRootNow(ex.span); r <= l.hi && roots.length < 8; r++) roots.push(r);
    roots.forEach(function (root) {
      if (ex.glide) { (function (tt, rr) { ev.push({ t: tt, f: function (a, T) { glide(a, rr, rr + 7, T, 3.4); } }); })(t, root); t += 4.2; }
      else {
        ex.p.forEach(function (x) { (function (tt, mm) { ev.push({ t: tt, f: function (a, T) { vg(a, mm, T, ex.step * 0.95, 0.9); } }); })(t, root + x); t += ex.step; });
        t += 0.9;
      }
    });
    ev.push({ t: t, f: function () {} });
    playEvents(ev, t + 0.5, 'voz:' + id + (series ? ':s' : ''));
  }
  function breathGo() {
    if (BR.on) { stopBreath(); return; }
    BR.on = true; var ph = [['Inhala por la nariz', 4], ['Sostén el aire', 4], ['Suelta el aire en «ssss»', 8]], round = 1, idx = 0, left = ph[0][1], el = document.getElementById('wu-br'), btn = document.querySelector('[data-wu="br"]');
    if (btn) btn.textContent = 'Detener';
    var draw = function () { if (el) el.innerHTML = '<b>' + ph[idx][0] + '</b><span class="wu-big">' + left + '</span><small>Ronda ' + round + ' de 4</small>'; };
    draw();
    BR.timer = setInterval(function () {
      left--;
      if (left <= 0) { idx++; if (idx >= ph.length) { idx = 0; round++; } if (round > 4) { stopBreath(); if (el) el.innerHTML = '¡Listo! Cuatro rondas completas.'; return; } left = ph[idx][1]; }
      draw();
    }, 1000);
  }

  /* ---------- pantallas ---------- */
  var TABS = [['bat', 'Batería'], ['voz', 'Voz'], ['pia', 'Piano'], ['vie', 'Vientos']];
  function defTab() { var g = B.instr(); return g === 'bateria' ? 'bat' : g === 'voz' ? 'voz' : g === 'piano' ? 'pia' : (g === 'alto' || g === 'tenor' || g === 'soprano' || g === 'trompeta' || g === 'flauta') ? 'vie' : 'pia'; }
  function tempoHtml(k) {
    var v = S.bpm[k];
    return '<div class="mbig"><button class="mstep" data-wu="bpm:-5">−5</button><button class="mstep" data-wu="bpm:-1" aria-label="Más lento">−</button><div class="mnum"><span class="mbpm" id="wu-bpm">' + v + '</span><small>BPM</small></div><button class="mstep" data-wu="bpm:1" aria-label="Más rápido">+</button><button class="mstep" data-wu="bpm:5">+5</button></div>' +
      '<input id="wu-sl" data-wu="slider" type="range" min="40" max="' + (k === 'pia' ? 120 : 160) + '" value="' + v + '" aria-label="Tempo">';
  }
  function keysHtml(cur, name) {
    return '<div class="lbl sm">Tono</div><div class="pch">' + KEYS.map(function (k, i) { return '<button class="cch' + (i === cur ? ' on' : '') + '" data-wu="' + name + ':' + i + '">' + k.n + '</button>'; }).join('') + '</div>';
  }
  function playBtn(tag, lbl) { return '<button class="btn" data-wu="' + (tag.indexOf('voz:') === 0 ? 'vplay' : tag === 'pia' ? 'pplay' : tag === 'vie' ? 'wplay' : 'dplay') + ':' + tag + '" data-wuplay="' + tag + '" data-lbl="' + (lbl || '▶︎ Tocar') + '">' + (lbl || '▶︎ Tocar') + '</button>'; }
  function batHtml() {
    var h = '<div class="card"><h2>Batería</h2><p>Primero entran cuatro clics de cuenta y luego el ejercicio se repite hasta que lo detengas. La mano derecha suena a la derecha y la izquierda a la izquierda (con audífonos se nota). Empieza lento, que salga parejo, y sube el tempo de a 5.</p>' + tempoHtml('bat') +
      '<div class="mrow"><button class="btn ghost" data-wu="pulse">' + (S.pulse ? 'Pulso suave: sí' : 'Pulso suave: no') + '</button></div><p class="cap" id="wu-st" aria-live="polite"></p></div>';
    DRX.forEach(function (x) {
      h += '<div class="card wu"><h2>' + esc(x.n) + '</h2><p>' + esc(x.d) + '</p>' + drStaff(x) + '<p class="cap">' + STAFF_NOTE[x.show] + ' Las letras R y L son la mano.</p><div class="mrow">' + playBtn(x.id) + '</div></div>';
    });
    return h;
  }
  function piaHtml() {
    var h = '<div class="card"><h2>Piano</h2><p>Para soltar las manos antes de tocar: dedos parejos, muñecas sueltas y sin tensar los hombros. Empieza lento (60) y sube poco a poco.</p>' +
      '<div class="lbl sm">Ejercicio</div><div class="opt tabs wu3">' + PIX.map(function (x) { return '<button class="' + (S.pex === x.id ? 'on' : '') + '" data-wu="pex:' + x.id + '">' + x.n + '</button>'; }).join('') + '</div>' +
      '<p class="cap" style="margin:8px 0 6px">' + esc(PIX.filter(function (x) { return x.id === S.pex; })[0].d) + '</p>' +
      '<div class="lbl sm">Manos</div><div class="opt">' + [['ab', 'Las dos'], ['d', 'Derecha'], ['i', 'Izquierda']].map(function (x) { return '<button class="' + (S.phands === x[0] ? 'on' : '') + '" data-wu="ph:' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      keysHtml(S.pkey, 'pk') + tempoHtml('pia') + '<div class="mrow">' + playBtn('pia') + '</div></div>' +
      '<div class="card wu"><h2>Cómo se escribe</h2>' + pianoStaffs() + '</div>';
    return h;
  }
  function vieHtml() {
    var vi = B.vinst(), g = B.instr(), nm = (g === 'alto' || g === 'tenor' || g === 'soprano' || g === 'trompeta' || g === 'flauta') ? vi.n : 'tu instrumento de viento';
    var h = '<div class="card"><h2>Vientos</h2><p>Ejercicios para ' + esc(nm) + ': respiración abajo, notas largas, escalas y picado. Las notas se muestran como se escriben para tu instrumento (en la app de vientos, el que elegiste) y la guía suena a la altura real. Para saxofón, flauta y trompeta sirve igual.</p>' +
      '<div class="lbl sm">Ejercicio</div><div class="opt tabs wu5">' + WIX.map(function (x) { return '<button class="' + (S.wex === x.id ? 'on' : '') + '" data-wu="wex:' + x.id + '">' + x.s + '</button>'; }).join('') + '</div>' +
      '<h2 style="margin-top:14px">' + esc(WIX.filter(function (x) { return x.id === S.wex; })[0].n) + '</h2><p class="cap" style="margin:0 0 8px">' + esc(WIX.filter(function (x) { return x.id === S.wex; })[0].d) + '</p>' +
      keysHtml(S.wkey, 'wk') + tempoHtml('vie') + '<div class="mrow">' + playBtn('vie') + '</div></div>' +
      '<div class="card wu"><h2>Cómo se escribe</h2>' + windStaff() + '</div>';
    return h;
  }
  function vozHtml() {
    var v = S.voz, h = '<div class="card"><h2>1 · Tu registro vocal</h2><p>La app escucha tu voz con el micrófono (no graba nada y nada sale de tu aparato). Canta de tu nota más grave a la más aguda, sin forzar, como una sirena o nota por nota, y toca «Terminar».</p>';
    if (v) {
      var t = VT[v.tipo];
      h += '<div class="wu-res"><small>Tu voz se parece más a</small><b class="serif">' + t[0] + '</b><span>Tu rango medido: ' + nn(v.lo) + ' a ' + nn(v.hi) + (v.src === 'mic' ? '' : ' (elegido a mano)') + '</span></div>';
      if (v.src === 'mic' && v.hi - v.lo < 12) h += '<p class="cap">Tu rango medido es de menos de una octava. Si cantaste suave, vuelve a medir cantando por todo tu rango.</p>';
    }
    if (MIC.on) h += '<div class="wu-live"><b id="wu-note">Canta…</b><small>Más grave: <b id="wu-lo">—</b> · Más aguda: <b id="wu-hi">—</b></small></div><div class="mrow"><button class="btn" data-wu="mic-end">Terminar</button><button class="btn ghost" data-wu="mic-cancel">Cancelar</button></div>';
    else h += '<div class="mrow"><button class="btn" data-wu="mic-go">' + (v ? 'Medir otra vez' : '🎤 Medir mi voz') + '</button></div>';
    h += '<div class="lbl sm">O elige tu tipo de voz a mano</div><div class="pch">' + VT.map(function (x, i) { return '<button class="cch' + (v && v.tipo === i && v.src === 'man' ? ' on' : '') + '" data-wu="vt:' + i + '">' + x[0] + '</button>'; }).join('') + '</div>';
    h += '<p class="cap">Es una orientación, no un diagnóstico: el registro cambia con la hora, el cansancio y la práctica. Rangos de referencia: ' + VT.map(function (x) { return x[0] + ' ' + nn(x[1]) + '–' + nn(x[2]); }).join(' · ') + '.</p></div>';
    h += '<div class="card"><h2>2 · Respiración</h2><p>Inhala 4 segundos, sostén 4 y suelta el aire en «ssss» durante 8. Cuatro rondas. Hombros sueltos; el aire baja al abdomen.</p><div class="wu-br" id="wu-br">Toca «Empezar» y sigue el conteo.</div><div class="mrow"><button class="btn" data-wu="br">Empezar</button></div></div>';
    h += '<div class="card"><h2>3 · Calentamiento para tu voz</h2>';
    if (!v) h += '<p>Mide tu voz arriba o elige tu tipo de voz y aquí aparecen los ejercicios empezando en una nota cómoda para ti.</p>';
    else {
      h += '<p>Empieza en una nota cómoda y sube de medio en medio tono, sin llegar a tus notas más agudas. Si algo duele o se cansa la garganta, para y toma agua.</p>';
      VEX.forEach(function (x) {
        var root = vRootNow(x.span), l = vRootLimits(x.span);
        h += '<div class="wu-ex"><b class="serif">' + esc(x.n) + '</b><p>' + esc(x.d) + '</p><div class="wu-root"><button class="mstep" data-wu="vr:-1" aria-label="Medio tono más grave"' + (root <= l.lo ? ' disabled' : '') + '>−</button><span>Empieza en <b>' + nn(root) + '</b></span><button class="mstep" data-wu="vr:1" aria-label="Medio tono más agudo"' + (root >= l.hi ? ' disabled' : '') + '>+</button></div>' +
          '<div class="mrow">' + playBtn('voz:' + x.id) + '<button class="btn ghost" data-wu="vser:' + x.id + '" data-wuplay="voz:' + x.id + ':s" data-lbl="Serie ▶︎">Serie ▶︎</button></div></div>';
      });
      h += '<p class="cap">«Serie» toca el ejercicio una y otra vez subiendo medio tono cada vez (hasta 8 veces).</p>';
    }
    return h + '</div>';
  }
  function view(sub) {
    var tab = sub && TABS.some(function (x) { return x[0] === sub; }) ? sub : (S.tab || defTab()); S.tab = tab; save();
    var h = '<div class="bar"><div class="wrap"><button class="back" data-act="home">' + B.retLbl() + '</button><span></span></div></div>';
    h += '<div class="wrap song wu"><div class="eyebrow">Antes de tocar</div><h1>Calen<i>tar</i></h1><p class="sub">Unos minutos de ejercicios para soltar el cuerpo, la voz y las manos antes del ensayo o del culto. No te olvides de calentar antes de tocar.</p>';
    h += '<div class="opt tabs wu4">' + TABS.map(function (x) { return '<button class="' + (tab === x[0] ? 'on' : '') + '" data-wu="tab:' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
    h += tab === 'bat' ? batHtml() : tab === 'voz' ? vozHtml() : tab === 'pia' ? piaHtml() : vieHtml();
    h += '</div>';
    return h;
  }

  /* ---------- eventos ---------- */
  function setBpm(v) { var k = S.tab === 'pia' ? 'pia' : S.tab === 'vie' ? 'vie' : 'bat'; S.bpm[k] = Math.max(40, Math.min(k === 'pia' ? 120 : 160, Math.round(v))); save(); var e = document.getElementById('wu-bpm'), s = document.getElementById('wu-sl'); if (e) e.textContent = S.bpm[k]; if (s) s.value = S.bpm[k]; }
  function act(c, p, p2, el) {
    if (c === 'tab') { stopAll(); B.go('/calentar/' + p); }
    else if (c === 'bpm') setBpm(S.bpm[S.tab === 'pia' ? 'pia' : S.tab === 'vie' ? 'vie' : 'bat'] + parseInt(p, 10));
    else if (c === 'pulse') { S.pulse = !S.pulse; save(); el.textContent = S.pulse ? 'Pulso suave: sí' : 'Pulso suave: no'; }
    else if (c === 'dplay') { if (D.on && D.id === p) { stopAll(); } else drumStart(p); }
    else if (c === 'pex') { stopAll(); S.pex = p; save(); B.keep(function () {}); }
    else if (c === 'ph') { S.phands = p; save(); B.keep(function () {}); }
    else if (c === 'pk') { stopAll(); S.pkey = +p; save(); B.keep(function () {}); }
    else if (c === 'pplay') { if (PL.on && PL.tag === 'pia') stopAll(); else pianoPlay(); }
    else if (c === 'wex') { stopAll(); S.wex = p; save(); B.keep(function () {}); }
    else if (c === 'wk') { stopAll(); S.wkey = +p; save(); B.keep(function () {}); }
    else if (c === 'wplay') { if (PL.on && PL.tag === 'vie') stopAll(); else windPlay(); }
    else if (c === 'mic-go') { micStart(); B.keep(function () {}); setTimeout(micUi, 50); }
    else if (c === 'mic-end') { micFinish(); }
    else if (c === 'mic-cancel') { micStop(); B.keep(function () {}); }
    else if (c === 'vt') { var t = VT[+p]; S.voz = { lo: t[1] + 2, hi: t[2] - 2, tipo: +p, src: 'man' }; S.vroot = 0; save(); B.keep(function () {}); }
    else if (c === 'vr') { S.vroot = Math.max(0, (S.vroot || 0) + parseInt(p, 10)); var anyL = vRootLimits(7); if (anyL && anyL.lo + S.vroot > anyL.hi) S.vroot = anyL.hi - anyL.lo; save(); stopAll(); B.keep(function () {}); }
    else if (c === 'vplay') { if (PL.on && PL.tag === 'voz:' + p2) stopAll(); else voicePlay(p2, false); }
    else if (c === 'vser') { if (PL.on && PL.tag === 'voz:' + p + ':s') stopAll(); else voicePlay(p, true); }
    else if (c === 'br') breathGo();
  }
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-wu]') : null; if (!el || el.getAttribute('data-wu') === 'slider') return;
    var s = el.getAttribute('data-wu').split(':'); act(s[0], s[1], s[2], el);
  });
  document.addEventListener('input', function (e) { var el = e.target; if (el && el.getAttribute && el.getAttribute('data-wu') === 'slider') setBpm(+el.value); });

  window.AXCAL = { view: view, after: function () { syncPlay(); }, leave: function () { if (busy()) stopAll(); }, detect: detect, f2m: f2m, vtype: vtype, evOf: evOf, DRX: DRX, pDegs: pDegs, wDegs: wDegs, dMidi: dMidi, dNote: dNote, KEYS: KEYS };
})();
