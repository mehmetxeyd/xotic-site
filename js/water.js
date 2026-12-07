// The big XOTIC in the footer, under water.
// A small WebGL layer under the footer line: caustic light in the page's own rust colours, a little
// glitter, a slow sway, and a liquid-glass lens that follows the mouse (or a finger) and bends the
// letters under it. The links stay plain HTML on top.
//
// Kept light on purpose: it only draws while the footer is on screen and the tab is visible, about
// 30 frames a second when nobody is pointing at it, and never more than ~1.3 million pixels.
// No WebGL: the CSS outline stays. Reduced motion: one still frame, no lens.
(function () {
  'use strict';
  var footer = document.querySelector('.site-footer');
  if (!footer || !window.WebGLRenderingContext) return;
  if (document.documentElement.classList.contains('mini') || !footer.offsetHeight) return;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var canvas = document.createElement('canvas');
  canvas.className = 'water-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  var gl = null;
  try {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  } catch (e) { gl = null; }
  if (!gl) return;

  var VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';
  var FRAG = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'uniform sampler2D uText;',
    'uniform vec2 uSize;',      // CSS px
    'uniform float uScale;',    // device px per CSS px
    'uniform float uTime;',
    'uniform vec3 uInk;',
    'uniform vec3 uCopper;',
    'uniform vec3 uGold;',
    'uniform vec3 uGlint;',
    'uniform float uDark;',
    'uniform vec4 uLens;',      // centre x, y (CSS px), radius, how much it shows (0..1)
    'uniform vec2 uAxis;',      // half the pill's straight part, as a vector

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
    'float segH(vec2 p,vec2 a){return clamp(dot(p,a)/max(dot(a,a),1e-4),-1.0,1.0);}',
    'vec4 over(vec4 d,vec3 c,float a){return vec4(c*a+d.rgb*(1.0-a),a+d.a*(1.0-a));}',

    'void main(){',
    '  vec2 px=vec2(gl_FragCoord.x,uSize.y*uScale-gl_FragCoord.y)/uScale;',
    '  float t=uTime;',
    // everything under the surface sways a little
    '  vec2 sway=vec2(sin(px.y*0.021+t*1.05)+0.6*sin(px.x*0.013-t*0.8),cos(px.x*0.017+t*0.9)+0.5*sin(px.y*0.011+t*0.6))*1.8;',
    '  vec2 sp=px+sway;',
    // the lens: a pill of glass; near its rim the light bends hard, in the middle it magnifies a little
    '  vec2 lp=px-uLens.xy;',
    '  float r=uLens.z;',
    '  vec2 nv=lp-uAxis*segH(lp,uAxis);',
    '  float dist=length(nv);',
    '  float d=dist-r;',
    '  vec2 n=dist>0.001?nv/dist:vec2(0.0);',
    '  float inRaw=1.0-smoothstep(-1.0,0.5,d);',
    '  float inside=inRaw*uLens.w;',
    '  float deep=clamp(-d/r,0.0,1.0);',
    '  float bend=pow(1.0-deep,3.0);',
    '  sp+=(-n*bend*r*0.42-nv*0.16*deep)*inside;',
    '  vec2 uv=sp/uSize;',
    '  vec4 tx=texture2D(uText,uv);',
    '  if(inside>0.01&&bend>0.05){',      // a touch of blur near the rim
    '    vec2 o=vec2(n.y,-n.x)*2.5*bend/uSize;',
    '    vec2 o2=n*2.5*bend/uSize;',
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
    // glitter: tiny sparks that twinkle where the light falls
    '  vec2 cell=floor(px/5.0);',
    '  float hs=hash(cell);',
    '  float spark=step(0.985,hs)*pow(0.5+0.5*sin(t*(1.5+hs*4.0)+hs*50.0),8.0);',
    '  spark*=(1.0-smoothstep(0.1,0.5,length(fract(px/5.0)-0.5)))*(0.25+1.5*light);',
    '  col=over(col,uGlint,clamp(spark,0.0,1.0)*0.85);',
    // the glass itself: a soft shadow under it, a faint body, a bright rim on the lit side
    '  if(uLens.w>0.001){',
    '    vec2 sh=px-uLens.xy-vec2(0.0,r*0.18);',
    '    float shD=length(sh-uAxis*segH(sh,uAxis))-r;',
    '    float shadow=(1.0-smoothstep(-r*0.2,r*0.5,shD))*(1.0-inRaw);',
    '    col=over(col,vec3(0.0),shadow*(0.10+0.08*uDark)*uLens.w);',
    '    col=over(col,vec3(1.0),inside*(0.012+0.012*uDark));',
    '    float rim=(1.0-smoothstep(-1.5,0.5,d))*smoothstep(-6.0,-1.5,d);',
    '    float key=max(0.0,dot(n,normalize(vec2(-0.55,-0.85))));',
    '    float back=max(0.0,dot(n,normalize(vec2(0.6,0.8))));',
    '    col=over(col,vec3(1.0),clamp(rim*(0.18+0.62*key+0.25*back)*(1.0-0.3*uDark),0.0,1.0)*uLens.w);',
    '    float sheen=smoothstep(-r*0.9,-r*0.5,d)*(1.0-smoothstep(-r*0.45,-r*0.15,d))*key;',
    '    col=over(col,vec3(1.0),sheen*0.10*uLens.w);',
    '  }',
    '  gl_FragColor=col;',
    '}'
  ].join('\n');

  function shader(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  }
  var vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return;
  var prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);

  var buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  var U = {};
  ['uText', 'uSize', 'uScale', 'uTime', 'uInk', 'uCopper', 'uGold', 'uGlint', 'uDark', 'uLens', 'uAxis'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });

  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(U.uText, 0);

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
    gl.uniform3fv(U.uGlint, rgb(dark ? '#FFD999' : '#A0581C'));
    gl.uniform1f(U.uDark, dark ? 1 : 0);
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
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas);
    ready = true;
  }

  // ---- the lens: follows the pointer with a little lag, stretches when it moves fast ----
  var target = { x: 0, y: 0 }, lens = { x: 0, y: 0, vx: 0, vy: 0, w: 0, ang: 0 }, hovering = false, lastMove = 0;
  function aim(cx, cy) {
    var r = canvas.getBoundingClientRect();
    target.x = cx - r.left; target.y = cy - r.top;
    if (lens.w < 0.05) { lens.x = target.x; lens.y = target.y; lens.vx = lens.vy = 0; }
    hovering = true; lastMove = performance.now();
    wake();
  }
  if (!reduce) {
    footer.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') aim(e.clientX, e.clientY); }, { passive: true });
    footer.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') hovering = false; }, { passive: true });
    var touchOff = 0;
    var onTouch = function (e) { var t = e.touches[0]; if (t) { clearTimeout(touchOff); aim(t.clientX, t.clientY); } };
    footer.addEventListener('touchstart', onTouch, { passive: true });
    footer.addEventListener('touchmove', onTouch, { passive: true });
    footer.addEventListener('touchend', function () { touchOff = setTimeout(function () { hovering = false; }, 700); }, { passive: true });
  }
  function step(dt) {
    var k = 1 - Math.exp(-dt * 14), ox = lens.x, oy = lens.y;
    lens.x += (target.x - lens.x) * k; lens.y += (target.y - lens.y) * k;
    var kv = 1 - Math.exp(-dt * 8);
    lens.vx += ((lens.x - ox) / dt - lens.vx) * kv; lens.vy += ((lens.y - oy) / dt - lens.vy) * kv;
    lens.w += ((hovering ? 1 : 0) - lens.w) * (1 - Math.exp(-dt * 7));
    var sp = Math.sqrt(lens.vx * lens.vx + lens.vy * lens.vy);
    var stretch = Math.min(sp / 1400, 0.7);
    var sgn = lens.vx < 0 ? -1 : 1;
    var angT = sp > 30 ? Math.atan2(lens.vy * sgn, Math.abs(lens.vx) + 0.001) * Math.min(1, sp / 900) * 0.55 : 0;
    lens.ang += (angT - lens.ang) * (1 - Math.exp(-dt * 6));
    var base = Math.max(26, Math.min(72, fontPx * 0.16));
    var r = base * (1 - 0.18 * stretch), half = base * (1 + 0.9 * stretch);
    gl.uniform4f(U.uLens, lens.x, lens.y, r, lens.w < 0.002 ? 0 : lens.w);
    gl.uniform2f(U.uAxis, Math.cos(lens.ang) * half, Math.sin(lens.ang) * half);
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
      new IntersectionObserver(function (es) { visible = es[es.length - 1].isIntersecting; if (visible) wake(); }, { rootMargin: '100px' }).observe(footer);
    } else { visible = true; wake(); }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
    var rt = 0;
    var relayout = function () { clearTimeout(rt); rt = setTimeout(function () { layout(); if (reduce) still(); }, 150); };
    if ('ResizeObserver' in window) new ResizeObserver(relayout).observe(footer); else window.addEventListener('resize', relayout);
    new MutationObserver(function () { colours(); if (reduce) still(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
  canvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    visible = false; ready = false;
    footer.classList.remove('is-water');
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
  });

  // draw the word only once its font has loaded, so it matches the CSS one
  var fam = getComputedStyle(footer, '::before').fontFamily || 'sans-serif';
  var go = function () { try { start(); } catch (e) { footer.classList.remove('is-water'); } };
  if (document.fonts && document.fonts.load) document.fonts.load('900 100px ' + fam).then(go, go);
  else go();
})();
