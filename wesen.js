/* Yǔs Figur: ein kleines 3D-Wesen, live berechnet (WebGL, ohne Bilder und ohne Bibliothek).
   Vier Figuren in einem Bauplan, je Figur wird nur ihr eigener Teil übersetzt. Die früheren stehen im Git-Verlauf (bis 7.11, Klee bis 7.12).
   createWesen(canvas, { art, still }) → { enter, mood, look, poke, pegel, stop, start, destroy, ok }
   mood: "ruhe" schaut sich um und tut ab und zu etwas von selbst (zwinkern, Kopf neigen, sich strecken, eine Drehung),
   "arbeit" bewegt sich in der eigenen Art, "hoert" neigt sich vor und geht mit der Stimme mit (pegel), "froh" hüpft einmal.
   Passiert lange nichts, schläft es ein (und zeichnet dann nur noch jedes dritte Bild); jede Berührung weckt es. */
const VERT = "attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}";

/* ---------- Vier Figuren: glatte, seidenmatte Körper aus einfachen Formen ----------
   koerper = Form · farbe = Grundton an der Stelle · augen = Mitte zwischen den Augen (x,y), halber Abstand */
export const ARTEN = ["fuenf", "traene", "jade", "koi"];
const WEICH = {
  /* Hauptfigur seit 7.1, Umriss von Ehsan: eine Kuppe oben, zwei seitlich, zwei unten. Weiß und matt, dieselben Augen wie die anderen */
  fuenf: `
float koerper(vec3 p){
  p.y+=.02; float w=.010*sin(uT*1.8)+uW*.03*sin(uT*5.); vec3 k=vec3(1.,1.,1.12); float d=length((p-vec3(0,-.02,.05))*k)-.54;
  d=smin(d,length((p-vec3(0,.43+w,0))*k)-.375,.11); d=smin(d,length((p-vec3(-.47,.10,0))*k)-.365,.11); d=smin(d,length((p-vec3(.47,.10,0))*k)-.365,.11);
  return smin(d,smin(length((p-vec3(-.30,-.40,0))*k)-.355,length((p-vec3(.30,-.40,0))*k)-.355,.10),.11);
}
vec3 farbe(vec3 p){ return mix(vec3(.87,.92,.95),vec3(.985,.99,1.),smoothstep(-.75,-.05,p.y)); }
const vec3 AUGE=vec3(.0,.0,.155);`,
  /* 云 (Wolke) als weicher Körper, nur für das App-Icon, ohne Augen */
  zeichenyun: `
float koerper(vec3 p){
  p.y-=.03; float r=.125, d=kap(p,vec3(-.40,.58,0),vec3(.40,.58,0),r); d=min(d,kap(p,vec3(-.76,.16,0),vec3(.76,.16,0),r));
  float k=kap(p,vec3(-.10,.16,0),vec3(-.46,-.52,0),r); k=smin(k,kap(p,vec3(-.46,-.52,0),vec3(.46,-.52,0),r),.10); d=smin(d,k,.10);
  return smin(d,kap(p,vec3(.26,-.14,.02),vec3(.60,-.70,.02),r),.06);
}
vec3 farbe(vec3 p){ return vec3(.74,.89,.98); }
const vec3 AUGE=vec3(.0,.0,9.);`,
  /* Tropfen mit gebogener Spitze */
  traene: `
float koerper(vec3 p){
  p.y+=.08; float h=smoothstep(-.1,1.,p.y); p.x-=(.26+.05*sin(uT*1.3)+uW*.05*sin(uT*7.))*h*h;
  float d=length(p-vec3(0,-.18,0))-.62; d=smin(d,length(p-vec3(0,.26,0))-.38,.34); return smin(d,length(p-vec3(0,.66,0))-.15,.36);
}
vec3 farbe(vec3 p){ return vec3(.20,.66,.86); }
const vec3 AUGE=vec3(.0,-.14,.15);`,
  /* Jadedrache: Schlangenkörper im Bogen, goldene Hörner, Ohren, Zacken und Schwanzspitze in Mint */
  jade: `
float horn=9.,kamm=9.;
float koerper(vec3 p){
  float s=uT*1.6, w=.035*sin(s)+uW*.08*sin(uT*5.); vec3 q=p-vec3(-.14,.34+.02*sin(s),.14), h=vec3(abs(q.x),q.yz);
  float d=length(q*vec3(.96,1.05,1.))-.44; d=smin(d,elli(q-vec3(0,-.15,.36),vec3(.25,.13,.18)),.13);
  float b=kap(p,vec3(-.02,.10,0),vec3(.30+w,-.12,-.04),.27); b=smin(b,kap(p,vec3(.30+w,-.12,-.04),vec3(.28-w,-.38,0),.25),.22); b=smin(b,kap(p,vec3(.28-w,-.38,0),vec3(.04,-.58,.01),.235),.24); b=smin(b,kap(p,vec3(.04,-.58,.01),vec3(-.28,-.62,.02),.20),.24); b=smin(b,kap(p,vec3(-.28,-.62,.02),vec3(-.56,-.52+w,.02),.15),.22); b=smin(b,length(p-vec3(-.70,-.40+w,.02))-.09,.24);
  d=smin(d,b,.10);
  kamm=length(p-vec3(.60+w,.04,-.06))-.105; kamm=min(kamm,length(p-vec3(.63+w*.5,-.24,-.06))-.105); kamm=min(kamm,length(p-vec3(.56-w,-.52,-.04))-.10);
  vec3 f=p-vec3(-.78,-.28+w,.02); f.xy=rot(.55+w*2.)*f.xy; kamm=min(kamm,elli(f,vec3(.115,.21,.09)));
  vec3 e=h-vec3(.47,.10,-.08); e.xy=rot(.55+w)*e.xy; kamm=min(kamm,elli(e,vec3(.17,.085,.07)));
  float k; k=kap(h,vec3(.20,.36,0),vec3(.29,.70,-.02),.060); k=smin(k,kap(h,vec3(.25,.53,-.01),vec3(.41,.61,0),.047),.05);
  horn=k-min(d,kamm); kamm-=d; return min(smin(d,kamm+d,.06),k);
}
vec3 farbe(vec3 p){ if(horn<0.) return vec3(.95,.76,.26); vec3 c=mix(vec3(.20,.66,.46),vec3(.66,.90,.62),smoothstep(.02,-.05,kamm));
  vec2 n=vec2(abs(p.x+.14)-.075,p.y-.19); return mix(c,vec3(.07,.32,.23),smoothstep(.028,.018,length(n))*step(.3,p.z)); }
const vec3 AUGE=vec3(-.14,.42,.140);`,
  /* Koi: Körper wie ein Komma, Flossen und Flecken hell, der Schwanz führt */
  koi: `
float zug(float y){ float k=smoothstep(.30,-1.,y); return .50*k*k+(.05*sin(uT*1.5+y*2.)+uW*.12*sin(uT*5.+y*2.6))*k; }
float koerper(vec3 p){
  p=(p+vec3(.10,-.05,0))/1.02; p.x-=zug(p.y); vec3 h=vec3(abs(p.x),p.yz);
  float d=length((p-vec3(0,.34,0))*vec3(1.,1.03,1.05))-.56; d=smin(d,length(p-vec3(0,-.06,0))-.42,.32); d=smin(d,length(p-vec3(0,-.36,0))-.25,.28); d=smin(d,length(p-vec3(0,-.60,0))-.13,.20);
  float s=.10*sin(uT*2.)+uW*.22*sin(uT*7.);
  vec3 f=h-vec3(.58,-.02,.04); f.xy=rot(-.62+s)*f.xy; float k=elli(f,vec3(.25,.155,.085));
  vec3 g=h-vec3(.17,-.80,0); g.xy=rot(-.72-s*.5)*g.xy; k=min(k,elli(g,vec3(.27,.135,.085))); teil=k-d; d=smin(d,k,.09);
  return d*1.02;
}
vec3 farbe(vec3 p){
  p=(p+vec3(.10,-.05,0))/1.02; p.x-=zug(p.y); vec3 r=vec3(.97,.44,.27), w=vec3(1.,.94,.88);
  float a=length((p.xy-vec2(.02,.86))*vec2(1.,1.1))-.26, b=length((p.xy-vec2(.27,-.06))*vec2(1.,.8))-.19, c=length((p.xy-vec2(-.21,-.36))*vec2(1.,.8))-.14;
  float m=smoothstep(.015,-.015,min(a,min(b,c))); m=max(m,smoothstep(-.02,-.12,teil)*.9);
  return mix(r,w,m);
}
const vec3 AUGE=vec3(-.08,.36,.155);`,
};
/* Licht nach der Aufnahme vom 30.12.2026 gemessen: sehr hell, vom Licht zum Schatten nur rund 17 %, ein weicher Glanz oben links, matte schwarze Augen */
const fragWeich = (art) => `precision highp float;varying vec2 v;
uniform float uT,uW,uB,uF,uJ,uP;uniform vec2 uL;uniform mat3 uM;uniform vec3 uS,uZ;uniform vec2 uO;   /* uZ: Seite des Zwinkerns (-1/0/1), wie offen dieses Auge ist, Augengröße */
float teil=9.;
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float kap(vec3 p,vec3 a,vec3 b,float r){vec3 g=p-a,h=b-a;return length(g-h*clamp(dot(g,h)/dot(h,h),0.,1.))-r;}
float elli(vec3 p,vec3 r){float k=length(p/r);return k*(k-1.)/length(p/(r*r));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
${WEICH[art]}
float map(vec3 p){ p=uM*(p-vec3(uO,0.))/uS; float d=koerper(p); return (uF<.999?mix(length(p)-.46,d,uF):d)*min(uS.x,uS.y); }
void main(){
  if(dot(v,v)>1.2){gl_FragColor=vec4(0);return;}
  vec3 o=vec3(v*1.22,1.6),p=o; float t=0.,d=1.,m=9.,b=0.;
  for(int i=0;i<72;i++){ p.z=o.z-t; d=map(p); if(d<m){m=d;b=t;} if(d<.0012||t>3.2) break; t+=d*.82; }
  float a=1.-smoothstep(.0013,.0013+uP*1.5,m); if(a<=0.){gl_FragColor=vec4(0);return;}
  for(int i=0;i<3;i++) b+=map(vec3(o.xy,o.z-b))*step(m,.0013);   /* genau auf die Fläche, sonst sieht man Ringe */
  p.z=o.z-b; vec2 e=vec2(.007,-.007); vec3 n=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));
  float ao=clamp(map(p+n*.16)/.16,0.,1.); map(p);
  vec3 q=uM*(p-vec3(uO,0.))/uS, c=farbe(q), l=normalize(vec3(-.50,.62,.60));
  float D=smoothstep(-.55,.95,dot(n,l)), g=max(dot(reflect(-l,n),vec3(0,0,1)),0.);
  vec3 f=mix(c*mix(vec3(1.),c,.30)*vec3(.80,.80,.86),c*1.02,D);
  f*=mix(.84,1.,smoothstep(.1,.9,ao)); f=mix(f,vec3(1.),.20*pow(D,3.)); f=mix(f,vec3(1.,1.,.985),(pow(g,12.)*.24+smoothstep(.92,1.,g)*.20)*smoothstep(.75,1.,ao));
  /* Augen: Ovale, beim Blinzeln flach und nach unten gebogen, vor Freude nach oben */
  vec2 w=q.xy-AUGE.xy-uL*vec2(.105,.060); float zw=step(.5,uZ.x*sign(w.x)); w.x=abs(w.x)-AUGE.z;
  if(q.z>0.&&n.z>.05){
    float z=uJ>.5?1.:1.-smoothstep(.0,.75,mix(uB,min(uB,uZ.y),zw));
    vec2 r=mix(vec2(.063,.101)*uZ.z,vec2(.084,.027),z);
    w.y+=(uJ>.5||zw>.5?1.:-1.)*z*(w.x*w.x*6.5-.016);
    float s=(length(w/r)-1.)*min(r.x,r.y), x=(1.-smoothstep(-.004,.005,s))*smoothstep(.7,1.,uF);
    vec3 s0=vec3(.062)+vec3(.30)*smoothstep(.36,.0,length((w/r-vec2(-.42,.58))*vec2(1.3,1.)))*(1.-z); f=mix(f,s0,x);
  }
  f+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;   /* gegen Stufen im weichen Verlauf */
  gl_FragColor=vec4(clamp(f,0.,1.)*a,a);
}`;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* ruhig: etwas kleinere Bewegungen und öfter blinzeln, für die kleine Figur über dem Chat */
export function createWesen(cv, { art = "fuenf", still = false, ruhig = false } = {}) {
  /* Eigener Takt der Hauptfigur (Ehsans Blatt vom 30.12.2026): atmet 2,5 px auf 100 px im 3,5-Sekunden-Takt, blinzelt alle 5 bis 8 s für 0,15 s, federt beim Antippen auf 1,05 */
  const RUHE = art === "fuenf";
  const MASS = ruhig ? .82 : 1, TAKT = ruhig ? .5 : 1, LID = RUHE ? .075 : .12, ATEM = RUHE ? [.061, 2 * Math.PI / 3.5] : [.035 * MASS, 1.5];
  let gl = null, pr = null, u = {}, raf = 0, on = false, seen = true, last = 0, t = Math.random() * 20, dead = false;
  /* Federn: Wert, Tempo, Ziel */
  const F = (x, k = 90, c = 12) => ({ x, v: 0, to: x, k, c });
  const s = { yaw: F(0, 60, 11), pit: F(0, 60, 11), rol: F(0, 60, 9), y: F(0, 80, 10), sq: F(0, 220, 13), size: F(1, 90, 11), form: F(1, 70, 12), x: F(0, 80, 10), lx: F(0, 140, 18), ly: F(0, 140, 18), w: F(0, 30, 11) };
  let blinkAt = 1.5, blink = 1, lookAt = 1, joy = 0, mood = "ruhe", held = 0;
  /* Leben: Zwinkern (Seite, Zeit), ganze Drehung (Richtung, Fortschritt), Müdigkeit 0…1, nächste eigene Regung */
  const NICKERCHEN = 90, WINK = .46, DREH = 1.2;
  let winkS = 0, winkT = 0, drehR = 0, drehT = 0, muede = 0, wach = t, tunAt = t + 5, gedreht = t, letzt = -1, bilder = 0;
  const auge = F(1, 120, 16);
  /* Knautschen (Hauptfigur, nach der Aufnahme vom 30.12.2026, 22:41 gemessen): streckt sich, sackt auf den Füßen zusammen, hält kurz mit flachen Augen,
     federt hoch und wackelt links und rechts aus. Je Stufe: Zeit, Stauchung (+ flach, − gestreckt), Blick x/y, Neigung, wie offen die Augen sind */
  const KNAUTSCH = [[0, 0, 0, 0, 0, 1], [.38, -.13, 0, .12, 0, 1], [.52, .2, 0, -.1, 0, .3], [.88, .2, 0, -.1, 0, .3], [1.05, -.05, -.25, .2, 0, 1], [1.32, .06, -.5, -.45, -.13, 1], [1.62, -.05, -.3, .3, -.1, 1],
    [1.88, .08, 0, -.3, 0, 1], [2.1, -.04, .4, .35, .1, 1], [2.38, .06, .45, -.3, .1, 1], [2.75, 0, 0, 0, 0, 1]];
  /* Zurück aus dem Blatt: strecken, platt, liegen, hoch, lachen */
  const PLATT = [[0,0,0,0,0,1],[.28,-.12,0,.2,0,1],[.6,.30,0,-.3,0,.45],[.95,.30,0,-.3,0,.45],[1.15,-.07,0,.1,0,1],[1.35,.02,0,0,0,1],[1.55,0,0,0,0,1]];
  let platt = -1, spinT = -1, obenT = -1;
  let knT = -1, knG = 1, knLid = 1, blickN = 0;
  const knautsche = (g = 1) => { if (knT >= 0) return; knT = 0; knG = g; };
  const weich = (x) => x * x * x * (x * (6 * x - 15) + 10);
  const zwinker = (seite = Math.random() < .5 ? -1 : 1) => { winkS = seite; winkT = WINK; s.rol.v += seite * -1.1; s.sq.v += .5; };
  const drehe = (r = Math.random() < .5 ? -1 : 1) => { if (drehT > 0) return; drehR = r; drehT = DREH; gedreht = t; s.y.v += 1; s.sq.v -= 1.6; };
  const nick = () => { s.rol.to = (Math.random() < .5 ? -1 : 1) * .2; held = 1.3; };
  const streck = () => { s.sq.v -= 2.4; s.y.v += .5; };
  const doppelt = () => { blinkT = LID * 2; blinkAt = t + LID * 2 + .1; };
  /* Was es von selbst tut, nie zweimal hintereinander dasselbe, eine Drehung höchstens alle 40 s */
  const REGUNG = RUHE ? [() => { obenT = 0; }, doppelt, () => { obenT = 0; }, doppelt] : [zwinker, nick, doppelt, zwinker, streck, () => (t - gedreht > 40 ? drehe() : nick())];
  const wecken = () => { wach = t; if (muede > .3) { s.sq.v -= 2; s.y.v += .8; blinkT = LID * 2; } muede = 0; };

  function build() {
    gl = cv.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power", preserveDrawingBuffer: still });
    if (!gl) return false;
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    pr = gl.createProgram();
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, fragWeich(art));
    gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn("Wesen:", gl.getShaderInfoLog(fs)); gl = null; return false; }
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    { const a = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); }
    for (const n of ["uT", "uW", "uB", "uF", "uJ", "uP", "uL", "uM", "uS", "uO", "uZ"]) u[n] = gl.getUniformLocation(pr, n);
    return true;
  }
  /* Doppelt so fein gezeichnet wie angezeigt: beim Verkleinern glätten sich alle Kanten, auch die innerhalb der Figur (Stiel, Augen).
     Kommt das Gerät dauerhaft unter 25 Bilder je Sekunde, geht es einfach fein weiter */
  let fein = 2, lahm = 0;
  const size = () => {
    const px = Math.min(720, Math.round((cv.clientWidth || 100) * Math.min(devicePixelRatio || 1, 3)) * fein);
    if (cv.width !== px) { cv.width = cv.height = px; gl.viewport(0, 0, px, px); }
    return px;
  };
  function draw() {
    const px = size(), gier = s.yaw.x + (drehT > 0 ? drehR * 2 * Math.PI * weich(1 - drehT / DREH) : 0), [cy, sy] = [Math.cos(gier), Math.sin(gier)], [cx, sx] = [Math.cos(s.pit.x), Math.sin(s.pit.x)], [cz, sz] = [Math.cos(s.rol.x), Math.sin(s.rol.x)];
    /* Drehung in Spalten für GLSL: Welt → Figur */
    const R = [cz * cy, sz * cx + cz * sy * sx, sz * sx - cz * sy * cx, -sz * cy, cz * cx - sz * sy * sx, cz * sx + sz * sy * cx, sy, -cy * sx, cy * cx];
    gl.uniformMatrix3fv(u.uM, false, R);
    const g = Math.max(.02, s.size.x), q = s.sq.x;
    gl.uniform3f(u.uS, g * (1 + q * .5), g * (1 - q), g * (1 + q * .5)); gl.uniform2f(u.uO, s.x.x, s.y.x - (RUHE ? q * .78 * g : 0));   /* die Hauptfigur steht: gestaucht wird sie von den Füßen aus */
    gl.uniform1f(u.uT, t); gl.uniform1f(u.uW, s.w.x); gl.uniform1f(u.uB, Math.min(blink, 1 - muede, knLid));
    if (u.uZ) { const p = winkT > 0 ? 1 - winkT / WINK : 1; gl.uniform3f(u.uZ, winkT > 0 ? winkS : 0, p < .22 ? 1 - p / .22 : p > .74 ? (p - .74) / .26 : 0, auge.x); } gl.uniform1f(u.uF, Math.min(1, Math.max(0, s.form.x))); gl.uniform1f(u.uJ, joy > 0 ? 1 : 0); gl.uniform1f(u.uP, 2.44 / px);
    gl.uniform2f(u.uL, s.lx.x, s.ly.x);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function step(dt) {
    t += dt; joy = Math.max(0, joy - dt); held = Math.max(0, held - dt);
    winkT = Math.max(0, winkT - dt); drehT = Math.max(0, drehT - dt);
    const ruht = mood === "ruhe" && !joy, schlaeft = ruht && ruhig && t - wach > NICKERCHEN;
    muede += ((schlaeft ? 1 : 0) - muede) * (1 - Math.exp(-dt * (schlaeft ? .9 : 9))); if (muede < .001) muede = 0;
    if (t > tunAt) {
      tunAt = t + 6 + Math.random() * 8;
      if ((ruht || (RUHE && mood === "arbeit")) && !schlaeft && !held && knT < 0) { let i; do i = Math.floor(Math.random() * REGUNG.length); while (i === letzt); letzt = i; REGUNG[i](); }
    }
    if (schlaeft) { s.pit.to = -.10; s.rol.to = .06; s.yaw.to = 0; s.lx.to = s.ly.to = 0; lookAt = t + 1; }
    if (RUHE && mood !== "hoert" && t > lookAt && !held && knT < 0) {   /* schaut in die Mitte, dann zur einen Seite, zur anderen und zurück */
      if (!blickN) seite = Math.random() < .5 ? -1 : 1;
      const [x, y, dauer] = [[seite * .9, -.12, 1.2], [-seite * .9, -.08, 1], [0, 0, 2.2 + Math.random() * 3]][blickN]; blickN = (blickN + 1) % 3; look(x, y); lookAt = t + dauer;
    } else if (t > lookAt && !held && knT < 0) {   /* schaut sich in unregelmäßigen Abständen um */
      lookAt = t + (1.6 + Math.random() * 2.6) * (ruhig ? .8 : 1);
      const x = Math.random() * 2 - 1, y = Math.random() * 1.2 - .5; if (mood === "hoert") look(x * .16, -.18 + y * .1); else look(x * .8, y * .7);
    }
    if (t > blinkAt) { blinkAt = t + (RUHE ? 5 + Math.random() * 3 : (2.2 + Math.random() * 3.4) * TAKT); blinkT = LID * 2; }
    if (blinkT > 0) { blinkT -= dt; blink = Math.abs(blinkT / LID - 1); if (blinkT <= 0) blink = 1; }
    s.y.to = ATEM[0] * Math.sin(t * (muede > .5 ? .9 : ATEM[1])) + (mood === "arbeit" && !RUHE ? .03 * Math.sin(t * 5) : 0);
    s.w.to = mood === "arbeit" && !RUHE ? 1 : 0; auge.to = mood === "hoert" ? 1.12 : 1;
    if (mood !== "hoert") { s.sq.to = muede > .5 ? .03 * Math.sin(t * .9) : 0; if (s.form.to === 1) s.size.to = t < puls ? 1.05 : 1; }
    if (knT >= 0) {
      knT += dt; const i = KNAUTSCH.findIndex((k) => k[0] > knT);
      if (i < 0 || mood === "hoert") { knT = -1; knLid = 1; blickN = 0; if (mood !== "hoert") { look(0, 0); lookAt = t + 1.5; } }
      else { const a = KNAUTSCH[i - 1], b = KNAUTSCH[i], p = (knT - a[0]) / (b[0] - a[0]), e = p * p * (3 - 2 * p), z = (n) => a[n] + (b[n] - a[n]) * e;
        s.sq.to = z(1) * knG; look(z(2) * knG, z(3) * knG); s.rol.to = z(4) * knG; knLid = 1 - (1 - z(5)) * knG; }
    }
    if (platt >= 0) {
      platt += dt; const i = PLATT.findIndex((k) => k[0] > platt);
      if (i < 0) { platt = -1; knLid = 1; joy = 1.6; look(0, 0); lookAt = t + 2; blickN = 0; }
      else { const a = PLATT[i - 1], b = PLATT[i], p = (platt - a[0]) / (b[0] - a[0]), e = p * p * (3 - 2 * p), z = (n) => a[n] + (b[n] - a[n]) * e;
        s.sq.to = z(1); look(z(2), z(3)); knLid = z(5); held = .3; }
    }
    if (spinT >= 0) {   /* Abschicken: kurz hochsehen, einmal ganz herum, dann ein Hopser nach rechts oben */
      const vor = spinT; spinT += dt; held = .5; const bei = (x) => vor < x && spinT >= x;
      if (bei(.01)) look(0, .7); if (bei(.55)) look(.5, 0); if (bei(.75)) drehe(1);
      if (bei(1.9)) { s.x.to = .2; s.y.v += 1.7; look(0, .2); } if (bei(2.45)) { s.x.to = 0; look(0, 0); }
      if (spinT > 3) { spinT = -1; lookAt = t + 2.5; blickN = 0; }
    }
    if (obenT >= 0) {   /* nachdenklich nach oben: links, dann rechts, zurück */
      const vor = obenT; obenT += dt; held = .5; const bei = (x) => vor < x && obenT >= x;
      if (bei(.01)) look(-.75, .9); if (bei(1.3)) look(.75, .9); if (bei(3.1)) look(-.4, .7); if (bei(3.6)) look(0, 0);
      if (obenT > 3.9) { obenT = -1; lookAt = t + 2.5; blickN = 0; }
    }
    for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n--;) for (const f of FEDERN) { f.v += ((f.to - f.x) * f.k - f.v * f.c) * h; f.x += f.v * h; }
  }
  let stupser = 0, puls = 0, seite = 1;
  const FEDERN = [...Object.values(s), auge];
  let blinkT = 0, takt = 0;
  const look = (x, y) => { s.yaw.to = -x * .42 * MASS; s.pit.to = y * .26 * MASS; s.rol.to = x * .07; s.lx.to = x; s.ly.to = y; };
  function frame(now) {
    raf = 0; if (!on || !seen || dead) return;
    /* Höchstens 60 Bilder je Sekunde, auch wenn Safari mit 120 läuft: die Figur bewegt sich ruhig, mehr sähe man nicht, kostete aber doppelt Akku */
    if (now - takt < 12) { raf = requestAnimationFrame(frame); return; } takt = now;
    if (muede > .95 && ++bilder % 3) { raf = requestAnimationFrame(frame); return; }   /* schläft: ein Drittel der Bilder genügt */
    if (fein > 1 && last && muede < .5) { lahm = now - last > 40 ? lahm + 1 : Math.max(0, lahm - 2); if (lahm > 24) fein = 1; }
    const dt = Math.min(.05, (now - (last || now - 16)) / 1000); last = now; step(dt); draw();
    raf = requestAnimationFrame(frame);
  }
  const run = () => { if (!raf && on && seen && gl && !dead) { last = 0; raf = requestAnimationFrame(frame); } };
  const ok = build();
  const io = ok && "IntersectionObserver" in window ? new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; run(); }) : null;
  io?.observe(cv);
  const vis = () => { seen = !document.hidden; run(); };
  document.addEventListener("visibilitychange", vis);
  cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; gl = null; });
  cv.addEventListener("webglcontextrestored", () => { if (!dead && build()) run(); });
  if (ok) { step(.016); draw(); }
  return {
    ok,
    start() { on = !calm() && !still; if (ok && !on) draw(); run(); },
    stop() { on = false; cancelAnimationFrame(raf); raf = 0; },
    /* Auftritt: steigt als kleine Kugel aus der Tableiste auf und faltet sich dann auf */
    enter() {
      if (!ok || calm()) return;
      Object.assign(s.form, { x: 0, v: 0, to: 0 }); Object.assign(s.size, { x: .3, v: 0, to: .62 }); Object.assign(s.y, { x: -.5, v: 1.2 }); s.sq.v = -2.4;
      setTimeout(() => { s.form.to = 1; s.size.to = 1; s.sq.v = 2.2; }, 380);
      held = 1.3; look(.35, .2);
    },
    mood(m) {
      if (m !== mood || m === "froh") wecken();
      mood = m; if (m === "hoert") { held = 0; look(0, -.2); lookAt = t + 1.5; }
      if (m === "froh") { mood = "ruhe"; joy = 1.5; s.y.v = 2.6; s.sq.v = -3; if (!RUHE && Math.random() < .5) drehe(); }
    },
    senden() { wecken(); knT = -1; platt = -1; obenT = -1; spinT = 0; },
    zurueck() { wecken(); knT = -1; spinT = -1; obenT = -1; joy = 0; platt = 0; },
    oben() { wecken(); spinT = -1; obenT = 0; },
    look(x, y) { wecken(); held = 1.4; blickN = 2; look(x, y); },
    /* Angetippt: die Hauptfigur knautscht sich, die anderen beim ersten Mal mit einem Freudenhüpfer, dann im Wechsel Drehung und Zwinkern */
    poke() { wecken(); if (RUHE) { puls = t + .16; knautsche(1); return; } const n = stupser++ % 3; if (n === 1) { drehe(); return; } if (n === 2) { zwinker(); s.y.v += .9; return; } joy = .9; s.sq.v = 5; s.y.v = 1.1; },
    /* Lautstärke 0…1 beim Diktieren: es wächst und streckt sich mit der Stimme */
    pegel(v) { if (mood !== "hoert") return; s.size.to = 1 + v * .07; s.sq.to = -v * .09; },
    pose(p) { for (const k in p) if (s[k]) { s[k].x = s[k].to = p[k]; s[k].v = 0; } if (p.t !== undefined) t = p.t; if (p.blink !== undefined) blink = p.blink; if (p.joy) joy = p.joy; if (p.wink) { winkS = p.wink; winkT = WINK * .5; } if (p.muede !== undefined) muede = p.muede; if (p.dreh !== undefined) { drehR = 1; drehT = DREH * (1 - p.dreh); } if (ok) draw(); },
    destroy() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener("visibilitychange", vis); gl?.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}
