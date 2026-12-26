// All Flares Up, playing with others: one Durable Object passes small messages between players.
// Nothing about a match or a player is written to the database. A player's last message is held
// while they are connected, so people who join late see who is there, and it goes when they leave.
//
//   GET /api/flares/ws   WebSocket. The page sends  { r: room, join: 1 } | { r, p: {...} } | { r, leave: 1 }
//                        and receives               { you: id } | { r, id, p } | { r, id, left: 1 }
//
// Rooms are "hall" (the list of open matches) and "g-" plus the match code.

import { DurableObject } from 'cloudflare:workers';

const ROOM_RE = /^(hall|g-[a-z]{4})$/;
const MAX_LEN = 8192;                 // characters in one message; the game stays under 4096
const SOCKETS = 120;                  // connections at once, over all matches
const IN_ROOM = 12;                   // connections in one match (ten play)
const PER_SEC = 60, BURST = 120;      // messages from one player; the game sends 10 to 14 a second
const TRIES = 80, WINDOW = 600000;    // new connections from one address per 10 minutes; ten friends may share one
const PER_DAY = 1200000;              // messages a day, so a busy evening can't use up what the rest of the site needs
const SAVE = 5000;                    // the day's count is saved this often
const KEEP = 1500;                    // characters of a last message that survive the object going to sleep

const today = () => new Date().toISOString().slice(0, 10);
const text = (s, status) => new Response(s, { status, headers: { 'Cache-Control': 'no-store' } });

export class FlareRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rooms = new Map();           // room -> Map(id -> { ws, p })
    this.rate = new Map();            // id -> { n, t }
    this.tries = new Map();           // address -> { n, t }, in memory only
    // Quiet lobbies ping without waking the object
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"hb":1}', '{"hb":1}'));
    // Woken up again: the connections are still open, so put the rooms back together
    for (const ws of ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a) for (const r of Object.keys(a.r)) this.room(r).set(a.id, { ws, p: a.r[r] || {} });
    }
    ctx.blockConcurrencyWhile(async () => {
      const d = await ctx.storage.get('day');
      this.day = d && d.on === today() ? d : { on: today(), n: 0 };
    });
  }

  room(name) {
    let r = this.rooms.get(name);
    if (!r) this.rooms.set(name, r = new Map());
    return r;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/flares/ws') return text('Not found', 404);
    if (request.headers.get('Upgrade') !== 'websocket') return text('Expected a WebSocket.', 426);
    if (request.headers.get('Origin') !== url.origin) return text('This site only.', 403);
    if (this.crowded(request.headers.get('CF-Connecting-IP') || 'local')) return text('Too many tries. Wait a few minutes.', 429);
    if (this.ctx.getWebSockets().length >= SOCKETS || this.spent()) return text('Full right now. Try again later.', 503);
    const [client, server] = Object.values(new WebSocketPair());
    const id = [...crypto.getRandomValues(new Uint8Array(5))].map(b => b.toString(16).padStart(2, '0')).join('');
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, r: {} });
    server.send(JSON.stringify({ you: id }));
    return new Response(null, { status: 101, webSocket: client });
  }

  crowded(ip) {
    const now = Date.now();
    if (this.tries.size > 500) for (const [k, a] of this.tries) if (now - a.t > WINDOW) this.tries.delete(k);
    const a = this.tries.get(ip);
    if (!a || now - a.t > WINDOW) { this.tries.set(ip, { n: 1, t: now }); return false; }
    return ++a.n > TRIES;
  }

  spent() {
    if (this.day.on !== today()) this.day = { on: today(), n: 0 };
    return this.day.n >= PER_DAY;
  }

  flooding(id) {
    const now = Date.now(), f = this.rate.get(id) || { n: BURST, t: now };
    f.n = Math.min(BURST, f.n + (now - f.t) * PER_SEC / 1000);
    f.t = now;
    this.rate.set(id, f);
    if (f.n < 1) return true;
    f.n--;
    return false;
  }

  async webSocketMessage(ws, raw) {
    const a = ws.deserializeAttachment();
    if (!a || typeof raw !== 'string' || raw.length > MAX_LEN || this.flooding(a.id)) return;
    if (this.spent()) { ws.close(1013, 'full'); return; }
    if (++this.day.n % SAVE === 0) this.ctx.storage.put('day', this.day);
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.r !== 'string' || !ROOM_RE.test(m.r)) return;
    if (m.join) return this.join(ws, a, m.r);
    if (!(m.r in a.r)) return;
    if (m.leave) return this.part(ws, a, m.r);
    if (!m.p || typeof m.p !== 'object' || Array.isArray(m.p)) return;
    const me = this.room(m.r).get(a.id);
    if (!me) return;
    me.p = m.p;
    this.tell(m.r, a.id, { r: m.r, id: a.id, p: m.p });
    // During a match messages never stop, so only the small lobby ones need to survive a sleep
    const small = raw.length < KEEP;
    if (small || a.r[m.r]) {
      a.r[m.r] = small ? m.p : 0;
      try { ws.serializeAttachment(a); } catch (e) { a.r[m.r] = 0; ws.serializeAttachment(a); }
    }
  }

  join(ws, a, name) {
    const r = this.room(name);
    if (r.has(a.id) || Object.keys(a.r).length >= 4) return;
    if (name !== 'hall' && r.size >= IN_ROOM) return;
    for (const [id, c] of r) ws.send(JSON.stringify({ r: name, id, p: c.p }));
    r.set(a.id, { ws, p: {} });
    a.r[name] = 0;
    ws.serializeAttachment(a);
  }

  part(ws, a, name) {
    const r = this.room(name);
    r.delete(a.id);
    if (!r.size) this.rooms.delete(name);
    delete a.r[name];
    try { ws.serializeAttachment(a); } catch (e) { /* already closed */ }
    this.tell(name, a.id, { r: name, id: a.id, left: 1 });
  }

  tell(name, from, o) {
    const s = JSON.stringify(o);
    for (const [id, c] of this.rooms.get(name) || []) {
      if (id !== from) try { c.ws.send(s); } catch (e) { /* closing; webSocketClose tidies up */ }
    }
  }

  gone(ws) {
    const a = ws.deserializeAttachment();
    if (!a) return;
    for (const name of Object.keys(a.r)) this.part(ws, a, name);
    this.rate.delete(a.id);
  }

  async webSocketClose(ws, code, reason) {
    this.gone(ws);
    try { ws.close(code, reason); } catch (e) { /* already closed */ }
  }

  async webSocketError(ws) { this.gone(ws); }
}
