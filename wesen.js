/* Yǔs Figur: ein kleines 3D-Wesen, live berechnet (WebGL, ohne Bilder und ohne Bibliothek).
   Sechs Entwürfe in einem Bauplan, je Figur wird nur ihr eigener Teil übersetzt.
   createWesen(canvas, { art, still }) → { enter, mood, look, poke, pegel, stop, start, destroy, ok }
   mood: "ruhe" schaut sich um und tut ab und zu etwas von selbst (zwinkern, Kopf neigen, sich strecken, eine Drehung),
   "arbeit" bewegt sich in der eigenen Art, "hoert" neigt sich vor und geht mit der Stimme mit (pegel), "froh" hüpft einmal.
   Passiert lange nichts, schläft es ein (und zeichnet dann nur noch jedes dritte Bild); jede Berührung weckt es. */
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

/* ---------- Neue Palette: glatte, seidenmatte Körper aus einfachen Formen ----------
   koerper = Form · farbe = Grundton an der Stelle · augen = Mitte zwischen den Augen (x,y), halber Abstand */
export const NEUE = ["fuenf", "rund", "locke", "kumulus", "schweif", "traene", "klee", "mond", "ginkgo", "pfirsich", "qualle", "lung"];
const WEICH = {
  /* Hauptfigur seit 7.1, Umriss von Ehsan: eine Kuppe oben, zwei seitlich, zwei unten. Weiß und matt, runde Knopfaugen in dunklem Blaugrau */
  fuenf: `
float koerper(vec3 p){
  p.y+=.02; float w=.010*sin(uT*1.8)+uW*.03*sin(uT*5.); vec3 k=vec3(1.,1.,1.12); float d=length((p-vec3(0,-.02,.05))*k)-.54;
  d=smin(d,length((p-vec3(0,.43+w,0))*k)-.375,.11); d=smin(d,length((p-vec3(-.47,.10,0))*k)-.365,.11); d=smin(d,length((p-vec3(.47,.10,0))*k)-.365,.11);
  return smin(d,smin(length((p-vec3(-.30,-.40,0))*k)-.355,length((p-vec3(.30,-.40,0))*k)-.355,.10),.11);
}
vec3 farbe(vec3 p){ return mix(vec3(.87,.92,.95),vec3(.985,.99,1.),smoothstep(-.75,-.05,p.y)); }
const vec3 AUGE=vec3(.0,.0,.225);
#define EIGEN
/* Knopfauge: gewölbt, Lichtpunkt oben links auf beiden Seiten; geschlossen ein Bogen (w: Ort zur Augenmitte, z: wie weit zu, r: Bogen nach oben oder unten, g: Größe) */
void gesicht(inout vec3 f,vec2 w,float seite,float z,float r,float g){
  vec2 a=vec2(w.x*seite,w.y)/g, b=w; b.y+=r*(b.x*b.x*6.-.02);
  float s=mix(length(w)-.092*g,length(vec2(b.x-clamp(b.x,-.088,.088),b.y))-.028,smoothstep(.45,.55,z)), auf=1.-smoothstep(.0,.35,z);
  vec3 c=mix(vec3(.17,.30,.40),vec3(.38,.54,.65),auf*smoothstep(.13,.0,length(a-vec2(-.020,.030)))); c=mix(c,vec3(1.),auf*(1.-smoothstep(.022,.030,length(a-vec2(-.030,.036)))));
  f=mix(f,c,(1.-smoothstep(-.004,.006,s))*smoothstep(.7,1.,uF));
}`,
  /* Hauptfigur seit 6.5: fast kreisrund, glatter Bauch, oben eine große und eine kleine Kuppe, unten im Blau von Yún */
  rund: `
float koerper(vec3 p){
  p.y+=.03; p*=.92; float w=.015*sin(uT*1.4)+uW*.03*sin(uT*5.);
  float d=elli(p-vec3(0,-.16,.04),vec3(.82,.62,.64)); d=smin(d,length(p-vec3(-.15,.29+w,0))-.49,.07); return smin(d,length(p-vec3(.47,.12-w,0))-.34,.07);
}
vec3 farbe(vec3 p){ return mix(vec3(.58,.75,.82),vec3(.98,.99,1.),smoothstep(-.70,.28,p.y)); }
const vec3 AUGE=vec3(.0,-.06,.155);`,
  /* Hauptfigur Yún, drei Entwürfe. Locke: nach den Glückswolken der chinesischen Kunst, oben rollt sie sich ein */
  locke: `
float koerper(vec3 p){
  p.y+=.10; float w=.02*sin(uT*1.4), d=length((p-vec3(0,-.12,.05))*vec3(.94,1.,1.))-.54;
  d=smin(d,length(p-vec3(-.56,-.24+w,0))-.33,.12); d=smin(d,length(p-vec3(.58,-.22-w,0))-.35,.12); d=smin(d,length(p-vec3(-.22,.22,-.02))-.40,.14);
  float z=.06*sin(uT*1.7)+uW*.14*sin(uT*6.), k=rolle(p-vec3(.10,.47,.02),3.3+z,4.9,vec2(.29,.12),vec2(.185,.105));
  d=smin(d,k,.10); return -smin(-d,p.y+.54,.24)*.92;
}
vec3 farbe(vec3 p){ return vec3(.74,.89,.98); }
const vec3 AUGE=vec3(.0,-.12,.155);`,
  /* Kumulus: satte Haufenwolke, breit und unten flach */
  kumulus: `
float koerper(vec3 p){
  p.y+=.06; float w=.02*sin(uT*1.4), d=length((p-vec3(0,-.10,.08))*vec3(.92,1.,1.))-.54;
  d=smin(d,length(p-vec3(-.60,-.26+w,0))-.32,.13); d=smin(d,length(p-vec3(.62,-.24-w,0))-.34,.13);
  d=smin(d,length(p-vec3(-.36,.14,-.03))-.36,.13); d=smin(d,length(p-vec3(.06,.36+w,-.03))-.40,.13); d=smin(d,length(p-vec3(.44,.12,-.03))-.34,.13);
  return -smin(-d,p.y+.54,.24);
}
vec3 farbe(vec3 p){ return vec3(.74,.89,.98); }
const vec3 AUGE=vec3(.0,-.04,.155);`,
  /* Schweif: zieht nach rechts aus und rollt sich am Ende hoch */
  schweif: `
float koerper(vec3 p){
  p.x+=.10; p.y-=.02; float z=.04*sin(uT*1.6)+uW*.10*sin(uT*5.), d=length(p-vec3(-.20,-.02,.05))-.54;
  d=smin(d,length(p-vec3(-.64,-.22,0))-.31,.12); d=smin(d,length(p-vec3(.24,.10,0))-.37,.12); d=smin(d,length(p-vec3(-.30,.30,-.03))-.33,.12);
  float k=min(kap(p,vec3(.10,-.30,0),vec3(.62,-.33,0),.205),rolle(vec3(p.x-.62,-(p.y+.08),p.z),1.57-z,4.6,vec2(.25,.09),vec2(.205,.125)));
  d=smin(d,k,.12); return -smin(-d,p.y+.54,.20)*.92;
}
vec3 farbe(vec3 p){ return vec3(.74,.89,.98); }
const vec3 AUGE=vec3(-.16,.02,.155);`,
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
  /* Vierblättriges Kleeblatt mit Stiel */
  klee: `
float koerper(vec3 p){
  p.y-=.08; p.xy=rot(.16+.03*sin(uT*1.2)+uW*.10*sin(uT*5.))*p.xy; vec3 k=vec3(1,1,1.12); float d=length(p)-.40;
  d=smin(d,length((p-vec3(.33,.33,0))*k)-.385,.12); d=smin(d,length((p-vec3(-.33,.33,0))*k)-.385,.12); d=smin(d,length((p-vec3(.33,-.33,0))*k)-.385,.12); d=smin(d,length((p-vec3(-.33,-.33,0))*k)-.385,.12);
  float s=kap(p,vec3(0,-.45,-.05),vec3(.10,-.74,-.05),.075); s=smin(s,kap(p,vec3(.10,-.74,-.05),vec3(.24,-.86,-.05),.075),.06); teil=s; return smin(d,s,.05);
}
vec3 farbe(vec3 p){ return teil<.02?vec3(.26,.50,.16):vec3(.50,.80,.27); }
const vec3 AUGE=vec3(.0,.12,.15);`,
  mond: `
float koerper(vec3 p){
  p.xy=rot(-.10+.03*sin(uT*1.1)+uW*.10*sin(uT*4.))*p.xy; float a=length(p*vec3(1.,1.,1.35))-.82, b=length(p.xy-vec2(.50,.22))-.54;
  return -smin(-a,b,.24);
}
vec3 farbe(vec3 p){ return vec3(.62,.44,.90); }
const vec3 AUGE=vec3(-.31,-.10,.140);`,
  /* Ginkgoblatt: Fächer mit Kerbe und Stiel */
  ginkgo: `
float koerper(vec3 p){
  float w=uW*.06*sin(uT*6.); p.x-=(p.y+.6)*(.03*sin(uT*1.3)+w); vec3 q=p-vec3(0,-.60,0); float r=length(q.xy), a=sqrt(pow(atan(q.x,q.y),2.)+.0012);
  float R=1.27-.30*exp(-a*a*70.)-.10*a*a, e=smax(r-R,(a-1.02)*min(r,.9),.30);
  vec2 v=vec2(e+.30,abs(p.z)*1.12); float d=(length(max(v,0.))+min(max(v.x,v.y),0.)-.30)*.72;
  float s=kap(p,vec3(0,-.50,0),vec3(.07,-.90,0),.080); teil=s; return smin(d,s,.14);
}
vec3 farbe(vec3 p){ return mix(vec3(.93,.74,.20),vec3(.80,.56,.12),smoothstep(-.45,-.75,p.y)); }
const vec3 AUGE=vec3(.0,.12,.15);`,
  pfirsich: `
float koerper(vec3 p){
  vec3 q=p+vec3(0,.12,0); float d=smin(length(q-vec3(-.17,0,0)),length(q-vec3(.17,0,0)),.30)-.57;
  d+=.055*exp(-pow((q.x-.05*sin(q.y*3.))/.07,2.))*smoothstep(.10,.50,q.y);
  float w=.05*sin(uT*1.6)+uW*.16*sin(uT*6.); vec3 f=p-vec3(.0,.52,.02); f.xy=rot(.62+w)*f.xy; f.x-=.27; f.y-=.05*cos(f.x*6.); teil=elli(f,vec3(.30,.115,.17));
  return min(d,teil);
}
vec3 farbe(vec3 p){ return teil<.012?vec3(.44,.72,.26):mix(vec3(.96,.46,.66),vec3(.90,.30,.62),smoothstep(-.55,.40,p.y+.25*p.x)); }
const vec3 AUGE=vec3(.0,-.08,.15);`,
  /* Qualle: Glocke mit weichem Saum, die Arme schwingen nach */
  qualle: `
float koerper(vec3 p){
  p.y-=.10; float z=.03*sin(uT*2.2)+uW*.05*sin(uT*6.), a=atan(p.x,p.z);
  float d=length(p*vec3(1.-z,1.06+z,1.05))-.70; d=-smin(-d,p.y+.20+.045*cos(a*7.),.16)*.9;
  float x=p.x+(p.y+.15)*(.16*sin(uT*1.7+p.y*4.)+uW*.12*sin(uT*5.+p.y*5.));
  float k=kap(vec3(abs(x)-.13,p.y,p.z-.12),vec3(0,-.10,0),vec3(0,-.72,0),.095); k=min(k,kap(vec3(abs(x)-.39,p.y,p.z),vec3(0,-.10,0),vec3(.03,-.56,0),.090)); teil=k-d;
  return smin(d,k*.85,.07);
}
vec3 farbe(vec3 p){ return mix(vec3(.96,.56,.24),vec3(.98,.68,.38),smoothstep(-.28,-.42,p.y)); }
const vec3 AUGE=vec3(.0,.20,.150);`,
  /* Kleiner roter Drache: Kugel, goldene Hörner, Ohrflossen */
  lung: `
float koerper(vec3 p){
  p.y+=.10; float w=.06*sin(uT*1.8)+uW*.20*sin(uT*7.); vec3 h=vec3(abs(p.x),p.yz);
  float d=length(p*vec3(.98,1.04,1.))-.63; d=smin(d,elli(p-vec3(0,-.17,.48),vec3(.27,.15,.20)),.14);
  vec3 f=h-vec3(.70,.20,-.06); f.xy=rot(.55+w)*f.xy; d=smin(d,elli(f,vec3(.21,.11,.09)),.08); d=smin(d,elli(p-vec3(0,.60,-.02),vec3(.09,.17,.13)),.07);
  float k=kap(h,vec3(.26,.48,0),vec3(.37,.90,-.02),.066); k=smin(k,kap(h,vec3(.32,.68,-.01),vec3(.49,.78,0),.052),.05); teil=k-d; return min(d,k);
}
vec3 farbe(vec3 p){ if(teil<0.) return vec3(.95,.76,.26); vec2 n=vec2(abs(p.x)-.085,p.y+.17); return mix(vec3(.93,.37,.29),vec3(.58,.16,.13),smoothstep(.030,.020,length(n))*step(.3,p.z)); }
const vec3 AUGE=vec3(.0,.12,.150);`,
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
/* eingerollter Schweif: ab Winkel w0 im Uhrzeigersinn über l, Bahn r.x→r.y, Dicke d.x→d.y */
float rolle(vec3 p,float w0,float l,vec2 r,vec2 d){float a=mod(w0-atan(p.y,p.x),6.28318),f=a>(l+6.28318)*.5?0.:min(a/l,1.),w=w0-f*l;return length(p-vec3(mix(r.x,r.y,f)*vec2(cos(w),sin(w)),0.))-mix(d.x,d.y,f);}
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
#ifdef EIGEN
    gesicht(f,w,sign(q.x-AUGE.x-uL.x*.105),z,uJ>.5||zw>.5?1.:-1.,uZ.z);
#else
    vec2 r=mix(vec2(.063,.101)*uZ.z,vec2(.084,.027),z);
    w.y+=(uJ>.5||zw>.5?1.:-1.)*z*(w.x*w.x*6.5-.016);
    float s=(length(w/r)-1.)*min(r.x,r.y), x=(1.-smoothstep(-.004,.005,s))*smoothstep(.7,1.,uF);
    vec3 s0=vec3(.062)+vec3(.30)*smoothstep(.36,.0,length((w/r-vec2(-.42,.58))*vec2(1.3,1.)))*(1.-z); f=mix(f,s0,x);
#endif
  }
  f+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/200.;   /* gegen Stufen im weichen Verlauf */
  gl_FragColor=vec4(clamp(f,0.,1.)*a,a);
}`;

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/* ruhig: etwas kleinere Bewegungen und öfter blinzeln, für die kleine Figur über dem Chat */
export function createWesen(cv, { art = "tropfen", still = false, ruhig = false } = {}) {
  /* Eigener Takt der Hauptfigur (Ehsans Blatt vom 30.12.2026): atmet 2,5 px auf 100 px im 3,5-Sekunden-Takt, blinzelt alle 5 bis 8 s für 0,15 s, federt beim Antippen auf 1,05 */
  const RUHE = art === "fuenf";
  const MASS = ruhig ? .82 : 1, TAKT = ruhig ? .5 : 1, LID = RUHE ? .075 : WEICH[art] ? .12 : .08, ATEM = RUHE ? [.061, 2 * Math.PI / 3.5] : [.035 * MASS, 1.5];
  let gl = null, pr = null, u = {}, raf = 0, on = false, seen = true, last = 0, t = Math.random() * 20, dead = false;
  /* Federn: Wert, Tempo, Ziel */
  const F = (x, k = 90, c = 12) => ({ x, v: 0, to: x, k, c });
  const s = { yaw: F(0, 60, 11), pit: F(0, 60, 11), rol: F(0, 60, 9), y: F(0, 80, 10), sq: F(0, 220, 13), size: F(1, 90, 11), form: F(1, 70, 12), lx: F(0, 140, 18), ly: F(0, 140, 18), w: F(0, 30, 11) };
  let blinkAt = 1.5, blink = 1, lookAt = 1, joy = 0, mood = "ruhe", held = 0;
  /* Leben: Zwinkern (Seite, Zeit), ganze Drehung (Richtung, Fortschritt), Müdigkeit 0…1, nächste eigene Regung */
  const NICKERCHEN = 90, WINK = .46, DREH = .95;
  let winkS = 0, winkT = 0, drehR = 0, drehT = 0, muede = 0, wach = t, tunAt = t + 5, gedreht = t, letzt = -1, bilder = 0;
  const auge = F(1, 120, 16);
  const weich = (x) => x * x * x * (x * (6 * x - 15) + 10);
  const zwinker = (seite = Math.random() < .5 ? -1 : 1) => { winkS = seite; winkT = WINK; s.rol.v += seite * -1.1; s.sq.v += .5; };
  const drehe = (r = Math.random() < .5 ? -1 : 1) => { if (drehT > 0) return; drehR = r; drehT = DREH; gedreht = t; s.y.v += 1; s.sq.v -= 1.6; };
  const nick = () => { s.rol.to = (Math.random() < .5 ? -1 : 1) * .2; held = 1.3; };
  const streck = () => { s.sq.v -= 2.4; s.y.v += .5; };
  const doppelt = () => { blinkT = LID * 2; blinkAt = t + LID * 2 + .1; };
  /* Was es von selbst tut, nie zweimal hintereinander dasselbe, eine Drehung höchstens alle 40 s */
  const REGUNG = [zwinker, nick, doppelt, zwinker, streck, () => (t - gedreht > 40 ? drehe() : nick())];
  const wecken = () => { wach = t; if (muede > .3) { s.sq.v -= 2; s.y.v += .8; blinkT = LID * 2; } muede = 0; };

  function build() {
    gl = cv.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: "low-power", preserveDrawingBuffer: still });
    if (!gl) return false;
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    pr = gl.createProgram();
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, WEICH[art] ? fragWeich(art) : frag(art));
    gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.warn("Wesen:", gl.getShaderInfoLog(fs)); gl = null; return false; }
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    { const a = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0); }
    for (const n of ["uT", "uW", "uB", "uF", "uJ", "uP", "uL", "uM", "uS", "uO", "uZ"]) u[n] = gl.getUniformLocation(pr, n);
    return true;
  }
  const size = () => {
    const px = Math.min(660, Math.round((cv.clientWidth || 200) * Math.min(devicePixelRatio || 1, 3)));
    if (cv.width !== px) { cv.width = cv.height = px; gl.viewport(0, 0, px, px); }
    return px;
  };
  function draw() {
    const px = size(), gier = s.yaw.x + (drehT > 0 ? drehR * 2 * Math.PI * weich(1 - drehT / DREH) : 0), [cy, sy] = [Math.cos(gier), Math.sin(gier)], [cx, sx] = [Math.cos(s.pit.x), Math.sin(s.pit.x)], [cz, sz] = [Math.cos(s.rol.x), Math.sin(s.rol.x)];
    /* Drehung in Spalten für GLSL: Welt → Figur */
    const R = [cz * cy, sz * cx + cz * sy * sx, sz * sx - cz * sy * cx, -sz * cy, cz * cx - sz * sy * sx, cz * sx + sz * sy * cx, sy, -cy * sx, cy * cx];
    gl.uniformMatrix3fv(u.uM, false, R);
    const g = Math.max(.02, s.size.x), q = s.sq.x;
    gl.uniform3f(u.uS, g * (1 + q * .5), g * (1 - q), g * (1 + q * .5)); gl.uniform2f(u.uO, 0, s.y.x);
    gl.uniform1f(u.uT, t); gl.uniform1f(u.uW, s.w.x); gl.uniform1f(u.uB, Math.min(blink, 1 - muede));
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
      if (ruht && !schlaeft && !held) { let i; do i = Math.floor(Math.random() * REGUNG.length); while (i === letzt); letzt = i; REGUNG[i](); }
    }
    if (schlaeft) { s.pit.to = -.10; s.rol.to = .06; s.yaw.to = 0; s.lx.to = s.ly.to = 0; lookAt = t + 1; }
    if (t > lookAt && !held) {   /* schaut sich in unregelmäßigen Abständen um */
      lookAt = t + (1.6 + Math.random() * 2.6) * (ruhig ? .8 : 1);
      const x = Math.random() * 2 - 1, y = Math.random() * 1.2 - .5; if (mood === "hoert") look(x * .16, -.18 + y * .1); else look(x * .8, y * .7);
    }
    if (t > blinkAt) { blinkAt = t + (RUHE ? 5 + Math.random() * 3 : (2.2 + Math.random() * 3.4) * TAKT); blinkT = LID * 2; }
    if (blinkT > 0) { blinkT -= dt; blink = Math.abs(blinkT / LID - 1); if (blinkT <= 0) blink = 1; }
    s.y.to = ATEM[0] * Math.sin(t * (muede > .5 ? .9 : ATEM[1])) + (mood === "arbeit" ? .03 * Math.sin(t * 5) : 0);
    s.w.to = mood === "arbeit" ? 1 : 0; auge.to = mood === "hoert" ? 1.12 : 1;
    if (mood !== "hoert") { s.sq.to = muede > .5 ? .03 * Math.sin(t * .9) : 0; if (s.form.to === 1) s.size.to = t < puls ? 1.05 : 1; }
    for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n; n--;) for (const f of FEDERN) { f.v += ((f.to - f.x) * f.k - f.v * f.c) * h; f.x += f.v * h; }
  }
  let stupser = 0, puls = 0;
  const FEDERN = [...Object.values(s), auge];
  let blinkT = 0;
  const look = (x, y) => { s.yaw.to = -x * .42 * MASS; s.pit.to = y * .26 * MASS; s.rol.to = x * .07; s.lx.to = x; s.ly.to = y; };
  function frame(now) {
    raf = 0; if (!on || !seen || dead) return;
    if (muede > .95 && ++bilder % 3) { raf = requestAnimationFrame(frame); return; }   /* schläft: ein Drittel der Bilder genügt */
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
      if (m === "froh") { mood = "ruhe"; joy = 1.5; s.y.v = 2.6; s.sq.v = -3; if (Math.random() < .5) drehe(); }
    },
    look(x, y) { wecken(); held = 1.4; look(x, y); },
    /* Angetippt: beim ersten Mal ein Freudenhüpfer, dann im Wechsel Drehung und Zwinkern */
    poke() { wecken(); puls = RUHE ? t + .16 : 0; const n = stupser++ % 3; if (n === 1) { drehe(); return; } if (n === 2) { zwinker(); s.y.v += .9; return; } joy = .9; if (!RUHE) { s.sq.v = 5; s.y.v = 1.1; } },
    /* Lautstärke 0…1 beim Diktieren: es wächst und streckt sich mit der Stimme */
    pegel(v) { if (mood !== "hoert") return; s.size.to = 1 + v * .07; s.sq.to = -v * .09; },
    pose(p) { for (const k in p) if (s[k]) { s[k].x = s[k].to = p[k]; s[k].v = 0; } if (p.t !== undefined) t = p.t; if (p.blink !== undefined) blink = p.blink; if (p.joy) joy = p.joy; if (p.wink) { winkS = p.wink; winkT = WINK * .5; } if (p.muede !== undefined) muede = p.muede; if (p.dreh !== undefined) { drehR = 1; drehT = DREH * (1 - p.dreh); } if (ok) draw(); },
    destroy() { dead = true; cancelAnimationFrame(raf); io?.disconnect(); document.removeEventListener("visibilitychange", vis); gl?.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}
