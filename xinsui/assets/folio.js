(function (global) {
  'use strict';
  const kit=global.XinsuiPlates, law=global.XinsuiKinetics;
  const photos={
    A:['paper.webp','bridge.webp','MOON'],
    B:['fish.webp','grain.png','CARP'],
    C:['silk.webp','lamp.webp','LANTERN']
  };

  // A common 6 × 7.5 centre and two 3-unit leaves. The carrier shares the
  // same world axes and camera with the town, including the two paper joints.
  const INK=.035;
  function anglesFor(id,side,pose) {
    const angles=kit.angles(id,pose.open,side,pose.wide);
    // With a larger writing surface keep both foreshortened wings in the
    // narrow portrait frame, including the carved ends of the two koi.
    const trim=pose.wingTrim*(id==='B'?6.7:7.9)*Math.PI/180;
    return angles.map((a,i)=>i===0||id==='C'?a-trim:a);
  }
  function aim(camera,pose,focus,span,elevation,bearing) {
    const d=pose.distance,c=Math.cos(elevation);
    camera.aspect=innerWidth/innerHeight;
    camera.fov=360/Math.PI*Math.atan(span/(2*d));
    // Keep a useful depth interval even on a tall phone. The page and
    // the table are only a few millimetres apart during the first fold.
    camera.near=Math.max(.18,d*.115);
    camera.far=Math.max(84,d*2.43);
    camera.position.set(focus.x+d*c*Math.sin(bearing),focus.y+d*Math.sin(elevation),
      focus.z+d*c*Math.cos(bearing));
    camera.rotation.set(-elevation,bearing,0,'YXZ');
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  // CSS uses the same homogeneous screen transform as the printed centre.
  // Keep the original DOM and scroll container mounted. Never rasterize ink.
  function registration(T,camera,w) {
    const v=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const at=new T.Vector4(0,INK,0,1).applyMatrix4(v);
    const x=new T.Vector4(6/w,0,0,0).applyMatrix4(v);
    const y=new T.Vector4(0,0,6/w,0).applyMatrix4(v);
    const column=q=>[.5*innerWidth*q.x/at.w,-.5*innerHeight*q.y/at.w,0,q.w/at.w];
    return [...column(x),...column(y),0,0,1,0,...column(at)];
  }

  function asset(id,name) {
    const cache=global.XinsuiOffline?.[id];
    return cache?.[name] || (name==='desk.jpg'?'assets/':'assets/bindings/')+name;
  }
  async function decode(url) {
    const im=new Image();
    im.decoding='async';
    im.src=url;
    if(im.decode)await im.decode();
    else if(!im.complete)await new Promise((resolve,reject)=>{im.onload=resolve;im.onerror=reject});
    if(!im.naturalWidth)throw Error('missing print');
    return im;
  }
  async function load(card) {
    const [base,inlay]=photos[card.id];
    const files=[base,inlay,'desk.jpg'];
    if(card.id==='C')files.push('cutout.svg');
    const layers=await Promise.all(files.map(name=>decode(asset(card.id,name))));
    if(location.protocol==='file:'&&!global.XinsuiOffline?.[card.id])throw Error('offline plates missing');
    return layers;
  }
  function map(T,image){
    const value=new T.Texture(image);
    value.flipY=false;
    value.anisotropy=2;
    value.needsUpdate=true;
    return value;
  }
  function create(canvas,card,layers) {
    const T=global.THREE, id=card.id;
    // The village already uses a multisampled linear target. Avoid a
    // second full-screen resolve on high-density phones.
    const params={alpha:true,antialias:devicePixelRatio<1.75,powerPreference:'high-performance'};
    const context=canvas.getContext('webgl2',params);
    if(!context)throw Error('WebGL2 unavailable');
    const renderer=new T.WebGLRenderer({canvas,context,...params});
    renderer.setClearColor(0,0);
    const camera=new T.PerspectiveCamera();
    const sheet=new T.Scene();
    const pivot=new T.Vector3();
    const grain=map(T,layers[2]);
    const shared={
      stock:{value:map(T,layers[0])},insert:{value:map(T,layers[1])},grain:{value:grain},
      tracing:{value:layers[3]?map(T,layers[3]):grain},
      seconds:{value:0},pointer:{value:new T.Vector2()},p:{value:0},
      release:{value:0},roll:{value:0}
    };
    const wings=[-1,1].map(side=>{
      const folds={value:new T.Vector3()};
      const mat=new T.ShaderMaterial({
        defines:{[photos[id][2]]:1},side:T.DoubleSide,
        vertexShader:kit.vertex,fragmentShader:kit.fragment,
        uniforms:{...shared,folds,side:{value:side}}
      });
      const geo=kit.leaves(id,side,T);
      const pos=geo.attributes.position,flatten=new Float32Array(pos.count);
      for(let n=0;n<pos.count;n++){
        const seam=kit.split(id,pos.getY(n));
        flatten[n]=500/(side<0?seam:1000-seam);
      }
      geo.setAttribute('flatten',new T.BufferAttribute(flatten,1));
      const wing=new T.Mesh(geo,mat);
      wing.scale.setScalar(.006);
      wing.rotation.x=-Math.PI/2;
      wing.position.y=INK;
      wing.frustumCulled=false;
      sheet.add(wing);
      return {side,folds};
    });
    // A rolled paper edge travels with the top of the printed lining.
    // Both faces have a small thickness. Its shadow falls into the surface
    // just revealed by the roll, ahead of the sheet in the same camera.
    const trim={A:0xb38c4b,B:0x9e3826,C:0x1e605b}[id];
    const lipUniforms={advance:shared.roll,grain:shared.grain,trim:{value:new T.Color(trim)}};
    const rim=new T.Mesh(new T.PlaneGeometry(1,1,12,18),new T.ShaderMaterial({
      uniforms:lipUniforms,side:T.DoubleSide,depthTest:true,depthWrite:true,
      vertexShader:`
        uniform float advance;
        varying vec2 uvPaper;
        varying float curvature;
        void main(){
          float a=uv.y*2.744;
          float rise=smoothstep(.0,.052,advance)*(1.-smoothstep(.925,1.,advance));
          float r=(.045+.074*sin(advance*3.14159))*rise;
          vec3 p=vec3(12.*position.x,.035+r*(1.-cos(a)),7.5*(advance-.5)-r*sin(a));
          uvPaper=uv;curvature=a;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform sampler2D grain;
        uniform vec3 trim;
        varying vec2 uvPaper;
        varying float curvature;
        void main(){
          vec2 uv=uvPaper;
          float tooth=texture2D(grain,vec2(uv.x,uv.y*.042+.2)).r-.87;
          float crease=exp(-3500.*pow(abs(uv.x-.25),2.))+exp(-3500.*pow(abs(uv.x-.75),2.));
          float sat=.745+.252*cos(curvature-.53)-.075*crease;
          vec3 stock=vec3(1.,.958,.853)*sat;
          float gold=smoothstep(.69,.75,uv.y)*(1.-smoothstep(.82,.87,uv.y));
          vec3 paper=mix(stock,mix(trim,vec3(.966,.75,.38),.53),gold);
          gl_FragColor=vec4(paper+.105*tooth+.067*exp(-23.*abs(uv.y-.18)),1.);
        }`
    }));
    const sweep=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
      uniforms:lipUniforms,side:T.DoubleSide,transparent:true,depthWrite:false,
      vertexShader:`
        uniform float advance;
        varying vec2 coords;
        void main(){
          coords=uv;
          vec3 p=vec3(12.14*position.x,.031,7.5*(advance-.5)-.33*uv.y);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        uniform float advance;
        varying vec2 coords;
        void main(){
          float end=smoothstep(.0,.052,advance)*(1.-smoothstep(.94,1.,advance));
          float falloff=exp(-3.*coords.y)*smoothstep(0.,.019,min(coords.x,1.-coords.x));
          gl_FragColor=vec4(.164,.104,.069,.36*falloff*end);
        }`
    }));
    rim.frustumCulled=sweep.frustumCulled=false;
    sheet.add(rim,sweep);
    const dpr=()=>Math.min(devicePixelRatio||1,2.25,Math.sqrt(1620000/(innerHeight*innerWidth)));
    function resize() {
      const ratio=dpr();
      if(Math.abs(renderer.getPixelRatio()-ratio)>.001)renderer.setPixelRatio(ratio);
      renderer.setSize(innerWidth,innerHeight,false);
    }
    resize();
    return {
      camera, renderer, aim, resize, id, canvas,
      async prime(){
        // Keep the complete printed cover on screen until both of its
        // leaves have arrived on the GPU. Yield to touches between uploads.
        if(renderer.extensions.has('KHR_parallel_shader_compile'))
          await renderer.compileAsync(sheet,camera);
        for(const t of new Set([shared.stock.value,shared.insert.value,grain,shared.tracing.value])){
          if(context.isContextLost())return;
          renderer.initTexture(t);
          await new Promise(requestAnimationFrame);
        }
      },
      registration:w=>registration(T,camera,w),
      desk(pose){
        pivot.set(...pose.pivot);
        aim(camera,pose,pivot,pose.span,pose.pitch,pose.yaw);
      },
      draw(pose,head,clock,aboveTown) {
        if(pose.roll>=1)return;
        shared.p.value=pose.open;
        shared.release.value=pose.release;
        shared.roll.value=pose.roll;
        // Keep a zero-height lip on the same assembled leaf. The shadows
        // vanish at zero, and the first visible curl needs no new pipeline.
        rim.visible=sweep.visible=true;
        shared.pointer.value.set(head.x,head.y);
        shared.seconds.value=clock;
        for(const {side,folds} of wings){
          const angles=anglesFor(id,side,pose);
          const end=id==='C'?[Math.PI,Math.PI,Math.PI]:[Math.PI,0,0];
          folds.value.set(...angles.map((a,n)=>law.mix(a,end[n],pose.release)));
        }
        if(aboveTown){renderer.autoClear=false;renderer.clearDepth()}
        renderer.render(sheet,camera);
        renderer.autoClear=true;
      }
    };
  }
  // Both the photo fallback and the real-time covers use the chosen artwork.
  // The fallback needs no canvas readback or WebGL, even under file://.
  function fallback(holder,card){
    const nodes=[];
    for(const side of [-1,1]){
      const wing=document.createElement('span');
      wing.className='paper-wing '+(side<0?'paper-west':'paper-east');
      const cut=[];
      for(let k=0;k<=96;k++)cut.push((kit.split(card.id,k*1250/96)/10)+'% '+(100*k/96)+'%');
      const path='polygon('+(side<0?'0':'100')+'% 0,'+cut.join(',')+','+(side<0?'0':'100')+'% 100%)';
      for(const back of [false,true]){
        const face=document.createElement('span');
        face.className=back?'paper-inside':'paper-outside';
        const print=document.createElement('img');
        print.alt='';print.src=card.cover;
        face.append(print);face.style.clipPath=path;
        wing.appendChild(face);
      }
      wing.lastElementChild.hidden=true;
      nodes.push({side,wing});
      holder.appendChild(wing);
    }
    return pose=>{
      holder.style.perspective=(pose.readerWidth*4.57)+'px';
      for(const {side,wing} of nodes){
        const angles=anglesFor(card.id,side,pose);
        const angle=card.id==='B'?angles[0]+angles[1]/2:angles[0];
        const turn=law.mix(angle,Math.PI,pose.release);
        // Safari sometimes composites both clipped faces while the WebGL
        // print is loading. Select the visible side before the first paint.
        wing.firstElementChild.hidden=turn>Math.PI*.5;
        wing.lastElementChild.hidden=turn<=Math.PI*.5;
        wing.style.transform='rotateY('+side*turn+'rad)';
      }
    };
  }
  global.XinsuiFolio={create,load,fallback};
})(window);
