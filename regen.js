/* Regenfeld: der Platzhalter, solange Yún ein Bild malt oder eine Visualisierung baut. Der Stil kommt aus Ehsans Aufnahme vom 30.12.2026
   (alle 6 pt ein kleiner Strich, der auf dem Kamm von 2 auf 5 pt wächst und hell wird), statt Ringen regnet es: Tropfen fallen schräg durchs
   Raster, unten steht Wasser, jeder große Tropfen zieht dort seine flachen Ringe. Das Wasser steigt mit dem Fortschritt, das fertige Bild
   taucht mit ihm auf. Gerechnet wird nur im Grafikteil: die Antwort daneben läuft ungestört weiter.
   regen({ ratio, text }) → { el, text(t), stand(0…1), zeige(bild), weg() } */
const VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const FRAG = `precision highp float;uniform vec2 g;uniform float t,k,n;
const float P=6.,S=.2126;
float z1(float x){return fract(sin(x*127.1+3.7)*43758.5453);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,g.y*k-gl_FragCoord.y)/k, o=mod(g*.5,P), z=floor((p-o+P*.5)/P)*P+o;
  float ober=g.y*(1.-n)+2.6*sin(z.x*.045+t*1.5)+1.6*sin(z.x*.021-t*1.1), tief=z.y-ober;
  vec2 u=normalize(vec2(-S,1.)); float a=0., ruhe=.17;
  if(tief<-3.){
    /* feiner Regen: jede Spalte fällt in ihrem eigenen Takt, weiter hinten blasser */
    float sp=floor((z.x+z.y*S)/P+.5), h=z1(sp), w=150.+130.*z1(sp+9.), v=120.+110.*h;
    float b=mod(t*v+h*900.-z.y,w), fern=.34+.76*z1(sp+31.)*z1(sp+31.);
    a=exp(-b/25.)*fern*step(.2,z1(sp+floor((t*v+h*900.-z.y)/w)*7.3));
  } else { u=vec2(1.,0.); ruhe=.21+.1*exp(-max(tief,0.)/16.); a=.62*exp(-tief*tief/26.); }
  /* große Tropfen: erst fallen, dann Ringe an derselben Stelle, von schräg oben gesehen */
  for(int i=0;i<7;i++){
    float j=float(i), T=2.3+.9*z1(j+2.), x=t/T+z1(j+5.), nr=floor(x), e=fract(x)*T, r1=z1(nr*13.1+j*3.7), r2=z1(nr*7.7+j*9.1);
    vec2 c=vec2(g.x*(.06+.88*r1),0.); c.y=g.y*(1.-n)+5.+r2*r2*max(g.y*n-16.,4.); float fall=.42;
    if(e<fall){ if(tief<-3.||z.y<c.y){ float y=c.y*(e/fall); vec2 q=z-vec2(c.x+(c.y-y)*S,y); float hinten=-q.y;
      if(abs(q.x+q.y*S)<P*.62&&hinten>-3.){ float m=exp(-hinten/34.); if(m>a){a=m;u=normalize(vec2(-S,1.));} } } }
    else if(tief>=-3.){ float s=(e-fall)/(T-fall), R=s*(34.+46.*r2); vec2 q=(z-c)*vec2(1.,2.7); float d=length(q)+.001;
      float m=(exp(-pow((d-R)/6.5,2.))+.55*exp(-pow((d-R*.55)/5.,2.)))*pow(1.-s,1.25)*1.2;
      if(m>a){a=m;u=normalize(vec2(-q.y*2.7,q.x)+vec2(.001,0.));} }
  }
  a=min(a,1.);
  vec2 rd=min(p,g-p); float rand=smoothstep(0.,26.,min(rd.x,rd.y)+6.);
  vec2 q=p-z; float x=abs(dot(q,u)), y=abs(dot(q,vec2(-u.y,u.x))), h=mix(.8,2.5,a);
  float e=length(vec2(max(x-h,0.),y))-.5, f=1.-smoothstep(-.5/k,.5/k+.12,e);
  gl_FragColor=vec4(1.)*f*mix(ruhe,1.,a)*rand;
}`;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const VERH = { "1:1": 1, "3:4": 3 / 4, "4:3": 4 / 3, "9:16": 9 / 16, "16:9": 16 / 9 };

export function regen({ ratio = "", text = "", cls = "" } = {}) {
  const el = document.createElement("div"), feld = document.createElement("div"), zeile = document.createElement("p");
  el.className = `regen${cls ? ` ${cls}` : ""}`; feld.className = "rg-feld"; zeile.className = "rg-text"; el.setAttribute("role", "status");
  const v = VERH[ratio] || Number(ratio) || 0; if (v) feld.style.aspectRatio = String(v);
  zeile.textContent = text; zeile.hidden = !text; el.append(feld, zeile);
  let cv = null, gl = null, u = {}, raf = 0, last = 0, t = 3 + Math.random() * 40, sicht = false, ende = false, hoch = .1, ziel = null, seit = 0, auf = null;
  function bauen() {
    cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); feld.prepend(cv);
    gl = cv.getContext("webgl", { alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: "low-power" }); if (!gl) return false;
    const p = gl.createProgram();
    for (const [art, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(art); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("Regen:", gl.getProgramInfoLog(p)); gl = null; return false; }
    gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of "gtkn") u[n] = gl.getUniformLocation(p, n);
    return true;
  }
  function malen() {
    const b = feld.clientWidth, h = feld.clientHeight, k = Math.min(devicePixelRatio || 1, 2); if (!b || !h) return;
    const w = Math.round(b * k), y = Math.round(h * k); if (cv.width !== w || cv.height !== y) { cv.width = w; cv.height = y; gl.viewport(0, 0, w, y); }
    gl.uniform2f(u.g, b, h); gl.uniform1f(u.t, t); gl.uniform1f(u.k, k); gl.uniform1f(u.n, hoch); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  /* Verlässt das Feld den Bildschirm (Chat gewechselt, weggescrollt), gibt es den Grafikspeicher zurück und baut sich bei Bedarf neu */
  function aus() { cancelAnimationFrame(raf); raf = 0; gl?.getExtension("WEBGL_lose_context")?.loseContext(); gl = null; cv?.remove(); cv = null; }
  function bild(jetzt) {
    raf = 0; if (!sicht || ende || !gl) return;
    raf = requestAnimationFrame(bild); if (auf) { auf(jetzt); return; } if (jetzt - last < 30) return;   /* 30 Bilder je Sekunde reichen */
    const dt = Math.min(.1, (jetzt - (last || jetzt - 33)) / 1000); t += dt; seit += dt; last = jetzt;
    /* Wasserstand: nach Fortschritt, wenn es einen gibt, sonst nach Zeit (ein Bild braucht meist 8 bis 15 s); er wird nie ganz voll */
    hoch += ((ziel ?? .1 + .52 * (1 - Math.exp(-seit / 13))) - hoch) * (1 - Math.exp(-dt * 1.6)); malen();
  }
  const los = () => { if (ende || !sicht || document.hidden) return; if (!gl && !bauen()) return; malen(); if (!raf && !calm()) { last = 0; raf = requestAnimationFrame(bild); } };
  const io = new IntersectionObserver((e) => { sicht = e[e.length - 1].isIntersecting; if (sicht) los(); else aus(); }, { rootMargin: "60px" }); io.observe(feld);
  const vis = () => los(); document.addEventListener("visibilitychange", vis);
  const schluss = () => { ende = true; aus(); io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  return {
    el,
    text(x) { if (zeile.textContent !== x) zeile.textContent = x; zeile.hidden = !x; },
    form(r) { if (r && !feld.style.aspectRatio) feld.style.aspectRatio = r; },
    stand(x) { ziel = .1 + .56 * Math.min(1, Math.max(0, x)); },
    /* Das Wasser steigt bis oben, das fertige Bild taucht mit der Wasserlinie auf */
    async zeige(im) {
      const n = new Image(); n.alt = im.title || ""; n.src = im.url; await n.decode().catch(() => {});
      if (im.w && im.h) feld.style.aspectRatio = `${im.w} / ${im.h}`;
      zeile.hidden = true;
      if (calm() || !gl || !raf) { feld.append(n); return schluss(); }   /* gerade nicht zu sehen: einfach hinstellen */
      const von = hoch, t0 = performance.now(), b = feld.clientWidth, h = feld.clientHeight; n.style.clipPath = "inset(100% 0 0 0)"; feld.append(n);
      auf = (jetzt) => {
        const s = Math.min(1, (jetzt - t0) / 1100), e = s < .5 ? 4 * s ** 3 : 1 - (-2 * s + 2) ** 3 / 2; t += .016; hoch = von + (1.04 - von) * e; malen();
        const p = []; for (let i = 0; i <= 24; i++) { const x = b * i / 24; p.push(`${x.toFixed(1)}px ${(h * (1 - hoch) + 2.6 * Math.sin(x * .045 + t * 1.5) + 1.6 * Math.sin(x * .021 - t * 1.1)).toFixed(1)}px`); }
        n.style.clipPath = `polygon(${p.join(",")},${b}px ${h}px,0 ${h}px)`;
        if (s >= 1) { n.style.clipPath = ""; schluss(); }
      };
    },
    weg() { schluss(); el.remove(); },
  };
}
