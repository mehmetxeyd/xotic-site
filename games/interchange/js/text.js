// Lettering for boards and cars. Every name on it is made up.
import { THREE, U } from './core.js';
export const NAMES = ['INTERCHANGE', 'LIMINAL', 'NOCLIP', 'SODIUM', 'PARALLAX', 'MEZZANINE', 'UNDERPASS', 'HALOGEN', 'KAPPA·TAU', 'VESTIBULE', 'ATRIUM', 'LEVEL ZERO'];
export async function text(r) {
  try { await Promise.all([document.fonts.load('italic 700 60px B612'), document.fonts.load('700 60px "B612 Mono"')]); } catch { } const W = 1024, c = document.createElement('canvas'); c.width = c.height = W; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, W); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center'; const row = i => W - (i + .5) * 64;
  // rows from the bottom: twelve names, then digits
  NAMES.forEach((t, i) => { const mono = i % 3 === 1, f = (mono ? '700 ' : 'italic 700 ') + '52px ' + (mono ? '"B612 Mono"' : 'B612') + ', sans-serif'; g.font = f; const w = g.measureText(t).width, k = Math.min(1.5, 940 / w); g.save(); g.translate(W / 2, row(i) + 3); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); });
  g.font = 'italic 700 58px B612, sans-serif'; for (let i = 0; i < 10; i++) g.fillText(String(i), (i + .5) * 64, row(12) + 3);
  const t = new THREE.CanvasTexture(c); t.format = THREE.RedFormat; t.wrapS = THREE.ClampToEdgeWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; U.tText.value = t; return t;
}
