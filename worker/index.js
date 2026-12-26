// xotic.dev Worker. Static files are served straight from the assets store;
// only these reach this code (see run_worker_first in wrangler.jsonc):
//
// /api/music/*    -> the listening-party room, a single Durable Object ("PartyRoom")
// /api/canal/*    -> the Canal Escape leaderboard, a single Durable Object ("CanalBoard", worker/canal.js)
// /api/flares/*   -> All Flares Up with others, a single Durable Object ("FlareRelay", worker/flares.js)
// /api/nights/*   -> Sleepless Nights with others, a single Durable Object ("NightRelay", worker/nights.js)
// /api/rides/*    -> A Breath Within the Roar with others, a single Durable Object ("RideRelay", worker/rides.js)
// /api/rides/board  -> its leaderboard, a single Durable Object ("RideBoard", worker/rideboard.js)
// /api/skies/*    -> Soaring the Skies with others, a single Durable Object ("SkyRelay", worker/skies.js)
// /photos/<name>  -> photos.html, with that photo's title and picture for link previews
//
// Secrets (Cloudflare dashboard -> xotic-site -> Settings -> Variables and Secrets):
//   PARTY_HOST_KEY   required. The host's passphrase; also seeds the room codes.
//   YOUTUBE_API_KEY  optional. Enables search (YouTube Data API v3).

import { DurableObject } from 'cloudflare:workers';
export { CanalBoard } from './canal.js';
export { FlareRelay } from './flares.js';
export { NightRelay } from './nights.js';
export { RideRelay } from './rides.js';
export { RideBoard } from './rideboard.js';
export { SkyRelay } from './skies.js';

const enc = new TextEncoder();
const dec = new TextDecoder();

const PERIODS = { hourly: 3600000, daily: 86400000 };
const LISTENER_TTL = 24 * 3600 * 1000;      // a listener pass lasts a day
const HOST_TTL = 30 * 24 * 3600 * 1000;     // the host stays logged in for 30 days
const START_DELAY = 1500;                   // ms head start so every player is loaded at 0:00
const REPEATS = ['off', 'all', 'one'];
const EMPTY_PAUSE = 90 * 1000;              // pause the room if nobody is connected for this long
const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const QUEUE_MAX = 200;                      // songs waiting in the room
const QUEUE_PER_LISTENER = 10;              // the host has no per-person limit
const PL_MAX = 40;                          // host playlists
const PL_SONGS = 150;                       // songs per playlist
const CHAT_MAX = 150;                       // messages kept in the room's chat
const CHAT_LEN = 300;                       // characters per message
const CHAT_GAP = 1200;                      // ms between one person's messages
const DAY = 86400000;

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
    if (url.pathname.startsWith('/api/canal/')) {
      return env.CANAL.get(env.CANAL.idFromName('board')).fetch(request);
    }
    if (url.pathname.startsWith('/api/flares/')) {
      return env.FLARES.get(env.FLARES.idFromName('relay')).fetch(request);
    }
    if (url.pathname.startsWith('/api/nights/')) {
      return env.NIGHTS.get(env.NIGHTS.idFromName('relay')).fetch(request);
    }
    if (url.pathname === '/api/rides/board' || url.pathname.startsWith('/api/rides/board/')) {
      return env.RIDEBOARD.get(env.RIDEBOARD.idFromName('board')).fetch(request);
    }
    if (url.pathname.startsWith('/api/rides/')) {
      return env.RIDES.get(env.RIDES.idFromName('relay')).fetch(request);
    }
    if (url.pathname.startsWith('/api/skies/')) {
      return env.SKIES.get(env.SKIES.idFromName('relay')).fetch(request);
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not-found' }, 404);
    if (url.pathname.startsWith('/photos/')) {
      const page = await photoPage(request, env, url);
      if (page) return page;
    }
    return env.ASSETS.fetch(request);
  }
};

// --------------------------------------------------------------------------
// One photo's own address, e.g. /photos/sandstone
// --------------------------------------------------------------------------
// The visitor gets photos.html and js/viewer.js opens the photo. Here only the <head> changes, so
// a link sent to a friend shows that photo. Everything comes from the photo's <figure id="sandstone">
// in photos.html: there is no second list to keep up to date.
async function photoPage(request, env, url) {
  const slug = url.pathname.slice('/photos/'.length).replace(/\/$/, '');
  if (!/^[a-z0-9-]{1,60}$/.test(slug) || !['GET', 'HEAD'].includes(request.method)) return null;
  const page = await env.ASSETS.fetch(new URL('/photos', url));
  if (!page.ok) return null;
  const html = await page.text();

  const photo = { title: '', alt: '', file: '', w: '', h: '' };
  await new HTMLRewriter()
    .on(`figure#${slug} .shot-title`, { text(t) { photo.title += t.text; } })
    .on(`figure#${slug} a[data-full]`, { element(e) {
      photo.file = e.getAttribute('data-full');
      photo.w = e.getAttribute('data-w');
      photo.h = e.getAttribute('data-h');
    } })
    .on(`figure#${slug} img`, { element(e) { photo.alt = e.getAttribute('alt') || ''; } })
    .transform(new Response(html)).arrayBuffer();
  if (!photo.file) return null;            // no such photo: the normal 404 page

  const title = decodeEntities(photo.title.trim()), alt = decodeEntities(photo.alt);
  const set = value => ({ element(e) { e.setAttribute('content', value); } });
  const headers = new Headers(page.headers);
  headers.delete('ETag');                  // that one belongs to /photos
  headers.delete('Content-Length');
  return new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(`${title} — XOTIC`); } })
    .on('meta[name="description"], meta[property="og:description"]', set(alt))
    .on('meta[property="og:title"]', set(`${title} · photo by Mehmet X`))
    .on('meta[property="og:url"]', set(`${url.origin}/photos/${slug}`))
    .on('meta[property="og:image"]', set(`${url.origin}${photo.file}.jpg`))
    .on('meta[property="og:image:width"]', set(photo.w))
    .on('meta[property="og:image:height"]', set(photo.h))
    .on('meta[property="og:image:alt"]', set(alt))
    .on('head', { element(e) {
      e.append(`<link rel="preload" as="image" type="image/avif" href="${photo.file}-1600.avif">`, { html: true });
    } })
    .transform(new Response(request.method === 'HEAD' ? null : html, { status: 200, headers }));
}

// --------------------------------------------------------------------------
// Helpers
// --------------------------------------------------------------------------
// A small JSON body (the join, host and settings requests); anything bigger or broken reads as {}
async function readBody(request, max = 2048) {
  if (Number(request.headers.get('content-length') || 0) > max) return {};
  const t = await request.text().catch(() => '');
  if (t.length > max) return {};
  try { const j = JSON.parse(t); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch (e) { return {}; }
}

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
// Text people type (names, playlist names, chat): letters and numbers in any language, spaces,
// emoji and a short list of punctuation, with / : ? = & % # for links. Everything else is dropped
// (no < > { } [ ] ` \ $ ; | ^ * and no control or invisible characters). It is always shown as
// plain text on the page as well; this is a second line of defence.
const UNSAFE = /[^\p{L}\p{M}\p{N} .,!?'"’‘“”\-–—()\/:@#&+=%_~\p{Extended_Pictographic}\u200d\ufe0f\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}]/gu;
function cleanText(s, n) {
  const t = String(s || '').slice(0, n * 4).normalize('NFC').replace(/\s+/g, ' ').replace(UNSAFE, '').replace(/ {2,}/g, ' ').trim();
  const chars = Array.from(t);                       // don't cut an emoji in half
  return chars.length > n ? chars.slice(0, n).join('').trim() : t;
}
function cleanName(s) { return cleanText(s, 24); }
function cleanListName(s) { return cleanText(s, 40); }
function songOf(x) { return { id: x.id, title: x.title, channel: x.channel, duration: x.duration || 0 }; }
function shuffled(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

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
    this.plPlayAt = new Map();     // cid -> time a listener last started a playlist
    this.chatAt = new Map();       // cid -> time of their last chat message
    ctx.blockConcurrencyWhile(async () => {
      this.s = (await ctx.storage.get('state')) || { now: null, status: 'idle', startedAt: 0, pausedAt: 0, queue: [], history: [], seq: 0 };
      this.cfg = (await ctx.storage.get('cfg')) || { period: 'daily', epoch: 1 };
      // the host's playlists: an index plus one storage key per list
      const meta = (await ctx.storage.get('plmeta')) || { seq: 0, order: [] };
      const got = meta.order.length ? await ctx.storage.get(meta.order.map(pid => 'pl:' + pid)) : new Map();
      this.pl = { seq: meta.seq, lists: meta.order.map(pid => got.get('pl:' + pid)).filter(Boolean) };
      this.chat = (await ctx.storage.get('chat')) || { seq: 0, msgs: [] };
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
    const body = await readBody(request);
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
    const body = await readBody(request);
    if (typeof body.key !== 'string' || !body.key || body.key.length > 256 || !(await this.same(body.key, this.env.PARTY_HOST_KEY))) {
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
    const body = await readBody(request);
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
      this.sendLists(server);
      this.sendChat(server);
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
    // playlists: everyone can look at them and play them; only the host makes and changes them
    if (m.type.startsWith('pl_')) return (a.role === 'h' || m.type === 'pl_get' || m.type === 'pl_play') ? this.playlist(ws, a, m) : undefined;
    if (m.type.startsWith('chat')) return this.chatMsg(ws, a, m);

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
      case 'remove': {                       // host only
        if (a.role !== 'h' || !s.queue.some(q => q.uid === m.uid)) return;
        s.queue = s.queue.filter(q => q.uid !== m.uid);
        break;
      }
      case 'clear':                          // host only
        if (a.role !== 'h' || !s.queue.length) return;
        s.queue = [];
        break;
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
      case 'repeat':                         // off -> all (the queue loops) -> one (this song again)
        if (!REPEATS.includes(m.v) || (s.repeat || 'off') === m.v) return;
        s.repeat = m.v;
        break;
      case 'shuffle':                        // the next song is picked at random; votes still count
        if (typeof m.v !== 'boolean' || !!s.shuffle === m.v) return;
        s.shuffle = m.v;
        break;
      case 'ended': {
        if (!s.now || s.now.id !== m.id || s.status !== 'playing') return;
        const p = this.pos();
        if (s.now.duration ? p < s.now.duration - 3 : p < 5) return;
        this.songEnded();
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
        this.advance(undefined, true);       // and don't loop it back in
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

  // ---- chat: everyone in the room can talk; the host deletes and sets how long messages stay ----
  chatDays() { const d = this.cfg.chatDays; return d >= 1 && d <= 7 ? d : 1; }
  sendChat(ws) {
    try { ws.send(JSON.stringify({ type: 'chat_all', msgs: this.chat.msgs, days: this.chatDays() })); } catch (e) { /* closed */ }
  }
  sendAll(obj) {
    const t = JSON.stringify(obj);
    for (const w of this.ctx.getWebSockets()) { try { w.send(t); } catch (e) { /* closed */ } }
  }
  saveChat() { return this.ctx.storage.put('chat', this.chat); }
  // drop messages older than the host's setting; true if any went
  pruneChat() {
    const cut = Date.now() - this.chatDays() * DAY, n = this.chat.msgs.length;
    this.chat.msgs = this.chat.msgs.filter(x => x.t > cut);
    return this.chat.msgs.length !== n;
  }

  async chatMsg(ws, a, m) {
    const c = this.chat, host = a.role === 'h';
    switch (m.type) {
      case 'chat': {
        const text = cleanText(m.text, CHAT_LEN);
        if (!text) return;
        const last = this.chatAt.get(a.cid) || 0;
        if (Date.now() - last < CHAT_GAP) return this.tell(ws, 'Slow down a little.', 'error', 'chat');
        this.chatAt.set(a.cid, Date.now());
        const msg = { id: ++c.seq, t: Date.now(), name: a.name || (host ? 'Host' : 'Listener'), by: a.cid.slice(0, 6), host, text };
        c.msgs.push(msg);
        if (c.msgs.length > CHAT_MAX) c.msgs.splice(0, c.msgs.length - CHAT_MAX);
        await this.saveChat();
        this.sendAll({ type: 'chat_add', m: msg });
        await this.schedule();
        return;
      }
      case 'chat_del': {                     // host only: one message
        if (!host || !c.msgs.some(x => x.id === m.id)) return;
        c.msgs = c.msgs.filter(x => x.id !== m.id);
        await this.saveChat();
        this.sendAll({ type: 'chat_del', id: m.id });
        return;
      }
      case 'chat_clear':                     // host only: everything
        if (!host || !c.msgs.length) return;
        c.msgs = [];
        await this.saveChat();
        this.sendAll({ type: 'chat_all', msgs: [], days: this.chatDays() });
        await this.schedule();
        return;
      case 'chat_days': {                    // host only: keep messages for 1 to 7 days
        const d = Number(m.d);
        if (!host || !Number.isInteger(d) || d < 1 || d > 7 || d === this.chatDays()) return;
        this.cfg.chatDays = d;
        await this.ctx.storage.put('cfg', this.cfg);
        if (this.pruneChat()) await this.saveChat();
        this.sendAll({ type: 'chat_all', msgs: c.msgs, days: d });
        await this.schedule();
        return;
      }
      default:
        return;
    }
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

  // a song played to the end: repeat one starts it again, otherwise on to the next
  songEnded() {
    const s = this.s;
    if (s.repeat === 'one' && s.now) {
      s.status = 'playing';
      s.startedAt = Date.now() + START_DELAY;
      s.pausedAt = 0;
      return;
    }
    this.advance();
  }

  // the next song on shuffle: random among the songs with the most votes, not the one that just played
  pickShuffled(order, justPlayed) {
    if (order.length < 2) return order[0];
    const top = this.score(order[0]);
    let pool = order.filter(q => this.score(q) === top);
    if (pool.length > 1 && justPlayed) pool = pool.filter(q => q.id !== justPlayed);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // play the next song: the top of the queue (or a random one on shuffle), or a given one.
  // On repeat all, the song that was playing goes back to the end of the queue, unless `drop`.
  advance(uid, drop) {
    const s = this.s;
    const justPlayed = s.now && s.now.id;
    if (s.now) {
      s.history.unshift({ id: s.now.id, title: s.now.title, channel: s.now.channel, duration: s.now.duration, by: s.now.by, byCid: s.now.byCid });
      s.history = s.history.slice(0, 20);
      if (s.repeat === 'all' && !drop && s.queue.length < QUEUE_MAX && !s.queue.some(q => q.id === s.now.id)) s.queue.push(this.toQueue(s.now));
    }
    const next = (uid && s.queue.find(q => q.uid === uid)) || (s.shuffle ? this.pickShuffled(this.sorted(), justPlayed) : this.sorted()[0]);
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
    if (s.queue.length >= QUEUE_MAX) return this.tell(ws, 'The queue is full for now.');
    if (a.role !== 'h' && s.queue.filter(q => q.byCid === a.cid).length >= QUEUE_PER_LISTENER) {
      return this.tell(ws, 'You have ' + QUEUE_PER_LISTENER + ' songs queued. Let some play first.');
    }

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

  tell(ws, text, kind, to) {
    try { ws.send(JSON.stringify({ type: 'msg', text, kind: kind || 'error', to })); } catch (e) { /* closed */ }
  }

  // ---- playlists (the host edits, everyone can play) ------------------------

  summary() {
    return this.pl.lists.map(l => ({ pid: l.pid, name: l.name, count: l.songs.length,
      duration: l.songs.reduce((n, x) => n + (x.duration || 0), 0) }));
  }

  sendLists(ws) {
    try { ws.send(JSON.stringify({ type: 'playlists', lists: this.summary() })); } catch (e) { /* closed */ }
  }

  // save a changed list (or the removal of one) and show every host tab the result
  async plSaved(list, removedPid, openFor) {
    await this.ctx.storage.put({ plmeta: { seq: this.pl.seq, order: this.pl.lists.map(l => l.pid) }, ...(list ? { ['pl:' + list.pid]: list } : {}) });
    if (removedPid) await this.ctx.storage.delete('pl:' + removedPid);
    const lists = JSON.stringify({ type: 'playlists', lists: this.summary() });
    for (const w of this.ctx.getWebSockets()) {
      try {
        w.send(lists);
        if (list) w.send(JSON.stringify({ type: 'playlist', list, open: w === openFor }));
      } catch (e) { /* closed */ }
    }
  }

  newList(name, songs) {
    const pid = 'p' + (++this.pl.seq);
    const list = { pid, name: cleanListName(name) || 'Playlist ' + this.pl.seq, songs: songs || [] };
    this.pl.lists.unshift(list);
    return list;
  }

  async playlist(ws, a, m) {
    const P = this.pl, s = this.s;
    const list = P.lists.find(l => l.pid === m.pid);
    const say = (text, kind) => this.tell(ws, text, kind, 'pl');
    switch (m.type) {
      case 'pl_get':
        if (list) ws.send(JSON.stringify({ type: 'playlist', list }));
        else this.sendLists(ws);
        return;
      case 'pl_create': {
        if (P.lists.length >= PL_MAX) return say('You have ' + PL_MAX + ' playlists. Delete one first.');
        return this.plSaved(this.newList(m.name), null, ws);
      }
      case 'pl_save_queue': {
        if (P.lists.length >= PL_MAX) return say('You have ' + PL_MAX + ' playlists. Delete one first.');
        const seen = new Set();
        const songs = [s.now, ...this.sorted()].filter(x => x && !seen.has(x.id) && seen.add(x.id)).slice(0, PL_SONGS).map(songOf);
        if (!songs.length) return say('Nothing is playing or queued yet.');
        const when = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' });
        await this.plSaved(this.newList(m.name || 'Room, ' + when, songs), null, ws);
        return say('Saved ' + songs.length + (songs.length === 1 ? ' song.' : ' songs.'), 'ok');
      }
      case 'pl_rename': {
        const name = cleanListName(m.name);
        if (!list || !name || name === list.name) return;
        list.name = name;
        return this.plSaved(list);
      }
      case 'pl_delete':
        if (!list) return;
        P.lists = P.lists.filter(l => l !== list);
        return this.plSaved(null, list.pid);
      case 'pl_add':
      case 'pl_add_current': {
        if (!list) return;
        if (list.songs.length >= PL_SONGS) return say('This playlist is full (' + PL_SONGS + ' songs).');
        let song;
        if (m.type === 'pl_add_current') {
          if (!s.now) return say('Nothing is playing.');
          song = songOf(s.now);
        } else {
          const id = parseVideoId(m.input);
          if (!id) return say('Paste a YouTube link, or search for a song.');
          if (list.songs.some(x => x.id === id)) return say("It's already in this playlist.");
          const meta = await this.lookup(id).catch(() => ({ error: "Couldn't reach YouTube. Try again." }));
          if (meta.error) return say(meta.error);
          song = { id, title: clip(meta.title, 140), channel: clip(meta.channel, 80), duration: meta.duration || 0 };
        }
        if (list.songs.some(x => x.id === song.id)) return say("It's already in this playlist.");
        if (!P.lists.includes(list)) return;          // deleted meanwhile
        list.songs.push(song);
        await this.plSaved(list);
        return say('Added: ' + song.title, 'ok');
      }
      case 'pl_remove':
        if (!list || !list.songs.some(x => x.id === m.id)) return;
        list.songs = list.songs.filter(x => x.id !== m.id);
        return this.plSaved(list);
      case 'pl_move': {
        if (!list) return;
        const i = list.songs.findIndex(x => x.id === m.id), j = i + (m.d > 0 ? 1 : -1);
        if (i < 0 || j < 0 || j >= list.songs.length) return;
        [list.songs[i], list.songs[j]] = [list.songs[j], list.songs[i]];
        return this.plSaved(list);
      }
      case 'pl_play': {
        if (!list || !list.songs.length) return;
        if (a.role !== 'h') {
          const last = this.plPlayAt.get(a.cid) || 0;
          if (Date.now() - last < 10000) return say('Give it a moment.');
          this.plPlayAt.set(a.cid, Date.now());
        }
        const by = a.name || (a.role === 'h' ? 'Host' : 'Someone');
        let songs = m.mode === 'shuffle' ? shuffled(list.songs.slice()) : list.songs.slice();
        if (m.mode === 'queue') {
          // add to the end, skipping songs that are already playing or queued
          const have = new Set(s.queue.map(q => q.id));
          if (s.now) have.add(s.now.id);
          songs = songs.filter(x => !have.has(x.id));
          const take = songs.slice(0, Math.max(0, QUEUE_MAX - s.queue.length));
          if (!take.length) return say(songs.length ? 'The queue is full for now.' : 'Everything on it is already queued.');
          const t = Date.now();
          take.forEach((x, i) => s.queue.push(this.toQueue({ ...x, by, byCid: 'pl' }, t + i)));
          if (!s.now) this.advance();
          await this.commit();
          return say('Queued ' + take.length + ' of ' + list.songs.length + ' songs from ' + list.name + '.', 'ok');
        }
        // play now: the first song starts straight away, the rest go ahead of what was queued
        const ids = new Set(songs.map(x => x.id));
        s.queue = s.queue.filter(q => !ids.has(q.id));
        songs = songs.slice(0, Math.max(1, QUEUE_MAX - s.queue.length));
        const base = Math.min(Date.now(), ...s.queue.map(q => q.at)) - songs.length - 1;
        const items = songs.map((x, i) => this.toQueue({ ...x, by, byCid: 'pl' }, base + i));
        s.queue.push(...items);
        this.advance(items[0].uid);
        await this.commit();
        return say('Playing ' + list.name + '.', 'ok');
      }
    }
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
    this.emptyPauseAt = 0;
    if (s.status === 'playing' && this.sockets(leaving).length === 0) {
      const e = Date.now() + EMPTY_PAUSE;
      this.emptyPauseAt = e;
      t = t ? Math.min(t, e) : e;
    }
    if (this.chat.msgs.length) {             // the oldest chat message runs out
      const e = this.chat.msgs[0].t + this.chatDays() * DAY + 1000;
      t = t ? Math.min(t, e) : e;
    }
    if (t) await this.ctx.storage.setAlarm(t);
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const s = this.s;
    if (this.pruneChat()) {
      await this.saveChat();
      this.sendAll({ type: 'chat_all', msgs: this.chat.msgs, days: this.chatDays() });
    }
    if (s.status === 'playing' && s.now && s.now.duration && this.pos() >= s.now.duration) this.songEnded();
    // (the alarm can also be for the chat, so only pause once the room has really been empty long enough)
    if (s.status === 'playing' && this.ctx.getWebSockets().length === 0 && Date.now() >= (this.emptyPauseAt || 0) - 1000) {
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
          repeat: s.repeat || 'off', shuffle: !!s.shuffle,
          serverTime: Date.now(), queue, history, listeners, me: { cid: a.cid.slice(0, 6), role: a.role } }));
      } catch (e) { /* closed */ }
    }
  }
}
