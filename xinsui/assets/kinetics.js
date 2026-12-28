(function (global) {
  'use strict';
  // Shared travel measured at three physical stops: sleeve -1, reader 0,
  // village +1. Changing the destination never resets the current leaf.
  const clamp = (n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
  function ease(n) { n=clamp(n); return n*n*(3-2*n); }
  const band=(q,a,b)=>ease((q-a)/(b-a));
  const mix=(a,b,k)=>a+(b-a)*k;
  const radius=27.42;
  function track(initial=-1,id='A') {
    let value=initial, goal=initial, start=initial, time=0, duration=0;
    const coverTime={A:.84,B:.89,C:.97}[id];
    return {
      get value(){return value},
      get target(){return goal},
      get moving(){return value!==goal},
      seek(pos){
        if (!Number.isFinite(pos))return;
        start=goal=value=clamp(pos,-1,1);
        duration=time=0;
      },
      go(to){
        if(!Number.isFinite(to))return;
        to=clamp(to,-1,1);
        if(to===goal)return;
        start=value;goal=to;time=0;
        const paper=Math.abs(Math.min(0,to)-Math.min(0,value));
        const village=Math.abs(Math.max(0,to)-Math.max(0,value));
        const opening=to>value;
        duration=coverTime*(opening?1:.86)*paper**.81+
          (opening?3.38:2.65)*village**.84;
      },
      tick(dt,reduce=false){
        if(value===goal)return value;
        time+=clamp(dt,0,goal<=0&&start<0?.14:.065);
        if (reduce||time>=duration||duration===0) return value=goal;
        // A short acceleration and release with a broad middle. The bridge
        // has enough time to rise before the camera reaches the river.
        const u=time/duration;
        const v=clamp(u*.28+ease(u)*.72);
        value=mix(start,goal,v);
        return value;
      }
    };
  }

  function frame(w,h,value,id) {
    const q=clamp(value),open=clamp(1+value),aspect=w/h;
    const narrow=band(1.18-aspect,0,.66);
    const size=Math.floor(Math.min(w*.887,h*.708,610));
    const wide=w/size>=1.98;
    const readerWidth=Math.min(size*.968,w*(id==='B'?.757:.773));
    const width=size*(1-(1-readerWidth/size)*ease(open)**(wide?1:2.18)
      -(wide?.038:.029)*Math.sin(Math.PI*open));
    const wingTrim=band(readerWidth/w,.59,.754)*band(open,.38,1);
    const height=width*1.25;
    const release=band(q,0,.215);
    const roll=band(q,.196,.492);
    const tip=band(q,.074,.843);
    const pull=band(q,.006,.218);
    const press=band(q,.43,1);
    const rise=band(q,.146,.856);
    const farSpan=Math.max(10.62,14.27/aspect);
    const dawn=6*h/width;
    // Keep the rising page corners in frame. As the leaves settle we can
    // move in on the bridge. On phones the side shops remain within orbit.
    const display=Math.max(10.11,14.33/aspect);
    // A 4:3 tablet needs a narrow strip of water either side of the
    // stock. Keep the tall phone span and the desktop height unchanged.
    const close=Math.max(10.58,(14.03+1.21*band(aspect,.88,1.29))/aspect);
    const hingeSpan=mix(dawn,Math.max(display,dawn),pull);
    const span=mix(hingeSpan,close,press)+.23*Math.sin(Math.PI*q);
    const distance=mix(radius,span/(2*Math.tan(13*Math.PI/180)),band(q,.13,.77));
    return {id,open,q,width,height,readerWidth,wide,wingTrim,release,roll,rise,span,distance,
      narrow,tip,farSpan,day:band(q,.152,.86),
      pitch:mix(Math.PI/2,.588+.106*narrow,tip),
      yaw:(.083-.036*narrow)*tip+.078*Math.sin(Math.PI*tip),
      pivot:[-.026*narrow*press, .035+(1.87+1.22*narrow)*rise, -.16*tip],
      shadow:(1-.75*ease(open))*Math.sin(Math.PI*open)};
  }
  // Posts swing between parallel rings, alternately forward and back.
  // dh hypot dz is the fixed length, independent of the opening angle.
  function belfry(h,q,i,origin){
    const u=band(q,i*.108,.569+i*.108);
    const angle=(i%2?-1:1)*(1-u)*1.469;
    const cy=Math.cos(angle),sz=Math.sin(angle);
    const apron=.762*h;
    const rise=.162+.838*band(u,.098,.957);
    const eave={y:origin.y+apron*cy,z:origin.z+apron*sz};
    return {u,cy,sz,angle,rise,eave,capY:eave.y-rise*apron,
      top:{y:eave.y+(h-apron)*rise,z:eave.z}};
  }
  // Rotate an interior side return about its bracket while the facade inclines.
  // Its lower edge must remain on the same floor, even partway through the fold.
  function sideReturn(a,theta){
    const c=Math.cos(a),s=Math.sin(a),ct=Math.cos(theta),st=Math.sin(theta);
    return [ct,-s*st,-c*st, st,s*ct,c*ct];
  }
  function mountainFolds(height,deployment){
    const angle=(1-band(deployment,0,.405))*1.481;
    const result=[],length=height/6;
    let y=0,z=0;
    for(let i=0;i<6;i++){
      const a=i%2?-angle:angle;
      result.push({a,y,z,length});
      y+=length*Math.cos(a);z+=length*Math.sin(a);
    }
    return result;
  }
  // A quick rim sweep starts the return; the paper carries the remainder.
  // Slow, short drags stay underneath the finger and can rest at any angle.
  function dragPaper({edge,start,delta,width,duration}){
    const span=Math.min(650,width*.73);
    const grip=edge?.395+.605*band(duration,210,670):1;
    return clamp(start+delta/span*grip,-1,1);
  }
  function releasePaper({edge,start,delta,width,duration,value}){
    const distance=Math.abs(delta);
    if(edge){
      if(delta<=-Math.min(455,width*.48)||
        (delta<=-Math.min(96,width*.16)&&duration<460)||value<=.1)return 0;
      if(distance<Math.min(43,width*.095)||value>.916)return 1;
      return null;
    }
    const nearest=Math.round(value)||0;
    // A deliberate sweep straight out of a resting stop can take more
    // than 420 ms on a busy phone. Catch the final angle of that fold,
    // without snapping a slower partial drag out of the reader's hand.
    if(Number.isInteger(start)&&Math.abs(value-start)>.83&&Math.abs(value-nearest)<.17)return nearest;
    if(distance>Math.min(85,width*.16)&&duration<420)return delta>0?Math.floor(start)+1:Math.ceil(start)-1;
    return Math.abs(value-nearest)<.085?nearest:null;
  }
  function waterKey(seconds,rise,x,y) {
    return [Math.floor(seconds*24),Math.round(rise*120),Math.round(x*4),Math.round(y*4)].join('/');
  }
  global.XinsuiKinetics=Object.freeze({frame,track,waterKey,clamp,band,mix,ease,radius,belfry,sideReturn,mountainFolds,dragPaper,releasePaper});
})(window);
