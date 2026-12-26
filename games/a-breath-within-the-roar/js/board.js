'use strict';
// The leaderboard on the start screen, and the small line that shows how far this ride has gone without a crash.
// Your own records are kept in this browser. Nothing about a ride is sent unless you have joined the board
// (server: worker/rideboard.js in the xotic-site repo). Without that server the board shows your own records only.
{
const $ = id => document.getElementById(id), KEY = 'a-breath-within-the-roar-board', API = '/api/rides/board', SHOW = 5, EVERY = 120;
const read = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
const num = v => Number.isFinite(v) && v > 0 ? v : 0;
G.Board = class {
  constructor(game) {
    this.g = game; const o = read(); this.my = { best: num(o.best), sec: num(o.sec), key: typeof o.key === 'string' ? o.key : '', name: String(o.name || '') }; this.run = null; this.data = null; this.hudT = 0; this.busy = Promise.resolve();
    $('lbOpen').addEventListener('click', () => this.form(true)); $('lbForm').addEventListener('submit', e => { e.preventDefault(); this.join(); }); $('lbNo').addEventListener('click', () => this.form(false)); $('lbLeave').addEventListener('click', () => this.leave());
    addEventListener('pagehide', () => this.report(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) this.report(true); }); this.show(); this.refresh(); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.my)); } catch { } }
  dist(m, short) { const k = m / (this.g.opt.mph ? 1609.344 : 1000); return (k < 100 ? k.toFixed(1) : Math.round(k).toLocaleString('en')) + (short ? '' : this.g.opt.mph ? ' mi' : ' km'); }
  time(s) { const m = Math.floor(s / 60), h = Math.floor(m / 60); return h > 9 ? `${h.toLocaleString('en')} h` : h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; }

  // --- one ride: from Ride to the crash, or to the start screen ---
  begin() { this.run = { m: 0, s: 0, m0: 0, s0: 0, was: this.my.best, next: EVERY, sent: 0, ticket: '' }; this.stamp(this.run); this.hud(); }
  async stamp(run) { run.ask = run.s + 30; const r = await this.post('/ticket', {}); if (!r?.ticket) return; if (run.s > 5) { run.m0 = run.m; run.s0 = run.s; } run.ticket = r.ticket; }
  tick(dt) { const r = this.run, v = this.g.b.v; if (!r) return; if (v > 1.5) { r.m += v * dt; r.s += dt; this.my.sec += dt; if (r.m > this.my.best) this.my.best = r.m; }
    if (!r.ticket && r.s > r.ask) this.stamp(r); if (r.s > r.next) { r.next += EVERY; this.report(); } if ((this.hudT -= dt) < 0) { this.hudT = .25; this.hud(); } }
  hud() { const r = this.run, a = this.dist(r.m), best = r.was > 0 && r.m > r.was, b = best ? 'your best' : r.was > 0 ? 'best ' + this.dist(r.was, 1) : ''; if (this.ha !== a) $('runM').textContent = this.ha = a; if (this.hb !== b) { $('runB').textContent = this.hb = b; $('run').classList.toggle('best', best); } }
  end() { const r = this.run; if (!r) return 0; this.run = null; this.save(); if (this.my.key) this.send(r); else if (r.ticket && r.m > (this.top?.m || 0)) this.top = r; return r.m; } // the best ride before joining comes along when you join
  report(last) { const r = this.run; if (r) { this.save(); if (this.my.key && r.s - r.sent > 5) this.send(r, last); } }
  send(r, last) { if (!r.ticket) return; r.sent = r.s; const body = { key: this.my.key, ticket: r.ticket, m: Math.floor(r.m - r.m0), ms: Math.floor((r.s - r.s0) * 1000) }; const go = async () => this.take(await this.post('/finish', body, last)); if (last) go(); else this.busy = this.busy.then(go); }

  // --- the server ---
  async post(path, body, last) { if (!/^https?:$/.test(location.protocol)) return null; try { const r = await fetch(API + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: !!last } : {}); const j = await r.json(); return r.ok ? j : { error: String(j.error || ''), status: r.status }; } catch { return null; } }
  take(d) { if (!d) return false; if (d.error) { if (d.status === 404 && /leaderboard/.test(d.error) && this.my.key) { this.my.key = this.my.name = ''; this.save(); this.show(); } return false; } if (Array.isArray(d.clean) && Array.isArray(d.time)) { this.data = d; if (d.me) { this.my.name = d.me.name; this.my.best = Math.max(this.my.best, num(d.me.clean)); } this.show(); return true; } return false; }
  async refresh() { if (!/^https?:$/.test(location.protocol)) return; await this.busy; if (!this.take(await (this.my.key ? this.post('/me', { key: this.my.key }) : this.post(''))) && !this.my.key && !this.data) this.show(); else if (!this.data) this.take(await this.post('')); }
  form(on) { this.asking = on; $('lbSay').textContent = ''; this.show(); if (on) { $('lbName').value = this.g.opt.name || ''; $('lbName').focus({ preventScroll: true }); } else if (!this.my.key) $('lbOpen').focus({ preventScroll: true }); }
  async join() { const name = $('lbName').value.trim(), B = $('lbGo'); B.disabled = true; const r = await this.post('/join', { name }); B.disabled = false; if (!r?.key) { $('lbSay').textContent = r?.error || 'No answer from the leaderboard. Try again in a minute.'; return; }
    this.my.key = r.key; this.asking = false; $('lbSay').textContent = ''; this.take(r); this.save(); if (name && !this.g.opt.name) { $('name').value = name.slice(0, 16); this.g.set('name', name.slice(0, 16)); } if (this.top) { this.send(this.top); this.top = null; } $('go').focus({ preventScroll: true }); }
  async rename(n) { if (!this.my.key || !n || n === this.my.name) return; const r = await this.post('/name', { key: this.my.key, name: n }); if (r?.error) { $('lbSay').textContent = `The board still says ${this.my.name}. ${r.error}`; } else { $('lbSay').textContent = ''; this.take(r); this.save(); } }
  async leave() { const B = $('lbLeave'); if (!this.sure) { this.sure = true; B.textContent = 'Delete my entry'; setTimeout(() => { this.sure = false; B.textContent = 'Leave the board'; }, 5000); return; } const r = await this.post('/leave', { key: this.my.key }); if (!r || r.error) { B.textContent = 'No answer. Try again.'; return; } this.my.key = this.my.name = ''; this.save(); this.take(r); $('setX').focus({ preventScroll: true }); }

  // --- what you see ---
  show() { const d = this.data, me = this.my.key ? d?.me : null, lists = [['lbClean', 'clean', v => this.dist(v)], ['lbTime', 'time', v => this.time(v / 1000)]];
    for (const [id, col, f] of lists) { const rows = (d?.[col] || []).slice(0, SHOW).map((r, i) => [i + 1, r, r.id === me?.id]); if (me && me.rank[col] > SHOW) rows.push([me.rank[col], { name: me.name, score: me[col] }, true]);
      $(id).replaceChildren(...rows.map(([n, r, own]) => { const li = document.createElement('li'), a = document.createElement('i'), b = document.createElement('b'), c = document.createElement('span'); a.textContent = n; b.textContent = r.name; b.title = r.name; c.textContent = f(r.score); if (own) li.className = 'me'; li.append(a, b, c); return li; })); }
    $('lbLists').hidden = !d; $('lbNone').hidden = !d || d.clean.length + d.time.length > 0; const own = this.my.best > 0 || this.my.sec > 0, off = !d; $('lbOwn').textContent = own ? `You: ${this.dist(this.my.best)}, ${this.time(this.my.sec)} in all` : ''; $('lbFoot').hidden = !!this.my.key || !!this.asking || off && !own; $('lbOpen').hidden = off; $('lbForm').hidden = !this.asking || !!this.my.key; $('board').hidden = off && !own; $('lbSet').hidden = !this.my.key; $('lbAs').textContent = this.my.name; }
};
}
