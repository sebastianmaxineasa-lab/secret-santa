/*
 * Secret Santa — logica jocului.
 * Același cod rulează în Google Apps Script (Code.gs) și în modul demonstrativ din browser.
 * Nu depinde de nimic din exterior: primește "db" (datele) și "env" (hash, timp, aleatoriu, contor de încercări).
 */
var SantaCore = (function () {
  'use strict';

  var LIMITS = { name: 60, pinMin: 4, pinMax: 64, wishlist: 1500, title: 80, budget: 60, date: 120, message: 600, people: 300 };
  var MAX_PIN_FAILS = 5;
  var MAX_ADMIN_FAILS = 10;
  var MIN_PEOPLE = 3;

  function UserError(message) { this.message = message; }

  function fail(message) { throw new UserError(message); }

  function cleanText(value, max) {
    return String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim().slice(0, max);
  }

  function cleanName(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, LIMITS.name);
  }

  // "Ștefan Ionescu" și "stefan  ionescu" sunt considerate același nume.
  function nameKey(value) {
    return cleanName(value).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  function plural(n, one, many) {
    if (n === 1) return '1 ' + one;
    var r = n % 100;
    return (n === 0 || (r >= 1 && r <= 19)) ? n + ' ' + many : n + ' de ' + many;
  }

  function normalizeDb(db) {
    db.settings = db.settings || {};
    var s = db.settings;
    if (!s.title) s.title = 'Secret Santa';
    ['budget', 'date', 'message'].forEach(function (k) { if (s[k] == null) s[k] = ''; });
    if (s.state !== 'drawn') s.state = 'open';
    db.participants = (db.participants || []).filter(function (p) { return p && p.id; });
    db.participants.forEach(function (p) {
      ['name', 'pinHash', 'salt', 'wishlist', 'createdAt', 'target', 'drawnAt'].forEach(function (k) {
        p[k] = p[k] == null ? '' : String(p[k]);
      });
      p.id = String(p.id);
    });
  }

  function findById(db, id) {
    id = String(id == null ? '' : id);
    for (var i = 0; i < db.participants.length; i++) {
      if (db.participants[i].id === id) return db.participants[i];
    }
    return null;
  }

  function checkPinFormat(pin) {
    pin = String(pin == null ? '' : pin);
    if (pin.length < LIMITS.pinMin) fail('PIN-ul trebuie să aibă cel puțin ' + LIMITS.pinMin + ' caractere.');
    if (pin.length > LIMITS.pinMax) fail('PIN-ul poate avea cel mult ' + LIMITS.pinMax + ' de caractere.');
    return pin;
  }

  function hashPin(env, salt, pin) { return env.hash(salt + '|' + pin); }

  function newId(db, env) {
    var id;
    do { id = 'p' + env.randomId(); } while (findById(db, id));
    return id;
  }

  function authParticipant(db, env, payload) {
    var p = findById(db, payload.id);
    if (!p) fail('Nu te găsesc pe listă. Alege-ți numele din listă și încearcă din nou.');
    var key = 'p:' + p.id;
    var fails = env.failures.get(key);
    if (fails >= MAX_PIN_FAILS) {
      fail('Prea multe încercări greșite. Încearcă din nou peste 15 minute sau roagă-l pe organizator să-ți reseteze PIN-ul.');
    }
    if (hashPin(env, p.salt, String(payload.pin == null ? '' : payload.pin)) !== p.pinHash) {
      env.failures.inc(key);
      var left = MAX_PIN_FAILS - fails - 1;
      fail(left > 0
        ? 'PIN-ul nu se potrivește. Mai ai ' + plural(left, 'încercare', 'încercări') + '.'
        : 'PIN-ul nu se potrivește. Ai epuizat încercările; revino peste 15 minute.');
    }
    env.failures.reset(key);
    return p;
  }

  function authAdmin(env, payload) {
    if (!env.adminPassword) {
      fail('Parola de organizator nu e setată. Deschide Code.gs și completează ADMIN_PASSWORD.');
    }
    var fails = env.failures.get('admin');
    if (fails >= MAX_ADMIN_FAILS) fail('Prea multe încercări greșite. Încearcă din nou peste 15 minute.');
    if (String(payload.password == null ? '' : payload.password) !== String(env.adminPassword)) {
      env.failures.inc('admin');
      fail('Parola de organizator nu e corectă.');
    }
    env.failures.reset('admin');
  }

  function byName(a, b) {
    try { return a.name.localeCompare(b.name, 'ro'); } catch (e) { return a.name < b.name ? -1 : 1; }
  }

  function publicSettings(db) {
    var s = db.settings;
    return { title: s.title, budget: s.budget, date: s.date, message: s.message, state: s.state };
  }

  function publicParticipants(db) {
    return db.participants.map(function (p) {
      return { id: p.id, name: p.name, hasDrawn: !!p.drawnAt };
    }).sort(byName);
  }

  function privateView(p) {
    return { id: p.id, name: p.name, wishlist: p.wishlist, hasDrawn: !!p.drawnAt };
  }

  // Pagina organizatorului nu primește niciodată perechile, ca organizatorul să poată juca și el.
  function adminView(db) {
    return {
      settings: publicSettings(db),
      participants: db.participants.map(function (p) {
        return { id: p.id, name: p.name, wishlist: p.wishlist, createdAt: p.createdAt, hasDrawn: !!p.drawnAt };
      }).sort(byName)
    };
  }

  // Amestecă lista și formează un singur cerc: fiecare îi face cadou următorului.
  // Nimeni nu se trage pe sine și, de la 3 persoane în sus, nu există perechi care își fac cadou reciproc.
  function assignCircle(db, env) {
    var list = db.participants.slice();
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(env.random() * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    for (var k = 0; k < list.length; k++) {
      list[k].target = list[(k + 1) % list.length].id;
      list[k].drawnAt = '';
    }
  }

  var actions = {
    status: function (db) {
      return { data: { settings: publicSettings(db), participants: publicParticipants(db) } };
    },

    register: function (db, env, pl) {
      if (db.settings.state !== 'open') fail('Înscrierile s-au închis. Vorbește cu organizatorul dacă vrei să intri în joc.');
      var name = cleanName(pl.name);
      if (name.length < 2) fail('Scrie-ți numele, cel puțin 2 litere.');
      var key = nameKey(name);
      var taken = db.participants.some(function (p) { return nameKey(p.name) === key; });
      if (taken) fail('Pe listă există deja „' + name + '”. Dacă ești altă persoană, adaugă inițiala sau numele de familie.');
      var pin = checkPinFormat(pl.pin);
      if (db.participants.length >= LIMITS.people) fail('Lista e plină (maximum ' + LIMITS.people + ' de participanți).');
      var salt = 's' + env.randomId();
      var p = {
        id: newId(db, env),
        name: name,
        pinHash: hashPin(env, salt, pin),
        salt: salt,
        wishlist: cleanText(pl.wishlist, LIMITS.wishlist),
        createdAt: env.now(),
        target: '',
        drawnAt: ''
      };
      db.participants.push(p);
      return { changed: true, data: { me: privateView(p) } };
    },

    login: function (db, env, pl) {
      var p = authParticipant(db, env, pl);
      return { data: { me: privateView(p), settings: publicSettings(db) } };
    },

    draw: function (db, env, pl) {
      var p = authParticipant(db, env, pl);
      if (db.settings.state !== 'drawn') fail('Tragerea nu a început încă. Revino după ce organizatorul închide înscrierile.');
      var receiver = findById(db, p.target);
      if (!receiver || receiver.id === p.id) fail('Nu găsesc perechea ta. Anunță organizatorul.');
      var firstTime = !p.drawnAt;
      if (firstTime) p.drawnAt = env.now();
      return {
        changed: firstTime,
        data: { firstTime: firstTime, receiver: { name: receiver.name, wishlist: receiver.wishlist }, me: privateView(p) }
      };
    },

    updateWishlist: function (db, env, pl) {
      var p = authParticipant(db, env, pl);
      p.wishlist = cleanText(pl.wishlist, LIMITS.wishlist);
      return { changed: true, data: { me: privateView(p) } };
    },

    adminLogin: function (db, env, pl) {
      authAdmin(env, pl);
      return { data: adminView(db) };
    },

    adminSettings: function (db, env, pl) {
      authAdmin(env, pl);
      var s = pl.settings || {};
      var title = cleanText(s.title, LIMITS.title);
      if (!title) fail('Evenimentul are nevoie de un titlu.');
      db.settings.title = title;
      db.settings.budget = cleanText(s.budget, LIMITS.budget);
      db.settings.date = cleanText(s.date, LIMITS.date);
      db.settings.message = cleanText(s.message, LIMITS.message);
      return { changed: true, data: adminView(db) };
    },

    adminRemove: function (db, env, pl) {
      authAdmin(env, pl);
      if (db.settings.state === 'drawn') fail('Tragerea a pornit deja. Anulează tragerea ca să poți șterge participanți.');
      var p = findById(db, pl.id);
      if (!p) fail('Participantul nu mai există pe listă.');
      db.participants = db.participants.filter(function (x) { return x.id !== p.id; });
      return { changed: true, data: adminView(db) };
    },

    adminResetPin: function (db, env, pl) {
      authAdmin(env, pl);
      var p = findById(db, pl.id);
      if (!p) fail('Participantul nu mai există pe listă.');
      var pin = checkPinFormat(pl.newPin);
      p.salt = 's' + env.randomId();
      p.pinHash = hashPin(env, p.salt, pin);
      env.failures.reset('p:' + p.id);
      return { changed: true, data: adminView(db) };
    },

    adminStart: function (db, env, pl) {
      authAdmin(env, pl);
      if (db.settings.state === 'drawn') fail('Tragerea e deja pornită.');
      if (db.participants.length < MIN_PEOPLE) fail('Ai nevoie de cel puțin ' + MIN_PEOPLE + ' participanți ca să pornești tragerea.');
      assignCircle(db, env);
      db.settings.state = 'drawn';
      return { changed: true, data: adminView(db) };
    },

    adminReopen: function (db, env, pl) {
      authAdmin(env, pl);
      db.participants.forEach(function (p) { p.target = ''; p.drawnAt = ''; });
      db.settings.state = 'open';
      return { changed: true, data: adminView(db) };
    }
  };

  /**
   * Execută o acțiune. Întoarce { changed, response }.
   * "changed" spune dacă datele trebuie salvate; "response" e trimis înapoi paginii.
   */
  function handle(action, payload, db, env) {
    payload = payload || {};
    normalizeDb(db);
    var fn = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : null;
    if (!fn) return { changed: false, response: { ok: false, error: 'Acțiune necunoscută: ' + action } };
    try {
      var out = fn(db, env, payload) || {};
      var response = out.data || {};
      response.ok = true;
      return { changed: !!out.changed, response: response };
    } catch (e) {
      if (e instanceof UserError) return { changed: false, response: { ok: false, error: e.message } };
      throw e;
    }
  }

  return { handle: handle, plural: plural, LIMITS: LIMITS, MIN_PEOPLE: MIN_PEOPLE };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SantaCore;
