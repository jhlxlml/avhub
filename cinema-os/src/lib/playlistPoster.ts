import type {Media} from '../types/catalog';
import {formatClock} from '../services/LiveCatalog';

function loadImage(src:string):Promise<HTMLImageElement|null>{
 return new Promise(resolve=>{
  if(!src){resolve(null);return;}
  const img=new Image();
  img.crossOrigin='anonymous';
  img.onload=()=>resolve(img);
  img.onerror=()=>resolve(null);
  img.src=src;
 });
}

function roundRect(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){
 ctx.beginPath();
 ctx.moveTo(x+r,y);
 ctx.arcTo(x+w,y,x+w,y+h,r);
 ctx.arcTo(x+w,y+h,x,y+h,r);
 ctx.arcTo(x,y+h,x,y,r);
 ctx.arcTo(x,y,x+w,y,r);
 ctx.closePath();
}

export async function downloadPlaylistPoster(name:string,items:readonly Media[],privacy:boolean){
 const W=900,H=1280;
 const canvas=document.createElement('canvas');
 canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw new Error('Canvas 2D 不可用');

 ctx.fillStyle='#0f1218';
 ctx.fillRect(0,0,W,H);

 const grad=ctx.createRadialGradient(W*0.5,220,40,W*0.5,480,740);
 grad.addColorStop(0,'rgba(216,180,106,0.14)');
 grad.addColorStop(1,'rgba(0,0,0,0)');
 ctx.fillStyle=grad;
 ctx.fillRect(0,0,W,H);

 const pad=48,cardX=pad,cardY=pad,cardW=W-pad*2,cardH=H-pad*2;
 roundRect(ctx,cardX,cardY,cardW,cardH,26);
 ctx.fillStyle='#161a23';
 ctx.fill();
 ctx.strokeStyle='rgba(255,255,255,0.08)';
 ctx.lineWidth=2;
 ctx.stroke();

 // Top 2x2 collage (or single hero)
 const imgX=cardX+24,imgY=cardY+24,imgW=cardW-48,imgH=380;
 ctx.save();
 roundRect(ctx,imgX,imgY,imgW,imgH,18);
 ctx.clip();
 ctx.fillStyle='#1e2430';
 ctx.fillRect(imgX,imgY,imgW,imgH);

 const coverItems=items.filter(m=>!(privacy&&m.mediaType==='jav')).slice(0,4);
 const loaded=await Promise.all(coverItems.map(m=>loadImage(m.landscape||m.poster||m.backdrop||'')));
 const validImgs=loaded.filter((x):x is HTMLImageElement=>Boolean(x&&x.naturalWidth>0));

 if(validImgs.length>=4){
  const cw=imgW/2,ch=imgH/2;
  validImgs.slice(0,4).forEach((img,i)=>{
   const cx=imgX+(i%2)*cw,cy=imgY+Math.floor(i/2)*ch;
   const sc=Math.max(cw/img.naturalWidth,ch/img.naturalHeight);
   const dw=img.naturalWidth*sc,dh=img.naturalHeight*sc;
   ctx.save();
   ctx.beginPath();ctx.rect(cx,cy,cw,ch);ctx.clip();
   ctx.drawImage(img,cx+(cw-dw)/2,cy+(ch-dh)/2,dw,dh);
   ctx.restore();
  });
 }else if(validImgs[0]){
  const img=validImgs[0];
  const sc=Math.max(imgW/img.naturalWidth,imgH/img.naturalHeight);
  const dw=img.naturalWidth*sc,dh=img.naturalHeight*sc;
  ctx.drawImage(img,imgX+(imgW-dw)/2,imgY+(imgH-dh)/2,dw,dh);
 }else{
  ctx.fillStyle='#8b94a5';
  ctx.font='700 28px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign='center';
  ctx.fillText('AVHUB PLAYLIST',imgX+imgW/2,imgY+imgH/2);
  ctx.textAlign='left';
 }

 const scrim=ctx.createLinearGradient(0,imgY+imgH-140,0,imgY+imgH);
 scrim.addColorStop(0,'rgba(0,0,0,0)');
 scrim.addColorStop(1,'rgba(15,18,24,0.82)');
 ctx.fillStyle=scrim;
 ctx.fillRect(imgX,imgY+imgH-140,imgW,140);

 ctx.fillStyle='rgba(12,14,18,0.65)';
 roundRect(ctx,imgX+16,imgY+16,178,32,16);
 ctx.fill();
 ctx.fillStyle='#f8fafc';
 ctx.font='700 13px "Segoe UI","Microsoft YaHei",sans-serif';
 ctx.fillText('AVHUB · CURATED LIST',imgX+28,imgY+37);
 ctx.restore();

 const innerX=cardX+34,innerW=cardW-68;
 let y=imgY+imgH+44;

 ctx.fillStyle='#f3f5f8';
 ctx.font='700 34px "Segoe UI","Microsoft YaHei",sans-serif';
 const titleText=name.length>24?name.slice(0,23)+'…':name;
 ctx.fillText(titleText,innerX,y);
 y+=34;

 const watchedCnt=items.filter(m=>m.watched).length;
 const totalSec=items.reduce((s,m)=>s+(m.nativeData?.durationSeconds??0),0);
 const totalHrs=totalSec>0?`${(totalSec/3600).toFixed(1)} 小时`:'';
 const pct=items.length?Math.round((watchedCnt/items.length)*100):0;

 ctx.fillStyle='#9aa3b2';
 ctx.font='500 17px "Segoe UI","Microsoft YaHei",sans-serif';
 ctx.fillText([`${items.length} 部作品`,`已看 ${watchedCnt}/${items.length} (${pct}%)`,totalHrs].filter(Boolean).join('  ·  '),innerX,y);
 y+=22;

 // Progress bar
 roundRect(ctx,innerX,y,innerW,7,3.5);
 ctx.fillStyle='rgba(255,255,255,0.08)';
 ctx.fill();
 if(pct>0){
  roundRect(ctx,innerX,y,Math.max(10,Math.round((innerW*pct)/100)),7,3.5);
  ctx.fillStyle='#d8b46a';
  ctx.fill();
 }
 y+=34;

 // Tracklist (up to 10 items)
 const showList=items.slice(0,10);
 showList.forEach((m,i)=>{
  const rowY=y+i*54;
  roundRect(ctx,innerX,rowY,innerW,44,10);
  ctx.fillStyle='rgba(255,255,255,0.035)';
  ctx.fill();
  ctx.fillStyle='#d8b46a';
  ctx.font='700 15px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillText(String(i+1).padStart(2,'0'),innerX+14,rowY+27);

  ctx.fillStyle='#f3f5f8';
  ctx.font='500 17px "Segoe UI","Microsoft YaHei",sans-serif';
  const rawTitle=privacy&&m.mediaType==='jav'?'隐私作品':m.title;
  const trimmed=rawTitle.length>32?rawTitle.slice(0,31)+'…':rawTitle;
  ctx.fillText(trimmed,innerX+48,rowY+27);

  const dur=m.nativeData?.durationSeconds?formatClock(m.nativeData.durationSeconds):'';
  if(dur){
   ctx.fillStyle='#9aa3b2';
   ctx.font='500 14px "Segoe UI","Microsoft YaHei",sans-serif';
   ctx.textAlign='right';
   ctx.fillText(dur,innerX+innerW-14,rowY+27);
   ctx.textAlign='left';
  }
 });

 if(items.length>10){
  ctx.fillStyle='#9aa3b2';
  ctx.font='500 15px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillText(`… 及另外 ${items.length-10} 部作品`,innerX+12,y+10*54+18);
 }

 const footerY=cardY+cardH-28;
 ctx.fillStyle='#788296';
 ctx.font='600 14px "Segoe UI","Microsoft YaHei",sans-serif';
 ctx.fillText('AVHub · Cinema OS',innerX,footerY);
 ctx.textAlign='right';
 ctx.fillText(new Date().toLocaleDateString('zh-CN'),innerX+innerW,footerY);
 ctx.textAlign='left';

 const a=document.createElement('a');
 const safe=(name||'playlist').replace(/[\\/:*?"<>|]+/g,'_').slice(0,48);
 a.href=canvas.toDataURL('image/png');
 a.download=`${safe}-playlist.png`;
 document.body.appendChild(a);a.click();document.body.removeChild(a);
}
