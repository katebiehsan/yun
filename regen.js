/* Regenfeld: der Platzhalter, solange Yún ein Bild malt oder eine Visualisierung baut. Der Stil kommt aus Ehsans Aufnahme vom 30.12.2026:
   alle 6 pt ein kleiner Strich, der von 2 auf 5 pt wächst und hell wird. Es regnet schräg durchs Raster, nach unten löst sich der Regen auf,
   man sieht keinen Tropfen landen (Ehsan, 30.12.2026: schlichter). Kein Rahmen, keine Fläche. Gerechnet wird nur im Grafikteil: die Antwort
   daneben läuft ungestört weiter.
   regen({ ratio, text }) → { el, text(t), form(r), zeige(bild), weg() } */
const VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const FRAG = `precision highp float;uniform vec2 g;uniform float t,k;
const float P=6.,S=.2126;
float z1(float x){return fract(sin(x*127.1+3.7)*43758.5453);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,g.y*k-gl_FragCoord.y)/k, o=mod(g*.5,P), z=floor((p-o+P*.5)/P)*P+o, u=normalize(vec2(-S,1.));
  /* jede Spalte fällt in ihrem eigenen Takt: vorn schnell und hell, hinten langsam und blass */
  float sp=floor((z.x+z.y*S)/P+.5), nah=z1(sp+31.); nah*=nah;
  float w=170.+150.*z1(sp+9.), v=95.+115.*nah+20.*z1(sp), x=t*v+z1(sp)*900.-z.y, b=mod(x,w);
  float a=exp(-b/(18.+16.*nah))*(.38+.62*nah)*step(.22,z1(sp+floor(x/w)*7.3));
  float weg=1.-smoothstep(.42,.86,z.y/g.y), rand=smoothstep(0.,40.,min(p.x,g.x-p.x)+8.)*smoothstep(0.,30.,p.y+4.);
  vec2 q=p-z; float c=abs(dot(q,u)), y=abs(dot(q,vec2(-u.y,u.x))), h=mix(.8,2.5,a);
  float e=length(vec2(max(c-h,0.),y))-.5, f=1.-smoothstep(-.5/k,.5/k+.12,e);
  gl_FragColor=vec4(1.)*f*mix(.15,1.,a)*weg*rand;
}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const VERH = { "1:1": 1, "3:4": 3 / 4, "4:3": 4 / 3, "9:16": 9 / 16, "16:9": 16 / 9 };

export function regen({ ratio = "", text = "", cls = "" } = {}) {
  const el = document.createElement("div"), feld = document.createElement("div"), zeile = document.createElement("p");
  el.className = `regen${cls ? ` ${cls}` : ""}`; feld.className = "rg-feld"; zeile.className = "rg-text"; el.setAttribute("role", "status");
  const v = VERH[ratio] || Number(ratio) || 0; if (v) feld.style.aspectRatio = String(v);
  zeile.textContent = text; zeile.hidden = !text; el.append(feld, zeile);
  let cv = null, gl = null, u = {}, raf = 0, last = 0, t = 3 + Math.random() * 40, sicht = false, ende = false;
  function bauen() {
    cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); feld.prepend(cv);
    gl = cv.getContext("webgl", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: "low-power" }); if (!gl) return false;
    const p = gl.createProgram();
    for (const [art, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(art); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("Regen:", gl.getProgramInfoLog(p)); gl = null; return false; }
    gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of "gtk") u[n] = gl.getUniformLocation(p, n);
    return true;
  }
  function malen() {
    const b = feld.clientWidth, h = feld.clientHeight, k = Math.min(devicePixelRatio || 1, 2); if (!b || !h) return;
    const w = Math.round(b * k), y = Math.round(h * k); if (cv.width !== w || cv.height !== y) { cv.width = w; cv.height = y; gl.viewport(0, 0, w, y); }
    gl.uniform2f(u.g, b, h); gl.uniform1f(u.t, t); gl.uniform1f(u.k, k); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* Verlässt das Feld den Bildschirm (Chat gewechselt, weggescrollt), gibt es den Grafikspeicher zurück und baut sich bei Bedarf neu */
  function aus() { cancelAnimationFrame(raf); raf = 0; gl?.getExtension("WEBGL_lose_context")?.loseContext(); gl = null; cv?.remove(); cv = null; }
  function bild(jetzt) {
    raf = 0; if (!sicht || ende || !gl) return;
    raf = requestAnimationFrame(bild); if (jetzt - last < 30) return;   /* 30 Bilder je Sekunde reichen */
    t += Math.min(.1, (jetzt - (last || jetzt - 33)) / 1000); last = jetzt; malen();
  }
  const los = () => { if (ende || !sicht || document.hidden) return; if (!gl && !bauen()) return; malen(); if (!raf && !calm()) { last = 0; raf = requestAnimationFrame(bild); } };
  const io = new IntersectionObserver((e) => { sicht = e[e.length - 1].isIntersecting; if (sicht) los(); else aus(); }, { rootMargin: "60px" }); io.observe(feld);
  const vis = () => los(); document.addEventListener("visibilitychange", vis);
  const schluss = () => { ende = true; aus(); io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  return {
    el,
    text(x) { if (zeile.textContent !== x) zeile.textContent = x; zeile.hidden = !x; },
    form(r) { if (r && !feld.style.aspectRatio) feld.style.aspectRatio = r; },
    /* Das fertige Bild regnet herein: von oben nach unten, mit weicher Kante */
    async zeige(im) {
      const n = new Image(); n.alt = im.title || ""; n.src = im.url; await n.decode().catch(() => {});
      if (im.w && im.h) feld.style.aspectRatio = `${im.w} / ${im.h}`;
      zeile.hidden = true; feld.append(n);
      if (!calm() && n.isConnected) { n.classList.add("herein"); await Promise.allSettled(n.getAnimations().map((a) => a.finished)); n.classList.remove("herein"); }
      schluss();
    },
    weg() { schluss(); el.remove(); },
  };
}
