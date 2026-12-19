import {createHash,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {createServer,type IncomingMessage,type Server,type ServerResponse} from 'node:http';
import os from 'node:os';

export type CompanionPlaybackBridge=(action:string,input?:unknown)=>Promise<unknown>;

export type LanCompanionStatus={
 running:boolean;
 port:number|null;
 pin:string;
 urls:string[];
};

type CompanionOptions={
 origin:string;
 token:string;
 playback?:CompanionPlaybackBridge;
 onBossHide:()=>void;
};

function listLanIpv4():string[]{
 const nets=os.networkInterfaces();
 const out:string[]=[];
 for(const list of Object.values(nets)){
  for(const info of list??[]){
   if(info.family==='IPv4'&&!info.internal&&info.address&&!info.address.startsWith('169.254.')){
    out.push(info.address);
   }
  }
 }
 out.sort((a,b)=>{
  const rank=(ip:string)=>ip.startsWith('192.168.')?0:ip.startsWith('10.')?1:ip.startsWith('172.')?2:3;
  return rank(a)-rank(b)||a.localeCompare(b);
 });
 return out;
}

function sendJson(res:ServerResponse,status:number,data:unknown,extraHeaders?:Record<string,string>){
 const body=Buffer.from(JSON.stringify(data),'utf8');
 res.writeHead(status,{
  'Content-Type':'application/json; charset=utf-8',
  'Content-Length':String(body.length),
  'Cache-Control':'no-store',
  ...(extraHeaders??{}),
 });
 res.end(body);
}

function readBody(req:IncomingMessage,maxBytes=16384):Promise<Record<string,unknown>>{
 return new Promise((resolve,reject)=>{
  const chunks:Buffer[]=[];
  let size=0;
  req.on('data',(c:Buffer)=>{
   size+=c.length;
   if(size>maxBytes){reject(new Error('请求体过大'));req.destroy();return;}
   chunks.push(c);
  });
  req.on('end',()=>{
   if(!chunks.length){resolve({});return;}
   try{
    const parsed=JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    resolve(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed as Record<string,unknown>:{});
   }catch{reject(new Error('JSON 参数无效'));}
  });
  req.on('error',reject);
 });
}

function parseCookies(header:string|undefined):Record<string,string>{
 const out:Record<string,string>={};
 if(!header)return out;
 for(const part of header.split(';')){
  const idx=part.indexOf('=');
  if(idx>0)out[part.slice(0,idx).trim()]=decodeURIComponent(part.slice(idx+1).trim());
 }
 return out;
}

function mobileHtml(authed:boolean):string{
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0f1215"><title>AVHub 局域网伴侣</title><style>
:root{--bg:#0f1215;--surface:#181d22;--raised:#212830;--text:#f1f5f9;--muted:#94a3b8;--accent:#a3e635;--accent-ink:#111a06;--danger:#f87171}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;min-height:100dvh;display:flex;flex-direction:column}
header{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:rgba(15,18,21,.84);backdrop-filter:blur(16px);border-bottom:1px solid rgba(255,255,255,.06)}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;letter-spacing:.03em;font-size:15px}
.brand b{color:var(--accent)}
.tabs{display:flex;gap:6px;background:var(--surface);padding:4px;border-radius:12px}
.tabs button{border:0;background:transparent;color:var(--muted);padding:7px 14px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer}
.tabs button.active{background:var(--raised);color:var(--text)}
main{flex:1;padding:16px;max-width:680px;width:100%;margin:0 auto}
.card{background:var(--surface);border-radius:18px;padding:18px;margin-bottom:14px}
.now-title{font-size:17px;font-weight:700;line-height:1.35;margin:0 0 8px;word-break:break-word}
.now-sub{font-size:12.5px;color:var(--muted);display:flex;justify-content:space-between;margin-bottom:12px}
input[type=range]{width:100%;accent-color:var(--accent);height:6px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
.btn{border:0;border-radius:14px;background:var(--raised);color:var(--text);padding:14px 10px;font-size:13.5px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;transition:transform .1s,opacity .15s}
.btn:active{transform:scale(.96);opacity:.85}
.btn.primary{background:var(--accent);color:var(--accent-ink)}
.btn.danger{background:rgba(248,113,113,.16);color:var(--danger)}
.btn.wide{grid-column:span 3;flex-direction:row;gap:8px}
.btn small{font-size:11px;opacity:.75;font-weight:500}
.search-row{display:flex;gap:8px;margin-bottom:12px}
.search-row input{flex:1;background:var(--surface);border:0;border-radius:12px;padding:11px 14px;color:var(--text);font-size:14px;outline:none}
.chips{display:flex;gap:8px;overflow-x:auto;padding-bottom:10px;margin-bottom:6px}
.chip{border:0;border-radius:999px;background:var(--surface);color:var(--muted);padding:7px 14px;font-size:12.5px;white-space:nowrap;cursor:pointer}
.chip.active{background:var(--accent);color:var(--accent-ink);font-weight:600}
.poster-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.media-card{background:var(--surface);border-radius:14px;overflow:hidden;border:0;padding:0;text-align:left;color:var(--text);cursor:pointer;display:flex;flex-direction:column}
.media-card img{width:100%;aspect-ratio:16/10;object-fit:cover;background:#111519;display:block}
.media-meta{padding:10px}
.media-title{font-size:13px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.media-sub{font-size:11px;color:var(--muted);margin-top:4px}
.pin-box{max-width:340px;margin:14vh auto;text-align:center}
.pin-box input{width:100%;text-align:center;letter-spacing:.35em;font-size:24px;font-weight:700;padding:14px;border-radius:14px;border:0;background:var(--raised);color:var(--text);margin:16px 0}
.toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:rgba(24,29,34,.95);color:var(--accent);padding:10px 18px;border-radius:999px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.45);display:none;z-index:50}
</style></head><body>
${authed?`<header><div class="brand">AV<b>HUB</b> 伴侣</div><div class="tabs"><button id="tab-remote" class="active" onclick="setTab('remote')">无线遥控</button><button id="tab-lib" onclick="setTab('lib')">逛片推播</button></div></header>
<main>
<section id="view-remote">
 <div class="card">
  <h2 class="now-title" id="now-title">等待播放…</h2>
  <div class="now-sub"><span id="now-clock">00:00 / 00:00</span><span id="now-vol">音量 --</span></div>
  <input id="scrubber" type="range" min="0" max="100" value="0" onchange="seekTo(Number(this.value))">
  <div class="grid">
   <button class="btn" onclick="cmd('seek-relative',-10)">⏪ −10s</button>
   <button class="btn primary" id="btn-play" onclick="cmd('toggle-pause')">⏯ 播放/暂停</button>
   <button class="btn" onclick="cmd('seek-relative',10)">⏩ +10s</button>
   <button class="btn" onclick="cmd('previous')">⏮ 上一部</button>
   <button class="btn" onclick="cmd('toggle-mute')">🔇 静音</button>
   <button class="btn" onclick="cmd('next')">⏭ 下一部</button>
   <button class="btn" onclick="cmd('volume-delta',-10)">🔉 音量 −</button>
   <button class="btn" onclick="cmd('bookmark')">★ 存书签</button>
   <button class="btn" onclick="cmd('volume-delta',10)">🔊 音量 +</button>
   <button class="btn" onclick="cmd('cycle-sub')">💬 切字幕</button>
   <button class="btn" onclick="cmd('cycle-audio')">🎧 切音轨</button>
   <button class="btn" onclick="cmd('screenshot')">📸 原画截图</button>
   <button class="btn danger wide" onclick="cmd('close')">✕ 关闭电脑 MPV 窗口</button>
   <button class="btn danger wide" onclick="cmd('boss-hide')">🛡 老板键（立即隐身并停播）</button>
  </div>
 </div>
</section>
<section id="view-lib" style="display:none">
 <div class="search-row"><input id="q" placeholder="搜索片名、番号或笔记…" onkeydown="if(event.key==='Enter')loadLib()"></div>
 <div class="chips" id="chips">
  <button class="chip active" onclick="pickFilter('all',this)">全部</button>
  <button class="chip" onclick="pickFilter('4k',this)">4K</button>
  <button class="chip" onclick="pickFilter('fav',this)">收藏</button>
  <button class="chip" onclick="pickFilter('unwatched',this)">未看</button>
  <button class="chip" onclick="pickFilter('history',this)">最近播放</button>
 </div>
 <div class="poster-grid" id="grid"></div>
</section>
</main>
<div class="toast" id="toast"></div>
<script>
let filter='all',lastDur=0,seeking=false;
const $=id=>document.getElementById(id);
function fmt(s){s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60;return h?h+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0'):String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0');}
function toast(msg){const t=$('toast');t.textContent=msg;t.style.display='block';clearTimeout(window._tt);window._tt=setTimeout(()=>t.style.display='none',1800);}
function setTab(t){$('view-remote').style.display=t==='remote'?'':'none';$('view-lib').style.display=t==='lib'?'':'none';$('tab-remote').className=t==='remote'?'active':'';$('tab-lib').className=t==='lib'?'active':'';if(t==='lib')loadLib();}
async function poll(){try{const r=await fetch('/companion/api/status');if(r.status===401){location.reload();return;}const d=await r.json();if(d.active){$('now-title').textContent=d.title||'播放中';lastDur=d.duration||0;$('now-clock').textContent=fmt(d.timePos)+' / '+fmt(lastDur);$('now-vol').textContent=(d.muted?'已静音':'音量 '+Math.round(d.volume??100)+'%');$('btn-play').textContent=d.paused?'▶ 继续播放':'⏸ 暂停';if(!seeking&&lastDur>0){$('scrubber').max=Math.floor(lastDur);$('scrubber').value=Math.floor(d.timePos||0);}}else{$('now-title').textContent='当前未播放影片（可切到「逛片推播」选片）';$('now-clock').textContent='00:00 / 00:00';$('now-vol').textContent='';}}catch{}}
async function cmd(action,value){try{const r=await fetch('/companion/api/remote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})});const d=await r.json();if(!r.ok)toast(d.error||'操作失败');else{toast(d.message||'已发送指令');poll();}}catch{toast('连接电脑失败');}}
function seekTo(v){cmd('seek',v);}
function pickFilter(f,el){filter=f;document.querySelectorAll('.chip').forEach(c=>c.classList.remove('active'));el.classList.add('active');loadLib();}
async function loadLib(){const q=$('q').value.trim();const p=new URLSearchParams({filter,q});const r=await fetch('/companion/api/media?'+p.toString());if(!r.ok)return;const d=await r.json();const g=$('grid');g.innerHTML=(d.items||[]).map(it=>'<button class="media-card" onclick="castPlay('+it.id+')"><img loading="lazy" src="/companion/api/thumb/'+it.id+'" onerror="this.style.opacity=0"><div class="media-meta"><div class="media-title"></div><div class="media-sub"></div></div></button>').join('');Array.from(g.children).forEach((el,i)=>{const it=d.items[i];el.querySelector('.media-title').textContent=it.title;el.querySelector('.media-sub').textContent=[it.res,it.duration?Math.round(it.duration/60)+' 分钟':''].filter(Boolean).join(' · ');});}
async function castPlay(mediaId){const r=await fetch('/companion/api/cast',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mediaId})});const d=await r.json();if(r.ok){toast('已推送到电脑 MPV 播放');setTab('remote');setTimeout(poll,600);}else toast(d.error||'推送播放失败');}
$('scrubber').addEventListener('pointerdown',()=>seeking=true);$('scrubber').addEventListener('pointerup',()=>seeking=false);
poll();setInterval(poll,1400);
</script>`:`<main><div class="card pin-box"><h2>AVHub 局域网伴侣</h2><p style="color:var(--muted);font-size:13px">请输入电脑端「设置 → 播放」中显示的 6 位配对码</p><form onsubmit="login(event)"><input id="pin" inputmode="numeric" maxlength="6" placeholder="000000" autofocus><button class="btn primary wide" type="submit">验证并连接</button></form><p id="err" style="color:var(--danger);font-size:13px"></p></div></main><script>async function login(e){e.preventDefault();const r=await fetch('/companion/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:document.getElementById('pin').value.trim()})});const d=await r.json();if(r.ok)location.reload();else document.getElementById('err').textContent=d.error||'配对码错误';}</script>`}
</body></html>`;
}

export class LanCompanionServer{
 private server:Server|null=null;
 private port:number|null=null;
 private pin='';
 private cookieSecret='';
 private failedAttempts=0;
 private lockedUntil=0;

 constructor(private readonly opts:CompanionOptions){}

 status():LanCompanionStatus{
  const running=Boolean(this.server&&this.port);
  const ips=running?listLanIpv4():[];
  const urls=running&&this.port?ips.map(ip=>`http://${ip}:${this.port}/?pin=${this.pin}`):[];
  return {running,port:this.port,pin:running?this.pin:'',urls};
 }

 private makeSessionCookie(){
  return createHash('sha256').update(`${this.cookieSecret}:${this.pin}`).digest('hex');
 }

 private isAuthed(req:IncomingMessage):boolean{
  if(!this.pin||!this.cookieSecret)return false;
  const expected=Buffer.from(this.makeSessionCookie(),'utf8');
  const cookie=parseCookies(req.headers.cookie)['avhub_companion'];
  if(cookie){
   const actual=Buffer.from(cookie,'utf8');
   if(actual.length===expected.length&&timingSafeEqual(actual,expected))return true;
  }
  return false;
 }

 rotatePin():LanCompanionStatus{
  if(!this.server)return this.status();
  this.pin=String(randomInt(100000,1000000));
  this.cookieSecret=randomBytes(32).toString('hex');
  this.failedAttempts=0;
  this.lockedUntil=0;
  return this.status();
 }

 async start():Promise<LanCompanionStatus>{
  if(this.server&&this.port)return this.status();
  this.pin=String(randomInt(100000,1000000));
  this.cookieSecret=randomBytes(32).toString('hex');
  this.failedAttempts=0;
  this.lockedUntil=0;
  const srv=createServer((req,res)=>{void this.handle(req,res).catch(err=>{if(!res.headersSent)sendJson(res,500,{error:err instanceof Error?err.message:'内部错误'});});});
  await new Promise<void>((resolve,reject)=>{
   srv.once('error',reject);
   srv.listen(0,'0.0.0.0',()=>{
    srv.removeListener('error',reject);
    const addr=srv.address();
    this.port=addr&&typeof addr==='object'?addr.port:null;
    this.server=srv;
    resolve();
   });
  });
  return this.status();
 }

 async stop():Promise<LanCompanionStatus>{
  const srv=this.server;
  this.server=null;
  this.port=null;
  this.pin='';
  this.cookieSecret='';
  if(srv){
   await new Promise<void>(resolve=>{try{srv.close(()=>resolve());}catch{resolve();}});
  }
  return this.status();
 }

 private async handle(req:IncomingMessage,res:ServerResponse){
  const url=new URL(req.url||'/','http://localhost');
  const method=(req.method||'GET').toUpperCase();

  if(method==='GET'&&url.pathname==='/'){
   const qPin=url.searchParams.get('pin');
   if(qPin&&this.pin&&Date.now()>=this.lockedUntil){
    const a=Buffer.from(qPin,'utf8'),b=Buffer.from(this.pin,'utf8');
    if(a.length===b.length&&timingSafeEqual(a,b)){
     this.failedAttempts=0;
     res.writeHead(302,{
      'Location':'/',
      'Set-Cookie':`avhub_companion=${encodeURIComponent(this.makeSessionCookie())}; Path=/; HttpOnly; SameSite=Strict`,
      'Cache-Control':'no-store',
     });
     res.end();
     return;
    }
   }
   const html=Buffer.from(mobileHtml(this.isAuthed(req)),'utf8');
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':String(html.length),'Cache-Control':'no-store'});
   res.end(html);
   return;
  }

  if(method==='POST'&&url.pathname==='/companion/api/auth'){
   if(Date.now()<this.lockedUntil){sendJson(res,429,{error:'尝试次数过多，请 30 秒后重试'});return;}
   const body=await readBody(req);
   const raw=typeof body.pin==='string'?body.pin.trim():'';
   const a=Buffer.from(raw,'utf8'),b=Buffer.from(this.pin,'utf8');
   if(a.length===b.length&&timingSafeEqual(a,b)){
    this.failedAttempts=0;
    sendJson(res,200,{ok:true},{'Set-Cookie':`avhub_companion=${encodeURIComponent(this.makeSessionCookie())}; Path=/; HttpOnly; SameSite=Strict`});
    return;
   }
   this.failedAttempts++;
   if(this.failedAttempts>=8){this.lockedUntil=Date.now()+30000;this.failedAttempts=0;}
   sendJson(res,401,{error:'配对码不正确'});
   return;
  }

  if(!this.isAuthed(req)){sendJson(res,401,{error:'未授权，请先输入配对码'});return;}

  if(method==='GET'&&url.pathname==='/companion/api/status'){
   if(!this.opts.playback){sendJson(res,200,{active:false});return;}
   try{
    const snap=await this.opts.playback('snapshot') as {session?:string;mediaId?:number;title?:string;properties?:Record<string,unknown>}|null;
    if(!snap||!snap.session){sendJson(res,200,{active:false});return;}
    const p=snap.properties??{};
    sendJson(res,200,{
     active:true,
     session:snap.session,
     mediaId:snap.mediaId??0,
     title:snap.title??'',
     timePos:typeof p['time-pos']==='number'?p['time-pos']:0,
     duration:typeof p.duration==='number'?p.duration:0,
     paused:p.pause===true,
     muted:p.mute===true,
     volume:typeof p.volume==='number'?p.volume:100,
     speed:typeof p.speed==='number'?p.speed:1,
    });
   }catch{
    sendJson(res,200,{active:false});
   }
   return;
  }

  if(method==='POST'&&url.pathname==='/companion/api/remote'){
   const body=await readBody(req);
   const action=typeof body.action==='string'?body.action:'';
   if(action==='boss-hide'){
    this.opts.onBossHide();
    sendJson(res,200,{ok:true,message:'已触发老板键'});
    return;
   }
   if(!this.opts.playback){sendJson(res,503,{error:'播放器桥接未就绪'});return;}
   const snap=await this.opts.playback('snapshot').catch(()=>null) as {session?:string}|null;
   if(!snap?.session){sendJson(res,409,{error:'当前电脑未在播放影片'});return;}
   const session=snap.session;
   if(action==='close'){await this.opts.playback('close',session);sendJson(res,200,{ok:true,message:'已关闭播放窗口'});return;}
   if(['toggle-pause','toggle-mute','bookmark','screenshot','cycle-sub','cycle-audio','next','previous'].includes(action)){
    await this.opts.playback(action,{session});
    sendJson(res,200,{ok:true,message:'已执行'});
    return;
   }
   if(['seek','seek-relative','volume-delta'].includes(action)&&typeof body.value==='number'&&Number.isFinite(body.value)){
    await this.opts.playback(action,{session,value:body.value});
    sendJson(res,200,{ok:true,message:'已调整'});
    return;
   }
   sendJson(res,400,{error:'不支持的遥控指令'});
   return;
  }

  if(method==='GET'&&url.pathname==='/companion/api/media'){
   const q=url.searchParams.get('q')?.trim()||'';
   const filter=url.searchParams.get('filter')||'all';
   const params=new URLSearchParams({page:'1',page_size:'36',sort:filter==='history'?'recent':'added'});
   if(q)params.set('q',q);
   if(filter==='4k')params.set('resolution','4K');
   else if(filter==='fav')params.set('favorite','true');
   else if(filter==='unwatched')params.set('watch_status','unwatched');
   else if(filter==='history')params.set('view','history');
   const upstream=await fetch(new URL(`/api/media?${params.toString()}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'无法读取片库'});return;}
   const data=await upstream.json() as {items?:Record<string,unknown>[]};
   const items=(data.items??[]).map(r=>{
    const w=Number(r.width||0),h=Number(r.height||0),short=Math.min(w,h);
    const resLabel=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':'';
    return {id:Number(r.id),title:String(r.catalog_localized_title||r.title||r.name||''),duration:Number(r.duration||0),res:resLabel};
   });
   sendJson(res,200,{items});
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/thumb\/[1-9]\d*$/.test(url.pathname)){
   const id=url.pathname.split('/').pop();
   const upstream=await fetch(new URL(`/thumbs/${id}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){res.writeHead(404);res.end();return;}
   const buf=Buffer.from(await upstream.arrayBuffer());
   res.writeHead(200,{'Content-Type':upstream.headers.get('content-type')||'image/jpeg','Content-Length':String(buf.length),'Cache-Control':'private, max-age=300'});
   res.end(buf);
   return;
  }

  if(method==='POST'&&url.pathname==='/companion/api/cast'){
   if(!this.opts.playback){sendJson(res,503,{error:'播放器桥接未就绪'});return;}
   const body=await readBody(req);
   const mediaId=typeof body.mediaId==='number'&&Number.isSafeInteger(body.mediaId)&&body.mediaId>0?body.mediaId:0;
   if(!mediaId){sendJson(res,400,{error:'无效的影片 ID'});return;}
   const snap=await this.opts.playback('snapshot').catch(()=>null) as {session?:string}|null;
   await this.opts.playback('open',{mediaId,start:0,paused:false,replace:Boolean(snap?.session),notice:'来自手机伴侣推送播放'});
   sendJson(res,200,{ok:true});
   return;
  }

  sendJson(res,404,{error:'Not found'});
 }
}
