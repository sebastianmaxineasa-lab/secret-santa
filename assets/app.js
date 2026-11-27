/* Pagina participanților: înscriere, tragere la sorți, lista de dorințe. */
(function () {
  'use strict';

  var api = window.SantaApi;
  var plural = window.SantaCore.plural;
  var KEY_ME = api.storageKey + ':me';

  var state = {
    settings: null,
    participants: [],
    tab: 'join',
    joinMode: 'form',   // form | done
    joined: null,       // { id, name } după înscriere
    drawMode: 'login',  // login | waiting | reveal
    session: null       // { id, pin, me }
  };

  // ---------- utilitare ----------
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function remember(id) { try { localStorage.setItem(KEY_ME, id); } catch (e) { /* ignorăm */ } }
  function remembered() { try { return localStorage.getItem(KEY_ME) || ''; } catch (e) { return ''; } }
  function forget() { try { localStorage.removeItem(KEY_ME); } catch (e) { /* ignorăm */ } }

  function announce(text) { $('announcer').textContent = text; }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function showMsg(el, text, kind, focusEl) {
    if (!el) return;
    el.className = 'message ' + (kind || 'error');
    el.textContent = text;
    if (focusEl) focusEl.focus();
  }

  function busy(btn, label) {
    if (!btn) return;
    btn.dataset.label = btn.textContent;
    btn.textContent = label;
    btn.disabled = true;
  }

  function idle(btn) {
    if (!btn) return;
    if (btn.dataset.label) btn.textContent = btn.dataset.label;
    btn.disabled = false;
  }

  function findPerson(id) {
    for (var i = 0; i < state.participants.length; i++) if (state.participants[i].id === id) return state.participants[i];
    return null;
  }

  // ---------- partea din stânga ----------
  function renderIntro() {
    var s = state.settings;
    document.title = s.title;
    $('event-title').textContent = s.title;
    $('event-state').textContent = s.state === 'drawn' ? 'Tragerea la sorți a început' : 'Înscrierile sunt deschise';

    var facts = [];
    if (s.budget) facts.push(['Buget', s.budget]);
    if (s.date) facts.push(['Schimbul de cadouri', s.date]);
    $('facts').innerHTML = facts.map(function (f) {
      return '<div><dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1]) + '</dd></div>';
    }).join('');
    $('facts').hidden = !facts.length;

    $('organizer-note').textContent = s.message || '';
    $('organizer-note').hidden = !s.message;

    var n = state.participants.length;
    var drawnCount = state.participants.filter(function (p) { return p.hasDrawn; }).length;
    $('people-title').innerHTML = s.state === 'drawn'
      ? 'Au tras la sorți <span>' + drawnCount + ' din ' + n + '</span>'
      : 'Pe listă <span>' + esc(plural(n, 'persoană', 'persoane')) + '</span>';
    $('people-list').innerHTML = state.participants.map(function (p) {
      var done = s.state === 'drawn' && p.hasDrawn;
      return '<li' + (done ? ' class="done"' : '') + '>' + esc(p.name) +
        (done ? '<span class="visually-hidden"> (a tras)</span>' : '') + '</li>';
    }).join('');
    $('people-empty').hidden = n > 0;
  }

  // ---------- tab-uri ----------
  function selectTab(tab, focus) {
    state.tab = tab;
    ['join', 'draw'].forEach(function (t) {
      var on = t === tab;
      var b = $('tab-' + t);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      $('view-' + t).hidden = !on;
    });
    if (focus) $('tab-' + tab).focus();
  }

  // ---------- înscriere ----------
  function renderJoin() {
    var v = $('view-join');
    var s = state.settings;

    if (state.joinMode === 'done' && state.joined) {
      v.innerHTML =
        '<h2>Ești pe listă, ' + esc(state.joined.name) + '.</h2>' +
        (s.state === 'drawn'
          ? '<p class="lead">Tragerea a început. Intră la „Trag la sorți” cu PIN-ul tău.</p>'
          : '<p class="lead">Când organizatorul pornește tragerea, revii aici, la „Trag la sorți”, și folosești PIN-ul ales la înscriere.</p>') +
        '<div class="actions">' +
        '<button class="btn" type="button" data-go="draw">Mergi la tragere</button>' +
        (s.state === 'open' ? '<button class="btn btn-quiet" type="button" data-action="join-another">Înscrie pe altcineva</button>' : '') +
        '</div>';
      return;
    }

    if (s.state === 'drawn') {
      v.innerHTML =
        '<h2>Înscrierile s-au închis</h2>' +
        '<p class="lead">Tragerea la sorți a început. Dacă te-ai înscris, intră și vezi cui îi faci cadou.</p>' +
        '<button class="btn btn-block" type="button" data-go="draw">Trag la sorți</button>';
      return;
    }

    v.innerHTML =
      '<h2>Intră în joc</h2>' +
      '<p class="lead">Scrie-ți numele și alege un PIN. Cu el tragi la sorți mai târziu.</p>' +
      '<div class="message" id="join-msg" role="alert"></div>' +
      '<form id="join-form" novalidate>' +
      '  <div class="field"><label for="j-name">Numele tău</label>' +
      '    <input id="j-name" autocomplete="name" maxlength="60" placeholder="ex. Ana Popescu">' +
      '    <span class="hint">Așa cum te știu ceilalți participanți.</span></div>' +
      '  <div class="field-row">' +
      '    <div class="field"><label for="j-pin">PIN</label><input id="j-pin" type="password" autocomplete="new-password" maxlength="64" aria-describedby="pin-hint"></div>' +
      '    <div class="field"><label for="j-pin2">Repetă PIN-ul</label><input id="j-pin2" type="password" autocomplete="new-password" maxlength="64"></div>' +
      '  </div>' +
      '  <p class="hint-line" id="pin-hint">Cel puțin 4 caractere, cifre sau litere. Notează-l: fără el nu poți vedea pe cine ai tras.</p>' +
      '  <div class="field"><label for="j-wish">Idei de cadouri (opțional)</label>' +
      '    <textarea id="j-wish" maxlength="1500" placeholder="ex. o carte polițistă, ceai bun, ceva pentru grădină"></textarea>' +
      '    <span class="hint">Le vede doar cine te trage la sorți. Le poți schimba oricând.</span></div>' +
      '  <button class="btn btn-block" type="submit">Înscrie-mă</button>' +
      '</form>';
  }

  function onJoin(form) {
    var msg = $('join-msg');
    var btn = form.querySelector('button[type=submit]');
    var name = $('j-name').value;
    var pin = $('j-pin').value;
    if (name.trim().length < 2) return showMsg(msg, 'Scrie-ți numele, cel puțin 2 litere.', 'error', $('j-name'));
    if (pin.length < 4) return showMsg(msg, 'PIN-ul trebuie să aibă cel puțin 4 caractere.', 'error', $('j-pin'));
    if (pin !== $('j-pin2').value) return showMsg(msg, 'Cele două PIN-uri nu sunt identice. Scrie-l din nou.', 'error', $('j-pin2'));
    busy(btn, 'Te înscriu…');
    api.call('register', { name: name, pin: pin, wishlist: $('j-wish').value }).then(function (r) {
      if (!r.ok) {
        idle(btn);
        showMsg(msg, r.error, 'error');
        if (/s-au închis/.test(r.error)) refresh(true);
        return;
      }
      remember(r.me.id);
      state.joined = { id: r.me.id, name: r.me.name };
      state.joinMode = 'done';
      renderJoin();
      announce('Te-ai înscris. Ești pe listă, ' + r.me.name + '.');
      refresh();
    });
  }

  // ---------- tragere ----------
  function drawButtonLabel() {
    var drawn = state.settings.state === 'drawn';
    var sel = $('d-who') ? findPerson($('d-who').value) : null;
    if (!drawn) return 'Intră';
    return sel && sel.hasDrawn ? 'Arată-mi pe cine am tras' : 'Trage la sorți';
  }

  function optionsHtml(selected) {
    return '<option value="">Alege din listă</option>' + state.participants.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === selected ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');
  }

  function renderDraw() {
    var v = $('view-draw');
    if (!state.participants.length) {
      v.innerHTML =
        '<h2>Nu e nimeni pe listă încă</h2>' +
        '<p class="lead">Înscrie-te mai întâi, apoi revino aici.</p>' +
        '<button class="btn" type="button" data-go="join">Mă înscriu</button>';
      return;
    }
    var drawn = state.settings.state === 'drawn';
    var pre = remembered();
    if (!findPerson(pre)) pre = '';
    v.innerHTML =
      '<h2>' + (drawn ? 'Află cui îi faci cadou' : 'Tragerea nu a început încă') + '</h2>' +
      '<p class="lead">' + (drawn
        ? 'Alege-ți numele, scrie PIN-ul și trage biletul.'
        : 'Organizatorul pornește tragerea după ce se încheie înscrierile. Până atunci poți intra să-ți schimbi ideile de cadouri.') + '</p>' +
      '<div class="message" id="draw-msg" role="alert"></div>' +
      '<form id="draw-form" novalidate>' +
      '  <div class="field"><label for="d-who">Numele tău</label><select id="d-who">' + optionsHtml(pre) + '</select></div>' +
      '  <div class="field"><label for="d-pin">PIN</label><input id="d-pin" type="password" autocomplete="current-password" maxlength="64"></div>' +
      '  <button class="btn btn-block" type="submit" id="d-submit"></button>' +
      '</form>' +
      '<p class="note">Ai uitat PIN-ul? Organizatorul ți-l poate reseta.</p>';
    $('d-submit').textContent = drawButtonLabel();
  }

  function onDrawSubmit(form) {
    var msg = $('draw-msg');
    var btn = $('d-submit');
    var id = $('d-who').value;
    var pin = $('d-pin').value;
    if (!id) return showMsg(msg, 'Alege-ți numele din listă.', 'error', $('d-who'));
    if (!pin) return showMsg(msg, 'Scrie PIN-ul ales la înscriere.', 'error', $('d-pin'));
    busy(btn, state.settings.state === 'drawn' ? 'Trag biletul…' : 'Intru…');
    var action = state.settings.state === 'drawn' ? 'draw' : 'login';
    api.call(action, { id: id, pin: pin }).then(function (r) {
      if (!r.ok) {
        idle(btn);
        showMsg(msg, r.error, 'error');
        if (/nu a început/.test(r.error)) refresh(true);
        return;
      }
      remember(id);
      state.session = { id: id, pin: pin, me: r.me };
      if (action === 'login' && r.settings && r.settings.state === 'drawn') {
        // Tragerea a pornit între timp: tragem direct.
        state.settings.state = 'drawn';
        return doDraw();
      }
      if (action === 'draw') {
        state.drawMode = 'reveal';
        showReveal(r.receiver, r.firstTime);
        refresh();
      } else {
        state.drawMode = 'waiting';
        renderWaiting();
      }
    });
  }

  function doDraw(btn) {
    var sess = state.session;
    if (btn) busy(btn, 'Trag biletul…');
    return api.call('draw', { id: sess.id, pin: sess.pin }).then(function (r) {
      if (!r.ok) {
        if (btn) idle(btn);
        showMsg($('wait-msg') || $('draw-msg'), r.error, 'error');
        return;
      }
      sess.me = r.me;
      state.drawMode = 'reveal';
      showReveal(r.receiver, r.firstTime);
      refresh();
    });
  }

  function wishEditorHtml(me) {
    return '<div class="message" id="wish-msg" role="status"></div>' +
      '<div class="field"><label for="w-text">Ce ți-ai dori</label>' +
      '<textarea id="w-text" maxlength="1500" placeholder="ex. o carte polițistă, ceai bun, ceva pentru grădină">' + esc(me.wishlist) + '</textarea>' +
      '<span class="hint">Le vede doar cine te trage la sorți.</span></div>' +
      '<button class="btn btn-quiet btn-small" type="button" data-action="save-wish">Salvează ideile</button>';
  }

  function renderWaiting() {
    var me = state.session.me;
    var drawn = state.settings.state === 'drawn';
    $('view-draw').innerHTML =
      '<h2>Bună, ' + esc(me.name) + '.</h2>' +
      '<div class="message" id="wait-msg" role="alert"></div>' +
      (drawn
        ? '<p class="lead">Tragerea a început.</p><button class="btn btn-block" type="button" data-action="draw-now">Trage la sorți</button>'
        : '<p class="lead">Ești pe listă. Tragerea începe după ce organizatorul închide înscrierile; revino atunci pe această pagină.</p>') +
      '<hr class="divider">' +
      '<h3>Ideile tale de cadouri</h3>' +
      wishEditorHtml(me) +
      '<hr class="divider">' +
      '<button class="link-btn" type="button" data-action="logout">Ieși</button>';
  }

  function showReveal(receiver, firstTime) {
    var s = state.settings;
    var me = state.session.me;
    var extra = [];
    if (s.budget) extra.push('Buget: ' + esc(s.budget) + '.');
    if (s.date) extra.push('Schimbul de cadouri: ' + esc(s.date) + '.');

    $('view-draw').innerHTML =
      '<div class="reveal" aria-hidden="true">' +
      '  <div class="hanger" id="hanger"><div class="tag">' +
      '    <span class="tag-for">Pentru</span><span class="tag-name" id="tag-name"></span>' +
      '  </div></div>' +
      '</div>' +
      '<div class="reveal-details hidden" id="reveal-details">' +
      '  <p class="secret-line">Cadoul tău e pentru ' + esc(receiver.name) + '. Păstrează secretul până la schimbul de cadouri.</p>' +
      (receiver.wishlist
        ? '<h3>Ce și-ar dori ' + esc(receiver.name) + '</h3><div class="wish-box">' + esc(receiver.wishlist) + '</div>'
        : '<p class="lead">' + esc(receiver.name) + ' n-a scris idei de cadouri. Poate afli ceva discret de la cei apropiați.</p>') +
      (extra.length ? '<p class="note">' + extra.join(' ') + '</p>' : '') +
      '  <hr class="divider">' +
      '  <details class="my-wish"><summary>Ideile tale de cadouri</summary><div style="margin-top:14px">' + wishEditorHtml(me) + '</div></details>' +
      '  <hr class="divider">' +
      '  <button class="link-btn" type="button" data-action="logout">Ieși</button>' +
      '</div>';

    var nameEl = $('tag-name');
    var hanger = $('hanger');
    var details = $('reveal-details');
    var done = function () {
      nameEl.textContent = receiver.name;
      nameEl.classList.remove('shuffling');
      details.classList.remove('hidden');
      announce('Cadoul tău e pentru ' + receiver.name + '.');
    };

    if (reducedMotion()) { done(); return; }

    if (!firstTime) {
      nameEl.textContent = receiver.name;
      hanger.classList.add('swing');
      setTimeout(done, 250);
      return;
    }

    var others = state.participants.map(function (p) { return p.name; }).filter(function (n) { return n !== me.name; });
    if (others.length < 2) others = [receiver.name];
    var i = Math.floor(Math.random() * others.length);
    var delay = 55;
    var elapsed = 0;
    hanger.classList.add('drop');
    nameEl.classList.add('shuffling');
    (function tick() {
      if (elapsed >= 2300) {
        nameEl.textContent = receiver.name;
        nameEl.classList.remove('shuffling');
        setTimeout(done, 650);
        return;
      }
      var next = (i + 1 + Math.floor(Math.random() * Math.max(1, others.length - 1))) % others.length;
      i = next;
      nameEl.textContent = others[i];
      elapsed += delay;
      delay = Math.min(delay * 1.13, 340);
      setTimeout(tick, delay);
    })();
  }

  function saveWish(btn) {
    var sess = state.session;
    var msg = $('wish-msg');
    busy(btn, 'Salvez…');
    api.call('updateWishlist', { id: sess.id, pin: sess.pin, wishlist: $('w-text').value }).then(function (r) {
      idle(btn);
      if (!r.ok) return showMsg(msg, r.error, 'error');
      sess.me = r.me;
      showMsg(msg, 'Ideile tale au fost salvate.', 'ok');
    });
  }

  function logout() {
    state.session = null;
    state.drawMode = 'login';
    renderDraw();
    $('tab-draw').focus();
  }

  // ---------- încărcare și reîmprospătare ----------
  function refresh(rerender) {
    return api.call('status').then(function (r) {
      if (!r.ok) return;
      var before = state.settings ? state.settings.state : null;
      var prevIds = state.participants.map(function (p) { return p.id + (p.hasDrawn ? '+' : ''); }).join(',');
      state.settings = r.settings;
      state.participants = r.participants;
      renderIntro();
      var changedState = before !== r.settings.state;
      var changedPeople = prevIds !== r.participants.map(function (p) { return p.id + (p.hasDrawn ? '+' : ''); }).join(',');
      if (changedState || rerender) {
        if (state.tab === 'join') renderJoin();
        if (state.drawMode === 'login') renderDraw();
        else if (state.drawMode === 'waiting') renderWaiting();
      } else if (changedPeople && state.drawMode === 'login' && $('d-who')) {
        var sel = $('d-who').value || remembered();
        $('d-who').innerHTML = optionsHtml(sel);
        $('d-submit').textContent = drawButtonLabel();
      }
    });
  }

  function start() {
    if (api.demo) $('demo-bar').hidden = false;
    api.call('status').then(function (r) {
      if (!r.ok) {
        $('event-state').textContent = 'Nu am putut încărca datele.';
        $('view-join').innerHTML = '<div class="message error" role="alert">' + esc(r.error) + '</div><button class="btn" type="button" data-action="reload">Încearcă din nou</button>';
        return;
      }
      state.settings = r.settings;
      state.participants = r.participants;
      renderIntro();
      var me = findPerson(remembered());
      if (me) { state.joined = { id: me.id, name: me.name }; state.joinMode = 'done'; }
      renderJoin();
      renderDraw();
      selectTab(r.settings.state === 'drawn' ? 'draw' : 'join');
    });
  }

  // ---------- evenimente ----------
  document.addEventListener('click', function (e) {
    var go = e.target.closest('[data-go]');
    if (go) { selectTab(go.getAttribute('data-go'), true); return; }
    var tab = e.target.closest('.tab');
    if (tab) { selectTab(tab.id === 'tab-draw' ? 'draw' : 'join'); return; }
    var act = e.target.closest('[data-action]');
    if (!act) return;
    var a = act.getAttribute('data-action');
    if (a === 'join-another') { state.joinMode = 'form'; state.joined = null; forget(); renderJoin(); $('j-name').focus(); }
    else if (a === 'save-wish') saveWish(act);
    else if (a === 'logout') logout();
    else if (a === 'draw-now') doDraw(act);
    else if (a === 'reload') location.reload();
  });

  document.addEventListener('submit', function (e) {
    e.preventDefault();
    if (e.target.id === 'join-form') onJoin(e.target);
    else if (e.target.id === 'draw-form') onDrawSubmit(e.target);
  });

  document.addEventListener('change', function (e) {
    if (e.target.id === 'd-who') $('d-submit').textContent = drawButtonLabel();
  });

  document.querySelector('.tabs').addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      selectTab(state.tab === 'join' ? 'draw' : 'join', true);
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.settings) refresh();
  });
  setInterval(function () { if (document.visibilityState === 'visible' && state.settings) refresh(); }, 60000);

  start();
})();
