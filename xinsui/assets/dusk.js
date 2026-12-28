// A continuous landscape printed on the cloth under the book. The stage
// shader lights this plate and reflects the live town over its lower half.
(function(global) {
  'use strict';
  function landscape(aspect) {
    const portrait = aspect < .86;
    const canvas=document.createElement('canvas');
    const W=canvas.width=portrait?964:1728;
    const H=canvas.height=portrait?1728:1056;
    const ctx=canvas.getContext('2d',{alpha:false});
    const S=Math.min(W,H),shore=H*(portrait?.469:.444);
    let seed=91427;
    const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const lerp=(a,b,v)=>a+(b-a)*v;
    const colorStops=(gradient,colors)=>{
      for(const [stop,color] of colors)gradient.addColorStop(stop,color);
      return gradient;
    };
    const gradient=(a,b,colors)=>colorStops(ctx.createLinearGradient(0,a,0,b),colors);
    const glow=(x,y,r,color,stretch=1)=>{
      ctx.save();ctx.translate(x,y);ctx.scale(1,stretch);
      ctx.fillStyle=colorStops(ctx.createRadialGradient(0,0,0,0,0,r),[[0,color],[1,color.slice(0,7)+'00']]);
      ctx.fillRect(-r,-r,r*2,r*2);ctx.restore();
    };
    const dash=(x,y,len,breadth,fill)=>{
      ctx.fillStyle=fill;ctx.beginPath();
      ctx.ellipse(x,y,len,breadth,0,0,Math.PI*2);ctx.fill();
    };
    ctx.fillStyle=gradient(0,shore,[[0,'#101939'],[.20,'#192e53'],[.51,'#265068'],[.70,'#637f86'],[.855,'#e7af86'],[1,'#ffe6ba']]);
    ctx.fillRect(0,0,W,H);
    const mx=W*(portrait?.68:.54),my=H*(portrait?.204:.17);
    glow(mx,my,S*.46,'#ebbe8744',.96);
    glow(mx,shore*.87,W*.58,'#ffd9907c',.35);
    // The sky gets a soft, irregular wash, with occasional flecks of leaf.
    for(let i=0;i<97;i++){
      const x=W*rand(),y=rand()*shore;
      glow(x,y,S*(.045+.176*rand()),i%2?'#a6cee00b':'#070d260e',.2+.72*rand());
    }
    for(let i=0;i<(portrait?192:260);i++){
      const x=W*rand(),y=shore*rand()*.79,v=rand()**4,r=.42+v*1.3;
      ctx.globalAlpha=.19+rand()*.65;
      if(v>.89){
        glow(x,y,10,'#fcb35e65');
        dash(x,y,r*.25,5.6,'#fada91ca');dash(x,y,3.6,r*.24,'#fff1c0');
      }
      dash(x,y,r,r,i%4?'#ffeac0':'#bce0ef');
    }
    ctx.globalAlpha=1;
    // Gilt, curled, die-cut cloud banks. The narrow edge catches the same
    // light as the window lattice. Each curl has its own spacing.
    function cloud(x,y,s,side,alpha){
      ctx.save();ctx.translate(x*W,y*H);ctx.scale(side*s*S/960,s*S/960);
      ctx.globalAlpha=alpha;
      ctx.lineJoin='round';ctx.lineCap='round';
      for(let j=0;j<3;j++){
        ctx.save();ctx.translate(0,j*6);ctx.scale(1-j*.048,1-j*.066);
        ctx.strokeStyle=j===0?'#f1c795ca':'#f1cd9696';ctx.lineWidth=j?.95:1.6;
        ctx.beginPath();ctx.moveTo(-218,0);ctx.lineTo(-105,0);
        ctx.bezierCurveTo(-95,-12,-84,-13,-68,-10);
        ctx.bezierCurveTo(-61,-28,-41,-36,-21,-29);
        ctx.bezierCurveTo(-5,-63,48,-62,57,-27);
        ctx.bezierCurveTo(84,-36,96,-14,100,-6);
        ctx.bezierCurveTo(111,-12,131,-9,136,0);
        ctx.lineTo(252,0);ctx.quadraticCurveTo(261,1,252,3);ctx.lineTo(66,3);
        ctx.stroke();if(!j){ctx.lineTo(-218,3);ctx.fillStyle='#d7a66b2a';ctx.fill()}
        ctx.restore();
      }
      ctx.strokeStyle='#f2d79cb7';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(-162,23);ctx.lineTo(168,23);ctx.moveTo(132,34);ctx.lineTo(203,34);
      ctx.moveTo(-90,-19);ctx.lineTo(-229,-19);ctx.moveTo(162,-11);ctx.lineTo(199,-11);ctx.stroke();
      ctx.restore();
    }
    if(portrait){
      cloud(.04,.143,.8,1,.69);cloud(.973,.259,.77,-1,.55);
      cloud(.28,.288,.37,1,.48);
    }else{
      cloud(.05,.125,1,1,.64);cloud(.92,.179,.94,-1,.64);
      cloud(.674,.087,.5,1,.5);
    }
    // Build up the distance in successive cuts. Each crest is a broken
    // contour rather than a sine wave. Short strokes below it suggest ink.
    function ridge(points,top,base,edge,k){
      const contour=[];
      function divide(x0,y0,x1,y1,rough){
        if(x1-x0<3.6){contour.push([x0,y0]);return}
        const u=.39+.22*rand();
        const x=lerp(x0,x1,u),y=lerp(y0,y1,u)+rough*(rand()-.5);
        divide(x0,y0,x,y,rough*.56);divide(x,y,x1,y1,rough*.56);
      }
      for(let j=1;j<points.length;j++){
        const [x0,y0]=points[j-1],[x1,y1]=points[j];
        divide(x0*W,y0*shore,x1*W,y1*shore,S*.031);
      }
      contour.push([W,points.at(-1)[1]*shore]);
      const path=new Path2D();path.moveTo(...contour[0]);
      for(const p of contour)path.lineTo(...p);
      ctx.strokeStyle=edge;ctx.lineWidth=k?.95:1.5;ctx.stroke(path);
      path.lineTo(W,shore+1);path.lineTo(0,shore+1);path.closePath();
      ctx.fillStyle=gradient(shore*(.54+.08*k),shore,[[0,top],[1,base]]);ctx.fill(path);
      ctx.save();ctx.clip(path);
      for(let j=0;j<contour.length;j++){
        const [x,y]=contour[j],height=(shore-y)*(.07+rand()*.63);
        if(j%4===0){
          ctx.strokeStyle=j%8?'#fcdfaa18':'#bad4d518';ctx.lineWidth=.66+rand()*2;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-height*.20,y+height*.43);
          ctx.lineTo(x-height*.19,y+height*.6);ctx.lineTo(x-height*.34,y+height);ctx.stroke();
        }
        for(let i=0;i<3;i++)dash(x+rand()*3,y+height*rand(),.5+rand(),.75,'#ced3c420');
      }
      ctx.restore();
      return contour;
    }
    const a=portrait?0:.066;
    ridge([[0,.61-a],[.062,.66],[.146,.723],[.207,.685],[.28,.743],[.322,.693],[.47,.868],[.612,.803],[.688,.746],[.784,.794],[.907,.593-a],[.957,.662],[1,.624-a]],'#476980','#d8ab90','#f6d9a8',0);
    ridge([[0,.716],[.04,.74],[.108,.648-a],[.148,.706],[.187,.779],[.228,.756],[.296,.872],[.456,.93],[.637,.799],[.683,.824],[.786,.691],[.89,.798],[.954,.70],[1,.753]],'#244b62','#90a09c','#f0cf9170',1);
    const bank=ridge([[0,.78],[.05,.807],[.098,.791],[.186,.861],[.245,.848],[.356,.954],[.55,.974],[.738,.892],[.795,.826],[.853,.852],[.941,.776],[1,.724]],'#233b52','#385964','#e4c18a94',2);
    for(let j=0;j<bank.length;j+=2){
      const [x,y]=bank[j],r=3+rand()**2*19;
      if((x>W*.31&&x<W*.68)||rand()<.25)continue;
      ctx.fillStyle='#254256';
      for(let k=0;k<3;k++){
        const l=r*(.14+k*.062),b=y-r*.68+k*r*.35;
        ctx.beginPath();ctx.moveTo(x,b-r*.43);ctx.lineTo(x+l,b);
        ctx.lineTo(x-l,b);ctx.fill();
      }
    }
    // A far bank of little white walls, curved black tiles and lamp light.
    for(let i=0;i<(portrait?42:88);i++){
      const x=W*rand(),y=shore-rand()*shore*.035,w=7+rand()*20;
      ctx.fillStyle='#193144';ctx.fillRect(x-w*.5,y-8,w,shore-y+9);
      ctx.beginPath();ctx.moveTo(x-w*.79,y-11);ctx.quadraticCurveTo(x-w*.3,y-8,x-w*.23,y-15);
      ctx.lineTo(x+w*.22,y-15);ctx.quadraticCurveTo(x+w*.36,y-9,x+w*.8,y-11);
      ctx.lineTo(x+w*.43,y-7);ctx.lineTo(x-w*.5,y-7);ctx.fill();
      if(i%4){
        glow(x,y-3,w*1.28,'#ff9b434d');
        for(let j=-1;j<=1;j++)dash(x+j*w*.23,y-3,1.17,1.84,'#ffdb94');
      }
    }
    ctx.fillStyle=gradient(shore,H,[[0,'#527983'],[.043,'#264f61'],[.21,'#143e51'],[.48,'#123344'],[.81,'#0b2236'],[1,'#101b34']]);
    ctx.fillRect(0,shore,W,H-shore);
    glow(mx,shore,S*.4,'#ffcf8f78',1.08);
    for(let j=0;j<1750;j++){
      const v=rand(),y=lerp(shore,H,v),z=1+v*3.4;
      const x=rand()*W;
      const warm=rand()<Math.exp(-Math.abs(x-mx)/(S*(.045+v*.06)))*.88;
      ctx.globalAlpha=warm?.19+.42*rand():.022+.10*rand();
      dash(x,y,(1+rand()**2*9)*z,(.17+rand()*.22)*z,warm?'#ffcc76':(j%2?'#99d6d7':'#080f2d'));
    }
    ctx.globalAlpha=1;
    return canvas;
  }
  // Tiny folded maquettes for each jacket. All dimensions are in units of
  // the foreground light. The face and reverse of a cut share its spine.
  function stock(T){
    const positions=[],ink=[];
    const triangle=(a,b,c,x,y=x,z=x)=>{
      positions.push(...a,...b,...c);
      for(const pigment of [x,y,z])ink.push(...new T.Color(pigment).toArray());
    };
    const quad=(a,b,c,d,x,y=x,z=x,w=y)=>{
      triangle(a,b,c,x,y,z);triangle(a,c,d,x,z,w);
    };
    function seal(){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      g.setAttribute('color',new T.Float32BufferAttribute(ink,3));
      return new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
    }
    return {triangle,quad,seal};
  }
  function lanternHouse(T){
    const {triangle,quad,seal}=stock(T);
    const tau=2*Math.PI;
    const p=(a,r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
    const gold='#ffc269',brass='#ac5523',jade='#185453',shadow='#5d1c1c';
    for(let j=0;j<6;j++){
      const a=tau*(j-.5)/6,b=a+tau/6;
      const band=(y0,y1,r0,r1,base,shine)=>{
        quad(p(a,r0,y0),p(b,r0,y0),p(b,r1,y1),p(a,r1,y1),base,base,shine,shine);
      };
      // A low lacquered float below six warm translucent panels.
      band(.025,.16,.54,.79,shadow,'#ab3624');
      band(.16,.2,.8,.8,brass,gold);
      band(.2,.28,.8,.54,jade,'#683923');
      for(let k=0;k<6;k++){
        const t=a+k*tau/36,s=t+tau/36;
        const light=k===0||k===5?'#ffb546':'#ffe58d';
        quad(p(t,.535,.28),p(s,.535,.28),p(s,.56,.77),p(t,.56,.77),'#ec4a1d','#ed501d',light,light);
        quad(p(t,.56,.77),p(s,.56,.77),p(s,.58,1.31),p(t,.58,1.31),light,light,'#ec661d','#e75219');
      }
      quad(p(a-.048,.556,.26),p(a+.048,.556,.26),p(a+.039,.60,1.34),p(a-.039,.60,1.34),shadow,brass,shadow,shadow);
      for(const y of [.36,1.135])band(y,y+.028,.61,.61,'#a44d1d',gold);
      band(1.26,1.35,.62,.82,shadow,'#a53b1c');
      band(1.35,1.40,.83,.86,brass,gold);
      // The six upturned eaves and ribs meet at a raised brass finial.
      const roof=(ang,u)=>p(ang,.11+.82*u,1.972-.58*Math.pow(u,.63)+.137*u**3*Math.cos((ang-a)*6));
      for(let v=0;v<6;v++){
        const x=a+v*tau/36,y=x+tau/36;
        for(let k=0;k<5;k++){
          const u=k/5,q=u+.2;
          quad(roof(x,u),roof(y,u),roof(y,q),roof(x,q),v%2?'#247373':'#20635a',jade,'#11383f','#16333b');
        }
        quad(roof(x,1),roof(y,1),p(y,.93,roof(y,1)[1]-.047),p(x,.93,roof(x,1)[1]-.047),gold,gold,brass,brass);
      }
      for(let k=0;k<5;k++){
        const u=k/5,q=u+.2;
        quad(roof(a-.028,u),roof(a+.028,u),roof(a+.028,q),roof(a-.028,q),gold,brass,gold,gold);
      }
      band(1.93,2.03,.15,.086,brass,gold);
      triangle(p(a,.086,2.03),p(b,.086,2.03),[0,2.21,0],gold,'#ffd985','#fff1b8');
      for(const s of [-1,1]){
        const tassel=p(a,.865,1.41),thread=p(a+s*.015,.865,1.12);
        triangle(tassel,thread,p(a-s*.012,.865,1.12),gold);
        triangle(thread,p(a+s*.086,.87,.856),p(a,.88,.83),'#ea7026','#bf1d16',shadow);
      }
    }
    return seal();
  }
  function riverCarp(T,pearl){
    const {triangle,quad,seal}=stock(T);
    const tau=Math.PI*2,spine=pearl?'#fff2bc':'#ffe19d',base=pearl?'#ebdbc0':'#cf3316';
    const highlight=pearl?'#fffce3':'#fd6b23',tip=pearl?'#d86130':'#ffbc52';
    const body=[[.96,.024],[.89,.145],[.70,.235],[.46,.278],[.18,.259],[-.13,.21],[-.41,.137],[-.72,.072]];
    const section=([x,r],i)=>[x,.11+r*.52*Math.cos(i*tau/10),r*Math.sin(i*tau/10)];
    for(let j=0;j<7;j++){
      for(let i=0;i<10;i++){
        const spot=pearl&&((j===1&&(i===0||i===9))||(j===3&&i<=2)||(j===5&&i>=8));
        const mask=!pearl&&((j===2&&i===1)||(j===4&&i>7)||(j===5&&i===0));
        const dark=i>=2&&i<=7;
        const c=spot?'#d53a18':mask?'#fff1c6':dark?'#995537':base;
        const light=spot?'#ffa44e':mask?'#fff3d1':dark?base:highlight;
        quad(section(body[j],i),section(body[j+1],i),section(body[j+1],i+1),section(body[j],i+1),light,c,c,light);
      }
    }
    for(const side of [-1,1]){
      // Forked silk tail and two pleated fins.
      for(let i=0;i<7;i++){
        const tail=j=>[-1.04-.38*Math.sin(j*.26),.076+.017*(j%2),side*(.016+.051*j)];
        triangle([-.63,.126,0],tail(i),tail(i+1),base,tip,i%2?spine:base);
        const fin=j=>[.36-.47*Math.sin(j*.247),.083,side*(.287+.037*j)];
        triangle([.48,.17,side*.16],fin(i),fin(i+1),base,i%2?tip:spine,tip);
      }
      for(let j=0;j<9;j++){
        const eye=k=>[.755+.04*Math.cos(k*tau/9),.189,side*(.142+.035*Math.sin(k*tau/9))];
        triangle([.755,.2,side*.142],eye(j),eye(j+1),'#210e0b');
      }
      for(let j=2;j<7;j++){
        const [x,r]=body[j],e=[x,.123+.54*r,0],m=[x,.12+.44*r,.47*r*side];
        triangle(e,m,[x-.037,.117+.535*r,0],spine,tip,base);
      }
    }
    const fish=seal(),attr=fish.geometry.attributes.position;
    // Tea-blue water over the folded scales. Place the glints at the
    // waterline, with a longer broken wake behind each forked tail.
    const colors=fish.geometry.attributes.color;
    for(let i=0;i<attr.count;i++){
      const k=Math.min(.9,.6+attr.getY(i));
      colors.setXYZ(i,colors.getX(i)*k+.008,colors.getY(i)*k+.026,colors.getZ(i)*k+.042);
    }
    const pulse={value:0};
    const trail=new T.Mesh(new T.PlaneGeometry(6,3.7),new T.ShaderMaterial({
      uniforms:{pulse},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 water;
        void main(){
          water=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`varying vec2 water;uniform float pulse;
        void main(){
          vec2 p=water;
          p.y+=.036*sin(p.x*7.-pulse)*smoothstep(-1.9,.31,p.x);
          float ring=length((p-vec2(.94,0.))*vec2(.63,1.));
          float side=atan(p.y,p.x-.94);
          float glint=.54+.46*cos(9.*side+sin(pulse*.49));
          float ripples=.0;
          for(int i=0;i<3;i++){
            float f=fract(.127*pulse+float(i)/3.);
            float d=ring-.34-f*1.45;
            ripples+=exp(-abs(d)*34.)*(1.-f)*glint;
          }
          float a=abs(p.y)-.29-(1.54-p.x)*.28;
          float wake=exp(-abs(a)*31.)*smoothstep(-2.78,.04,p.x)*(1.-smoothstep(1.12,1.72,p.x));
          float sheen=exp(-.86*p.x*p.x-2.9*p.y*p.y);
          vec3 blue=vec3(.13,.37,.41)*(.12*sheen+.44*ripples);
          vec3 gold=vec3(.84,.46,.18)*(.26*wake+.21*ripples);
          gl_FragColor=vec4(blue+gold,1.-smoothstep(1.46,1.84,abs(p.y)));
        }`
    }));
    trail.rotation.x=-Math.PI/2;trail.position.x=-.56;trail.renderOrder=6;
    fish.add(trail);
    const rest=new Float32Array(attr.array);
    const arc=Array.from({length:39},()=>[0,0,0]);
    attr.setUsage(T.DynamicDrawUsage);
    fish.frustumCulled=false;
    // Integrate the direction of the backbone to preserve arc length.
    // The travelling bend is strongest at the fork, with the head leading.
    function swim(phase){
      pulse.value=phase;
      let x=.96,z=0;
      for(let j=0;j<arc.length;j++){
        const f=j/(arc.length-1),angle=.83*f**1.25*Math.sin(phase-f*4.03);
        const a=arc[j];a[0]=x;a[1]=z;a[2]=angle;
        x-=.065*Math.cos(angle);z+=.065*Math.sin(angle);
      }
      for(let k=0;k<attr.count;k++){
        const i=k*3,s=Math.max(0,(.96-rest[i])/.065),j=Math.min(arc.length-2,Math.floor(s)),u=s-j;
        const a=arc[j],b=arc[j+1],off=rest[i+2],angle=a[2]*(1-u)+b[2]*u;
        attr.setXYZ(k,a[0]*(1-u)+b[0]*u+off*Math.sin(angle),rest[i+1],a[1]*(1-u)+b[1]*u+off*Math.cos(angle));
      }
      attr.needsUpdate=true;
    }
    return {fish,swim};
  }
  // The light and fish positions are anchored in the lake. They stay
  // there as the camera moves into town and orbits the book.
  function waterLights(T,scene,folio,law,halo){
    const stage=new T.Group();
    scene.add(stage);
    const lantern=folio.id==='C',fish=folio.id==='B';
    const pair=fish?[riverCarp(T,true),riverCarp(T,false)]:[];
    const pool=new T.Vector3();
    let reach=0,orbitDepth=0;
    for(const creature of pair)stage.add(creature.fish);
    const drift=[];
    if(folio.id==='A'){
      const cut=stock(T);
      cut.quad([-.6,0,0],[.14,.22,-.46],[.78,.19,-.14],[.07,.107,0],'#9d293c','#fcaeb7','#f6d9c9','#f2948f');
      cut.quad([-.6,0,0],[.07,.107,0],[.7,.17,.23],[.12,.14,.4],'#922f31','#d44849','#fee5ca','#f69398');
      const petal=cut.seal();
      for(let i=0;i<12;i++){const part=petal.clone();stage.add(part);drift.push(part)}
    }
    const print=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
    const vertex=[],colors=[];
    const vec=(r,a,y)=>[r*Math.cos(a),y,r*Math.sin(a)];
    function tri(a,b,c,ca,cb=ca,cc=ca){
      vertex.push(...a,...b,...c);
      for(const color of [ca,cb,cc])colors.push(...new T.Color(color).toArray());
    }
    for(let ring=0;ring<3;ring++){
      const n=ring===2?7:9;
      for(let j=0;j<n;j++){
        const a=(j+ring*.5)*Math.PI*2/n,s=Math.PI/n;
        const r=[1.04,.82,.53][ring],h=[.34,.58,.72][ring]*(1+.047*Math.sin(j*23));
        const root=vec(.11,a,0),knot=vec(r*.56,a,h*.23);
        const l=vec(r*.72,a-s*.93,h*.72),right=vec(r*.72,a+s*.91,h*.69);
        const tip=vec(r,a,h);
        const dark=['#b42130','#d43820','#f57c30'][ring];
        const bright=['#fb745e','#ffb557','#ffdc75'][ring];
        const edge=ring===2?'#fff3a1':'#ffc276';
        tri(root,l,knot,bright,dark,edge);
        tri(knot,l,tip,bright,dark,edge);
        tri(root,knot,right,'#ff8e37',bright,dark);
        tri(knot,tip,right,edge,bright,dark);
        tri(l,tip,vec(r*.70,a-s*.9,h*.755),'#ffcd82');
        tri(tip,right,vec(r*.69,a+s*.913,h*.72),'#ffa351');
      }
    }
    const folded=new T.BufferGeometry();
    folded.setAttribute('position',new T.Float32BufferAttribute(vertex,3));
    folded.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    const flame=new T.LatheGeometry([[.01,.22],[.115,.38],[.143,.54],[.095,.74],[.024,.96],[0,1.02]]
      .map(pt=>new T.Vector2(...pt)),9);
    const fire=new T.MeshBasicMaterial({color:new T.Color(3,1.52,.46)});
    const aura=new T.PlaneGeometry(8,9);
    const lanternPrint=lantern?lanternHouse(T):null;
    const records=Array.from({length:3},(_,i)=>{
      const root=new T.Group(),petals=lantern?lanternPrint.clone():new T.Mesh(folded,print),wick=new T.Mesh(flame,fire);
      wick.visible=!lantern;
      stage.add(root);root.add(petals,wick);
      const bloom=new T.Sprite(halo.clone());
      bloom.scale.setScalar(3.6);bloom.position.set(0,.56,.08);root.add(bloom);
      const anim={value:0};
      const wet=new T.Mesh(aura,new T.ShaderMaterial({
        uniforms:{seconds:anim},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
        vertexShader:`varying vec2 xy;
          void main(){xy=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`varying vec2 xy;uniform float seconds;
          void main(){
            vec2 p=xy;float t=seconds;
            float d=length(p*vec2(1.,.96))+.018*sin(17.*p.y+t*1.1);
            float worn=.61+.26*sin(p.y*59.+p.x*4.+t*2.7)+.13*sin(p.y*107.-t*1.9);
            float pool=exp(-.93*d*d)*(.42+.66*worn);
            float angle=atan(p.y,p.x);
            float wave=.0;
            for(int k=0;k<3;k++){
              float travel=fract(t*.134+float(k)*.333);
              float r=d-(.62+travel*2.92);
              float glint=smoothstep(-.66,.8,cos(angle*3.+float(k)*4.+t*.45));
              wave+=exp(-abs(r)*35.)*glint*(1.-travel)*.64;
            }
            p.x+=.029*sin(32.*p.y+t)+.08*sin(13.*p.y-t*.4);
            float fleck=exp(-abs(p.x)*6.4)*exp(-abs(p.y+.69)*1.03)*worn*1.33;
            vec3 lamp=vec3(.94,.24,.048)*pool+vec3(1.55,.72,.16)*fleck+vec3(.92,.47,.21)*wave;
            gl_FragColor=vec4(lamp,1.-smoothstep(3.1,3.9,d));
          }`
      }));
      wet.rotation.x=-Math.PI*.5;wet.renderOrder=6;root.add(wet);
      return {root,petals,wick,bloom,anim,origin:new T.Vector3(),size:0};
    });
    const camera=new T.PerspectiveCamera(),ray=new T.Raycaster();
    const surface=new T.Plane(new T.Vector3(0,1,0),.203);
    function fit(){
      const shape=law.frame(innerWidth,innerHeight,1,folio.id);
      const aspect=innerWidth/innerHeight;
      folio.aim(camera,shape,new T.Vector3(...shape.pivot),shape.span,shape.pitch,shape.yaw);
      const lake=(x,y,out=new T.Vector3())=>{
        ray.setFromCamera(new T.Vector2(x*2-1,1-y*2),camera);
        return ray.ray.intersectPlane(surface,out);
      };
      const spanAt=pt=>aspect*shape.span*pt.distanceTo(camera.position)/shape.distance;
      // Fit the whole orbit between the edge of the page and the near
      // edge of the viewport. On wider paper the pool moves to the left.
      if(aspect<1.06){
        const limit=lake(.53,.972).z;
        lake(.53,.82,pool);
        orbitDepth=2.33-.6*law.band(aspect,.5,1);
        reach=Math.min(.063*spanAt(pool),(limit-3.95)/(2*orbitDepth+1.87));
        pool.z=Math.max(pool.z,3.95+(orbitDepth+.95)*reach);
      }else{
        const left=lake(.018,.55).x;
        const wide=law.band(aspect,1.34,1.63);
        lake(.063+wide*.014,.534+.01*wide,pool);
        reach=Math.min((.016+.005*wide)*spanAt(pool),(-6.2-left)/5.63,.361);
        pool.x=law.clamp(pool.x,left+2.77*reach,-6.2-2.81*reach);
        orbitDepth=2.33;
      }
      const layout=aspect<.72?[[.155,.829,.054],[.31,.756,.021],[.856,.73,.035]]:
        aspect<1.06?[[.153,.887,.039],[.31,.861,.019],[.809,.89,.026]]:
        [[.064,.751,.021],[.056+.059*law.band(aspect,1.33,1.63),.656,.012],[.931,.698,.018]];
      records.forEach(({origin},i)=>{
        const [x,y,r]=layout[i];
        lake(x,y,origin);
        let R=r*spanAt(origin);
        if(aspect>=1.06){
          // Use the actual side channel on tablets. Merely pushing
          // a light forward can drop it below the bottom of the frame.
          const side=x<.5?-1:1;
          const edge=side*lake(side<0?.019:.981,y).x;
          R=Math.min(R,.397,(edge-6.16)/3.21);
          origin.x=side*law.clamp(side*origin.x,6.16+1.54*R,edge-1.55*R);
        }else if(Math.abs(origin.x)<6.28+R){
          origin.z=Math.max(4.12+R,origin.z);
        }
        records[i].size=R;
        if(lantern)records[i].size*=1.18;
      });
    }
    fit();
    return {stage,fit,draw(t,reveal,zoom){
      stage.visible=reveal>.01&&zoom<.996;
      if(!stage.visible)return;
      const show=law.band(reveal,0,.88)*(1-law.band(zoom,.13,1));
      for(const [i,{fish,swim}] of pair.entries()){
        const a=.55+i*Math.PI+t*.38;
        fish.position.copy(pool);
        fish.position.x+=Math.cos(a)*2.21*reach;
        fish.position.z+=Math.sin(a)*orbitDepth*reach;
        fish.rotation.y=-Math.atan2(orbitDepth*Math.cos(a),-2.21*Math.sin(a));
        fish.scale.setScalar(show*reach);
        swim(t*3.54+i*1.88);
      }
      drift.forEach((part,i)=>{
        const {origin,size}=records[i%3];
        const a=i*2.405+t*.051,r=size*(1.64+((i*1.618)%1)*2.31);
        part.position.copy(origin);
        part.position.x+=r*Math.cos(a)+.13*Math.sin(t*.55);
        part.position.z+=r*Math.sin(a)*.85;
        part.position.y+=.013+size*.025*Math.sin(i+t*.59)+size*(1-show)*3;
        part.rotation.y=a*1.46;
        part.scale.setScalar(size*show*(.19+.17*Math.cos(i*1.07)**2));
      });
      records.forEach(({root,petals,wick,bloom,anim,origin,size},i)=>{
        const clock=t*.88+i*4.8;
        const light=.94+.06*Math.sin(clock*3.4)+.05*Math.sin(clock*6.91);
        const k=law.band(reveal,.04*i,.83+i*.078)*(1-law.band(zoom,.13,1));
        root.scale.setScalar(Math.max(.0001,size*k));
        root.position.copy(origin);
        root.position.x+=Math.min(.17,.44*size)*Math.sin(clock*.37);
        root.position.z+=Math.min(.105,.36*size)*Math.sin(clock*.53);
        petals.position.y=.036+.017*Math.sin(clock*1.9);
        petals.rotation.set(.037*Math.sin(clock*1.9),lantern?.25+.28*Math.sin(clock*.58):clock*.086,.045*Math.sin(clock*1.21));
        wick.scale.y=light;
        wick.rotation.z=.11*Math.sin(clock*1.83);
        bloom.material.opacity=(lantern?.58:.59)*light;anim.value=clock;
      });
    }};
  }
  global.XinsuiDusk={landscape,waterLights};
})(window);
