// Sleepless Nights, driving with others: one Durable Object passes small messages between drivers.
// Nothing about a driver is kept: the server doesn't even hold their last message, and a road
// is only the list of connections that are open on it.
//
//   GET /api/nights/ws   WebSocket. The page sends  { ...where the car is }
//                        and receives               { you: id, here: [ids] } | { in: id } | { id, p } | { left: id }
//
// The first road with room is used, so everyone meets on the same one until it is full.

import { DurableObject } from 'cloudflare:workers';

const MAX_LEN = 1024;                 // characters in one message; the game sends about 250
const SOCKETS = 60;                   // connections at once, over all roads
const ON_ROAD = 12;                   // connections on one road
const PER_SEC = 20, BURST = 50;       // messages from one driver; the game sends 10 a second near others, none when alone
const TRIES = 40, WINDOW = 600000;    // new connections from one address per 10 minutes
const PER_DAY = 500000;               // messages a day, so a busy evening can't use up what the rest of the site needs
const SAVE = 5000;                    // the day's count is saved this often

const today = () => new Date().toISOString().slice(0, 10);
const text = (s, status) => new Response(s, { status, headers: { 'Cache-Control': 'no-store' } });

export class NightRelay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new Map();            // id -> { n, t }
    this.tries = new Map();           // address -> { n, t }, in memory only
    // Someone alone on the road only pings, and that doesn't wake the object
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"hb":1}', '{"hb":1}'));
    ctx.blockConcurrencyWhile(async () => {
      const d = await ctx.storage.get('day');
      this.day = d && d.on === today() ? d : { on: today(), n: 0 };
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/nights/ws') return text('Not found', 404);
    if (request.headers.get('Upgrade') !== 'websocket') return text('Expected a WebSocket.', 426);
    if (request.headers.get('Origin') !== url.origin) return text('This site only.', 403);
    if (this.crowded(request.headers.get('CF-Connecting-IP') || 'local')) return text('Too many tries. Wait a few minutes.', 429);
    const on = this.ctx.getWebSockets().map(ws => ws.deserializeAttachment()).filter(Boolean);
    if (on.length >= SOCKETS || this.spent()) return text('Full right now. Try again later.', 503);
    let n = 1;
    while (on.filter(a => a.road === 'road-' + n).length >= ON_ROAD) n++;
    const road = 'road-' + n;
    const id = [...crypto.getRandomValues(new Uint8Array(5))].map(b => b.toString(16).padStart(2, '0')).join('');
    const [client, server] = Object.values(new WebSocketPair());
    this.tell(road, id, { in: id });
    this.ctx.acceptWebSocket(server, [road]);
    server.serializeAttachment({ id, road });
    server.send(JSON.stringify({ you: id, here: on.filter(a => a.road === road).map(a => a.id) }));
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
    let p;
    try { p = JSON.parse(raw); } catch (e) { return; }
    if (!p || typeof p !== 'object' || Array.isArray(p) || p.hb) return;
    this.tell(a.road, a.id, { id: a.id, p });
  }

  tell(road, from, o) {
    const s = JSON.stringify(o);
    for (const ws of this.ctx.getWebSockets(road)) {
      if (ws.deserializeAttachment()?.id !== from) try { ws.send(s); } catch (e) { /* closing; webSocketClose tidies up */ }
    }
  }

  gone(ws) {
    const a = ws.deserializeAttachment();
    if (!a) return;
    ws.serializeAttachment(null);     // no longer counted, and not announced twice
    this.rate.delete(a.id);
    this.tell(a.road, a.id, { left: a.id });
  }

  async webSocketClose(ws, code, reason) {
    this.gone(ws);
    try { ws.close(code, reason); } catch (e) { /* already closed */ }
  }

  async webSocketError(ws) { this.gone(ws); }
}
