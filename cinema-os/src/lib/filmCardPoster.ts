import type {Media} from '../types/catalog';

export type FilmCardTheme='dark'|'light';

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

function wrapText(ctx:CanvasRenderingContext2D,text:string,maxW:number,maxLines:number):string[]{
 const lines:string[]=[];
 const paras=text.replace(/\r/g,'').split('\n');
 for(const raw of paras){
  const para=raw.trim();
  if(!para){
   if(lines.length&&lines.length<maxLines)lines.push('');
   continue;
  }
  let line='';
  for(const ch of Array.from(para)){
   const test=line+ch;
   if(ctx.measureText(test).width>maxW&&line){
    lines.push(line);
    line=ch;
    if(lines.length>=maxLines)return lines;
   }else{
    line=test;
   }
  }
  if(line){
   lines.push(line);
   if(lines.length>=maxLines)return lines;
  }
 }
 return lines.slice(0,maxLines);
}

export async function renderFilmCardPoster(
 media:Media,
 options:{theme:FilmCardTheme;coverSrc:string;quote:string;showMeta?:boolean},
):Promise<string>{
 const W=900,H=1360;
 const canvas=document.createElement('canvas');
 canvas.width=W;canvas.height=H;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw new Error('Canvas 2D 不可用');

 const dark=options.theme==='dark';
 const bg=dark?'#0f1218':'#f6f2ea';
 const surface=dark?'#171b24':'#ffffff';
 const ink=dark?'#f3f5f8':'#1c1917';
 const muted=dark?'#9aa3b2':'#78716c';
 const accent=dark?'#d8b46a':'#3d6b4c';
 const border=dark?'rgba(255,255,255,0.09)':'rgba(28,25,23,0.09)';

 ctx.fillStyle=bg;
 ctx.fillRect(0,0,W,H);

 // Subtle radial vignette
 const grad=ctx.createRadialGradient(W*0.5,240,60,W*0.5,520,760);
 grad.addColorStop(0,dark?'rgba(216,180,106,0.12)':'rgba(61,107,76,0.08)');
 grad.addColorStop(1,'rgba(0,0,0,0)');
 ctx.fillStyle=grad;
 ctx.fillRect(0,0,W,H);

 const pad=52;
 const cardX=pad,cardY=pad,cardW=W-pad*2,cardH=H-pad*2;

 ctx.save();
 roundRect(ctx,cardX,cardY,cardW,cardH,28);
 ctx.fillStyle=surface;
 ctx.fill();
 ctx.strokeStyle=border;
 ctx.lineWidth=2;
 ctx.stroke();
 ctx.restore();

 // Cover hero area (16:10)
 const imgPad=24;
 const imgX=cardX+imgPad,imgY=cardY+imgPad,imgW=cardW-imgPad*2,imgH=486;
 ctx.save();
 roundRect(ctx,imgX,imgY,imgW,imgH,20);
 ctx.clip();
 ctx.fillStyle=dark?'#1e2430':'#e7e2d8';
 ctx.fillRect(imgX,imgY,imgW,imgH);

 const coverImg=await loadImage(options.coverSrc);
 if(coverImg&&coverImg.naturalWidth>0&&coverImg.naturalHeight>0){
  const scale=Math.max(imgW/coverImg.naturalWidth,imgH/coverImg.naturalHeight);
  const dw=coverImg.naturalWidth*scale,dh=coverImg.naturalHeight*scale;
  ctx.drawImage(coverImg,imgX+(imgW-dw)/2,imgY+(imgH-dh)/2,dw,dh);
 }else{
  ctx.fillStyle=muted;
  ctx.font='600 26px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign='center';
  ctx.fillText('AVHUB CINEMA',imgX+imgW/2,imgY+imgH/2);
  ctx.textAlign='left';
 }

 // Bottom subtle scrim on cover
 const scrim=ctx.createLinearGradient(0,imgY+imgH-140,0,imgY+imgH);
 scrim.addColorStop(0,'rgba(0,0,0,0)');
 scrim.addColorStop(1,dark?'rgba(15,18,24,0.68)':'rgba(28,25,23,0.45)');
 ctx.fillStyle=scrim;
 ctx.fillRect(imgX,imgY+imgH-140,imgW,140);

 // Top-left cinema stamp
 ctx.fillStyle='rgba(12,14,18,0.62)';
 roundRect(ctx,imgX+18,imgY+18,162,34,17);
 ctx.fill();
 ctx.fillStyle='#f8fafc';
 ctx.font='700 14px "Segoe UI","Microsoft YaHei",sans-serif';
 ctx.fillText('AVHUB · FILM CARD',imgX+32,imgY+40);
 ctx.restore();

 let y=imgY+imgH+42;
 const innerX=cardX+36;
 const innerW=cardW-72;

 // Title
 ctx.fillStyle=ink;
 ctx.font='700 34px "Segoe UI","Microsoft YaHei",sans-serif';
 const titleLines=wrapText(ctx,media.title,innerW,2);
 titleLines.forEach(line=>{
  ctx.fillText(line,innerX,y);
  y+=44;
 });

 // Meta pills (year, duration, resolution, rating)
 const rating=media.nativeData?.userRating;
 const specs=[
  media.year>0?String(media.year):'',
  media.duration>0?`${media.duration} 分钟`:'',
  media.technical.resolution&&media.technical.resolution!=='未提供'?media.technical.resolution:'',
  media.technical.container&&media.technical.container!=='未提供'?media.technical.container.toUpperCase():'',
  media.mediaType==='jav'&&media.maker?media.maker:'',
 ].filter(Boolean);

 if(options.showMeta!==false&&specs.length){
  y+=4;
  ctx.font='600 16px "Segoe UI","Microsoft YaHei",sans-serif';
  let px=innerX;
  for(const s of specs.slice(0,5)){
   const tw=ctx.measureText(s).width;
   const bw=tw+24;
   if(px+bw>innerX+innerW)break;
   roundRect(ctx,px,y-22,bw,32,16);
   ctx.fillStyle=dark?'rgba(255,255,255,0.07)':'rgba(28,25,23,0.06)';
   ctx.fill();
   ctx.fillStyle=muted;
   ctx.fillText(s,px+12,y);
   px+=bw+10;
  }
  y+=26;
 }

 // Star rating row
 y+=12;
 if(typeof rating==='number'&&rating>0){
  ctx.font='700 22px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillStyle=accent;
  const stars='★'.repeat(rating)+'☆'.repeat(Math.max(0,5-rating));
  ctx.fillText(`${stars}   ${rating}.0 / 5`,innerX,y);
  y+=36;
 }else if(media.cast.length){
  ctx.font='500 18px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillStyle=muted;
  ctx.fillText(media.cast.slice(0,4).map(a=>a.name).join(' / '),innerX,y);
  y+=34;
 }

 // Divider
 y+=6;
 ctx.strokeStyle=border;
 ctx.lineWidth=1.5;
 ctx.beginPath();
 ctx.moveTo(innerX,y);
 ctx.lineTo(innerX+innerW,y);
 ctx.stroke();
 y+=34;

 // Quote / Note excerpt
 const rawQuote=(options.quote||media.nativeData?.userNote||media.overview||'').trim();
 if(rawQuote){
  ctx.fillStyle=accent;
  ctx.font='700 44px Georgia,serif';
  ctx.fillText('“',innerX-4,y+12);
  ctx.fillStyle=ink;
  ctx.font='400 22px "Segoe UI","Microsoft YaHei",sans-serif';
  const maxLines=Math.max(3,Math.floor((cardY+cardH-92-y)/36));
  const lines=wrapText(ctx,rawQuote,innerW-28,Math.min(9,maxLines));
  lines.forEach((line,idx)=>{
   const ly=y+idx*36+8;
   if(ly<cardY+cardH-86)ctx.fillText(line,innerX+24,ly);
  });
 }else{
  ctx.fillStyle=muted;
  ctx.font='400 20px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillText('私人影院 · 原画珍藏',innerX,y+10);
 }

 // Footer
 const footerY=cardY+cardH-34;
 ctx.strokeStyle=border;
 ctx.lineWidth=1;
 ctx.beginPath();
 ctx.moveTo(innerX,footerY-28);
 ctx.lineTo(innerX+innerW,footerY-28);
 ctx.stroke();

 ctx.fillStyle=muted;
 ctx.font='600 15px "Segoe UI","Microsoft YaHei",sans-serif';
 ctx.fillText(`AVHub · Cinema OS`,innerX,footerY);
 ctx.textAlign='right';
 ctx.fillText(new Date().toLocaleDateString('zh-CN'),innerX+innerW,footerY);
 ctx.textAlign='left';

 return canvas.toDataURL('image/png');
}
