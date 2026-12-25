'use strict';
// The garage. Every bike carries its own engine layout (firing angles over 720 degrees of crank), exhaust response,
// gearing, power curve, weight, drag, instruments and colours. Sound, physics, dash and cockpit are all built from this.
{
const GL_BLK = { main: [.022, .022, .025], palm: [.012, .012, .013], armor: [.03, .03, .034], cuff: [.02, .02, .023], sleeve: [.018, .018, .021], sleeveT: 2 };
const glove = (main, armor, sleeve, t = 2) => ({ main, palm: [.014, .014, .015], armor, cuff: main.map(v => v * .7), sleeve, sleeveT: t });
const GL_RED = { main: [.60, .012, .018], palm: [.02, .02, .022], armor: [.018, .018, .02], cuff: [.40, .010, .014], sleeve: [.014, .014, .017], sleeveT: 8 };
const S = { kind: 'sport', screenTint: .90, innerTint: .93, dashRefl: .012, phone: true, glove: GL_BLK, eb: 1, wheel: 1, pops: 1, fmax: 3300, cda: [.362, .56] };
const N = { kind: 'naked', screenTint: .3, innerTint: .3, dashRefl: 0, phone: false, glove: GL_RED, eb: 1, wheel: 1, pops: 1, fmax: 3000, cda: [.44, .60] };
// shake: how much of the engine you feel; dsp: what the engine simulation (engine-dsp.js) is told: valve area per volume, compression,
// firing angles, valve timing in crank degrees, pipe lengths in metres, silencer, airbox resonance, and how evenly it burns
G.BIKES = {
  six: { ...S, name: 'Ice 600', type: 'Inline four', cc: 599, hp: 129, kg: 190, idle: 1350, limit: 16200, mass: 272, gear: [0, 130, 101, 82, 71, 63, 58], up: [0, 15300, 15200, 15100, 14900, 14750],
    PX: [1000, 3000, 5000, 7000, 8500, 10000, 11500, 13000, 14500, 15500, 16300], PY: [3, 11, 22, 38, 52, 68, 84, 96, 96, 94, 82],
    dash: 0, dmax: 18, paint: [.008, .009, .012], livery: [.012, .12, .42], anod: [.03, .16, .5], shake: 0.3, mix: { vol: 1.55, midF: 190, mid: 4 }, dsp: { reel: 1.05, av: 6.4, cr: 13, prim: .46, spread: .015, coll: .55, can: .36, bright: 1.05 } },
  midnight: { ...S, name: 'Midnight 600', type: 'Inline four, analogue', cc: 599, hp: 127, kg: 189, idle: 1300, limit: 16500, mass: 272, gear: [0, 133, 103, 85, 74, 66, 60],
    PX: [1000, 3000, 5000, 7000, 8500, 10000, 11500, 13000, 14500, 15800, 16600], PY: [3, 10, 20, 35, 50, 66, 82, 93, 95, 92, 80],
    dash: 1, dmax: 18, paint: [.008, .008, .014], livery: [.02, .03, .30], anod: [.05, .07, .5], screenTint: .30, innerTint: .45, dashRefl: 1, phone: false, glove: glove([.022, .021, .021], [.05, .05, .055], [.02, .02, .021]),
    shake: 0.28, mix: { punch: 0.9, vol: 1.42, midF: 180, mid: 4.5 }, dsp: { reel: 1.05, av: 6.0, cr: 12.4, prim: .56, spread: .025, coll: .75, can: .48, pack: .75, soak: .76, bright: .85, ex: .85, in: 1.5, box: 190, noise: .8 } },
  cross: { ...S, name: 'Crossfire 1000', type: 'Crossplane four', cc: 998, hp: 200, kg: 201, idle: 1250, limit: 14500, mass: 284, gear: [0, 92, 75, 63, 55, 50, 45.5],
    PX: [1000, 3000, 5000, 7000, 9000, 10500, 12000, 13500, 14600], PY: [6, 22, 42, 66, 94, 116, 136, 146, 136], fmax: 3500,
    dash: 4, dmax: 16, theme: ['#eaf6ff', '#2f7bff', '#0c1c3c', '#ff4a3a'], paint: [.010, .040, .20], livery: [.55, .58, .62], anod: [.72, .48, .16], pops: 1.5, wheel: 1.08,
    shake: 0.45, mix: { punch: 0.6, vol: 1.32, midF: 170, mid: 4.5 }, dsp: { reel: 1.08, av: 4.6, cr: 13, fire: [0, 270, 450, 540], prim: .40, spread: .02, coll: .62, can: .34, box: 150, bright: 1.05 } },
  v4: { ...S, name: 'Vendetta V4', type: '90° V4, twin pulse', cc: 1103, hp: 214, kg: 195, idle: 1550, limit: 14500, mass: 280, gear: [0, 97, 77, 64, 55.5, 49.5, 45],
    PX: [1000, 3000, 5000, 7000, 9000, 10500, 12000, 13500, 14600], PY: [7, 24, 46, 72, 102, 126, 146, 157, 146], fmax: 3550,
    dash: 4, dmax: 16, theme: ['#ffffff', '#ff2a32', '#3a0a10', '#ffd23a'], paint: [.34, .006, .010], livery: [.62, .62, .64], anod: [.62, .012, .035], pops: 1.7, wheel: 1.1, glove: GL_RED,
    shake: 0.5, mix: { punch: 0.45, vol: 1.06 }, dsp: { reel: 1.6, av: 5.0, cr: 14, fire: [0, 90, 290, 380], grp: [0, 0, 1, 1], prim: .42, spread: .05, coll: .50, can: .26, pack: .35, soak: .88, box: 140, bright: 1.15, noise: 1.1 } },
  blower: { ...S, name: 'Typhoon S', type: 'Supercharged four', cc: 998, hp: 242, kg: 238, idle: 1200, limit: 14000, mass: 322, gear: [0, 92, 72, 59.5, 51, 45, 40.5],
    PX: [1000, 3000, 5000, 7000, 9000, 10500, 12000, 13300, 14100], PY: [7, 26, 54, 92, 128, 152, 170, 178, 164], fmax: 3950,
    dash: 4, dmax: 16, theme: ['#eafff0', '#38e070', '#0b2e18', '#ff4a3a'], boost: 1, paint: [.045, .048, .052], livery: [.05, .42, .14], anod: [.10, .55, .20], pops: 1.2, wheel: 1.12, cda: [.355, .57],
    shake: 0.34, mix: { punch: 0.6, vol: 1.45, midF: 160, mid: 5 }, dsp: { reel: 1, av: 4.8, cr: 11.2, prim: .38, spread: .015, coll: .60, can: .40, pack: .6, box: 210, bright: .95, in: .8 } },
  tempesta: { ...S, name: 'Tempesta 1200', type: '90° V-twin', cc: 1198, hp: 175, kg: 192, idle: 1250, limit: 11200, mass: 277, gear: [0, 77, 61, 51, 44.5, 40, 36.5],
    PX: [900, 2500, 4000, 5500, 7000, 8500, 9800, 10800, 11300], PY: [6, 24, 42, 64, 86, 108, 124, 127, 112], fmax: 3500,
    dash: 5, dmax: 13, theme: ['#ffdf9a', '#ff9a2a', '#2c1804', '#ff3a2a'], paint: [.42, .008, .010], livery: [.58, .54, .42], anod: [.72, .48, .16], pops: 1.8, wheel: 1.12, screenTint: .55, innerTint: .7, glove: GL_RED, phone: false,
    shake: 0.75, mix: { punch: 0.4, vol: 1.42 }, dsp: { reel: 1.25, av: 4.2, cr: 12.8, fire: [0, 270], prim: .72, spread: .12, coll: .45, can: .32, pack: .30, soak: .88, tail: .08, box: 120, bright: 1.1, jit: .05, idleJit: .16, evo: 122, evc: 396, ivo: 326 } },
  wasp: { ...S, name: 'Wasp 250', type: 'Two-stroke V-twin', cc: 249, hp: 62, kg: 131, idle: 1500, limit: 12800, mass: 214, gear: [0, 128, 99, 83, 72.5, 65, 60],
    PX: [1000, 3000, 5000, 6500, 7800, 9000, 10300, 11500, 12300, 12900], PY: [1.5, 4, 7, 11, 20, 33, 42, 45.5, 41, 24], fmax: 2350, eb: .4,
    dash: 6, dmax: 14, theme: ['#0c1016', '#ffffff', '#c8d0d6', '#e0202c'], paint: [.62, .63, .66], livery: [.02, .10, .55], anod: [.62, .012, .035], pops: 0, wheel: 1.05, screenTint: .28, innerTint: .35, dashRefl: .3, phone: false, glove: glove([.42, .42, .44], [.03, .06, .30], [.40, .40, .42]), cda: [.325, .50],
    shake: 0.5, mix: { vol: 1 }, dsp: { reel: 1.95, two: 1, av: 8, cr: 7.5, fire: [0, 90], evo: 88, evc: 272, ivo: 117, ivc: 243, vx: .85, vi: .55, grp: [0, 1], prim: .34, spread: .02, wide: 3.6, coll: .42, can: .22, pack: .25, soak: .90, tail: .20, run: .12, box: 260, jit: .09, idleJit: .30, bright: 1.3, pops: 0, whine: 18, mech: 1.5 } },
  mantis: { ...N, name: 'Mantis 800', type: 'Triple', cc: 798, hp: 140, kg: 175, idle: 1300, limit: 12800, mass: 262, gear: [0, 116, 88, 71.5, 61, 54, 49.5],
    PX: [1000, 3000, 5000, 7000, 8500, 10000, 11500, 12500, 12900], PY: [4, 17, 34, 53, 68, 84, 98, 100, 90], fmax: 3150,
    dash: 2, dmax: 15, paint: [.42, .004, .035], accent: [.62, .012, .035], livery: [.55, .57, .6], pops: 1.2, wheel: 1.12,
    shake: 0.4, mix: { punch: 0.4, vol: 0.8, midF: 180, mid: 3 }, dsp: { reel: 1.5, av: 3.8, cr: 13, fire: [0, 240, 480], prim: .44, spread: .03, coll: .42, can: .30, pack: .45, box: 170, in: 1.35 } },
  drift: { ...N, name: 'Drift 700', type: '270° parallel twin', cc: 689, hp: 73, kg: 184, idle: 1200, limit: 10200, mass: 266, gear: [0, 104, 73, 57, 47.5, 41.5, 37.5],
    PX: [900, 2500, 4000, 5500, 7000, 8300, 9300, 10300], PY: [3, 13, 24, 36, 46, 52, 53, 46], fmax: 2750,
    dash: 5, dmax: 12, theme: ['#eaf4ff', '#41c8ff', '#0b2634', '#ff4a3a'], paint: [.018, .10, .12], accent: [.05, .05, .055], livery: [.05, .5, .6], pops: .8, wheel: 1.05, phone: true, glove: glove([.025, .06, .07], [.02, .02, .022], [.02, .024, .03], 8),
    shake: 0.5, mix: { punch: 0.25, vol: 1.28 }, dsp: { reel: 1.35, av: 3.4, cr: 11.5, fire: [0, 270], prim: .55, spread: .04, coll: .60, can: .40, pack: .7, soak: .78, box: 150, jit: .04, idleJit: .12, bright: .85 } },
  gnat: { ...N, kind: 'moto', name: 'Gnat 450', type: 'Single, supermoto', cc: 449, hp: 55, kg: 112, idle: 1700, limit: 11200, mass: 197, gear: [0, 152, 116, 92, 77, 67.5],
    PX: [1200, 3000, 4500, 6000, 7500, 9000, 10200, 11300], PY: [3, 9, 17, 25, 32, 37.5, 38, 31], fmax: 2150, eb: 1.25,
    dash: 7, dmax: 12, theme: ['#0d1410', '#b9c8a8', '#7f8f72', '#0d1410'], paint: [.60, .20, .004], accent: [.10, .10, .11], livery: [.02, .02, .025], pops: 1.3, wheel: 1.3, glove: glove([.55, .20, .01], [.02, .02, .022], [.45, .45, .46], 8), cda: [.52, .62],
    shake: 0.85, mix: { punch: 0.4, vol: 1.12 }, dsp: { reel: 1.7, av: 2.9, cr: 13, fire: [0], prim: .62, coll: .40, can: .34, pack: .30, soak: .88, wide: 1.25, box: 135, boxQ: 1.2, jit: .055, idleJit: .18, bright: 1.1, mech: 1.7, noise: 1.15 } },
  baron: { ...N, kind: 'cruiser', name: 'Baron 1900', type: '45° V-twin cruiser', cc: 1868, hp: 93, kg: 328, idle: 820, limit: 5600, mass: 415, gear: [0, 68, 46, 34.5, 28, 23.8, 20.5],
    PX: [600, 1500, 2300, 3000, 3800, 4600, 5200, 5700], PY: [7, 22, 36, 47, 57, 63, 63, 52], fmax: 4300, eb: 1.2, lean: .62, brake: .78,
    dash: 3, dmax: 7, theme: ['#f4ecd8', '#0b0b0c', '#3a3630', '#d02a1c'], paint: [.05, .006, .012], accent: [.75, .76, .78], livery: [.6, .45, .18], pops: 1.4, wheel: .30, glove: glove([.10, .055, .025], [.07, .04, .02], [.016, .016, .018]), cda: [.62, .70],
    shake: 1.0, mix: { punch: 0.25, vol: 1.08 }, dsp: { reel: 1.6, av: 1.75, cr: 10.5, fire: [0, 315], grp: [0, 1], evo: 132, evc: 378, ivo: 350, ivc: 578, prim: .62, spread: .22, wide: 1.2, coll: .70, can: .42, pack: .30, soak: .84, tail: .12, run: .30, box: 95, jit: .06, idleJit: .28, bright: .9, mech: 1.6, whine: 11, body: 1.3, lope: 1.6, pops: 1 } },
};
for (const k in G.BIKES) { const b = G.BIKES[k]; b.id = k; b.top = b.gear.length - 1; b.k = b.limit / 16200; b.up ||= [0, .944, .938, .932, .92, .91].map(v => v * b.limit); }
}
