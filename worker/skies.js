// Soaring the Skies, flying with others: one Durable Object passes small messages between the
// aircraft of a room. Nothing is written to the database except how many messages went through
// today. A room is only the list of connections that are open in it: its map and weather sit on
// those connections, so it is gone when the last pilot leaves.
//
//   GET /api/skies/ws?room=krtz   WebSocket ("new" instead of a code opens a room)
//   The page sends   { hi: { n: name, j: aircraft, set } }   once, first; `set` counts only in an empty room
//                    { p: [numbers] }                        where the aircraft is
//                    { n } | { j }                           new name, new aircraft
//                    { set: { time | sky } }                 time of day, weather; first pilot only
//                    { ping: x }                             to agree on the time
//   and receives     { you, room, t0, now, host, set, here: [{ id, n, j }] }
//                    { in: { id, n, j } } | { left: id, host } | { id, p|n|j } | { set } | { pong, now }
//
// The map is not sent: every page draws it from the seed in `set`, and works out where the ship is from t0.

import { DurableObject } from 'cloudflare:workers';

const ROOM_RE = /^[a-z]{4}$/;
const LETTERS = 'bcdfghjkmnpqrstvwxz';  // no vowels: codes can't spell anything
const MAX_LEN = 512;                  // characters in one message; the game sends about 150
const SOCKETS = 80;                   // connections at once, over all rooms
const IN_ROOM = 8;                    // aircraft in one room
const PER_SEC = 20, BURST = 50;       // messages from one pilot; the game sends 11 a second near others, none when alone
const TRIES = 40, WINDOW = 600000;    // new connections from one address per 10 minutes
const PER_DAY = 500000;               // messages a day, so a busy evening can't use up what the rest of the site needs
const SAVE = 5000;                    // the day's count is saved this often
const NUMBERS = 19;                   // in one message about an aircraft
const CHOICES = {
  time: ['dawn', 'day', 'golden', 'sunset', 'dusk', 'night'],
  sky: ['clear', 'broken', 'sea', 'rain', 'storm'],
};

const today = () => new Date().toISOString().slice(0, 10);
const text = (s, status) => new Response(s, { status, headers: { 'Cache-Control': 'no-store' } });
const pick = (alphabet, n) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => alphabet[b % alphabet.length]).join('');
// Letters and numbers in any language, spaces and a few marks; the page shows it as plain text
const nameOf = s => typeof s === 'string' ? Array.from(s.slice(0, 80).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'\-_]/gu, '').replace(/\s+/g, ' ').trim()).slice(0, 16).join('') : '';
const jetOf = s => ['kestrel', 'wraith', 'mistral'].includes(s) ? s : 'kestrel';
const settings = (o, old) => {
  const r = { ...old };
  if (o && typeof o === 'object') for (const k in CHOICES) if (CHOICES[k].includes(o[k])) r[k] = o[k];
  return r;
};
// The first pilot's map: its number, and where the ship and the start over land are on it. It stays for as long as the room does
const mapOf = o => {
  const ok = o && Number.isInteger(o.seed) && o.seed > 0 && o.seed < 1e7 && Array.isArray(o.at) && o.at.length === 6 && o.at.every(v => Number.isFinite(v) && Math.abs(v) < 1e5);
  return ok ? { seed: o.seed, at: o.at } : {};
};

export class SkyRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new Map();            // id -> { n, t }
    this.tries = new Map();           // address -> { n, t }, in memory only
    // Someone alone in a room only pings, and that doesn't wake the object
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"hb":1}', '{"hb":1}'));
    ctx.blockConcurrencyWhile(async () => {
      const d = await ctx.storage.get('day');
      this.day = d && d.on === today() ? d : { on: today(), n: 0 };
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/skies/ws') return text('Not found', 404);
    if (request.headers.get('Upgrade') !== 'websocket') return text('Expected a WebSocket.', 426);
    if (request.headers.get('Origin') !== url.origin) return text('This site only.', 403);
    if (this.crowded(request.headers.get('CF-Connecting-IP') || 'local')) return text('Too many tries. Wait a few minutes.', 429);
    const all = this.ctx.getWebSockets().filter(ws => ws.deserializeAttachment());
    if (all.length >= SOCKETS || this.spent()) return text('Full right now. Try again later.', 503);
    let room = (url.searchParams.get('room') || '').toLowerCase();
    if (room === 'new') do room = pick(LETTERS, 4); while (this.pilots(room).length);
    if (!ROOM_RE.test(room)) return text('A room code is four letters.', 400);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [room]);
    if (this.pilots(room).length >= IN_ROOM) {      // accepted first, so the page can read why
      server.send('{"full":1}');
      server.close(1008, 'room full');
    } else server.serializeAttachment({ id: pick('0123456789abcdef', 10), room, seat: 0 });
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

  // Connections in a room, first come first; the first one that said hello picks the sky
  pilots(room) {
    return this.ctx.getWebSockets(room).map(ws => ({ ws, a: ws.deserializeAttachment() })).filter(r => r.a).sort((x, y) => x.a.seat - y.a.seat);
  }
  seated(room) { return this.pilots(room).filter(r => r.a.seat); }

  async webSocketMessage(ws, raw) {
    const a = ws.deserializeAttachment();
    if (!a || typeof raw !== 'string' || raw.length > MAX_LEN || this.flooding(a.id)) return;
    if (this.spent()) { ws.close(1013, 'full'); return; }
    if (++this.day.n % SAVE === 0) this.ctx.storage.put('day', this.day);
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if (m.hi && !a.seat) return this.hello(ws, a, m.hi);
    if (!a.seat) return;
    if (Array.isArray(m.p)) {
      if (m.p.length === NUMBERS && m.p.every(Number.isFinite)) this.tell(a.room, a.id, { id: a.id, p: m.p });
    } else if (typeof m.n === 'string') { a.n = nameOf(m.n); ws.serializeAttachment(a); this.tell(a.room, a.id, { id: a.id, n: a.n }); }
    else if (typeof m.j === 'string') { a.j = jetOf(m.j); ws.serializeAttachment(a); this.tell(a.room, a.id, { id: a.id, j: a.j }); }
    else if (m.set) {
      const all = this.seated(a.room);
      if (all[0]?.a.id !== a.id) return;
      const set = settings(m.set, a.set);
      for (const r of all) { r.a.set = set; r.ws.serializeAttachment(r.a); }
      this.tell(a.room, null, { set });
    } else if (Number.isFinite(m.ping)) ws.send(JSON.stringify({ pong: m.ping, now: Date.now() }));
  }

  hello(ws, a, hi) {
    const all = this.seated(a.room), first = all[0]?.a;
    a.n = nameOf(hi.n);
    a.j = jetOf(hi.j);
    a.seat = first ? all[all.length - 1].a.seat + 1 : 1;
    a.set = first ? first.set : { ...settings(hi.set, { time: 'dusk', sky: 'broken' }), ...mapOf(hi.set) };
    a.t0 = first ? first.t0 : Date.now();
    ws.serializeAttachment(a);
    ws.send(JSON.stringify({ you: a.id, room: a.room, t0: a.t0, now: Date.now(), host: first ? first.id : a.id, set: a.set, here: all.map(r => ({ id: r.a.id, n: r.a.n, j: r.a.j })) }));
    this.tell(a.room, a.id, { in: { id: a.id, n: a.n, j: a.j } });
  }

  tell(room, from, o) {
    const s = JSON.stringify(o);
    for (const r of this.seated(room)) if (r.a.id !== from) try { r.ws.send(s); } catch (e) { /* closing; webSocketClose tidies up */ }
  }

  gone(ws) {
    const a = ws.deserializeAttachment();
    if (!a) return;
    ws.serializeAttachment(null);     // no longer counted, and not announced twice
    this.rate.delete(a.id);
    if (a.seat) this.tell(a.room, a.id, { left: a.id, host: this.seated(a.room)[0]?.a.id });
  }

  async webSocketClose(ws, code, reason) {
    this.gone(ws);
    try { ws.close(code, reason); } catch (e) { /* already closed */ }
  }

  async webSocketError(ws) { this.gone(ws); }
}
