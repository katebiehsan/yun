/* Yǔs Figur: ein kleines 3D-Wesen, live berechnet (WebGL, ohne Bilder und ohne Bibliothek).
   Sechs Entwürfe in einem Bauplan, je Figur wird nur ihr eigener Teil übersetzt.
   createWesen(canvas, { art, still }) → { enter, mood, look, poke, stop, start, destroy, ok }
   mood: "ruhe" schaut sich um, "arbeit" bewegt sich in der eigenen Art, "froh" hüpft einmal. */
export const ARTEN = ["tropfen", "zeichen", "drache", "schirm", "koi", "laterne"];

const FORMEN = {
  /* Tropfen: runder Bauch, die Spitze biegt sich im Wind */
  tropfen: `
float form(vec3 p){
  float h=smoothstep(-.1,1.,p.y); p.x-=(.2+.12*sin(uT*1.3))*h*h; p.y*=1.-.05*uW*sin(uT*7.);
  float d=length(p-vec3(0,-.24,0))-.6;
  d=smin(d,length(p-vec3(0,.24,0))-.34,.3);
  d=smin(d,length(p-vec3(0,.56,0))-.17,.24);
  return smin(d,length(p-vec3(0,.84,0))-.045,.2);
}
vec3 farbe(vec3 p,vec3 n){
  vec3 c=mix(vec3(.30,.55,.68),vec3(.80,.93,.98),smoothstep(-.9,.8,p.y+n.y*.35));
  float w=smoothstep(.02,.0,abs(length(p.xy-vec2(-.26,.06))-.13)-.012)*step(0.,p.z)*step(p.x,-.26)*step(.04,p.y);
  return mix(c,vec3(1),w*.8);
}
vec4 augen(vec2 p){ return vec4(abs(p.x)-.23,p.y+.23,.062,.074); }`,
  /* Zeichen: das Schriftzeichen 雨 (Regen) als Gesicht, die vier Tropfen im Fenster sind die Augen */
  zeichen: `
float form(vec3 p){
  float d=box(p-vec3(0,-.2,0),vec3(.47,.39,.06),.17);
  float t=kap(p,vec3(-.52,.68,0),vec3(.52,.68,0),.092);
  t=smin(t,kap(p,vec3(0,.68,0),vec3(0,.3,0),.078),.07);
  d=smin(d,t,.07);
  float m=box(p-vec3(0,-.62,.27),vec3(.415,.74,.03),.09);   /* unten offen wie im Schriftzeichen */
  d=max(d,-m); return min(d,box(p-vec3(0,-.2,.07),vec3(.028,.42,.05),.03));
}
float tropfen(vec2 p,vec2 c,float ph){
  float f=uW*fract(uT*.9+ph); c.y-=f*.2; float a=mix(1.,smoothstep(0.,.2,f)*smoothstep(1.,.7,f),step(.01,uW));
  p-=c; p.x-=p.y*-.28; p.y/=max(uB,.12);
  return smoothstep(.012,-.012,length(vec2(p.x,p.y-clamp(p.y,-.055,.055)))-.045)*a;
}
vec3 farbe(vec3 p,vec3 n){
  vec3 c=mix(vec3(.60,.65,.70),vec3(.97,.98,1.),smoothstep(-.7,.8,p.y+n.y*.3));
  if(p.z>.05&&p.z<.20&&abs(p.x)<.52&&abs(p.x)>.058&&p.y<.22&&n.z>.6){
    c=vec3(.055,.075,.10);
    vec2 l=vec2(uL.x*.05,uL.y*.04); float g=0.;
    for(int i=0;i<2;i++){ float k=float(i)*2.-1.; g+=tropfen(p.xy,vec2(k*.23,-.05)+l,.0+k*.13)+tropfen(p.xy,vec2(k*.23,-.31)+l,.5+k*.13); }
    glut=min(g,1.); c=mix(c,vec3(.60,.86,.97),glut);
  }
  return c;
}
vec4 augen(vec2 p){ return vec4(9); }`,
  /* Drache: in China bringen Drachen den Regen. Er schlängelt sich, die Hörner sind Zweige */
  drache: `
float form(vec3 p){
  float s=uT*(1.6+uW*3.); vec3 q=p-vec3(0,.34,.14);
  float d=length(q*vec3(.92,1.04,1.))-.38;
  d=smin(d,length((q-vec3(0,-.15,.25))*vec3(.82,1.25,1.))-.2,.12);
  float b=9.;
  for(int i=0;i<14;i++){ float f=float(i)*.56; vec3 c=vec3(.36*sin(f*.9+.3)+.035*sin(s-f*.7),.12-f*.136,-.05-.10*cos(f*.9)); b=smin(b,length(p-c)-(.225-f*.024),.10); }
  d=smin(d,b,.1);
  vec3 h=vec3(abs(q.x),q.yz);
  float k=kap(h,vec3(.17,.28,0),vec3(.31,.60,-.05),.042); k=min(k,kap(h,vec3(.25,.46,-.02),vec3(.43,.53,-.02),.034));
  float w=.03*sin(s*1.2); k=min(k,kap(h,vec3(.15,-.16,.38),vec3(.46,-.10+w,.40),.017)); k=min(k,kap(h,vec3(.46,-.10+w,.40),vec3(.60,.05+w*2.,.36),.013));
  gold=step(k,d); return min(d,k);
}
vec3 farbe(vec3 p,vec3 n){
  if(gold>.5) return vec3(.95,.76,.46);
  vec3 c=mix(vec3(.20,.50,.44),vec3(.66,.90,.80),smoothstep(-1.,.8,p.y+n.y*.4));
  vec2 m=vec2(abs(p.x)-.07,p.y-.215); c=mix(c,vec3(.10,.26,.24),smoothstep(.024,.014,length(m))*step(.2,p.z));
  return c;
}
vec4 augen(vec2 p){ return vec4(abs(p.x)-.185,p.y-.40,.058,.076); }`,
  /* Schirm: ein kleiner Papierschirm, der auf seinem Griff hüpft und sich beim Arbeiten dreht */
  schirm: `
float form(vec3 p){
  vec3 q=p-vec3(0,-.06,0); float a=atan(q.x,q.z)+uW*uT*2.4;
  float r=length(q*vec3(1.,1.14,1.)), e=.12*abs(sin(a*4.));
  float d=max(r-.80,-(q.y+.02-e*smoothstep(.2,.8,length(q.xz)))); d=max(d,-(r-.72))*.8-.012;
  float k=kap(p,vec3(0,.60,0),vec3(0,.78,0),.04);
  k=min(k,kap(p,vec3(0,.3,0),vec3(0,-.68,0),.036));
  vec2 g=vec2(length(p.xy-vec2(.13,-.68))-.13,p.z); float h=length(g)-.042; h=max(h,p.y+.68); k=min(k,h);
  k=min(k,length(p-vec3(.26,-.67,0))-.042);
  gold=step(k,d); return min(d,k);
}
vec3 farbe(vec3 p,vec3 n){
  if(gold>.5) return vec3(.36,.22,.17);
  float a=atan(p.x,p.z)+uW*uT*2.4; float s=smoothstep(.0,.05,abs(sin(a*4.)));
  vec3 c=mix(vec3(.86,.38,.26),vec3(1.,.72,.55),smoothstep(-.1,.9,p.y+n.y*.2));
  c=mix(c*.80,c,s); float r=length(p.xz); c=mix(c,vec3(1.,.93,.86),smoothstep(.02,.0,abs(r-.60)-.022)*.9);
  return n.y<-.2?c*.5:c;
}
vec4 augen(vec2 p){ return vec4(abs(p.x)-.17,p.y-.25,.054,.07); }`,
  /* Koi: von oben gesehen, schwimmt auf der Stelle, der Schwanz führt */
  koi: `
float zug(float y){ float s=uT*(2.+uW*4.); return (.05+.13*smoothstep(.5,-.9,y))*sin(s+y*2.6)*smoothstep(.85,-.5,y); }
float form(vec3 p){
  p.x-=zug(p.y); float d=9.;
  d=length((p-vec3(0,.44,0))*vec3(1,.95,1.1))-.33;
  d=smin(d,length(p-vec3(0,.18,0))-.35,.2); d=smin(d,length(p-vec3(0,-.10,0))-.29,.2);
  d=smin(d,length(p-vec3(0,-.34,0))-.2,.2); d=smin(d,length(p-vec3(0,-.54,0))-.115,.18);
  vec3 h=vec3(abs(p.x),p.yz);
  vec3 f=h-vec3(.43,.20,-.02); f.xy=rot(.75)*f.xy; d=smin(d,elli(f,vec3(.23,.105,.035)),.07);
  vec3 g=h-vec3(.13,-.80,0); g.xy=rot(-1.12)*g.xy; d=smin(d,elli(g,vec3(.27,.105,.032)),.09);
  return d;
}
vec3 farbe(vec3 p,vec3 n){
  p.x-=zug(p.y); vec3 c=mix(vec3(.80,.84,.88),vec3(1.),smoothstep(-.6,.6,n.y+n.z*.5));
  float a=length((p.xy-vec2(.02,.60))*vec2(1.,1.25))-.21+.035*sin(p.x*17.+p.y*9.);
  float b=length((p.xy-vec2(-.12,.02))*vec2(1.,.8))-.22+.04*sin(p.x*13.-p.y*15.);
  float e=length((p.xy-vec2(.07,-.42))*vec2(1.,.8))-.13+.03*sin(p.x*21.+p.y*12.);
  c=mix(c,vec3(.93,.36,.20),smoothstep(.015,-.015,min(a,min(b,e)))*smoothstep(-.35,-.1,n.z));
  return c;
}
vec4 augen(vec2 p){ return vec4(abs(p.x-zug(p.y))-.205,p.y-.52,.05,.06); }`,
  /* Laterne: Papier über Bambusringen, das Licht darin wird beim Arbeiten heller, die Quaste schwingt nach */
  laterne: `
float form(vec3 p){
  p.y-=.04; float y=p.y;
  float b=length(vec3(p.x,p.y*.98,p.z))-.61+.013*cos(y*44.);
  b=-smin(-b,-(abs(y)-.50),.10);
  float r=length(p.xz), k=max(r-.25,abs(abs(y)-.545)-.045)-.012;
  vec2 h=vec2(length(p.xy-vec2(0,.60))-.17,p.z); k=min(k,max(length(h)-.026,-(y-.58)));
  float s=.07*sin(uT*1.7)+uW*.05*sin(uT*5.), q=clamp((-.60-y)/.36,0.,1.); vec3 f=p; f.x-=s*q*q*1.6;
  k=min(k,kap(f,vec3(0,-.60,0),vec3(0,-.70,0),.030));
  float a=atan(f.x,f.z), w=max(length(f.xz)-(.045+.05*q)-.007*sin(a*9.),abs(y+.83)-.11)*.8; k=min(k,w-.008);
  gold=step(k,b); return min(b,k);
}
vec3 farbe(vec3 p,vec3 n){
  float y=p.y-.04;
  if(gold>.5) return y<-.64?vec3(.80,.30,.24):vec3(.25,.18,.19);
  float l=1.-smoothstep(.0,.62,length(vec2(p.x*.9,y+.12)));
  vec3 c=mix(vec3(.93,.66,.42),vec3(1.,.93,.76),l*.75+.25*smoothstep(-.5,.5,n.y));
  c*=1.-.10*smoothstep(.55,1.,cos(y*44.));
  glut=.42+.16*sin(uT*2.2)*uW+.30*uW; return c;
}
vec4 augen(vec2 p){ return vec4(abs(p.x)-.185,p.y-.06,.055,.074); }`,
};

const VERT = "attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}";
const frag = (art) => `precision highp float;varying vec2 v;
uniform float uT,uW,uB,uF,uJ,uP;uniform vec2 uL;uniform mat3 uM;uniform vec3 uS;uniform vec2 uO;
float gold=0.,glut=0.;
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float kap(vec3 p,vec3 a,vec3 b,float r){vec3 g=p-a,h=b-a;return length(g-h*clamp(dot(g,h)/dot(h,h),0.,1.))-r;}
float elli(vec3 p,vec3 r){float k=length(p/r);return k*(k-1.)/length(p/(r*r));}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
${FORMEN[art]}
float map(vec3 p){ p=uM*(p-vec3(uO,0.))/uS; float d=form(p); return (uF<.999?mix(length(p)-.46,d,uF):d)*min(uS.x,uS.y); }
void main(){
  vec3 o=vec3(v*1.22,1.6); float t=0.,d=1.,m=9.,b=0.; vec3 p=o;
  for(int i=0;i<64;i++){ p.z=o.z-t; d=map(p); if(d<m){m=d;b=t;} if(d<.0015||t>3.2) break; t+=d*.86; }
  float a=1.-smoothstep(0.,uP*1.5,m); if(a<=0.){gl_FragColor=vec4(0);return;}
  p.z=o.z-b;
  vec2 e=vec2(.0025,-.0025); vec3 n=normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));
  float ao=clamp(map(p+n*.14)/.14,0.,1.); map(p);
  vec3 q=uM*(p-vec3(uO,0.))/uS, nq=normalize(uM*n);
  vec3 c=farbe(q,nq), l=normalize(vec3(-.45,.75,.62));
  float k=dot(n,l)*.5+.5, r=pow(1.-max(n.z,0.),3.), g=pow(max(dot(reflect(-l,n),vec3(0,0,1)),0.),38.);
  vec3 f=c*(mix(vec3(.42,.43,.60),vec3(1.06,1.04,1.),k*k)*(.62+.38*ao))+vec3(.55,.62,.95)*r*.30+g*.30;
  f=mix(f,c*1.15,glut);
  vec4 u=augen(q.xy-uL*vec2(.045,.04));
  if(u.z<1.&&q.z>0.){ float h=max(uB,.1); vec2 w=u.xy; float s;
    if(uJ>.5){ w.y+=.02; s=abs(length(w-vec2(0,-.03))-u.w*.9)-.017; s=max(s,-(w.y+.0)); }
    else s=(length(w/vec2(u.z,u.w*h))-1.)*u.z*h;
    float x=(1.-smoothstep(-.004,.006,s))*smoothstep(.0,.25,uF); vec3 z=vec3(.05,.06,.09); if(uJ<.5) z+=smoothstep(.022,.010,length(w-vec2(-.015,.026*h)))*.75*step(.5,uB);
    f=mix(f,z,x); }
  gl_FragColor=vec4(f*a,a);
}`;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* ruhig: kleinere Bewegungen und öfter blinzeln, für die kleine Figur über dem Chat */
export function createWesen(cv, { art = "tropfen", still = false, ruhig = false } = {}) {
  const MASS = ruhig ? .62 : 1, TAKT = ruhig ? .5 : 1;
  let gl = null, pr = null, u = {}, raf = 0, on = false, seen = true, last = 0, t = Math.random() * 20, dead = false;
  /* Federn: Wert, Tempo, Ziel */
  const F = (x, k = 90, c = 12) => ({ x, v: 0, to: x, k, c });
  const s = { yaw: F(0, 60, 11), pit: F(0, 60, 11), rol: F(0, 60, 9), y: F(0, 80, 10), sq: F(0, 220, 13), size: F(1, 90, 11), form: F(1, 70, 12), lx: F(0, 140, 18), ly: F(0, 140, 18), w: F(0, 30, 11) };
  let blinkAt = 1.5, blink = 1, lookAt = 1, joy = 0, mood = "ruhe", held = 0;

  function build() {
    gl = cv.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power", preserveDrawingBuffer: still });
    if (!gl) return false;
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    pr = gl.createProgram();
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, frag(art));
    gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn("Wesen:", gl.getShaderInfoLog(fs)); gl = null; return false; }
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    { const a = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); }
    for (const n of ["uT", "uW", "uB", "uF", "uJ", "uP", "uL", "uM", "uS", "uO"]) u[n] = gl.getUniformLocation(pr, n);
    return true;
  }
  const size = () => {
    const px = Math.min(660, Math.round((cv.clientWidth || 200) * Math.min(devicePixelRatio || 1, 3)));
    if (cv.width !== px) { cv.width = cv.height = px; gl.viewport(0, 0, px, px); }
    return px;
  };
  function draw() {
    const px = size(), [cy, sy] = [Math.cos(s.yaw.x), Math.sin(s.yaw.x)], [cx, sx] = [Math.cos(s.pit.x), Math.sin(s.pit.x)], [cz, sz] = [Math.cos(s.rol.x), Math.sin(s.rol.x)];
    /* Drehung in Spalten für GLSL: Welt → Figur */
    const R = [cz * cy, sz * cx + cz * sy * sx, sz * sx - cz * sy * cx, -sz * cy, cz * cx - sz * sy * sx, cz * sx + sz * sy * cx, sy, -cy * sx, cy * cx];
    gl.uniformMatrix3fv(u.uM, false, R);
    const g = Math.max(.02, s.size.x), q = s.sq.x;
    gl.uniform3f(u.uS, g * (1 + q * .5), g * (1 - q), g * (1 + q * .5)); gl.uniform2f(u.uO, 0, s.y.x);
    gl.uniform1f(u.uT, t); gl.uniform1f(u.uW, s.w.x); gl.uniform1f(u.uB, blink); gl.uniform1f(u.uF, Math.min(1, Math.max(0, s.form.x))); gl.uniform1f(u.uJ, joy > 0 ? 1 : 0); gl.uniform1f(u.uP, 2.44 / px);
    gl.uniform2f(u.uL, s.lx.x, s.ly.x);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function step(dt) {
    t += dt; joy = Math.max(0, joy - dt); held = Math.max(0, held - dt);
    if (t > lookAt && !held) {   /* schaut sich in unregelmäßigen Abständen um */
      lookAt = t + (1.6 + Math.random() * 2.6) * (ruhig ? .8 : 1);
      const x = Math.random() * 2 - 1, y = Math.random() * 1.2 - .5; look(x * .8, y * .7);
    }
    if (t > blinkAt) { blinkAt = t + (2.2 + Math.random() * 3.4) * TAKT; blinkT = .16; }
    if (blinkT > 0) { blinkT -= dt; blink = Math.abs(blinkT / .08 - 1); if (blinkT <= 0) blink = 1; }
    s.y.to = .035 * MASS * Math.sin(t * 1.5) + (mood === "arbeit" ? .03 * Math.sin(t * 5) : 0);
    s.w.to = mood === "arbeit" ? 1 : 0;
    for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n--;) for (const f of Object.values(s)) { f.v += ((f.to - f.x) * f.k - f.v * f.c) * h; f.x += f.v * h; }
  }
  let blinkT = 0;
  const look = (x, y) => { s.yaw.to = -x * .42 * MASS; s.pit.to = y * .26 * MASS; s.rol.to = x * .07; s.lx.to = x; s.ly.to = y; };
  function frame(now) {
    raf = 0; if (!on || !seen || dead) return;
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
    mood(m) { mood = m; if (m === "froh") { mood = "ruhe"; joy = 1.5; s.y.v = 2.6; s.sq.v = -3; } },
    look(x, y) { held = 1.4; look(x, y); },
    poke() { joy = .9; s.sq.v = 5; s.y.v = 1.1; },
    pose(p) { for (const k in p) if (s[k]) { s[k].x = s[k].to = p[k]; s[k].v = 0; } if (p.t !== undefined) t = p.t; if (p.blink !== undefined) blink = p.blink; if (p.joy) joy = p.joy; if (ok) draw(); },
    destroy() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener("visibilitychange", vis); gl?.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}

/* Die Figur als Symbol für Tableiste und Seitenleiste (24er-Raster, gleicher Strich wie die anderen).
   o = Umriss in Ruhe, f = gefüllt, a = Augen oder Tropfen (gefüllt ausgespart). Bewegung beim Antippen: views.js */
export const SYMBOL = {
  tropfen: '<g class="fig"><path class="bodyo" d="M12.7 3.1C15.9 6.5 19 10.6 19 14.2A7 7 0 0 1 5 14.2C5 10.6 8.9 7.6 11.3 3.3A.85.85 0 0 1 12.7 3.1Z"/><path class="a" d="M9.5 14.2V15.1M14.5 14.2V15.1"/></g>',
  zeichen: '<g class="fig"><path class="l dach" d="M5.2 4.2H18.8M12 4.2V8.5"/><path class="bodyo" d="M4.5 20.3V10.9A2.4 2.4 0 0 1 6.9 8.5H17.1A2.4 2.4 0 0 1 19.5 10.9V20.3Z"/><path class="a mitte" d="M12 9.6V20"/><g class="reg"><path class="a" d="M8 11.7L8.5 13M15.5 11.7L16 13"/><path class="a" d="M8 15.9L8.5 17.2M15.5 15.9L16 17.2"/></g></g>',
  drache: '<g class="fig"><path class="l horn" d="M9 7.7L7.2 3M8.1 5.3L5.2 5.1M15 7.7L16.8 3M15.9 5.3L18.8 5.1"/><path class="bodyo" d="M12 7.2C16 7.2 18.3 9.5 18.3 12.6C18.3 16.2 15.7 20.6 12 20.6S5.7 16.2 5.7 12.6C5.7 9.5 8 7.2 12 7.2Z"/><path class="a" d="M9.4 12V13M14.6 12V13M11 17.2H11.010M13 17.2H13.010"/></g>',
  schirm: '<g class="fig"><path class="l" d="M12 3V4.5M12 13V18.7A2.1 2.1 0 0 0 16.2 18.7"/><path class="bodyo" d="M3.3 13.4C3.3 8.3 7.2 4.5 12 4.5S20.7 8.3 20.7 13.4C19.3 12.2 17.3 12.2 15.9 13.4C14.5 12.2 9.5 12.2 8.1 13.4C6.7 12.2 4.7 12.2 3.3 13.4Z"/><path class="a" d="M9.8 8.9V9.7M14.2 8.9V9.7"/></g>',
  koi: '<g class="fig"><path class="bodyo" d="M12 2.8C15.4 2.8 17 5.3 17 8.1C17 11.7 14.9 14.3 13.4 16.7L17.2 19.9C17.9 20.6 17.3 21.4 16.4 21.2L12 19.9L7.6 21.2C6.7 21.4 6.1 20.6 6.8 19.9L10.6 16.7C9.1 14.3 7 11.7 7 8.1C7 5.3 8.6 2.8 12 2.8Z"/><path class="l" d="M17.2 9.6L20.3 12.4M6.8 9.6L3.7 12.4"/><path class="a" d="M9.9 7V7.8M14.1 7V7.8"/></g>',
  laterne: '<g class="fig"><path class="l" d="M12 2.6V4.6M9.3 4.6H14.7M9.3 17.4H14.7M12 17.4V21.4"/><path class="bodyo" d="M9.3 4.6H14.7C17.6 5.9 19 8.3 19 11S17.6 16.1 14.7 17.4H9.3C6.4 16.1 5 13.7 5 11S6.4 5.9 9.3 4.6Z"/><path class="a" d="M9.7 10.6V11.5M14.3 10.6V11.5"/></g>',
};
/* Bewegung der Teile beim Antippen: Auswahl → [Bilder, Optionen] */
export const SYMBOL_BEWEGUNG = {
  tropfen: { ".fig": [[{ transform: "translateY(-5px) scale(.9,1.1)" }, { transform: "translateY(0) scale(1.16,.84)", offset: .35 }, { transform: "scale(.95,1.06)", offset: .6 }, { transform: "none" }], { duration: 560 }] },
  zeichen: { ".reg": [[{ transform: "none", opacity: 1 }, { transform: "translateY(4px)", opacity: 0, offset: .3 }, { transform: "translateY(-4px)", opacity: 0, offset: .31 }, { transform: "none", opacity: 1, offset: .6 }, { transform: "translateY(1px)", opacity: 1, offset: .75 }, { transform: "none", opacity: 1 }], { duration: 620 }], ".dach": [[{ transform: "none" }, { transform: "translateY(-1.4px)", offset: .3 }, { transform: "translateY(.4px)", offset: .7 }, { transform: "none" }], { duration: 520 }] },
  drache: { ".fig": [[{ transform: "rotate(0)" }, { transform: "rotate(-13deg)", offset: .25 }, { transform: "rotate(10deg)", offset: .55 }, { transform: "rotate(-4deg)", offset: .8 }, { transform: "none" }], { duration: 620 }] },
  schirm: { ".fig": [[{ transform: "scale(.42,1.12)" }, { transform: "scale(1.12,.94)", offset: .5 }, { transform: "scale(.97,1.02)", offset: .75 }, { transform: "none" }], { duration: 480 }] },
  koi: { ".fig": [[{ transform: "translateY(4px) rotate(-16deg)" }, { transform: "translateY(-2px) rotate(14deg)", offset: .35 }, { transform: "translateY(0) rotate(-7deg)", offset: .65 }, { transform: "none" }], { duration: 640 }] },
  laterne: { ".fig": [[{ transform: "rotate(0)" }, { transform: "rotate(12deg)", offset: .22 }, { transform: "rotate(-9deg)", offset: .5 }, { transform: "rotate(4deg)", offset: .76 }, { transform: "none" }], { duration: 680 }] },
};
