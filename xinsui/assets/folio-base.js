// Shared with the approved atelier. Reproduce with scripts/plate-source.mjs.
(function(){
"use strict";
// Coordinates in units of one thousandth of the closed book width.
const EYE = 4570;
const W = 1000, H = 1250;
const WINDOW = { x:500, y:690, r:305 };
const clamp = x => Math.min(1,Math.max(0,x));
const rad = d => d*Math.PI/180;
const bell = (y,center,spread)=>Math.exp(-.5*((y-center)/spread)**2);

function split(id,y) {
  // A serpentine knife follows the gap between the two separate koi dies.
  if(id==='B')return 500+105*bell(y,185,169)-20*bell(y,566,72)
    +28*bell(y,777,62)-72*bell(y,1112,139);
  if(id==='C')return 500+28*bell(y,112,69)+42*bell(y,1008,119);
  return 500;
}

function angles(id,p,side,spread) {
  const lift=Math.sin(p*Math.PI);
  const stop=spread?129:id==='B'?100:102.5;
  const theta=rad(p*stop - (spread?9:0)*lift);
  if(id==='B'){
    // A curved spring rather than a single rigid plate: integrate its
    // rotating tangent in the vertex shader so that the paper cannot stretch.
    const curl=rad(-46*lift);
    return [theta-curl*.5+rad(5.1*side*lift),curl,0];
  }
  if(id==='C'){
    // The shoulders fold first. The central silk panels follow at the ribs.
    return [theta+rad(23*lift),theta-rad(34*lift),theta+rad(12*lift)];
  }
  return [theta,0,0];
}

function openPose(id,p,spread) {
  const s=p*p*(3-2*p);
  const half=Math.sin(Math.PI*p);
  const scale=spread ? 1-.032*s-.038*half : 1-.231*s**2.18-.037*half;
  const shade=(1-.75*s)*half;
  return {scale,shade};
}

const OUTER=0,LINING=1,EDGE=2,VIEW=3,RIM=4;
function leaves(id,side,T) {
  const thickness=id==='A'?14:6.6;
  const position=[], attributes=[], indices=[];
  const add=(x,y,z,tag,margin)=>{
    const index=position.length/3;
    position.push(x,y,z);
    attributes.push(tag,margin);
    return index;
  };
  function join(a,b,c,d) { indices.push(a,c,b,b,c,d); }
  const edgeX=side===-1?0:W;
  const stops = id==='C'?[0,48,96,150,192,248,291,333,394,450]:null;
  const rows=id==='A'?[0,...Array.from({length:145},(_,n)=>WINDOW.y-WINDOW.r*Math.cos(Math.PI*n/144)),H]
    :Array.from({length:121},(_,n)=>H*n/120);
  const cols=stops?stops.length+1:id==='A'?2:27;
  const seam=y=>split(id,y);
  const die=y=>id==='A' ? WINDOW.x+side*Math.sqrt(Math.max(0,WINDOW.r**2-(y-WINDOW.y)**2)) : seam(y);
  function skin(tag,depth,end){
    let last;
    const left=[],right=[];
    for (const y of rows){
      const tip=end(y);
      const row=[];
      for(let k=0;k<cols;k++){
        const x=stops && k<cols-1?edgeX-side*stops[k]:edgeX+(tip-edgeX)*k/(cols-1);
        row.push(add(x,y,depth,tag,Math.abs(x-seam(y))));
        if(last&&k>0)join(last[k-1],last[k],row[k-1],row[k]);
      }
      if(tag===OUTER&&(y===0||y===H)){
        for(let k=0;k<cols-1;k++){
          const a=row[k]*3,b=row[k+1]*3;
          const x=position[a],u=position[b];
          join(add(x,y,0,EDGE,0),add(u,y,0,EDGE,0),add(x,y,thickness,EDGE,1),add(u,y,thickness,EDGE,1));
        }
      }
      left.push([edgeX,y]); right.push([tip,y]);
      last=row;
    }
    return [left,right];
  }
  function wall(path,tag) {
    let prev;
    for(const [x,y] of path){
      const seg=[add(x,y,0,tag,0),add(x,y,thickness,tag,1)];
      if(prev)join(...prev,...seg);
      prev=seg;
    }
  }
  const [outer,inner]=skin(OUTER,thickness,die);
  skin(LINING,0,seam);
  wall(outer,EDGE);
  if(id==='A') {
    // The negative semicircle is absent from the front mesh. A separate
    // recessed half-moon, its wall and the reverse lining remain attached.
    wall(inner.slice(1,-1),RIM);
    wall(inner.slice(0,2),EDGE);
    wall(inner.slice(-2),EDGE);
    let last;
    for(const [x,y] of inner.slice(1,-1)) {
      const pair=[add(x+side*.5,y,.5,VIEW,Math.abs(x-seam(y))),add(seam(y),y,.5,VIEW,0)];
      if(last)join(...last,...pair);
      last=pair;
    }
  } else wall(inner,EDGE);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('details',new T.Float32BufferAttribute(attributes,2));
  geo.setIndex(indices);
  return geo;
}

// The three bindings share lighting and paper stock, not the hinge law.
// Textures are authored as display-referred print colours like the source book.
const vertex = `
uniform vec3 folds;
uniform float side;
uniform float p;
attribute vec2 details; attribute float flatten; uniform float release;
varying vec2 xy;
varying vec2 flags;
varying vec3 orient;
varying float rib;

void main() {
  xy=position.xy;
  flags=details;
  float d=side<0. ? xy.x : 1000.-xy.x;
  d*=mix(1.,flatten,release);
  float x=0., z=0., a=folds.x, offset=position.z;
  rib=0.;
  #if defined(CARP)
    float k=folds.y / 500.;
    a=folds.x+k*d;
    if(abs(k)<.000005){x=d*cos(a); z=d*sin(a);}
    else {
      x=(sin(a)-sin(folds.x))/k;
      z=(cos(folds.x)-cos(a))/k;
    }
  #elif defined(LANTERN)
    vec3 segments=vec3(min(d,192.),clamp(d-192.,0.,141.),max(0.,d-333.));
    x=dot(segments,cos(folds));
    z=dot(segments,sin(folds));
    a=d<192.?folds.x:d<333.?folds.y:folds.z;
    // Physical relief under the lit facets. Flatten the paper ribs as they tuck.
    float height=smoothstep(135.,347.,xy.y)*(1.-smoothstep(798.,959.,xy.y));
    float peak=clamp((d-165.)/168.,0.,1.);
    offset+=peak*height*39.*(1.-p)*step(5.,offset);
    rib=height*peak;
  #else
    x=cos(a)*d;
    z=sin(a)*d;
  #endif
  vec3 world=vec3(side*(500.-x+offset*sin(a)),625.-xy.y,z+offset*cos(a));
  orient=vec3(side*sin(a),0.,cos(a));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
}`;

const scene = `
vec4 pick(vec2 offset, vec2 uv){
  return texture2D(insert, (offset+clamp(uv,.003,.997))*.5);
}
vec3 throughWindow(vec2 coord,vec2 head){
  vec2 local=(coord-vec2(500.,690.))/720.;
  vec2 view=head*vec2(1.,.85);
  vec2 base=local+.5;
  vec2 far=base+view*.047;
  vec2 near=base+view*.026;
  float t=seconds;
  far.x+=.0011*sin(184.*far.y+1.4*t)*smoothstep(.6,.8,far.y);
  vec3 ink=pick(vec2(0.),far).rgb;
  vec4 bridge=pick(vec2(1.,0.),near);
  ink=mix(ink,bridge.rgb,bridge.a);
  vec2 boat=base+view*.017+vec2(.0048*sin(.58*t),.0018*sin(1.14*t));
  boat.x+=.162*smoothstep(.0,.47,p);
  vec4 water=pick(vec2(0.,1.),boat);
  ink=mix(ink,water.rgb,water.a);
  vec2 lamp=(boat-vec2(442./720.,422./720.))*vec2(1.,1.05);
  float fire=.91+.085*sin(t*1.3);
  ink+=vec3(.19,.11,.024)*fire*exp(-190.*dot(lamp,lamp));
  ink+=vec3(.19,.16,.026)*fire*exp(-1560.*dot(lamp,lamp));
  vec4 lattice=pick(vec2(1.),base+view*.004);
  float gridShadow=pick(vec2(1.),base+view*.016-vec2(.009,.013)).a;
  ink*=1.-.19*gridShadow;
  ink=mix(ink,lattice.rgb,lattice.a);
  float shadow=length((coord-vec2(500.,690.))-vec2(5.,9.)+view*7.);
  ink*=1.-(.38+.05*head.x)*smoothstep(273.,311.,shadow);
  ink*=1.-.20*smoothstep(297.,306.,length(local)*720.);
  return ink;
}
vec3 illuminate(vec2 coord, vec4 face, vec2 head){
  vec2 uv=(coord-vec2(0.,300.))/vec2(1000.,600.);
  float t=seconds;
  // A slowly rocking pair of translucent sleeves travel behind still lacquer.
  float parallax=.041*head.x;
  vec2 village=uv+vec2(-.027*sin(t*.27)+parallax, .017*head.y);
  vec2 theatre=uv+vec2(.044*sin(t*.37)+parallax*.39+.042*smoothstep(0.,.42,p),.008*head.y);
  vec3 back=texture2D(insert,village*vec2(1.,.5)).rgb;
  vec4 art=texture2D(insert,theatre*vec2(1.,.5)+vec2(0.,.5));
  vec3 inner=mix(back,art.rgb,art.a);
  float shift=uv.x-.5+.05*head.x+.015*sin(t*.39);
  float heat=exp(-shift*shift*26.)*(.89+.095*sin(t*1.16+.3));
  inner*=.98+.065*heat-.21*p;
  inner+=vec3(.105,.066,.013)*heat;
  float facet=1.-smoothstep(150.,173.,abs(coord.x-500.));
  inner*=.93+.085*facet+.063*sign(.5-uv.x)*head.x*(1.-facet);
  float vertical=uv.y;
  inner*=1.-.22*(1.-smoothstep(.05,.211,vertical))-.1*smoothstep(.73,.92,vertical);
  return mix(inner,face.rgb,face.a);
}
`;

const fragment = `
uniform float roll; uniform sampler2D stock,insert,grain,tracing;
uniform float p,seconds,side;
uniform vec2 pointer;
varying vec2 xy;
varying vec2 flags;
varying vec3 orient;
varying float rib;
${scene}

float speck(vec2 q){
  vec3 v=fract(q.xyx*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z)-.5;
}
float fibre(vec2 uv) {
  vec2 v=fract(uv*vec2(1.65,3.255));
  float rough=texture2D(grain,v).g-.966;
  float strand=texture2D(grain,fract(uv.yx*vec2(1.51,.64))).r-.977;
  return .70*rough+.47*strand+.065*speck(floor(xy*1.31))+.028*speck(floor(xy*vec2(.47,1.22)));
}
vec3 lining(vec2 uv, float edge) {
  vec3 ivory=mix(vec3(1.,.971,.885),vec3(.919,.859,.735),uv.y*.44+.17*uv.x);
  float dist=min(xy.x,1000.-xy.x);
  #if defined(CARP)
    vec4 carp=texture2D(insert,uv);
    ivory=mix(ivory,vec3(.74,.37,.229),smoothstep(.55,.98,carp.a)*.30);
    float wave=texture2D(stock,uv).g;
    ivory+=vec3(.093,.047,.013)*max(0.,wave-.18);
  #elif defined(LANTERN)
    vec4 printMark=texture2D(tracing,uv);
    ivory=mix(ivory,vec3(.535,.735,.671),.15+uv.y*.08);
    ivory=mix(ivory,printMark.rgb,.485*printMark.a);
  #else
    vec3 front=texture2D(stock,uv).rgb;
    ivory=mix(ivory,front,.27);
    float radius=length(xy-vec2(500.,690.));
    ivory*=1.-.155*exp(-abs(305.-radius)*.13);
    ivory+=.04*exp(-abs(311.-radius)*.22);
  #endif
  float frame=min(min(dist,edge),min(xy.y,1250.-xy.y));
  ivory=mix(ivory,vec3(.83,.643,.39),.51*(1.-smoothstep(0.,2.2,abs(frame-24.))));
  ivory*=1.-.23*exp(-dist*.024)-.12*exp(-dist*.18);
  return ivory;
}
void main() {
  vec2 uv=xy/vec2(1000.,1250.);
  if (uv.y<roll)discard;
  uv.y-=roll;
  float tag=flags.x;
  bool reverse=abs(tag-1.)<.25;
  bool jamb=tag>3.5;
  bool edge=abs(tag-2.)<.25||jamb;
  bool aperture=abs(tag-3.)<.25;
  float rough=fibre(uv);
  vec2 eye=pointer+vec2(orient.x*1.38,0.)*min(1.,p*2.);
  vec3 n=normalize(orient)*(reverse?-1.:1.);
  #if defined(LANTERN)
    if(!reverse)n.x+=.164*side*step(1.,rib+.001)*sin(p*3.14159);
  #endif
  if(edge) {
    float z=flags.y;
    vec3 c=mix(vec3(.44,.292,.162),vec3(.976,.852,.575),z);
    c*=.83+.115*cos(z*16.)+.09*side;
    if(jamb)c*=.81+.22*dot(normalize(xy-vec2(500.,690.)),vec2(.58,.81));
    gl_FragColor=vec4(c+rough,1.);
    return;
  }
  vec4 face=texture2D(stock,uv);
  float accent=0.;
  vec3 rgb=face.rgb;
  if(reverse) {
    rgb=lining(uv,flags.y);
  } else {
    #if defined(MOON)
      if(aperture)rgb=throughWindow(xy,eye);
    #elif defined(CARP)
      float motion=sin(p*3.14159265);
      vec2 q=uv-vec2(side*.017,side*.022)*motion;
      vec4 paper=texture2D(insert,q);
      float sideShade=texture2D(insert,q-vec2(.004*eye.x+.002,.004)).a;
      rgb*=1.-(.10+.13*abs(n.x))*sideShade;
      rgb=mix(rgb,paper.rgb,paper.a);
      accent=smoothstep(.081,.25,paper.r-paper.b)*paper.a*.69;
    #elif defined(LANTERN)
      rgb=illuminate(xy,face,eye);
    #endif
  }
  float seam=flags.y;
  float border=min(min(xy.x,1000.-xy.x),min(xy.y,1250.-xy.y));
  float diffuse=dot(n,normalize(vec3(-.29+.19*pointer.x,.28-.20*pointer.y,1.)));
  float reflectance=.756+.26*diffuse;
  if(reverse)reflectance=.85+.16*diffuse;
  float crease=.34*exp(-seam*1.43)+exp(-seam*.24)*.094+.024*exp(-seam*.052);
  crease*=1.-smoothstep(0.,.18,p);
  #if defined(MOON)
    if(aperture)crease*=.11;
  #elif defined(LANTERN)
    crease*=.55;
    if(!reverse && face.a<.98) reflectance=mix(.95,reflectance,.35+.61*face.a);
  #endif
  float fold=abs(min(xy.x,1000.-xy.x)-12.);
  reflectance+=.026*exp(-abs(fold-4.)*.47)-.042*exp(-fold*.37);
  reflectance+=.019*(.94-uv.x-uv.y)-.155*exp(-border*.49)-crease;
  if(!reverse&&!aperture)reflectance+=.053*exp(-abs(seam-3.)*.7)*(-side);
  float angle=uv.x+.32*uv.y-.34-.25*pointer.x-.13*pointer.y-.84*p;
  float beam=exp(-angle*angle*13.);
  float spec=exp(-angle*angle*56.);
  float foil=smoothstep(.064,.32,rgb.g-rgb.b)*smoothstep(.34,.67,rgb.g)*smoothstep(.06,.28,rgb.r-rgb.b);
  if(reverse)foil*=.32;
  if(aperture)foil*=.42;
  foil=max(accent,foil);
  rgb*=reflectance;
  rgb+=vec3(.043,.035,.018)*beam*(.37+abs(n.x)*1.2);
  float grainLight=rough*(reverse?.48:(.77+abs(n.x)*.15));
  #if defined(CARP)
    grainLight*=.9;
  #endif
  rgb+=grainLight*vec3(.96,.9,.8);
  rgb+=foil*(vec3(.263,.234,.142)*spec+vec3(.071,.048,.022)*sin(24.*angle+rough*28.)+.28*rough);
  if(roll>0.)rgb*=1.-.21*exp(-abs(uv.y)*130.);
  gl_FragColor=vec4(rgb,1.);
}`;

window.XinsuiPlates={angles,split,leaves,vertex,fragment};
})();
