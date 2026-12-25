// Flying together. A room is a four-letter code. Everyone in it has the same map, sky, time of day and ship; each page only says where its own aircraft is.
// The relay is worker/skies.js on xotic.dev: it passes messages on and keeps nothing.
import { clamp } from './core.js';
import { Mate, INK, tell } from './mates.js';
import { JETS } from './jet.js';
import { TIMES } from './sky.js';
import { WEATHER } from './clouds.js';

const $ = id => document.getElementById(id), LINK = 'https://xotic.dev/games/soaring-the-skies/';
export class Room {
  // hooks: what the page does when something changes. opt: the choices in the menu
  constructor(G, opt, on) { this.G = G; this.o = opt; this.on_ = on; this.all = G.mates; this.code = ''; this.offs = []; this.sendT = 0; this.tries = 0; this.can = /(^|\.)xotic\.dev$|\.workers\.dev$|^localhost$|^127\.0\.0\.1$/.test(location.hostname); }
  get on() { return !!this.you; }
  get host() { return this.on && this.boss === this.you; }
  get bossName() { return this.all.get(this.boss)?.n || 'The first pilot'; }
  now() { return Math.max(0, (Date.now() + (this.off || 0) - this.t0) / 1000); }
  say(t, bad) { const e = $('roomSay'); e.textContent = t; e.classList.toggle('bad', !!bad); }
  send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  mine() { const l = this.G.R.land, r = v => Math.round(v * 1000) / 1000; return { time: this.o.time, sky: this.o.sky, seed: l.seed, at: [l.sea.x, l.sea.z, l.sea.h, l.land.x, l.land.z, l.land.h].map(r) }; }

  join(code, again) {
    this.quiet(); this.say(again ? 'Lost the room. Reconnecting.' : code === 'new' ? 'Opening a room.' : 'Joining.'); let ws, met = false; try { ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/skies/ws?room=${encodeURIComponent(code)}`); } catch { return this.say('This browser blocked the connection.', 1); }
    this.ws = ws; const late = setTimeout(() => { if (!met) ws.close(); }, 9000); ws.onopen = () => ws.send(JSON.stringify({ hi: { n: this.o.name || '', j: this.o.jet, set: this.mine() } }));
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (!m || typeof m !== 'object') return; if (m.full) { clearTimeout(late); this.leave(); return this.say('That room is full: eight aircraft at most.', 1); } if (m.you) { met = true; clearTimeout(late); this.tries = 0; } this.hear(m); };
    ws.onclose = () => {
      clearTimeout(late); if (this.ws !== ws) return; const was = this.on || again, c = this.code || code; this.quiet(); if (was && ++this.tries <= 6) { this.say('Lost the room. Reconnecting.'); this.retry = setTimeout(() => this.join(c, true), 800 * this.tries); this.show(); return; } this.leave(); this.say(met || again ? 'The room closed. Open a new one to go on together.' : 'No answer from the room server. Try again in a minute.', 1); if (this.on_.lost) this.on_.lost(); };
    clearInterval(this.beat); this.beat = setInterval(() => { if (ws.readyState !== 1) return; ws.send('{"hb":1}'); if (this.all.size && (this.pk = (this.pk || 0) + 1) % 3 === 0) this.ping(); }, 20000);
  }
  ping() { this.send({ ping: Date.now() }); }
  quiet() { clearTimeout(this.retry); clearInterval(this.beat); const w = this.ws; this.ws = null; this.you = null; if (w) { w.onclose = w.onmessage = w.onopen = null; try { w.close(); } catch {} } for (const id of [...this.all.keys()]) this.drop(id); this.G.share(null); }
  leave() { this.quiet(); this.code = ''; this.tries = 0; history.replaceState(null, '', location.pathname); this.say(''); this.show(); this.on_.sync(); }

  async hear(m) {
    const G = this.G;
    if (m.you) { this.you = m.you; this.code = m.room; this.t0 = +m.t0; this.off = m.now - Date.now(); this.offs = []; this.boss = m.host; for (const q of m.here || []) this.add(q); history.replaceState(null, '', location.pathname + '?room=' + this.code); this.ping(); this.say(''); this.apply(m.set, true); G.share(() => this.now()); this.show(); this.push(true); return; }
    if (m.pong !== undefined) { const rtt = Date.now() - m.pong; if (rtt >= 0 && rtt < 1500) { this.offs.push([rtt, m.now + rtt / 2 - Date.now()]); this.offs = this.offs.slice(-9); this.off = this.offs.slice().sort((a, b) => a[0] - b[0])[0][1]; if (this.offs.length < 6) setTimeout(() => this.ping(), 350); } return; }
    if (m.in) { this.add(m.in); this.push(true); const q = this.all.get(m.in.id); if (q) this.on_.say(q.n + ' joined'); this.show(); return; }
    if (m.left) { const q = this.all.get(m.left), was = this.host; if (m.host) this.boss = m.host; if (q) this.on_.say(q.n + ' left'); this.drop(m.left); if (this.host && !was) this.on_.sync(); this.show(); return; }
    if (m.set) { this.apply(m.set); return; } const q = this.all.get(m.id); if (!q) return;
    if (m.p) { const was = q.away; q.hear(m.p); if (q.fall) { q.fall = false; G.fall(q); this.on_.say(q.n + ' went down'); } if (q.away !== was) this.show(); } else if (typeof m.n === 'string') { q.n = this.nick(m.n); this.show(); } else if (typeof m.j === 'string') { q.body(m.j); this.show(); }
  }
  nick(n) { return String(n || '').slice(0, 16) || 'Pilot'; }
  add(q) { if (!q || typeof q.id !== 'string' || this.all.has(q.id) || this.all.size >= 8) return; const used = new Set([...this.all.values()].map(m => m.ink)); this.all.set(q.id, new Mate(this.G, q.id, this.nick(q.n), String(q.j), INK.slice(1).find(c => !used.has(c)) || INK[0])); }
  drop(id) { this.all.get(id)?.drop(); this.all.delete(id); }
  // the sky everyone shares. A map with another seed is drawn anew, which takes a moment
  apply(s, first) {
    if (!s || typeof s !== 'object') return; const G = this.G, L = G.R.land, o = this.o, ch = !first && this.set && (s.time !== this.set.time ? TIMES[s.time]?.name : s.sky !== this.set.sky ? WEATHER[s.sky]?.name : ''); this.set = s; if (TIMES[s.time]) { o.time = s.time; G.setTime(s.time); } if (WEATHER[s.sky]) { o.sky = s.sky; G.setSky(s.sky); }
    if (Number.isInteger(s.seed) && Array.isArray(s.at) && s.at.length === 6 && s.at.every(Number.isFinite)) { const other = s.seed !== L.seed, a = s.at; if (other) L.make(s.seed); const mv = other || Math.hypot(L.sea.x - a[0], L.sea.z - a[1]) > 1; L.sea = { x: a[0], z: a[1], h: a[2] }; L.land = { x: a[3], z: a[4], h: a[5] }; if (mv && G.state === 'menu') G.menu(); }
    if (ch && G.state === 'fly') this.on_.say(ch); this.on_.sync(); this.show();
  }
  choose(k, v) { if (this.host) this.send({ set: { [k]: v } }); }
  jet() { this.send({ j: this.o.jet }); this.show(); }
  name() { this.send({ n: this.o.name || '' }); this.show(); }
  flying() { return [...this.all.values()].filter(m => m.up); }
  nearest() { let b = null; for (const m of this.flying()) if (!b || m.d < b.d) b = m; return b; }

  push(now) { if (!this.on || !this.all.size) return; const G = this.G; if ((G.state === 'menu' || G.paused) && !now) return; this.send({ p: tell(G, this.now()) }); }
  tick(dt) { if (!this.on) return; if ((this.sendT -= dt) > 0) return; const n = this.nearest(), d = n ? n.d : 1e9; this.sendT = d < 2500 ? .09 : d < 12000 ? .2 : .6; this.push(); if ((this.listT = (this.listT || 0) + 1) % 5 === 0) this.show(true); }

  show(brief) {
    const on = this.on, any = on || !!this.code, o = this.o; if (!brief) { $('roomOff').hidden = any || !this.can; $('roomFar').hidden = this.can; $('roomOn').hidden = !any; if (any) $('roomCode').textContent = this.code.toUpperCase(); } if (!on || (brief && this.G.state === 'fly')) return; const L = $('roomWho'), row = (n, c, t) => { const li = document.createElement('li'), a = document.createElement('b'), s = document.createElement('span'); a.textContent = n; a.style.color = c; s.textContent = t; li.append(a, s); return li; };
    L.replaceChildren(row((o.name || 'You') + (o.name ? ' (you)' : ''), INK[0], JETS[o.jet].name), ...[...this.all.values()].map(m => row(m.n, m.ink, (JETS[m.name] || JETS.kestrel).name + (m.dead ? ', down' : m.away ? '' : m.cat >= 0 ? ', on the deck' : ', in the air')))); $('roomRule').textContent = this.host ? this.all.size ? 'You pick the time and the sky for everyone.' : 'Send the link or the code. You pick the time and the sky.' : `${this.bossName} picks the time and the sky.`;
  }
}
export { LINK };
