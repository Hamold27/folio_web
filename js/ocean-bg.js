/* =========================================================
 *  首頁背景：粒子控制_海流（TouchDesigner 專案移植成 WebGL）
 *
 *  原 TD 網路：
 *    mousein → math → metaball1（吸引子）→ force1（radial 7 + vortex 1）
 *    grid1 發射 → particle1（風、亂流、壽命 10 秒）→ pointsprite → render
 *    → feedback / level(0.3) / blur 做拖尾 → ocean_mix（GLSL 海流 + 漩渦）
 *
 *  這裡：CPU 模擬粒子 → 畫進拖尾貼圖 → 海流 shader 把拖尾當「浪花」疊上去
 *  想調整外觀，改下面 PARAMS 即可（數值都和 TD 裡的 uniform 一樣）。
 * ========================================================= */
(function () {
  'use strict';

  var PARAMS = {
    flow:  [0.35, 20, 2, 1.2],   // uFlow：速度、方向(度)、縮放、亂流
    look:  [0.6, 1, 1, 1.4],     // uLook：條紋、亮度、漩渦強度、粒子光
    deep:  [0, 0.03, 0.12],      // uDeep
    water: [0, 0.35, 0.55],      // uWater
    light: [0.7, 0.95, 1],       // uLight
    foam:  [0.75, 1, 1],         // uFoam 粒子顏色
    particles: 2400,             // 粒子數（手機會自動減半）
    life: 10,                    // 粒子壽命（秒）
    wind: [0.33, 0.12],          // particle1 wind
    turbulence: 0.4,             // particle1 turb
    radial: 7,                   // force1 radial（吸力）
    vortex: 1,                   // force1 vortex（旋轉）
    trailFade: 0.3,              // level1 opacity：每幀拖尾淡出量
    renderScale: 0.75            // 背景解析度（越小越省效能）
  };

  // 世界座標範圍：TD 裡 uMouse = 0.5 + tx / 4.14, 0.5 + ty / 2.33
  var WORLD_W = 4.14, WORLD_H = 2.33;

  var canvas = document.getElementById('oceanBg');
  if (!canvas) return;
  var gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false })
        || canvas.getContext('experimental-webgl');
  if (!gl) { canvas.remove(); return; }   // 不支援 WebGL：保留 CSS 深藍底色

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isSmall = Math.min(window.innerWidth, window.innerHeight) < 700;
  var N = isSmall ? Math.round(PARAMS.particles / 2) : PARAMS.particles;

  /* ---------------- shaders ---------------- */
  var QUAD_VS =
    'attribute vec2 aPos; varying vec2 vUV;' +
    'void main(){ vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';

  var FADE_FS =
    'precision mediump float; uniform float uFade;' +
    'void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, uFade); }';

  var POINT_VS =
    'attribute vec3 aP; uniform vec2 uWorld; uniform float uSize; varying float vA;' +
    'void main(){ vA = aP.z; gl_Position = vec4(aP.xy / (uWorld * 0.5), 0.0, 1.0); gl_PointSize = uSize; }';

  var POINT_FS =
    'precision mediump float; varying float vA;' +
    'void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c) * 4.0;' +
    '  float a = exp(-d * 3.0) * vA; gl_FragColor = vec4(vec3(a), 1.0); }';

  // ocean_pixel（原封不動的演算法，只把 TD 專用語法換成 WebGL1）
  var OCEAN_FS = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec2 vUV;',
    'uniform float uTime; uniform vec4 uFlow; uniform vec4 uLook; uniform vec2 uMouse;',
    'uniform vec3 uDeep; uniform vec3 uWater; uniform vec3 uLight; uniform vec3 uFoam;',
    'uniform vec2 uRes; uniform sampler2D uParticles;',
    'float mc_hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float mc_noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  float a = mc_hash(i); float b = mc_hash(i + vec2(1.0, 0.0));',
    '  float c = mc_hash(i + vec2(0.0, 1.0)); float d = mc_hash(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y); }',
    'float mc_fbm(vec2 p){ float v = 0.0; float amp = 0.5; mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);',
    '  for (int i = 0; i < 5; i++) { v += amp * mc_noise(p); p = rot * p * 2.02 + vec2(1.7, 9.2); amp *= 0.5; }',
    '  return v; }',
    'void main(){',
    '  vec2 uv = vUV;',
    '  float aspect = uRes.x / uRes.y;',
    '  float t = uTime * uFlow.x;',
    '  vec2 d = (uv - uMouse) * vec2(aspect, 1.0);',
    '  float r = length(d);',
    '  float swirl = uLook.z * exp(-r * 5.0) * 4.0;',
    '  float cs = cos(swirl), sn = sin(swirl);',
    '  d = mat2(cs, sn, -sn, cs) * d;',
    '  vec2 base = (uMouse - 0.5) * vec2(aspect, 1.0) + d;',
    '  float ang = radians(uFlow.y);',
    '  vec2 dir = vec2(cos(ang), sin(ang)); vec2 perp = vec2(-dir.y, dir.x);',
    '  vec2 q0 = base * uFlow.z;',
    '  vec2 p = vec2(dot(q0, dir), dot(q0, perp));',
    '  p.y *= 1.0 + 2.0 * uLook.x;',
    '  p.x -= t;',
    '  vec2 q = vec2(mc_fbm(p + vec2(0.0, t * 0.3)), mc_fbm(p + vec2(5.2, 1.3) - vec2(0.0, t * 0.2)));',
    '  vec2 rr = vec2(mc_fbm(p + uFlow.w * q + vec2(1.7, 9.2) + 0.15 * t),',
    '                 mc_fbm(p + uFlow.w * q + vec2(8.3, 2.8) - 0.12 * t));',
    '  float f = mc_fbm(p + uFlow.w * rr);',
    '  vec3 col = mix(uDeep, uWater, smoothstep(0.2, 0.8, f));',
    '  float ridge = 1.0 - abs(2.0 * fract(f * 4.0 + length(rr)) - 1.0);',
    '  float hl = pow(clamp(length(q) * f, 0.0, 1.0), 3.0) + uLook.x * 0.35 * pow(ridge, 6.0);',
    '  col = mix(col, uLight, clamp(hl, 0.0, 1.0));',
    '  col *= 1.0 - 0.6 * uLook.z * exp(-r * 14.0);',
    '  col += uLight * 0.25 * uLook.z * exp(-pow((r - 0.12) * 14.0, 2.0));',
    '  col *= uLook.y;',
    '  vec3 pc = texture2D(uParticles, uv).rgb;',
    '  float pl = max(pc.r, max(pc.g, pc.b));',
    '  col += uFoam * pl * uLook.w;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function compile(type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs, fs) {
    var p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  var progFade, progPoint, progOcean;
  try {
    progFade = program(QUAD_VS, FADE_FS);
    progPoint = program(POINT_VS, POINT_FS);
    progOcean = program(QUAD_VS, OCEAN_FS);
  } catch (e) {
    console.warn('ocean-bg:', e); canvas.remove(); return;
  }
  function U(p, n) { return gl.getUniformLocation(p, n); }

  /* ---------------- buffers ---------------- */
  var quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  var pointData = new Float32Array(N * 3);
  var pointBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
  gl.bufferData(gl.ARRAY_BUFFER, pointData.byteLength, gl.DYNAMIC_DRAW);

  /* 粒子拖尾貼圖（相當於 TD 的 feedback1 + level1） */
  var trailTex = gl.createTexture(), trailFbo = gl.createFramebuffer(), trailW = 0, trailH = 0;
  function makeTrail(w, h) {
    trailW = w; trailH = h;
    gl.bindTexture(gl.TEXTURE_2D, trailTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, trailFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, trailTex, 0);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /* ---------------- resize ---------------- */
  var W = 0, H = 0, worldW = WORLD_W, worldH = WORLD_H;
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2) * PARAMS.renderScale;
    W = Math.max(1, Math.round(window.innerWidth * dpr));
    H = Math.max(1, Math.round(window.innerHeight * dpr));
    canvas.width = W; canvas.height = H;
    // 讓粒子世界的長寬比跟螢幕一致（高度固定 2.33，寬度依螢幕比例）
    worldH = WORLD_H; worldW = WORLD_H * (W / H);
    // 拖尾用一半解析度＝自帶模糊（TD 裡 blur1 preshrink 4）
    makeTrail(Math.max(1, W >> 1), Math.max(1, H >> 1));
  }
  resize();
  window.addEventListener('resize', resize);

  /* ---------------- 滑鼠 / 觸控 = 吸引子 ---------------- */
  var mouse = { x: 0.5, y: 0.5 };     // 目標（UV）
  var attr = { x: 0.5, y: 0.5 };      // 平滑後的吸引子位置
  var lastInput = -1e9;
  function setPointer(cx, cy) {
    mouse.x = cx / window.innerWidth;
    mouse.y = 1 - cy / window.innerHeight;
    lastInput = performance.now();
  }
  window.addEventListener('pointermove', function (e) { setPointer(e.clientX, e.clientY); }, { passive: true });
  window.addEventListener('pointerdown', function (e) { setPointer(e.clientX, e.clientY); }, { passive: true });

  /* ---------------- 粒子（particle1） ---------------- */
  var px = new Float32Array(N), py = new Float32Array(N),
      vx = new Float32Array(N), vy = new Float32Array(N),
      age = new Float32Array(N), life = new Float32Array(N);

  function spawn(i, randomAge) {
    // grid1 發射面：整個畫面範圍
    px[i] = (Math.random() - 0.5) * worldW * 1.1;
    py[i] = (Math.random() - 0.5) * worldH * 1.1;
    vx[i] = vy[i] = 0;
    life[i] = PARAMS.life * (0.6 + Math.random() * 0.4);
    age[i] = randomAge ? Math.random() * life[i] : 0;
  }
  for (var i = 0; i < N; i++) spawn(i, true);

  // 簡單的平滑亂流場
  function turb(x, y, t) {
    return [
      Math.sin(y * 2.3 + t * 0.7) + Math.sin(x * 1.7 - y * 1.1 + t * 0.4) * 0.6,
      Math.cos(x * 2.1 - t * 0.6) + Math.cos(y * 1.9 + x * 0.8 - t * 0.5) * 0.6
    ];
  }

  function stepParticles(dt, t) {
    var ax = (attr.x - 0.5) * worldW, ay = (attr.y - 0.5) * worldH;
    var R = 1.0;                         // metaball 半徑
    var drag = Math.exp(-dt * 1.8);
    var hx = worldW * 0.55, hy = worldH * 0.55;
    for (var i = 0; i < N; i++) {
      age[i] += dt;
      if (age[i] > life[i] || px[i] < -hx || px[i] > hx || py[i] < -hy || py[i] > hy) { spawn(i, false); }
      var dx = ax - px[i], dy = ay - py[i];
      var d = Math.sqrt(dx * dx + dy * dy) + 1e-4;
      var fx = PARAMS.wind[0], fy = PARAMS.wind[1];
      var tb = turb(px[i], py[i], t);
      fx += tb[0] * PARAMS.turbulence; fy += tb[1] * PARAMS.turbulence * 0.5;
      if (d < R) {
        var k = 1 - d / R; k *= k;
        var nx = dx / d, ny = dy / d;
        fx += nx * PARAMS.radial * k - ny * PARAMS.vortex * k * 6;   // radial 吸力 + vortex 旋轉
        fy += ny * PARAMS.radial * k + nx * PARAMS.vortex * k * 6;
      }
      vx[i] = (vx[i] + fx * dt) * drag;
      vy[i] = (vy[i] + fy * dt) * drag;
      px[i] += vx[i] * dt; py[i] += vy[i] * dt;
      // 淡入淡出
      var a = age[i] / life[i];
      var alpha = Math.min(1, a * 6) * Math.min(1, (1 - a) * 4);
      pointData[i * 3] = px[i]; pointData[i * 3 + 1] = py[i]; pointData[i * 3 + 2] = alpha;
    }
  }

  /* ---------------- render ---------------- */
  function drawQuad(prog) {
    var loc = gl.getAttribLocation(prog, 'aPos');
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(loc);
  }

  var start = performance.now(), last = start;
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    var t = (now - start) / 1000;

    // 一段時間沒動滑鼠（或手機）→ 吸引子自己慢慢漂
    if (now - lastInput > 4000) {
      mouse.x = 0.5 + 0.28 * Math.sin(t * 0.13);
      mouse.y = 0.5 + 0.22 * Math.sin(t * 0.21 + 1.3);
    }
    var ease = 1 - Math.exp(-dt * 4);
    attr.x += (mouse.x - attr.x) * ease;
    attr.y += (mouse.y - attr.y) * ease;

    stepParticles(dt, t);

    // 1) 拖尾：先淡出舊的，再疊上新粒子
    gl.bindFramebuffer(gl.FRAMEBUFFER, trailFbo);
    gl.viewport(0, 0, trailW, trailH);
    gl.enable(gl.BLEND);
    gl.useProgram(progFade);
    gl.uniform1f(U(progFade, 'uFade'), PARAMS.trailFade);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawQuad(progFade);

    gl.useProgram(progPoint);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform2f(U(progPoint, 'uWorld'), worldW, worldH);
    gl.uniform1f(U(progPoint, 'uSize'), Math.max(2, trailH / 180));
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pointData);
    var aP = gl.getAttribLocation(progPoint, 'aP');
    gl.enableVertexAttribArray(aP);
    gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, N);
    gl.disableVertexAttribArray(aP);
    gl.disable(gl.BLEND);

    // 2) 海流 + 漩渦 + 浪花
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(progOcean);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, trailTex);
    gl.uniform1i(U(progOcean, 'uParticles'), 0);
    gl.uniform1f(U(progOcean, 'uTime'), t);
    gl.uniform4fv(U(progOcean, 'uFlow'), PARAMS.flow);
    gl.uniform4fv(U(progOcean, 'uLook'), PARAMS.look);
    gl.uniform2f(U(progOcean, 'uMouse'), attr.x, attr.y);
    gl.uniform3fv(U(progOcean, 'uDeep'), PARAMS.deep);
    gl.uniform3fv(U(progOcean, 'uWater'), PARAMS.water);
    gl.uniform3fv(U(progOcean, 'uLight'), PARAMS.light);
    gl.uniform3fv(U(progOcean, 'uFoam'), PARAMS.foam);
    gl.uniform2f(U(progOcean, 'uRes'), W, H);
    drawQuad(progOcean);

    if (!reduceMotion) requestAnimationFrame(frame);
  }

  if (reduceMotion) {
    // 減少動態偏好：只畫幾幀靜態畫面
    for (var k = 0; k < 30; k++) frame(start + k * 33);
    window.addEventListener('resize', function () { frame(performance.now()); });
  } else {
    requestAnimationFrame(frame);
  }
})();
