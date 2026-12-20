/* Nordl Live B01 · Earth scene renderer.
   One WebGL fragment shader draws the sphere: daylight imagery on the sunlit side, NASA night lights on the
   dark side, split by the real sub-solar point for the current UTC time, plus an atmosphere rim.
   Imagery is historical (day: Blue Marble basemap shipped with the Intelligence map; night: NASA GIBS
   VIIRS Black Marble 2016 composite, served from this site as night.webp). Nothing here is a live observation
   except the sun position and clock.

   Robustness (Phase 2, 14 Dec 2026):
   - quality(): a GPU-aware tier (high / medium / low) from the WebGL renderer, memory, cores, data saver and
     ?quality=; the tier sets the canvas pixel ratio, antialiasing and frame rate (b01.js).
   - every WebGL step is isolated: no context, a shader that does not compile, or a lost context that does not
     come back switches to a light 2D canvas globe with the same projection, so markers and layers still draw.
   - webglcontextlost / webglcontextrestored are handled; textures are re-uploaded from the kept images. */
(function () {
  "use strict";
  const VS = "attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}";
  const FS = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif",
    "varying vec2 v;",
    "uniform sampler2D day,night;uniform vec2 res;uniform float lon0,lat0,radius,hasNight,atmosphere;uniform vec3 sun;uniform vec2 off;",
    "const float PI=3.14159265;",
    "vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);}",
    "vec3 rotX(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}",
    "void main(){",
    " vec2 q=(gl_FragCoord.xy-res*0.5-off)/radius;",
    " float r2=dot(q,q);",
    " if(r2>1.0){float d=sqrt(r2)-1.0;float g=exp(-d*9.0)*0.85;",
    "  if(atmosphere>0.5){",
    "   vec3 tangent=rotY(rotX(vec3(normalize(q),0.),-lat0),lon0);",
    "   float light=dot(tangent,sun);float dawn=exp(-light*light*48.);",
    "   float air=exp(-d*15.)*(0.30+0.57*smoothstep(-.45,.65,light));",
    "   float line=exp(-d*120.);vec3 haze=mix(vec3(.09,.36,1.),vec3(.32,.85,1.),line);",
    "   haze=mix(haze,vec3(1.,.61,.32),dawn*line);",
    "   float a=min(1.,air+line*.46);gl_FragColor=vec4(haze*a,a);return;}",
    "  gl_FragColor=vec4(vec3(0.22,0.52,1.0)*g,g);return;}",
    " vec3 n=vec3(q,sqrt(1.0-r2));",
    " vec3 w=rotY(rotX(n,-lat0),lon0);",            // view -> world; (lon0, lat0) is the centre of the view
    " float lat=asin(clamp(w.y,-1.,1.));float lon=atan(w.x,w.z);",
    " vec2 uv=vec2(lon/(2.0*PI)+0.5,0.5-lat/PI);",
    " vec3 d=texture2D(day,uv).rgb;",
    " vec3 nt=texture2D(night,uv).rgb;",
    " float l=dot(w,sun);",
    " float dayMix=smoothstep(-0.12,0.18,l);",
    " vec3 nightCol=hasNight>0.5?nt*vec3(1.25,1.05,0.75)+d*0.035:d*0.06;",
    " vec3 dayCol=d*(0.35+0.85*max(l,0.0));",
    " vec3 c=mix(nightCol,dayCol,dayMix);",
    " float twilight=atmosphere>0.5?exp(-49.*l*l):exp(-pow(l*7.0,2.0));c+=vec3(1.0,0.45,0.18)*twilight*0.10;",
    " float rim=pow(1.0-n.z,3.0);c+=vec3(0.25,0.55,1.0)*rim*(0.25+0.6*dayMix);",
    " if(atmosphere>0.5){",
    "   c+=((d*vec3(.11,.18,.27))+(hasNight>0.5?sqrt(nt)*vec3(.58,.42,.25):vec3(0.)))*(1.-dayMix);",
    "   vec3 eye=rotY(rotX(vec3(0.,0.,1.),-lat0),lon0);",
    "   float glint=max(0.,dot(reflect(-sun,w),eye));",
    "   c+=vec3(.78,.93,1.)*pow(glint,26.)*smoothstep(.015,.09,d.b-d.r)*dayMix*.48;",
    "   float dusk=exp(-l*l*270.);float horizon=1.-n.z;",
    "   c+=vec3(.06,.17,.28)*horizon*horizon*(.28+dayMix);",
    "   c+=vec3(1.,.44,.14)*dusk*(.045+.32*rim);",
    "   c+=vec3(.25,.5,.5)*pow(horizon,12.)*(.55+dayMix);",
    " }",
    " float edge=smoothstep(1.0,0.992,sqrt(r2));",
    " gl_FragColor=vec4(c*edge,edge);}"
  ].join("\n");

  function subsolar(date) {
    const t = date.getTime() / 864e5 + 2440587.5 - 2451545.0;       // days since J2000
    const g = (357.529 + 0.98560028 * t) * Math.PI / 180;
    const q = 280.459 + 0.98564736 * t;
    const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * Math.PI / 180;
    const e = (23.439 - 0.00000036 * t) * Math.PI / 180;
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const gmst = ((18.697374558 + 24.06570982441908 * t) % 24 + 24) % 24 * 15 * Math.PI / 180;
    let lon = ra - gmst; lon = Math.atan2(Math.sin(lon), Math.cos(lon));
    return {lat: dec, lon};
  }
  function sunVector(now) {
    const s = subsolar(now);
    return {s, v: [Math.cos(s.lat) * Math.sin(s.lon), Math.sin(s.lat), Math.cos(s.lat) * Math.cos(s.lon)]};
  }

  function loadImage(src) {
    return new Promise((ok, fail) => { const i = new Image(); i.crossOrigin = "anonymous"; i.decoding = "async"; i.onload = () => ok(i); i.onerror = fail; i.src = src; });
  }

  /* ---------- quality tier ---------- */
  const TIERS = {
    high: {name: "high", maxRatio: 2, fps: 60, antialias: true, satEveryMs: 1000},
    medium: {name: "medium", maxRatio: 1.5, fps: 30, antialias: false, satEveryMs: 2000},
    low: {name: "low", maxRatio: 1, fps: 15, antialias: false, satEveryMs: 4000}
  };
  let gpuInfo = null;
  function probeGpu() {
    if (gpuInfo) return gpuInfo;
    gpuInfo = {webgl: false, caveat: false, renderer: ""};
    try {
      const c = document.createElement("canvas");
      let gl = c.getContext("webgl", {failIfMajorPerformanceCaveat: true});
      if (!gl) { gl = c.getContext("webgl"); gpuInfo.caveat = !!gl; }
      if (gl) {
        gpuInfo.webgl = true;
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        gpuInfo.renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || "");
        const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext();
      }
    } catch (e) { /* no WebGL: the 2D globe is used */ }
    return gpuInfo;
  }
  function quality(forced) {
    if (TIERS[forced]) return TIERS[forced];
    const g = probeGpu(), nav = navigator, conn = nav.connection || {};
    let score = 2;
    if (!g.webgl || g.caveat || /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(g.renderer)) score = 0;
    if (nav.deviceMemory && nav.deviceMemory <= 2) score = Math.min(score, 0);
    else if (nav.deviceMemory && nav.deviceMemory <= 4) score = Math.min(score, 1);
    if (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2) score = Math.min(score, 0);
    if (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || "")) score = Math.min(score, 0);
    if (matchMedia("(pointer: coarse)").matches && /mali|adreno [1-5]\d\d|powervr|videocore/i.test(g.renderer)) score = Math.min(score, 1);
    return [TIERS.low, TIERS.medium, TIERS.high][score];
  }

  /* ---------- shared state and projection ---------- */
  function project(state, latDeg, lonDeg) {
    // Same rotation as the shader, inverted: world lat/lon -> canvas pixel, or null on the far side.
    const la = latDeg * Math.PI / 180, lo = lonDeg * Math.PI / 180;
    let p = [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
    const a = state.lon * Math.PI / 180, b = state.lat * Math.PI / 180;
    p = [Math.cos(-a) * p[0] + Math.sin(-a) * p[2], p[1], -Math.sin(-a) * p[0] + Math.cos(-a) * p[2]]; // rotY(-lon0)
    p = [p[0], Math.cos(b) * p[1] - Math.sin(b) * p[2], Math.sin(b) * p[1] + Math.cos(b) * p[2]];      // rotX(+lat0)
    if (p[2] < 0.08) return null;
    return {x: state.cx + p[0] * state.radius, y: state.cy - p[1] * state.radius, z: p[2]};
  }
  function geometry(state, w, h) {
    const o = state.opts;
    state.radius = Math.min(w, h) * (o.scale || 0.42);
    state.cx = w * (o.x || 0.5); state.cy = h * (o.y || 0.5);
  }

  /* ---------- WebGL renderer ---------- */
  function startGL(state) {
    const canvas = state.canvas;
    const gl = canvas.getContext("webgl", {premultipliedAlpha: true, antialias: state.tier.antialias, alpha: true,
      powerPreference: state.tier.name === "high" ? "default" : "low-power"});
    if (!gl) throw new Error("WebGL unavailable");
    let prog, U, hasNightUniform = 0;
    function init() {
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error("shader: " + gl.getShaderInfoLog(o)); return o; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error("link: " + gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const cache = {}; U = n => cache[n] || (cache[n] = gl.getUniformLocation(prog, n));
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      gl.uniform1f(U("atmosphere"),state.opts.atmosphere?1:0);
      gl.uniform1i(U("day"), 0); gl.uniform1i(U("night"), 1); gl.uniform1f(U("hasNight"), 0); hasNightUniform = 0;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (state.dayImg) texture(0, state.dayImg);
      if (state.nightImg) { texture(1, state.nightImg); gl.uniform1f(U("hasNight"), 1); hasNightUniform = 1; }
    }
    function texture(unit, src) {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    }
    init();
    state.kind = "webgl";
    state.onDay = () => { texture(0, state.dayImg); state.ready = true; };
    state.onNight = () => { texture(1, state.nightImg); gl.uniform1f(U("hasNight"), 1); hasNightUniform = 1; };
    canvas.addEventListener("webglcontextlost", e => {
      e.preventDefault(); state.lost = true; state.lostAt = performance.now();
      // A context that is not back within 4 s is given up: the 2D globe takes over.
      clearTimeout(state.lostTimer);
      state.lostTimer = setTimeout(() => { if (state.lost && state.kind === "webgl") toFallback(state, "context lost"); }, 4000);
    });
    canvas.addEventListener("webglcontextrestored", () => {
      if (state.kind !== "webgl") return;
      try { init(); state.lost = false; state.restored = (state.restored || 0) + 1; clearTimeout(state.lostTimer); }
      catch (e) { toFallback(state, "restore failed"); }
    });
    state.draw = function (now) {
      if (state.lost || gl.isContextLost()) return;
      const w = canvas.width, h = canvas.height;
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (!state.ready) return;
      const {s, v} = sunVector(now); state.sun = s;
      geometry(state, w, h);
      gl.uniform2f(U("res"), w, h); gl.uniform2f(U("off"), state.cx - w / 2, -(state.cy - h / 2));
      gl.uniform1f(U("lon0"), state.lon * Math.PI / 180); gl.uniform1f(U("lat0"), state.lat * Math.PI / 180);
      gl.uniform1f(U("radius"), state.radius); gl.uniform3f(U("sun"), v[0], v[1], v[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  /* ---------- light 2D globe (no WebGL, failed shader, or a context that did not come back) ---------- */
  function pixels(img, w, h) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d"); x.drawImage(img, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  }
  function start2D(state) {
    const canvas = state.canvas, ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2D canvas");
    state.kind = "2d"; state.lost = false;
    const TW = 1024, TH = 512;
    let day = state.dayImg ? pixels(state.dayImg, TW, TH) : null, night = state.nightImg ? pixels(state.nightImg, TW, TH) : null;
    state.onDay = () => { day = pixels(state.dayImg, TW, TH); state.ready = true; };
    state.onNight = () => { night = pixels(state.nightImg, TW, TH); };
    state.ready = true;          // without imagery the globe is drawn as a shaded sphere; layers still project onto it
    let buf = null, img = null, N = 0, normals = null, lastPaint = 0;
    function setup(n) {
      N = n; buf = document.createElement("canvas"); buf.width = buf.height = N;
      img = buf.getContext("2d").createImageData(N, N); normals = new Float32Array(N * N * 3);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i + 0.5) / N * 2 - 1, y = 1 - (j + 0.5) / N * 2, r2 = x * x + y * y, k = (j * N + i) * 3;
        normals[k] = x; normals[k + 1] = y; normals[k + 2] = r2 <= 1 ? Math.sqrt(1 - r2) : -1;
      }
    }
    state.draw = function (now) {
      const w = canvas.width, h = canvas.height;
      geometry(state, w, h);
      const {s, v} = sunVector(now); state.sun = s;
      const want = Math.max(64, Math.min(state.tier.name === "high" ? 420 : 300, Math.round(state.radius * 2)));
      if (want !== N) setup(want);
      // The sphere itself is repainted at most 8 times a second; the canvas is redrawn every frame for layers.
      const t = performance.now();
      if (t - lastPaint > 125) {
        lastPaint = t;
        const a = state.lon * Math.PI / 180, b = -state.lat * Math.PI / 180;
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), d = img.data;
        for (let p = 0, k = 0; p < N * N; p++, k += 3) {
          const o = p * 4, nz = normals[k + 2];
          if (nz < 0) { d[o + 3] = 0; continue; }
          const nx = normals[k], ny = normals[k + 1];
          const y1 = cb * ny - sb * nz, z1 = sb * ny + cb * nz;          // rotX(-lat0)
          const wx = ca * nx + sa * z1, wz = -sa * nx + ca * z1, wy = y1;  // rotY(lon0)
          const l = wx * v[0] + wy * v[1] + wz * v[2];
          let r = 40, g = 70, bl = 120, nr = 0, ng = 0, nb = 0;
          if (day) {
            const u = Math.atan2(wx, wz) / (2 * Math.PI) + 0.5, vv = 0.5 - Math.asin(wy < -1 ? -1 : wy > 1 ? 1 : wy) / Math.PI;
            const ti = ((Math.min(TH - 1, vv * TH | 0) * TW) + Math.min(TW - 1, u * TW | 0)) * 4;
            r = day[ti]; g = day[ti + 1]; bl = day[ti + 2];
            if (night) { nr = night[ti]; ng = night[ti + 1]; nb = night[ti + 2]; }
          }
          const mix = l < -0.12 ? 0 : l > 0.18 ? 1 : (l + 0.12) / 0.3, lit = 0.35 + 0.85 * Math.max(l, 0);
          const nf = night ? 1 : 0;
          d[o] = Math.min(255, (nf ? nr * 1.25 + r * 0.035 : r * 0.06) * (1 - mix) + r * lit * mix);
          d[o + 1] = Math.min(255, (nf ? ng * 1.05 + g * 0.035 : g * 0.06) * (1 - mix) + g * lit * mix);
          d[o + 2] = Math.min(255, (nf ? nb * 0.75 + bl * 0.035 : bl * 0.06) * (1 - mix) + bl * lit * mix);
          d[o + 3] = 255;
        }
        buf.getContext("2d").putImageData(img, 0, 0);
      }
      ctx.clearRect(0, 0, w, h);
      const R = state.radius, glow = ctx.createRadialGradient(state.cx, state.cy, R * 0.98, state.cx, state.cy, R * 1.25);
      glow.addColorStop(0, "rgba(56,133,255,.55)"); glow.addColorStop(1, "rgba(56,133,255,0)");
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(state.cx, state.cy, R * 1.25, 0, 7); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(state.cx, state.cy, R, 0, 7); ctx.clip();
      ctx.imageSmoothingEnabled = true; ctx.drawImage(buf, state.cx - R, state.cy - R, R * 2, R * 2); ctx.restore();
    };
  }

  // Swap the WebGL canvas for a fresh one (a canvas that held a WebGL context cannot give a 2D one).
  function toFallback(state, reason) {
    if (state.kind === "2d") return;
    const old = state.canvas, c = old.cloneNode(false);
    c.width = old.width; c.height = old.height;
    old.replaceWith(c); state.canvas = c; state.fallbackReason = reason;
    try { start2D(state); } catch (e) { state.kind = "none"; state.ready = false; state.draw = () => {}; }
    if (state.onKind) try { state.onKind(state.kind, reason); } catch (e) { /* listener only */ }
  }

  function create(canvas, opts) {
    const state = {canvas, opts, tier: opts.tier || TIERS.high, lon: opts.lon || 10, lat: opts.lat || 22, ready: false, night: "loading",
      radius: 0, cx: 0, cy: 0, pxScale: 1, kind: "none", lost: false};
    state.project = (la, lo) => project(state, la, lo);
    state.resize = function (cssW, cssH, ratio) {
      const c = state.canvas, w = Math.max(1, Math.round(cssW * ratio)), h = Math.max(1, Math.round(cssH * ratio));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      state.pxScale = w / cssW;
      return state.pxScale;
    };
    try {
      if (opts.force2d) throw new Error("2D requested");
      startGL(state);
    } catch (e) {
      state.fallbackReason = String(e && e.message || e);
      if (state.canvas.getContext && state.kind !== "2d") {
        // the canvas may already hold a (broken) WebGL context: always draw the 2D globe on a fresh canvas
        const c = state.canvas.cloneNode(false); c.width = state.canvas.width; c.height = state.canvas.height;
        state.canvas.replaceWith(c); state.canvas = c;
      }
      try { start2D(state); } catch (e2) { state.kind = "none"; state.draw = () => {}; }
    }
    const dayLoad = loadImage(opts.day).then(im => { state.dayImg = im; try { state.onDay && state.onDay(); state.ready = true; } catch (e) { toFallback(state, "day texture"); } })
      .catch(() => { state.dayError = true; if (state.kind === "webgl") toFallback(state, "day imagery"); });
    // Night lights: one same-origin file (the same NASA Black Marble 2016 composite as the Intelligence map),
    // requested after the day imagery so the first frame is not held up.
    const night = () => opts.night ? loadImage(opts.night).then(im => { state.nightImg = im; try { state.onNight && state.onNight(); } catch (e) { /* night stays dimmed */ } state.night = "ready"; })
      .catch(() => { state.night = "unavailable"; }) : (state.night = "unavailable");
    dayLoad.then(night);
    return state;
  }
  window.NordlEarth = {create, subsolar, quality, probeGpu, tiers: TIERS};
})();
