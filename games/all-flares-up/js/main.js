import { G } from './core.js'; import { boot, frame, tick, game, menuSoldier, shot } from './game.js'; import { loadSettings, show, loading, loaded } from './ui.js';
const $ = s => document.querySelector(s);
(async () => {
  loadSettings();
  try { await boot($('#view'), loading); } catch (e) { console.error(e); $('#loadmsg').textContent = 'This browser could not start 3D graphics. Try Chrome, Edge, Safari or Firefox with hardware acceleration on.'; $('#bar').style.width = '0'; return; }
  menuSoldier(); show('home'); tick(.016); loaded(); requestAnimationFrame(frame); window.afu = { G, game, tick, shot }; window.ready = true;
})();
