// Screens, rev counter and pop-ups.
import { clamp } from './game.js';
const $ = i => document.getElementById(i);

export class UI {
  constructor(app) {
    this.app = app; this.touch = { on: false, steer: 0, brk: false, boost: false }; this.g = $('tach').getContext('2d'); this.shown = {};
    $('go').onclick = () => this.start(); $('skip').onclick = () => this.start('skip'); $('online').onclick = () => this.start('online'); $('resume').onclick = () => app.pause(false); $('pausebtn').onclick = () => app.pause(true);
    $('regrid').onclick = () => { app.audio.ctx?.resume(); app.toGrid(); app.last = performance.now(); }; $('refilm').onclick = () => { app.audio.ctx?.resume(); app.startFilm(); app.last = performance.now(); };
    $('vol').oninput = e => { app.audio.setVol(e.target.value / 100); app.saveSet(); }; $('gfx').onchange = e => { app.setTier(e.target.value); app.render(); }; $('mus').onclick = () => { app.audio.music = !app.audio.music; this.sync(); app.saveSet(); }; const pick = k => { app.setCar(k); this.sync(); app.saveSet(); }; $('engs').onchange = e => pick(e.target.value); for (const b of document.querySelectorAll('.cars button')) b.onclick = () => pick(b.dataset.car); $('gbx').onclick = () => { app.inp.manual = !app.inp.manual; this.sync(); app.saveSet(); };
    $('mrace').onclick = () => app.newRace(); $('mcontact').onclick = $('mcon2').onclick = () => app.toggleContact(); $('mjump').onclick = () => app.catchUp(); for (const b of ['mrace', 'mcontact', 'mjump']) $(b).addEventListener('click', () => $(b).blur());
    $('mnet').onclick = () => { if (app.net.on) { app.goOffline(); this.net(); } else { app.audio.ctx?.resume(); app.goOnline().then(() => { app.last = performance.now(); }); } }; $('invite').hidden = !document.querySelector('meta[name=relay]'); $('invite').onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(location.href.split('#')[0]); } catch { ok = false; } $('invite').textContent = ok ? 'Link copied' : location.host + location.pathname; setTimeout(() => { $('invite').textContent = 'Copy the link for a friend'; }, 3500); }; $('callsign').onchange = e => { app.net.setName(e.target.value); e.target.value = app.net.name; };
    document.addEventListener('pointerdown', e => { if (app.state === 'film' && !e.target.closest('button')) app.toGrid(); if (e.pointerType === 'touch') this.enableTouch(); }); this.pads();
  }
  enableTouch() { if (this.touch.on) return; this.touch.on = true; $('touch').hidden = false; document.body.classList.add('touching'); }
  pads() {
    const p = $('pad'), k = p.firstElementChild, mv = e => { const r = p.getBoundingClientRect(), x = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2 - 30), -1, 1); this.touch.steer = Math.sign(x) * Math.abs(x) ** 1.3; k.style.transform = `translateX(${x * (r.width / 2 - 40)}px)`; };
    p.onpointerdown = e => { p.setPointerCapture(e.pointerId); mv(e); }; p.onpointermove = e => { if (p.hasPointerCapture(e.pointerId)) mv(e); }; p.onpointerup = p.onpointercancel = () => { this.touch.steer = 0; k.style.transform = ''; };
    for (const [id, f] of [['tb', 'brk'], ['tf', 'boost']]) { const b = $(id); b.onpointerdown = e => { b.setPointerCapture(e.pointerId); this.touch[f] = true; }; b.onpointerup = b.onpointercancel = () => { this.touch[f] = false; }; }
  }
  progress(f, l) { $('loadbar').style.width = f * 100 + '%'; $('loadline').textContent = l; }
  ready() { $('go').disabled = $('skip').disabled = $('online').disabled = false; this.sync(); this.net(); }
  fail(m) { $('fail').firstElementChild.textContent = m; document.body.dataset.screen = 'fail'; }
  async start(how) { if (this.app.state !== 'poster') return; try { await Promise.race([this.app.audio.start(), new Promise(r => setTimeout(r, 2500))]); } catch (e) { console.warn('No sound:', e); } how === 'online' ? this.app.goOnline() : how === 'skip' ? this.app.toGrid() : this.app.startFilm(); $('view').focus?.(); document.activeElement?.blur?.(); }
  show(s) { document.body.dataset.screen = s; $('card').classList.remove('on'); $('lights').hidden = s !== 'grid'; this.net(); if (s === 'pause') { this.sync(); $('resume').focus(); } if (s === 'drive') setTimeout(() => $('lights').hidden = true, 700), $('lights').hidden = false, [...$('lights').children].forEach(i => i.className = 'g'); }
  title() { $('card').classList.add('on'); }
  sync() { const a = this.app, b = a.game?.best; $('vol').value = Math.round(a.audio.vol * 100); $('gfx').value = a.autoQ ? 'auto' : a.tier; const k = a.audio.kind; $('engs').value = k; $('mine').textContent = k === 'v8' ? 'red V8' : 'black V12'; for (const c of document.querySelectorAll('.cars button')) c.setAttribute('aria-pressed', c.dataset.car === k); $('mus').textContent = a.audio.music ? 'On' : 'Off'; $('mus').setAttribute('aria-pressed', a.audio.music); $('gbx').textContent = a.inp.manual ? 'Manual' : 'Automatic'; $('gbx').setAttribute('aria-pressed', a.inp.manual); if (b) $('best').textContent = b.dist > 0 ? `Your best: ${(b.dist / 1000).toFixed(1)} km in one run, ${Math.round(b.speed * 3.6)} km/h, ${b.wins} ${b.wins === 1 ? 'rival' : 'rivals'} beaten.` : ''; }
  // ---- multiplayer
  net() {
    const a = this.app, N = a.net; if (!a.game) return; const n = N.live().length, c = a.game.contact;
    const relay = !!N.open, who = n => `${n} ${n === 1 ? 'driver is' : 'drivers are'} on the road right now`;
    const line = { idle: 'Online is open to everyone on this page. No account needed.', wait: relay ? 'Looking for other drivers' : '', lost: 'No connection to the other drivers. Trying again.', live: n ? who(n) : relay ? 'Nobody else is out yet. Send a friend the link and they appear on your road.' : 'Nobody else is out yet. Invite someone and they appear on your road.', local: n ? `${n} other ${n === 1 ? 'tab' : 'tabs'} on this device on the road` : 'Live drivers cannot connect in this view.', off: 'Live drivers cannot connect in this view.' }[N.status];
    document.querySelectorAll('.netline').forEach(e => { e.textContent = line; e.classList.toggle('live', n > 0); });
    $('crew').hidden = !N.on; $('mnet').textContent = N.on ? 'On' : N.status === 'wait' && relay ? 'Connecting' : 'Off'; $('mnet').setAttribute('aria-pressed', N.on); $('mcontact').textContent = c ? 'Contact on' : 'Contact off'; $('mcon2').textContent = c ? 'On, if they have it on too' : 'Off, cars pass through'; for (const b of ['mcontact', 'mcon2']) $(b).setAttribute('aria-pressed', c); $('callsign').value = N.name;
  }
  crew(app) { // roster, name tags and the online race bar
    const N = app.net, g = app.game, p = g.p, css = h => `rgb(${h.map(v => Math.round(255 * Math.min(1, .25 + .75 * v))).join(' ')})`, L = g.peers, st = app.standing(); this.tags ||= []; $('crew').lastElementChild.style.visibility = app.state === 'grid' ? 'hidden' : ''; // the start lights need that space on a phone
    if ((this.crewT = (this.crewT || 0) - 1) <= 0) { this.crewT = 8; const rows = (st ? st.all : [{ me: true, name: N.name, S: p.S }, ...L.map(q => ({ q, name: q.name, S: q.S }))].sort((a, b) => b.S - a.S)).slice(0, 8), ol = $('drivers'); while (ol.children.length < rows.length) { const li = document.createElement('li'); li.append(document.createElement('i'), document.createElement('b'), document.createElement('span')); ol.append(li); } [...ol.children].forEach((li, i) => { const r = rows[i]; li.hidden = !r; li.style.display = r ? '' : 'none'; if (!r) return; li.className = r.me ? 'me' : ''; li.style.setProperty('--c', r.me ? '#fff' : css(r.q.hue)); const d = Math.round(r.S - p.S), t = r.fin ? `${r.fin.toFixed(1)} s` : r.me ? (st ? `${st.pos} of ${st.n}` : 'you') : Math.abs(d) > 2000 ? `${d > 0 ? '+' : '−'}${(Math.abs(d) / 1000).toFixed(1)} km` : `${d >= 0 ? '+' : '−'}${Math.abs(d)} m`; if (li.children[1].textContent !== r.name) li.children[1].textContent = r.name; if (li.children[2].textContent !== t) li.children[2].textContent = t; }); $('mrace').disabled = !!g.race?.mp && g.race.state !== 'done'; $('mjump').disabled = !!g.race?.mp || !L.some(q => q.S > p.S + 25); }
    if (st) { const R = g.race, f = s => clamp((s - R.s0) / R.len, 0, 1) * 100 + '%', o = st.all.find(a => !a.me); $('race').hidden = false; $('rme').style.left = f(p.S); $('rhe').style.left = f(o ? o.S : R.s0); $('rhe').hidden = !o; this.set('rname', `${st.pos} of ${st.n}`); this.set('rgap', R.fin ? `${R.fin.toFixed(1)} s` : `${(Math.max(0, R.end - p.S) / 1000).toFixed(1)} km`); }
    L.forEach((q, i) => { let t = this.tags[i]; if (!t) { t = document.createElement('div'); t.className = 'tag'; t.append(document.createElement('b'), document.createElement('span')); $('tags').append(t); this.tags[i] = t; } const s = q.S - p.S, w = s > -40 && s < 700 ? app.project(q.x, 1.7, s) : null; t.hidden = !w; t.style.display = w ? '' : 'none'; if (!w) return; t.style.transform = `translate(${w[0].toFixed(1)}px,${w[1].toFixed(1)}px) translate(-50%,-100%)`; t.style.setProperty('--c', css(q.hue)); t.style.opacity = clamp(1.15 - s / 640, .3, 1); if (t.children[0].textContent !== q.name) t.children[0].textContent = q.name; const m = s > 40 ? `${Math.round(s / 10) * 10} m` : ''; if (t.children[1].textContent !== m) t.children[1].textContent = m; }); for (let i = L.length; i < this.tags.length; i++) this.tags[i].style.display = 'none';
  }
  rear(app) { // who is behind: a marker at the bottom edge, on the side they are on, with their distance. It grows as they close in
    const g = app.game, p = g.p, small = this.touch.on || innerWidth <= 700, L = (g.rival ? [{ name: g.rival.name, S: g.rival.S, x: g.rival.x, c: 'var(--red)' }] : g.peers.map(q => ({ name: q.name, S: q.S, x: q.x, c: `rgb(${q.hue.map(v => Math.round(255 * Math.min(1, .25 + .75 * v))).join(' ')})` }))).map(q => ({ ...q, d: p.S - q.S })).filter(q => app.state === 'drive' && q.d > 4 && q.d < 700).sort((a, b) => a.d - b.d).slice(0, small ? 1 : 3);
    this.rears ||= []; const wide = small ? Math.min(innerWidth * .15, 66) : Math.min(innerWidth * .2, 260); let last = [];
    for (let i = 0; i < Math.max(L.length, this.rears.length); i++) {
      let t = this.rears[i]; const q = L[i]; if (!t) { t = document.createElement('div'); t.className = 'behind'; t.append(document.createElement('b'), document.createElement('span')); $('rear').append(t); this.rears[i] = t; } t.style.display = q ? '' : 'none'; if (!q) { t.px = undefined; continue; }
      let x = clamp((q.x - p.x) / 9, -1, 1) * wide; for (const o of last) if (Math.abs(x - o) < 84) x = o + (x < o ? -84 : 84); last.push(x); t.px = t.px === undefined ? x : t.px + (x - t.px) * .2; // side by side, never on top of each other
      t.style.transform = `translateX(${t.px.toFixed(1)}px) translateX(-50%)`; t.style.setProperty('--c', q.c); t.style.setProperty('--k', clamp(1.7 - q.d / 60, .8, 1.6).toFixed(2)); t.style.opacity = clamp(1.2 - q.d / 640, .4, 1); t.classList.toggle('close', q.d < 20);
      const m = `${q.d < 100 ? Math.round(q.d) : Math.round(q.d / 10) * 10} m behind`; if (t.children[0].textContent !== q.name) t.children[0].textContent = q.name; if (t.children[1].textContent !== m) t.children[1].textContent = m;
    }
  }
  toggleHud() { $('hud').classList.toggle('off'); }
  lights(cd) { [...$('lights').children].forEach((e, i) => e.className = cd < 4 - i * .75 ? 'r' : ''); }
  note(a, b) { const n = $('note'); n.children[0].textContent = a; n.children[1].textContent = b || ''; n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); }
  near(v) { const n = $('near'); n.textContent = `${v.gap < .35 ? 'Mirror close' : 'Close'} +${v.pts}`; n.style.setProperty('--x', v.side > 0 ? '30%' : '-130%'); n.classList.remove('on'); void n.offsetWidth; n.classList.add('on'); }
  crash(a) { if (a > .5) this.note('Crash', 'Multiplier lost'); }
  set(id, v) { if (this.shown[id] !== v) { this.shown[id] = v; $(id).textContent = v; } }
  frame(app) {
    if (app.state !== 'drive' && app.state !== 'grid') return; const g = app.game, p = g.p, e = g.eng, r = g.rival, st = g.race?.state;
    this.set('zone', g.zone?.name || ''); this.set('dist', `${(Math.max(0, g.dist) / 1000).toFixed(2)} km`); this.set('score', Math.floor(g.score).toLocaleString('en')); this.set('mult', g.mult > 1.05 ? `x${g.mult.toFixed(1)}` : '');
    const on = !!r && st === 'race'; $('race').hidden = !on; if (app.net.on) this.crew(app); if (on) { const s0 = g.race.end - g.race.len, f = s => clamp((s - s0) / g.race.len, 0, 1) * 100 + '%', d = p.S - r.S; $('rme').style.left = f(p.S); $('rhe').style.left = f(r.S); this.set('rname', r.name); this.set('rgap', `${d >= 0 ? '+' : '−'}${Math.abs(Math.round(d))} m`); }
    this.rear(app); this.tach(e, p, app);
  }
  tach(e, p, app) { // the needle reads the same rpm the engine synth is playing
    const c = this.g, W = 300, F = '"Saira Extra Condensed","Arial Narrow",sans-serif'; c.clearRect(0, 0, W, W); const cx = 150, cy = 150, R = 128, A0 = Math.PI * .75, A = v => A0 + clamp(v / 9000, 0, 1) * Math.PI * 1.5, rpm = e.rpm, hot = rpm > 8000;
    const gr = c.createRadialGradient(cx, cy, 20, cx, cy, 146); gr.addColorStop(0, 'rgba(3,4,6,.62)'); gr.addColorStop(.82, 'rgba(3,4,6,.50)'); gr.addColorStop(1, 'rgba(3,4,6,0)'); c.fillStyle = gr; c.fillRect(0, 0, W, W);
    c.lineWidth = 9; c.strokeStyle = 'rgba(243,245,247,.17)'; c.beginPath(); c.arc(cx, cy, R, A(0), A(8000)); c.stroke(); c.strokeStyle = 'rgba(255,35,64,.45)'; c.beginPath(); c.arc(cx, cy, R, A(8000), A(9000)); c.stroke();
    c.strokeStyle = hot ? '#ff2340' : '#f3f5f7'; if (hot) { c.shadowColor = '#ff2340'; c.shadowBlur = 18; } c.beginPath(); c.arc(cx, cy, R, A(0), A(rpm)); c.stroke(); c.shadowBlur = 0;
    c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i <= 9; i++) { const a = A(i * 1000), x = Math.cos(a), y = Math.sin(a); c.strokeStyle = i >= 8 ? '#ff5a70' : '#f3f5f7'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(cx + x * 119, cy + y * 119); c.lineTo(cx + x * 109, cy + y * 109); c.stroke(); c.fillStyle = i >= 8 ? '#ff8494' : '#d3d9df'; c.font = `600 21px ${F}`; c.fillText(i, cx + x * 95, cy + y * 95); }
    const a = A(rpm); c.strokeStyle = '#ff2340'; c.lineWidth = 4; c.beginPath(); c.moveTo(cx + Math.cos(a) * 74, cy + Math.sin(a) * 74); c.lineTo(cx + Math.cos(a) * 134, cy + Math.sin(a) * 134); c.stroke();
    c.fillStyle = '#fff'; c.font = `italic 700 84px ${F}`; c.fillText(Math.round(p.v * 3.6), cx - 3, cy + 1); c.fillStyle = '#c4cbd2'; c.font = `500 20px ${F}`; c.fillText('km/h', cx, cy + 45); c.fillStyle = hot ? '#ff2340' : '#fff'; c.font = `700 40px ${F}`; c.fillText(app.state === 'grid' ? 'N' : e.gear, cx, cy - 55);
    // heat: what the flames burn
    c.fillStyle = 'rgba(243,245,247,.18)'; c.fillRect(cx - 52, 246, 104, 8); const hg = c.createLinearGradient(cx - 52, 0, cx + 52, 0); hg.addColorStop(0, '#ff3a12'); hg.addColorStop(.6, '#ffa238'); hg.addColorStop(1, '#fff1cf'); c.fillStyle = hg; c.fillRect(cx - 52, 246, 104 * p.heat, 8); c.fillStyle = '#d3d9df'; c.font = `500 19px ${F}`; c.fillText('heat', cx, 268);
  }
}
