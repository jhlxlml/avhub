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

export type CompanionDesktopState={
 queue:{id:number;title:string;duration:number}[];
 queueIndex:number;
 sleep:{mode:'off'|'eof'|'minutes';endAt:number};
 tv:{open:boolean;mediaId?:number;title?:string;res?:string;duration?:number;favorite?:boolean;section?:string};
 privacy?:boolean;
};

export type CompanionDesktopAction=
 |{type:'queue-append';mediaId:number}
 |{type:'queue-jump';index:number}
 |{type:'queue-remove';index:number}
 |{type:'queue-clear'}
 |{type:'sleep';mode:'off'|'eof'|'minutes';minutes?:number};

type CompanionOptions={
 origin:string;
 token:string;
 playback?:CompanionPlaybackBridge;
 onBossHide:()=>void;
 onTvRemote?:(action:string)=>void;
 onDesktopAction?:(action:CompanionDesktopAction)=>void;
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
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover"><meta name="theme-color" content="#090b10"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon.svg"><title>AVHub 随身影院</title><style>
:root{--bg:#090b10;--surface:#121620;--raised:#1b2130;--glass:rgba(18,22,32,.86);--line:rgba(255,255,255,.085);--text:#f3f5f8;--muted:#8f9ab0;--accent:#e2b96f;--accent-soft:rgba(226,185,111,.15);--accent-ink:#1a1306;--danger:#f87171;--danger-soft:rgba(248,113,113,.14);--green:#4ade80}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",Roboto,sans-serif;min-height:100dvh;-webkit-font-smoothing:antialiased}
body{display:flex;flex-direction:column;padding-bottom:calc(74px + env(safe-area-inset-bottom));background:radial-gradient(120% 55% at 50% 0%,rgba(226,185,111,.08),transparent 58%),var(--bg)}
header{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;padding:12px 18px;background:rgba(9,11,16,.8);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:9px;font-weight:700;letter-spacing:.04em;font-size:15px}
.brand-dot{width:24px;height:24px;border-radius:7px;background:linear-gradient(135deg,#f0ce8c,#c99742);color:var(--accent-ink);display:grid;place-items:center;font-size:12px;font-weight:800;box-shadow:0 4px 12px rgba(226,185,111,.25)}
.brand b{color:var(--accent)}
.status-pill{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;color:var(--muted);padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.04);border:1px solid var(--line)}
.status-pill i{width:6px;height:6px;border-radius:50%;background:var(--muted);display:block}
.status-pill.is-live{color:var(--text);border-color:rgba(74,222,128,.3);background:rgba(74,222,128,.08)}
.status-pill.is-live i{background:var(--green);box-shadow:0 0 8px var(--green)}
main{flex:1;padding:14px 16px;max-width:680px;width:100%;margin:0 auto}
.card{background:var(--surface);border:1px solid var(--line);border-radius:20px;padding:16px;margin-bottom:14px;box-shadow:0 12px 32px rgba(0,0,0,.28)}
.mode-switch{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:var(--surface);border:1px solid var(--line);padding:4px;border-radius:14px;margin-bottom:14px}
.mode-switch button{border:0;border-radius:10px;padding:9px 8px;background:transparent;color:var(--muted);font-size:13px;font-weight:600;cursor:pointer;transition:background .15s,color .15s}
.mode-switch button.active{background:var(--accent);color:var(--accent-ink);font-weight:700}
.now-hero{position:relative;overflow:hidden;border-radius:16px;background:linear-gradient(145deg,#171c28,#0f131c);border:1px solid var(--line);padding:14px;display:flex;gap:13px;align-items:center;margin-bottom:14px}
.now-hero-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(26px) brightness(.32) saturate(1.2);transform:scale(1.15);pointer-events:none;opacity:0;transition:opacity .35s}
.now-hero-bg.show{opacity:1}
.now-thumb{position:relative;z-index:1;width:96px;height:58px;border-radius:10px;object-fit:cover;background:#0d1017;border:1px solid rgba(255,255,255,.1);flex-shrink:0;display:none}
.now-thumb.show{display:block}
.now-copy{position:relative;z-index:1;min-width:0;flex:1}
.now-title{font-size:15.5px;font-weight:700;line-height:1.35;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.now-badges{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.pill-tag{font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.07);color:var(--muted)}
.pill-tag.accent{background:var(--accent-soft);color:var(--accent)}
.scrub-wrap{margin:4px 0 14px}
.scrub-times{display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums;margin-top:6px}
input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:5px;border-radius:999px;background:rgba(255,255,255,.12);outline:none;cursor:pointer}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:18px;height:18px;border-radius:50%;background:var(--accent);border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.45)}
.transport{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 4px 12px}
.t-btn{border:0;width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.05);color:var(--text);display:grid;place-items:center;cursor:pointer;font-size:12px;font-weight:700;transition:transform .1s,background .15s}
.t-btn:active{transform:scale(.92);background:rgba(255,255,255,.12)}
.t-btn.play-main{width:62px;height:62px;background:linear-gradient(135deg,#f0ce8c,#d4a44d);color:var(--accent-ink);box-shadow:0 8px 24px rgba(226,185,111,.32)}
.t-btn.play-main:active{transform:scale(.94)}
.vol-bar{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.035);border:1px solid var(--line);margin-bottom:12px}
.vol-btn{border:0;width:32px;height:32px;border-radius:10px;background:transparent;color:var(--text);display:grid;place-items:center;cursor:pointer;flex-shrink:0}
.vol-btn.is-active{background:var(--accent-soft);color:var(--accent)}
.vol-val{font-size:12px;color:var(--muted);min-width:38px;text-align:right;font-variant-numeric:tabular-nums}
.quick-row{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
.q-btn{border:1px solid var(--line);border-radius:13px;background:var(--raised);color:var(--text);padding:10px 6px;font-size:11.5px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:5px;transition:transform .1s,border-color .15s,background .15s}
.q-btn:active{transform:scale(.95)}
.q-btn.is-active{background:var(--accent-soft);border-color:rgba(226,185,111,.45);color:var(--accent)}
details.pro-drawer{border-top:1px solid var(--line);padding-top:10px}
details.pro-drawer summary{list-style:none;display:flex;align-items:center;justify-content:space-between;font-size:12.5px;font-weight:600;color:var(--muted);cursor:pointer;padding:4px 2px;user-select:none}
details.pro-drawer summary::-webkit-details-marker{display:none}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}
.sleep-row{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:10px}
.sleep-pill{border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--muted);border-radius:10px;padding:8px 4px;font-size:11.5px;font-weight:600;cursor:pointer;text-align:center}
.sleep-pill.is-active{background:var(--accent-soft);border-color:rgba(226,185,111,.45);color:var(--accent)}
.queue-list{display:flex;flex-direction:column;gap:7px;margin-top:10px;max-height:240px;overflow-y:auto}
.queue-row{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.035);border:1px solid var(--line)}
.queue-row.is-cur{border-color:rgba(226,185,111,.45);background:var(--accent-soft)}
.queue-row-btn{flex:1;min-width:0;border:0;background:transparent;color:var(--text);text-align:left;cursor:pointer;padding:0;display:flex;flex-direction:column;gap:2px}
.queue-row-btn strong{font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.queue-row-btn small{font-size:11px;color:var(--muted)}
.queue-del{border:0;background:rgba(255,255,255,.06);color:var(--muted);width:26px;height:26px;border-radius:8px;cursor:pointer;flex-shrink:0}
.tv-focus-card{display:flex;gap:12px;align-items:center;padding:10px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid var(--line);margin-bottom:10px}
.tv-focus-card img{width:84px;aspect-ratio:16/9;object-fit:cover;border-radius:9px;background:#07090d;flex-shrink:0}
.star-bar{display:flex;align-items:center;gap:6px;margin-bottom:10px;padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.035);border:1px solid var(--line)}
.star-btn{border:0;background:transparent;color:rgba(255,255,255,.22);font-size:21px;line-height:1;padding:2px 3px;cursor:pointer}
.star-btn.on{color:var(--accent)}
.bm-quick-box{display:none;flex-direction:column;gap:8px;padding:10px 12px;margin-bottom:12px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(226,185,111,.28)}
.bm-quick-box.open{display:flex}
.bm-tag-row{display:flex;gap:6px;flex-wrap:wrap}
.bm-tag-pill{border:1px solid var(--line);background:rgba(255,255,255,.04);color:var(--muted);border-radius:999px;padding:4px 10px;font-size:11.5px;cursor:pointer}
.bm-tag-pill.active{background:var(--accent-soft);border-color:rgba(226,185,111,.45);color:var(--accent);font-weight:700}
.vid-stage{position:relative;display:none;margin-bottom:10px;border-radius:14px;overflow:hidden;background:#000}
.vid-stage video{display:block!important;margin-bottom:0!important;border-radius:0}
.vid-gesture-layer{position:absolute;top:0;left:0;right:0;bottom:46px;z-index:2;touch-action:manipulation;user-select:none;-webkit-user-select:none}
.vid-osd{position:absolute;top:14px;left:50%;transform:translateX(-50%);padding:5px 12px;border-radius:999px;background:rgba(9,11,16,.84);border:1px solid rgba(226,185,111,.4);color:var(--accent);font-size:12px;font-weight:700;pointer-events:none;z-index:3;display:none;white-space:nowrap}
.btn{border:1px solid var(--line);border-radius:13px;background:var(--raised);color:var(--text);padding:11px 8px;font-size:12.5px;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px;transition:transform .1s,opacity .15s}
.btn:active{transform:scale(.96);opacity:.85}
.btn.primary{background:var(--accent);color:var(--accent-ink);border-color:transparent;font-weight:700}
.btn.danger{background:var(--danger-soft);color:var(--danger);border-color:rgba(248,113,113,.22)}
.btn.wide{grid-column:span 3}
.dpad-shell{width:236px;height:236px;margin:18px auto;border-radius:50%;background:radial-gradient(circle at 50% 45%,#1d2434,#121722);border:1px solid var(--line);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 14px 34px rgba(0,0,0,.45);position:relative;display:grid;place-items:center}
.dpad-dir{position:absolute;border:0;background:transparent;color:var(--text);width:64px;height:64px;border-radius:50%;display:grid;place-items:center;cursor:pointer;font-size:18px;transition:background .12s,transform .1s}
.dpad-dir:active{background:rgba(255,255,255,.1);transform:scale(.92)}
.dpad-up{top:8px;left:50%;transform:translateX(-50%)}
.dpad-down{bottom:8px;left:50%;transform:translateX(-50%)}
.dpad-left{left:8px;top:50%;transform:translateY(-50%)}
.dpad-right{right:8px;top:50%;transform:translateY(-50%)}
.dpad-ok{width:84px;height:84px;border-radius:50%;border:1px solid rgba(226,185,111,.45);background:linear-gradient(145deg,#f0ce8c,#cf9e47);color:var(--accent-ink);font-size:14px;font-weight:800;cursor:pointer;box-shadow:0 6px 20px rgba(226,185,111,.28)}
.dpad-ok:active{transform:scale(.94)}
.search-row{display:flex;gap:8px;margin-bottom:10px}
.search-row input{flex:1;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 14px;color:var(--text);font-size:14px;outline:none}
.search-row input:focus{border-color:rgba(226,185,111,.55)}
.chips{display:flex;gap:7px;overflow-x:auto;padding-bottom:8px;margin-bottom:6px;scrollbar-width:none}
.chip{border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--muted);padding:6px 14px;font-size:12.5px;white-space:nowrap;cursor:pointer}
.chip.active{background:var(--accent);color:var(--accent-ink);border-color:transparent;font-weight:700}
.poster-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:11px}
.lib-pager{display:none;align-items:center;justify-content:center;gap:10px;margin-top:16px;padding:10px 12px;border-radius:14px;background:var(--surface);border:1px solid var(--line)}
.lib-pager button{border:1px solid var(--line);border-radius:10px;background:var(--raised);color:var(--text);padding:8px 14px;font-size:12.5px;font-weight:600;cursor:pointer}
.lib-pager button:disabled{opacity:.38;cursor:default}
.lib-pager select{background:var(--raised);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:7px 10px;font-size:12.5px;font-weight:600;outline:none;cursor:pointer}
.lib-pager small{color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}
.media-card{background:var(--surface);border:1px solid var(--line);border-radius:14px;overflow:hidden;padding:0;text-align:left;color:var(--text);cursor:pointer;display:flex;flex-direction:column;position:relative;transition:transform .12s}
.media-card:active{transform:scale(.97)}
.media-card img{width:100%;aspect-ratio:16/10;object-fit:cover;background:#0d1017;display:block}
.media-badge{position:absolute;top:7px;right:7px;background:rgba(9,11,16,.76);color:#fff;font-size:10.5px;font-weight:700;padding:2px 6px;border-radius:6px;backdrop-filter:blur(6px)}
.media-meta{padding:9px 10px}
.media-title{font-size:13px;font-weight:600;line-height:1.32;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.media-sub{font-size:11px;color:var(--muted);margin-top:4px}
.actor-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:10px}
.actor-card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:10px 8px;color:var(--text);display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;text-align:center}
.actor-card img{width:62px;height:62px;border-radius:50%;object-fit:cover;background:#1b2130;border:1px solid var(--line)}
.actor-card strong{font-size:12.5px;line-height:1.25;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.actor-card small{font-size:11px;color:var(--muted)}
.pl-row{display:flex;align-items:center;justify-content:space-between;background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:13px 15px;color:var(--text);width:100%;margin-bottom:9px;cursor:pointer;text-align:left}
.nav-bar{position:fixed;bottom:0;left:0;right:0;z-index:25;display:grid;grid-template-columns:repeat(4,1fr);background:rgba(11,14,20,.9);backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);border-top:1px solid var(--line);padding:6px 10px calc(6px + env(safe-area-inset-bottom))}
.nav-bar button{border:0;background:transparent;color:var(--muted);padding:6px 4px;border-radius:12px;font-size:11px;font-weight:600;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px}
.nav-bar button.active{color:var(--accent);background:var(--accent-soft)}
.sheet-backdrop{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.74);backdrop-filter:blur(10px);display:none;align-items:flex-end;justify-content:center}
.sheet-backdrop.open{display:flex}
.sheet{background:var(--surface);border-top:1px solid var(--line);width:100%;max-width:680px;max-height:92dvh;overflow-y:auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.16) transparent;border-radius:24px 24px 0 0;padding:10px 18px calc(24px + env(safe-area-inset-bottom))}
.sheet::-webkit-scrollbar{width:6px;height:6px}
.sheet::-webkit-scrollbar-track{background:transparent}
.sheet::-webkit-scrollbar-thumb{background:rgba(255,255,255,.16);border-radius:999px}
.sheet::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,.28)}
.sheet-handle{width:38px;height:4px;border-radius:999px;background:rgba(255,255,255,.18);margin:0 auto 12px}
.sheet img.hero{width:100%;max-height:240px;object-fit:cover;border-radius:14px;background:#0b0e14;margin-bottom:12px}
.sheet video{width:100%;max-height:52dvh;border-radius:12px;background:#000;margin-bottom:12px;display:none}
.sheet-actions{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:12px 0}
.sheet-text{font-size:13.5px;line-height:1.65;color:#cbd5e1;white-space:pre-wrap;margin:10px 0 0}
.sub-row{display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:12.5px;color:var(--muted)}
.sub-row select{flex:1;background:var(--raised);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:13px;outline:none}
.mob-ctrl{display:none;gap:6px;margin-bottom:10px;align-items:center}
.mob-ctrl button,.mob-ctrl select{border:1px solid var(--line);border-radius:10px;background:var(--raised);color:var(--text);padding:7px 10px;font-size:12px;font-weight:600;cursor:pointer}
.bm-card{background:var(--surface);border:1px solid var(--line);border-radius:15px;overflow:hidden;margin-bottom:11px}
.bm-top{display:flex;gap:12px;padding:10px;align-items:center}
.bm-top img{width:104px;height:62px;border-radius:9px;object-fit:cover;background:#0d1017;flex-shrink:0}
.bm-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 10px 10px}
.pin-box{max-width:340px;margin:14vh auto;text-align:center}
.pin-box input{width:100%;text-align:center;letter-spacing:.35em;font-size:24px;font-weight:700;padding:14px;border-radius:14px;border:1px solid var(--line);background:var(--raised);color:var(--text);margin:16px 0;outline:none}
.toast{position:fixed;bottom:calc(84px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);background:rgba(20,24,34,.96);border:1px solid rgba(226,185,111,.32);color:var(--accent);padding:9px 16px;border-radius:999px;font-size:12.5px;font-weight:600;box-shadow:0 10px 28px rgba(0,0,0,.5);display:none;z-index:60;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis}
body.is-private img{filter:blur(18px) saturate(.4) brightness(.45)!important}
.privacy-pill{display:none;align-items:center;gap:4px;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(245,158,11,.18);color:#f59e0b}
body.is-private .privacy-pill{display:inline-flex}
@media(min-width:768px){
 body{padding-bottom:28px;padding-left:88px}
 header{padding:14px 26px}
 main{max-width:1180px;padding:20px 26px}
 .nav-bar{top:53px;bottom:0;left:0;right:auto;width:88px;display:flex;flex-direction:column;gap:8px;padding:14px 10px;border-top:0;border-right:1px solid var(--line);background:rgba(11,14,20,.78)}
 .nav-bar button{padding:11px 6px;font-size:11.5px;gap:5px;border-radius:14px}
 #view-remote .mode-switch,#panel-mpv,#panel-tv{max-width:860px;margin-left:auto;margin-right:auto}
 .now-hero{padding:18px;gap:16px}
 .now-thumb{width:132px;height:78px;border-radius:12px}
 .now-title{font-size:17.5px}
 .transport{max-width:440px;margin:0 auto;padding:8px 4px 14px}
 .vol-bar{max-width:560px;margin:0 auto 14px}
 .quick-row{max-width:640px;margin:0 auto 14px;gap:10px}
 .q-btn{padding:12px 10px;font-size:12px}
 .grid{grid-template-columns:repeat(4,1fr);gap:10px}
 .btn.wide{grid-column:span 2}
 .poster-grid{grid-template-columns:repeat(auto-fill,minmax(196px,1fr));gap:15px}
 .media-card:hover{transform:translateY(-2px);border-color:rgba(226,185,111,.35)}
 .actor-grid{grid-template-columns:repeat(auto-fill,minmax(124px,1fr));gap:14px}
 .actor-card img{width:74px;height:74px}
 #bm-wrap,#rs-wrap{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
 #bm-wrap .bm-card,#rs-wrap .bm-card{margin-bottom:0}
 .sheet-backdrop{align-items:center;padding:24px}
 .sheet{max-width:760px;max-height:90dvh;border-radius:22px;border:1px solid var(--line);padding:18px 24px 24px;box-shadow:0 24px 64px rgba(0,0,0,.62);transition:max-width .18s ease}
 .sheet.is-local-playing{max-width:min(1120px,94vw);padding:14px 20px 20px}
 .sheet.is-local-playing .vid-stage{border-radius:14px;margin-bottom:10px}
 .sheet.is-local-playing video{max-height:66dvh}
 .sheet.is-local-playing .mob-ctrl{flex-wrap:wrap;margin-bottom:10px}
 .sheet.is-local-playing .sheet-actions-wrap{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:10px 0}
 .sheet.is-local-playing .sheet-actions{display:contents}
 .sheet.is-local-playing .sheet-sub-actions{display:contents!important}
 .sheet.is-local-playing #sh-mobile-play{display:none}
 .sheet.is-local-playing .sheet-actions-wrap .btn{flex:0 0 auto!important;padding:8px 14px;font-size:12.5px;border-radius:10px}
 .sheet-handle{display:none}
 .sheet img.hero{max-height:310px}
 .sheet video{max-height:56dvh}
 .toast{left:calc(50% + 44px);bottom:28px}
}
@media(min-width:1120px){
 body{padding-left:184px}
 main{max-width:1420px;padding:22px 32px}
 .nav-bar{width:184px;padding:16px 12px}
 .nav-bar button{flex-direction:row;justify-content:flex-start;gap:11px;padding:11px 14px;font-size:13.5px}
 .poster-grid{grid-template-columns:repeat(auto-fill,minmax(216px,1fr));gap:16px}
 .sheet{max-width:860px}
 .sheet.is-local-playing{max-width:min(1220px,92vw)}
 .toast{left:calc(50% + 92px)}
}
</style></head><body>
${authed?`<header><div class="brand"><span class="brand-dot">A</span><span>AV<b>HUB</b> 随身影院</span></div><div style="display:flex;align-items:center;gap:6px"><span class="privacy-pill">隐私保护</span><span id="hdr-status" class="status-pill"><i></i><span id="hdr-status-text">待机中</span></span></div></header>
<main>
<section id="view-remote">
 <div class="mode-switch">
  <button id="rm-mpv" class="active" onclick="setRemoteMode('mpv')">影院播控</button>
  <button id="rm-tv" onclick="setRemoteMode('tv')">客厅大屏遥控</button>
 </div>
 <div id="panel-mpv" class="card">
  <div class="now-hero">
   <img id="now-bg" class="now-hero-bg" alt="">
   <img id="now-thumb" class="now-thumb" alt="">
   <div class="now-copy">
    <h2 class="now-title" id="now-title">当前未在播放</h2>
    <div class="now-badges" id="now-badges"><span class="pill-tag">切到「片库」即可一键推播</span></div>
   </div>
  </div>
  <div class="scrub-wrap">
   <input id="scrubber" type="range" min="0" max="100" value="0">
   <div class="scrub-times"><span id="now-pos">00:00</span><span id="now-dur">00:00</span></div>
  </div>
  <div class="transport">
   <button class="t-btn" aria-label="上一部" onclick="cmd('previous')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="19 20 9 12 19 4 19 20"/><line x1="5" y1="19" x2="5" y2="5"/></svg></button>
   <button class="t-btn" aria-label="快退 10 秒" onclick="cmd('seek-relative',-10)">−10s</button>
   <button class="t-btn play-main" id="btn-play" aria-label="播放或暂停" onclick="cmd('toggle-pause')"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg></button>
   <button class="t-btn" aria-label="快进 10 秒" onclick="cmd('seek-relative',10)">+10s</button>
   <button class="t-btn" aria-label="下一部" onclick="cmd('next')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 4 15 12 5 20 5 4"/><line x1="19" y1="5" x2="19" y2="19"/></svg></button>
  </div>
  <div class="vol-bar">
   <button class="vol-btn" id="btn-mute" aria-label="静音" onclick="cmd('toggle-mute')"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg></button>
   <input id="vol-slider" type="range" min="0" max="150" value="100" aria-label="音量">
   <span class="vol-val" id="now-vol">100%</span>
  </div>
  <div class="quick-row">
   <button class="q-btn" id="btn-bm-toggle" onclick="toggleBmQuick()"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg><span>存书签</span></button>
   <button class="q-btn" onclick="cmd('screenshot')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg><span>原画截图</span></button>
   <button class="q-btn" id="btn-pip" onclick="cmd('toggle-pip')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="12" width="8" height="6" rx="1"/></svg><span>画中画</span></button>
   <button class="q-btn" id="btn-fs" onclick="cmd('toggle-fullscreen')"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg><span id="btn-fs-txt">全屏</span></button>
  </div>
  <div id="bm-quick-box" class="bm-quick-box">
   <div class="bm-tag-row" id="bm-tags">
    <button type="button" class="bm-tag-pill active" onclick="pickBmTag('高光',this)">高光</button>
    <button type="button" class="bm-tag-pill" onclick="pickBmTag('名场面',this)">名场面</button>
    <button type="button" class="bm-tag-pill" onclick="pickBmTag('台词',this)">台词</button>
    <button type="button" class="bm-tag-pill" onclick="pickBmTag('片尾',this)">片尾</button>
   </div>
   <div class="search-row" style="margin-bottom:0">
    <input id="bm-note-in" maxlength="120" placeholder="可选：输入高光备注（留空直接打点）…" onkeydown="if(event.key==='Enter')submitQuickBm()">
    <button class="btn primary" style="padding:8px 14px;flex-shrink:0" onclick="submitQuickBm()">打点</button>
   </div>
  </div>
  <details class="pro-drawer">
   <summary><span>更多专业控制（音轨 / 字幕 / 音效 / 倍速 / 窗口）</span><span>▾</span></summary>
   <div class="grid">
    <button class="btn" onclick="cmd('cycle-audio')">切音轨</button>
    <button class="btn" onclick="cmd('cycle-sub')">切字幕轨</button>
    <button class="btn" id="btn-audio-preset" onclick="cycleAudioPreset()">音效：原声</button>
    <button class="btn" onclick="cmd('ab-loop')">A-B 循环</button>
    <button class="btn" onclick="cmd('show')">显示大窗</button>
    <button class="btn" onclick="cmd('reset-video')">还原画面</button>
    <button class="btn" onclick="cmd('frame-back-step')">⏴ 逐帧退</button>
    <button class="btn" onclick="cmd('speed-reset')">1× 原速</button>
    <button class="btn" onclick="cmd('frame-step')">逐帧进 ⏵</button>
    <button class="btn" onclick="cmd('speed-down')">倍速 −</button>
    <button class="btn" onclick="cmd('speed-up')">倍速 +</button>
    <button class="btn" onclick="cmd('sub-delay-delta',0)">字幕归零</button>
    <button class="btn" onclick="cmd('sub-delay-delta',-0.5)">字幕 −0.5s</button>
    <button class="btn" onclick="cmd('sub-delay-delta',0.5)">字幕 +0.5s</button>
    <button class="btn" onclick="cmd('sub-scale-delta',-0.1)">字号 A−</button>
    <button class="btn" onclick="cmd('sub-scale-delta',0.1)">字号 A+</button>
    <button class="btn" onclick="cmd('sub-pos-delta',-3)">字幕 ↑</button>
    <button class="btn" onclick="cmd('sub-pos-delta',3)">字幕 ↓</button>
    <button class="btn" onclick="cmd('screenshot')">原画截图</button>
    <button class="btn danger wide" onclick="cmd('close')">关闭电脑 MPV 窗口</button>
    <button class="btn danger wide" onclick="cmd('boss-hide')">老板键（立即隐身并停播）</button>
   </div>
  </details>
  <details class="pro-drawer" id="jump-drawer" style="margin-top:10px" ontoggle="if(this.open&&lastMediaId)loadJumpPoints(lastMediaId)">
   <summary><span>本片章节 / 书签速跳</span><span id="jump-summary" style="font-size:11.5px;color:var(--muted)">展开加载</span></summary>
   <div id="jump-list" class="queue-list"></div>
  </details>
  <details class="pro-drawer" id="sleep-drawer" style="margin-top:10px">
   <summary><span>睡眠定时</span><span id="sleep-summary" style="font-size:11.5px;color:var(--muted)">未开启</span></summary>
   <div class="sleep-row">
    <button class="sleep-pill" id="sl-off" onclick="setSleep('off')">关闭</button>
    <button class="sleep-pill" id="sl-eof" onclick="setSleep('eof')">播完本片</button>
    <button class="sleep-pill" id="sl-15" onclick="setSleep('minutes',15)">15 分</button>
    <button class="sleep-pill" id="sl-30" onclick="setSleep('minutes',30)">30 分</button>
    <button class="sleep-pill" id="sl-60" onclick="setSleep('minutes',60)">60 分</button>
   </div>
  </details>
  <details class="pro-drawer" id="queue-drawer" style="margin-top:10px">
   <summary><span>待播队列</span><span id="queue-summary" style="font-size:11.5px;color:var(--muted)">0 部</span></summary>
   <div id="queue-list" class="queue-list"></div>
   <div style="display:flex;justify-content:flex-end;margin-top:8px"><button class="chip" id="queue-clear-btn" style="display:none" onclick="queueAct('clear')">清空队列</button></div>
  </details>
 </div>
 <div id="panel-tv" class="card" style="display:none">
  <div id="tv-focus-box" class="tv-focus-card" style="display:none">
   <img id="tv-focus-img" alt="">
   <div style="min-width:0;flex:1">
    <div style="font-size:11px;color:var(--accent);font-weight:600" id="tv-focus-sec">客厅大屏 · 当前焦点</div>
    <div style="font-size:13.5px;font-weight:700;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" id="tv-focus-title"></div>
    <div style="font-size:11.5px;color:var(--muted);margin-top:2px" id="tv-focus-meta"></div>
   </div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px">
   <button class="btn primary" onclick="tvCmd('enter')">进入大屏</button>
   <button class="btn" onclick="tvCmd('fullscreen')">切换全屏</button>
   <button class="btn danger" onclick="tvCmd('exit')">退出大屏</button>
  </div>
  <div class="search-row" style="margin-bottom:4px">
   <input id="tv-q" placeholder="输入片名、番号或演员，直推大屏搜片…" onkeydown="if(event.key==='Enter')sendTvSearch()">
   <button class="btn primary" style="padding:10px 16px;flex-shrink:0" onclick="sendTvSearch()">搜片</button>
  </div>
  <div class="dpad-shell">
   <button class="dpad-dir dpad-up" aria-label="上" onclick="tvCmd('up')">▲</button>
   <button class="dpad-dir dpad-left" aria-label="左" onclick="tvCmd('left')">◀</button>
   <button class="dpad-ok" onclick="tvCmd('ok')">播放</button>
   <button class="dpad-dir dpad-right" aria-label="右" onclick="tvCmd('right')">▶</button>
   <button class="dpad-dir dpad-down" aria-label="下" onclick="tvCmd('down')">▼</button>
  </div>
  <div class="grid" style="margin-top:0">
   <button class="btn" onclick="tvCmd('random')">手气不错</button>
   <button class="btn" onclick="tvCmd('favorite')">收藏当前</button>
   <button class="btn" onclick="tvCmd('back')">返回上层</button>
  </div>
  <p style="margin:12px 0 0;font-size:12px;color:var(--muted);text-align:center">上下切频道 · 左右选片 · 点击中央「播放」直启电脑影院</p>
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
 <div id="lib-pager" class="lib-pager">
  <button type="button" id="pg-prev" onclick="goLibPage(page-1)">上一页</button>
  <select id="pg-select" aria-label="选择页码" onchange="goLibPage(Number(this.value))"></select>
  <small id="pg-total"></small>
  <button type="button" id="pg-next" onclick="goLibPage(page+1)">下一页</button>
 </div>
</section>
<section id="view-actors" style="display:none">
 <div class="search-row"><input id="aq" placeholder="搜索演员姓名或别名…" onkeydown="if(event.key==='Enter')loadActors()"></div>
 <div class="actor-grid" id="actor-grid"></div>
</section>
<section id="view-playlists" style="display:none">
 <div class="mode-switch" style="grid-template-columns:repeat(3,1fr)">
  <button id="pl-tab-list" class="active" onclick="setPlMode('lists')">片单</button>
  <button id="pl-tab-bm" onclick="setPlMode('bookmarks')">高光书签</button>
  <button id="pl-tab-rs" onclick="setPlMode('streams')">远程直链</button>
 </div>
 <div id="pl-wrap">
  <div id="pl-list"></div>
  <div id="pl-detail" style="display:none">
   <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px"><button class="chip" onclick="closePlaylist()">← 返回片单</button><strong id="pl-title"></strong></div>
   <div class="poster-grid" id="pl-grid"></div>
  </div>
 </div>
 <div id="bm-wrap" style="display:none"><div id="bm-list"></div></div>
 <div id="rs-wrap" style="display:none"><div id="rs-list"></div></div>
</section>
</main>
<nav class="nav-bar">
 <button id="tab-remote" class="active" onclick="setTab('remote')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="2" width="12" height="20" rx="3"/><circle cx="12" cy="9" r="2.5"/><path d="M10 16h4"/></svg><span>遥控</span></button>
 <button id="tab-lib" onclick="setTab('lib')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 12h20"/></svg><span>片库</span></button>
 <button id="tab-actors" onclick="setTab('actors')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.6-3.6 4.8-5 8-5s6.4 1.4 8 5"/></svg><span>演员</span></button>
 <button id="tab-playlists" onclick="setTab('playlists')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h10M4 18h10"/><polygon points="17 12 22 15 17 18 17 12" fill="currentColor" stroke="none"/></svg><span>片单</span></button>
</nav>
<div class="sheet-backdrop" id="sheet" onclick="if(event.target===this)closeSheet()">
 <div class="sheet">
  <div class="sheet-handle"></div>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><strong id="sh-res" style="color:var(--accent);font-size:12.5px"></strong><button class="chip" onclick="closeSheet()">关闭</button></div>
  <img id="sh-img" class="hero" alt="">
  <div id="sh-video-stage" class="vid-stage">
   <video id="sh-video" controls playsinline preload="metadata" crossorigin="same-origin"></video>
   <div id="sh-gesture" class="vid-gesture-layer" title="双击左右 ±15s · 长按 2× 倍速"></div>
   <div id="sh-osd" class="vid-osd"></div>
  </div>
  <div id="sh-mob-ctrl" class="mob-ctrl">
   <button type="button" onclick="mobSkip(-15)">−15s</button>
   <button type="button" onclick="mobSkip(15)">+15s</button>
   <select id="sh-mob-speed" aria-label="手机播放倍速" onchange="mobSpeed(Number(this.value))">
    <option value="0.75">0.75×</option><option value="1" selected>1.0× 原速</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2.0×</option>
   </select>
   <button type="button" id="sh-mob-autonext" onclick="toggleMobAutoNext()">连播：开</button>
   <button type="button" style="margin-left:auto" onclick="mobToggleFs()">全屏</button>
  </div>
  <div id="sh-sub-wrap" class="sub-row" style="display:none">
   <span>字幕</span>
   <select id="sh-sub-select" onchange="applyMobileSubtitle(Number(this.value))"></select>
  </div>
  <h3 id="sh-title" style="margin:0 0 6px;font-size:16.5px;line-height:1.35"></h3>
  <div id="sh-meta" style="font-size:12px;color:var(--muted)"></div>
  <div class="sheet-actions-wrap">
   <div class="sheet-actions">
    <button class="btn primary" onclick="castPlay(curDetailId)">推播到电脑 MPV</button>
    <button class="btn" id="sh-mobile-play" onclick="playMobile(curDetailId)">本机原画播放</button>
   </div>
   <div class="sheet-sub-actions" style="display:flex;gap:8px;margin-bottom:8px">
    <button class="btn" style="flex:1" onclick="queueAct('append',curDetailId)">＋ 加入待播</button>
    <button class="btn" id="sh-fav" style="flex:1" onclick="toggleFav(curDetailId)">♡ 收藏</button>
    <a class="btn" id="sh-dl" style="flex:1;text-decoration:none" href="#" download>下载原片</a>
   </div>
  </div>
  <div class="star-bar">
   <span style="font-size:12px;color:var(--muted);margin-right:4px">我的评分</span>
   <button class="star-btn" data-star="1" onclick="setRating(curDetailId,1)">★</button>
   <button class="star-btn" data-star="2" onclick="setRating(curDetailId,2)">★</button>
   <button class="star-btn" data-star="3" onclick="setRating(curDetailId,3)">★</button>
   <button class="star-btn" data-star="4" onclick="setRating(curDetailId,4)">★</button>
   <button class="star-btn" data-star="5" onclick="setRating(curDetailId,5)">★</button>
   <span id="sh-rating-label" style="margin-left:auto;font-size:11.5px;color:var(--muted)">未评分</span>
  </div>
  <p id="sh-overview" class="sheet-text"></p>
  <p id="sh-note" class="sheet-text" style="color:var(--accent)"></p>
  <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
   <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
    <strong style="font-size:12.5px;color:var(--muted)">随手写观影笔记</strong>
    <button class="chip active" id="sh-note-save" type="button" onclick="saveMobileNote()">保存笔记</button>
   </div>
   <textarea id="sh-note-input" rows="3" maxlength="4000" placeholder="记录观后感、精彩片段或来源备注，保存后实时同步到电脑端…" style="width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--bg);color:var(--text);font-size:13px;line-height:1.5;resize:vertical;font-family:inherit;outline:none"></textarea>
  </div>
 </div>
</div>
<div class="toast" id="toast"></div>
<script>
let filter='all',actorFilter='',bmQuickTag='高光',audioPresetIdx=0,page=1,totalPages=1,lastDur=0,lastMediaId=0,lastJumpMediaId=0,lastQueueSig='',lastTvFocusId=0,seeking=false,volDragging=false,seekUnlockTimer=0,curDetailId=0,curDetailData=null,libItems=[],plItems=[],activePlayPool='lib',progTimer=null,lastSyncedPos=-1;
let mobSavedRate=(()=>{try{const r=Number(localStorage.getItem('avhub:mob-rate')||'1');return [0.75,1,1.25,1.5,2].includes(r)?r:1;}catch{return 1;}})();
let mobAutoNext=(()=>{try{return localStorage.getItem('avhub:mob-autonext')!=='0';}catch{return true;}})();
const $=id=>document.getElementById(id);
const PLAY_SVG='<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
const PAUSE_SVG='<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';
function fmt(s){s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sec=s%60;return h?h+':'+String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0'):String(m).padStart(2,'0')+':'+String(sec).padStart(2,'0');}
function toast(msg){const t=$('toast');t.textContent=msg;t.style.display='block';clearTimeout(window._tt);window._tt=setTimeout(()=>t.style.display='none',1900);}
function setRemoteMode(m){$('rm-mpv').className=m==='mpv'?'active':'';$('rm-tv').className=m==='tv'?'active':'';$('panel-mpv').style.display=m==='mpv'?'':'none';$('panel-tv').style.display=m==='tv'?'':'none';}
async function tvCmd(action){try{const r=await fetch('/companion/api/tv-remote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action})});const d=await r.json();if(!r.ok)toast(d.error||'发送失败');else toast(d.message||'已遥控客厅大屏');}catch{toast('连接电脑失败');}}
async function sendTvSearch(){const q=$('tv-q').value.trim();if(!q){toast('请输入搜片关键词');return;}try{const r=await fetch('/companion/api/tv-remote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'search',query:q})});const d=await r.json();if(!r.ok)toast(d.error||'发送失败');else{toast('已推送大屏搜片：'+q);$('tv-q').blur();}}catch{toast('连接电脑失败');}}
function setTab(t){['remote','lib','actors','playlists'].forEach(k=>{$('view-'+k).style.display=k===t?'':'none';$('tab-'+k).className=k===t?'active':'';});if(t==='lib'&&!libItems.length)loadLib(false);if(t==='actors')loadActors();if(t==='playlists')loadPlaylists();}
async function poll(){try{const r=await fetch('/companion/api/status');if(r.status===401){location.reload();return;}const d=await r.json();document.body.classList.toggle('is-private',Boolean(d.privacy));const pill=$('hdr-status'),pillTxt=$('hdr-status-text');const sl=d.sleep||{mode:'off',endAt:0};const slMin=sl.mode==='minutes'&&sl.endAt>Date.now()?Math.max(1,Math.ceil((sl.endAt-Date.now())/60000)):0;const slText=sl.mode==='eof'?'播完本片停止':slMin>0?'剩余 '+slMin+' 分钟':'未开启';$('sleep-summary').textContent=slText;$('sl-off').className='sleep-pill'+(sl.mode==='off'?' is-active':'');$('sl-eof').className='sleep-pill'+(sl.mode==='eof'?' is-active':'');$('sl-15').className='sleep-pill';$('sl-30').className='sleep-pill';$('sl-60').className='sleep-pill';const qList=Array.isArray(d.queue)?d.queue:[];const qIdx=typeof d.queueIndex==='number'?d.queueIndex:-1;$('queue-summary').textContent=qList.length?qList.length+' 部':'0 部';$('queue-clear-btn').style.display=qList.length?'':'none';const qSig=qIdx+'|'+qList.map(x=>x.id).join(',');if(qSig!==lastQueueSig){lastQueueSig=qSig;const qEl=$('queue-list');qEl.innerHTML='';if(!qList.length){qEl.innerHTML='<p style="color:var(--muted);font-size:12px;text-align:center;margin:6px 0">待播队列为空，可在片库详情点「加入待播」</p>';}else{qList.forEach((it,idx)=>{const row=document.createElement('div');row.className='queue-row'+(idx===qIdx?' is-cur':'');row.innerHTML='<button class="queue-row-btn"><strong></strong><small></small></button><button class="queue-del" aria-label="移除">×</button>';row.querySelector('strong').textContent=(idx===qIdx?'▶ ':'')+it.title;row.querySelector('small').textContent=it.duration?Math.round(it.duration/60)+' 分钟':'点击切播';row.querySelector('.queue-row-btn').onclick=()=>queueAct('jump',idx);row.querySelector('.queue-del').onclick=()=>queueAct('remove',idx);qEl.appendChild(row);});}}const tv=d.tv||{open:false};const tvBox=$('tv-focus-box');if(tv.open&&tv.title){tvBox.style.display='flex';$('tv-focus-sec').textContent='客厅大屏'+(tv.section?' · '+tv.section:'')+' · 当前焦点';$('tv-focus-title').textContent=tv.title;$('tv-focus-meta').textContent=[tv.res||'',tv.duration?Math.round(tv.duration/60)+' 分钟':'',tv.favorite?'♥ 已收藏':''].filter(Boolean).join(' · ')||'按中央「播放」立即起播';if(tv.mediaId&&tv.mediaId!==lastTvFocusId){lastTvFocusId=tv.mediaId;$('tv-focus-img').src='/companion/api/thumb/'+tv.mediaId;}}else{tvBox.style.display='none';lastTvFocusId=0;}if(d.active){pill.className='status-pill is-live';pillTxt.textContent=d.paused?'已暂停':'播放中';$('now-title').textContent=d.title||'播放中';lastDur=d.duration||0;if(d.mediaId&&d.mediaId!==lastMediaId){lastMediaId=d.mediaId;const u='/companion/api/thumb/'+d.mediaId;$('now-thumb').src=u;$('now-thumb').classList.add('show');$('now-bg').src=u;$('now-bg').classList.add('show');if($('jump-drawer')?.open)loadJumpPoints(d.mediaId);else{lastJumpMediaId=0;$('jump-summary').textContent='展开加载';}}const badges=[];badges.push('<span class="pill-tag accent">'+(d.paused?'已暂停':'播放中')+'</span>');if(d.pip)badges.push('<span class="pill-tag accent">小窗画中画</span>');if(d.fullscreen)badges.push('<span class="pill-tag accent">全屏中</span>');if(sl.mode!=='off')badges.push('<span class="pill-tag accent">睡眠 '+slText+'</span>');if(d.speed&&Math.abs(d.speed-1)>0.02)badges.push('<span class="pill-tag">'+d.speed.toFixed(2).replace(/\\.00$/,'')+'×</span>');if(d.subDelay&&Math.abs(d.subDelay)>=0.05)badges.push('<span class="pill-tag">字幕 '+(d.subDelay>0?'+':'')+d.subDelay.toFixed(1)+'s</span>');$('now-badges').innerHTML=badges.join('');$('btn-play').innerHTML=d.paused?PLAY_SVG:PAUSE_SVG;$('btn-mute').className='vol-btn'+(d.muted?' is-active':'');$('btn-pip').className='q-btn'+(d.pip?' is-active':'');$('btn-fs').className='q-btn'+(d.fullscreen?' is-active':'');$('btn-fs-txt').textContent=d.fullscreen?'退全屏':'全屏';const vol=Math.round(d.volume??100);if(!volDragging){$('vol-slider').value=String(vol);$('now-vol').textContent=d.muted?'静音':vol+'%';}if(!seeking){$('now-pos').textContent=fmt(d.timePos||0);$('now-dur').textContent=fmt(lastDur);$('scrubber').disabled=!(lastDur>0);if(lastDur>0){$('scrubber').max=Math.floor(lastDur);$('scrubber').value=Math.floor(d.timePos||0);}}}else{pill.className='status-pill';pillTxt.textContent='待机中';lastMediaId=0;$('now-thumb').classList.remove('show');$('now-bg').classList.remove('show');$('now-title').textContent='当前未在播放';$('now-badges').innerHTML='<span class="pill-tag">切到「片库」即可一键推播</span>';$('now-pos').textContent='00:00';$('now-dur').textContent='00:00';$('scrubber').value=0;$('scrubber').disabled=true;$('btn-play').innerHTML=PLAY_SVG;$('btn-mute').className='vol-btn';$('btn-pip').className='q-btn';$('btn-fs').className='q-btn';$('btn-fs-txt').textContent='全屏';}}catch{}}
async function setSleep(mode,minutes){try{const r=await fetch('/companion/api/sleep',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode,minutes})});const d=await r.json();toast(r.ok?(d.message||'已更新睡眠定时'):(d.error||'设置失败'));setTimeout(poll,200);}catch{toast('连接电脑失败');}}
async function queueAct(action,val){try{const payload=action==='append'?{action,mediaId:val}:(action==='jump'||action==='remove')?{action,index:val}:{action};const r=await fetch('/companion/api/queue',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const d=await r.json();toast(r.ok?(d.message||'已更新待播队列'):(d.error||'操作失败'));setTimeout(poll,220);}catch{toast('连接电脑失败');}}
function renderStars(score){const s=Number(score||0);document.querySelectorAll('.star-btn').forEach(b=>b.classList.toggle('on',Number(b.getAttribute('data-star'))<=s));$('sh-rating-label').textContent=s>0?s+' / 5 ★':'未评分';}
async function setRating(id,star){if(!id)return;const next=(curDetailData&&Number(curDetailData.rating||0)===star)?0:star;renderStars(next);try{const r=await fetch('/companion/api/media/'+id+'/rating',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({rating:next})});const d=await r.json();if(!r.ok)toast(d.error||'评分失败');else{if(curDetailData)curDetailData.rating=d.rating||0;renderStars(d.rating||0);toast(d.rating?'已评为 '+d.rating+' 星':'已清除评分');}}catch{toast('连接电脑失败');}}
function toggleBmQuick(){const box=$('bm-quick-box');const open=box.classList.toggle('open');$('btn-bm-toggle').classList.toggle('is-active',open);if(open)$('bm-note-in').focus();}
function pickBmTag(t,el){bmQuickTag=t;document.querySelectorAll('#bm-tags .bm-tag-pill').forEach(b=>b.classList.remove('active'));el.classList.add('active');}
async function submitQuickBm(){const note=$('bm-note-in').value.trim();try{const r=await fetch('/companion/api/bookmark',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:note,tag:bmQuickTag})});const d=await r.json();if(!r.ok)toast(d.error||'保存书签失败');else{toast(d.message||'已保存高光书签');$('bm-note-in').value='';$('bm-quick-box').classList.remove('open');$('btn-bm-toggle').classList.remove('is-active');}}catch{toast('连接电脑失败');}}
let osdTimer=0,lastTapAt=0,lastTapX=0,holdTimer=0,holdActive=false,prevRate=1;
function showVidOsd(msg,keep){const o=$('sh-osd');o.textContent=msg;o.style.display='block';clearTimeout(osdTimer);if(!keep)osdTimer=setTimeout(()=>{o.style.display='none';},950);}
function initVideoGestures(){const g=$('sh-gesture'),v=$('sh-video');if(!g||!v)return;const endHold=()=>{clearTimeout(holdTimer);if(holdActive){holdActive=false;v.playbackRate=prevRate;$('sh-osd').style.display='none';}};g.addEventListener('pointerdown',e=>{prevRate=v.playbackRate||1;clearTimeout(holdTimer);holdTimer=setTimeout(()=>{if(!v.paused){holdActive=true;v.playbackRate=2;showVidOsd('⚡ 2.0× 倍速播放中',true);}},380);});g.addEventListener('pointerup',e=>{if(holdActive){endHold();return;}clearTimeout(holdTimer);const now=Date.now(),rect=g.getBoundingClientRect(),relX=(e.clientX-rect.left)/Math.max(1,rect.width);if(now-lastTapAt<320&&Math.abs(relX-lastTapX)<0.35){lastTapAt=0;if(relX<0.42){mobSkip(-15);showVidOsd('⏪ -15s');}else if(relX>0.58){mobSkip(15);showVidOsd('⏩ +15s');}else{if(v.paused){v.play().catch(()=>{});showVidOsd('▶ 播放');}else{v.pause();showVidOsd('⏸ 暂停');}}}else{lastTapAt=now;lastTapX=relX;}});g.addEventListener('pointercancel',endHold);g.addEventListener('pointerleave',endHold);}
async function cmd(action,value){try{const r=await fetch('/companion/api/remote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})});const d=await r.json();if(!r.ok)toast(d.error||'操作失败');else{if(d.message&&action!=='volume'&&action!=='seek')toast(d.message);setTimeout(poll,180);}}catch{toast('连接电脑失败');}}
async function cycleAudioPreset(){audioPresetIdx=(audioPresetIdx+1)%3;const names=['音效：原声','音效：防炸耳','音效：人声'];$('btn-audio-preset').textContent=names[audioPresetIdx];await cmd('audio-preset',audioPresetIdx);}
async function loadJumpPoints(mid){if(!mid||mid===lastJumpMediaId)return;lastJumpMediaId=mid;const el=$('jump-list'),sum=$('jump-summary');el.innerHTML='<p style="color:var(--muted);font-size:12px;text-align:center;margin:6px 0">加载章节与书签中…</p>';try{const r=await fetch('/companion/api/media/'+mid+'/jump-points');if(!r.ok)throw new Error();const d=await r.json();const chs=Array.isArray(d.chapters)?d.chapters:[],bms=Array.isArray(d.bookmarks)?d.bookmarks:[];const total=chs.length+bms.length;sum.textContent=total?total+' 个节点':'无章节/书签';el.innerHTML='';if(!total){el.innerHTML='<p style="color:var(--muted);font-size:12px;text-align:center;margin:6px 0">当前影片暂无内嵌章节或书签</p>';return;}bms.forEach(b=>{const row=document.createElement('div');row.className='queue-row';row.innerHTML='<button class="queue-row-btn"><strong></strong><small></small></button>';const span=b.end_position&&b.end_position>b.position?fmt(b.position)+' → '+fmt(b.end_position):fmt(b.position);row.querySelector('strong').textContent='🔖 '+(b.label||('书签 '+fmt(b.position)));row.querySelector('small').textContent=span+(b.tag?' · #'+b.tag:'');row.querySelector('.queue-row-btn').onclick=()=>{cmd('seek',b.position);toast('已空降书签 '+fmt(b.position));};el.appendChild(row);});chs.forEach(c=>{const row=document.createElement('div');row.className='queue-row';row.innerHTML='<button class="queue-row-btn"><strong></strong><small></small></button>';row.querySelector('strong').textContent='📑 '+(c.title||('章节 '+(c.index+1)));row.querySelector('small').textContent='章节 · '+fmt(c.start);row.querySelector('.queue-row-btn').onclick=()=>{cmd('seek',c.start);toast('已跳至章节 '+fmt(c.start));};el.appendChild(row);});}catch{lastJumpMediaId=0;sum.textContent='加载失败';el.innerHTML='<p style="color:var(--muted);font-size:12px;text-align:center;margin:6px 0">无法读取本片章节与书签</p>';}}
function pickFilter(f,el){filter=f;page=1;document.querySelectorAll('#chips .chip').forEach(c=>c.classList.remove('active'));el.classList.add('active');loadLib(false);}
function clearActorFilter(){actorFilter='';$('actor-filter-bar').style.display='none';page=1;loadLib(false);}
function renderCards(container,items,append){if(!append)container.innerHTML='';items.forEach(it=>{const b=document.createElement('button');b.className='media-card';b.onclick=()=>openDetail(it.id);b.innerHTML='<img loading="lazy" src="/companion/api/thumb/'+it.id+'" onerror="this.style.opacity=0">'+(it.res?'<span class="media-badge">'+it.res+'</span>':'')+'<div class="media-meta"><div class="media-title"></div><div class="media-sub"></div></div>';b.querySelector('.media-title').textContent=it.title;b.querySelector('.media-sub').textContent=[it.duration?Math.round(it.duration/60)+' 分钟':'',it.favorite?'♥':'',it.watched?'已看':''].filter(Boolean).join(' · ');container.appendChild(b);});}
function goLibPage(next){const p=Math.max(1,Math.min(totalPages,Math.floor(next||1)));if(p===page)return;page=p;loadLib(false);window.scrollTo({top:0,behavior:'smooth'});}
async function loadLib(append){const q=$('q').value.trim();const p=new URLSearchParams({filter,q,page:String(page)});if(actorFilter)p.set('actor',actorFilter);const r=await fetch('/companion/api/media?'+p.toString());if(!r.ok)return;const d=await r.json();const items=d.items||[];page=Math.max(1,Number(d.page||page)||1);totalPages=Math.max(1,Number(d.pages||1)||1);libItems=items;activePlayPool='lib';renderCards($('grid'),items,false);const pager=$('lib-pager');if(totalPages>1){pager.style.display='flex';$('pg-prev').disabled=page<=1;$('pg-next').disabled=page>=totalPages;$('pg-total').textContent='共 '+(d.total??items.length)+' 部';const sel=$('pg-select');sel.innerHTML='';for(let i=1;i<=totalPages;i++){const o=document.createElement('option');o.value=String(i);o.textContent='第 '+i+' / '+totalPages+' 页';if(i===page)o.selected=true;sel.appendChild(o);}}else{pager.style.display='none';}}
async function loadActors(){const q=$('aq').value.trim();const r=await fetch('/companion/api/actors?q='+encodeURIComponent(q));if(!r.ok)return;const d=await r.json();const g=$('actor-grid');g.innerHTML='';(d.items||[]).forEach(a=>{const b=document.createElement('button');b.className='actor-card';b.onclick=()=>{actorFilter=a.name;$('actor-filter-name').textContent='当前演员：'+a.name;$('actor-filter-bar').style.display='flex';page=1;setTab('lib');loadLib(false);};b.innerHTML='<img loading="lazy" src="/companion/api/actor-portrait/'+a.id+'" onerror="this.style.opacity=0"><strong></strong><small></small>';b.querySelector('strong').textContent=a.name;b.querySelector('small').textContent=(a.count||0)+' 部';g.appendChild(b);});}
async function loadPlaylists(){$('pl-detail').style.display='none';$('pl-list').style.display='';const r=await fetch('/companion/api/playlists');if(!r.ok)return;const d=await r.json();const el=$('pl-list');el.innerHTML='';(d.items||[]).forEach(pl=>{const b=document.createElement('button');b.className='pl-row';b.onclick=()=>openPlaylist(pl.id,pl.name);b.innerHTML='<strong></strong><span style="color:var(--muted);font-size:12.5px"></span>';b.querySelector('strong').textContent=pl.name;b.querySelector('span').textContent=(pl.count||0)+' 部 ›';el.appendChild(b);});}
function setPlMode(m){$('pl-tab-list').className=m==='lists'?'active':'';$('pl-tab-bm').className=m==='bookmarks'?'active':'';$('pl-tab-rs').className=m==='streams'?'active':'';$('pl-wrap').style.display=m==='lists'?'':'none';$('bm-wrap').style.display=m==='bookmarks'?'':'none';$('rs-wrap').style.display=m==='streams'?'':'none';if(m==='bookmarks')loadBookmarks();if(m==='streams')loadRemoteStreams();}
function fmtBytes(b){if(!b||b<=0)return '';const u=['B','KB','MB','GB'];let i=0,v=b;while(v>=1024&&i<u.length-1){v/=1024;i++;}return (i>=2?v.toFixed(1):Math.round(v))+' '+u[i];}
async function loadRemoteStreams(){const el=$('rs-list');el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px">加载直链影院中…</p>';const r=await fetch('/companion/api/remote-streams');if(!r.ok){el.innerHTML='<p style="color:var(--muted);text-align:center">无法读取直链影院</p>';return;}const d=await r.json();const items=d.items||[];el.innerHTML='';if(!items.length){el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px;padding:24px 0">暂无远程直链，可在电脑端「工具箱 → 远程直链影院」添加或导入 M3U</p>';return;}items.forEach(it=>{const card=document.createElement('div');card.className='bm-card';card.innerHTML='<div style="padding:12px 12px 8px"><div style="font-size:13.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div><div style="font-size:11.5px;color:var(--muted);margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div></div><div class="bm-acts"><button class="btn primary" style="padding:9px;font-size:12px">推播电脑 MPV</button><a class="btn" style="padding:9px;font-size:12px;text-decoration:none" target="_blank" rel="noopener">手机直开</a></div>';const divs=card.querySelectorAll('div > div');divs[0].textContent=it.title||'远程流';divs[1].textContent=[String(it.source_type||'').toUpperCase(),it.note||'',it.url||''].filter(Boolean).join(' · ');card.querySelector('button').onclick=async()=>{const cr=await fetch('/companion/api/remote-streams/'+it.id+'/cast',{method:'POST'});const cd=await cr.json();toast(cr.ok?'已推播电脑 MPV 原画直播':(cd.error||'推播失败'));};const link=card.querySelector('a');if(it.has_auth||!it.url){link.style.opacity='0.45';link.onclick=e=>{e.preventDefault();toast('带鉴权 WebDAV 流请使用「推播电脑 MPV」');};}else{link.href=it.url;}el.appendChild(card);});}
async function loadBookmarks(){const el=$('bm-list');el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px">加载书签中…</p>';const r=await fetch('/companion/api/bookmarks');if(!r.ok){el.innerHTML='<p style="color:var(--muted);text-align:center">无法读取书签</p>';return;}const d=await r.json();const items=d.items||[];el.innerHTML='';if(!items.length){el.innerHTML='<p style="color:var(--muted);text-align:center;font-size:13px;padding:24px 0">暂无精彩书签，在电脑 MPV 按 B/N 键即可保存</p>';return;}items.forEach(bm=>{const card=document.createElement('div');card.className='bm-card';card.innerHTML='<div class="bm-top"><img loading="lazy" src="/companion/api/bookmark-thumb/'+bm.media_id+'/'+bm.id+'" onerror="this.style.opacity=0"><div style="min-width:0;flex:1"><div style="font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div><div style="font-size:12px;color:var(--accent);margin-top:3px"></div><div style="font-size:11.5px;color:var(--muted);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></div></div></div><div class="bm-acts"><button class="btn primary" style="padding:9px;font-size:12px">推播空降</button><button class="btn" style="padding:9px;font-size:12px">本机空降</button></div>';const texts=card.querySelectorAll('.bm-top div div');texts[0].textContent=bm.label||('书签 '+fmt(bm.position));texts[1].textContent=fmt(bm.position)+(bm.tag?' · '+bm.tag:'');texts[2].textContent=bm.media_title||'';const btns=card.querySelectorAll('.bm-acts button');btns[0].onclick=()=>castPlay(bm.media_id,bm.position);btns[1].onclick=async()=>{await openDetail(bm.media_id);playMobile(bm.media_id,bm.position);};el.appendChild(card);});}
function mobSkip(delta){const v=$('sh-video');if(!v.src)return;v.currentTime=Math.max(0,Math.min(v.duration||1e8,(v.currentTime||0)+delta));}
function mobSpeed(rate){mobSavedRate=rate;try{localStorage.setItem('avhub:mob-rate',String(rate));}catch{}const v=$('sh-video');if(v)v.playbackRate=rate;const sel=$('sh-mob-speed');if(sel)sel.value=String(rate);}
function toggleMobAutoNext(){mobAutoNext=!mobAutoNext;try{localStorage.setItem('avhub:mob-autonext',mobAutoNext?'1':'0');}catch{}const b=$('sh-mob-autonext');if(b)b.textContent=mobAutoNext?'连播：开':'连播：关';toast(mobAutoNext?'已开启本机自动连播下一部':'已关闭本机自动连播');}
function mobToggleFs(){const v=$('sh-video');if(!v)return;if(document.fullscreenElement){void document.exitFullscreen?.().catch(()=>{});}else if(v.requestFullscreen){void v.requestFullscreen().catch(()=>{});}else if(v.webkitEnterFullscreen){v.webkitEnterFullscreen();}}
async function openPlaylist(id,name){const r=await fetch('/companion/api/playlists/'+id);if(!r.ok)return;const d=await r.json();plItems=d.items||[];activePlayPool='pl';$('pl-list').style.display='none';$('pl-detail').style.display='';$('pl-title').textContent=name;renderCards($('pl-grid'),plItems,false);}
function closePlaylist(){$('pl-detail').style.display='none';$('pl-list').style.display='';}
async function syncMobileProgress(force){const v=$('sh-video');if(!curDetailId||v.style.display==='none'||!v.src||!Number.isFinite(v.currentTime))return;const pos=Math.floor(v.currentTime);if(!force&&Math.abs(pos-lastSyncedPos)<3)return;lastSyncedPos=pos;const dur=Number.isFinite(v.duration)&&v.duration>0?v.duration:(curDetailData?.duration||0);try{await fetch('/companion/api/media/'+curDetailId+'/progress',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({progress:pos,duration:dur})});}catch{}}
function applyMobileSubtitle(idx){const v=$('sh-video');Array.from(v.querySelectorAll('track')).forEach(t=>t.remove());if(idx<0||!curDetailId)return;const tr=document.createElement('track');tr.kind='subtitles';tr.label='字幕';tr.srclang='zh';tr.src='/companion/api/media/'+curDetailId+'/subtitle/'+idx;tr.default=true;v.appendChild(tr);if(v.textTracks&&v.textTracks[0])v.textTracks[0].mode='showing';}
async function openDetail(id){curDetailId=id;curDetailData=null;lastSyncedPos=-1;clearInterval(progTimer);const v=$('sh-video');v.pause();v.removeAttribute('src');Array.from(v.querySelectorAll('track')).forEach(t=>t.remove());document.querySelector('#sheet .sheet')?.classList.remove('is-local-playing');$('sh-video-stage').style.display='none';$('sh-mob-ctrl').style.display='none';$('sh-sub-wrap').style.display='none';$('sh-img').style.display='';$('sh-img').src='/companion/api/thumb/'+id;$('sh-title').textContent='加载中…';$('sh-meta').textContent='';$('sh-overview').textContent='';$('sh-note').textContent='';$('sh-note-input').value='';$('sh-mobile-play').textContent='本机原画播放';$('sheet').classList.add('open');const r=await fetch('/companion/api/media/'+id);if(!r.ok)return;const d=await r.json();curDetailData=d;$('sh-title').textContent=d.title;$('sh-res').textContent=[d.res,d.ext,d.duration?Math.round(d.duration/60)+' 分钟':'',d.progress>5?'上次 '+fmt(d.progress):''].filter(Boolean).join(' · ');$('sh-meta').textContent=(d.actors||[]).slice(0,4).join(' / ');$('sh-fav').textContent=d.favorite?'♥ 已收藏':'♡ 收藏';renderStars(d.rating||0);$('sh-dl').href='/companion/api/download/'+id;$('sh-dl').textContent='下载原片'+(d.size?' ('+fmtBytes(d.size)+')':'');$('sh-overview').textContent=d.overview||'';$('sh-note').textContent=d.user_note?('观影笔记：'+d.user_note):'';$('sh-note-input').value=d.user_note||'';if(d.progress>5)$('sh-mobile-play').textContent='本机续播 ('+fmt(d.progress)+')';const subs=d.subtitles||[];const sel=$('sh-sub-select');sel.innerHTML='<option value="-1">关闭字幕</option>';subs.forEach(s=>{const o=document.createElement('option');o.value=String(s.index);o.textContent=s.label;sel.appendChild(o);});}
async function saveMobileNote(){if(!curDetailId)return;const btn=$('sh-note-save');const note=$('sh-note-input').value;btn.disabled=true;btn.textContent='保存中…';try{const r=await fetch('/companion/api/media/'+curDetailId+'/note',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({note})});const d=await r.json();if(!r.ok)toast(d.error||'保存笔记失败');else{if(curDetailData)curDetailData.user_note=d.user_note||'';$('sh-note').textContent=d.user_note?('观影笔记：'+d.user_note):'';toast('观影笔记已同步保存到电脑');}}catch{toast('连接电脑失败');}finally{btn.disabled=false;btn.textContent='保存笔记';}}
function closeSheet(){void syncMobileProgress(true);clearInterval(progTimer);const v=$('sh-video');v.pause();v.removeAttribute('src');Array.from(v.querySelectorAll('track')).forEach(t=>t.remove());document.querySelector('#sheet .sheet')?.classList.remove('is-local-playing');$('sh-mob-ctrl').style.display='none';$('sheet').classList.remove('open');}
function playMobile(id,jumpSec){const v=$('sh-video');document.querySelector('#sheet .sheet')?.classList.add('is-local-playing');$('sh-img').style.display='none';$('sh-video-stage').style.display='block';$('sh-mob-ctrl').style.display='flex';const spSel=$('sh-mob-speed');if(spSel)spSel.value=String(mobSavedRate);const anBtn=$('sh-mob-autonext');if(anBtn)anBtn.textContent=mobAutoNext?'连播：开':'连播：关';v.src='/companion/api/stream/'+id;const subs=(curDetailData&&curDetailData.subtitles)||[];if(subs.length){$('sh-sub-wrap').style.display='flex';$('sh-sub-select').value='0';applyMobileSubtitle(0);}else{$('sh-sub-wrap').style.display='none';}const resumeAt=typeof jumpSec==='number'&&jumpSec>0?jumpSec:(curDetailData&&curDetailData.progress>5&&(!curDetailData.duration||curDetailData.progress<curDetailData.duration-15)?curDetailData.progress:0);v.onloadedmetadata=()=>{v.playbackRate=mobSavedRate;if(resumeAt>0){try{v.currentTime=resumeAt;}catch{}}};v.onpause=()=>void syncMobileProgress(true);v.onended=()=>{void syncMobileProgress(true);if(!mobAutoNext)return;const pool=activePlayPool==='pl'&&plItems.length?plItems:libItems;const idx=pool.findIndex(x=>x.id===id);const next=idx>=0&&idx+1<pool.length?pool[idx+1]:null;if(next){toast('即将自动连播下一部：'+next.title);setTimeout(async()=>{if(!$('sheet').classList.contains('open'))return;await openDetail(next.id);playMobile(next.id,0);},900);}};clearInterval(progTimer);progTimer=setInterval(()=>void syncMobileProgress(false),8000);v.play().then(()=>{v.playbackRate=mobSavedRate;}).catch(()=>{});toast(typeof jumpSec==='number'&&jumpSec>0?'已空降至 '+fmt(jumpSec)+' 原画播放':subs.length?'本机原画播放中 · 已自动挂载外挂字幕并同步进度':'本机原画播放中 · 进度将自动同步回电脑');}
async function toggleFav(id){const r=await fetch('/companion/api/media/'+id+'/favorite',{method:'POST'});if(!r.ok)return;const d=await r.json();$('sh-fav').textContent=d.favorite?'♥ 已收藏':'♡ 收藏';renderStars(d.rating||0);toast(d.favorite?'已加入收藏':'已取消收藏');}
async function castPlay(mediaId,start){const r=await fetch('/companion/api/cast',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mediaId,start:typeof start==='number'&&start>0?start:0})});const d=await r.json();if(r.ok){closeSheet();toast(typeof start==='number'&&start>0?'已推送电脑 MPV 空降至 '+fmt(start):'已推送到电脑 MPV 播放');setTab('remote');setTimeout(poll,500);}else toast(d.error||'推送播放失败');}
const scrub=$('scrubber');
const lockSeek=()=>{seeking=true;clearTimeout(seekUnlockTimer);seekUnlockTimer=setTimeout(()=>seeking=false,8000);};
const releaseSeek=()=>{seeking=false;clearTimeout(seekUnlockTimer);};
scrub.addEventListener('pointerdown',lockSeek);
scrub.addEventListener('touchstart',lockSeek,{passive:true});
scrub.addEventListener('pointerup',releaseSeek);
scrub.addEventListener('pointercancel',releaseSeek);
scrub.addEventListener('touchend',releaseSeek);
scrub.addEventListener('touchcancel',releaseSeek);
scrub.addEventListener('input',()=>{lockSeek();$('now-pos').textContent=fmt(Number(scrub.value));});
scrub.addEventListener('change',()=>{const target=Number(scrub.value);releaseSeek();void cmd('seek',target);});
const volEl=$('vol-slider');
let volTimer=0;
volEl.addEventListener('pointerdown',()=>{volDragging=true;});
volEl.addEventListener('pointerup',()=>{volDragging=false;});
volEl.addEventListener('pointercancel',()=>{volDragging=false;});
volEl.addEventListener('input',()=>{volDragging=true;const v=Number(volEl.value);$('now-vol').textContent=v+'%';clearTimeout(volTimer);volTimer=setTimeout(()=>void cmd('volume',v),90);});
volEl.addEventListener('change',()=>{volDragging=false;clearTimeout(volTimer);void cmd('volume',Number(volEl.value));});
window.addEventListener('keydown',e=>{const t=e.target;if(t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'))return;const sheet=$('sheet');if(!sheet||!sheet.classList.contains('open'))return;if(e.key==='Escape'){if(!document.fullscreenElement){e.preventDefault();closeSheet();}return;}const v=$('sh-video');if(!v||!v.src||$('sh-video-stage').style.display==='none')return;if(e.key===' '){e.preventDefault();if(v.paused){v.play().catch(()=>{});showVidOsd('▶ 播放');}else{v.pause();showVidOsd('⏸ 暂停');}}else if(e.key==='ArrowLeft'){e.preventDefault();mobSkip(-10);showVidOsd('⏪ -10s');}else if(e.key==='ArrowRight'){e.preventDefault();mobSkip(10);showVidOsd('⏩ +10s');}else if(e.key==='f'||e.key==='F'){e.preventDefault();mobToggleFs();}});
initVideoGestures();poll();setInterval(poll,1400);
</script>`:`<main><div class="card pin-box"><div class="brand" style="justify-content:center;margin-bottom:8px"><span class="brand-dot">A</span><span>AV<b>HUB</b> 随身影院</span></div><p style="color:var(--muted);font-size:13px">请输入电脑端「设置 → 播放」中显示的 6 位配对码</p><form onsubmit="login(event)"><input id="pin" inputmode="numeric" maxlength="6" placeholder="000000" autofocus><button class="btn primary wide" style="width:100%;padding:13px" type="submit">验证并连接</button></form><p id="err" style="color:var(--danger);font-size:13px"></p></div></main><script>async function login(e){e.preventDefault();const r=await fetch('/companion/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:document.getElementById('pin').value.trim()})});const d=await r.json();if(r.ok)location.reload();else document.getElementById('err').textContent=d.error||'配对码错误';}</script>`}
</body></html>`;
}

export class LanCompanionServer{
 private server:Server|null=null;
 private port:number|null=null;
 private pin='';
 private cookieSecret='';
 private failedAttempts=0;
 private lockedUntil=0;
 private desktopState:CompanionDesktopState={queue:[],queueIndex:-1,sleep:{mode:'off',endAt:0},tv:{open:false},privacy:false};

 constructor(private readonly opts:CompanionOptions){}

 updateDesktopState(patch:Partial<CompanionDesktopState>){
  if(typeof patch.privacy==='boolean')this.desktopState.privacy=patch.privacy;
  if(Array.isArray(patch.queue)){
   this.desktopState.queue=patch.queue.slice(0,60).map(it=>({
    id:Number(it.id)||0,
    title:String(it.title||'').slice(0,180),
    duration:Number(it.duration)||0,
   })).filter(it=>it.id>0);
  }
  if(typeof patch.queueIndex==='number'&&Number.isFinite(patch.queueIndex))this.desktopState.queueIndex=patch.queueIndex;
  if(patch.sleep&&typeof patch.sleep==='object'){
   const mode=patch.sleep.mode==='eof'||patch.sleep.mode==='minutes'?patch.sleep.mode:'off';
   this.desktopState.sleep={mode,endAt:typeof patch.sleep.endAt==='number'&&Number.isFinite(patch.sleep.endAt)?patch.sleep.endAt:0};
  }
  if(patch.tv&&typeof patch.tv==='object'){
   this.desktopState.tv={
    open:Boolean(patch.tv.open),
    mediaId:typeof patch.tv.mediaId==='number'&&patch.tv.mediaId>0?patch.tv.mediaId:undefined,
    title:typeof patch.tv.title==='string'?patch.tv.title.slice(0,180):undefined,
    res:typeof patch.tv.res==='string'?patch.tv.res.slice(0,24):undefined,
    duration:typeof patch.tv.duration==='number'?patch.tv.duration:undefined,
    favorite:Boolean(patch.tv.favorite),
    section:typeof patch.tv.section==='string'?patch.tv.section.slice(0,40):undefined,
   };
  }
 }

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
    background_color:'#090b10',
    theme_color:'#090b10',
    icons:[{src:'/icon.svg',sizes:'any',type:'image/svg+xml',purpose:'any maskable'}],
   }),'utf8');
   res.writeHead(200,{'Content-Type':'application/manifest+json; charset=utf-8','Content-Length':String(body.length),'Cache-Control':'public, max-age=3600'});
   res.end(body);
   return;
  }

  if(method==='GET'&&url.pathname==='/icon.svg'){
   const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#090b10"/><rect x="3" y="3" width="58" height="58" rx="14" fill="none" stroke="#e2b96f" stroke-opacity="0.45" stroke-width="2"/><path d="M25 19l22 13-22 13z" fill="#e2b96f"/></svg>','utf8');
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
   const priv=Boolean(this.desktopState.privacy);
   const extra={queue:priv?this.desktopState.queue.map(q=>({...q,title:'隐私作品'})):this.desktopState.queue,queueIndex:this.desktopState.queueIndex,sleep:this.desktopState.sleep,tv:priv&&this.desktopState.tv.open?{...this.desktopState.tv,title:'隐私作品'}:this.desktopState.tv,privacy:priv};
   if(!this.opts.playback){sendJson(res,200,{active:false,...extra});return;}
   try{
    const snap=await this.opts.playback('snapshot') as {session?:string;mediaId?:number;title?:string;pip?:boolean;properties?:Record<string,unknown>}|null;
    if(!snap||!snap.session){sendJson(res,200,{active:false,...extra});return;}
    const p=snap.properties??{};
    sendJson(res,200,{
     active:true,
     session:snap.session,
     mediaId:snap.mediaId??0,
     title:priv?'隐私播放中':(snap.title??''),
     pip:Boolean(snap.pip),
     fullscreen:p.fullscreen===true,
     timePos:typeof p['time-pos']==='number'?p['time-pos']:0,
     duration:typeof p.duration==='number'?p.duration:0,
     paused:p.pause===true,
     muted:p.mute===true,
     volume:typeof p.volume==='number'?p.volume:100,
     speed:typeof p.speed==='number'?p.speed:1,
     subDelay:typeof p['sub-delay']==='number'?p['sub-delay']:0,
     ...extra,
    });
   }catch{
    sendJson(res,200,{active:false,...extra});
   }
   return;
  }

  if(method==='POST'&&url.pathname==='/companion/api/sleep'){
   const body=await readBody(req);
   const mode=body.mode==='eof'||body.mode==='minutes'?body.mode:'off';
   const minutes=typeof body.minutes==='number'&&Number.isFinite(body.minutes)?Math.max(1,Math.min(360,Math.round(body.minutes))):30;
   if(!this.opts.onDesktopAction){sendJson(res,503,{error:'桌面端睡眠定时桥接未就绪'});return;}
   this.opts.onDesktopAction({type:'sleep',mode,...(mode==='minutes'?{minutes}:{})});
   const message=mode==='off'?'已关闭睡眠定时':mode==='eof'?'已设为播完本片自动停止':`已设 ${minutes} 分钟后自动停止 MPV`;
   sendJson(res,200,{ok:true,message});
   return;
  }

  if(method==='POST'&&url.pathname==='/companion/api/queue'){
   const body=await readBody(req);
   const action=typeof body.action==='string'?body.action:'';
   if(!this.opts.onDesktopAction){sendJson(res,503,{error:'桌面端待播队列桥接未就绪'});return;}
   if(action==='append'){
    const mediaId=Number(body.mediaId||0);
    if(!Number.isSafeInteger(mediaId)||mediaId<=0){sendJson(res,400,{error:'作品 ID 无效'});return;}
    this.opts.onDesktopAction({type:'queue-append',mediaId});
    sendJson(res,200,{ok:true,message:'已加入电脑待播队列'});
    return;
   }
   if(action==='jump'||action==='remove'){
    const index=Number(body.index);
    if(!Number.isSafeInteger(index)||index<0){sendJson(res,400,{error:'队列索引无效'});return;}
    this.opts.onDesktopAction(action==='jump'?{type:'queue-jump',index}:{type:'queue-remove',index});
    sendJson(res,200,{ok:true,message:action==='jump'?'正在切换队列影片':'已移出待播队列'});
    return;
   }
   if(action==='clear'){
    this.opts.onDesktopAction({type:'queue-clear'});
    sendJson(res,200,{ok:true,message:'已清空待播队列'});
    return;
   }
   sendJson(res,400,{error:'不支持的队列操作'});
   return;
  }

  if(method==='POST'&&url.pathname==='/companion/api/bookmark'){
   const body=await readBody(req);
   if(!this.opts.playback){sendJson(res,503,{error:'播放器桥接未就绪'});return;}
   const snap=await this.opts.playback('snapshot').catch(()=>null) as {session?:string;mediaId?:number;properties?:Record<string,unknown>}|null;
   if(!snap?.session||!snap.mediaId){sendJson(res,409,{error:'当前电脑未在播放影片'});return;}
   const pos=typeof snap.properties?.['time-pos']==='number'&&Number.isFinite(snap.properties['time-pos'])?Math.max(0,Number(snap.properties['time-pos'])):0;
   const tag=typeof body.tag==='string'?body.tag.trim().slice(0,24):'';
   const rawLabel=typeof body.label==='string'?body.label.trim().slice(0,120):'';
   const mins=Math.floor(pos/60),secs=Math.floor(pos%60);
   const clock=`${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
   const label=rawLabel||(tag?`${tag} · ${clock}`:`手机打点 ${clock}`);
   const upstream=await fetch(new URL(`/api/media/${snap.mediaId}/bookmarks`,this.opts.origin),{
    method:'POST',
    headers:{'X-AVHub-Token':this.opts.token,'Content-Type':'application/json'},
    body:JSON.stringify({position:pos,label,tag}),
    signal:AbortSignal.timeout(8000),
   });
   if(!upstream.ok){sendJson(res,502,{error:'保存书签失败'});return;}
   sendJson(res,200,{ok:true,message:`已存书签 ${clock}${tag?`（${tag}）`:''}`});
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
   if(action==='show'){await this.opts.playback('show',session);sendJson(res,200,{ok:true,message:'已显示大窗'});return;}
   if(['toggle-pause','toggle-mute','toggle-pip','toggle-fullscreen','reset-video','bookmark','screenshot','cycle-sub','cycle-audio','next','previous','ab-loop','frame-step','frame-back-step','speed-down','speed-up','speed-reset'].includes(action)){
    const out=await this.opts.playback(action,{session}) as {fullscreen?:boolean}|null;
    sendJson(res,200,{ok:true,message:action==='toggle-pip'?'已切换画中画小窗':action==='toggle-fullscreen'?(out?.fullscreen?'已进入全屏':'已退出全屏'):action==='reset-video'?'已还原画面默认参数':'已执行'});
    return;
   }
   if(action==='sub-delay-delta'&&typeof body.value==='number'&&Number.isFinite(body.value)&&Math.abs(body.value)<=10){
    const cur=typeof snap.properties?.['sub-delay']==='number'&&Number.isFinite(snap.properties['sub-delay'])?Number(snap.properties['sub-delay']):0;
    const next=body.value===0?0:Math.max(-30,Math.min(30,Number((cur+body.value).toFixed(2))));
    await this.opts.playback('sub-delay',{session,value:next});
    sendJson(res,200,{ok:true,message:next===0?'字幕延迟已归零':`字幕延迟 ${next>0?`+${next}`:next}s`});
    return;
   }
   if(action==='sub-scale-delta'&&typeof body.value==='number'&&Number.isFinite(body.value)&&Math.abs(body.value)<=1){
    const cur=typeof snap.properties?.['sub-scale']==='number'&&Number.isFinite(snap.properties['sub-scale'])?Number(snap.properties['sub-scale']):1;
    const next=body.value===0?1:Math.max(0.4,Math.min(2.5,Math.round((cur+body.value)*10)/10));
    await this.opts.playback('sub-scale',{session,value:next});
    sendJson(res,200,{ok:true,message:`字幕字号 ${next.toFixed(1)}×`});
    return;
   }
   if(action==='sub-pos-delta'&&typeof body.value==='number'&&Number.isFinite(body.value)&&Math.abs(body.value)<=20){
    const cur=typeof snap.properties?.['sub-pos']==='number'&&Number.isFinite(snap.properties['sub-pos'])?Number(snap.properties['sub-pos']):100;
    const next=body.value===0?100:Math.max(50,Math.min(100,Math.round(cur+body.value)));
    await this.opts.playback('sub-pos',{session,value:next});
    sendJson(res,200,{ok:true,message:`字幕位置 ${next}%`});
    return;
   }
   if(action==='audio-preset'&&typeof body.value==='number'&&Number.isFinite(body.value)){
    const mode=Math.max(0,Math.min(2,Math.round(body.value)));
    const labels=['原声直通','深夜防炸耳','人声清晰'];
    await this.opts.playback('audio-preset',{session,value:mode});
    sendJson(res,200,{ok:true,message:`音效已切换：${labels[mode]}`});
    return;
   }
   if(['seek','seek-relative','volume','volume-delta'].includes(action)&&typeof body.value==='number'&&Number.isFinite(body.value)){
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
   const priv=Boolean(this.desktopState.privacy);
   const items=(data.items??[]).map(r=>{
    const w=Number(r.width||0),h=Number(r.height||0),short=Math.min(w,h);
    const resLabel=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':'';
    return {id:Number(r.id),title:priv?'隐私作品':String(r.catalog_localized_title||r.title||r.name||''),duration:Number(r.duration||0),res:resLabel,favorite:Boolean(r.favorite),watched:Boolean(r.watched)};
   });
   sendJson(res,200,{items,page:Number(data.page||page),pages:Math.max(1,Number(data.pages||1)),total:Number((data as {total?:unknown}).total??items.length),hasMore:Number(data.page||1)<Number(data.pages||1)});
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
    rating:Number(r.user_rating||0),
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

  if(method==='POST'&&/^\/companion\/api\/media\/[1-9]\d*\/rating$/.test(url.pathname)){
   const id=url.pathname.split('/')[4];
   const body=await readBody(req);
   const raw=Number(body.rating);
   const rating=Number.isInteger(raw)&&raw>=0&&raw<=5?raw:0;
   const upstream=await fetch(new URL(`/api/media/${id}`,this.opts.origin),{
    method:'PATCH',
    headers:{'X-AVHub-Token':this.opts.token,'Content-Type':'application/json'},
    body:JSON.stringify({user_rating:rating>0?rating:null}),
    signal:AbortSignal.timeout(8000),
   });
   if(!upstream.ok){sendJson(res,502,{error:'评分保存失败'});return;}
   sendJson(res,200,{ok:true,rating});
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
   const priv=Boolean(this.desktopState.privacy);
   const items=(data.items??[]).map(r=>{
    const w=Number(r.width||0),h=Number(r.height||0),short=Math.min(w,h);
    const resLabel=short>=4320?'8K':short>=2160?'4K':short>=1440?'2K':short>=1080?'1080P':short>=720?'720P':'';
    return {id:Number(r.id),title:priv?'隐私作品':String(r.catalog_localized_title||r.title||r.name||''),duration:Number(r.duration||0),res:resLabel,favorite:Boolean(r.favorite),watched:Boolean(r.watched)};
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

  if(method==='GET'&&/^\/companion\/api\/media\/[1-9]\d*\/jump-points$/.test(url.pathname)){
   const mid=url.pathname.split('/')[4];
   const headers={'X-AVHub-Token':this.opts.token};
   const [chRes,bmRes]=await Promise.all([
    fetch(new URL(`/api/media/${mid}/chapters`,this.opts.origin),{headers,signal:AbortSignal.timeout(6000)}).then(r=>r.ok?r.json():{items:[]}).catch(()=>({items:[]})),
    fetch(new URL(`/api/media/${mid}/bookmarks`,this.opts.origin),{headers,signal:AbortSignal.timeout(6000)}).then(r=>r.ok?r.json():{items:[]}).catch(()=>({items:[]})),
   ]);
   const chapters=Array.isArray((chRes as {items?:unknown}).items)?(chRes as {items:unknown[]}).items:[];
   const bookmarks=Array.isArray((bmRes as {items?:unknown}).items)?(bmRes as {items:unknown[]}).items:[];
   sendJson(res,200,{chapters,bookmarks});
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
