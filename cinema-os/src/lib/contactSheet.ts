import {formatBytes,formatClock} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

export type ContactFrame={seconds:number;label:string;dataUrl:string};

function loadImage(src:string):Promise<HTMLImageElement>{
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(new Error('无法加载帧图像'));
  img.src=src;
 });
}

export async function renderContactSheet(media:Media,frames:readonly ContactFrame[],cols:3|4=4,mime:'image/png'|'image/jpeg'='image/png'):Promise<string>{
 if(!frames.length)throw new Error('暂无可用于拼接的画面帧');
 const rows=Math.ceil(frames.length/cols);
 const pad=36,gap=14,headerH=108;
 const cellW=cols===4?444:596;
 const cellH=Math.round(cellW*9/16);
 const W=pad*2+cols*cellW+(cols-1)*gap;
 const H=headerH+pad+rows*cellH+(rows-1)*gap+28;

 const canvas=document.createElement('canvas');
 canvas.width=W;
 canvas.height=H;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw new Error('当前环境不支持生成故事板');

 // Background
 ctx.fillStyle='#0e1317';
 ctx.fillRect(0,0,W,H);

 // Header
 ctx.fillStyle='#a3e635';
 ctx.font='700 18px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText('AVHUB · CONTACT SHEET',pad,36);

 ctx.fillStyle='#f1f5f9';
 ctx.font='700 28px "Segoe UI","Microsoft YaHei UI",sans-serif';
 const rawTitle=media.title||media.filename||'未命名作品';
 const title=rawTitle.length>56?`${rawTitle.slice(0,56)}…`:rawTitle;
 ctx.fillText(title,pad,72);

 const specs=[
  media.technical.resolution&&media.technical.resolution!=='未提供'?media.technical.resolution:'',
  media.technical.video&&media.technical.video!=='未提供'?media.technical.video.split('·')[0].trim().toUpperCase():'',
  media.technical.container&&media.technical.container!=='未提供'?media.technical.container.toUpperCase():'',
  media.nativeData?.durationSeconds?formatClock(media.nativeData.durationSeconds):'',
  media.fileSizeBytes?formatBytes(media.fileSizeBytes):'',
 ].filter(Boolean).join('  ·  ');
 ctx.fillStyle='#94a3b8';
 ctx.font='500 16px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText(specs||media.filename||'',pad,98);

 const loaded=await Promise.all(frames.map(f=>loadImage(f.dataUrl).catch(()=>null)));
 frames.forEach((frame,i)=>{
  const col=i%cols,row=Math.floor(i/cols);
  const x=pad+col*(cellW+gap);
  const y=headerH+row*(cellH+gap);
  ctx.fillStyle='#161d22';
  ctx.fillRect(x,y,cellW,cellH);

  const img=loaded[i];
  if(img&&img.naturalWidth>0&&img.naturalHeight>0){
   const srcAspect=img.naturalWidth/img.naturalHeight;
   const dstAspect=cellW/cellH;
   let sx=0,sy=0,sw=img.naturalWidth,sh=img.naturalHeight;
   if(srcAspect>dstAspect){
    sw=img.naturalHeight*dstAspect;
    sx=(img.naturalWidth-sw)/2;
   }else{
    sh=img.naturalWidth/dstAspect;
    sy=(img.naturalHeight-sh)/2;
   }
   ctx.drawImage(img,sx,sy,sw,sh,x,y,cellW,cellH);
  }

  // Timestamp pill
  const stamp=frame.label||formatClock(frame.seconds);
  ctx.font='700 15px "Cascadia Mono","Consolas",monospace';
  const tw=ctx.measureText(stamp).width+16;
  ctx.fillStyle='rgba(8, 12, 16, 0.78)';
  ctx.fillRect(x+cellW-tw-8,y+cellH-30,tw,24);
  ctx.fillStyle='#f8fafc';
  ctx.fillText(stamp,x+cellW-tw,y+cellH-13);
 });

 return mime==='image/jpeg'?canvas.toDataURL('image/jpeg',0.9):canvas.toDataURL('image/png');
}
