'use strict';
// Riding with others. A room is a four-letter code; everyone in it is on the same road under the same sky, among the same
// cars. Each page sends where its own bike is, a few times a second, and draws the others from what it hears.
{
const $ = id => document.getElementById(id), COL = ['#8fd6ff', '#ffb02e', '#7be08a', '#ff8d7a', '#d9a6ff', '#f4e06a', '#66e0d0', '#ffa6cf'];
const AT = 'https://xotic.dev/games/a-breath-within-the-roar/';
G.Room = class {
  constructor(game) { this.g = game; this.others = new Map(); this.tags = $('tags'); this.crew = $('crew'); this.sendT = 0; this.hudT = 0; this.code = ''; this.offs = []; }
  get on() { return !!this.you; }
  get host() { return this.on && this.hostId === this.you; }
  now() { return Math.max(0, (Date.now() + (this.off || 0) - this.t0) / 1000); }
  say(t, bad) { const e = $('roomSay'); e.textContent = t; e.classList.toggle('bad', !!bad); }

  join(code, again) {
    if (!/^https?:$/.test(location.protocol)) return this.say('Rooms need the version on xotic.dev.', 1);
    this.quiet(); const g = this.g, o = g.opt; this.say(again ? 'Lost the room. Reconnecting.' : code === 'new' ? 'Opening a room.' : 'Joining.');
    let ws; try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rides/ws?room=${encodeURIComponent(code)}`); } catch (e) { return this.say('This browser blocked the connection.', 1); }
    this.ws = ws; let met = false; const late = setTimeout(() => { if (!met) ws.close(); }, 9000);
    ws.onopen = () => ws.send(JSON.stringify({ hi: { n: o.name || '', b: g.bikeId(), set: { route: o.route, weather: o.weather, night: !!o.night, traffic: o.traffic } } }));
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.full) { this.isFull = true; return; } if (m.you) { met = true; clearTimeout(late); this.tries = 0; } this.hear(m); };
    ws.onclose = () => { clearTimeout(late); if (this.ws !== ws) return; const was = this.on || again, code2 = this.code || code; this.quiet();
      if (this.isFull) { this.isFull = false; this.leave(); return this.say('That room is full: eight riders at most.', 1); }
      if (was && (this.tries = (this.tries || 0) + 1) <= 6) { this.say('Lost the room. Reconnecting.'); this.retry = setTimeout(() => this.join(code2, true), 800 * this.tries); this.show(); return; }
      this.leave(); this.say(met || again ? 'The room closed. Open a new one to go on together.' : `No answer. Rooms run on ${AT.slice(8, 17)}; try again in a minute.`, 1); };
    clearInterval(this.beat); this.beat = setInterval(() => { if (ws.readyState === 1) { ws.send('{"hb":1}'); if (this.others.size && (this.pk = (this.pk || 0) + 1) % 3 === 0) this.ping(); } }, 20000);
  }
  ping() { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ ping: Date.now() })); }
  quiet() { clearTimeout(this.retry); clearInterval(this.beat); const w = this.ws; this.ws = null; this.you = null; if (w) { w.onclose = w.onmessage = w.onopen = null; try { w.close(); } catch { } } for (const id of [...this.others.keys()]) this.drop(id); }
  leave() { this.quiet(); this.code = ''; this.tries = 0; const g = this.g; if (g.world.shared) { g.world.shared = null; g.world.cars = []; g.world.spawn(g.b.s); g.clear(); } history.replaceState(null, '', location.pathname); this.say(''); this.show(); g.sync(); }

  hear(m) {
    const g = this.g;
    if (m.you) { this.you = m.you; this.code = m.room; this.t0 = +m.t0; this.off = m.now - Date.now(); this.offs = []; this.hostId = m.host; for (const r of m.here) this.add(r); this.apply(m.set); history.replaceState(null, '', location.pathname + '?room=' + this.code); this.ping(); this.say(''); this.show(); this.push(true); return; }
    if (m.pong !== undefined) { const rtt = Date.now() - m.pong; if (rtt >= 0 && rtt < 1500) { this.offs.push([rtt, m.now + rtt / 2 - Date.now()]); this.offs = this.offs.slice(-9); this.off = this.offs.slice().sort((a, b) => a[0] - b[0])[0][1]; if (this.offs.length < 5) setTimeout(() => this.ping(), 350); } return; }
    if (m.in) { this.add(m.in); this.push(true); g.msg(`${this.others.get(m.in.id).n} joined`); this.show(); return; }
    if (m.left) { const r = this.others.get(m.left); const was = this.host; if (m.host) this.hostId = m.host; if (r && g.state !== 'menu') g.msg(`${r.n} left`); this.drop(m.left); if (this.host && !was) this.say('You pick the road and weather now.'); this.show(); return; }
    if (m.set) { this.apply(m.set); return; }
    const r = this.others.get(m.id); if (!r) return;
    if (m.p) this.moved(r, m.p); else if (m.horn) { if (r.seen || Math.abs(r.s - g.b.s) < 260) g.audio?.horn(clamp((r.x - g.b.x) / 5, -1, 1), 1 / (1 + Math.abs(r.s - g.b.s) / 30)); }
    else if (typeof m.n === 'string') { r.n = this.nick(m.n); r.tag.firstChild.textContent = r.n; this.show(); } else if (m.b) { this.body(r, m.b); this.show(); }
  }
  nick(n) { return String(n || '').slice(0, 16) || 'Rider'; }
  add(q) { if (!q || this.others.has(q.id) || this.others.size > 8) return; const used = new Set([...this.others.values()].map(r => r.c)), c = COL.slice(1).find(v => !used.has(v)) || COL[0]; const tag = document.createElement('div'), a = document.createElement('b'), d = document.createElement('span'); a.textContent = this.nick(q.n); a.style.color = c; tag.append(a, d); this.tags.append(tag);
    const r = { id: q.id, n: this.nick(q.n), c, tag, dist: d, s: -1e6, x: 0, v: 0, psi: 0, lean: 0, brk: 0, thr: 0, rpm: 1500, wh: 0, hide: true, away: true }; this.body(r, q.b); this.others.set(q.id, r); }
  body(r, b) { b = G.BIKES[b] ? b : 'six'; if (r.m) { this.g.R.scene.remove(r.m.g); r.m.dispose(); } r.b = b; r.m = G.buildRider(b); r.cruiser = r.m.cruiser; r.m.g.visible = false; this.g.R.scene.add(r.m.g); }
  drop(id) { const r = this.others.get(id); if (!r) return; this.g.R.scene.remove(r.m.g); r.m.dispose(); r.tag.remove(); this.others.delete(id); }
  // [time, s, x, speed, heading, lean, rpm, throttle, brake, wheelie, flags]
  moved(r, p) { if (p.length < 11 || !p.every(Number.isFinite)) return; const [t, s, x, v, psi, lean, rpm, thr, brk, wh, fl] = p; const q = { t: t / 1000, s: clamp(s, 0, 1e8), x: clamp(x, -30, 30), v: clamp(v, 0, 130), psi: clamp(psi, -1.2, 1.2), lean: clamp(lean, -1.4, 1.4), rpm: clamp(rpm, 0, 20000), thr: clamp(thr), brk: clamp(brk), wh: clamp(wh, 0, 1.3) };
    q.a = r.q && q.t > r.q.t ? clamp((q.v - r.q.v) / Math.max(q.t - r.q.t, .05), -11, 12) : 0; if (r.q && q.t < r.q.t - 1e-3 && r.q.t - q.t < 5) return; r.q = q; const away = !!(fl & 1), down = !!(fl & 2); if (r.away && !away) { r.s = q.s; r.x = q.x; r.v = q.v; r.lean = q.lean; r.psi = q.psi; } if (r.away !== away) { r.away = away; this.show(); } r.down = down; r.hide = away; }
  push(now) { // tell the others where this bike is
    if (!this.on || this.ws?.readyState !== 1 || !this.others.size) return; const g = this.g, b = g.b, away = g.state === 'menu' || g.state === 'pause' ? 1 : 0, f = (v, k) => Math.round(v * k) / k; if (away && !now) return;
    this.ws.send(JSON.stringify({ p: [Math.round(this.now() * 1000), f(b.s, 100), f(b.x, 100), f(b.v, 100), f(b.psi, 1000), f(b.lean, 1000), Math.round(b.rpm), f(b.thr, 100), f(b.brk, 100), f(b.wh, 100), away | (g.state === 'crash' ? 2 : 0)] })); }
  bike() { if (this.on && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ b: this.g.bikeId() })); this.show(); }
  name() { if (this.on && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ n: this.g.opt.name || '' })); this.show(); }
  horn() { if (this.on && this.others.size && this.ws?.readyState === 1) this.ws.send('{"horn":1}'); }

  // --- the shared road ---
  apply(set) { const g = this.g, o = g.opt; this.set = set; let ch = ''; for (const k of ['weather', 'night', 'route']) if (o[k] !== set[k] && g.state !== 'menu') ch = k; Object.assign(o, { route: set.route, weather: set.weather, night: set.night, traffic: set.traffic });
    if (!G.ROUTES[o.route]) o.route = 'highway'; if (g.world.route !== G.ROUTES[o.route]) g.reload(); else g.mood(g.state === 'menu'); this.share(); if (ch && !this.host) g.msg(ch === 'route' ? { highway: 'Highway', boulevard: 'Boulevard', mountain: 'Mountain' }[o.route] : ch === 'weather' ? { clear: 'Clear', cloudy: 'Cloudy', fog: 'Fog', rain: 'Rain' }[o.weather] : o.night ? 'Night' : 'Day'); g.sync(); this.show(); }
  share() { const W = this.g.world; if (!this.on) return; let h = 7; for (const c of this.code) h = (h * 31 + c.charCodeAt(0)) % 9973; W.dens = { light: .55, normal: 1, heavy: 1.75 }[this.set.traffic] || 1; W.shared = { seed: h, now: () => this.now() }; W.slots = null; }
  choose(k, v) { if (this.host && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ set: { [k]: v } })); }
  riding() { return [...this.others.values()].filter(r => !r.away && r.q); }
  near() { let b = null; for (const r of this.riding()) { const d = Math.abs(r.s - this.g.b.s); if (!b || d < Math.abs(b.s - this.g.b.s)) b = r; } return b; }
  meet(r = this.near()) { // put this bike on the road just behind someone, at their speed, in the same lane but staggered
    const g = this.g; if (!r) return false; const L = g.route.lanes; let x = L.reduce((a, l) => Math.abs(l - r.x) < Math.abs(a - r.x) ? l : a, L[0]); x += r.x > x ? -.9 : .9; const s = Math.max(20, r.s - 13), far = Math.abs(s - g.b.s) > 60; Object.assign(g.b, { s, x: clamp(x, g.route.xMin + .5, g.route.xMax - .5), v: Math.max(r.v, 6), psi: 0, lean: 0, leanV: 0, tip: 0, st: 0, axS: 0, wh: 0, whV: 0 }); const K = g.bk, k = g.b.v * 3.6; let n = 1; while (n < K.top && k * K.gear[n] > K.limit * .55) n++; g.b.gear = n; g.b.rpm = Math.max(k * K.gear[n], K.idle);
    if (far) { g.world.jump(s); g.R.first = true; g.fade = 0; } const q = g.world.track.at(s, g.b.x); g.b.pos.set(q.x, q.y, q.z); g.safeT = 4; return true; }

  tick(dt) { // the others: carry on at their last speed and ease towards what they say
    const g = this.g, b = g.b; if (!this.on) { g.world.riders = null; return; } const T = this.now(), list = [];
    for (const r of this.others.values()) { const q = r.q; if (!q || r.away) { r.hide = true; continue; } const age = clamp(T - q.t, 0, 1.5), e = (k, n) => 1 - Math.exp(-dt * k), vp = Math.max(0, q.v + q.a * Math.min(age, .6)), sp = q.s + q.v * Math.cos(q.psi) * age + .5 * q.a * Math.min(age, .6) ** 2; r.v += (vp - r.v) * e(8); r.s += r.v * dt; const er = sp - r.s; if (Math.abs(er) > 30) r.s = sp; else r.s += er * e(5); r.x += (q.x + q.v * Math.sin(q.psi) * Math.min(age, .35) - r.x) * e(7); for (const k of ['psi', 'lean', 'rpm', 'thr', 'brk', 'wh']) r[k] += (q[k] - r[k]) * e(9); r.hide = false; if (T - q.t > 12) r.hide = true; list.push(r); }
    g.world.riders = list; if ((this.sendT -= dt) <= 0) { const n = this.near(), d = n ? Math.abs(n.s - b.s) : 1e9; this.sendT = d < 400 ? .1 : d < 1500 ? .33 : 1; this.push(); }
  }
  draw(dt) { // after world.sync: bodies, name tags, list
    const g = this.g; if (!this.on) return; const W = g.R, w = innerWidth, h = $('stage').clientHeight, hd = Math.hypot(w, h) / 2;
    for (const r of this.others.values()) { const m = r.m, vis = r.seen && !r.hide && Math.abs(r.s - g.b.s) < 700; m.g.visible = vis; let tag = false; if (vis) { m.g.position.set(r.wx, r.wy, r.wz); m.g.rotation.set(Math.atan(r.sl), -r.wh, -r.lean, 'YXZ'); m.set(r.brk, r.rel); const d = Math.hypot(r.wx, r.wz), up = 1.95; if (g.state === 'ride' && d < 260) { const v = V3(r.wx + Math.cos(r.wh) * Math.sin(r.lean) * up, r.wy + Math.cos(r.lean) * up, r.wz + Math.sin(r.wh) * Math.sin(r.lean) * up), c = v.clone().applyMatrix4(W.cam.matrixWorldInverse); if (c.z < -.5) { const p = W.project(v), X = w / 2 + p.x * hd, Y = h / 2 - p.y * hd; if (X > 0 && X < w && Y > 0 && Y < h) { tag = true; r.tag.style.transform = `translate(-50%,-100%) translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; r.tag.style.opacity = clamp(1.3 - d / 220, .25, 1).toFixed(2); } } } } if (r.tagOn !== tag) { r.tagOn = tag; r.tag.classList.toggle('on', tag); } }
    if ((this.hudT -= dt) > 0) return; this.hudT = .25; const mph = g.opt.mph, D = d => { const a = Math.abs(d); return mph ? (a > 480 ? (a / 1609).toFixed(1) + ' mi' : Math.round(a * 1.0936 / 5) * 5 + ' yd') : a >= 1000 ? (a / 1000).toFixed(1) + ' km' : Math.round(a / 5) * 5 + ' m'; };
    for (const r of this.others.values()) { const d = r.s - g.b.s, t = r.away || !r.q ? 'not riding' : r.down ? 'down' : Math.abs(d) < 7 ? 'beside you' : D(d) + (d > 0 ? ' ahead' : ' behind'); if (r.li && r.liT !== t) r.li.textContent = r.liT = t; if (r.dist.textContent !== (Math.abs(d) > 25 ? D(d) : '')) r.dist.textContent = Math.abs(d) > 25 ? D(d) : ''; }
    const n = this.near(), far = n && g.state === 'ride' && Math.abs(n.s - g.b.s) > 320; if (this.farOn !== far) { this.farOn = far; $('meet').hidden = !far; } if (far && $('meetN').textContent !== n.n) $('meetN').textContent = n.n;
  }
  show() { // menu box and the riders' list
    const g = this.g, on = this.on, any = on || !!this.code; $('roomOff').hidden = any; $('roomOn').hidden = !any; document.body.classList.toggle('inroom', any); if (any) $('roomCode').textContent = this.code.toUpperCase(); if (!on) $('meet').hidden = true;
    const L = $('roomWho'), C = this.crew; L.textContent = ''; C.textContent = ''; if (!on) return; const row = (n, c, t) => { const li = document.createElement('li'), a = document.createElement('b'), s = document.createElement('span'); a.textContent = n; a.style.color = c; s.textContent = t; li.append(a, s); return [li, s]; };
    L.append(row((g.opt.name || 'You') + (g.opt.name ? ' (you)' : ''), COL[0], G.BIKES[g.bikeId()].name)[0]); for (const r of this.others.values()) { L.append(row(r.n, r.c, G.BIKES[r.b].name + (r.away ? '' : ', riding'))[0]); const [li, s] = row(r.n, r.c, ''); r.li = s; r.liT = ''; C.append(li); }
    const boss = this.hostId && this.others.get(this.hostId); $('roomRule').textContent = this.host ? (this.others.size ? 'You pick the road, weather and traffic for everyone.' : 'Send the link or the code. You pick the road, weather and traffic.') : `${boss ? boss.n : 'The first rider'} picks the road, weather and traffic.`; }
};
}
