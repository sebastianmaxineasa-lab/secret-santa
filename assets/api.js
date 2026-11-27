/* Legătura cu serverul (Google Apps Script) sau, dacă nu e configurat, cu backend-ul demonstrativ din browser. */
(function () {
  'use strict';

  var cfg = window.SANTA_CONFIG || {};
  var apiUrl = String(cfg.apiUrl || '').trim();
  var demo = !apiUrl;
  // Cheia se schimbă când se schimbă datele implicite ale demo-ului, ca browserele să nu păstreze varianta veche.
  var DEMO_KEY = 'secret-santa-demo-v2';
  try { window.localStorage.removeItem('secret-santa-demo-v1'); } catch (e) { /* ignorăm */ }
  var memoryDb = null;
  var memoryFails = {};

  function freshDemoDb() {
    return {
      settings: {
        title: 'Secret Santa 2026',
        budget: '100 de lei',
        date: 'Joi, 17 decembrie, la masa festivă a Fundației',
        message: 'Înscrie-te până pe 12 decembrie. Pe 13 pornesc tragerea și fiecare intră aici să vadă cui îi face cadou.',
        state: 'open'
      },
      participants: []
    };
  }

  function loadDemo() {
    try {
      var raw = window.localStorage.getItem(DEMO_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* stocare indisponibilă: folosim memoria */ }
    return memoryDb ? JSON.parse(JSON.stringify(memoryDb)) : freshDemoDb();
  }

  function saveDemo(db) {
    memoryDb = JSON.parse(JSON.stringify(db));
    try { window.localStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch (e) { /* ignorăm */ }
  }

  // În demo nu e nevoie de criptografie reală.
  function demoHash(text) {
    var h1 = 0x811c9dc5, h2 = 0x01000193;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 + c, 2246822519) >>> 0;
    }
    return h1.toString(16) + h2.toString(16);
  }

  var demoEnv = {
    adminPassword: 'demo',
    now: function () { return new Date().toISOString(); },
    random: Math.random,
    randomId: function () { return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4); },
    hash: demoHash,
    failures: {
      get: function (k) { return memoryFails[k] || 0; },
      inc: function (k) { memoryFails[k] = (memoryFails[k] || 0) + 1; },
      reset: function (k) { delete memoryFails[k]; }
    }
  };

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function callDemo(action, payload) {
    return wait(220).then(function () {
      var db = loadDemo();
      var out = window.SantaCore.handle(action, payload || {}, db, demoEnv);
      if (out.changed) saveDemo(db);
      return JSON.parse(JSON.stringify(out.response));
    });
  }

  function callServer(action, payload) {
    var body = Object.assign({}, payload || {}, { action: action });
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 30000) : null;
    // Fără antete speciale: corpul pleacă drept text/plain, ca Google să nu ceară o verificare CORS în plus.
    return fetch(apiUrl, { method: 'POST', body: JSON.stringify(body), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .catch(function () {
        return { ok: false, error: 'Nu mă pot conecta la server. Verifică internetul și încearcă din nou.' };
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  function call(action, payload) {
    return demo ? callDemo(action, payload) : callServer(action, payload);
  }

  var sampleNames = [
    ['Ana Popescu', 'O carte bună de citit în vacanță sau o cană mare pentru ceai.'],
    ['Bogdan Ionescu', 'Orice are legătură cu cafeaua. Sau șosete amuzante.'],
    ['Cristina Țurcanu', ''],
    ['Dan Munteanu', 'Un puzzle de 1000 de piese, ciocolată neagră.'],
    ['Elena Rusu', 'Plante mici de birou, lumânări parfumate.'],
    ['Ștefan Bălan', 'Un joc de societate pentru 2–4 persoane.']
  ];

  function seedDemo() {
    var chain = Promise.resolve();
    sampleNames.forEach(function (s) {
      chain = chain.then(function () { return callDemo('register', { name: s[0], pin: '1234', wishlist: s[1] }); });
    });
    return chain;
  }

  function resetDemo() {
    memoryDb = null;
    memoryFails = {};
    try { window.localStorage.removeItem(DEMO_KEY); } catch (e) { /* ignorăm */ }
  }

  window.SantaApi = {
    call: call,
    demo: demo,
    storageKey: 'secret-santa:' + (demo ? 'demo' : apiUrl.slice(-24)),
    seedDemo: seedDemo,
    resetDemo: resetDemo
  };
})();
