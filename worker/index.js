// xotic.dev Worker. Static files are served straight from the assets store;
// only /api/* reaches this code (see run_worker_first in wrangler.jsonc).
//
// /api/music/*  -> the listening-party room, a single Durable Object ("PartyRoom")
//
// Secrets (Cloudflare dashboard -> xotic-site -> Settings -> Variables and Secrets):
//   PARTY_HOST_KEY   required. The host's passphrase; also seeds the room codes.
//   YOUTUBE_API_KEY  optional. Enables search (YouTube Data API v3).

import { DurableObject } from 'cloudflare:workers';

const enc = new TextEncoder();
const dec = new TextDecoder();

const PERIODS = { hourly: 3600000, daily: 86400000 };
const LISTENER_TTL = 24 * 3600 * 1000;      // a listener pass lasts a day
const HOST_TTL = 30 * 24 * 3600 * 1000;     // the host stays logged in for 30 days
const START_DELAY = 1500;                   // ms head start so every player is loaded at 0:00
const EMPTY_PAUSE = 90 * 1000;              // pause the room if nobody is connected for this long
const ID_RE = /^[A-Za-z0-9_-]{11}$/;

// --------------------------------------------------------------------------
// Worker entry
// --------------------------------------------------------------------------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/music/')) {
      if (!env.PARTY_HOST_KEY) {
        return url.pathname === '/api/music/status'
          ? json({ configured: false, search: false })
          : json({ error: 'The listening room is not switched on yet.' }, 503);
      }
      const room = env.PARTY.get(env.PARTY.idFromName('main'));
      return room.fetch(request);
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not-found' }, 404);
    return env.ASSETS.fetch(request);
  }
};

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function b64u(bytes) {
  let s = '';
  new Uint8Array(bytes).forEach(b => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64u(s) {
  const str = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(str, c => c.charCodeAt(0));
}

function clip(s, n) { s = String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
function cleanName(s) { return clip(String(s || '').replace(/[<>]/g, ''), 24); }

function decodeEntities(s) {
  return String(s || '')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n))
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

// ISO 8601 duration (PT3M21S) -> seconds
function isoSeconds(d) {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(d || '');
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

// Accepts links (youtube.com/watch?v=, youtu.be/, /shorts/, /embed/, music.youtube.com) or a bare id
function parseVideoId(input) {
  const s = String(input || '').trim();
  if (ID_RE.test(s)) return s;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch (e) { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (/(^|\.)youtube(-nocookie)?\.com$/.test(host)) {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/); if (m) id = m[1]; }
  }
  return id && ID_RE.test(id) ? id : null;
}

// --------------------------------------------------------------------------
// The room
// --------------------------------------------------------------------------
export class PartyRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.keys = {};
    this.attempts = new Map();     // ip -> { n, t }   failed code / host-key tries
    this.flood = new Map();        // cid -> { n, t }  messages per window
    this.searchCache = new Map();  // query -> { t, results }
    this.lastSearch = new Map();   // cid -> time
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('state')) || { now: null, status: 'idle', startedAt: 0, pausedAt: 0, queue: [], history: [], seq: 0 };
      this.cfg = (await ctx.storage.get('cfg')) || { period: 'daily', epoch: 1 };
    });
    // Heartbeats are answered without waking the room
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"type":"hb"}', '{"type":"hb"}'));
  }

  // ---- HTTP -------------------------------------------------------------
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/music/, '');
    try {
      if (path === '/status') return json({ configured: true, search: !!(this.env.YOUTUBE_API_KEY || this.env.MOCK_YT) });
      if (path === '/ws') return this.connect(request, url);
      if (request.method === 'POST' && path === '/join') return this.join(request);
      if (request.method === 'POST' && path === '/host') return this.hostLogin(request);
      if (path === '/host/code') return this.hostCode(request);
      if (request.method === 'POST' && path === '/host/settings') return this.hostSettings(request);
      if (path === '/search') return this.search(request, url);
      return json({ error: 'not-found' }, 404);
    } catch (e) {
      return json({ error: 'Something went wrong. Try again.' }, 500);
    }
  }

  // ---- crypto: signed passes, room codes ---------------------------------
  async key(purpose) {
    if (!this.keys[purpose]) {
      this.keys[purpose] = await crypto.subtle.importKey('raw', enc.encode(this.env.PARTY_HOST_KEY + '|' + purpose),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    }
    return this.keys[purpose];
  }

  async sign(payload) {
    const body = b64u(enc.encode(JSON.stringify(payload)));
    const mac = await crypto.subtle.sign('HMAC', await this.key('pass'), enc.encode(body));
    return body + '.' + b64u(mac);
  }

  async verify(token) {
    if (typeof token !== 'string' || token.length > 600) return null;
    const [body, mac] = token.split('.');
    if (!body || !mac) return null;
    let ok = false;
    try { ok = await crypto.subtle.verify('HMAC', await this.key('pass'), fromB64u(mac), enc.encode(body)); } catch (e) { return null; }
    if (!ok) return null;
    let p;
    try { p = JSON.parse(dec.decode(fromB64u(body))); } catch (e) { return null; }
    if (!p || !p.exp || p.exp < Date.now()) return null;
    if (p.r === 'l' && p.e !== this.cfg.epoch) return null;   // a new code was issued: old passes end
    if (p.r !== 'l' && p.r !== 'h') return null;
    return p;
  }

  async same(a, b) {
    const ha = await crypto.subtle.digest('SHA-256', enc.encode(String(a || '')));
    const hb = await crypto.subtle.digest('SHA-256', enc.encode(String(b || '')));
    return crypto.subtle.timingSafeEqual(ha, hb);
  }

  windowFor(now = Date.now()) {
    const len = PERIODS[this.cfg.period] || PERIODS.daily;
    const win = Math.floor(now / len);
    return { win, len, changesAt: (win + 1) * len };
  }

  async codeFor(win) {
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await this.key('code'),
      enc.encode(this.cfg.epoch + ':' + this.cfg.period + ':' + win)));
    const o = mac[mac.length - 1] & 15;
    const n = ((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
    return String(n % 1000000).padStart(6, '0');
  }

  async codeInfo() {
    const { win, changesAt } = this.windowFor();
    return { code: await this.codeFor(win), period: this.cfg.period, changesAt };
  }

  limited(ip) {
    const a = this.attempts.get(ip);
    return !!a && a.n >= 8 && Date.now() - a.t < 10 * 60 * 1000;
  }
  failed(ip) {
    const a = this.attempts.get(ip);
    if (!a || Date.now() - a.t > 10 * 60 * 1000) this.attempts.set(ip, { n: 1, t: Date.now() });
    else a.n++;
  }

  async bearer(request) {
    const h = request.headers.get('Authorization') || '';
    return this.verify(h.replace(/^Bearer\s+/i, ''));
  }

  // ---- join / host -------------------------------------------------------
  async join(request) {
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    if (this.limited(ip)) return json({ error: 'Too many tries. Wait a few minutes.' }, 429);
    const body = await request.json().catch(() => ({}));
    const code = String(body.code || '').replace(/\D/g, '');
    const { win, len } = this.windowFor();
    let ok = code.length === 6 && code === await this.codeFor(win);
    // grace: the previous code still works for 10 minutes after it changes
    if (!ok && code.length === 6 && Date.now() - win * len < 10 * 60 * 1000) ok = code === await this.codeFor(win - 1);
    if (!ok) { this.failed(ip); return json({ error: "That code doesn't open the room. Check it and try again." }, 403); }
    const cid = b64u(crypto.getRandomValues(new Uint8Array(9)));
    const exp = Date.now() + LISTENER_TTL;
    return json({ token: await this.sign({ r: 'l', cid, e: this.cfg.epoch, exp }), cid, role: 'l', exp });
  }

  async hostLogin(request) {
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    if (this.limited(ip)) return json({ error: 'Too many tries. Wait a few minutes.' }, 429);
    const body = await request.json().catch(() => ({}));
    if (!body.key || !(await this.same(body.key, this.env.PARTY_HOST_KEY))) {
      this.failed(ip);
      return json({ error: "That's not the host key." }, 403);
    }
    const exp = Date.now() + HOST_TTL;
    return json({ token: await this.sign({ r: 'h', cid: 'host', exp }), cid: 'host', role: 'h', exp, ...(await this.codeInfo()) });
  }

  async hostCode(request) {
    const p = await this.bearer(request);
    if (!p || p.r !== 'h') return json({ error: 'Host only.' }, 403);
    return json(await this.codeInfo());
  }

  async hostSettings(request) {
    const p = await this.bearer(request);
    if (!p || p.r !== 'h') return json({ error: 'Host only.' }, 403);
    const body = await request.json().catch(() => ({}));
    if (body.period && PERIODS[body.period]) this.cfg.period = body.period;
    if (body.rotate) {
      this.cfg.epoch++;
      // everyone with an old pass has to come back with the new code
      for (const ws of this.ctx.getWebSockets()) {
        const a = ws.deserializeAttachment();
        if (a && a.role === 'l') { try { ws.close(4001, 'code-changed'); } catch (e) { /* closed */ } }
      }
    }
    await this.ctx.storage.put('cfg', this.cfg);
    this.broadcast();
    return json(await this.codeInfo());
  }

  // ---- search ------------------------------------------------------------
  async search(request, url) {
    const p = await this.bearer(request);
    if (!p) return json({ error: 'Join the room first.' }, 401);
    if (!this.env.YOUTUBE_API_KEY && !this.env.MOCK_YT) return json({ error: 'search-off' }, 501);
    const q = clip(url.searchParams.get('q'), 100);
    if (q.length < 2) return json({ results: [] });
    const last = this.lastSearch.get(p.cid) || 0;
    if (Date.now() - last < 1200) return json({ error: 'One search at a time.' }, 429);
    this.lastSearch.set(p.cid, Date.now());

    const k = q.toLowerCase();
    const hit = this.searchCache.get(k);
    if (hit && Date.now() - hit.t < 6 * 3600 * 1000) return json({ results: hit.results });

    let results;
    if (this.env.MOCK_YT) {
      results = [1, 2, 3, 4, 5].map(i => ({ id: ('mock' + k.replace(/[^a-z0-9]/g, '') + 'xxxxxxx').slice(0, 10) + i, title: q + ' (mock result ' + i + ')', channel: 'Mock Channel ' + i }));
    } else {
      const api = 'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q='
        + encodeURIComponent(q) + '&key=' + this.env.YOUTUBE_API_KEY;
      const r = await fetch(api);
      if (!r.ok) return json({ error: r.status === 403 ? 'Search has used up its daily allowance. Paste a link instead.' : 'Search failed. Paste a link instead.' }, 502);
      const j = await r.json();
      results = (j.items || []).filter(it => it.id && ID_RE.test(it.id.videoId)).map(it => ({
        id: it.id.videoId,
        title: clip(decodeEntities(it.snippet && it.snippet.title), 140),
        channel: clip(decodeEntities(it.snippet && it.snippet.channelTitle), 80)
      }));
    }
    if (this.searchCache.size > 300) this.searchCache.clear();
    this.searchCache.set(k, { t: Date.now(), results });
    return json({ results });
  }

  // Title, channel, duration, and whether the owner allows embedding
  async lookup(id) {
    if (this.env.MOCK_YT) return { id, title: 'Mock song ' + id, channel: 'Mock Artist', duration: 40 };
    if (this.env.YOUTUBE_API_KEY) {
      const r = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=' + id + '&key=' + this.env.YOUTUBE_API_KEY);
      if (r.ok) {
        const j = await r.json();
        const v = j.items && j.items[0];
        if (!v) return { error: "That video doesn't exist or is private." };
        if (v.status && v.status.embeddable === false) return { error: "The owner doesn't allow this video on other sites." };
        return { id, title: v.snippet.title, channel: v.snippet.channelTitle, duration: isoSeconds(v.contentDetails && v.contentDetails.duration) };
      }
      // quota used up: fall through to oEmbed
    }
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (r.status === 401 || r.status === 403) return { error: "The owner doesn't allow this video on other sites." };
    if (!r.ok) return { error: "Couldn't find that video." };
    const j = await r.json();
    return { id, title: j.title, channel: j.author_name, duration: 0 };
  }

  // ---- WebSocket ---------------------------------------------------------
  async connect(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'Expected a WebSocket.' }, 426);
    const p = await this.verify(url.searchParams.get('token'));
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    if (!p) {
      server.close(4001, 'expired');
    } else {
      server.serializeAttachment({ cid: p.cid, role: p.r, name: '' });
      this.broadcast();
      await this.schedule();
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 2000) return;
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    const a = ws.deserializeAttachment();
    if (!a || !m || typeof m.type !== 'string') return;

    if (m.type === 'ping') { ws.send(JSON.stringify({ type: 'pong', t: m.t, s: Date.now() })); return; }
    if (this.flooding(a.cid)) return;

    const s = this.s;
    switch (m.type) {
      case 'hello':
        a.name = cleanName(m.name);
        ws.serializeAttachment(a);
        this.broadcast();
        return;
      case 'add':
        return this.add(ws, a, m.input);
      case 'vote': {
        const item = s.queue.find(q => q.uid === m.uid);
        if (!item) return;
        if (m.v === 1 || m.v === -1) item.votes[a.cid] = m.v; else delete item.votes[a.cid];
        break;
      }
      case 'remove': {
        const item = s.queue.find(q => q.uid === m.uid);
        if (!item || (item.byCid !== a.cid && a.role !== 'h')) return;
        s.queue = s.queue.filter(q => q.uid !== m.uid);
        break;
      }
      case 'play':
        if (s.status === 'paused' && s.now) { s.startedAt = Date.now() - s.pausedAt * 1000; s.status = 'playing'; }
        else if (s.status === 'idle') this.advance();
        else return;
        break;
      case 'pause':
        if (s.status !== 'playing') return;
        s.pausedAt = Math.max(0, this.pos());
        s.status = 'paused';
        break;
      case 'seek': {
        if (!s.now) return;
        const max = s.now.duration ? s.now.duration - 1 : 86400;
        const x = Math.min(Math.max(0, Number(m.pos) || 0), max);
        if (s.status === 'playing') s.startedAt = Date.now() - x * 1000; else s.pausedAt = x;
        break;
      }
      case 'next':
        if (!s.now && !s.queue.length) return;
        this.advance();
        break;
      case 'prev':
        if (s.now && this.pos() > 4) {
          if (s.status === 'playing') s.startedAt = Date.now(); else s.pausedAt = 0;
        } else if (s.history.length) {
          const prev = s.history.shift();
          if (s.now) s.queue.push(this.toQueue(s.now, 0));
          s.now = { ...prev, unplayable: {} };
          s.status = 'playing'; s.startedAt = Date.now() + START_DELAY; s.pausedAt = 0;
        } else return;
        break;
      case 'ended': {
        if (!s.now || s.now.id !== m.id || s.status !== 'playing') return;
        const p = this.pos();
        if (s.now.duration ? p < s.now.duration - 3 : p < 5) return;
        this.advance();
        break;
      }
      case 'duration': {
        const d = Number(m.d);
        if (!s.now || s.now.id !== m.id || s.now.duration || !(d > 0 && d < 86400)) return;
        s.now.duration = Math.round(d);
        break;
      }
      case 'unplayable': {
        if (!s.now || s.now.id !== m.id) return;
        s.now.unplayable = s.now.unplayable || {};
        s.now.unplayable[a.cid] = 1;
        const listeners = new Set(this.ctx.getWebSockets().map(w => (w.deserializeAttachment() || {}).cid).filter(Boolean));
        // skip it for everyone once at least half the room can't play it
        if (Object.keys(s.now.unplayable).length * 2 < listeners.size) return;
        this.advance();
        break;
      }
      default:
        return;
    }
    await this.commit();
  }

  async webSocketClose(ws, code, reason) {
    try { ws.close(code, reason); } catch (e) { /* already closed */ }
    this.broadcast(ws);
    await this.schedule(ws);
  }

  async webSocketError(ws) {
    this.broadcast(ws);
    await this.schedule(ws);
  }

  // open connections, leaving out one that is closing right now
  sockets(leaving) { return this.ctx.getWebSockets().filter(w => w !== leaving); }

  flooding(cid) {
    const f = this.flood.get(cid);
    const now = Date.now();
    if (!f || now - f.t > 5000) { this.flood.set(cid, { n: 1, t: now }); return false; }
    return ++f.n > 30;
  }

  // ---- queue & playback -----------------------------------------------------
  pos() {
    const s = this.s;
    if (s.status === 'playing') return (Date.now() - s.startedAt) / 1000;
    if (s.status === 'paused') return s.pausedAt;
    return 0;
  }

  score(item) { return Object.values(item.votes || {}).reduce((n, v) => n + v, 0); }

  sorted() {
    return this.s.queue.slice().sort((x, y) => (this.score(y) - this.score(x)) || (x.at - y.at));
  }

  toQueue(item, at) {
    return { uid: ++this.s.seq, id: item.id, title: item.title, channel: item.channel, duration: item.duration || 0,
      by: item.by, byCid: item.byCid, at: at === undefined ? Date.now() : at, votes: {} };
  }

  advance() {
    const s = this.s;
    if (s.now) {
      s.history.unshift({ id: s.now.id, title: s.now.title, channel: s.now.channel, duration: s.now.duration, by: s.now.by, byCid: s.now.byCid });
      s.history = s.history.slice(0, 20);
    }
    const next = this.sorted()[0];
    if (next) {
      s.queue = s.queue.filter(q => q.uid !== next.uid);
      s.now = { id: next.id, title: next.title, channel: next.channel, duration: next.duration, by: next.by, byCid: next.byCid, unplayable: {} };
      s.status = 'playing';
      s.startedAt = Date.now() + START_DELAY;
      s.pausedAt = 0;
    } else {
      s.now = null;
      s.status = 'idle';
    }
  }

  async add(ws, a, input) {
    const s = this.s;
    const id = parseVideoId(input);
    if (!id) return this.tell(ws, 'Paste a YouTube link, or search for a song.');
    if (s.now && s.now.id === id) return this.tell(ws, "That's playing right now.");
    const dup = s.queue.find(q => q.id === id);
    if (dup) {
      dup.votes[a.cid] = 1;
      await this.commit();
      return this.tell(ws, "It's already queued, so you upvoted it instead.", 'ok');
    }
    if (s.queue.length >= 60) return this.tell(ws, 'The queue is full for now.');
    if (s.queue.filter(q => q.byCid === a.cid).length >= 10) return this.tell(ws, 'You have 10 songs queued. Let some play first.');

    const meta = await this.lookup(id).catch(() => ({ error: "Couldn't reach YouTube. Try again." }));
    if (meta.error) return this.tell(ws, meta.error);
    if (s.queue.some(q => q.id === id)) return;   // added by someone else meanwhile
    const item = this.toQueue({ id, title: clip(meta.title, 140), channel: clip(meta.channel, 80), duration: meta.duration || 0,
      by: a.name || 'Someone', byCid: a.cid });
    s.queue.push(item);
    if (!s.now) this.advance();
    await this.commit();
    this.tell(ws, 'Queued: ' + item.title, 'ok');
  }

  tell(ws, text, kind) {
    try { ws.send(JSON.stringify({ type: 'msg', text, kind: kind || 'error' })); } catch (e) { /* closed */ }
  }

  async commit() {
    await this.ctx.storage.put('state', this.s);
    await this.schedule();
    this.broadcast();
  }

  // One alarm: the end of the current song, or pausing an empty room
  async schedule(leaving) {
    const s = this.s;
    let t = null;
    if (s.status === 'playing' && s.now && s.now.duration) t = s.startedAt + s.now.duration * 1000 + 1200;
    if (s.status === 'playing' && this.sockets(leaving).length === 0) {
      const e = Date.now() + EMPTY_PAUSE;
      t = t ? Math.min(t, e) : e;
    }
    if (t) await this.ctx.storage.setAlarm(t);
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const s = this.s;
    if (s.status === 'playing' && s.now && s.now.duration && this.pos() >= s.now.duration) this.advance();
    if (s.status === 'playing' && this.ctx.getWebSockets().length === 0) {
      s.pausedAt = Math.max(0, this.pos());
      s.status = 'paused';
    }
    await this.commit();
  }

  broadcast(leaving) {
    const s = this.s;
    const socks = this.sockets(leaving);
    const people = new Map();
    for (const w of socks) {
      const a = w.deserializeAttachment();
      if (a && !people.has(a.cid)) people.set(a.cid, { name: a.name || '', host: a.role === 'h' });
    }
    const listeners = [...people.entries()].map(([cid, v]) => ({ cid: cid.slice(0, 6), name: v.name, host: v.host }));
    const now = s.now ? { id: s.now.id, title: s.now.title, channel: s.now.channel, duration: s.now.duration || 0, by: s.now.by } : null;
    const history = s.history.slice(0, 10).map(h => ({ id: h.id, title: h.title, channel: h.channel, by: h.by }));
    const sorted = this.sorted();
    for (const w of socks) {
      const a = w.deserializeAttachment();
      if (!a) continue;
      const queue = sorted.map(q => ({ uid: q.uid, id: q.id, title: q.title, channel: q.channel, duration: q.duration, by: q.by,
        score: this.score(q), myVote: q.votes[a.cid] || 0, mine: q.byCid === a.cid }));
      try {
        w.send(JSON.stringify({ type: 'state', now, status: s.status, startedAt: s.startedAt, pausedAt: s.pausedAt,
          serverTime: Date.now(), queue, history, listeners, me: { cid: a.cid.slice(0, 6), role: a.role } }));
      } catch (e) { /* closed */ }
    }
  }
}
