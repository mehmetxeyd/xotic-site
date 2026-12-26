// A Breath Within the Roar leaderboard: one Durable Object holding a small SQLite table.
// Two lists: the longest ride without a crash (metres) and the most time spent riding.
// Only riders who press "Join" in the game are stored. It works like worker/canal.js, whose
// helpers it uses: a ride has a signed start time, so nobody can have ridden further than the
// fastest bike goes in the time since, and riding time never grows faster than the clock,
// however many tabs are open.
//
//   GET  /api/rides/board           top 10 of both lists
//   POST /api/rides/board/ticket    {}                      signed start time for a ride (nothing stored)
//   POST /api/rides/board/join      { name? }               -> { key, ... }
//   POST /api/rides/board/me        { key }                 your entry, your ranks and both lists
//   POST /api/rides/board/name      { key, name }           rename
//   POST /api/rides/board/finish    { key, ticket, m, ms }  metres without a crash and time ridden, so far
//   POST /api/rides/board/leave     { key }                 deletes your entry
//   POST /api/rides/board/admin     { pass, id, action }    'rename' (back to Rider ######) or 'remove'.
//                                                           pass is the PARTY_HOST_KEY secret.

import { DurableObject } from 'cloudflare:workers';
import { json, fail, readBody, b64u, fromB64u, sha, checkName } from './canal.js';

const enc = new TextEncoder();
const TOP = 10;                            // riders sent per list; the game shows five
const DAY = 86400000;
const KEEP = 365 * DAY;                    // entries with no ride for a year are deleted
const SWEEP = 3600000;                     // up to an hour late, so that several go in one sweep
const CHECK = 30 * DAY;                    // and the board looks for them at least this often
const TICKET_TTL = DAY;                    // a ride can be paused, but not for longer than a day
const VMAX = 100;                          // m/s, a little faster than the fastest bike
const SPARE = 100;                         // metres, for the moment before the start time arrives

// 2–16 letters or numbers, nothing rude; the names riders get without choosing one are taken
function riderName(raw) {
  const c = checkName(raw);
  return !c.error && /^rider\s*\d+$/i.test(c.name) ? { error: 'That name is taken.' } : c;
}

export class RideBoard extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sql = ctx.storage.sql;
    this.hits = new Map();    // ip or rider -> { n, t }   short-lived, in memory only
    this.sql.exec(`CREATE TABLE IF NOT EXISTS riders (
      id INTEGER PRIMARY KEY,          -- public number, also the default name "Rider 123456"
      key TEXT NOT NULL UNIQUE,        -- SHA-256 of the secret key kept in the rider's browser
      name TEXT NOT NULL,
      name_lc TEXT NOT NULL UNIQUE,
      clean INTEGER NOT NULL DEFAULT 0,      -- metres, longest ride without a crash
      clean_at INTEGER NOT NULL DEFAULT 0,
      time INTEGER NOT NULL DEFAULT 0,       -- ms, all rides together
      time_at INTEGER NOT NULL DEFAULT 0,    -- also: time is counted up to here
      run INTEGER NOT NULL DEFAULT 0,        -- start of the last ride that sent something
      run_ms INTEGER NOT NULL DEFAULT 0,     -- and how much of it has been counted
      seen INTEGER NOT NULL
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_clean ON riders (clean DESC, clean_at)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS by_time ON riders (time DESC, time_at)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    let secret = this.sql.exec("SELECT v FROM meta WHERE k = 'secret'").toArray()[0]?.v;
    if (!secret) {
      secret = b64u(crypto.getRandomValues(new Uint8Array(32)));
      this.sql.exec("INSERT INTO meta (k, v) VALUES ('secret', ?)", secret);
    }
    this.hmac = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  }

  // Deletes entries with no ride for a year. An alarm wakes the board up for this, so it also
  // happens when nobody opens the game any more. With no entries left there is no alarm either.
  async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM riders WHERE seen < ?', now - KEEP);
    const oldest = this.sql.exec('SELECT MIN(seen) AS t FROM riders').one().t;
    if (oldest !== null) await this.ctx.storage.setAlarm(Math.min(oldest + KEEP + SWEEP, now + CHECK));
  }

  // Requests per IP address or rider, in memory only; the ones whose window has passed are dropped
  count(who, win, add = 1) {
    const now = Date.now();
    if (now - (this.swept || 0) > 300000 || this.hits.size > 20000) {
      for (const [k, a] of this.hits) if (now - a.t > a.win) this.hits.delete(k);
      if (this.hits.size > 20000) this.hits.clear();
      this.swept = now;
    }
    let a = this.hits.get(who);
    if (!a || now - a.t > win) { a = { n: 0, t: now, win }; this.hits.set(who, a); }
    return (a.n += add);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname.slice('/api/rides/board'.length);
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    try {
      if (this.count('ip:' + ip, 60000) > 120) return fail('Too many requests. Wait a minute.', 429);
      if (request.method === 'GET' && path === '') return json(this.lists());
      if (request.method !== 'POST') return fail('not-found', 404);
      // Only the game on this site may post (blocks other websites from posting in a visitor's name)
      const origin = request.headers.get('Origin');
      if (origin && origin !== url.origin) return fail('Not allowed.', 403);
      const body = await readBody(request);
      switch (path) {
        case '/ticket': return this.ticket();
        case '/join': return this.join(body, ip);
        case '/me': return this.me(body);
        case '/name': return this.rename(body);
        case '/finish': return this.finish(body);
        case '/leave': return this.leave(body);
        case '/admin': return this.admin(body, ip);
      }
      return fail('not-found', 404);
    } catch (e) {
      return fail('Something went wrong. Try again.', 500);
    }
  }

  lists() {
    const top = (col) => this.sql.exec(
      `SELECT id, name, ${col} AS score FROM riders WHERE ${col} > 0 ORDER BY ${col} DESC, ${col}_at ASC LIMIT ${TOP}`).toArray();
    return { clean: top('clean'), time: top('time') };
  }

  rank(p, col) {
    if (!p[col]) return null;
    return 1 + this.sql.exec(`SELECT COUNT(*) AS n FROM riders WHERE ${col} > ? OR (${col} = ? AND ${col}_at < ?)`,
      p[col], p[col], p[col + '_at']).one().n;
  }

  entry(p) {
    return { me: { id: p.id, name: p.name, clean: p.clean, time: p.time, rank: { clean: this.rank(p, 'clean'), time: this.rank(p, 'time') } }, ...this.lists() };
  }

  async rider(key) {
    if (typeof key !== 'string' || key.length < 20 || key.length > 100) return null;
    return this.sql.exec('SELECT * FROM riders WHERE key = ?', await sha(key)).toArray()[0] || null;
  }

  // ---- rides: a signed start time, checked when a result comes in ------------
  async ticket() {
    const data = `${Date.now()}:${b64u(crypto.getRandomValues(new Uint8Array(6)))}`;
    const mac = await crypto.subtle.sign('HMAC', await this.hmac, enc.encode(data));
    return json({ ticket: data + '.' + b64u(mac) });
  }

  async readTicket(t) {
    if (typeof t !== 'string' || t.length > 200) return null;
    const [data, mac] = t.split('.');
    if (!data || !mac) return null;
    try {
      if (!await crypto.subtle.verify('HMAC', await this.hmac, fromB64u(mac), enc.encode(data))) return null;
    } catch (e) { return null; }
    const start = Number(data.split(':')[0]), age = Date.now() - start;
    return Number.isFinite(start) && age >= 0 && age <= TICKET_TTL ? { start, age } : null;
  }

  // Sent every couple of minutes during a ride and when it ends, always with the totals of that ride
  async finish(body) {
    const tk = await this.readTicket(body.ticket);
    const p = await this.rider(body.key);      // read last: nothing below waits, so no other request comes in between
    if (!p) return fail('You are not on the leaderboard.', 404);
    if (!tk) return fail('That ride is too old to count.');
    if (tk.start < p.run) return fail('A newer ride was already counted.', 409);
    const m = Math.floor(Number(body.m)), claimed = Math.floor(Number(body.ms));
    if (!Number.isFinite(m) || !Number.isFinite(claimed) || m < 0 || claimed < 0) return fail('That ride does not look right.');
    const now = Date.now(), ms = Math.min(claimed, tk.age);
    if (m > (ms / 1000) * VMAX + SPARE) return fail('That ride was faster than the bikes can go.', 422);
    const counted = tk.start === p.run ? p.run_ms : 0;
    // Only what the clock allows since the last time something was counted; the rest can still come with the next report
    const more = Math.max(0, Math.min(ms - counted, now - Math.max(tk.start, p.time_at)));
    if (more > 0) { p.time += more; p.time_at = now; }
    if (m > p.clean) { p.clean = m; p.clean_at = now; }
    this.sql.exec('UPDATE riders SET clean = ?, clean_at = ?, time = ?, time_at = ?, run = ?, run_ms = ?, seen = ? WHERE id = ?',
      p.clean, p.clean_at, p.time, p.time_at, tk.start, counted + more, now, p.id);
    return json(this.entry(p));
  }

  // ---- riders ----------------------------------------------------------------
  async join(body, ip) {
    // only successful joins count towards the limit, so a taken name doesn't use one up
    if (this.count('join:' + ip, 3600000, 0) >= 20) return fail('Too many new riders from here. Try again later.', 429);
    const key = b64u(crypto.getRandomValues(new Uint8Array(24))), hash = await sha(key);
    let chosen = null;
    if (body.name != null && String(body.name).trim()) {
      chosen = riderName(body.name);
      if (chosen.error) return fail(chosen.error);
      if (this.sql.exec('SELECT 1 FROM riders WHERE name_lc = ?', chosen.lc).toArray().length) return fail('That name is taken.');
    }
    let id = 0;
    for (let i = 0; i < 30 && !id; i++) {
      const n = 100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
      if (!this.sql.exec('SELECT 1 FROM riders WHERE id = ?', n).toArray().length) id = n;
    }
    if (!id) return fail('The leaderboard is full.', 503);
    const name = chosen ? chosen.name : `Rider ${id}`;
    this.sql.exec('INSERT INTO riders (id, key, name, name_lc, seen) VALUES (?, ?, ?, ?, ?)', id, hash, name, name.toLowerCase(), Date.now());
    this.count('join:' + ip, 3600000);
    if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + CHECK);
    return json({ key, ...this.entry(this.sql.exec('SELECT * FROM riders WHERE id = ?', id).one()) });
  }

  async me(body) {
    const p = await this.rider(body.key);
    return p ? json(this.entry(p)) : fail('You are not on the leaderboard.', 404);
  }

  async rename(body) {
    const p = await this.rider(body.key);
    if (!p) return fail('You are not on the leaderboard.', 404);
    if (this.count('name:' + p.id, 3600000) > 10) return fail('Too many name changes. Try again later.', 429);
    const raw = String(body.name ?? '').trim();
    const c = raw ? riderName(raw) : { name: `Rider ${p.id}`, lc: `rider ${p.id}` };
    if (c.error) return fail(c.error);
    if (c.lc !== p.name_lc && this.sql.exec('SELECT 1 FROM riders WHERE name_lc = ?', c.lc).toArray().length) return fail('That name is taken.');
    this.sql.exec('UPDATE riders SET name = ?, name_lc = ? WHERE id = ?', c.name, c.lc, p.id);
    p.name = c.name;
    return json(this.entry(p));
  }

  async leave(body) {
    const p = await this.rider(body.key);
    if (p) this.sql.exec('DELETE FROM riders WHERE id = ?', p.id);
    return json(this.lists());
  }

  // The site owner can reset a rude name or remove an entry.
  async admin(body, ip) {
    if (!this.env.PARTY_HOST_KEY || this.count('admin:' + ip, 600000) > 5) return fail('Not allowed.', 403);
    const a = await sha(String(body.pass || '')), b = await sha(this.env.PARTY_HOST_KEY);
    if (!crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b))) return fail('Not allowed.', 403);
    const id = Math.floor(Number(body.id));
    if (!this.sql.exec('SELECT 1 FROM riders WHERE id = ?', id).toArray().length) return fail('No rider with that number.', 404);
    if (body.action === 'remove') { this.sql.exec('DELETE FROM riders WHERE id = ?', id); return json({ ok: true, removed: id }); }
    if (body.action === 'rename') { this.sql.exec('UPDATE riders SET name = ?, name_lc = ? WHERE id = ?', `Rider ${id}`, `rider ${id}`, id); return json({ ok: true, name: `Rider ${id}` }); }
    return fail("action must be 'rename' or 'remove'");
  }
}
