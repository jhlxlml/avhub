import {createHash,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {createServer,type IncomingMessage,type Server,type ServerResponse} from 'node:http';
import os from 'node:os';
import path from 'node:path';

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
 onTvRemote?:(action:string)=>void;
 onPlayRemoteStream?:(streamId:number)=>Promise<void>;
};

function srtToVtt(raw:string):string{
 const cleaned=raw.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');
 if(/^WEBVTT\b/i.test(cleaned.trimStart()))return cleaned;
 const body=cleaned.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,'$1.$2 --> $3.$4');
 return `WEBVTT\n\n${body}`;
}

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
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0f1215"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon.svg"><title>AVHub 随身影院</title><style>
:root{--bg:#0b0e12;--surface:#151a21;--raised:#1f2731;--text:#f1f5f9;--muted:#94a3b8;--accent:#a3e635;--accent-ink:#111a06;--danger:#f87171}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;min-height:100dvh;display:flex;flex-direction:column;padding-bottom:68px}
header{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:rgba(11,14,18,.86);backdrop-filter:blur(16px);border-bottom:1px solid rgba(255,255,255,.06)}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;letter-spacing:.03em;font-size:15px}
.brand b{color:var(--accent)}
.nav-bar{position:fixed;bottom:0;left:0;right:0;z-index:25;display:grid;grid-template-columns:repeat(4,1fr);background:rgba(15,19,25,.94);backdrop-filter:blur(18px);border-top:1px solid rgba(255,255,255,.07);padding:6px 8px calc(6px + env(safe-area-inset-bottom))}
.nav-bar button{border:0;background:transparent;color:var(--muted);padding:7px 4px;border-radius:10px;font-size:12px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px}
.nav-bar button.active{color:var(--accent);background:rgba(163,230,53,.1)}
main{flex:1;padding:14px 16px;max-width:780px;width:100%;margin:0 auto}
.card{background:var(--surface);border-radius:18px;padding:16px;margin-bottom:14px}
.now-title{font-size:17px;font-weight:700;line-height:1.35;margin:0 0 8px;word-break:break-word}
.now-sub{font-size:12.5px;color:var(--muted);display:flex;justify-content:space-between;margin-bottom:12px}
input[type=range]{width:100%;accent-color:var(--accent);height:6px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
.btn{border:0;border-radius:14px;background:var(--raised);color:var(--text);padding:13px 10px;font-size:13px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;transition:transform .1s,opacity .15s}
.btn:active{transform:scale(.96);opacity:.85}
.btn.primary{background:var(--accent);color:var(--accent-ink)}
.btn.danger{background:rgba(248,113,113,.16);color:var(--danger)}
.btn.wide{grid-column:span 3;flex-direction:row;gap:8px}
.search-row{display:flex;gap:8px;margin-bottom:10px}
.search-row input{flex:1;background:var(--surface);border:0;border-radius:12px;padding:11px 14px;color:var(--text);font-size:14px;outline:none}
.chips{display:flex;gap:8px;overflow-x:auto;padding-bottom:8px;margin-bottom:6px;scrollbar-width:none}
.chip{border:0;border-radius:999px;background:var(--surface);color:var(--muted);padding:7px 14px;font-size:12.5px;white-space:nowrap;cursor:pointer}
.chip.active{background:var(--accent);color:var(--accent-ink);font-weight:600}
.poster-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(152px,1fr));gap:12px}
.media-card{background:var(--surface);border-radius:14px;overflow:hidden;border:0;padding:0;text-align:left;color:var(--text);cursor:pointer;display:flex;flex-direction:column;position:relative}
.media-card img{width:100%;aspect-ratio:16/10;object-fit:cover;background:#111519;display:block}
.media-badge{position:absolute;top:7px;right:7px;background:rgba(0,0,0,.68);color:#fff;font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:6px;backdrop-filter:blur(4px)}
.media-meta{padding:10px}
.media-title{font-size:13px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.media-sub{font-size:11px;color:var(--muted);margin-top:4px}
.actor-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:12px}
.actor-card{background:var(--surface);border:0;border-radius:14px;padding:10px 8px;color:var(--text);display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;text-align:center}
.actor-card img{width:64px;height:64px;border-radius:50%;object-fit:cover;background:#1d242e}
.actor-card strong{font-size:12.5px;line-height:1.25;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.actor-card small{font-size:11px;color:var(--muted)}
.pl-row{display:flex;align-items:center;justify-content:space-between;background:var(--surface);border:0;border-radius:14px;padding:14px 16px;color:var(--text);width:100%;margin-bottom:10px;cursor:pointer;text-align:left}
.sheet-backdrop{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.72);backdrop-filter:blur(8px);display:none;align-items:flex-end;justify-content:center}
.sheet-backdrop.open{display:flex}
.sheet{background:var(--surface);width:100%;max-width:680px;max-height:90dvh;overflow-y:auto;border-radius:22px 22px 0 0;padding:18px 18px 28px}
.sheet img.hero{width:100%;max-height:240px;object-fit:cover;border-radius:14px;background:#0e1217;margin-bottom:12px}
.sheet video{width:100%;max-height:52dvh;border-radius:12px;background:#000;margin-bottom:12px;display:none}
.sheet-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}
.sheet-text{font-size:13.5px;line-height:1.65;color:#cbd5e1;white-space:pre-wrap;margin:10px 0 0}
.mode-switch{display:grid;grid-template-columns:1fr 1fr;gap:6px;background:var(--surface);padding:5px;border-radius:14px;margin-bottom:14px}
.mode-switch button{border:0;border-radius:10px;padding:10px 8px;background:transparent;color:var(--muted);font-size:13px;font-weight:700;cursor:pointer}
.mode-switch button.active{background:var(--accent);color:var(--accent-ink)}
.dpad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;max-width:260px;margin:16px auto}
.dpad .btn{min-height:58px;font-size:18px;border-radius:16px}
.dpad .ok{border-radius:50%;background:var(--accent);color:var(--accent-ink);font-size:15px}
.sub-row{display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:12.5px;color:var(--muted)}
.sub-row select{flex:1;background:var(--raised);color:var(--text);border:0;border-radius:10px;padding:8px 10px;font-size:13px;outline:none}
.mob-ctrl{display:none;gap:6px;margin-bottom:10px;align-items:center}
.mob-ctrl button,.mob-ctrl select{border:0;border-radius:10px;background:var(--raised);color:var(--text);padding:7px 10px;font-size:12px;font-weight:600;cursor:pointer}
.bm-card{background:var(--surface);border-radius:14px;overflow:hidden;margin-bottom:12px}
.bm-top{display:flex;gap:12px;padding:10px;align-items:center}
.bm-top img{width:104px;height:62px;border-radius:8px;object-fit:cover;background:#111519;flex-shrink:0}
.bm-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 10px 10px}
.pin-box{max-width:340px;margin:14vh auto;text-align:center}
.pin-box input{width:100%;text-align:center;letter-spacing:.35em;font-size:24px;font-weight:700;padding:14px;border-radius:14px;border:0;background:var(--raised);color:var(--text);margin:16px 0}
.toast{position:fixed;bottom:82px;left:50%;transform:translateX(-50%);background:rgba(24,29,34,.96);color:var(--accent);padding:10px 18px;border-radius:999px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.45);display:none;z-index:60}
</style></head><body>
${authed?`<header><div class="brand">AV<b>HUB</b> 随身影院</div><span id="hdr-status" style="font-size:12px;color:var(--muted)">局域网直连</span></header>
<main>
<section id="view-remote">
 <div class="mode-switch">
  <button id="rm-mpv" class="active" onclick="setRemoteMode('mpv')">🎬 MPV 播控</button>
  <button id="rm-tv" onclick="setRemoteMode('tv')">📺 客厅大屏遥控</button>
 </div>
 <div id="panel-mpv" class="card">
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
   <button class="btn" onclick="cmd('frame-back-step')">⏴ 逐帧退</button>
   <button class="btn" onclick="cmd('ab-loop')">🔁 A-B循环</button>
   <button class="btn" onclick="cmd('frame-step')">⏵ 逐帧进</button>
   <button class="btn" onclick="cmd('speed-down')">🐢 倍速 −</button>
   <button class="btn" onclick="cmd('speed-reset')">1× 原速</button>
   <button class="btn" onclick="cmd('speed-up')">🐇 倍速 +</button>
   <button class="btn" onclick="cmd('sub-delay-delta',-0.5)">💬 字幕 −0.5s</button>
   <button class="btn" onclick="cmd('toggle-pip')">📺 画中画</button>
   <button class="btn" onclick="cmd('sub-delay-delta',0.5)">💬 字幕 +0.5s</button>
   <button class="btn danger wide" onclick="cmd('close')">✕ 关闭电脑 MPV 窗口</button>
   <button class="btn danger wide" onclick="cmd('boss-hide')">🛡 老板键（立即隐身并停播）</button>
  </div>
 </div>
 <div id="panel-tv" class="card" style="display:none">
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:6px">
   <button class="btn primary" onclick="tvCmd('enter')">📺 进入大屏</button>
   <button class="btn" onclick="tvCmd('fullscreen')">⛶ 切全屏</button>
   <button class="btn danger" onclick="tvCmd('exit')">✕ 退大屏</button>
  </div>
  <div style="display:flex;gap:8px;margin-top:8px">
   <input id="tv-q" placeholder="手机输入片名/番号/演员，直推大屏搜片…" style="flex:1;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--text);font-size:13.5px" onkeydown="if(event.key==='Enter')sendTvSearch()">
   <button class="btn primary" style="padding:10px 14px;flex-direction:row" onclick="sendTvSearch()">🔍 搜片</button>
  </div>
  <div class="dpad">
   <div></div>
   <button class="btn" onclick="tvCmd('up')">▲</button>
   <div></div>
   <button class="btn" onclick="tvCmd('left')">◀</button>
   <button class="btn ok" onclick="tvCmd('ok')">播放</button>
   <button class="btn" onclick="tvCmd('right')">▶</button>
   <div></div>
   <button class="btn" onclick="tvCmd('down')">▼</button>
   <div></div>
  </div>
  <div class="grid">
   <button class="btn" onclick="tvCmd('random')">🔀 手气不错</button>
   <button class="btn" onclick="tvCmd('favorite')">♥ 收藏</button>
   <button class="btn" onclick="tvCmd('back')">↩ 返回</button>
  </div>
  <p style="margin:12px 0 0;font-size:12px;color:var(--muted);text-align:center">上下切频道 · 左右选片 · 点击「播放」直启电脑影院</p>
 </div>
</section>
<section id="view-lib" style="display:none">
 <div class="search-row"><input id="q" placeholder="搜索片名、番号、演员或笔记…" onkeydown="if(event.key==='Enter'){page=1;loadLib(false)}"></div>
 <div class="chips" id="chips">
  <button class="chip active" onclick="pickFilter('all',this)">全部</button>
  <button class="chip" onclick="pickFilter('4k',this)">4K</button>
  <button class="chip" onclick="pickFilter('fav',this)">收藏</button>
  <button class="chip" onclick="pickFilter('unwatched',this)">未看</button>
  <button class="chip" onclick="pickFilter('history',this)">最近播放</button>
 </div>
 <div id="actor-filter-bar" style="display:none;margin-bottom:10px;align-items:center;justify-content:space-between" class="card"><span id="actor-filter-name"></span><button class="chip active" onclick="clearActorFilter()">清除筛选</button></div>
 <div class="poster-grid" id="grid"></div>
 <button id="btn-more" class="btn wide" style="width:100%;margin-top:14px;display:none" onclick="page++;loadLib(true)">加载更多作品</button>
</section>
<section id="view-actors" style="display:none">
 <div class="search-row"><input id="aq" placeholder="搜索演员姓名或别名…" onkeydown="if(event.key==='Enter')loadActors()"></div>
 <div class="actor-grid" id="actor-grid"></div>
</section>
<section id="view-playlists" style="display:none">
 <div class="mode-switch" style="grid-template-columns:repeat(3,1fr)">
  <button id="pl-tab-list" class="active" onclick="setPlMode('lists')">📑 片单</button>
  <button id="pl-tab-bm" onclick="setPlMode('bookmarks')">★ 书签</button>
  <button id="pl-tab-rs" onclick="setPlMode('streams')">☁ 直链</button>
 </div>
 <div id="pl-wrap">
  <div id="pl-list"></div>
  <div id="pl-detail" style="display:none">
   <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px"><button class="chip" onclick="closePlaylist()">← 返回片单</button><strong id="pl-title"></strong></div>
   <div class="poster-grid" id="pl-grid"></div>
  </div>
 </div>
 <div id="bm-wrap" style="display:none">
  <div id="bm-list"></div>
 </div>
 <div id="rs-wrap" style="display:none">
  <div id="rs-list"></div>
 </div>
</section>
</main>
<nav class="nav-bar">
 <button id="tab-remote" class="active" onclick="setTab('remote')"><span>🎛</span><span>遥控</span></button>
 <button id="tab-lib" onclick="setTab('lib')"><span>🎬</span><span>片库</span></button>
 <button id="tab-actors" onclick="setTab('actors')"><span>👤</span><span>演员</span></button>
 <button id="tab-playlists" onclick="setTab('playlists')"><span>📑</span><span>片单</span></button>
</nav>
<div class="sheet-backdrop" id="sheet" onclick="if(event.target===this)closeSheet()">
 <div class="sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><strong id="sh-res" style="color:var(--accent);font-size:12.5px"></strong><button class="chip" onclick="closeSheet()">关闭</button></div>
  <img id="sh-img" class="hero" alt="">
  <video id="sh-video" controls playsinline preload="metadata" crossorigin="same-origin"></video>
  <div id="sh-mob-ctrl" class="mob-ctrl">
   <button type="button" onclick="mobSkip(-15)">⏪ −15s</button>
   <button type="button" onclick="mobSkip(15)">⏩ +15s</button>
   <select aria-label="手机播放倍速" onchange="mobSpeed(Number(this.value))">
    <option value="0.75">0.75×</option><option value="1" selected>1.0× 原速</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2.0×</option>
   </select>
  </div>
  <div id="sh-sub-wrap" class="sub-row" style="display:none">
   <span>💬 字幕</span>
   <select id="sh-sub-select" onchange="applyMobileSubtitle(Number(this.value))"></select>
  </div>
  <h3 id="sh-title" style="margin:0 0 6px;font-size:16px;line-height:1.35"></h3>
  <div id="sh-meta" style="font-size:12px;color:var(--muted)"></div>
  <div class="sheet-actions">
   <button class="btn primary" onclick="castPlay(curDetailId)">📺 推播到电脑 MPV</button>
   <button class="btn" id="sh-mobile-play" onclick="playMobile(curDetailId)">📱 本机原画播放</button>
  </div>
  <div style="display:flex;gap:8px;margin-bottom:8px">
   <button class="btn" id="sh-fav" style="flex:1;flex-direction:row" onclick="toggleFav(curDetailId)">♡ 收藏</button>
   <a class="btn" id="sh-dl" style="flex:1;flex-direction:row;text-decoration:none" href="#" download>⬇ 下载原片</a>
  </div>
  <p id="sh-overview" class="sheet-text"></p>
  <p id="sh-note" class="sheet-text" style="color:var(--accent)"></p>
  <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
   <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
    <strong style="font-size:12.5px;color:var(--muted)">📝 随手写观影笔记</strong>
    <button class="chip active" id="sh-note-save" type="button" onclick="saveMobileNote()">💾 保存笔记</button>
   </div>
   <textarea id="sh-note-input" rows="3" maxlength="4000" placeholder="记录观后感、精彩片段或来源备注，保存后实时同步到电脑端…" style="width:100%;padding:10px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--text);font-size:13px;line-height:1.5;resize:vertical;font-family:inherit"></textarea>
  </div>
 </div>
</div>
<div class="toast" id="toast"></div>
<script>
let filter='all',actorFilter='',page=1,lastDur=0,seeking=false,curDetailId=0,curDetailData=null,libItems=[],progTimer=null,lastSyncedPos=-1;
const $=id=>document.getElementById(id);
function fmt(s){s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60;return h?h+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0'):String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0');}
function toast(msg){const t=$('toast');t.textContent=msg;t.style.display='block';clearTimeout(window._tt);window._tt=setTimeout(()=>t.style.display='none',2000);}
function setRemoteMode(m){$('rm-mpv').className=m==='mpv'?'active':'';$('rm-tv').className=m==='tv'?'active':'';$('panel-mpv').style.display=m==='mpv'?'':'none';$('panel-tv').style.display=m==='tv'?'':'none';}
async function tvCmd(action){try{const r=await fetch('/companion/api/tv-remote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});const d=await r.json();if(!r.ok)toast(d.error||'发送失败');else toast(d.message||'已遥控客厅大屏');}catch{toast('连接电脑失败');}}
async function sendTvSearch(){const q=$('tv-q').value.trim();if(!q){toast('请输入搜片关键词');return;}try{const r=await fetch('/companion/api/tv-remote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'search',query:q})});const d=await r.json();if(!r.ok)toast(d.error||'发送失败');else{toast('已推送大屏搜片：'+q);$('tv-q').blur();}}catch{toast('连接电脑失败');}}
function setTab(t){['remote','lib','actors','playlists'].forEach(k=>{$('view-'+k).style.display=k===t?'':'none';$('tab-'+k).className=k===t?'active':'';});if(t==='lib'&&!libItems.length)loadLib(false);if(t==='actors')loadActors();if(t==='playlists')loadPlaylists();}
async function poll(){try{const r=await fetch('/companion/api/status');if(r.status===401){location.reload();return;}const d=await r.json();if(d.active){$('now-title').textContent=d.title||'播放中';$('hdr-status').textContent=d.paused?'电脑已暂停':'电脑播放中';lastDur=d.duration||0;$('now-clock').textContent=fmt(d.timePos)+' / '+fmt(lastDur);$('now-vol').textContent=(d.muted?'已静音':'音量 '+Math.round(d.volume??100)+'%');$('btn-play').textContent=d.paused?'▶ 继续播放':'⏸ 暂停';if(!seeking&&lastDur>0){$('scrubber').max=Math.floor(lastDur);$('scrubber').value=Math.floor(d.timePos||0);}}else{$('now-title').textContent='当前未播放影片（可切到「片库」选片）';$('hdr-status').textContent='待机中';$('now-clock').textContent='00:00 / 00:00';$('now-vol').textContent='';}}catch{}}
async function cmd(action,value){try{const r=await fetch('/companion/api/remote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})});const d=await r.json();if(!r.ok)toast(d.error||'操作失败');else{toast(d.message||'已发送指令');poll();}}catch{toast('连接电脑失败');}}
function seekTo(v){cmd('seek',v);}
function pickFilter(f,el){filter=f;page=1;document.querySelectorAll('#chips .chip').forEach(c=>c.classList.remove('active'));el.classList.add('active');loadLib(false);}
function clearActorFilter(){actorFilter='';$('actor-filter-bar').style.display='none';page=1;loadLib(false);}
function renderCards(container,items,append){if(!append)container.innerHTML='';items.forEach(it=>{const b=document.createElement('button');b.className='media-card';b.onclick=()=>openDetail(it.id);b.innerHTML='<img loading="lazy" src="/companion/api/thumb/'+it.id+'" onerror="this.style.opacity=0">'+(it.res?'<span class="media-badge">'+it.res+'</span>':'')+'<div class="media-meta"><div class="media-title"></div><div class="media-sub"></div></div>';b.querySelector('.media-title').textContent=it.title;b.querySelector('.media-sub').textContent=[it.duration?Math.round(it.duration/60)+' 分钟':'',it.favorite?'♥':'',it.watched?'已看':''].filter(Boolean).join(' · ');container.appendChild(b);});}
async function loadLib(append){const q=$('q').value.trim();const p=new URLSearchParams({filter,q,page:String(page)});if(actorFilter)p.set('actor',actorFilter);const r=await fetch('/companion/api/media?'+p.toString());if(!r.ok)return;const d=await r.json();const items=d.items||[];libItems=append?libItems.concat(items):items;renderCards($('grid'),items,append);$('btn-more').style.display=(d.hasMore?'':'none');}
async function loadActors(){const q=$('aq').value.trim();const r=await fetch('/companion/api/actors?q='+encodeURIComponent(q));if(!r.ok)return;const d=await r.json();const g=$('actor-grid');g.innerHTML='';(d.items||[]).forEach(a=>{const b=document.createElement('button');b.className='actor-card';b.onclick=()=>{actorFilter=a.name;$('actor-filter-name').textContent='当前演员：'+a.name;$('actor-filter-bar').style.display='flex';page=1;setTab('lib');loadLib(false);};b.innerHTML='<img loading="lazy" src="/companion/api/actor-portrait/'+a.id+'" onerror="this.style.visibility=\'hidden\'"><strong></strong><small></small>';b.querySelector('strong').textContent=a.name;b.querySelector('small').textContent=(a.count||0)+' 部';g.appendChild(b);});}
async function loadPlaylists(){$('pl-detail').style.display='none';$('pl-list').style.display='';const r=await fetch('/companion/api/playlists');if(!r.ok)return;const d=await r.json();const el=$('pl-list');el.innerHTML='';(d.items||[]).forEach(pl=>{const b=document.createElement('button');b.className='pl-row';b.onclick=()=>openPlaylist(pl.id,pl.name);b.innerHTML='<strong></strong><span style="color:var(--muted);font-size:12.5px"></span>';b.querySelector('strong').textContent=pl.name;b.querySelector('span').textContent=(pl.count||0)+' 部 ›';el.appendChild(b);});}
function setPlMode(m){$('pl-tab-list').className=m==='lists'?'active':'';$('pl-tab-bm').className=m==='bookmarks'?'active':'';$('pl-tab-rs').className=m==='streams'?'active':'';$('pl-wrap').style.display=m==='lists'?'':'none';$('bm-wrap').style.display=m==='bookmarks'?'':'none';$('rs-wrap').style.display=m==='streams'?'':'none';if(m==='bookmarks')loadBookmarks();if(m==='streams')loadRemoteStreams();}
function fmtBytes(b){if(!b||b<=0)return '';const u=['B','KB','MB','GB'];let i=0,v=b;while(v>=1024&&i<u.length-1){v/=1024;i++;}return (i>=2?v.toFixed(1):Math.round(v))+' '+u[i];}
async function loadRemoteStreams(){const el=$('rs-list');el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px">加载直链影院中…</p>';const r=await fetch('/companion/api/remote-streams');if(!r.ok){el.innerHTML='<p style="color:var(--muted);text-align:center">无法读取直链影院</p>';return;}const d=await r.json();const items=d.items||[];el.innerHTML='';if(!items.length){el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px;padding:24px 0">暂无远程直链，可在电脑端「工具箱 → 远程直链影院」添加或导入 M3U</p>';return;}items.forEach(it=>{const card=document.createElement('div');card.className='bm-card';card.innerHTML='<div style="padding:12px 12px 8px"><div style="font-size:13.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div><div style="font-size:11.5px;color:var(--muted);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div></div><div class="bm-acts"><button class="btn primary" style="padding:9px;font-size:12px;flex-direction:row">📺 推播电脑 MPV</button><a class="btn" style="padding:9px;font-size:12px;flex-direction:row;text-decoration:none" target="_blank" rel="noopener">📱 手机直开</a></div>';const divs=card.querySelectorAll('div > div');divs[0].textContent=it.title||'远程流';divs[1].textContent=[String(it.source_type||'').toUpperCase(),it.note||'',it.url||''].filter(Boolean).join(' · ');card.querySelector('button').onclick=async()=>{const cr=await fetch('/companion/api/remote-streams/'+it.id+'/cast',{method:'POST'});const cd=await cr.json();toast(cr.ok?'已推播电脑 MPV 原画直播':(cd.error||'推播失败'));};const link=card.querySelector('a');if(it.has_auth||!it.url){link.style.opacity='0.45';link.onclick=e=>{e.preventDefault();toast('带鉴权 WebDAV 流请使用「推播电脑 MPV」');};}else{link.href=it.url;}el.appendChild(card);});}
async function loadBookmarks(){const el=$('bm-list');el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px">加载书签中…</p>';const r=await fetch('/companion/api/bookmarks');if(!r.ok){el.innerHTML='<p style="color:var(--muted);text-align:center">无法读取书签</p>';return;}const d=await r.json();const items=d.items||[];el.innerHTML='';if(!items.length){el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px;padding:24px 0">暂无精彩书签，在电脑 MPV 按 B/N 键即可保存</p>';return;}items.forEach(bm=>{const card=document.createElement('div');card.className='bm-card';card.innerHTML='<div class="bm-top"><img loading="lazy" src="/companion/api/bookmark-thumb/'+bm.media_id+'/'+bm.id+'" onerror="this.style.opacity=0"><div style="min-width:0;flex:1"><div style="font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div><div style="font-size:12px;color:var(--accent);margin-top:3px"></div><div style="font-size:11.5px;color:var(--muted);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div></div></div><div class="bm-acts"><button class="btn primary" style="padding:9px;font-size:12px;flex-direction:row">📺 推播空降</button><button class="btn" style="padding:9px;font-size:12px;flex-direction:row">📱 本机空降</button></div>';const texts=card.querySelectorAll('.bm-top div div');texts[0].textContent=bm.label||('书签 '+fmt(bm.position));texts[1].textContent=fmt(bm.position)+(bm.tag?' · '+bm.tag:'');texts[2].textContent=bm.media_title||'';const btns=card.querySelectorAll('.bm-acts button');btns[0].onclick=()=>castPlay(bm.media_id,bm.position);btns[1].onclick=async()=>{await openDetail(bm.media_id);playMobile(bm.media_id,bm.position);};el.appendChild(card);});}
function mobSkip(delta){const v=$('sh-video');if(!v.src)return;v.currentTime=Math.max(0,Math.min(v.duration||1e8,(v.currentTime||0)+delta));}
function mobSpeed(rate){const v=$('sh-video');if(v)v.playbackRate=rate;}
async function openPlaylist(id,name){const r=await fetch('/companion/api/playlists/'+id);if(!r.ok)return;const d=await r.json();$('pl-list').style.display='none';$('pl-detail').style.display='';$('pl-title').textContent=name;renderCards($('pl-grid'),d.items||[],false);}
function closePlaylist(){$('pl-detail').style.display='none';$('pl-list').style.display='';}
async function syncMobileProgress(force){const v=$('sh-video');if(!curDetailId||v.style.display==='none'||!v.src||!Number.isFinite(v.currentTime))return;const pos=Math.floor(v.currentTime);if(!force&&Math.abs(pos-lastSyncedPos)<3)return;lastSyncedPos=pos;const dur=Number.isFinite(v.duration)&&v.duration>0?v.duration:(curDetailData?.duration||0);try{await fetch('/companion/api/media/'+curDetailId+'/progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress:pos,duration:dur})});}catch{}}
function applyMobileSubtitle(idx){const v=$('sh-video');Array.from(v.querySelectorAll('track')).forEach(t=>t.remove());if(idx<0||!curDetailId)return;const tr=document.createElement('track');tr.kind='subtitles';tr.label='字幕';tr.srclang='zh';tr.src='/companion/api/media/'+curDetailId+'/subtitle/'+idx;tr.default=true;v.appendChild(tr);if(v.textTracks&&v.textTracks[0])v.textTracks[0].mode='showing';}
async function openDetail(id){curDetailId=id;curDetailData=null;lastSyncedPos=-1;clearInterval(progTimer);const v=$('sh-video');v.pause();v.removeAttribute('src');Array.from(v.querySelectorAll('track')).forEach(t=>t.remove());v.style.display='none';$('sh-mob-ctrl').style.display='none';$('sh-sub-wrap').style.display='none';$('sh-img').style.display='';$('sh-img').src='/companion/api/thumb/'+id;$('sh-title').textContent='加载中…';$('sh-meta').textContent='';$('sh-overview').textContent='';$('sh-note').textContent='';$('sh-note-input').value='';$('sh-mobile-play').textContent='📱 本机原画播放';$('sheet').classList.add('open');const r=await fetch('/companion/api/media/'+id);if(!r.ok)return;const d=await r.json();curDetailData=d;$('sh-title').textContent=d.title;$('sh-res').textContent=[d.res,d.ext,d.duration?Math.round(d.duration/60)+' 分钟':'',d.progress>5?'上次 '+fmt(d.progress):''].filter(Boolean).join(' · ');$('sh-meta').textContent=(d.actors||[]).slice(0,4).join(' / ');$('sh-fav').textContent=d.favorite?'♥ 已收藏':'♡ 收藏';$('sh-dl').href='/companion/api/download/'+id;$('sh-dl').textContent='⬇ 下载原片'+(d.size?' ('+fmtBytes(d.size)+')':'');$('sh-overview').textContent=d.overview||'';$('sh-note').textContent=d.user_note?('📝 观影笔记：'+d.user_note):'';$('sh-note-input').value=d.user_note||'';if(d.progress>5)$('sh-mobile-play').textContent='📱 本机续播 ('+fmt(d.progress)+')';const subs=d.subtitles||[];const sel=$('sh-sub-select');sel.innerHTML='<option value="-1">关闭字幕</option>';subs.forEach(s=>{const o=document.createElement('option');o.value=String(s.index);o.textContent=s.label;sel.appendChild(o);});}
async function saveMobileNote(){if(!curDetailId)return;const btn=$('sh-note-save');const note=$('sh-note-input').value;btn.disabled=true;btn.textContent='保存中…';try{const r=await fetch('/companion/api/media/'+curDetailId+'/note',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({note})});const d=await r.json();if(!r.ok)toast(d.error||'保存笔记失败');else{if(curDetailData)curDetailData.user_note=d.user_note||'';$('sh-note').textContent=d.user_note?('📝 观影笔记：'+d.user_note):'';toast('观影笔记已同步保存到电脑');}}catch{toast('连接电脑失败');}finally{btn.disabled=false;btn.textContent='💾 保存笔记';}}
function closeSheet(){void syncMobileProgress(true);clearInterval(progTimer);const v=$('sh-video');v.pause();v.removeAttribute('src');Array.from(v.querySelectorAll('track')).forEach(t=>t.remove());$('sh-mob-ctrl').style.display='none';$('sheet').classList.remove('open');}
function playMobile(id,jumpSec){const v=$('sh-video');$('sh-img').style.display='none';v.style.display='block';$('sh-mob-ctrl').style.display='flex';v.src='/companion/api/stream/'+id;const subs=(curDetailData&&curDetailData.subtitles)||[];if(subs.length){$('sh-sub-wrap').style.display='flex';$('sh-sub-select').value='0';applyMobileSubtitle(0);}else{$('sh-sub-wrap').style.display='none';}const resumeAt=typeof jumpSec==='number'&&jumpSec>0?jumpSec:(curDetailData&&curDetailData.progress>5&&(!curDetailData.duration||curDetailData.progress<curDetailData.duration-15)?curDetailData.progress:0);v.onloadedmetadata=()=>{if(resumeAt>0){try{v.currentTime=resumeAt;}catch{}}};v.onpause=()=>void syncMobileProgress(true);v.onended=()=>void syncMobileProgress(true);clearInterval(progTimer);progTimer=setInterval(()=>void syncMobileProgress(false),8000);v.play().catch(()=>{});toast(typeof jumpSec==='number'&&jumpSec>0?'已空降至 '+fmt(jumpSec)+' 原画播放':subs.length?'本机原画播放中 · 已自动挂载外挂字幕并同步进度':'本机原画播放中 · 进度将自动同步回电脑');}
async function toggleFav(id){const r=await fetch('/companion/api/media/'+id+'/favorite',{method:'POST'});if(!r.ok)return;const d=await r.json();$('sh-fav').textContent=d.favorite?'♥ 已收藏':'♡ 收藏';toast(d.favorite?'已加入收藏':'已取消收藏');}
async function castPlay(mediaId,start){const r=await fetch('/companion/api/cast',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mediaId,start:typeof start==='number'&&start>0?start:0})});const d=await r.json();if(r.ok){closeSheet();toast(typeof start==='number'&&start>0?'已推送电脑 MPV 空降至 '+fmt(start):'已推送到电脑 MPV 播放');setTab('remote');setTimeout(poll,600);}else toast(d.error||'推送播放失败');}
$('scrubber').addEventListener('pointerdown',()=>seeking=true);$('scrubber').addEventListener('pointerup',()=>seeking=false);
poll();setInterval(poll,1400);
</script>`:`<main><div class="card pin-box"><h2>AVHub 随身影院</h2><p style="color:var(--muted);font-size:13px">请输入电脑端「设置 → 播放」中显示的 6 位配对码</p><form onsubmit="login(event)"><input id="pin" inputmode="numeric" maxlength="6" placeholder="000000" autofocus><button class="btn primary wide" type="submit">验证并连接</button></form><p id="err" style="color:var(--danger);font-size:13px"></p></div></main><script>async function login(e){e.preventDefault();const r=await fetch('/companion/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:document.getElementById('pin').value.trim()})});const d=await r.json();if(r.ok)location.reload();else document.getElementById('err').textContent=d.error||'配对码错误';}</script>`}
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

  if(method==='GET'&&url.pathname==='/manifest.webmanifest'){
   const body=Buffer.from(JSON.stringify({
    name:'AVHub 随身影院',
    short_name:'AVHub',
    start_url:'/',
    display:'standalone',
    background_color:'#0b0e12',
    theme_color:'#0f1215',
    icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any maskable'}],
   }),'utf8');
   res.writeHead(200,{'Content-Type':'application/manifest+json; charset=utf-8','Content-Length':String(body.length),'Cache-Control':'public, max-age=3600'});
   res.end(body);
   return;
  }

  if(method==='GET'&&url.pathname==='/icon.svg'){
   const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#a3e635"/><path d="M24 19l22 13-22 13z" fill="#111a06"/></svg>','utf8');
   res.writeHead(200,{'Content-Type':'image/svg+xml','Content-Length':String(svg.length),'Cache-Control':'public, max-age=86400'});
   res.end(svg);
   return;
  }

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
   const snap=await this.opts.playback('snapshot').catch(()=>null) as {session?:string;properties?:Record<string,unknown>}|null;
   if(!snap?.session){sendJson(res,409,{error:'当前电脑未在播放影片'});return;}
   const session=snap.session;
   if(action==='close'){await this.opts.playback('close',session);sendJson(res,200,{ok:true,message:'已关闭播放窗口'});return;}
   if(['toggle-pause','toggle-mute','toggle-pip','reset-video','bookmark','screenshot','cycle-sub','cycle-audio','next','previous','ab-loop','frame-step','frame-back-step','speed-down','speed-up','speed-reset'].includes(action)){
    await this.opts.playback(action,{session});
    sendJson(res,200,{ok:true,message:action==='toggle-pip'?'已切换画中画小窗':'已执行'});
    return;
   }
   if(action==='sub-delay-delta'&&typeof body.value==='number'&&Number.isFinite(body.value)&&Math.abs(body.value)<=10){
    const cur=typeof snap.properties?.['sub-delay']==='number'&&Number.isFinite(snap.properties['sub-delay'])?Number(snap.properties['sub-delay']):0;
    const next=Math.max(-30,Math.min(30,Number((cur+body.value).toFixed(2))));
    await this.opts.playback('sub-delay',{session,value:next});
    sendJson(res,200,{ok:true,message:`字幕延迟 ${next>0?`+${next}`:next}s`});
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
   const actor=url.searchParams.get('actor')?.trim()||'';
   const filter=url.searchParams.get('filter')||'all';
   const page=Math.max(1,Number(url.searchParams.get('page')||1)||1);
   const params=new URLSearchParams({page:String(page),page_size:'36',sort:filter==='history'?'recent':'added'});
   if(q)params.set('q',q);
   if(actor)params.set('actor',actor);
   if(filter==='4k')params.set('resolution','4K');
   else if(filter==='fav')params.set('favorite','true');
   else if(filter==='unwatched')params.set('watch_status','unwatched');
   else if(filter==='history')params.set('view','history');
   const upstream=await fetch(new URL(`/api/media?${params.toString()}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'无法读取片库'});return;}
   const data=await upstream.json() as {items?:Record<string,unknown>[];page?:number;pages?:number};
   const items=(data.items??[]).map(r=>{
    const w=Number(r.width||0),h=Number(r.height||0),short=Math.min(w,h);
    const resLabel=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':'';
    return {id:Number(r.id),title:String(r.catalog_localized_title||r.title||r.name||''),duration:Number(r.duration||0),res:resLabel,favorite:Boolean(r.favorite),watched:Boolean(r.watched)};
   });
   sendJson(res,200,{items,hasMore:Number(data.page||1)<Number(data.pages||1)});
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/media\/[1-9]\d*$/.test(url.pathname)){
   const id=url.pathname.split('/').pop();
   const upstream=await fetch(new URL(`/api/media/${id}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,upstream.status===404?404:502,{error:'无法读取作品详情'});return;}
   const r=await upstream.json() as Record<string,unknown>;
   const w=Number(r.width||0),h=Number(r.height||0),short=Math.min(w,h);
   const resLabel=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':'';
   const rawActors=Array.isArray(r.actors)?r.actors:[];
   const actors=rawActors.map(a=>typeof a==='string'?a:(a&&typeof a==='object'&&typeof (a as {name?:unknown}).name==='string'?(a as {name:string}).name:'')).filter(Boolean);
   const rawSubs=Array.isArray(r.subtitles)?r.subtitles:[];
   const subtitles=rawSubs.map((s,index)=>s&&typeof s==='object'&&typeof (s as {path?:unknown}).path==='string'?{index,label:String((s as {name?:unknown}).name||path.basename((s as {path:string}).path))}:null).filter((x):x is {index:number;label:string}=>x!==null);
   sendJson(res,200,{
    id:Number(r.id),
    title:String(r.catalog_localized_title||r.title||r.name||''),
    duration:Number(r.duration||0),
    size:Number(r.size||0),
    progress:Number(r.progress||0),
    res:resLabel,
    ext:String(r.ext||'').replace(/^\./,'').toUpperCase(),
    favorite:Boolean(r.favorite),
    watched:Boolean(r.watched),
    overview:String(r.catalog_overview||r.overview||''),
    user_note:String(r.user_note||''),
    actors,
    subtitles,
   });
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/media\/[1-9]\d*\/subtitle\/\d+$/.test(url.pathname)){
   const parts=url.pathname.split('/');
   const id=parts[4];
   const idx=Number(parts[6]);
   const detailRes=await fetch(new URL(`/api/media/${id}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!detailRes.ok){res.writeHead(404);res.end();return;}
   const detail=await detailRes.json() as {subtitles?:Array<{path?:string}>};
   const subPath=Array.isArray(detail.subtitles)&&detail.subtitles[idx]&&typeof detail.subtitles[idx].path==='string'?detail.subtitles[idx].path:'';
   if(!subPath){res.writeHead(404);res.end();return;}
   const subRes=await fetch(new URL(`/media/${id}/subtitle?path=${encodeURIComponent(subPath)}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(15000)});
   if(!subRes.ok){res.writeHead(subRes.status);res.end();return;}
   const rawText=await subRes.text();
   const vtt=Buffer.from(srtToVtt(rawText),'utf8');
   res.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8','Content-Length':String(vtt.length),'Cache-Control':'private, max-age=120'});
   res.end(vtt);
   return;
  }

  if(method==='POST'&&/^\/companion\/api\/media\/[1-9]\d*\/progress$/.test(url.pathname)){
   const id=url.pathname.split('/')[4];
   const body=await readBody(req);
   const progress=typeof body.progress==='number'&&Number.isFinite(body.progress)&&body.progress>=0?body.progress:0;
   const duration=typeof body.duration==='number'&&Number.isFinite(body.duration)&&body.duration>0?body.duration:0;
   const watched=duration>0&&progress/duration>=0.9;
   const upstream=await fetch(new URL(`/api/media/${id}/progress`,this.opts.origin),{
    method:'PUT',
    headers:{'X-AVHub-Token':this.opts.token,'Content-Type':'application/json'},
    body:JSON.stringify({progress,watched}),
    signal:AbortSignal.timeout(8000),
   });
   if(!upstream.ok){sendJson(res,502,{error:'进度同步失败'});return;}
   sendJson(res,200,{ok:true,progress,watched});
   return;
  }

  if(method==='POST'&&url.pathname==='/companion/api/tv-remote'){
   const body=await readBody(req);
   const action=typeof body.action==='string'?body.action:'';
   if(action==='search'){
    const query=typeof body.query==='string'?body.query.trim().slice(0,80):'';
    if(!query){sendJson(res,400,{error:'请输入搜片关键词'});return;}
    if(!this.opts.onTvRemote){sendJson(res,503,{error:'桌面大屏遥控桥接未就绪'});return;}
    this.opts.onTvRemote(`search:${query}`);
    sendJson(res,200,{ok:true,message:`已推送大屏搜片：${query}`});
    return;
   }
   if(!['enter','exit','fullscreen','up','down','left','right','ok','back','favorite','random'].includes(action)){
    sendJson(res,400,{error:'不支持的客厅遥控指令'});return;
   }
   if(!this.opts.onTvRemote){sendJson(res,503,{error:'桌面大屏遥控桥接未就绪'});return;}
   this.opts.onTvRemote(action);
   sendJson(res,200,{ok:true,message:'已发送客厅大屏指令'});
   return;
  }

  if(method==='POST'&&/^\/companion\/api\/media\/[1-9]\d*\/note$/.test(url.pathname)){
   const id=url.pathname.split('/')[4];
   const body=await readBody(req);
   const note=typeof body.note==='string'?body.note.slice(0,4000):'';
   const upstream=await fetch(new URL(`/api/media/${id}`,this.opts.origin),{
    method:'PATCH',
    headers:{'X-AVHub-Token':this.opts.token,'Content-Type':'application/json'},
    body:JSON.stringify({user_note:note}),
    signal:AbortSignal.timeout(8000),
   });
   if(!upstream.ok){sendJson(res,502,{error:'保存观影笔记失败'});return;}
   sendJson(res,200,{ok:true,user_note:note});
   return;
  }

  if(method==='POST'&&/^\/companion\/api\/media\/[1-9]\d*\/favorite$/.test(url.pathname)){
   const id=url.pathname.split('/')[4];
   const upstream=await fetch(new URL(`/api/media/${id}/favorite`,this.opts.origin),{method:'POST',headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'收藏操作失败'});return;}
   const r=await upstream.json() as Record<string,unknown>;
   sendJson(res,200,{ok:true,favorite:Boolean(r.favorite)});
   return;
  }

  if(method==='GET'&&url.pathname==='/companion/api/actors'){
   const q=url.searchParams.get('q')?.trim()||'';
   const params=new URLSearchParams({limit:'120'});
   if(q)params.set('q',q);
   const upstream=await fetch(new URL(`/api/catalog/actors?${params.toString()}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'无法读取演员列表'});return;}
   const data=await upstream.json() as {items?:Record<string,unknown>[]};
   const items=(data.items??[]).map(a=>({id:Number(a.id),name:String(a.name||''),count:Number(a.media_count??a.count??0)}));
   sendJson(res,200,{items});
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/actor-portrait\/[1-9]\d*$/.test(url.pathname)){
   const id=url.pathname.split('/').pop();
   const upstream=await fetch(new URL(`/actor-portraits/${id}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){res.writeHead(404);res.end();return;}
   const buf=Buffer.from(await upstream.arrayBuffer());
   res.writeHead(200,{'Content-Type':upstream.headers.get('content-type')||'image/jpeg','Content-Length':String(buf.length),'Cache-Control':'private, max-age=300'});
   res.end(buf);
   return;
  }

  if(method==='GET'&&url.pathname==='/companion/api/playlists'){
   const upstream=await fetch(new URL('/api/playlists',this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'无法读取片单'});return;}
   const data=await upstream.json() as {items?:Record<string,unknown>[]};
   const items=(data.items??[]).map(p=>({id:Number(p.id),name:String(p.name||''),count:Number(p.item_count??p.count??0)}));
   sendJson(res,200,{items});
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/playlists\/[1-9]\d*$/.test(url.pathname)){
   const id=url.pathname.split('/').pop();
   const upstream=await fetch(new URL(`/api/playlists/${id}?page=1&page_size=60`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'无法读取片单详情'});return;}
   const data=await upstream.json() as {items?:Record<string,unknown>[]};
   const items=(data.items??[]).map(r=>{
    const w=Number(r.width||0),h=Number(r.height||0),short=Math.min(w,h);
    const resLabel=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':'';
    return {id:Number(r.id),title:String(r.catalog_localized_title||r.title||r.name||''),duration:Number(r.duration||0),res:resLabel,favorite:Boolean(r.favorite),watched:Boolean(r.watched)};
   });
   sendJson(res,200,{items});
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/download\/[1-9]\d*$/.test(url.pathname)){
   const id=url.pathname.split('/').pop();
   const pathRes=await fetch(new URL(`/api/media/${id}/native-path`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!pathRes.ok){sendJson(res,404,{error:'视频文件不可用'});return;}
   const pathData=await pathRes.json() as {path?:string};
   const filePath=typeof pathData.path==='string'?pathData.path:'';
   if(!filePath){sendJson(res,404,{error:'视频路径不可用'});return;}
   const st=await stat(filePath).catch(()=>null);
   if(!st||!st.isFile()){sendJson(res,404,{error:'视频文件离线或不存在'});return;}
   const baseName=path.basename(filePath);
   const encoded=encodeURIComponent(baseName);
   res.writeHead(200,{
    'Content-Type':'application/octet-stream',
    'Content-Length':String(st.size),
    'Content-Disposition':`attachment; filename="video${path.extname(filePath)||'.mp4'}"; filename*=UTF-8''${encoded}`,
    'Accept-Ranges':'bytes',
    'Cache-Control':'no-store',
   });
   createReadStream(filePath).pipe(res);
   return;
  }

  if(method==='GET'&&url.pathname==='/companion/api/remote-streams'){
   const upstream=await fetch(new URL('/api/remote-streams',this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'无法读取直链影院'});return;}
   const data=await upstream.json() as {items?:Record<string,unknown>[]};
   sendJson(res,200,{items:data.items??[]});
   return;
  }

  if(method==='POST'&&/^\/companion\/api\/remote-streams\/[1-9]\d*\/cast$/.test(url.pathname)){
   const id=Number(url.pathname.split('/')[4]);
   if(!this.opts.onPlayRemoteStream){sendJson(res,503,{error:'远程流播放桥接未就绪'});return;}
   await this.opts.onPlayRemoteStream(id);
   sendJson(res,200,{ok:true});
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/stream\/[1-9]\d*$/.test(url.pathname)){
   const id=url.pathname.split('/').pop();
   const pathRes=await fetch(new URL(`/api/media/${id}/native-path`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!pathRes.ok){sendJson(res,404,{error:'视频文件不可用'});return;}
   const pathData=await pathRes.json() as {path?:string};
   const filePath=typeof pathData.path==='string'?pathData.path:'';
   if(!filePath){sendJson(res,404,{error:'视频路径不可用'});return;}
   const st=await stat(filePath).catch(()=>null);
   if(!st||!st.isFile()){sendJson(res,404,{error:'视频文件离线或不存在'});return;}
   const ext=path.extname(filePath).toLowerCase();
   const mime=ext==='.mp4'||ext==='.m4v'?'video/mp4':ext==='.webm'?'video/webm':ext==='.mkv'?'video/x-matroska':ext==='.mov'?'video/quicktime':'application/octet-stream';
   const total=st.size;
   const range=req.headers.range;
   if(range&&range.startsWith('bytes=')){
    const [sStr,eStr]=range.slice(6).split('-');
    const start=Math.max(0,parseInt(sStr,10)||0);
    const end=eStr?Math.min(total-1,parseInt(eStr,10)||total-1):Math.min(total-1,start+4*1024*1024-1);
    if(start>=total||end<start){res.writeHead(416,{'Content-Range':`bytes */${total}`});res.end();return;}
    res.writeHead(206,{
     'Content-Type':mime,
     'Content-Range':`bytes ${start}-${end}/${total}`,
     'Accept-Ranges':'bytes',
     'Content-Length':String(end-start+1),
     'Cache-Control':'no-store',
    });
    createReadStream(filePath,{start,end}).pipe(res);
    return;
   }
   res.writeHead(200,{'Content-Type':mime,'Accept-Ranges':'bytes','Content-Length':String(total),'Cache-Control':'no-store'});
   createReadStream(filePath).pipe(res);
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

  if(method==='GET'&&url.pathname==='/companion/api/bookmarks'){
   const upstream=await fetch(new URL('/api/bookmarks?limit=150',this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
   if(!upstream.ok){sendJson(res,502,{error:'无法读取书签'});return;}
   const data=await upstream.json() as {items?:Record<string,unknown>[]};
   sendJson(res,200,{items:(data.items??[]).filter(b=>!b.missing)});
   return;
  }

  if(method==='GET'&&/^\/companion\/api\/bookmark-thumb\/[1-9]\d*\/[1-9]\d*$/.test(url.pathname)){
   const parts=url.pathname.split('/');
   const upstream=await fetch(new URL(`/bookmark-thumbs/${parts[4]}/${parts[5]}`,this.opts.origin),{headers:{'X-AVHub-Token':this.opts.token},signal:AbortSignal.timeout(8000)});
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
   const start=typeof body.start==='number'&&Number.isFinite(body.start)&&body.start>0?body.start:0;
   if(!mediaId){sendJson(res,400,{error:'无效的影片 ID'});return;}
   const snap=await this.opts.playback('snapshot').catch(()=>null) as {session?:string}|null;
   await this.opts.playback('open',{mediaId,start,paused:false,replace:Boolean(snap?.session),notice:start>0?'来自手机伴侣空降播放':'来自手机伴侣推送播放'});
   sendJson(res,200,{ok:true});
   return;
  }

  sendJson(res,404,{error:'Not found'});
 }
}
