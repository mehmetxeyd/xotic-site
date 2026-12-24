// The glittering water. The footer of every page uses it (at the end of this file), and so does the
// page where you can play with it (games/puddle/puddle.js).
// A small WebGL layer: caustic light, fine glitter that only shows where the wave lines are, a slow
// sway, a word on the bottom, and a camera lens that follows the mouse (or a finger). The lens has a
// thin 18–55mm ring, and its middle is clear glass: it bends the letters a little at the edge but
// doesn't magnify.
(function () {
  'use strict';

  // the ring, as parts of the lens's outer radius, from the glass out: a step down to the glass, the
  // printed front ring, a dark line, and the rubber grip
  var GLASS = 0.73, STEP = 0.76, FACE = 0.875, LINE = 0.89, PAD = 3;
  function f(v) { return v.toFixed(3); }

  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';
  var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform sampler2D uText;',
    'uniform sampler2D uRing;',
    'uniform vec4 uRect;',      // where the word lies: x, y, width, height (CSS px)
    'uniform vec2 uSize;',      // CSS px
    'uniform float uScale;',    // device px per CSS px
    'uniform float uTime;',
    'uniform vec4 uInk;',       // the letters' outlines, and how strong they are
    'uniform vec4 uLine;',      // the lines of light on the bottom, and how strong they are
    'uniform vec4 uGlow;',      // the same light inside the letters
    'uniform vec4 uFlake;',     // glitter: a flake's own colour
    'uniform vec4 uTone;',      // the other end of the colours flakes can have
    'uniform vec4 uFlash;',     // and the moment one catches the light
    'uniform vec3 uGrain;',     // size of the flakes (CSS px), how many (0..1), how long one shows
    'uniform vec4 uCut;',       // how crisp a flake is, how much of it flashes, 1: only the pale ones flash, how thin the lines are
    'uniform float uFlare;',    // now and then a flake flares, with four little rays
    'uniform float uDark;',
    'uniform vec4 uLens;',      // centre x, y (CSS px), outer radius, how much it shows (0..1)
    'uniform vec3 uTurn;',      // cos, sin of the ring\'s turn; ring texture scale
    'uniform vec2 uSlosh;',     // the liquid in the glass lags behind when the lens moves
    '#ifdef POOL',
    'uniform sampler2D uWave;', // the ripples: slope x, slope y, and how much the surface bulges
    'uniform sampler2D uPic;',  // emoji in the word, in their own colours
    'uniform vec3 uBase;',      // the water, and the water where it is deep
    'uniform vec3 uDeep;',
    'uniform vec3 uShine;',     // the side of a ripple that faces the lamp, and the other side
    'uniform vec3 uShade;',
    'uniform float uBend;',     // how far a ripple bends what lies below it (CSS px)
    'uniform float uPetrol;',   // the light in the colours of petrol on a puddle
    '#endif',

    'float hash(vec2 p){p=fract(p*vec2(234.34,435.345));p+=dot(p,p+34.23);return fract(p.x*p.y);}',
    // caustic light: where two swaying wave fields cross zero the light gathers in thin lines
    'float caustic(vec2 p,float t){',
    '  vec2 q=p;',
    '  q+=0.55*vec2(sin(q.y*1.3+t*0.7),sin(q.x*1.1-t*0.6));',
    '  float a=sin(q.x*1.7+t)+sin(q.y*1.9-t*0.8);',
    '  q=mat2(0.8,-0.6,0.6,0.8)*p*1.35;',
    '  q+=0.5*vec2(sin(q.y*1.7-t*0.5),sin(q.x*1.5+t*0.9));',
    '  float b=sin(q.x*2.1-t*1.1)+sin(q.y*1.6+t*0.6);',
    '  return pow(clamp(1.0-abs(a+b)*0.25,0.0,1.0),7.0);',
    '}',
    'vec3 film(float x){return 0.5+0.5*cos(6.2832*(x+vec3(0.0,0.33,0.67)));}',
    'vec4 over(vec4 d,vec3 c,float a){return vec4(c*a+d.rgb*(1.0-a),a+d.a*(1.0-a));}',
    // a thin ring of light at radius r0 (in glass radii), only around the angle `dir`
    'float arc(float rho,vec2 n,float r0,vec2 dir,float wid){',
    '  return exp(-pow((rho-r0)/wid,2.0))*pow(max(0.0,dot(n,dir)),2.0);',
    '}',

    'void main(){',
    '  vec2 px=vec2(gl_FragCoord.x,uSize.y*uScale-gl_FragCoord.y)/uScale;',
    '  float t=uTime;',
    '  vec2 key=normalize(vec2(-0.55,-0.85));',      // where the lamp is
    // everything under the surface sways a little
    '  vec2 sway=vec2(sin(px.y*0.021+t*1.05)+0.6*sin(px.x*0.013-t*0.8),cos(px.x*0.017+t*0.9)+0.5*sin(px.y*0.011+t*0.6))*1.8;',
    '  vec2 sp=px+sway;',
    '#ifdef POOL',
    '  vec3 wave=(texture2D(uWave,px/uSize).xyz-0.50196)*2.0;',
    '  sp+=wave.xy*uBend;',
    '#endif',
    // the lens
    '  float on=uLens.w;',
    '  float R=uLens.z, rg=R*' + f(GLASS) + ';',
    '  vec2 lp=px-uLens.xy;',
    '  float dist=length(lp);',
    '  vec2 n=dist>0.001?lp/dist:vec2(0.0);',
    '  float d=dist-rg;',
    '  float glass=0.0, deep=0.0, bend=0.0;',
    '  if(on>0.001&&dist<R+2.0){',
    '    glass=(1.0-smoothstep(-1.0,0.5,d))*on;',
    '    deep=clamp(-d/rg,0.0,1.0);',
    '    bend=pow(1.0-deep,3.0);',
    // liquid glass: only the edge bends the light (no magnifying), and the liquid sloshes a little
    '    vec2 wob=vec2(sin(dist*0.22-t*2.6),cos(dist*0.19+t*2.1))*0.6;',
    '    sp+=(-n*bend*rg*0.34+uSlosh*(0.4+0.6*deep)+wob)*glass;',
    '  }',
    '  vec2 uv=(sp-uRect.xy)/uRect.zw;',
    '  vec4 tx=texture2D(uText,uv);',
    '  if(glass>0.01&&bend>0.05){',      // a touch of blur near the rim
    '    vec2 o=vec2(n.y,-n.x)*2.2*bend/uRect.zw;',
    '    vec2 o2=n*2.2*bend/uRect.zw;',
    '    tx=(tx*2.0+texture2D(uText,uv+o)+texture2D(uText,uv-o)+texture2D(uText,uv+o2)+texture2D(uText,uv-o2))/6.0;',
    '  }',
    '  float light=caustic(sp/120.0,t*0.55)*0.75+caustic(sp/64.0+3.7,t*0.8)*0.35;',
    '#ifdef POOL',
    // the crest of a ripple gathers the light like a lens, the trough beside it loses some
    '  light=max(0.0,light+wave.z*(wave.z>0.0?1.1:0.5));',
    '  vec2 m=(px-uSize*0.5)/max(uSize.x,uSize.y);',
    '  float deep2=smoothstep(0.08,0.72,length(m))+0.16*sin(px.x*0.0031+t*0.11+1.3*sin(px.y*0.0043-t*0.07));',
    '  vec3 body=mix(uBase,uDeep,clamp(deep2,0.0,1.0));',
    '  float side=dot(wave.xy,key);',                // one side of a ripple faces the lamp
    '  body=mix(mix(body,uShine,clamp(side,0.0,1.0)*0.3),uShade,clamp(-side,0.0,1.0));',
    '  vec4 col=vec4(body,1.0);',
    '  float surface=1.0;',
    '#else',
    '  vec4 col=vec4(0.0);',
    '  float surface=1.0-(px.y/uSize.y)*0.45;',
    '#endif',
    '  vec3 lineCol=uLine.rgb, glowCol=uGlow.rgb;',
    '#ifdef POOL',
    '  if(uPetrol>0.5){',                            // a thin film: its colour changes with its thickness
    '    vec3 hue=film(light*0.7+sp.x*0.0017+sp.y*0.0012+0.25*sin(sp.y*0.006+t*0.13)+t*0.02);',
    '    lineCol=mix(hue*0.62,mix(lineCol,hue,0.75),uDark);',
    '    glowCol=mix(hue*0.72,mix(glowCol,hue,0.6),uDark);',
    '  }',
    '#endif',
    '  col=over(col,lineCol,clamp(light*mix(1.0,light,uCut.w)*surface*uLine.a,0.0,1.0));',
    // the letters lie on the bottom: faint bodies that catch the light, and their outlines
    '  col=over(col,uInk.rgb,tx.g*(0.03+0.02*uDark));',
    '#ifdef POOL',
    '  vec4 pic=texture2D(uPic,uv);',
    '  if(pic.a>0.01)col=over(col,pic.rgb/pic.a*(0.82+0.3*light),pic.a*0.92);',
    '#endif',
    '  col=over(col,glowCol,clamp(tx.g*light*uGlow.a,0.0,1.0));',
    '  col=over(col,uInk.rgb,tx.r*uInk.a);',
    // glitter: fine flakes, and only on the wave lines, so it twinkles where the light gathers. A flake
    // slowly turns: first you see its own colour, then for a moment it catches the light
    '  float lines=smoothstep(0.34,0.85,light);',
    '#ifdef POOL',
    '  lines=max(lines,smoothstep(0.14,0.6,side));',      // and on the side of a ripple that faces the lamp
    '#endif',
    '  if(lines>0.0){',
    '    vec2 g=sp/uGrain.x;',
    '    vec2 gc=floor(g);',
    '    float hs=hash(gc);',
    '    if(hs>1.0-uGrain.y){',
    '      vec2 at=vec2(hash(gc+7.13),hash(gc+3.71))*0.5+0.25;',
    '      float dd=length(fract(g)-at);',
    '      float turn=t*(1.8+hs*5.0)+hs*61.0;',
    '#ifdef POOL',
    '      turn+=dot(wave.xy,vec2(at.x-0.5,at.y-0.5))*50.0;',      // a ripple tips the flakes
    '#endif',
    '      float s=0.5+0.5*sin(turn);',
    '      float tone=fract(hs*173.0);',
    '      vec4 own=mix(uFlake,uTone,tone);',
    '#ifdef POOL',
    '      if(uPetrol>0.5){',
    '        vec3 hue=film(fract(hs*311.0));',
    '        own.rgb=mix(tone<0.5?hue*0.55:own.rgb,mix(hue,vec3(1.0),0.3),uDark);',
    '      }',
    '#endif',
    '      col=over(col,own.rgb,clamp((1.0-smoothstep(uCut.x,0.42,dd))*pow(s,uGrain.z)*lines,0.0,1.0)*own.a);',
    '      col=over(col,uFlash.rgb,clamp((1.0-smoothstep(uCut.y-0.14,uCut.y,dd))*pow(s,5.0)*lines,0.0,1.0)*uFlash.a*mix(1.0,smoothstep(0.35,0.6,tone),uCut.z));',
    '    }',
    '    if(uFlare>0.0){',
    '      g=sp/uGrain.x/16.0;',
    '      gc=floor(g);',
    '      hs=hash(gc+1.7);',
    '      float s=pow(0.5+0.5*sin(t*(0.7+hs*1.1)+hs*97.0),30.0)*lines;',
    '      if(s>0.02){',
    '        vec2 ray=abs(fract(g)-0.4-0.2*vec2(hash(gc+2.9),hash(gc+5.3)))*16.0;',      // in flakes
    '        float star=exp(-ray.x*0.75-ray.y*4.5)+exp(-ray.y*0.75-ray.x*4.5);',
    '        col=over(col,uFlake.rgb,clamp(star*1.5*s,0.0,1.0)*uFlake.a*uFlare);',
    '        col=over(col,uFlash.rgb,clamp((star*1.7-0.55)*s,0.0,1.0)*uFlash.a*uFlare);',
    '      }',
    '    }',
    '  }',
    '  if(on>0.001&&dist<R*1.5){',
    // the lens's shadow on the bottom: the ring blocks the light, the glass lets it through
    '    vec2 sc=lp-vec2(R*0.07,R*0.16);',
    '    float sd=length(sc), sb=R*0.12;',
    '    float shadow=(1.0-smoothstep(R-sb,R+sb,sd))*smoothstep(rg-sb,rg+sb,sd);',
    '    shadow+=(1.0-smoothstep(rg-sb,rg+sb,sd))*0.12;',
    '    col=over(col,vec3(0.06,0.03,0.01),shadow*(0.16+0.1*uDark)*on*(1.0-glass));',
    // the glass: clear, a faint body that brightens where it bends, and the inner wall's shadow
    '    float rho=dist/rg;',
    '    col=over(col,vec3(1.0),glass*(0.025+0.06*bend)*(1.0-0.4*uDark));',
    '    col=over(col,vec3(0.05,0.03,0.02),glass*smoothstep(0.86,1.0,rho)*0.2);',
    // reflections of the elements inside, in lens-coating colours, and the window it faces
    '    col=over(col,vec3(0.72,0.55,1.0),glass*arc(rho,n,0.8,key,0.022)*0.45);',
    '    col=over(col,vec3(0.55,0.95,0.7),glass*arc(rho,n,0.56,-key,0.02)*0.32);',
    '    col=over(col,vec3(1.0,0.78,0.45),glass*arc(rho,n,0.34,normalize(vec2(0.9,-0.4)),0.018)*0.35);',
    '    float cres=smoothstep(0.6,0.7,rho)*(1.0-smoothstep(0.84,0.93,rho))*pow(max(0.0,dot(n,key)),3.0);',
    '    col=over(col,vec3(1.0),glass*cres*(0.26-0.06*uDark));',
    '    float spot=1.0-smoothstep(0.02,0.1,length(lp/rg-vec2(-0.36,-0.42)));',
    '    col=over(col,vec3(1.0),glass*spot*0.6);',
    '    float spot2=1.0-smoothstep(0.0,0.05,length(lp/rg-vec2(0.3,0.36)));',
    '    col=over(col,vec3(1.0,0.9,0.75),glass*spot2*0.25);',
    // the ring: printed and knurled in the texture (it turns), lit here (the light doesn\'t turn)
    '    float rr=dist/R;',
    '    if(rr>' + f(GLASS - 0.01) + '&&rr<1.03){',
    '      vec2 q=vec2(uTurn.x*lp.x+uTurn.y*lp.y,-uTurn.y*lp.x+uTurn.x*lp.y);',
    '      vec4 ring=texture2D(uRing,q*uTurn.z+0.5);',
    '      float diff=dot(n,key);',
    '      float u=clamp((rr-' + f(LINE) + ')/' + f(1 - LINE) + ',0.0,1.0);',   // across the rubber grip
    '      float grip=step(' + f(LINE) + ',rr);',
    '      float shade=1.0+grip*0.75*(2.0*u-1.0)*diff;',
    '      float gspec=grip*pow(max(0.0,(2.0*u-1.0)*diff),6.0)*0.22;',
    '      float band=smoothstep(' + f(FACE - 0.003) + ',' + f(FACE + 0.003) + ',rr)*(1.0-smoothstep(' + f(LINE - 0.003) + ',' + f(LINE + 0.003) + ',rr));',   // the dark line
    '      float cspec=band*(0.04+0.22*pow(max(0.0,diff),4.0));',
    '      float face=smoothstep(' + f(STEP - 0.005) + ',' + f(STEP + 0.005) + ',rr)*(1.0-smoothstep(' + f(FACE - 0.005) + ',' + f(FACE + 0.005) + ',rr));',      // the front ring
    '      float sheen=face*pow(abs(diff),10.0)*0.09;',
    '      float lip=exp(-pow((rr-0.99)/0.012,2.0))*max(0.0,diff)*0.55;',            // outer edge catches the light
    '      float step2=exp(-pow((rr-' + f(GLASS + 0.008) + ')/0.01,2.0))*max(0.0,-diff)*0.45;',   // inner step, lit from inside
    '      vec3 rc=ring.rgb*shade+vec3(1.0)*(gspec+sheen+lip+step2)*ring.a+vec3(0.62,0.48,0.38)*cspec*ring.a;',
    '      col=vec4(rc*on+col.rgb*(1.0-ring.a*on),ring.a*on+col.a*(1.0-ring.a*on));',
    '    }',
    '  }',
    '#ifdef POOL',
    '  col.rgb+=(hash(gl_FragCoord.xy*0.37)-0.5)/255.0;',      // no visible steps in the dark, soft parts
    '#endif',
    '  gl_FragColor=col;',
    '}'
  ].join('\n');

  // The engine. `pool` draws the whole picture (water in any colour, with ripples); without it the
  // water is see-through and lies over the page. Gives back null when the browser has no WebGL.
  function XoticWater(canvas, pool) {
    var gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: !pool, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    } catch (e) { gl = null; }
    if (!gl) return null;

    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    }
    var prog = gl.createProgram(), ended = false;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, (pool ? '#define POOL\n' : '') + FRAG));
    gl.linkProgram(prog);

    var U = {}, textures = [], scale = 1, ringR = 0, ringCanvas = document.createElement('canvas');
    function setup() {
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      for (var i = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
        var name = gl.getActiveUniform(prog, i).name;
        U[name] = gl.getUniformLocation(prog, name);
      }
      ['uText', 'uRing', 'uWave', 'uPic'].forEach(function (n, unit) {
        if (!U[n]) return;
        textures[unit] = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.uniform1i(U[n], unit);
      });
    }
    function upload(unit, src, premul) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!premul);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }

    // The graphics card compiles this in the background; asking for the result too early would
    // freeze the page while someone is scrolling towards the footer
    var parallel = gl.getExtension('KHR_parallel_shader_compile');
    var water = {
      whenReady: function (next, failed) {
        if (ended) return;
        if (parallel && !gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR)) { setTimeout(water.whenReady, 40, next, failed); return; }
        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) { setup(); next(); } else if (failed) failed();
      },
      // the size in CSS px, and how many device px to draw for each of them
      size: function (w, h, wanted) {
        canvas.width = Math.round(w * wanted); canvas.height = Math.round(h * wanted);
        scale = canvas.width / w;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(U.uSize, w, h);
        gl.uniform1f(U.uScale, scale);
        return scale;
      },
      // every value the shader knows by name, e.g. set({ uDark: [1], uInk: [r, g, b] })
      set: function (values) {
        for (var n in values) if (U[n]) gl['uniform' + values[n].length + 'fv'](U[n], values[n]);
      },
      // the word: red = outlines, green = the letters' bodies; `pic` = emoji in colour
      word: function (src, pic) { upload(0, src); if (pic && U.uPic) upload(3, pic, true); },
      waves: function (bytes, w, h) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, textures[2]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      },
      ring: function (R, dark) { ringR = R; drawRing(ringCanvas, R, scale, dark); upload(1, ringCanvas, true); },
      draw: function (seconds) {
        gl.uniform1f(U.uTime, seconds % 3600);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      end: function () {
        ended = true;
        var lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      }
    };

    // The lens follows the pointer with a little lag, and the ring turns as it rolls sideways
    var target = { x: 0, y: 0 }, l = { x: 0, y: 0, vx: 0, vy: 0, w: 0, turn: 0, sx: 0, sy: 0, svx: 0, svy: 0 };
    water.lens = {
      on: false,
      aim: function (x, y) {
        target.x = x; target.y = y;
        if (l.w < 0.05) { l.x = x; l.y = y; l.vx = l.vy = 0; }
        water.lens.on = true;
      },
      shows: function () { return water.lens.on || l.w > 0.01; },
      step: function (dt) {
        var k = 1 - Math.exp(-dt * 14), ox = l.x, oy = l.y;
        l.x += (target.x - l.x) * k; l.y += (target.y - l.y) * k;
        var kv = 1 - Math.exp(-dt * 8);
        l.vx += ((l.x - ox) / dt - l.vx) * kv; l.vy += ((l.y - oy) / dt - l.vy) * kv;
        l.w += ((water.lens.on ? 1 : 0) - l.w) * (1 - Math.exp(-dt * 7));
        var R = ringR * (0.86 + 0.14 * l.w);
        l.turn += (l.x - ox) / R * 0.3;
        // the liquid: a soft spring pulled the other way when the lens moves
        var tx = Math.max(-1, Math.min(1, -l.vx / 1600)) * R * 0.08, ty = Math.max(-1, Math.min(1, -l.vy / 1600)) * R * 0.08;
        l.svx += (-(l.sx - tx) * 190 - l.svx * 9) * dt; l.svy += (-(l.sy - ty) * 190 - l.svy * 9) * dt;
        l.sx += l.svx * dt; l.sy += l.svy * dt;
        gl.uniform4f(U.uLens, l.x, l.y, R, l.w < 0.002 ? 0 : l.w);
        gl.uniform3f(U.uTurn, Math.cos(l.turn), Math.sin(l.turn), ringR / R / ((ringR + PAD) * 2));
        gl.uniform2f(U.uSlosh, l.sx, l.sy);
      }
    };
    return water;
  }

  // The lens ring, drawn once in 2D: rubber grip, a copper line, the front ring with its print
  function circle(c, r) { c.moveTo(r, 0); c.arc(0, 0, r, 0, Math.PI * 2); }
  function annulus(c, r0, r1, fill) { c.beginPath(); circle(c, r1); circle(c, r0); c.fillStyle = fill; c.fill('evenodd'); }
  function arcText(c, str, r, mid, size, fill) {
    c.font = '600 ' + size + 'px Archivo, Arial, sans-serif';
    try { c.fontStretch = 'expanded'; } catch (e) { /* not everywhere */ }
    var widths = [], total = 0, i;
    for (i = 0; i < str.length; i++) { widths.push(c.measureText(str[i]).width + size * 0.08); total += widths[i]; }
    var a = mid - total / r / 2;
    c.fillStyle = fill; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (i = 0; i < str.length; i++) {
      var ca = a + widths[i] / r / 2;
      c.save(); c.rotate(ca); c.translate(0, -r); c.fillText(str[i], 0, 0); c.restore();
      a += widths[i] / r;
    }
  }
  function drawRing(ringCanvas, R, scale, dark) {
    var half = R + PAD, S = Math.ceil(half * 2 * scale), k = S / (half * 2), c = ringCanvas.getContext('2d');
    ringCanvas.width = ringCanvas.height = S;
    c.setTransform(k, 0, 0, k, S / 2, S / 2);
    c.clearRect(-half, -half, half * 2, half * 2);
    var g = GLASS;
    var body = dark ? '#2B241E' : '#1C1814', face = dark ? '#211C17' : '#14110F', inner = dark ? '#16120F' : '#0B0908';
    // rubber grip, with knurling
    annulus(c, R * LINE, R, body);
    var ridges = Math.max(48, Math.round(Math.PI * 2 * R / 3.4)), seg = Math.PI * 2 / ridges;
    c.save();
    c.beginPath(); circle(c, R * 0.985); circle(c, R * (LINE + 0.012)); c.clip('evenodd');
    c.fillStyle = dark ? 'rgba(255,236,210,0.1)' : 'rgba(255,236,210,0.075)';
    for (var i = 0; i < ridges; i++) {
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, R, i * seg, i * seg + seg * 0.42); c.closePath(); c.fill();
    }
    c.restore();
    var rg = c.createRadialGradient(0, 0, R * LINE, 0, 0, R);
    rg.addColorStop(0, 'rgba(0,0,0,0.45)'); rg.addColorStop(0.22, 'rgba(0,0,0,0)'); rg.addColorStop(0.78, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,0.5)');
    annulus(c, R * LINE, R, rg);
    // a dark bronze line between the grip and the front ring
    annulus(c, R * FACE, R * (LINE + 0.002), dark ? '#4E3020' : '#3E251A');
    annulus(c, R * (LINE - 0.004), R * (LINE + 0.002), 'rgba(0,0,0,0.45)');
    // front ring, with fine turned grooves, and its print
    annulus(c, R * STEP, R * FACE, face);
    c.lineWidth = 0.5;
    for (var rr = R * (STEP + 0.012); rr < R * (FACE - 0.006); rr += 1.3) {
      c.beginPath(); circle(c, rr); c.strokeStyle = 'rgba(255,240,220,0.035)'; c.stroke();
    }
    var ts = Math.max(4.4, R * 0.074), tr = R * ((STEP + FACE) / 2), ink = 'rgba(238,230,214,0.86)';
    // angles are clockwise from the top
    arcText(c, '18–55mm', tr, 0, ts * 1.12, 'rgba(244,238,226,0.95)');
    arcText(c, '1:3.5–5.6', tr, Math.PI * 0.56, ts, ink);
    arcText(c, 'XOTIC', tr, Math.PI * 1.02, ts, ink);
    arcText(c, 'Ø58mm', tr, Math.PI * 1.46, ts, ink);
    c.save(); c.rotate(-Math.PI * 0.2);                      // the zoom index mark
    c.beginPath(); c.arc(0, -tr, Math.max(1.2, R * 0.013), 0, Math.PI * 2); c.fillStyle = '#9A5530'; c.fill();
    c.restore();
    // the step down to the glass
    annulus(c, R * (g - 0.004), R * STEP, inner);
    annulus(c, R * (STEP - 0.006), R * STEP, 'rgba(0,0,0,0.6)');
  }
  window.XoticWater = XoticWater;

  // ---- the footer: the big XOTIC under water --------------------------------------------------
  // The links stay plain HTML on top. Kept light on purpose: it only exists while someone is near the
  // footer, only draws while the footer is on screen and the tab is visible, about 30 frames a second
  // when nobody is pointing at it, and never more than ~1.3 million pixels.
  // No WebGL: the CSS outline stays. Reduced motion: one still frame, no lens.
  var footer = document.querySelector('.site-footer');
  if (!footer || !window.WebGLRenderingContext) return;
  if (document.documentElement.classList.contains('mini') || !footer.offsetHeight) return;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var MAXPX = 1300000;

  // Its colours: the page's own rust. Light mode needs its own glitter: a pale spark can't be seen on
  // paper. So the light gathers in deep copper lines there, where bright flakes stand out, and in
  // between lie dark ones. Measured, that makes the glitter as visible as in dark mode.
  var LOOK = {
    dark: { uLine: [0.816, 0.455, 0.227, 0.17], uGlow: [0.949, 0.714, 0.353, 0.22], uFlake: [0.969, 0.780, 0.478, 0.6], uTone: [0.969, 0.780, 0.478, 0.6], uFlash: [1, 0.97, 0.9, 0.85], uGrain: [2.4, 0.18, 5], uCut: [0.1, 0.16, 0, 0], uFlare: [0], uDark: [1] },
    light: { uLine: [0.66, 0.29, 0.04, 0.78], uGlow: [0.86, 0.52, 0.10, 0.55], uFlake: [0.36, 0.12, 0.01, 1], uTone: [1, 0.86, 0.52, 1], uFlash: [1, 0.99, 0.93, 1], uGrain: [3, 0.42, 1.6], uCut: [0.22, 0.42, 1, 0.7], uFlare: [1], uDark: [0] }
  };

  // Fill the footer about a screen before it comes into view, and drain it again (which gives the
  // graphics memory back) once the visitor has been away from it for a while.
  if (!('IntersectionObserver' in window)) { fill(); return; }
  var drain = null, away = 0;
  new IntersectionObserver(function (es) {
    clearTimeout(away);
    if (es[es.length - 1].isIntersecting) { if (!drain) drain = fill(); }
    else if (drain) away = setTimeout(function () { drain(); drain = null; }, 6000);
  }, { rootMargin: '900px 0px' }).observe(footer);

  function fill() {
    var canvas = document.createElement('canvas');
    canvas.className = 'water-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    var water = XoticWater(canvas);
    if (!water) return function () {};

    // everything that has to be undone when the footer is drained
    var gone = false, undo = [];
    function on(el, type, fn, opt) { el.addEventListener(type, fn, opt); undo.push(function () { el.removeEventListener(type, fn, opt); }); }
    function stop() {
      if (gone) return;
      gone = true; visible = ready = false;
      undo.forEach(function (u) { u(); });
      footer.classList.remove('is-water');
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      water.end();
    }

    var dark = false, ringR = 0;
    function colours() {
      dark = document.documentElement.getAttribute('data-theme') === 'dark';
      water.set(LOOK[dark ? 'dark' : 'light']);
      water.set({ uInk: dark ? [0.929, 0.902, 0.839, 0.38] : [0.086, 0.075, 0.059, 0.46] });
      if (ringR) water.ring(ringR, dark);
    }

    // the size, and the word drawn where the CSS one sits
    var ready = false, textCanvas = document.createElement('canvas');
    function layout() {
      var W = footer.clientWidth, H = footer.clientHeight;
      if (!W || !H) return;
      water.size(W, H, Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(MAXPX / (W * H))));
      water.set({ uRect: [0, 0, W, H] });

      var cs = getComputedStyle(footer, '::before'), fcs = getComputedStyle(footer);
      var fontPx = parseFloat(cs.fontSize) || 100;
      var lh = parseFloat(cs.lineHeight); if (!(lh > 0)) lh = fontPx * 0.82;
      var top = (parseFloat(fcs.paddingTop) || 0) + (parseFloat(cs.marginTop) || 0);
      textCanvas.width = canvas.width; textCanvas.height = canvas.height;
      var x = textCanvas.getContext('2d');
      x.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
      x.font = (cs.fontWeight || '900') + ' ' + fontPx + 'px ' + cs.fontFamily;
      try { x.letterSpacing = (-0.01 * fontPx) + 'px'; } catch (e) { /* older browsers */ }
      x.textAlign = 'center'; x.textBaseline = 'alphabetic';
      var m = x.measureText('XOTIC');
      var A = m.fontBoundingBoxAscent || fontPx * 0.92, D = m.fontBoundingBoxDescent || fontPx * 0.24;
      var base = top + (lh - (A + D)) / 2 + A;
      x.fillStyle = '#0f0'; x.fillText('XOTIC', W / 2, base);              // green: the letters' bodies
      x.globalCompositeOperation = 'lighter';
      x.strokeStyle = '#f00'; x.lineWidth = 1.5; x.strokeText('XOTIC', W / 2, base);   // red: their outlines
      water.word(textCanvas);

      ringR = Math.round(Math.max(54, Math.min(108, fontPx * 0.25)));
      water.ring(ringR, dark);
      ready = true;
    }

    var lastMove = 0;
    function aim(cx, cy, el) {
      // not over the links: they stay readable and the lens stays in the water
      if (el && el.closest && el.closest('.footer-grid')) { water.lens.on = false; return; }
      var r = canvas.getBoundingClientRect();
      water.lens.aim(cx - r.left, cy - r.top);
      lastMove = performance.now();
      wake();
    }
    if (!reduce) {
      on(footer, 'pointermove', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') aim(e.clientX, e.clientY, e.target); }, { passive: true });
      on(footer, 'pointerleave', function (e) { if (e.pointerType !== 'touch') water.lens.on = false; }, { passive: true });
      var touchOff = 0;
      var onTouch = function (e) { var t = e.touches[0]; if (t) { clearTimeout(touchOff); aim(t.clientX, t.clientY, t.target); } };
      on(footer, 'touchstart', onTouch, { passive: true });
      on(footer, 'touchmove', onTouch, { passive: true });
      on(footer, 'touchend', function () { touchOff = setTimeout(function () { water.lens.on = false; }, 700); }, { passive: true });
    }

    var t0 = performance.now();
    function draw(now) {
      if (!ready) return;
      water.draw((now - t0) / 1000);
      if (!footer.classList.contains('is-water')) footer.classList.add('is-water');   // hide the CSS outline now
    }

    // only draw when it can be seen
    var visible = false, running = false, last = 0;
    function frame(now) {
      if (!visible || document.hidden || reduce) { running = false; return; }
      var busy = water.lens.shows() || now - lastMove < 1500;
      if (!busy && last && now - last < 32) { requestAnimationFrame(frame); return; }   // ~30 fps at rest
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      water.lens.step(dt);
      draw(now);
      requestAnimationFrame(frame);
    }
    function wake() {
      if (running || !visible || document.hidden || reduce) return;
      running = true; last = 0;
      requestAnimationFrame(frame);
    }
    function still() { water.lens.step(1 / 60); draw(t0 + 4200); }       // reduced motion: one quiet frame

    function start() {
      footer.insertBefore(canvas, footer.firstChild);
      colours();
      layout();
      if (reduce) still();
      if ('IntersectionObserver' in window) {
        var seen = new IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; if (visible) wake(); }, { rootMargin: '100px' });
        seen.observe(footer);
        undo.push(function () { seen.disconnect(); });
      } else { visible = true; wake(); }
      on(document, 'visibilitychange', function () { if (!document.hidden) wake(); });
      var rt = 0;
      var relayout = function () { clearTimeout(rt); rt = setTimeout(function () { if (gone) return; layout(); if (reduce) still(); }, 150); };
      if ('ResizeObserver' in window) {
        var size = new ResizeObserver(relayout);
        size.observe(footer);
        undo.push(function () { size.disconnect(); });
      } else on(window, 'resize', relayout);
      var theme = new MutationObserver(function () { colours(); if (reduce) still(); });
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      undo.push(function () { theme.disconnect(); });
    }
    on(canvas, 'webglcontextlost', stop);

    // draw the word (and the ring's print) only once the fonts have loaded, so they match the page
    var fam = getComputedStyle(footer, '::before').fontFamily || 'sans-serif';
    var go = function () { if (!gone) try { start(); } catch (e) { stop(); } };
    water.whenReady(function () {
      if (document.fonts && document.fonts.load && window.Promise) {
        Promise.all([document.fonts.load('900 100px ' + fam), document.fonts.load('600 10px Archivo', '18–55mmØ')]).then(go, go);
      } else go();
    });
    return stop;
  }
})();
