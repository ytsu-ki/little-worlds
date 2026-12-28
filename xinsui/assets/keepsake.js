// Reader and writing desk in one portable file. Only the selected, sealed
// v1 fragment crosses into a new edition. No DOM snapshots or storage dump.
(function setup(root) {
  'use strict';
  const covers=['plum','fish','lion'];
  const scripts=['greeting','kinetics','folio-base','folio','three.min','dusk','card-scene','letter'];
  const sheets=['plum-face.webp','fish-face.webp','lion-face.webp',
    'plum-small.webp','fish-small.webp','lion-small.webp',
    'paper.webp','bridge.webp','fish.webp','grain.png','silk.webp','lamp.webp','cutout.svg'];
  const source=['plum.html','assets/letter.css','assets/LongCang-OFL.txt','assets/Three-MIT.txt',
    ...scripts.map(key=>'assets/'+key+'.js')];
  const binary=['assets/desk.jpg','assets/plum-cover.jpg','assets/card-flat.jpg','assets/card-flat-tall.jpg',
    'assets/LongCang.woff2','assets/greeting.woff2',...sheets.map(name=>'assets/bindings/'+name)];
  const contentType={woff2:'font/woff2',webp:'image/webp',png:'image/png',jpg:'image/jpeg',svg:'image/svg+xml'};
  async function collect(read){
    const files={};
    for(const key of source)files[key]=await read(key);
    for(const key of binary)files[key]=await read(key,contentType[key.split('.').pop()]);
    return files;
  }
  function serialize(files,key,letter){
    if(!covers.includes(key)||!/^#(?:letter|v1=[A-Za-z0-9_-]{1,12000})$/.test(letter))throw Error('Invalid card');
    // Escape HTML delimiters in source text, including embedded closing tags.
    const text=JSON.stringify(files).replace(/</g,'\\u003c');
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'+
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">'+
      '<meta name="referrer" content="no-referrer"><link rel="icon" href="data:,">'+
      '<title>新岁安好 · 2027</title><style>*{box-sizing:border-box}html,body{margin:0;background:#f3ecdf}</style></head>'+
      '<body><noscript>请用支持 JavaScript 的浏览器打开贺卡。</noscript>'+
      '<script>('+setup.toString()+')(window);window.XinsuiGift.open('+text+','+JSON.stringify(key)+','+JSON.stringify(letter)+');<\/script></body></html>';
  }
  function open(files,key,letter){
    const route=new URLSearchParams(location.search).get('page');
    const writing=route==='write';
    const selected=covers.includes(route)?route:key;
    const api=root.XinsuiEdition={
      file:name=>files[name],letter,files,
      href:(name,hash)=>new URL('?page='+name+hash,location.href).href
    };
    // The template is static product markup. Letter content is decoded
    // separately by the same textContent path as an ordinary shared link.
    const template=document.createElement('template');
    template.innerHTML=files['plum.html'].split('<body class="paper-book" data-cover="plum">')[1].split('<script>')[0];
    const original=template.content;
    original.querySelector('#flat source').srcset=api.file('assets/card-flat-tall.jpg');
    original.querySelector('#flat img').src=api.file('assets/card-flat.jpg');
    const css=document.createElement('style');
    css.textContent=files['assets/letter.css'].replace(/url\((['"])([^'"]+)\1\)/g,(match,_,name)=>{
      if(name.startsWith('data:'))return match;
      const data=files['assets/'+name];
      return data?'url("'+data+'")':'none';
    });
    document.head.appendChild(css);
    document.body.className=writing?'mw-single-write':'paper-book';
    document.body.dataset.cover=selected;
    document.body.replaceChildren(writing?original.querySelector('#boot-retry'):original);
    const mirrors={'desk.jpg':files['assets/desk.jpg']};
    for(const name of sheets)mirrors[name]=files['assets/bindings/'+name];
    root.XinsuiOffline={A:mirrors,B:mirrors,C:mirrors};
    for(const name of (writing?['letter']:scripts)){
      const script=document.createElement('script');
      if(name==='letter'){
        if(writing)script.dataset.page='index';
        else script.dataset.card=selected;
      }
      script.textContent=files['assets/'+name+'.js'];
      document.head.appendChild(script);
      script.remove();
    }
  }
  async function readLocalAsset(path,mime){
    const response=await fetch(path,{cache:'no-cache',mode:'same-origin',credentials:'omit'});
    if(!response.ok)throw Error('Missing asset');
    if(!mime)return response.text();
    const blob=new Blob([await response.arrayBuffer()],{type:mime});
    return new Promise((resolve,reject)=>{
      const f=new FileReader();
      f.onload=()=>resolve(f.result);
      f.onerror=()=>reject(f.error);
      f.readAsDataURL(blob);
    });
  }
  async function save(key,letter,stillCurrent){
    const data=root.XinsuiEdition?.files||await collect(readLocalAsset);
    if(!stillCurrent())return;
    const file=new Blob([serialize(data,key,letter)],{type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(file),a=document.createElement('a');
    a.download='新岁安好 · '+['一窗江南','双鲤衔春','灯里人家'][covers.indexOf(key)]+'.html';
    a.href=url;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  root.XinsuiGift={collect,serialize,open,save};
})(globalThis);
