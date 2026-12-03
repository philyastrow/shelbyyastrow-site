// Family password gate for shelbyyastrow.com.
// Every page, photo and song is stored encrypted (AES-GCM). This script asks for the
// family password, derives the key, then decrypts and shows the requested page.
(function(){
const SALT='5f1c9a3e7b2d48a6c0e9f1b37d4a6e2c', ITER=250000, LS='sy_site_key_v1';
const BASE=new URL('../',document.currentScript.src).href;
const te=new TextEncoder(), td=new TextDecoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const unhex=h=>new Uint8Array(h.match(/../g).map(x=>parseInt(x,16)));
const BLANK='data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const MIME={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',mp3:'audio/mpeg',json:'application/json',css:'text/css',js:'text/javascript',html:'text/html'};
const origFetch=window.fetch.bind(window);
let aes=null, hk=null;
const store={get(){try{return localStorage.getItem(LS)}catch(e){try{return sessionStorage.getItem(LS)}catch(e2){return null}}},
  set(v){try{localStorage.setItem(LS,v)}catch(e){try{sessionStorage.setItem(LS,v)}catch(e2){}}},
  clear(){try{localStorage.removeItem(LS)}catch(e){}try{sessionStorage.removeItem(LS)}catch(e){}}};

async function setKeys(bits){
  aes=await crypto.subtle.importKey('raw',bits.slice(0,32),'AES-GCM',false,['encrypt','decrypt']);
  hk=await crypto.subtle.importKey('raw',bits.slice(32,64),{name:'HMAC',hash:'SHA-256'},false,['sign']);
}
async function derive(pw){
  const base=await crypto.subtle.importKey('raw',te.encode(pw),'PBKDF2',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:unhex(SALT),iterations:ITER,hash:'SHA-256'},base,512));
}
async function name(p){return 'enc/'+hex(await crypto.subtle.sign('HMAC',hk,te.encode(p))).slice(0,32);}
async function dec(buf){const u=new Uint8Array(buf);return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(0,12)},aes,u.slice(12)));}
async function enc(u8){const iv=crypto.getRandomValues(new Uint8Array(12));const c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,u8));const o=new Uint8Array(12+c.length);o.set(iv);o.set(c,12);return o;}
async function getFile(p){const r=await origFetch(BASE+await name(p),{cache:'no-cache'});if(!r.ok)throw new Error('missing '+p);return dec(await r.arrayBuffer());}
function rel(u){
  let x;try{x=new URL(u,location.href)}catch(e){return null}
  if(!/^https?:$/.test(x.protocol))return null;
  x.search='';x.hash='';
  if(!x.href.startsWith(BASE))return null;
  let p=decodeURIComponent(x.href.slice(BASE.length));
  if(p===''||p.endsWith('/'))p+='index.html';
  return p;
}
const ext=p=>p.split('.').pop().toLowerCase();
const blobs=new Map();
function blobURL(p){if(!blobs.has(p))blobs.set(p,getFile(p).then(b=>URL.createObjectURL(new Blob([b],{type:MIME[ext(p)]||'application/octet-stream'}))));return blobs.get(p);}

// Pages ask for data (albums.json) with fetch(); hand them the decrypted file.
window.fetch=async(input,opt)=>{
  const u=typeof input==='string'?input:(input&&input.url)||String(input);
  const p=(opt&&opt.method&&opt.method!=='GET')?null:rel(u);
  if(!p||!aes)return origFetch(input,opt);
  try{const b=await getFile(p);return new Response(b,{status:200,headers:{'Content-Type':MIME[ext(p)]||'application/octet-stream'}});}
  catch(e){return new Response('',{status:404});}
};
// Images and audio: swap each local file for its decrypted copy as it scrolls near the screen.
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){io.unobserve(e.target);load(e.target);}}),{rootMargin:'900px'});
function load(el){
  const p=el._syp;if(!p)return;
  blobURL(p).then(u=>{if(el._syp===p)el.src=u;}).catch(()=>{if(el._syp===p&&typeof el.onerror==='function')el.onerror.call(el);});
}
function media(el){
  const s=el.getAttribute('data-s')||el.getAttribute('src');
  if(!s||/^(blob:|data:)/.test(s))return;
  const p=rel(s);if(!p)return;
  el.removeAttribute('data-s');
  if(el._syp===p&&el.src&&el.src.startsWith('blob:'))return;
  el._syp=p;
  if(el.tagName==='IMG')el.src=BLANK;else el.removeAttribute('src');
  if(el.tagName==='IMG'&&el.closest('#lb'))load(el);else io.observe(el);
}
function scan(n){if(n.nodeType!==1)return;if(/^(IMG|AUDIO|SOURCE)$/.test(n.tagName))media(n);n.querySelectorAll&&n.querySelectorAll('img,audio,source').forEach(media);}
new MutationObserver(ms=>ms.forEach(m=>{if(m.type==='attributes')media(m.target);else m.addedNodes.forEach(scan);}))
  .observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['src','data-s']});

async function render(){
  const p=rel(location.href)||'index.html';
  let html;
  try{html=td.decode(await getFile(p));}
  catch(e){document.getElementById('gate').innerHTML='<h1>Page not found</h1><p><a href="'+BASE+'">Go to the home page</a></p>';document.getElementById('gate').hidden=false;return;}
  html=html.replace(/(<(?:img|audio|source)\b[^>]*?)\ssrc="(?!https?:|\/\/|data:|blob:)/gi,'$1 data-s="');
  const doc=new DOMParser().parseFromString(html,'text/html');
  for(const l of doc.querySelectorAll('link[rel=stylesheet]')){
    const lp=rel(new URL(l.getAttribute('href'),location.href).href);
    if(lp){const st=doc.createElement('style');st.textContent=td.decode(await getFile(lp));l.replaceWith(st);}
  }
  const scripts=[...doc.querySelectorAll('script')].map(s=>{const o={src:s.getAttribute('src'),text:s.textContent};s.remove();return o;});
  document.getElementById('gate-css').remove();
  document.title=doc.title;
  [...doc.documentElement.attributes].forEach(a=>document.documentElement.setAttribute(a.name,a.value));
  [...doc.head.children].forEach(n=>document.head.appendChild(document.importNode(n,true)));
  document.body.replaceWith(document.importNode(doc.body,true));
  for(const s of scripts){
    const el=document.createElement('script');
    if(s.src){const sp=rel(new URL(s.src,location.href).href);if(sp)el.textContent=td.decode(await getFile(sp));else{el.src=s.src;}}
    else el.textContent=s.text;
    document.body.appendChild(el);
  }
  if(location.hash){const t=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(t)setTimeout(()=>t.scrollIntoView(),50);}
}
window.SY={name,enc,dec,base:BASE,lock(){store.clear();location.reload();}};

async function start(){
  const saved=store.get();
  if(saved){try{await setKeys(unhex(saved));await getFile('check.txt');return render();}catch(e){store.clear();}}
  const g=document.getElementById('gate');g.hidden=false;
  const f=g.querySelector('form'),inp=g.querySelector('input'),msg=g.querySelector('.msg'),btn=g.querySelector('button');
  inp.focus();
  f.onsubmit=async e=>{
    e.preventDefault();btn.disabled=true;msg.textContent='Checking…';
    try{const bits=await derive(inp.value);await setKeys(bits);await getFile('check.txt');store.set(hex(bits));msg.textContent='';render();}
    catch(err){aes=null;msg.textContent='That’s not the password. Try again.';btn.disabled=false;inp.select();}
  };
}
start();
})();
