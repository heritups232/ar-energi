/*
 * E-Modul Energi Terbarukan: mode AR berbasis penanda untuk objek 3D (Three.js r128).
 * Setiap objek punya penanda unik (pola ARToolKit melalui AR.js 3.4.5). Kamera HP membaca
 * penanda objek ini, lalu objek 3D yang sama dengan mode 3D digambar di atas penanda.
 * Bila kamera melihat penanda objek lain, halaman pindah ke objek itu.
 * Berkas ini dimuat sesudah three.min.js dan sebelum skrip halaman objek.
 */
(function () {
  'use strict';
  if (window.EmodulAR || !window.THREE) return;
  var me = document.currentScript;
  var BASE = me && me.src ? me.src.replace(/[^\/?#]*([?#].*)?$/, '') : 'ar/';
  var Q = new URLSearchParams(location.search);
  var AR = window.EmodulAR = { active: false, scale: 1, rotY: 0, base: BASE };
  var NAMA = {
    'pltmh': 'Sistem PLTMH', 'turbin': 'Turbin Air', 'lab': 'Lab Energi & Daya', 'generator': 'Generator',
    'generator-lab': 'Generator Lab', 'plts': 'PLTS (Surya)', 'pltb': 'PLTB (Angin)', 'pltbm': 'PLTBm (Biomassa)',
    'pltbg': 'PLTBg (Biogas)', 'pltsa': 'PLTSa (Sampah)', 'pltp': 'PLTP (Panas Bumi)', 'plta': 'PLTA (Bendungan)'
  };
  var KEY = window.EMODUL_AR_KEY || decodeURIComponent((location.pathname.split('/').pop() || '').replace(/\.html?$/i, ''));
  if (!NAMA[KEY]) KEY = 'pltmh';
  AR.key = KEY; AR.nama = NAMA;

  /* Halaman yang disajikan Apps Script tidak boleh membuka kamera: tombol membuka situs AR di tab baru */
  if (window.EMODUL_AR_LINK) {
    var st0 = document.createElement('style');
    st0.textContent = '#arBtn{background:#0f7b6c!important;color:#fff!important;border-color:#0f7b6c!important;display:inline-flex;align-items:center;gap:6px;' +
      'font-weight:700;text-decoration:none}#arBtn svg{width:18px;height:18px;flex:none}';
    document.head.appendChild(st0);
    var addLink = function () {
      var a = document.createElement('button');
      a.id = 'arBtn'; a.type = 'button'; a.title = 'Membuka kamera HP di tab baru';
      a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span>Mode AR (kamera)</span>';
      a.addEventListener('click', function () {
        var w = window.open(window.EMODUL_AR_LINK, '_blank');
        if (!w) { try { window.top.location.href = window.EMODUL_AR_LINK; } catch (e) { location.href = window.EMODUL_AR_LINK; } }
      });
      var tools = document.getElementById('tools'), wl = document.getElementById('wl');
      if (tools) { if (wl && wl.parentNode === tools) wl.insertAdjacentElement('afterend', a); else tools.insertBefore(a, tools.firstChild); }
      else { a.style.cssText = 'position:fixed;right:12px;top:12px;z-index:50;padding:10px 14px;border-radius:20px;border:0'; document.body.appendChild(a); }
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addLink); else addLink();
    return;
  }

  /* ---------- 1. tangkap renderer, scene, dan kamera halaman ---------- */
  // r128 memasang render() pada tiap objek renderer, jadi konstruktornya dibungkus
  var Orig = THREE.WebGLRenderer;
  function Wrapped(params) {
    var r = new Orig(params), render0 = r.render;
    r.render = function (scene, camera) {
      if (!AR.r && scene && scene.isScene && camera && camera.isPerspectiveCamera) {
        AR.r = r; AR.scene = scene; AR.cam = camera;
        if (AR.onCapture) { var f = AR.onCapture; AR.onCapture = null; setTimeout(f, 0); }
      }
      if (AR.active && scene === AR.scene) frame();
      return render0.call(r, scene, camera);
    };
    return r;
  }
  Wrapped.prototype = Orig.prototype;
  THREE.WebGLRenderer = Wrapped;

  /* ---------- 2. tampilan: tombol, panel status, gaya mode AR ---------- */
  var css = '' +
    'html.ar-on{background:#000!important}html.ar-on body{background:transparent!important}' +
    '#arjs-video{position:fixed!important;inset:0!important;top:0!important;left:0!important;width:100vw!important;height:100vh!important;' +
    'margin:0!important;object-fit:cover;z-index:-1!important;background:#000}' +
    'html.ar-on #prin,html.ar-on header{display:none!important}' +
    'html.ar-on #tools{display:none!important}html.ar-on.ar-tools #tools{display:flex!important}' +
    'html.ar-on #info{display:none!important}html.ar-on.ar-info #info{display:block!important;max-height:26vh;overflow:auto;cursor:pointer}html.ar-on.ar-lost #labels{visibility:hidden}' +
    '#arBtn{background:#0f7b6c!important;color:#fff!important;border-color:#0f7b6c!important;display:inline-flex;align-items:center;gap:6px;font-weight:700}' +
    '#arBtn svg{width:18px;height:18px;flex:none}' +
    '#arHud{position:fixed;left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);z-index:60;display:none;flex-direction:column;align-items:center;gap:8px;' +
    'width:min(560px,calc(100vw - 20px));font-family:"Trebuchet MS",system-ui,sans-serif;pointer-events:none}' +
    'html.ar-on #arHud,#arHud.show{display:flex}' +
    '#arMsg{pointer-events:auto;background:rgba(15,40,52,.88);color:#fff;border-radius:14px;padding:7px 12px;font-size:13px;line-height:1.3;text-align:center;' +
    'display:flex;align-items:center;gap:10px;box-shadow:0 4px 14px rgba(0,0,0,.25)}' +
    '#arMsg.hide{display:none}#arMsg img{width:40px;height:40px;border-radius:4px;background:#fff;flex:none}#arMsg.ok{background:rgba(15,123,108,.9)}#arMsg.err{background:rgba(170,40,40,.92)}' +
    '#arBar{pointer-events:auto;display:flex;flex-wrap:wrap;justify-content:center;gap:5px}' +
    '#arBar button{min-height:38px;min-width:40px;padding:0 10px;border-radius:19px;border:0;background:rgba(255,255,255,.94);color:#123;font:700 13px "Trebuchet MS",system-ui,sans-serif;' +
    'box-shadow:0 2px 8px rgba(0,0,0,.25);cursor:pointer}#arBar button.x{background:#c0392b;color:#fff}' +
    '#arSheet{position:fixed;inset:0;z-index:70;background:rgba(10,20,26,.72);display:none;align-items:center;justify-content:center;padding:16px}' +
    '#arSheet.show{display:flex}#arSheet>div{background:#fff;border-radius:16px;max-width:420px;width:100%;padding:16px;text-align:center;font:15px/1.45 "Trebuchet MS",system-ui,sans-serif;color:#123}' +
    '#arSheet img{width:min(300px,70vw);height:auto;display:block;margin:10px auto}#arSheet a,#arSheet button{display:inline-block;margin:4px;padding:9px 14px;border-radius:18px;border:0;' +
    'background:#0f7b6c;color:#fff;font-weight:700;text-decoration:none;cursor:pointer}#arSheet button.alt{background:#e7eef1;color:#123}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  var CAM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  var MARK = BASE + 'penanda/' + KEY + '.png';
  var MSG_CARI = 'Arahkan kamera ke penanda AR <b>' + NAMA[KEY] + '</b> di e-modul.';

  function el(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    return e;
  }
  var hud, msg, sheet;
  function buildUI() {
    var btn = el('button', { id: 'arBtn', type: 'button' }, CAM_ICON + '<span>Mode AR (kamera)</span>');
    btn.addEventListener('click', function () { AR.active ? stop() : start(); });
    var tools = document.getElementById('tools');
    if (tools) {
      var wl = document.getElementById('wl');
      if (wl && wl.parentNode === tools) wl.insertAdjacentElement('afterend', btn); else tools.insertBefore(btn, tools.firstChild);
    } else {
      btn.style.cssText = 'position:fixed;right:12px;top:12px;z-index:50;padding:10px 14px;border-radius:20px;border:0';
      document.body.appendChild(btn);
    }
    hud = el('div', { id: 'arHud' });
    msg = el('div', { id: 'arMsg', role: 'status', 'aria-live': 'polite' });
    var bar = el('div', { id: 'arBar' });
    [['x', 'Keluar', stop], ['', '−', function () { zoom(1 / 1.25); }], ['', '+', function () { zoom(1.25); }],
     ['', 'Label', toggleLabels],
     ['', 'Alat', function () { document.documentElement.classList.toggle('ar-tools'); }],
     ['', 'Penanda', showSheet]].forEach(function (b) {
      var x = el('button', { type: 'button', 'class': b[0] }, b[1]);
      if (b[1] === '−') x.setAttribute('aria-label', 'Perkecil objek');
      if (b[1] === '+') x.setAttribute('aria-label', 'Perbesar objek');
      x.addEventListener('click', b[2]); bar.appendChild(x);
    });
    hud.appendChild(msg); hud.appendChild(bar); document.body.appendChild(hud);
    sheet = el('div', { id: 'arSheet' }, '<div><b>Penanda AR ' + NAMA[KEY] + '</b><p>Penanda ini ada di kotak <i>Ayo Jelajahi AR</i> pada e-modul. ' +
      'Tampilkan e-modul di layar laptop atau cetak gambar ini, lalu arahkan kamera HP ke sana. Penanda objek lain juga bisa dipindai.</p>' +
      '<img alt="Penanda AR ' + NAMA[KEY] + '" src="' + MARK + '"><a href="' + MARK + '" target="_blank" rel="noopener">Buka gambar penanda</a>' +
      '<a href="pindai.html">Pemindai AR</a>' +
      '<button type="button" class="alt">Tutup</button></div>');
    sheet.querySelector('button').addEventListener('click', function () { sheet.classList.remove('show'); });
    sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.classList.remove('show'); });
    document.body.appendChild(sheet);
  }
  function showSheet() { sheet.classList.add('show'); }
  function lblBtn() { return document.getElementById('bLbl'); }
  function toggleLabels() { var b = lblBtn(); if (b) b.click(); }
  // kartu keterangan muncul saat siswa mengetuk bagian objek, ketuk kartu untuk menutup
  function watchInfo() {
    var info = document.getElementById('info'); if (!info || !window.MutationObserver) return;
    new MutationObserver(function () { if (AR.active && !AR.quiet) document.documentElement.classList.add('ar-info'); })
      .observe(info, { childList: true, subtree: true, characterData: true });
    info.addEventListener('click', function () { if (AR.active) document.documentElement.classList.remove('ar-info'); });
  }
  function say(text, kind, withMark) {
    if (!msg) return;
    msg.className = kind || '';
    msg.innerHTML = (withMark ? '<img alt="" src="' + MARK + '">' : '') + '<span>' + text + '</span>';
    hud.classList.add('show');
  }
  function zoom(f) { AR.scale = Math.min(5, Math.max(0.25, AR.scale * f)); }

  /* ---------- 3. memuat pustaka AR hanya saat dibutuhkan ---------- */
  function loadLib(cb) {
    if (window.THREEx && THREEx.ArToolkitContext) return cb();
    var s = document.createElement('script');
    s.src = BASE + 'ar-threex.js';
    s.onload = function () { window.THREEx && THREEx.ArToolkitContext ? cb() : fail('Pustaka AR tidak lengkap.'); };
    s.onerror = function () { fail('Pustaka AR gagal dimuat. Periksa koneksi internet lalu coba lagi.'); };
    document.head.appendChild(s);
  }

  /* ---------- 4. mulai dan berhenti ---------- */
  var saved = null;
  function start() {
    if (AR.active || AR.starting) return;
    if (!AR.r) { AR.onCapture = start; return; }
    var test = Q.get('uji');
    if (!test) {
      if (!window.isSecureContext) return fail('Mode AR harus dibuka lewat alamat https.');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fail('Browser ini tidak bisa membuka kamera. Coba Chrome (Android) atau Safari (iPhone).');
    }
    AR.starting = true;
    say('Menyiapkan kamera…');
    loadLib(function () {
      try { setup(test); } catch (e) { fail('Mode AR gagal dimulai: ' + e.message); }
    });
  }
  function setup(test) {
    var land = innerWidth > innerHeight;
    var src = AR.src = new THREEx.ArToolkitSource(test ? { sourceType: 'image', sourceUrl: test, sourceWidth: 640, sourceHeight: 480 } :
      { sourceType: 'webcam', sourceWidth: land ? 640 : 480, sourceHeight: land ? 480 : 640 });
    src.init(function () {
      var v = src.domElement;
      if (test) return dimsReady();
      v.setAttribute('playsinline', ''); v.muted = true;
      var go = function () { v.removeEventListener('loadedmetadata', go); var p = v.play(); if (p && p.catch) p.catch(function () {}); };
      if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go);
      var wait = function () {
        if (v.videoWidth > 0) dimsReady(); else setTimeout(wait, 100);
      };
      wait();
    }, function (err) {
      var n = err && err.name;
      if (n === 'NotAllowedError' || n === 'SecurityError') fail('Izin kamera ditolak. Izinkan kamera untuk situs ini di pengaturan browser, lalu tekan Mode AR lagi.');
      else if (n === 'NotFoundError' || n === 'OverconstrainedError') fail('Kamera tidak ditemukan di perangkat ini.');
      else if (n === 'NotReadableError') fail('Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu lalu coba lagi.');
      else fail('Kamera tidak bisa dibuka (' + ((err && (err.message || err.name)) || 'kesalahan tidak dikenal') + ').');
    });
  }
  function dimsReady() {
    var ctx = AR.ctx = new THREEx.ArToolkitContext({
      cameraParametersUrl: BASE + 'camera_para.dat', detectionMode: 'mono', maxDetectionRate: 30,
      canvasWidth: 640, canvasHeight: 480
    });
    ctx.init(function () {
      AR.P = ctx.getProjectionMatrix();
      orient();
    });
    AR.marker = new THREE.Group();
    AR.mc = new THREEx.ArMarkerControls(ctx, AR.marker, {
      type: 'pattern', patternUrl: BASE + 'penanda/' + KEY + '.patt', changeMatrixMode: 'modelViewMatrix',
      smooth: true, smoothCount: 5, smoothTolerance: 0.01, smoothThreshold: 2
    });
    // penanda objek lain: bila terbaca beberapa bingkai berturut-turut, pindah ke halaman objek itu
    AR.others = Object.keys(NAMA).filter(function (k) { return k !== KEY; }).map(function (k) {
      var g = new THREE.Group();
      new THREEx.ArMarkerControls(ctx, g, { type: 'pattern', patternUrl: BASE + 'penanda/' + k + '.patt', changeMatrixMode: 'modelViewMatrix' });
      return { key: k, g: g, n: 0 };
    });
    enter();
  }
  function orient() {
    var v = AR.src && AR.src.domElement; if (!v) return;
    var W = v.videoWidth || v.naturalWidth || v.width, H = v.videoHeight || v.naturalHeight || v.height;
    AR.portrait = H > W;
    var c = AR.ctx && AR.ctx.arController;
    if (c) { c.orientation = AR.portrait ? 'portrait' : 'landscape'; if (c.options) c.options.orientation = c.orientation; }
  }
  addEventListener('resize', function () { if (AR.active) setTimeout(orient, 300); });

  function enter() {
    var R = AR.r, scene = AR.scene, cam = AR.cam;
    saved = { fog: scene.fog, pr: R.getPixelRatio(), hidden: [], cam: cam.position.clone() };
    scene.fog = null;
    R.setPixelRatio(1);
    // diorama persegi di sekitar titik fokus kamera halaman; bagian di luar persegi dipotong (clipping)
    var box = new THREE.Box3(), tmp = new THREE.Box3(), sph = new THREE.Sphere(), cx, cz, Rc;
    scene.updateMatrixWorld(true);
    if (AR.core0) { cx = AR.core0.t.x; cz = AR.core0.t.z; Rc = 1.3 * AR.core0.z; }
    scene.traverse(function (o) {
      if (o.isSprite && o.visible) { o.visible = false; saved.hidden.push(o); return; }   // cahaya matahari dan kabut
      if (!o.isMesh || !o.visible || !o.geometry) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      if (sph.radius > 900) { o.visible = false; saved.hidden.push(o); return; }
      if (o.isInstancedMesh) return;
      tmp.setFromObject(o); if (tmp.isEmpty()) return;
      if (Rc && (tmp.max.x < cx - Rc || tmp.min.x > cx + Rc || tmp.max.z < cz - Rc || tmp.min.z > cz + Rc)) return;
      box.union(tmp);
    });
    if (box.isEmpty()) box.set(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 50, 50));
    if (!Rc) {
      var c0 = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      cx = c0.x; cz = c0.z; Rc = Math.max(sz.x, sz.z) / 2;
    }
    AR.center = new THREE.Vector3(cx, Math.max(box.min.y, -Rc), cz);
    AR.k0 = 1 / Math.max(Rc, 1e-3);                         // persegi diorama = 2 x 2 lebar penanda
    saved.clip = R.clippingPlanes;
    R.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -(cx - Rc)), new THREE.Plane(new THREE.Vector3(-1, 0, 0), cx + Rc),
                        new THREE.Plane(new THREE.Vector3(0, 0, 1), -(cz - Rc)), new THREE.Plane(new THREE.Vector3(0, 0, -1), cz + Rc)];
    var d = saved.cam.clone().sub(AR.center);               // sisi yang sedang dilihat menghadap siswa
    AR.rotY = -Math.atan2(d.x, d.z);
    AR.scale = 1;
    // ukuran partikel (Points) dihitung dalam satuan ruang pandang: ikut diskalakan agar tidak membesar
    saved.pts = new Map();
    scene.traverse(function (o) {
      var ms = o.isPoints ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      ms.forEach(function (m) { if (m && m.sizeAttenuation !== false && !saved.pts.has(m)) saved.pts.set(m, m.size); });
    });
    document.documentElement.classList.add('ar-on', 'ar-lost');
    var lb = lblBtn(); AR.lblOff = false;               // label dimatikan dulu agar diorama kecil tidak penuh tulisan
    if (lb && lb.classList.contains('on')) { AR.quiet = true; lb.click(); AR.lblOff = true; setTimeout(function () { AR.quiet = false; }, 50); }
    AR.active = true; AR.starting = false; AR.seen = null;
    var b = document.getElementById('arBtn'); if (b) b.lastChild.textContent = 'Keluar mode AR';
    say(MSG_CARI, '', true);
  }
  function stop() {
    if (AR.src && AR.src.domElement) {
      var v = AR.src.domElement;
      if (v.srcObject && v.srcObject.getTracks) v.srcObject.getTracks().forEach(function (t) { t.stop(); });
      if (v.parentNode) v.parentNode.removeChild(v);
    }
    var cv = AR.ctx && AR.ctx.arController && AR.ctx.arController.canvas;
    if (cv && cv.parentNode) cv.parentNode.removeChild(cv);
    var was = AR.active;
    AR.active = false; AR.starting = false; AR.src = AR.ctx = AR.mc = AR.marker = AR.P = AR.others = null;
    document.documentElement.classList.remove('ar-on', 'ar-lost', 'ar-tools', 'ar-info');
    if (hud) hud.classList.remove('show');
    var b = document.getElementById('arBtn'); if (b) b.lastChild.textContent = 'Mode AR (kamera)';
    if (!was || !saved) return;
    var lb = lblBtn(); if (AR.lblOff && lb && !lb.classList.contains('on')) lb.click(); AR.lblOff = false;
    var R = AR.r, scene = AR.scene, cam = AR.cam;
    scene.fog = saved.fog; scene.visible = true;
    saved.hidden.forEach(function (o) { o.visible = true; });
    saved.pts.forEach(function (sz, m) { m.size = sz; });
    R.clippingPlanes = saved.clip || [];
    R.setPixelRatio(saved.pr);
    cam.matrixAutoUpdate = true; cam.position.copy(saved.cam);
    dispatchEvent(new Event('resize'));                    // halaman menghitung ulang proyeksi kamera 3D
    saved = null;
  }
  function fail(text) {
    AR.starting = false;
    if (AR.active || AR.src) stop();
    say(text, 'err');
    if (hud) hud.classList.add('show');
    setTimeout(function () { if (!AR.active && hud) hud.classList.remove('show'); }, 9000);
  }

  /* ---------- 5. setiap bingkai: deteksi penanda, lalu atur kamera Three.js ---------- */
  var mF = new THREE.Matrix4(), mS = new THREE.Matrix4(), mR = new THREE.Matrix4(), mT = new THREE.Matrix4(), mMV = new THREE.Matrix4();
  // ARToolKit (AR.js 3.4.5) menaruh bingkai potret selebar 360 px di tengah kanvas 640x480 (tanpa diputar)
  var mP = new THREE.Matrix4(), mPort = new THREE.Matrix4().makeScale(640 / 360, 1, 1), mK = new THREE.Matrix4();
  function frame() {
    var src = AR.src, ctx = AR.ctx;
    if (src && src.ready && ctx && ctx.arController) ctx.update(src.domElement);
    var seen = !!(AR.marker && AR.marker.visible && AR.P);
    AR.scene.visible = seen;
    if (!seen && AR.others && !AR.going) {
      AR.others.forEach(function (o) { o.n = o.g.visible ? o.n + 1 : 0; });
      var hit = AR.others.filter(function (o) { return o.n >= 8; })[0];
      if (hit) {
        AR.going = hit.key;
        say('Penanda <b>' + NAMA[hit.key] + '</b> terbaca. Membuka objeknya…', 'ok');
        setTimeout(function () { location.href = encodeURIComponent(hit.key) + '.html?mode=ar'; }, 700);
        return;
      }
    }
    if (seen !== AR.seen) {
      AR.seen = seen;
      document.documentElement.classList.toggle('ar-lost', !seen);
      clearTimeout(AR.hideT);
      if (seen) {
        say('Penanda terbaca. Geser layar untuk memutar, ketuk bagian objek untuk keterangan.', 'ok');
        AR.hideT = setTimeout(function () { if (AR.seen) msg.classList.add('hide'); }, 3500);
      } else say(MSG_CARI, '', true);
    }
    if (!seen) return;
    // adegan -> penanda: geser ke pusat dasar, putar, skala ke ukuran penanda
    mT.makeTranslation(-AR.center.x, -AR.center.y, -AR.center.z);
    mR.makeRotationY(AR.rotY);
    var k = AR.k0 * AR.scale; mS.makeScale(k, k, k);
    if (saved && saved.pts) saved.pts.forEach(function (sz, m) { m.size = sz * k; });
    mF.copy(mS).multiply(mR).multiply(mT);
    mMV.copy(AR.marker.matrix).multiply(mF);               // kamera <- adegan
    var cam = AR.cam;
    cam.matrixAutoUpdate = false;
    cam.matrixWorldInverse.copy(mMV);
    cam.matrix.copy(mMV).invert(); cam.matrixWorld.copy(cam.matrix);
    // proyeksi: kanvas ARToolKit 640x480 -> bingkai video utuh -> layar (object-fit: cover)
    var v = src.domElement;
    var W = v.videoWidth || v.naturalWidth || v.width, H = v.videoHeight || v.naturalHeight || v.height;
    mP.copy(AR.P);
    if (AR.portrait) mP.premultiply(mPort);
    var Ww = innerWidth, Hw = innerHeight, s = Math.max(Ww / W, Hw / H);
    mK.makeScale(W * s / Ww, H * s / Hw, 1);
    mP.premultiply(mK);
    cam.projectionMatrix.copy(mP);
    cam.projectionMatrixInverse.copy(mP).invert();
    if (DEBUG) debugCorners();
  }
  var DEBUG = Q.has('debug');
  function debugCorners() {
    var out = [], v4 = new THREE.Vector4();
    [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(function (c) {
      v4.set(c[0], 0, c[1], 1).applyMatrix4(AR.marker.matrix).applyMatrix4(mP);
      out.push([(v4.x / v4.w * 0.5 + 0.5) * innerWidth, (-v4.y / v4.w * 0.5 + 0.5) * innerHeight]);
    });
    var land = [];
    [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].forEach(function (c) {
      v4.set(c[0], 0, c[1], 1).applyMatrix4(AR.marker.matrix).applyMatrix4(AR.P);
      land.push([v4.x / v4.w, v4.y / v4.w]);
    });
    AR.dbg = { corners: out, land: land, portrait: AR.portrait, t: Date.now() };
  }

  /* geser satu jari di layar = memutar objek di atas penanda */
  var drag = null;
  addEventListener('pointerdown', function (e) { if (AR.active && e.target && e.target.tagName === 'CANVAS') drag = { x: e.clientX, id: e.pointerId, n: 0 }; }, true);
  addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id || !AR.active) return;
    var dx = e.clientX - drag.x; drag.x = e.clientX; drag.n += Math.abs(dx);
    AR.rotY += dx * 0.012;
  }, true);
  addEventListener('pointerup', function () { drag = null; }, true);
  addEventListener('pointercancel', function () { drag = null; }, true);

  function boot() {
    // titik fokus dan jarak kamera awal halaman (variabel global tgt dan zoom pada objek 3D e-modul)
    try {
      var g = (0, eval)('[typeof tgt!=="undefined"&&tgt&&tgt.isVector3?tgt.clone():null, typeof zoom==="number"?zoom:null]');
      if (g[0] && g[1]) AR.core0 = { t: g[0], z: g[1] };
    } catch (e) {}
    buildUI(); watchInfo();
    if (Q.get('mode') === 'ar') start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
