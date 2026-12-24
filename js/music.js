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
  // iPhone and iPad keep volume on the side buttons: websites can't change it there
  var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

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
  var fullBtn = $('[data-full]'), bigTitle = $('[data-big-title]'), clearBtn = $('[data-clear]');
  var inFrame = false;
  try { inFrame = window.top !== window; } catch (e) { inFrame = true; }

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

  var current = 'lock', pageTitle = document.title;
  function setTitle() {
    var t = pageTitle;
    if (current === 'player' && S && S.now) t = (S.status === 'paused' ? 'Paused · ' : '') + S.now.title + ' — XOTIC';
    if (document.title !== t) document.title = t;
  }
  function show(name) {
    current = name;
    setTitle();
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

  // ---- the diary: "How it works" before joining, then four tabs ----
  var diary = $('[data-diary]'), tabList = $('[data-tabs]');
  var tabs = $$('[role="tab"]', tabList), tabPanels = $$('[data-tabpanel]');
  var activeTab = 'playing';
  $('[data-date]').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  function selectTab(name, focus) {
    activeTab = name;
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    tabPanels.forEach(function (tp) { tp.hidden = tp.getAttribute('data-tabpanel') !== name; });
    diary.setAttribute('data-tab', name);
    if (name === 'room' && chatList) { $('#tab-room').classList.remove('has-new'); chatList.scrollTop = chatList.scrollHeight; }
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t.getAttribute('data-tab')); });
    t.addEventListener('keydown', function (e) {
      var k = e.key, j = null;
      if (k === 'ArrowDown' || k === 'ArrowRight') j = (i + 1) % tabs.length;
      else if (k === 'ArrowUp' || k === 'ArrowLeft') j = (i + tabs.length - 1) % tabs.length;
      else if (k === 'Home') j = 0;
      else if (k === 'End') j = tabs.length - 1;
      if (j === null) return;
      e.preventDefault();
      selectTab(tabs[j].getAttribute('data-tab'), true);
    });
  });

  function revealPanels(joined) {
    if (mini) return;
    var host = !!(joined && session && session.role === 'h');
    panels.intro.hidden = joined;
    tabList.hidden = !joined;
    panels.host.hidden = !host;
    diary.classList.toggle('is-host', host);
    $('[data-pl-name]').readOnly = !host;
    $('[data-pl-caption]').textContent = host ? 'Everyone can play these. Only you can change them.' : 'Made by the host';
    if (!joined && CHAT) { CHAT.msgs = []; renderChat(); $('#tab-room').classList.remove('has-new'); }   // (CHAT is set further down)
    if (joined) selectTab('playing');
    else {
      tabPanels.forEach(function (tp) { tp.hidden = true; });
      diary.setAttribute('data-tab', 'intro');
    }
  }

  // Windows of this site talk to each other, so the room never plays twice:
  // a pop-out answers "who's playing?" and closes when the page takes the music back.
  var bc = null, otherPlayer = false;
  try { bc = new BroadcastChannel('xotic-party'); } catch (e) { /* old browser */ }
  if (bc) {
    bc.onmessage = function (e) {
      var d = e.data || {};
      if (d.t === 'who' && mini && started) bc.postMessage({ t: 'here' });
      else if (d.t === 'here' && !mini) otherPlayer = true;
      else if (d.t === 'close' && mini && !inFrame) window.close();
      else if (d.t === 'bye' && !mini && away && popKind !== 'pip') comeBack();
    };
    if (!mini) bc.postMessage({ t: 'who' });
  }
  if (mini) window.addEventListener('pagehide', function () { if (bc && started) bc.postMessage({ t: 'bye' }); });

  function resumeOrAway() {
    if (otherPlayer) { away = true; popKind = 'other'; start(); return; }   // the pop-out is playing: no second player
    $('[data-resume-name]').textContent = session.name ? ', ' + session.name : '';
    show('resume');
  }
  api('status').then(function (s) {
    status = s;
    if (!s.configured) { show('off'); return; }
    if (!session) { show('lock'); return; }
    if (mini) { start(); return; }          // the pop-out starts straight away
    setTimeout(resumeOrAway, 150);
  }).catch(function () { if (session) resumeOrAway(); else show('lock'); });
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

  var started = false;
  function start() {
    if (!session || started) return;
    started = true;
    show(away ? 'away' : 'player');
    revealPanels(true);
    connect();
    if (!away) loadYouTube(createPlayer);
    if (session.role === 'h') refreshCode();
    if (fine && !mini) popBtn.hidden = false;
  }

  function leave(message) {
    closedByUs = true;
    started = false;
    if (away && bc) bc.postMessage({ t: 'close' });
    away = false;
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
    if (m.type === 'chat_all') { CHAT.msgs = m.msgs || []; CHAT.days = m.days || 1; renderChat(true); return; }
    if (m.type === 'chat_add' && m.m) { chatAdd(m.m); return; }
    if (m.type === 'chat_del') { chatDel(m.id); return; }
    if (m.type === 'msg') {
      if (m.to === 'chat') { chatSay(m.text); if (lastChat && !chatIn.value) chatIn.value = lastChat; return; }
      if (m.to === 'pl') {
        if (plOpenBox.hidden) flash(m.text, m.kind); else plMsg(m.text, m.kind);
        return;
      }
      addMsg(m.text, m.kind);
      if (m.kind === 'ok' && activeTab !== 'playing') flash(m.text, 'ok', 2200);
      if (m.kind !== 'ok') flash(m.text);
      return;
    }
    if (m.type === 'playlists') {
      PL.lists = m.lists || [];
      renderLists();
      if (PL.open && !PL.lists.some(function (l) { return l.pid === PL.open; })) closeList();
      return;
    }
    if (m.type === 'playlist' && m.list) {
      if (m.open) showList(m.list.pid);
      if (PL.open === m.list.pid) { PL.list = m.list; renderOpen(); }
      return;
    }
    if (m.type === 'state') {
      if (!S && bestRtt === Infinity) offset = m.serverTime - Date.now();
      var newSong = !S || !S.now || !m.now || S.now.id !== m.now.id;
      var was = S;
      S = m;
      if (newSong) stuckHint = false;
      render();
      sync();
      // someone changed shuffle or repeat: say so on everyone's screen
      if (was && was.repeat !== S.repeat) flash(REPEAT_SAY[S.repeat] || 'Repeat off', 'ok', 1800);
      else if (was && was.shuffle !== S.shuffle) flash(S.shuffle ? 'Shuffle on' : 'Shuffle off', 'ok', 1800);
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
      // Computers: no YouTube controls (the wheel runs the room). Phones and tablets: YouTube's
      // controls stay on, because its full-screen button is the way into the phone's picture-in-picture.
      playerVars: { controls: fine ? 0 : 1, disablekb: 1, playsinline: 1, rel: 0, fs: fine ? 0 : 1, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: function () { ytReady = true; applyVolume(); pod.classList.add('is-live'); fullBtn.hidden = mini; sync(); },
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
    fullBtn.hidden = true;
    bigOff();
  }

  // ---- full screen: the browser's own where it can, else a big video (iPhone) ----
  function bigOn() {
    document.documentElement.classList.add('yt-big');
    $('[data-big-close]').focus();
  }
  function bigOff() { document.documentElement.classList.remove('yt-big'); }
  fullBtn.addEventListener('click', function () {
    var f = player && ytReady && player.getIframe ? player.getIframe() : null;
    if (!f) return;
    var req = f.requestFullscreen || f.webkitRequestFullscreen;
    if (req && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
      try {
        var r = req.call(f);
        if (r && r.catch) r.catch(bigOn);
        return;
      } catch (e) { /* fall through */ }
    }
    bigOn();
  });
  $('[data-big-close]').addEventListener('click', bigOff);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') bigOff(); });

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
      // the video ended here but the room still plays it (repeat one): back to the room's spot
      var d = duration();
      if (st === 0 && (!d || pos < d - 2)) { player.seekTo(pos, true); lastSeek = Date.now(); }
      if (st !== 1 && st !== 3) player.playVideo();
      if (st === 1 && Math.abs(cur - pos) > 0.7 && Date.now() - lastSeek > 1500) { player.seekTo(pos, true); lastSeek = Date.now(); }
      // autoplay blocked (iPhone): ask for one tap on the video itself
      if (st === 1 || st === 3) notPlayingSince = 0;
      else if (!notPlayingSince) notPlayingSince = Date.now();
      else if (!stuckHint && Date.now() - notPlayingSince > 3500) { stuckHint = true; flash((fine ? 'Click' : 'Tap') + ' the video once to start the sound.', 'ok', mini ? 20000 : 7000); }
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
    $('.wh-top').setAttribute('aria-pressed', String(prefs.muted));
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
    bigTitle.textContent = S.now ? S.now.title : 'XOTIC';
    if (S.now) {
      setSong(S.now.title);
      artistEl.textContent = S.now.channel + (S.now.by ? ' · added by ' + S.now.by : '');
    } else {
      setSong('Nothing playing');
      artistEl.textContent = 'Add a song below';
    }
    renderModes();
    setTitle();
    if (!mini) { renderQueue(); renderPeople(); renderHistory(); }
  }

  // ---- shuffle and repeat (the whole room) ----
  var shufBtn = $('[data-shuffle]'), repBtn = $('[data-repeat]');
  var REPEAT_NEXT = { off: 'all', all: 'one', one: 'off' };
  var REPEAT_SAY = { off: 'Repeat off', all: 'Repeat all: the queue goes round', one: 'Repeat one: this song again' };
  function renderModes() {
    var r = S.repeat || 'off', sh = !!S.shuffle;
    shufBtn.classList.toggle('is-on', sh);
    shufBtn.setAttribute('aria-pressed', String(sh));
    shufBtn.setAttribute('aria-label', sh ? 'Shuffle is on. Press to turn it off, for everyone' : 'Shuffle is off. Press to turn it on, for everyone');
    repBtn.classList.toggle('is-on', r !== 'off');
    repBtn.setAttribute('data-mode', r);
    repBtn.setAttribute('aria-label', r === 'off' ? 'Repeat is off. Press to repeat the queue, for everyone'
      : r === 'all' ? 'Repeating the queue. Press to repeat just this song, for everyone'
      : 'Repeating this song. Press to turn repeat off, for everyone');
    if (mini) return;
    var lines = [];
    if (r === 'one') lines.push('Repeat one: this song keeps playing until someone skips it.');
    else if (r === 'all') lines.push('Repeat all: each song goes back to the end of the queue after it plays.');
    if (sh && r !== 'one') lines.push('Shuffle: the next song is picked at random, but upvoted songs still go first.');
    var qm = $('[data-queue-mode]');
    qm.textContent = lines.join(' ');
    qm.hidden = !lines.length;
  }
  shufBtn.addEventListener('click', function () {
    if (!session || !S || current !== 'player') return;
    send({ type: 'shuffle', v: !S.shuffle });
  });
  repBtn.addEventListener('click', function () {
    if (!session || !S || current !== 'player') return;
    send({ type: 'repeat', v: REPEAT_NEXT[S.repeat || 'off'] });
  });

  function songRow(item, meta) {
    var img = el('img', 'thumb');
    img.src = thumb(item.id); img.alt = ''; img.loading = 'lazy'; img.width = 64; img.height = 36;
    img.addEventListener('error', function () { img.style.visibility = 'hidden'; });
    var info = el('div');
    info.appendChild(el('p', 't-title', item.title));
    info.appendChild(el('p', 't-meta', meta));
    return [img, info];
  }

  function isHost() { return !!(S && S.me && S.me.role === 'h'); }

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
      if (isHost()) {
        var rm = el('button', 'q-remove', '✕');
        rm.type = 'button'; rm.setAttribute('aria-label', 'Remove from the queue');
        rm.addEventListener('click', function () { send({ type: 'remove', uid: q.uid }); });
        side.appendChild(rm);
      }
      li.appendChild(side);
      list.appendChild(li);
    });
    $('[data-queue-empty]').hidden = S.queue.length > 0;
    clearBtn.hidden = !(isHost() && S.queue.length > 1);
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
      var b = el('button', 'again-btn');
      b.type = 'button'; b.setAttribute('aria-label', 'Queue it again'); b.title = 'Queue it again';
      b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>';   // fixed markup, no user text
      b.addEventListener('click', function () { send({ type: 'add', input: h.id }); });
      li.appendChild(b);
      ol.appendChild(li);
    });
    $('[data-history-empty]').hidden = S.history.length > 0;
  }

  // ==========================================================================
  // Chat (In the room tab). Everything people write is put on the page as plain text;
  // only http(s) links become links, opened in a new tab.
  // ==========================================================================
  var CHAT = { msgs: [], days: 1 }, lastChat = '';
  var chatList = $('[data-chat-list]'), chatIn = $('[data-chat-input]'), chatDaysSel = $('[data-chat-days]');
  var chatMsgEl = $('[data-chat-msg]'), chatMsgTimer;
  // the same characters the server keeps (it drops the rest anyway)
  var CHAT_BAD = null;
  try { CHAT_BAD = new RegExp('[^\\p{L}\\p{M}\\p{N} .,!?\'"’‘“”\\-–—()\\/:@#&+=%_~\\p{Extended_Pictographic}\\u200d\\ufe0f\\u{1F3FB}-\\u{1F3FF}\\u{1F1E6}-\\u{1F1FF}]', 'gu'); } catch (e) { /* old browser: the server filters */ }

  function chatSay(t) {
    chatMsgEl.textContent = t;
    clearTimeout(chatMsgTimer);
    chatMsgTimer = setTimeout(function () { chatMsgEl.textContent = ''; }, 3500);
  }
  function clock(t) {
    var d = new Date(t), now = new Date();
    var hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? hm : d.toLocaleDateString([], { weekday: 'short' }) + ' ' + hm;
  }
  function linkify(p, text) {
    var re = /https?:\/\/[^\s]+/gi, last = 0, m;
    while ((m = re.exec(text))) {
      var raw = m[0], url = raw.replace(/[.,!?:)]+$/, ''), a = null;
      if (m.index > last) p.appendChild(document.createTextNode(text.slice(last, m.index)));
      try {
        var u = new URL(url);
        if (u.protocol === 'https:' || u.protocol === 'http:') {
          a = document.createElement('a');
          a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow ugc';
          a.textContent = url.length > 48 ? url.slice(0, 45) + '…' : url;
        }
      } catch (e) { /* not a link */ }
      p.appendChild(a || document.createTextNode(url));
      if (url.length < raw.length) p.appendChild(document.createTextNode(raw.slice(url.length)));
      last = m.index + raw.length;
    }
    if (last < text.length) p.appendChild(document.createTextNode(text.slice(last)));
  }
  function chatRow(x) {
    var mine = !!(S && S.me && x.by === S.me.cid);
    var li = el('li', (mine ? 'is-me' : '') + (x.host ? ' is-host' : ''));
    li.setAttribute('data-id', String(x.id));
    var head = el('p', 'c-head');
    head.appendChild(el('b', 'c-name', x.name + (x.host && !/^host$/i.test(x.name) ? ' · host' : '') + (mine ? ' (you)' : '')));
    head.appendChild(el('span', 'c-time', clock(x.t)));
    li.appendChild(head);
    var p = el('p', 'c-text');
    linkify(p, String(x.text || ''));
    li.appendChild(p);
    if (isHost()) {
      var d = el('button', 'c-del', '✕');
      d.type = 'button'; d.setAttribute('aria-label', 'Delete this message');
      d.addEventListener('click', function () { send({ type: 'chat_del', id: x.id }); });
      li.appendChild(d);
    }
    return li;
  }
  function chatMeta() {
    chatList.hidden = !CHAT.msgs.length;
    $('[data-chat-empty]').hidden = CHAT.msgs.length > 0;
    chatDaysSel.value = String(CHAT.days);
    $('[data-chat-fine]').textContent = 'Messages are deleted after ' + CHAT.days + (CHAT.days === 1 ? ' day' : ' days')
      + (isHost() ? ', or when you clear them.' : '. Links open in a new tab.');
  }
  function renderChat(toEnd) {
    chatList.textContent = '';
    CHAT.msgs.forEach(function (x) { chatList.appendChild(chatRow(x)); });
    chatMeta();
    if (toEnd) chatList.scrollTop = chatList.scrollHeight;
  }
  function chatAdd(x) {
    var near = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 80;
    CHAT.msgs.push(x);
    if (CHAT.msgs.length > 150) { CHAT.msgs.shift(); if (chatList.firstChild) chatList.removeChild(chatList.firstChild); }
    chatList.appendChild(chatRow(x));
    chatMeta();
    var mine = !!(S && S.me && x.by === S.me.cid);
    if (mine) lastChat = '';
    if (near || mine) chatList.scrollTop = chatList.scrollHeight;
    if (!mine && activeTab !== 'room') $('#tab-room').classList.add('has-new');
  }
  function chatDel(id) {
    CHAT.msgs = CHAT.msgs.filter(function (x) { return x.id !== id; });
    var li = chatList.querySelector('[data-id="' + Number(id) + '"]');
    if (li) li.parentNode.removeChild(li);
    chatMeta();
  }
  chatIn.addEventListener('input', function () {
    if (!CHAT_BAD) return;
    var v = chatIn.value, clean = v.replace(CHAT_BAD, '');
    if (clean !== v) { chatIn.value = clean; chatSay("Some symbols can't be used in the chat, like < > { } [ ] ; or $."); }
  });
  $('[data-chat-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = chatIn.value.replace(/\s+/g, ' ').trim();
    if (!t || !session) return;
    lastChat = t;
    send({ type: 'chat', text: t });
    chatIn.value = '';
  });
  chatDaysSel.addEventListener('change', function () { send({ type: 'chat_days', d: Number(chatDaysSel.value) }); });
  $('[data-chat-clear]').addEventListener('click', function () {
    if (CHAT.msgs.length && window.confirm('Delete every message in the chat, for everyone?')) send({ type: 'chat_clear' });
  });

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
    runSearch(v, addMsg, results, ['Queue +', 'Queued'], function (id) { send({ type: 'add', input: id }); });
  });

  // search, then one button per result
  function runSearch(v, say, box, label, pick) {
    if (!status.search) { say("Search isn't switched on yet. Paste a YouTube link instead."); return; }
    say('Searching…', 'ok');
    api('search?q=' + encodeURIComponent(v), { auth: session.token }).then(function (j) {
      if (j.__status === 501) { status.search = false; say("Search isn't switched on yet. Paste a YouTube link instead."); return; }
      if (!j.results) { say(j.error || 'Search failed. Paste a link instead.'); return; }
      say(j.results.length ? '' : 'No results. Try other words, or paste a link.', 'ok');
      box.textContent = '';
      j.results.forEach(function (r) {
        var li = el('li');
        songRow(r, r.channel).forEach(function (n) { li.appendChild(n); });
        var b = el('button', 'mini-btn', label[0]);
        b.type = 'button';
        b.addEventListener('click', function () { pick(r.id); b.disabled = true; b.textContent = label[1]; });
        li.appendChild(b);
        box.appendChild(li);
      });
    }).catch(function () { say('No connection. Try again.'); });
  }

  clearBtn.addEventListener('click', function () {
    if (!S || !window.confirm('Clear all ' + S.queue.length + ' songs from the queue? The song playing now keeps playing.')) return;
    send({ type: 'clear' });
  });

  // ==========================================================================
  // Playlists (host only): kept in the room, played any time
  // ==========================================================================
  var PL = { lists: [], open: null, list: null };
  var plHome = $('[data-pl-home]'), plOpenBox = $('[data-pl-open]'), plName = $('[data-pl-name]');
  var plMsgEl = $('[data-pl-msg]'), plResults = $('[data-pl-results]'), plAddIn = $('[data-pl-add-input]');
  function plMsg(t, kind) { plMsgEl.textContent = t; plMsgEl.className = 'add-msg ' + (kind === 'ok' ? 'is-ok' : 'is-error'); }
  function songsWord(n) { return n + (n === 1 ? ' song' : ' songs'); }
  function length(sec) { return sec >= 3600 ? Math.floor(sec / 3600) + ' h ' + Math.round(sec % 3600 / 60) + ' min' : sec >= 60 ? Math.round(sec / 60) + ' min' : ''; }

  function renderLists() {
    var ul = $('[data-pl-lists]');
    ul.textContent = '';
    PL.lists.forEach(function (l) {
      var li = el('li'), row = el('button', 'pl-row');
      row.type = 'button';
      row.appendChild(el('p', 't-title', l.name));
      row.appendChild(el('p', 't-meta', songsWord(l.count) + (l.duration ? ' · ' + length(l.duration) : '')));
      row.addEventListener('click', function () { openList(l.pid); });
      li.appendChild(row);
      var b = el('button', 'mini-btn', '▶ Play');
      b.type = 'button';
      b.disabled = !l.count;
      b.setAttribute('aria-label', 'Play ' + l.name + ' now');
      b.addEventListener('click', function () { send({ type: 'pl_play', pid: l.pid, mode: 'now' }); flash('Playing ' + l.name, 'ok', 1800); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    $('[data-pl-empty]').hidden = PL.lists.length > 0;
  }

  function showList(pid) {
    if (PL.open === pid) return;
    PL.open = pid;
    PL.list = null;
    var l = PL.lists.filter(function (x) { return x.pid === pid; })[0];
    plName.value = l ? l.name : '';
    $('[data-pl-info]').textContent = '';
    $('[data-pl-songs]').textContent = '';
    plResults.textContent = '';
    plAddIn.value = '';
    plMsg('', 'ok');
    plHome.hidden = true;
    plOpenBox.hidden = false;
  }
  function openList(pid) {
    showList(pid);
    send({ type: 'pl_get', pid: pid });
  }
  function closeList() {
    PL.open = null;
    PL.list = null;
    plOpenBox.hidden = true;
    plHome.hidden = false;
  }

  function renderOpen() {
    var l = PL.list;
    if (!l) return;
    if (document.activeElement !== plName) plName.value = l.name;
    var total = l.songs.reduce(function (n, x) { return n + (x.duration || 0); }, 0);
    $('[data-pl-info]').textContent = songsWord(l.songs.length) + (total ? ' · ' + length(total) : '');
    var ol = $('[data-pl-songs]');
    ol.textContent = '';
    l.songs.forEach(function (x, i) {
      var li = el('li');
      li.appendChild(el('span', 'q-pos', String(i + 1)));
      songRow(x, x.channel + (x.duration ? ' · ' + fmt(x.duration) : '')).forEach(function (n) { li.appendChild(n); });
      if (!isHost()) { ol.appendChild(li); return; }      // only the host changes playlists
      var side = el('div', 'q-side'), mv = el('div', 'q-move');
      [['▲', -1, 'Move up', i === 0], ['▼', 1, 'Move down', i === l.songs.length - 1]].forEach(function (d) {
        var b = el('button', '', d[0]);
        b.type = 'button';
        b.disabled = d[3];
        b.setAttribute('aria-label', d[2]);
        b.addEventListener('click', function () { send({ type: 'pl_move', pid: l.pid, id: x.id, d: d[1] }); });
        mv.appendChild(b);
      });
      side.appendChild(mv);
      var rm = el('button', 'q-remove', '✕');
      rm.type = 'button';
      rm.setAttribute('aria-label', 'Take it off this playlist');
      rm.addEventListener('click', function () { send({ type: 'pl_remove', pid: l.pid, id: x.id }); });
      side.appendChild(rm);
      li.appendChild(side);
      ol.appendChild(li);
    });
    $('[data-pl-songs-empty]').hidden = l.songs.length > 0;
    $$('[data-pl-play]').forEach(function (b) { b.disabled = !l.songs.length; });
  }

  $('[data-pl-new]').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('[data-pl-new-name]');
    send({ type: 'pl_create', name: input.value.trim() });
    input.value = '';
  });
  $('[data-pl-save-queue]').addEventListener('click', function () { send({ type: 'pl_save_queue' }); });
  $('[data-pl-back]').addEventListener('click', closeList);
  plName.addEventListener('change', function () {
    var v = plName.value.trim();
    if (v && PL.open) send({ type: 'pl_rename', pid: PL.open, name: v });
    else if (PL.list) plName.value = PL.list.name;
  });
  plName.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); plName.blur(); } });
  $$('[data-pl-play]').forEach(function (b) {
    b.addEventListener('click', function () { if (PL.open) send({ type: 'pl_play', pid: PL.open, mode: b.getAttribute('data-pl-play') }); });
  });
  $('[data-pl-add]').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = plAddIn.value.trim(), pid = PL.open;
    if (!v || !pid || !session) return;
    if (looksLikeLink(v)) {
      send({ type: 'pl_add', pid: pid, input: v });
      plAddIn.value = '';
      plResults.textContent = '';
      plMsg('Adding…', 'ok');
      return;
    }
    runSearch(v, plMsg, plResults, ['Add +', 'Added'], function (id) { send({ type: 'pl_add', pid: pid, input: id }); });
  });
  $('[data-pl-add-current]').addEventListener('click', function () { if (PL.open) send({ type: 'pl_add_current', pid: PL.open }); });
  $('[data-pl-delete]').addEventListener('click', function () {
    if (!PL.open || !window.confirm('Delete "' + plName.value + '"? This can\'t be undone.')) return;
    send({ type: 'pl_delete', pid: PL.open });
    closeList();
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
      if (ios) flash('On iPhone and iPad, use the side buttons for volume. Mute works here.', 'ok', 3200);
    }
    if (ios) return;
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
  var popWin = null, away = false, popKind = null;     // popKind: 'pip', 'window', or 'other' (opened from an earlier page)
  function openWindow() {
    var left = Math.max(0, (window.screen && screen.availWidth ? screen.availWidth : 1280) - 380);
    return window.open('/music?mini=1', 'xotic-player', 'popup,width=344,height=660,left=' + left + ',top=90');
  }
  popBtn.addEventListener('click', function () {
    if (!session) return;
    var url = '/music?mini=1';
    function popup() {
      var w = openWindow();
      if (!w) { flash('Your browser blocked the pop-out window.'); return; }
      popWin = w;
      popKind = 'window';
      goAway();
      var t = setInterval(function () { if (w.closed) { clearInterval(t); comeBack(); } }, 800);
    }
    if (window.documentPictureInPicture) {
      window.documentPictureInPicture.requestWindow({ width: 344, height: 640 }).then(function (w) {
        popWin = w;
        popKind = 'pip';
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
    popKind = null;
    if (!session) return;
    show('player');
    loadYouTube(createPlayer);
  }
  $('[data-bring-back]').addEventListener('click', function () {
    try { if (popWin) popWin.close(); } catch (e) { /* closed */ }
    if (bc) bc.postMessage({ t: 'close' });
    comeBack();
  });

  // Leaving for another page of the site while a song plays: the music moves to a
  // small window so you stay in the room. (The floating Picture-in-Picture window
  // can't do this: the browser closes it with the page that opened it.)
  document.addEventListener('click', function (e) {
    if (mini || !fine || !session || !S || !S.now || S.status !== 'playing') return;
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.origin !== location.origin || /^\/music(\.html)?\/?$/.test(u.pathname)) return;
    if (popKind === 'other' || (popKind === 'window' && popWin && !popWin.closed)) return;   // already playing elsewhere
    var w = openWindow();
    if (!w) return;
    if (popKind === 'pip' && popWin) {
      away = false;                      // the page is leaving: don't bring the player back here
      try { popWin.close(); } catch (err) { /* closed */ }
    }
    destroyPlayer();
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
