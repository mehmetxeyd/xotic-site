'use strict';
// The garage. Every bike carries its own engine layout (firing angles over 720 degrees of crank), exhaust response,
// gearing, power curve, weight, drag, instruments and colours. Sound, physics, dash and cockpit are all built from this.
{
const GL_BLK = { main: [.022, .022, .025], palm: [.012, .012, .013], armor: [.03, .03, .034], cuff: [.02, .02, .023], sleeve: [.018, .018, .021], sleeveT: 2 };
const glove = (main, armor, sleeve, t = 2) => ({ main, palm: [.014, .014, .015], armor, cuff: main.map(v => v * .7), sleeve, sleeveT: t });
const GL_RED = { main: [.60, .012, .018], palm: [.02, .02, .022], armor: [.018, .018, .02], cuff: [.40, .010, .014], sleeve: [.014, .014, .017], sleeveT: 8 };
const S = { kind: 'sport', screenTint: .90, innerTint: .93, dashRefl: .012, phone: true, glove: GL_BLK, eb: 1, wheel: 1, pops: 1, fmax: 3300, cda: [.362, .56] };
const N = { kind: 'naked', screenTint: .3, innerTint: .3, dashRefl: 0, phone: false, glove: GL_RED, eb: 1, wheel: 1, pops: 1, fmax: 3000, cda: [.44, .60] };
// eng.fire: firing angles; hdr: extra pipe length per cylinder in ms; res: exhaust and airbox formants [Hz, octaves, level]
G.BIKES = {
  six: { ...S, name: 'Ice 600', type: 'Inline four', cc: 599, hp: 129, kg: 190, idle: 1350, limit: 16200, mass: 272, gear: [0, 130, 101, 82, 71, 63, 58], up: [0, 15300, 15200, 15100, 14900, 14750],
    PX: [1000, 3000, 5000, 7000, 8500, 10000, 11500, 13000, 14500, 15500, 16300], PY: [3, 11, 22, 38, 52, 68, 84, 96, 96, 94, 82],
    dash: 0, dmax: 18, paint: [.008, .009, .012], livery: [.012, .12, .42], anod: [.03, .16, .5], eng: { measured: 1 } },
  midnight: { ...S, name: 'Midnight 600', type: 'Inline four, analogue', cc: 599, hp: 127, kg: 189, idle: 1300, limit: 16500, mass: 272, gear: [0, 133, 103, 85, 74, 66, 60],
    PX: [1000, 3000, 5000, 7000, 8500, 10000, 11500, 13000, 14500, 15800, 16600], PY: [3, 10, 20, 35, 50, 66, 82, 93, 95, 92, 80],
    dash: 1, dmax: 18, paint: [.008, .008, .014], livery: [.02, .03, .30], anod: [.05, .07, .5], screenTint: .30, innerTint: .45, dashRefl: 1, phone: false, glove: glove([.022, .021, .021], [.05, .05, .055], [.02, .02, .021]),
    eng: { measured: 1, eq: [185, 5, 480, 3.5, 2600, -3], drive: .82, rasp: .7 } },
  cross: { ...S, name: 'Crossfire 1000', type: 'Crossplane four', cc: 998, hp: 200, kg: 201, idle: 1250, limit: 14500, mass: 284, gear: [0, 92, 75, 63, 55, 50, 45.5],
    PX: [1000, 3000, 5000, 7000, 9000, 10500, 12000, 13500, 14600], PY: [6, 22, 42, 66, 94, 116, 136, 146, 136], fmax: 3500,
    dash: 4, dmax: 16, theme: ['#eaf6ff', '#2f7bff', '#0c1c3c', '#ff4a3a'], paint: [.010, .040, .20], livery: [.55, .58, .62], anod: [.72, .48, .16], pops: 1.5, wheel: 1.08,
    eng: { fire: [0, 270, 450, 540], gain: [1, .93, 1.05, .97], hdr: [0, .25, .12, .35], res: [[95, .5, .75], [185, .4, 1.15], [360, .4, 1.0], [760, .45, .62], [1650, .5, .40], [3600, .6, .20]], jit: .075, eq: [130, 3, 620, 1.5, 2300, 5], rasp: 1.15, drive: 1.1 } },
  v4: { ...S, name: 'Vendetta V4', type: '90° V4, twin pulse', cc: 1103, hp: 214, kg: 195, idle: 1400, limit: 14500, mass: 280, gear: [0, 97, 77, 64, 55.5, 49.5, 45],
    PX: [1000, 3000, 5000, 7000, 9000, 10500, 12000, 13500, 14600], PY: [7, 24, 46, 72, 102, 126, 146, 157, 146], fmax: 3550,
    dash: 4, dmax: 16, theme: ['#ffffff', '#ff2a32', '#3a0a10', '#ffd23a'], paint: [.34, .006, .010], livery: [.62, .62, .64], anod: [.62, .012, .035], pops: 1.7, wheel: 1.1, glove: GL_RED,
    eng: { fire: [0, 90, 290, 380], gain: [1, .96, 1.03, .95], hdr: [0, .4, .1, .5], res: [[75, .45, 1.0], [150, .4, 1.2], [300, .4, .95], [640, .4, .75], [1350, .5, .38], [3000, .6, .22]], jit: .07, eq: [105, 4, 520, 2, 2500, 5], rasp: 1.3, drive: 1.2 } },
  blower: { ...S, name: 'Typhoon S', type: 'Supercharged four', cc: 998, hp: 242, kg: 238, idle: 1200, limit: 14000, mass: 322, gear: [0, 92, 72, 59.5, 51, 45, 40.5],
    PX: [1000, 3000, 5000, 7000, 9000, 10500, 12000, 13300, 14100], PY: [7, 26, 54, 92, 128, 152, 170, 178, 164], fmax: 3950,
    dash: 4, dmax: 16, theme: ['#eafff0', '#38e070', '#0b2e18', '#ff4a3a'], boost: 1, paint: [.045, .048, .052], livery: [.05, .42, .14], anod: [.10, .55, .20], pops: 1.2, wheel: 1.12, cda: [.355, .57],
    eng: { fire: [0, 180, 360, 540], gain: [1, .95, 1.04, .97], hdr: [0, .06, .03, .09], res: [[110, .5, .8], [240, .4, 1.1], [460, .35, 1.1], [900, .4, .6], [2100, .5, .42], [4300, .5, .22]], jit: .05, eq: [140, 3, 560, 0, 2300, 5], rasp: 1, drive: 1.05, blower: 1 } },
  tempesta: { ...S, name: 'Tempesta 1200', type: '90° V-twin', cc: 1198, hp: 175, kg: 192, idle: 1250, limit: 11200, mass: 277, gear: [0, 77, 61, 51, 44.5, 40, 36.5],
    PX: [900, 2500, 4000, 5500, 7000, 8500, 9800, 10800, 11300], PY: [6, 24, 42, 64, 86, 108, 124, 127, 112], fmax: 3500,
    dash: 5, dmax: 13, theme: ['#ffdf9a', '#ff9a2a', '#2c1804', '#ff3a2a'], paint: [.42, .008, .010], livery: [.58, .54, .42], anod: [.72, .48, .16], pops: 1.8, wheel: 1.12, screenTint: .55, innerTint: .7, glove: GL_RED, phone: false,
    eng: { fire: [0, 270], gain: [1, .94], hdr: [0, .7], res: [[62, .5, 1.1], [125, .42, 1.25], [255, .4, 1.0], [540, .45, .72], [1200, .5, .40], [2800, .6, .22]], jit: .10, eq: [90, 5, 430, 2, 2400, 4], rasp: 1.5, drive: 1.3 } },
  wasp: { ...S, name: 'Wasp 250', type: 'Two-stroke V-twin', cc: 249, hp: 62, kg: 131, idle: 1500, limit: 12800, mass: 214, gear: [0, 128, 99, 83, 72.5, 65, 60],
    PX: [1000, 3000, 5000, 6500, 7800, 9000, 10300, 11500, 12300, 12900], PY: [1.5, 4, 7, 11, 20, 33, 42, 45.5, 41, 24], fmax: 2350, eb: .4,
    dash: 6, dmax: 14, theme: ['#0c1016', '#ffffff', '#c8d0d6', '#e0202c'], paint: [.62, .63, .66], livery: [.02, .10, .55], anod: [.62, .012, .035], pops: 0, wheel: 1.05, screenTint: .28, innerTint: .35, dashRefl: .3, phone: false, glove: glove([.42, .42, .44], [.03, .06, .30], [.40, .40, .42]), cda: [.325, .50],
    eng: { fire: [0, 90, 360, 450], gain: [1, .9, .96, .92], hdr: [0, .2, .05, .25], res: [[210, .45, .5], [470, .35, .95], [980, .4, 1.2], [2100, .45, .95], [4300, .5, .5], [7200, .5, .22]], jit: .11, idleJit: .42, eq: [170, -2, 900, 2.5, 3200, 2.5], rasp: 1.1, drive: 1.05, two: 1 } },
  mantis: { ...N, name: 'Mantis 800', type: 'Triple', cc: 798, hp: 140, kg: 175, idle: 1300, limit: 12800, mass: 262, gear: [0, 116, 88, 71.5, 61, 54, 49.5],
    PX: [1000, 3000, 5000, 7000, 8500, 10000, 11500, 12500, 12900], PY: [4, 17, 34, 53, 68, 84, 98, 100, 90], fmax: 3150,
    dash: 2, dmax: 15, paint: [.42, .004, .035], accent: [.62, .012, .035], livery: [.55, .57, .6], pops: 1.2, wheel: 1.12,
    eng: { fire: [0, 240, 480], gain: [1, .94, 1.04], hdr: [0, .18, .36], res: [[100, .45, .7], [215, .4, 1.1], [430, .38, 1.15], [820, .4, .85], [1700, .45, .5], [3700, .5, .24]], jit: .06, eq: [130, 2, 780, 2.5, 2400, 5], rasp: 1.05, drive: 1.05 } },
  drift: { ...N, name: 'Drift 700', type: '270° parallel twin', cc: 689, hp: 73, kg: 184, idle: 1200, limit: 10200, mass: 266, gear: [0, 104, 73, 57, 47.5, 41.5, 37.5],
    PX: [900, 2500, 4000, 5500, 7000, 8300, 9300, 10300], PY: [3, 13, 24, 36, 46, 52, 53, 46], fmax: 2750,
    dash: 5, dmax: 12, theme: ['#eaf4ff', '#41c8ff', '#0b2634', '#ff4a3a'], paint: [.018, .10, .12], accent: [.05, .05, .055], livery: [.05, .5, .6], pops: .8, wheel: 1.05, phone: true, glove: glove([.025, .06, .07], [.02, .02, .022], [.02, .024, .03], 8),
    eng: { fire: [0, 270], gain: [1, .97], hdr: [0, .15], res: [[88, .45, .85], [180, .4, 1.2], [380, .4, .9], [800, .45, .5], [1900, .5, .25], [3900, .5, .10]], jit: .06, eq: [140, 3, 500, -1, 2400, -1], rasp: .7, drive: .8 } },
  gnat: { ...N, kind: 'moto', name: 'Gnat 450', type: 'Single, supermoto', cc: 449, hp: 55, kg: 112, idle: 1700, limit: 11200, mass: 197, gear: [0, 152, 116, 92, 77, 67.5],
    PX: [1200, 3000, 4500, 6000, 7500, 9000, 10200, 11300], PY: [3, 9, 17, 25, 32, 37.5, 38, 31], fmax: 2150, eb: 1.25,
    dash: 7, dmax: 12, theme: ['#0d1410', '#b9c8a8', '#7f8f72', '#0d1410'], paint: [.60, .20, .004], accent: [.10, .10, .11], livery: [.02, .02, .025], pops: 1.3, wheel: 1.3, glove: glove([.55, .20, .01], [.02, .02, .022], [.45, .45, .46], 8), cda: [.52, .62],
    eng: { fire: [0], gain: [1], hdr: [0], res: [[92, .45, 1.0], [190, .4, 1.2], [410, .4, 1.1], [900, .45, .9], [2100, .5, .55], [4600, .5, .24]], jit: .12, eq: [120, 3, 700, 1.5, 2400, 5], rasp: 1.5, drive: 1.35, vol: 1.12 } },
  baron: { ...N, kind: 'cruiser', name: 'Baron 1900', type: '45° V-twin cruiser', cc: 1868, hp: 93, kg: 328, idle: 820, limit: 5600, mass: 415, gear: [0, 68, 46, 34.5, 28, 23.8, 20.5],
    PX: [600, 1500, 2300, 3000, 3800, 4600, 5200, 5700], PY: [7, 22, 36, 47, 57, 63, 63, 52], fmax: 4300, eb: 1.2, lean: .62, brake: .78,
    dash: 3, dmax: 7, theme: ['#f4ecd8', '#0b0b0c', '#3a3630', '#d02a1c'], paint: [.05, .006, .012], accent: [.75, .76, .78], livery: [.6, .45, .18], pops: 1.4, wheel: .30, glove: glove([.10, .055, .025], [.07, .04, .02], [.016, .016, .018]), cda: [.62, .70],
    eng: { fire: [0, 315], gain: [1, .90], hdr: [0, 1.1], res: [[46, .5, 1.2], [92, .45, 1.35], [185, .42, 1.1], [400, .45, .95], [950, .5, .62], [2300, .6, .34]], jit: .13, idleJit: .30, eq: [78, 5, 330, 2, 2200, 3], rasp: 1.7, drive: 1.35 } },
  volt: { ...N, name: 'Volt E1', type: 'Electric', cc: 0, hp: 190, kg: 236, idle: 0, limit: 19000, mass: 318, gear: [0, 71],
    PX: [0, 500, 3000, 7000, 9500, 14000, 19100], PY: [3, 12, 62, 128, 142, 142, 122], fmax: 4100, eb: 1.5,
    dash: 4, dmax: 20, theme: ['#eaffff', '#22e6e0', '#06302f', '#ffb03a'], electric: 1, paint: [.55, .57, .60], accent: [.02, .45, .50], livery: [.02, .6, .65], pops: 0, wheel: 1.0, phone: true, glove: glove([.02, .02, .024], [.02, .40, .42], [.03, .03, .034], 8), cda: [.40, .58],
    eng: { electric: 1, eq: [150, 0, 700, 0, 2400, 1], drive: .55, rasp: .12, jit: .012 } },
};
for (const k in G.BIKES) { const b = G.BIKES[k]; b.id = k; b.top = b.gear.length - 1; b.k = b.limit / 16200; b.up ||= [0, .944, .938, .932, .92, .91].map(v => v * b.limit); }
}
