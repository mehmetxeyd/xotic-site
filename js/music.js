// XOTIC listening party (music.html).
// The room (worker/index.js) keeps the queue and a shared clock; every listener
// plays the song from YouTube's own player and keeps it in step with the room.
(function () {
  'use strict';

  var pod = document.querySelector('[data-pod]');
  if (!pod) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var mini = /[?&]mini=1\b/.test(location.search);
  if (mini) document.documentElement.classList.add('mini');
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- per-device storage (pass, name, volume) ----
  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function save(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  var session = load('xotic-party');                    // { token, cid, role, exp, name }
  if (session && !(session.exp > Date.now())) { session = null; save('xotic-party', null); }
  var prefs = load('xotic-party-prefs') || { muted: false, volume: 80 };

  // ---- elements ----
  var views = {};
  $$('[data-view]').forEach(function (v) { views[v.getAttribute('data-view')] = v; });
  var panels = {};
  $$('[data-panel]').forEach(function (p) { panels[p.getAttribute('data-panel')] = p; });
  var note = $('[data-note]'), stateIcon = $('[data-state]'), head = $('[data-head]'), countEl = $('[data-count]'), muteIcon = $('[data-mute-icon]');
  var songEl = $('[data-song]'), artistEl = $('[data-artist]'), curEl = $('[data-cur]'), remEl = $('[data-rem]');
  var seekEl = $('[data-seek]'), fillEl = $('[data-fill]'), knobEl = $('[data-knob]');
  var volBox = $('[data-vol]'), volFill = $('[data-vol-fill]');
  var codeIn = $('[data-code]'), nameIn = $('[data-name]'), lockMsg = $('[data-lock-msg]');
  var addIn = $('[data-add-input]'), addMsgEl = $('[data-add-msg]'), results = $('[data-results]');
  var popBtn = $('[data-popout]'), stage = $('[data-stage]'), wheel = $('[data-wheel]');

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmt(t) {
    t = Math.max(0, Math.floor(t || 0));
    var m = Math.floor(t / 60), s = t % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function thumb(id) { return 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg'; }

  var current = 'lock';
  function show(name) {
    current = name;
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== name; });
    if (name === 'player') pod.removeAttribute('data-locked'); else pod.setAttribute('data-locked', '');
    if (name !== 'player') pod.classList.remove('is-live');
  }

  var noteTimer;
  function flash(text, kind, ms) {
    note.textContent = text;
    note.className = 'scr-note is-on' + (kind === 'ok' ? ' is-ok' : '');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { note.className = 'scr-note'; }, ms || 3400);
  }

  function api(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (opts.auth) headers.Authorization = 'Bearer ' + opts.auth;
    return fetch('/api/music/' + path, {
      method: opts.body ? 'POST' : 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j.__status = r.status; return j; });
    });
  }

  // ==========================================================================
  // Joining
  // ==========================================================================
  var status = { configured: true, search: false };
  var hashCode = /code=(\d{6})/.exec(location.hash);
  if (hashCode) codeIn.value = hashCode[1];
  nameIn.value = load('xotic-party-name') || '';

  function revealPanels(joined) {
    if (mini) return;
    panels.intro.hidden = joined;
    ['add', 'queue', 'room', 'history'].forEach(function (k) { panels[k].hidden = !joined; });
    panels.host.hidden = !(joined && session && session.role === 'h');
  }

  api('status').then(function (s) {
    status = s;
    if (!s.configured) { show('off'); return; }
    if (session) {
      if (mini) { start(); return; }          // the pop-out starts straight away
      $('[data-resume-name]').textContent = session.name ? ', ' + session.name : '';
      show('resume');
    } else show('lock');
  }).catch(function () { show(session ? 'resume' : 'lock'); });
  show(session ? 'resume' : 'lock');

  codeIn.addEventListener('input', function () { codeIn.value = codeIn.value.replace(/\D/g, '').slice(0, 6); });

  $('[data-join]').addEventListener('submit', function (e) {
    e.preventDefault();
    var code = codeIn.value.replace(/\D/g, '');
    if (code.length !== 6) { lockMsg.textContent = 'The code has 6 digits.'; codeIn.focus(); return; }
    var btn = $('.lock-go', this);
    btn.disabled = true;
    lockMsg.textContent = '';
    api('join', { body: { code: code } }).then(function (j) {
      btn.disabled = false;
      if (!j.token) { lockMsg.textContent = j.error || "Couldn't join. Try again."; return; }
      begin({ token: j.token, cid: j.cid, role: j.role, exp: j.exp, name: nameIn.value.trim() });
    }).catch(function () { btn.disabled = false; lockMsg.textContent = 'No connection. Try again.'; });
  });

  $('[data-host-toggle]').addEventListener('click', function () {
    var box = $('[data-host-box]');
    box.hidden = !box.hidden;
    if (!box.hidden) $('[data-host-key]').focus();
  });
  function hostLogin() {
    var input = $('[data-host-key]');
    if (!input.value) return;
    api('host', { body: { key: input.value } }).then(function (j) {
      if (!j.token) { lockMsg.textContent = j.error || "Couldn't log in."; return; }
      input.value = '';
      begin({ token: j.token, cid: 'host', role: 'h', exp: j.exp, name: nameIn.value.trim() || 'Host' });
    }).catch(function () { lockMsg.textContent = 'No connection. Try again.'; });
  }
  $('[data-host-login]').addEventListener('click', hostLogin);
  $('[data-host-key]').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); hostLogin(); } });

  $('[data-resume]').addEventListener('click', start);
  $$('[data-leave]').forEach(function (b) { b.addEventListener('click', function () { leave(); }); });

  function begin(sess) {
    session = sess;
    save('xotic-party', sess);
    save('xotic-party-name', sess.name || '');
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    start();
  }

  function start() {
    if (!session) return;
    show('player');
    revealPanels(true);
    connect();
    loadYouTube(createPlayer);
    if (session.role === 'h') refreshCode();
    if (fine && !mini) popBtn.hidden = false;
  }

  function leave(message) {
    closedByUs = true;
    if (ws) try { ws.close(); } catch (e) { /* closed */ }
    destroyPlayer();
    session = null;
    S = null;
    save('xotic-party', null);
    revealPanels(false);
    popBtn.hidden = true;
    show('lock');
    lockMsg.textContent = message || '';
  }

  // ==========================================================================
  // Connection to the room
  // ==========================================================================
  var ws = null, S = null, offset = 0, bestRtt = Infinity, retry = 0, hb = null, closedByUs = false;

  function connect() {
    closedByUs = false;
    var url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/music/ws?token=' + encodeURIComponent(session.token);
    try { ws = new WebSocket(url); } catch (e) { reconnect(); return; }
    ws.onopen = function () {
      retry = 0;
      send({ type: 'hello', name: session.name || '' });
      bestRtt = Infinity;
      clockSync(6);
      clearInterval(hb);
      hb = setInterval(function () { if (ws && ws.readyState === 1) ws.send('{"type":"hb"}'); }, 25000);
    };
    ws.onmessage = function (e) {
      var m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      onMessage(m);
    };
    ws.onclose = function (e) {
      clearInterval(hb);
      if (closedByUs) return;
      if (e.code === 4001) {
        leave(e.reason === 'code-changed' ? 'The room has a new code. Ask for it to come back in.' : 'Your pass ran out. Enter the code again.');
        return;
      }
      reconnect();
    };
  }
  function reconnect() {
    var wait = Math.min(15000, 1000 * Math.pow(2, retry++));
    if (retry > 1) flash('Reconnecting…');
    setTimeout(function () { if (session && !closedByUs) connect(); }, wait);
  }
  function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }

  // Shared clock: keep the ping with the shortest round trip (NTP-style)
  function clockSync(n) {
    var i = 0;
    (function ping() {
      send({ type: 'ping', t: Date.now() });
      if (++i < n) setTimeout(ping, 300);
    })();
  }
  setInterval(function () { if (ws && ws.readyState === 1) clockSync(3); }, 60000);
  function serverNow() { return Date.now() + offset; }

  function onMessage(m) {
    if (m.type === 'pong') {
      var rtt = Date.now() - m.t;
      if (rtt <= bestRtt) { bestRtt = rtt; offset = m.s - (m.t + rtt / 2); }
      return;
    }
    if (m.type === 'msg') {
      addMsg(m.text, m.kind);
      if (m.kind !== 'ok') flash(m.text);
      return;
    }
    if (m.type === 'state') {
      if (!S && bestRtt === Infinity) offset = m.serverTime - Date.now();
      var newSong = !S || !S.now || !m.now || S.now.id !== m.now.id;
      S = m;
      if (newSong) stuckHint = false;
      render();
      sync();
    }
  }

  // ==========================================================================
  // YouTube player (privacy-enhanced mode, 200×200: YouTube's minimum size)
  // ==========================================================================
  var player = null, ytReady = false, loadedId = null, lastSeek = 0, reportedDur = null, notPlayingSince = 0, stuckHint = false;

  function loadYouTube(cb) {
    if (window.YT && window.YT.Player) { cb(); return; }
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { if (prev) prev(); cb(); };
    if (!document.querySelector('script[data-yt-api]')) {
      var s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.setAttribute('data-yt-api', '');
      document.head.appendChild(s);
    }
  }

  function createPlayer() {
    if (player || current !== 'player') return;
    if (!document.getElementById('yt-player')) {
      var d = document.createElement('div');
      d.id = 'yt-player';
      $('.yt-box').appendChild(d);
    }
    player = new window.YT.Player('yt-player', {
      host: 'https://www.youtube-nocookie.com',
      width: 200,
      height: 200,
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, rel: 0, fs: 0, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: function () { ytReady = true; applyVolume(); pod.classList.add('is-live'); sync(); },
        onStateChange: function (e) {
          if (e.data === 0 && S && S.now && loadedId === S.now.id) send({ type: 'ended', id: S.now.id });
        },
        onError: function (e) {
          if (!S || !S.now) return;
          flash(e.data === 101 || e.data === 150
            ? "This song can't play here: the owner blocks other sites, or it isn't available in your country."
            : "This song won't play on your device.", 'error', 6000);
          send({ type: 'unplayable', id: S.now.id, code: e.data });
        }
      }
    });
  }

  function destroyPlayer() {
    if (player) { try { player.destroy(); } catch (e) { /* gone */ } }
    player = null;
    ytReady = false;
    loadedId = null;
    pod.classList.remove('is-live');
  }

  function roomPos() {
    if (!S || !S.now) return 0;
    return S.status === 'playing' ? (serverNow() - S.startedAt) / 1000 : S.pausedAt;
  }
  function duration() {
    if (!S || !S.now) return 0;
    if (S.now.duration) return S.now.duration;
    if (player && ytReady && loadedId === S.now.id) { var d = player.getDuration(); if (d > 0) return d; }
    return 0;
  }

  // Keep this player in step with the room
  function sync() {
    if (!player || !ytReady || !S) return;
    if (!S.now) {
      if (loadedId) { try { player.stopVideo(); } catch (e) { /* ignore */ } loadedId = null; }
      return;
    }
    var pos = roomPos();
    if (loadedId !== S.now.id) {
      loadedId = S.now.id;
      reportedDur = null;
      notPlayingSince = 0;
      if (S.status === 'playing' && pos > 0) player.loadVideoById({ videoId: S.now.id, startSeconds: pos });
      else player.cueVideoById({ videoId: S.now.id, startSeconds: Math.max(0, pos) });
      lastSeek = Date.now();
      return;
    }
    var st = player.getPlayerState(), cur = player.getCurrentTime() || 0;
    if (S.status === 'playing') {
      if (pos < 0) { if (st === 1) player.pauseVideo(); return; }     // starts in a moment
      if (st !== 1 && st !== 3) player.playVideo();
      if (st === 1 && Math.abs(cur - pos) > 0.7 && Date.now() - lastSeek > 1500) { player.seekTo(pos, true); lastSeek = Date.now(); }
      // autoplay blocked (iPhone): ask for one tap on the video itself
      if (st === 1 || st === 3) notPlayingSince = 0;
      else if (!notPlayingSince) notPlayingSince = Date.now();
      else if (!stuckHint && Date.now() - notPlayingSince > 3500) { stuckHint = true; flash('Tap the video once to start the sound.', 'ok', 7000); }
    } else {
      if (st === 1 || st === 3) player.pauseVideo();
      if (Math.abs(cur - pos) > 0.5 && Date.now() - lastSeek > 1000) { player.seekTo(pos, true); lastSeek = Date.now(); }
    }
    if (reportedDur !== S.now.id && !S.now.duration) {
      var d = player.getDuration();
      if (d > 0) { send({ type: 'duration', id: S.now.id, d: d }); reportedDur = S.now.id; }
    }
  }
  setInterval(sync, 400);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { clockSync(3); sync(); } });

  // ---- personal sound ----
  function applyVolume() {
    if (player && ytReady) {
      if (prefs.muted) player.mute(); else { player.unMute(); player.setVolume(Math.round(prefs.volume)); }
    }
    muteIcon.hidden = !prefs.muted;
    $('.wh-top').classList.toggle('is-on', prefs.muted);
  }
  applyVolume();
  var volTimer;
  function showVol() {
    volBox.hidden = false;
    volFill.style.width = (prefs.muted ? 0 : prefs.volume) + '%';
    clearTimeout(volTimer);
    volTimer = setTimeout(function () { volBox.hidden = true; }, 1300);
  }

  // ==========================================================================
  // Screen + panels
  // ==========================================================================
  function setSong(t) {
    if (songEl.textContent === t) return;
    songEl.textContent = t;
    var p = songEl.parentNode;
    p.classList.remove('is-long');
    requestAnimationFrame(function () {
      if (songEl.scrollWidth > p.clientWidth + 2) {
        p.style.setProperty('--marquee', Math.max(8, songEl.scrollWidth / 26).toFixed(1) + 's');
        p.classList.add('is-long');
      }
    });
  }

  function render() {
    if (!S) return;
    stateIcon.className = 'scr-state' + (S.status === 'playing' ? ' is-playing' : S.status === 'paused' ? ' is-paused' : '');
    head.textContent = S.now ? (S.status === 'paused' ? 'Paused' : 'Now playing') : 'Queue empty';
    countEl.textContent = S.listeners.length + ' in';
    if (S.now) {
      setSong(S.now.title);
      artistEl.textContent = S.now.channel + (S.now.by ? ' · added by ' + S.now.by : '');
    } else {
      setSong('Nothing playing');
      artistEl.textContent = 'Add a song below';
    }
    if (!mini) { renderQueue(); renderPeople(); renderHistory(); }
  }

  function songRow(item, meta) {
    var img = el('img', 'thumb');
    img.src = thumb(item.id); img.alt = ''; img.loading = 'lazy'; img.width = 64; img.height = 36;
    img.addEventListener('error', function () { img.style.visibility = 'hidden'; });
    var info = el('div');
    info.appendChild(el('p', 't-title', item.title));
    info.appendChild(el('p', 't-meta', meta));
    return [img, info];
  }

  function renderQueue() {
    var list = $('[data-queue]');
    list.textContent = '';
    S.queue.forEach(function (q, i) {
      var li = el('li');
      li.appendChild(el('span', 'q-pos', String(i + 1)));
      songRow(q, q.channel + ' · ' + (q.mine ? 'you' : (q.by || 'someone')) + (q.duration ? ' · ' + fmt(q.duration) : ''))
        .forEach(function (n) { li.appendChild(n); });
      var side = el('div', 'q-side'), vote = el('div', 'q-vote');
      var up = el('button', q.myVote === 1 ? 'is-on' : '', '▲');
      up.type = 'button'; up.setAttribute('aria-label', 'Vote up: play sooner'); up.setAttribute('aria-pressed', String(q.myVote === 1));
      up.addEventListener('click', function () { send({ type: 'vote', uid: q.uid, v: q.myVote === 1 ? 0 : 1 }); });
      var down = el('button', q.myVote === -1 ? 'is-on' : '', '▼');
      down.type = 'button'; down.setAttribute('aria-label', 'Vote down: play later'); down.setAttribute('aria-pressed', String(q.myVote === -1));
      down.addEventListener('click', function () { send({ type: 'vote', uid: q.uid, v: q.myVote === -1 ? 0 : -1 }); });
      vote.appendChild(up);
      vote.appendChild(el('span', 'q-score', (q.score > 0 ? '+' : '') + q.score));
      vote.appendChild(down);
      side.appendChild(vote);
      if (q.mine || (S.me && S.me.role === 'h')) {
        var rm = el('button', 'q-remove', '✕');
        rm.type = 'button'; rm.setAttribute('aria-label', 'Remove from the queue');
        rm.addEventListener('click', function () { send({ type: 'remove', uid: q.uid }); });
        side.appendChild(rm);
      }
      li.appendChild(side);
      list.appendChild(li);
    });
    $('[data-queue-empty]').hidden = S.queue.length > 0;
    $('[data-queue-count]').textContent = S.queue.length ? S.queue.length + (S.queue.length === 1 ? ' song' : ' songs') : '';
  }

  function renderPeople() {
    var ul = $('[data-people]');
    ul.textContent = '';
    S.listeners.forEach(function (p) {
      var me = S.me && p.cid === S.me.cid;
      ul.appendChild(el('li', (me ? 'is-me' : '') + (p.host ? ' is-host' : ''), (p.name || 'Listener') + (me ? ' (you)' : '')));
    });
    var edit = $('[data-name-edit]');
    if (document.activeElement !== edit) edit.value = session ? (session.name || '') : '';
  }

  function renderHistory() {
    var ol = $('[data-history]');
    ol.textContent = '';
    S.history.forEach(function (h) {
      var li = el('li');
      songRow(h, h.channel + (h.by ? ' · ' + h.by : '')).forEach(function (n) { li.appendChild(n); });
      var b = el('button', 'mini-btn', 'Again');
      b.type = 'button'; b.setAttribute('aria-label', 'Queue it again');
      b.addEventListener('click', function () { send({ type: 'add', input: h.id }); });
      li.appendChild(b);
      ol.appendChild(li);
    });
    panels.history.hidden = !S.history.length;
  }

  // progress bar + times, always from the room's clock
  var dragging = false;
  setInterval(function () {
    if (!S || current !== 'player') return;
    var d = duration(), p = S.now ? Math.max(0, roomPos()) : 0;
    if (d) p = Math.min(p, d);
    if (!dragging) {
      var f = d ? p / d : 0;
      fillEl.style.width = (f * 100).toFixed(2) + '%';
      knobEl.style.left = (f * 100).toFixed(2) + '%';
      seekEl.setAttribute('aria-valuenow', String(Math.round(f * 100)));
      curEl.textContent = fmt(p);
    }
    remEl.textContent = d ? '-' + fmt(d - p) : '-:--';
  }, 250);

  // ---- add: search or link ----
  function addMsg(t, kind) {
    addMsgEl.textContent = t;
    addMsgEl.className = 'add-msg ' + (kind === 'ok' ? 'is-ok' : 'is-error');
  }
  function looksLikeLink(s) { return /youtu\.?be|youtube\.com/i.test(s) || /^[A-Za-z0-9_-]{11}$/.test(s.trim()); }

  $('[data-add]').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = addIn.value.trim();
    if (!v || !session) return;
    if (looksLikeLink(v)) {
      send({ type: 'add', input: v });
      addIn.value = '';
      results.textContent = '';
      addMsg('Adding…', 'ok');
      return;
    }
    if (!status.search) { addMsg("Search isn't switched on yet. Paste a YouTube link instead."); return; }
    addMsg('Searching…', 'ok');
    api('search?q=' + encodeURIComponent(v), { auth: session.token }).then(function (j) {
      if (j.__status === 501) { status.search = false; addMsg("Search isn't switched on yet. Paste a YouTube link instead."); return; }
      if (!j.results) { addMsg(j.error || 'Search failed. Paste a link instead.'); return; }
      addMsg(j.results.length ? '' : 'No results. Try other words, or paste a link.', 'ok');
      results.textContent = '';
      j.results.forEach(function (r) {
        var li = el('li');
        songRow(r, r.channel).forEach(function (n) { li.appendChild(n); });
        var b = el('button', 'mini-btn', 'Queue +');
        b.type = 'button';
        b.addEventListener('click', function () { send({ type: 'add', input: r.id }); b.disabled = true; b.textContent = 'Queued'; });
        li.appendChild(b);
        results.appendChild(li);
      });
    }).catch(function () { addMsg('No connection. Try again.'); });
  });

  // ---- your name ----
  $('[data-name-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!session) return;
    session.name = $('[data-name-edit]').value.trim().slice(0, 24);
    save('xotic-party', session);
    save('xotic-party-name', session.name);
    send({ type: 'hello', name: session.name });
    $('[data-name-edit]').blur();
  });

  // ---- host ----
  var hostCode = '', hostTimer;
  function refreshCode() {
    if (!session || session.role !== 'h') return;
    api('host/code', { auth: session.token }).then(function (j) { if (j.code) showCode(j); });
  }
  function showCode(j) {
    hostCode = j.code;
    $('[data-host-code]').textContent = j.code.slice(0, 3) + ' ' + j.code.slice(3);
    var when = new Date(j.changesAt);
    $('[data-host-when]').textContent = (j.period === 'hourly' ? 'Changes every hour. Next: ' : 'Changes every day. Next: ')
      + when.toLocaleString([], j.period === 'hourly' ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' }) + '.';
    $$('[data-period]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-period') === j.period); });
    clearTimeout(hostTimer);
    hostTimer = setTimeout(refreshCode, Math.max(5000, j.changesAt - Date.now() + 2000));
  }
  function copy(text, done) {
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { flash(done, 'ok', 1800); }, function () { window.prompt('Copy this:', text); });
    else window.prompt('Copy this:', text);
  }
  $('[data-copy-code]').addEventListener('click', function () { if (hostCode) copy(hostCode, 'Code copied'); });
  $('[data-copy-link]').addEventListener('click', function () { if (hostCode) copy(location.origin + '/music#code=' + hostCode, 'Invite link copied'); });
  $$('[data-period]').forEach(function (b) {
    b.addEventListener('click', function () {
      api('host/settings', { auth: session.token, body: { period: b.getAttribute('data-period') } }).then(function (j) { if (j.code) showCode(j); });
    });
  });
  $('[data-rotate]').addEventListener('click', function () {
    if (!window.confirm('Make a new code now? Everyone else in the room has to enter it to come back in.')) return;
    api('host/settings', { auth: session.token, body: { rotate: true } }).then(function (j) { if (j.code) { showCode(j); flash('New code: ' + j.code, 'ok', 4000); } });
  });

  // ==========================================================================
  // The wheel: buttons run the room, circling it sets your own volume
  // ==========================================================================
  var wheelAngle = null, wheelDragged = false, startXY = null;
  function act(name) {
    if (!session || !S || current !== 'player') return;
    if (name === 'mute') {
      prefs.muted = !prefs.muted;
      save('xotic-party-prefs', prefs);
      applyVolume();
      flash(prefs.muted ? 'Muted, just for you' : 'Sound on', 'ok', 1400);
      return;
    }
    if (name === 'toggle') send({ type: S.status === 'playing' ? 'pause' : 'play' });
    if (name === 'next') send({ type: 'next' });
    if (name === 'prev') send({ type: 'prev' });
  }
  $$('[data-act]').forEach(function (b) {
    b.addEventListener('click', function (e) {
      if (wheelDragged) { e.preventDefault(); return; }
      act(b.getAttribute('data-act'));
    });
  });

  function angleOf(e) {
    var r = wheel.getBoundingClientRect();
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
  }
  wheel.addEventListener('pointerdown', function (e) {
    if (e.target.closest('.wh-center') || current !== 'player') return;
    wheelAngle = angleOf(e);
    wheelDragged = false;
    startXY = [e.clientX, e.clientY];
  });
  wheel.addEventListener('pointermove', function (e) {
    if (wheelAngle === null) return;
    if (!wheelDragged) {
      if (Math.abs(e.clientX - startXY[0]) + Math.abs(e.clientY - startXY[1]) < 10) return;
      wheelDragged = true;
      wheel.classList.add('is-turning');
      try { wheel.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    var a = angleOf(e), d = a - wheelAngle;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    wheelAngle = a;
    prefs.volume = Math.max(0, Math.min(100, prefs.volume + d / 3));    // about 300° from silent to full
    if (prefs.muted && d > 0) prefs.muted = false;
    applyVolume();
    showVol();
  });
  ['pointerup', 'pointercancel'].forEach(function (t) {
    wheel.addEventListener(t, function () {
      if (wheelAngle === null) return;
      wheelAngle = null;
      wheel.classList.remove('is-turning');
      if (wheelDragged) { save('xotic-party-prefs', prefs); setTimeout(function () { wheelDragged = false; }, 0); }
    });
  });

  // ---- position bar (moves the whole room) ----
  function frac(e) {
    var r = seekEl.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  }
  function preview(f) {
    fillEl.style.width = (f * 100) + '%';
    knobEl.style.left = (f * 100) + '%';
    curEl.textContent = fmt(f * duration());
  }
  seekEl.addEventListener('pointerdown', function (e) {
    if (!S || !S.now || !duration()) return;
    dragging = true;
    seekEl.classList.add('is-drag');
    try { seekEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    preview(frac(e));
  });
  seekEl.addEventListener('pointermove', function (e) { if (dragging) preview(frac(e)); });
  seekEl.addEventListener('pointerup', function (e) {
    if (!dragging) return;
    dragging = false;
    seekEl.classList.remove('is-drag');
    send({ type: 'seek', pos: frac(e) * duration() });
  });
  seekEl.addEventListener('pointercancel', function () { dragging = false; seekEl.classList.remove('is-drag'); });
  seekEl.addEventListener('keydown', function (e) {
    if (!S || !S.now || !duration()) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      send({ type: 'seek', pos: Math.max(0, roomPos() + (e.key === 'ArrowRight' ? 10 : -10)) });
    }
  });

  // ==========================================================================
  // Pop out: a floating always-on-top player (Chrome/Edge), else a small window
  // ==========================================================================
  var popWin = null, away = false;
  popBtn.addEventListener('click', function () {
    if (!session) return;
    var url = '/music?mini=1';
    function popup() {
      var w = window.open(url, 'xotic-player', 'popup,width=344,height=660');
      if (!w) { flash('Your browser blocked the pop-out window.'); return; }
      popWin = w;
      goAway();
      var t = setInterval(function () { if (w.closed) { clearInterval(t); comeBack(); } }, 800);
    }
    if (window.documentPictureInPicture) {
      window.documentPictureInPicture.requestWindow({ width: 344, height: 640 }).then(function (w) {
        popWin = w;
        var st = w.document.createElement('style');
        st.textContent = 'html,body{margin:0;height:100%;background:#12100D;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}';
        w.document.head.appendChild(st);
        var f = w.document.createElement('iframe');
        f.src = url;
        f.title = 'XOTIC player';
        f.allow = 'autoplay; encrypted-media; picture-in-picture';
        w.document.body.appendChild(f);
        goAway();
        w.addEventListener('pagehide', comeBack);
      }).catch(popup);
    } else popup();
  });
  function goAway() { away = true; destroyPlayer(); show('away'); }
  function comeBack() {
    if (!away) return;
    away = false;
    popWin = null;
    if (!session) return;
    show('player');
    createPlayer();
  }
  $('[data-bring-back]').addEventListener('click', function () {
    try { if (popWin) popWin.close(); } catch (e) { /* closed */ }
    comeBack();
  });

  // pop-out window: scale the player to the window
  if (mini) {
    var fit = function () { pod.style.setProperty('--fit', Math.min(window.innerWidth / 336, window.innerHeight / 624, 1.6).toFixed(3)); };
    fit();
    window.addEventListener('resize', fit);
  }

  // ---- 3D: tilt toward the pointer while nothing is playing ----
  if (fine && !reduce && !mini) {
    stage.addEventListener('pointermove', function (e) {
      if (pod.classList.contains('is-live')) return;
      var r = stage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      stage.style.setProperty('--ry', (x * 36 - 10).toFixed(1) + 'deg');
      stage.style.setProperty('--rx', (-y * 22 + 4).toFixed(1) + 'deg');
    });
    stage.addEventListener('pointerleave', function () {
      stage.style.removeProperty('--ry');
      stage.style.removeProperty('--rx');
    });
  }
})();
