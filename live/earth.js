/* Nordl Live B01 · Earth scene renderer.
   One WebGL fragment shader draws the sphere: daylight imagery on the sunlit side, NASA night lights on the
   dark side, split by the real sub-solar point for the current UTC time, plus an atmosphere rim.
   Imagery is historical (day: Blue Marble basemap shipped with the Intelligence map; night: NASA GIBS
   VIIRS Black Marble 2016 composite). Nothing here is a live observation except the sun position and clock. */
(function () {
  "use strict";
  const VS = "attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}";
  const FS = [
    "precision highp float;varying vec2 v;",
    "uniform sampler2D day,night;uniform vec2 res;uniform float lon0,lat0,radius,hasNight;uniform vec3 sun;uniform vec2 off;",
    "const float PI=3.14159265;",
    "vec3 rotY(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z);}",
    "vec3 rotX(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);}",
    "void main(){",
    " vec2 q=(gl_FragCoord.xy-res*0.5-off)/radius;",
    " float r2=dot(q,q);",
    " if(r2>1.0){float d=sqrt(r2)-1.0;float g=exp(-d*9.0)*0.85;",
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
    " float twilight=exp(-pow(l*7.0,2.0));c+=vec3(1.0,0.45,0.18)*twilight*0.10;",
    " float rim=pow(1.0-n.z,3.0);c+=vec3(0.25,0.55,1.0)*rim*(0.25+0.6*dayMix);",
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

  function loadImage(src) {
    return new Promise((ok, fail) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = fail; i.src = src; });
  }

  // GIBS EPSG:4326 "500m" matrix level 2: 512 px tiles of 72°, 5 x 3, origin (-180, 90). 2560 x 1280 covers the globe.
  async function nightLights() {
    const base = "https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/VIIRS_Black_Marble/default/2016-01-01/500m/2/";
    const c = document.createElement("canvas"); c.width = 2560; c.height = 1280;
    const x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height);
    const jobs = [];
    for (let r = 0; r < 3; r++) for (let col = 0; col < 5; col++)
      jobs.push(loadImage(base + r + "/" + col + ".png").then(im => x.drawImage(im, col * 512, r * 512)));
    const got = await Promise.allSettled(jobs);
    if (got.filter(g => g.status === "fulfilled").length < 15) throw new Error("night tiles incomplete");
    return c;
  }

  function create(canvas, opts) {
    const gl = canvas.getContext("webgl", {premultipliedAlpha: true, antialias: true, alpha: true});
    if (!gl) return null;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = n => gl.getUniformLocation(prog, n);
    function texture(unit, src) {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    }
    const blank = new Uint8Array([0, 0, 0, 255]);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blank);
    gl.uniform1i(U("day"), 0); gl.uniform1i(U("night"), 1); gl.uniform1f(U("hasNight"), 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const state = {lon: opts.lon || 10, lat: opts.lat || 22, ready: false, night: "loading", radius: 0, cx: 0, cy: 0};
    loadImage(opts.day).then(im => { texture(0, im); state.ready = true; }).catch(() => { state.ready = false; state.dayError = true; });
    nightLights().then(c => { texture(1, c); gl.uniform1f(U("hasNight"), 1); state.night = "ready"; })
      .catch(() => { state.night = "unavailable"; });
    state.draw = function (now) {
      const w = canvas.width, h = canvas.height;
      gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (!state.ready) return;
      const s = subsolar(now); state.sun = s;
      const sun = [Math.cos(s.lat) * Math.sin(s.lon), Math.sin(s.lat), Math.cos(s.lat) * Math.cos(s.lon)];
      state.radius = Math.min(w, h) * (opts.scale || 0.42);
      state.cx = w * (opts.x || 0.5); state.cy = h * (opts.y || 0.5);
      gl.uniform2f(U("res"), w, h); gl.uniform2f(U("off"), state.cx - w / 2, -(state.cy - h / 2));
      gl.uniform1f(U("lon0"), state.lon * Math.PI / 180); gl.uniform1f(U("lat0"), state.lat * Math.PI / 180);
      gl.uniform1f(U("radius"), state.radius); gl.uniform3f(U("sun"), sun[0], sun[1], sun[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    // Same rotation as the shader, inverted: world lat/lon -> canvas pixel, or null on the far side.
    state.project = function (latDeg, lonDeg) {
      const la = latDeg * Math.PI / 180, lo = lonDeg * Math.PI / 180;
      let p = [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
      const a = state.lon * Math.PI / 180, b = state.lat * Math.PI / 180;
      p = [Math.cos(-a) * p[0] + Math.sin(-a) * p[2], p[1], -Math.sin(-a) * p[0] + Math.cos(-a) * p[2]]; // rotY(-lon0)
      p = [p[0], Math.cos(b) * p[1] - Math.sin(b) * p[2], Math.sin(b) * p[1] + Math.cos(b) * p[2]];      // rotX(+lat0)
      if (p[2] < 0.08) return null;
      return {x: state.cx + p[0] * state.radius, y: state.cy - p[1] * state.radius, z: p[2]};
    };
    return state;
  }
  window.NordlEarth = {create, subsolar};
})();
