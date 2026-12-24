// The big XOTIC in the footer, under water.
// A small WebGL layer under the footer line: caustic light in the page's own rust colours, fine
// glitter that only shows where the wave lines are, a slow sway, and a camera lens that follows the
// mouse (or a finger). The lens has a thin 18–55mm ring, and its middle is clear glass: it bends
// the letters a little at the edge but doesn't magnify. The links stay plain HTML on top.
//
// Kept light on purpose: it only exists while someone is near the footer, only draws while the footer
// is on screen and the tab is visible, about 30 frames a second when nobody is pointing at it, and
// never more than ~1.3 million pixels.
// No WebGL: the CSS outline stays. Reduced motion: one still frame, no lens.
(function () {
  'use strict';
  var footer = document.querySelector('.site-footer');
  if (!footer || !window.WebGLRenderingContext) return;
  if (document.documentElement.classList.contains('mini') || !footer.offsetHeight) return;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Fill the footer about a screen before it comes into view, and drain it again (which gives the
  // graphics memory back) once the visitor has been away from it for a while.
  if (!('IntersectionObserver' in window)) { water(); return; }
  var drain = null, away = 0;
  new IntersectionObserver(function (es) {
    clearTimeout(away);
    if (es[es.length - 1].isIntersecting) { if (!drain) drain = water(); }
    else if (drain) away = setTimeout(function () { drain(); drain = null; }, 6000);
  }, { rootMargin: '900px 0px' }).observe(footer);

  function water() {
    var canvas = document.createElement('canvas');
    canvas.className = 'water-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    var gl = null;
    try {
      gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    } catch (e) { gl = null; }
    if (!gl) return function () {};

    // everything that has to be undone when the footer is drained
    var gone = false, undo = [];
    function on(el, type, fn, opt) { el.addEventListener(type, fn, opt); undo.push(function () { el.removeEventListener(type, fn, opt); }); }
    function stop() {
      if (gone) return;
      gone = true; visible = ready = false;
      undo.forEach(function (u) { u(); });
      footer.classList.remove('is-water');
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }

    // the ring, as parts of the lens's outer radius, from the glass out: a step down to the glass, the
    // printed front ring, a dark line, and the rubber grip
    var GLASS = 0.73, STEP = 0.76, FACE = 0.875, LINE = 0.89;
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
      'uniform vec2 uSize;',      // CSS px
      'uniform float uScale;',    // device px per CSS px
      'uniform float uTime;',
      'uniform vec3 uInk;',
      'uniform vec3 uCopper;',
      'uniform vec3 uGold;',
      'uniform vec3 uGlint;',
      'uniform float uDark;',
      'uniform vec4 uLens;',      // centre x, y (CSS px), outer radius, how much it shows (0..1)
      'uniform vec3 uTurn;',      // cos, sin of the ring\'s turn; ring texture scale
      'uniform vec2 uSlosh;',     // the liquid in the glass lags behind when the lens moves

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
      'vec4 over(vec4 d,vec3 c,float a){return vec4(c*a+d.rgb*(1.0-a),a+d.a*(1.0-a));}',
      // a thin ring of light at radius r0 (in glass radii), only around the angle `dir`
      'float arc(float rho,vec2 n,float r0,vec2 dir,float wid){',
      '  return exp(-pow((rho-r0)/wid,2.0))*pow(max(0.0,dot(n,dir)),2.0);',
      '}',

      'void main(){',
      '  vec2 px=vec2(gl_FragCoord.x,uSize.y*uScale-gl_FragCoord.y)/uScale;',
      '  float t=uTime;',
      // everything under the surface sways a little
      '  vec2 sway=vec2(sin(px.y*0.021+t*1.05)+0.6*sin(px.x*0.013-t*0.8),cos(px.x*0.017+t*0.9)+0.5*sin(px.y*0.011+t*0.6))*1.8;',
      '  vec2 sp=px+sway;',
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
      '  vec2 uv=sp/uSize;',
      '  vec4 tx=texture2D(uText,uv);',
      '  if(glass>0.01&&bend>0.05){',      // a touch of blur near the rim
      '    vec2 o=vec2(n.y,-n.x)*2.2*bend/uSize;',
      '    vec2 o2=n*2.2*bend/uSize;',
      '    tx=(tx*2.0+texture2D(uText,uv+o)+texture2D(uText,uv-o)+texture2D(uText,uv+o2)+texture2D(uText,uv-o2))/6.0;',
      '  }',
      '  float light=caustic(sp/120.0,t*0.55)*0.75+caustic(sp/64.0+3.7,t*0.8)*0.35;',
      '  float surface=1.0-(px.y/uSize.y)*0.45;',
      '  vec4 col=vec4(0.0);',
      '  col=over(col,uCopper,clamp(light*surface*(0.11+0.06*uDark),0.0,1.0));',
      // the letters lie on the bottom: faint bodies that catch the light, and their outlines
      '  col=over(col,uInk,tx.g*(0.03+0.02*uDark));',
      '  col=over(col,uGold,clamp(tx.g*light*0.22,0.0,1.0));',
      '  col=over(col,uInk,tx.r*(0.46-0.08*uDark));',
      // glitter: fine sparks, and only on the wave lines, so it twinkles where the light gathers
      '  float lines=smoothstep(0.34,0.85,light);',
      '  if(lines>0.0){',
      '    vec2 g=sp/2.4;',
      '    vec2 gc=floor(g);',
      '    float hs=hash(gc);',
      '    vec2 at=vec2(hash(gc+7.13),hash(gc+3.71))*0.5+0.25;',
      '    float dd=length(fract(g)-at);',
      '    float tw=pow(0.5+0.5*sin(t*(1.8+hs*5.0)+hs*61.0),5.0)*step(0.82,hs)*lines;',
      '    col=over(col,uGlint,clamp((1.0-smoothstep(0.1,0.42,dd))*tw,0.0,1.0)*(0.5+0.1*uDark));',   // a halo
      '    col=over(col,mix(vec3(0.06,0.04,0.025),vec3(1.0,0.97,0.9),uDark),clamp((1.0-smoothstep(0.02,0.16,dd))*tw,0.0,1.0)*0.85);',  // and a point: black on light, white on dark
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
      '    vec2 key=normalize(vec2(-0.55,-0.85));',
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
      '  gl_FragColor=col;',
      '}'
    ].join('\n');

    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog);

    // the graphics card compiles this in the background; asking for the result too early would
    // freeze the page while someone is scrolling towards the footer
    var parallel = gl.getExtension('KHR_parallel_shader_compile');
    function whenCompiled(next) {
      if (gone) return;
      if (parallel && !gl.getProgramParameter(prog, parallel.COMPLETION_STATUS_KHR)) { setTimeout(whenCompiled, 40, next); return; }
      if (gl.getProgramParameter(prog, gl.LINK_STATUS)) next();
    }

    var U = {}, tex, ringTex;
    function setup() {
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      ['uText', 'uRing', 'uSize', 'uScale', 'uTime', 'uInk', 'uCopper', 'uGold', 'uGlint', 'uDark', 'uLens', 'uTurn', 'uSlosh'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
      tex = texture(0); ringTex = texture(1);
      gl.uniform1i(U.uText, 0);
      gl.uniform1i(U.uRing, 1);
    }

    function texture(unit) {
      var t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function upload(unit, t, src, premul) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!premul);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }

    // ---- colours, from the page's own tokens ----
    var probe = document.createElement('canvas').getContext('2d');
    function rgb(v, fallback) {
      probe.fillStyle = fallback; probe.fillStyle = (v || '').trim() || fallback;
      var c = probe.fillStyle, m;
      if (c.charAt(0) === '#') return [parseInt(c.substr(1, 2), 16) / 255, parseInt(c.substr(3, 2), 16) / 255, parseInt(c.substr(5, 2), 16) / 255];
      m = c.match(/[\d.]+/g) || [0, 0, 0];
      return [m[0] / 255, m[1] / 255, m[2] / 255];
    }
    var dark = false;
    function colours() {
      dark = document.documentElement.getAttribute('data-theme') === 'dark';
      var st = getComputedStyle(document.documentElement);
      gl.uniform3fv(U.uInk, rgb(st.getPropertyValue('--text'), dark ? '#EDE6D6' : '#16130F'));
      gl.uniform3fv(U.uCopper, rgb(dark ? '#D0743A' : '#9C4E1A'));
      gl.uniform3fv(U.uGold, rgb(dark ? '#F2B65A' : '#C98A2B'));
      gl.uniform3fv(U.uGlint, rgb(dark ? '#F7C77A' : '#3A2414'));
      gl.uniform1f(U.uDark, dark ? 1 : 0);
      if (ringR) drawRing();
    }

    // ---- size, and the word drawn where the CSS one sits ----
    var MAXPX = 1300000;
    var W = 0, H = 0, scale = 1, fontPx = 100, ready = false;
    var textCanvas = document.createElement('canvas'), tctx = textCanvas.getContext('2d');
    function layout() {
      W = footer.clientWidth; H = footer.clientHeight;
      if (!W || !H) return;
      scale = Math.min(window.devicePixelRatio || 1, 1.5);
      if (W * H * scale * scale > MAXPX) scale = Math.sqrt(MAXPX / (W * H));
      canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.uSize, W, H);
      gl.uniform1f(U.uScale, canvas.width / W);

      var cs = getComputedStyle(footer, '::before'), fcs = getComputedStyle(footer);
      fontPx = parseFloat(cs.fontSize) || 100;
      var lh = parseFloat(cs.lineHeight); if (!(lh > 0)) lh = fontPx * 0.82;
      var top = (parseFloat(fcs.paddingTop) || 0) + (parseFloat(cs.marginTop) || 0);
      textCanvas.width = canvas.width; textCanvas.height = canvas.height;
      var x = tctx;
      x.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      x.globalCompositeOperation = 'source-over';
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
      upload(0, tex, textCanvas, false);

      ringR = Math.round(Math.max(54, Math.min(108, fontPx * 0.25)));
      drawRing();
      ready = true;
    }

    // ---- the lens ring, drawn once in 2D: rubber grip, a copper line, the front ring with its print ----
    var ringCanvas = document.createElement('canvas'), rctx = ringCanvas.getContext('2d');
    var ringR = 0, PAD = 3;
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
    function drawRing() {
      var R = ringR, half = R + PAD, S = Math.ceil(half * 2 * scale), k = S / (half * 2), c = rctx;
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
      upload(1, ringTex, ringCanvas, true);
    }

    // ---- the lens: follows the pointer with a little lag; the ring turns as it rolls sideways ----
    var target = { x: 0, y: 0 }, lens = { x: 0, y: 0, vx: 0, vy: 0, w: 0, turn: 0, sx: 0, sy: 0, svx: 0, svy: 0 }, hovering = false, lastMove = 0;
    function aim(cx, cy, el) {
      // not over the links: they stay readable and the lens stays in the water
      if (el && el.closest && el.closest('.footer-grid')) { hovering = false; return; }
      var r = canvas.getBoundingClientRect();
      target.x = cx - r.left; target.y = cy - r.top;
      if (lens.w < 0.05) { lens.x = target.x; lens.y = target.y; lens.vx = lens.vy = 0; }
      hovering = true; lastMove = performance.now();
      wake();
    }
    if (!reduce) {
      on(footer, 'pointermove', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') aim(e.clientX, e.clientY, e.target); }, { passive: true });
      on(footer, 'pointerleave', function (e) { if (e.pointerType !== 'touch') hovering = false; }, { passive: true });
      var touchOff = 0;
      var onTouch = function (e) { var t = e.touches[0]; if (t) { clearTimeout(touchOff); aim(t.clientX, t.clientY, t.target); } };
      on(footer, 'touchstart', onTouch, { passive: true });
      on(footer, 'touchmove', onTouch, { passive: true });
      on(footer, 'touchend', function () { touchOff = setTimeout(function () { hovering = false; }, 700); }, { passive: true });
    }
    function step(dt) {
      var k = 1 - Math.exp(-dt * 14), ox = lens.x, oy = lens.y;
      lens.x += (target.x - lens.x) * k; lens.y += (target.y - lens.y) * k;
      var kv = 1 - Math.exp(-dt * 8);
      lens.vx += ((lens.x - ox) / dt - lens.vx) * kv; lens.vy += ((lens.y - oy) / dt - lens.vy) * kv;
      lens.w += ((hovering ? 1 : 0) - lens.w) * (1 - Math.exp(-dt * 7));
      var R = ringR * (0.86 + 0.14 * lens.w);
      lens.turn += (lens.x - ox) / R * 0.3;
      // the liquid: a soft spring pulled the other way when the lens moves
      var tx = Math.max(-1, Math.min(1, -lens.vx / 1600)) * R * 0.08, ty = Math.max(-1, Math.min(1, -lens.vy / 1600)) * R * 0.08;
      lens.svx += (-(lens.sx - tx) * 190 - lens.svx * 9) * dt; lens.svy += (-(lens.sy - ty) * 190 - lens.svy * 9) * dt;
      lens.sx += lens.svx * dt; lens.sy += lens.svy * dt;
      gl.uniform4f(U.uLens, lens.x, lens.y, R, lens.w < 0.002 ? 0 : lens.w);
      gl.uniform3f(U.uTurn, Math.cos(lens.turn), Math.sin(lens.turn), ringR / R / ((ringR + PAD) * 2));
      gl.uniform2f(U.uSlosh, lens.sx, lens.sy);
    }

    var t0 = performance.now();
    function draw(now) {
      if (!ready) return;
      gl.uniform1f(U.uTime, ((now - t0) / 1000) % 3600);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!footer.classList.contains('is-water')) footer.classList.add('is-water');   // hide the CSS outline now
    }

    // ---- only draw when it can be seen ----
    var visible = false, running = false, last = 0;
    function frame(now) {
      if (!visible || document.hidden || reduce) { running = false; return; }
      var busy = hovering || lens.w > 0.01 || now - lastMove < 1500;
      if (!busy && last && now - last < 32) { requestAnimationFrame(frame); return; }   // ~30 fps at rest
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      step(dt);
      draw(now);
      requestAnimationFrame(frame);
    }
    function wake() {
      if (running || !visible || document.hidden || reduce) return;
      running = true; last = 0;
      requestAnimationFrame(frame);
    }
    function still() { step(1 / 60); draw(t0 + 4200); }       // reduced motion: one quiet frame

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
    whenCompiled(function () {
      setup();
      if (document.fonts && document.fonts.load && window.Promise) {
        Promise.all([document.fonts.load('900 100px ' + fam), document.fonts.load('600 10px Archivo', '18–55mmØ')]).then(go, go);
      } else go();
    });
    return stop;
  }
})();
