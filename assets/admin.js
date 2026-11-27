/* Pagina organizatorului: pornește/anulează tragerea, editează detaliile, gestionează participanții. */
(function () {
  'use strict';

  var api = window.SantaApi;
  var plural = window.SantaCore.plural;
  var MIN = window.SantaCore.MIN_PEOPLE;
  var KEY_PASS = api.storageKey + ':admin';

  var state = {
    password: '',
    data: null,        // { settings, participants }
    confirming: null,  // 'start' | 'reopen'
    pinFor: null,
    removeFor: null,
    flash: null        // { text, kind }
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function savePass(p) { try { sessionStorage.setItem(KEY_PASS, p); } catch (e) { /* ignorăm */ } }
  function loadPass() { try { return sessionStorage.getItem(KEY_PASS) || ''; } catch (e) { return ''; } }
  function clearPass() { try { sessionStorage.removeItem(KEY_PASS); } catch (e) { /* ignorăm */ } }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return esc(iso);
    try {
      return d.toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }

  function short(text, n) {
    text = String(text || '');
    return text.length > n ? text.slice(0, n - 1) + '…' : text;
  }

  function countWords(n, one, many) { return plural(n, one, many).replace(/^\d+ /, ''); }

  function nameOf(id) {
    var p = (state.data.participants || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : '';
  }

  // ---------- autentificare ----------
  function renderLogin(error) {
    $('app').innerHTML =
      '<div class="admin-login">' +
      '  <div class="admin-head"><div><h1>Organizator</h1><p>Secret Santa</p></div></div>' +
      '  <section class="panel"><div class="panel-body">' +
      '    <h2>Intră ca organizator</h2>' +
      '    <p class="lead">' + (api.demo ? 'În modul demonstrativ, parola e „demo”.' : 'Folosește parola setată în Code.gs, la ADMIN_PASSWORD.') + '</p>' +
      '    <div class="message' + (error ? ' error' : '') + '" id="login-msg" role="alert">' + esc(error || '') + '</div>' +
      '    <form id="login-form" novalidate>' +
      '      <div class="field"><label for="a-pass">Parola de organizator</label><input id="a-pass" type="password" autocomplete="current-password"></div>' +
      '      <button class="btn btn-block" type="submit">Intră</button>' +
      '    </form>' +
      '    <p class="note"><a href="index.html">Înapoi la pagina participanților</a></p>' +
      '  </div></section>' +
      '</div>';
    $('a-pass').focus();
  }

  function login(password, btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Intru…'; }
    return api.call('adminLogin', { password: password }).then(function (r) {
      if (!r.ok) { clearPass(); renderLogin(r.error); return; }
      state.password = password;
      savePass(password);
      state.data = r;
      render();
    });
  }

  // ---------- acțiuni ----------
  function act(action, payload, okText, btn) {
    if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = 'Se salvează…'; }
    return api.call(action, Object.assign({ password: state.password }, payload || {})).then(function (r) {
      if (!r.ok) {
        if (/Parola de organizator/.test(r.error)) { clearPass(); renderLogin(r.error); return; }
        state.flash = { text: r.error, kind: 'error' };
      } else {
        state.data = r;
        state.flash = { text: okText, kind: 'ok' };
        state.confirming = null; state.pinFor = null; state.removeFor = null;
      }
      render();
      var m = $('admin-msg');
      if (m) { m.tabIndex = -1; m.focus(); }
    });
  }

  // ---------- randare ----------
  function drawSection() {
    var s = state.data.settings;
    var people = state.data.participants;
    var n = people.length;
    var html = '<section class="admin-section" aria-labelledby="h-draw"><h2 id="h-draw">Tragerea la sorți</h2>';

    if (s.state === 'open') {
      html +=
        '<div class="draw-state"><div>' +
        '<p class="big-count"><strong>' + n + '</strong>' + esc(countWords(n, 'persoană înscrisă', 'persoane înscrise')) + '</p>' +
        '<p class="lead">Înscrierile sunt deschise. Când s-a înscris toată lumea, pornește tragerea: înscrierile se închid și fiecare participant își poate vedea perechea.</p>' +
        '</div><div>' +
        '<button class="btn" type="button" data-action="ask-start"' + (n < MIN ? ' disabled' : '') + '>Pornește tragerea</button>' +
        '</div></div>' +
        (n < MIN ? '<p class="note">Ai nevoie de cel puțin ' + MIN + ' participanți ca să pornești tragerea.</p>' : '');
      if (state.confirming === 'start') {
        html +=
          '<div class="confirm-box" role="group" aria-label="Confirmă pornirea tragerii">' +
          '<p>Pornești tragerea pentru ' + esc(plural(n, 'persoană', 'persoane')) + '? Înscrierile se închid, iar perechile se formează acum, la întâmplare, într-un singur cerc.</p>' +
          '<div class="actions"><button class="btn" type="button" data-action="start">Da, pornește tragerea</button>' +
          '<button class="btn btn-quiet" type="button" data-action="cancel">Renunță</button></div></div>';
      }
    } else {
      var done = people.filter(function (p) { return p.hasDrawn; }).length;
      var pct = n ? Math.round(done / n * 100) : 0;
      html +=
        '<div class="draw-state"><div>' +
        '<p class="big-count"><strong>' + done + '</strong>din ' + n + ' au tras la sorți</p>' +
        '<div class="progress" role="progressbar" aria-valuenow="' + done + '" aria-valuemin="0" aria-valuemax="' + n + '"><span style="width:' + pct + '%"></span></div>' +
        '<p class="lead" style="margin-top:14px">Tragerea e pornită. Trimite-le participanților linkul ca să intre și să-și vadă perechea.</p>' +
        '</div><div>' +
        '<button class="btn btn-danger" type="button" data-action="ask-reopen">Anulează tragerea</button>' +
        '</div></div>';
      if (state.confirming === 'reopen') {
        html +=
          '<div class="confirm-box" role="group" aria-label="Confirmă anularea tragerii">' +
          '<p>Anulezi tragerea? Perechile se șterg și înscrierile se redeschid.' +
          (done ? ' ' + esc(plural(done, 'persoană a', 'persoane au')) + ' tras deja și vor primi alt nume la tragerea următoare.' : '') + '</p>' +
          '<div class="actions"><button class="btn btn-danger" type="button" data-action="reopen">Da, anulează tragerea</button>' +
          '<button class="btn btn-quiet" type="button" data-action="cancel">Renunță</button></div></div>';
      }
    }
    return html + '</section>';
  }

  function settingsSection() {
    var s = state.data.settings;
    return '<section class="admin-section" aria-labelledby="h-set"><h2 id="h-set">Detaliile evenimentului</h2>' +
      '<p class="lead">Apar pe pagina participanților.</p>' +
      '<form id="settings-form" novalidate><div class="settings-grid">' +
      '<div class="field wide"><label for="s-title">Titlu</label><input id="s-title" maxlength="80" value="' + esc(s.title) + '"></div>' +
      '<div class="field"><label for="s-budget">Buget</label><input id="s-budget" maxlength="60" placeholder="ex. 100 de lei" value="' + esc(s.budget) + '"></div>' +
      '<div class="field"><label for="s-date">Data și locul schimbului de cadouri</label><input id="s-date" maxlength="120" placeholder="ex. 19 decembrie, sala de ședințe" value="' + esc(s.date) + '"></div>' +
      '<div class="field wide"><label for="s-msg">Mesaj pentru participanți</label><textarea id="s-msg" maxlength="600" placeholder="ex. Înscrieți-vă până pe 12 decembrie.">' + esc(s.message) + '</textarea></div>' +
      '</div><button class="btn btn-quiet" type="submit">Salvează detaliile</button></form></section>';
  }

  function peopleSection() {
    var s = state.data.settings;
    var people = state.data.participants;
    var open = s.state === 'open';
    var html = '<section class="admin-section" aria-labelledby="h-people"><h2 id="h-people">Participanți</h2>';
    if (!people.length) {
      return html + '<p class="lead">Încă nu s-a înscris nimeni. Trimite linkul paginii participanților colegilor sau prietenilor.</p></section>';
    }
    html += '<p class="lead">Dacă cineva și-a uitat PIN-ul, setează-i unul nou și spune-i-l.</p>' +
      '<div class="table-wrap"><table class="people-table"><thead><tr>' +
      '<th scope="col">Nume</th><th scope="col">Idei de cadouri</th><th scope="col">Înscris</th><th scope="col">A tras</th><th scope="col"><span class="visually-hidden">Acțiuni</span></th>' +
      '</tr></thead><tbody>';
    people.forEach(function (p) {
      var drewCell = open ? '<span class="no">–</span>' : (p.hasDrawn ? '<span class="yes">Da</span>' : '<span class="no">Încă nu</span>');
      var actions =
        '<button class="btn btn-quiet btn-small" type="button" data-action="ask-pin" data-id="' + esc(p.id) + '">Resetează PIN</button>' +
        (open ? '<button class="btn btn-danger btn-small" type="button" data-action="ask-remove" data-id="' + esc(p.id) + '">Șterge</button>' : '');
      if (state.pinFor === p.id) {
        actions +=
          '<form class="inline-form" data-form="pin" data-id="' + esc(p.id) + '" novalidate>' +
          '<label class="visually-hidden" for="pin-' + esc(p.id) + '">PIN nou pentru ' + esc(p.name) + '</label>' +
          '<input id="pin-' + esc(p.id) + '" type="text" autocomplete="off" placeholder="PIN nou" maxlength="64">' +
          '<button class="btn btn-small" type="submit">Salvează PIN-ul</button>' +
          '<button class="link-btn" type="button" data-action="cancel">Renunță</button></form>';
      }
      if (state.removeFor === p.id) {
        actions +=
          '<div class="inline-form"><span>Ștergi pe ' + esc(p.name) + ' de pe listă?</span>' +
          '<button class="btn btn-danger btn-small" type="button" data-action="remove" data-id="' + esc(p.id) + '">Da, șterge</button>' +
          '<button class="link-btn" type="button" data-action="cancel">Renunță</button></div>';
      }
      html += '<tr>' +
        '<td><strong>' + esc(p.name) + '</strong></td>' +
        '<td class="wish" data-label="Idei">' + (p.wishlist ? esc(short(p.wishlist, 140)) : '<span class="no">–</span>') + '</td>' +
        '<td class="when" data-label="Înscris">' + fmtDate(p.createdAt) + '</td>' +
        '<td data-label="A tras">' + drewCell + '</td>' +
        '<td class="row-actions">' + actions + '</td></tr>';
    });
    return html + '</tbody></table></div></section>';
  }

  function render() {
    var s = state.data.settings;
    document.title = 'Organizator · ' + s.title;
    var flash = state.flash;
    state.flash = null;
    $('app').innerHTML =
      '<div class="admin-head"><div><h1>Organizator</h1><p>' + esc(s.title) + '</p></div>' +
      '<div class="head-links"><a href="index.html">Pagina participanților</a><button class="link-btn" type="button" data-action="logout">Ieși</button></div></div>' +
      '<section class="panel admin-panel"><div class="panel-body">' +
      '<div class="message' + (flash ? ' ' + flash.kind : '') + '" id="admin-msg" role="status">' + (flash ? esc(flash.text) : '') + '</div>' +
      drawSection() + settingsSection() + peopleSection() +
      '</div></section>' +
      '<p class="note" style="color:var(--on-berry-soft);max-width:70ch">Perechile nu apar pe această pagină, așa că poți participa și tu. Ele sunt salvate în foaia Google Sheets; nu deschide coloana „Face cadou lui (ID)” dacă vrei să rămână secrete și pentru tine.</p>';
  }

  // ---------- evenimente ----------
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');

    if (a === 'demo-seed') {
      el.disabled = true;
      api.seedDemo().then(function () {
        el.disabled = false;
        if (state.password) login(state.password); else renderLogin();
      });
      return;
    }
    if (a === 'demo-reset') {
      api.resetDemo();
      if (state.password) login(state.password); else renderLogin();
      return;
    }
    if (!state.data && a !== 'logout') return;

    if (a === 'ask-start') { state.confirming = 'start'; render(); }
    else if (a === 'ask-reopen') { state.confirming = 'reopen'; render(); }
    else if (a === 'cancel') { state.confirming = null; state.pinFor = null; state.removeFor = null; render(); }
    else if (a === 'start') act('adminStart', {}, 'Tragerea a pornit. Participanții își pot vedea perechea.', el);
    else if (a === 'reopen') act('adminReopen', {}, 'Tragerea a fost anulată. Înscrierile sunt din nou deschise.', el);
    else if (a === 'ask-pin') {
      state.pinFor = id; state.removeFor = null; render();
      var inp = $('pin-' + id); if (inp) inp.focus();
    }
    else if (a === 'ask-remove') { state.removeFor = id; state.pinFor = null; render(); }
    else if (a === 'remove') act('adminRemove', { id: id }, nameOf(id) + ' nu mai e pe listă.', el);
    else if (a === 'logout') { clearPass(); state.password = ''; state.data = null; renderLogin(); }
  });

  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    if (f.id === 'login-form') {
      var pass = $('a-pass').value;
      if (!pass) { var m = $('login-msg'); m.className = 'message error'; m.textContent = 'Scrie parola de organizator.'; return; }
      login(pass, f.querySelector('button[type=submit]'));
    } else if (f.id === 'settings-form') {
      act('adminSettings', {
        settings: { title: $('s-title').value, budget: $('s-budget').value, date: $('s-date').value, message: $('s-msg').value }
      }, 'Detaliile au fost salvate.', f.querySelector('button[type=submit]'));
    } else if (f.getAttribute('data-form') === 'pin') {
      var pid = f.getAttribute('data-id');
      var pin = $('pin-' + pid).value;
      if (pin.length < 4) { state.flash = { text: 'PIN-ul nou trebuie să aibă cel puțin 4 caractere.', kind: 'error' }; render(); $('pin-' + pid).focus(); return; }
      act('adminResetPin', { id: pid, newPin: pin }, 'PIN-ul pentru ' + nameOf(pid) + ' a fost schimbat. Spune-i noul PIN: ' + pin, f.querySelector('button[type=submit]'));
    }
  });

  // ---------- pornire ----------
  if (api.demo) $('demo-bar').hidden = false;
  var saved = loadPass();
  if (saved) login(saved); else renderLogin();
})();
