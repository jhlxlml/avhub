import {formatBytes,type LiveLibraryStats} from '../services/LiveCatalog';

export function downloadInsightsPoster(stats:LiveLibraryStats){
 const W=1080,H=1360;
 const canvas=document.createElement('canvas');
 canvas.width=W;
 canvas.height=H;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw new Error('当前环境不支持导出海报');

 // Cinematic dark gradient background
 const bg=ctx.createLinearGradient(0,0,W,H);
 bg.addColorStop(0,'#0d1418');
 bg.addColorStop(0.5,'#141e22');
 bg.addColorStop(1,'#0b1014');
 ctx.fillStyle=bg;
 ctx.fillRect(0,0,W,H);

 // Subtle ambient accent glow
 const glow=ctx.createRadialGradient(W*0.82,160,20,W*0.82,160,460);
 glow.addColorStop(0,'rgba(163, 230, 53, 0.18)');
 glow.addColorStop(1,'rgba(163, 230, 53, 0)');
 ctx.fillStyle=glow;
 ctx.fillRect(0,0,W,H);

 const roundRect=(x:number,y:number,w:number,h:number,r:number)=>{
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y,x+w,y+h,r);
  ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r);
  ctx.arcTo(x,y,x+w,y,r);
  ctx.closePath();
 };

 // Header
 ctx.fillStyle='#a3e635';
 ctx.font='700 22px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText('AVHUB · CINEMA OS',64,84);

 ctx.fillStyle='#f1f5f9';
 ctx.font='700 46px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText('私人影院观影足迹报告',64,148);

 const today=new Date().toISOString().slice(0,10);
 ctx.fillStyle='#94a3b8';
 ctx.font='500 20px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText(`生成日期 ${today} · 本地零上传隐私渲染`,64,188);

 // Persona pill
 const hours=stats.hourly_activity.length?stats.hourly_activity:Array.from({length:24},(_,h)=>({hour:h,count:0}));
 const peak=hours.reduce((b,c)=>c.count>b.count?c:b,{hour:22,count:0});
 const persona=peak.count===0?'静待开播':peak.hour>=23||peak.hour<5?'深夜影迷':peak.hour>=18?'晚间剧场控':peak.hour>=12?'午后放映员':'晨间早鸟';
 roundRect(W-284,82,220,52,26);
 ctx.fillStyle='rgba(163, 230, 53, 0.16)';
 ctx.fill();
 ctx.fillStyle='#a3e635';
 ctx.font='700 22px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.textAlign='center';
 ctx.fillText(`✦ ${persona}`,W-174,116);
 ctx.textAlign='left';

 // 4 KPI cards
 const totalHours=stats.total_duration_seconds/3600;
 const watchedPct=stats.total_items>0?Math.round((stats.watched_count/stats.total_items)*100):0;
 const kpis:[string,string,string][]=[
  ['片库总藏片',String(stats.total_items),`已匹配资料 ${stats.matched_count} 部`],
  ['累计已看时长',`${stats.watched_hours.toFixed(1)} h`,`总片长 ${Math.round(totalHours)} 小时`],
  ['观影完成率',`${watchedPct}%`,`已看 ${stats.watched_count} · 收藏 ${stats.favorite_count}`],
  ['本地媒体体量',formatBytes(stats.total_bytes)||'0 B',stats.formats.slice(0,2).map(f=>f.ext).join(' / ')||'原画本地存储'],
 ];
 kpis.forEach(([label,val,sub],i)=>{
  const col=i%2,row=Math.floor(i/2);
  const x=64+col*488,y=232+row*162;
  roundRect(x,y,464,142,20);
  ctx.fillStyle='rgba(255,255,255,0.055)';
  ctx.fill();
  ctx.fillStyle='#94a3b8';
  ctx.font='600 18px "Segoe UI","Microsoft YaHei UI",sans-serif';
  ctx.fillText(label,x+28,y+40);
  ctx.fillStyle='#ffffff';
  ctx.font='800 40px "Segoe UI","Microsoft YaHei UI",sans-serif';
  ctx.fillText(val,x+28,y+92);
  ctx.fillStyle='#a3e635';
  ctx.font='500 16px "Segoe UI","Microsoft YaHei UI",sans-serif';
  ctx.fillText(sub,x+28,y+122);
 });

 // 24-hour activity chart card
 roundRect(64,576,W-128,250,22);
 ctx.fillStyle='rgba(255,255,255,0.045)';
 ctx.fill();
 ctx.fillStyle='#f1f5f9';
 ctx.font='700 22px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText('24 小时观影活跃时段分布',94,620);
 ctx.fillStyle='#94a3b8';
 ctx.font='500 16px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText(peak.count>0?`黄金时段：${String(peak.hour).padStart(2,'0')}:00（${peak.count} 部）`:'暂无时段记录',94,648);

 const maxH=Math.max(1,...hours.map(h=>h.count));
 hours.forEach(pt=>{
  const barW=26,gap=11;
  const x=96+pt.hour*(barW+gap);
  const bh=pt.count>0?Math.max(8,Math.round((pt.count/maxH)*116)):4;
  const y=786-bh;
  roundRect(x,y,barW,bh,6);
  ctx.fillStyle=pt.count>0?'#a3e635':'rgba(255,255,255,0.12)';
  ctx.fill();
  if(pt.hour%4===0){
   ctx.fillStyle='#94a3b8';
   ctx.font='500 14px "Segoe UI",sans-serif';
   ctx.fillText(`${String(pt.hour).padStart(2,'0')}h`,x,808);
  }
 });

 // Bottom two columns: Top Actors & Top Rated
 roundRect(64,856,464,412,22);
 ctx.fillStyle='rgba(255,255,255,0.045)';
 ctx.fill();
 ctx.fillStyle='#f1f5f9';
 ctx.font='700 22px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText('最常观看演员 Top 6',94,900);
 const actors=stats.watched_actors.slice(0,6);
 if(!actors.length){
  ctx.fillStyle='#64748b';
  ctx.font='500 17px "Segoe UI","Microsoft YaHei UI",sans-serif';
  ctx.fillText('暂无已看演员统计',94,956);
 }else{
  actors.forEach((a,idx)=>{
   const y=948+idx*52;
   ctx.fillStyle='#a3e635';
   ctx.font='700 18px "Segoe UI",sans-serif';
   ctx.fillText(`0${idx+1}`,94,y);
   ctx.fillStyle='#e2e8f0';
   ctx.font='600 19px "Segoe UI","Microsoft YaHei UI",sans-serif';
   ctx.fillText(a.name.slice(0,16),138,y);
   ctx.fillStyle='#94a3b8';
   ctx.font='500 16px "Segoe UI",sans-serif';
   ctx.textAlign='right';
   ctx.fillText(`${a.count} 部${a.hours>0?` · ${a.hours}h`:''}`,500,y);
   ctx.textAlign='left';
  });
 }

 roundRect(552,856,464,412,22);
 ctx.fillStyle='rgba(255,255,255,0.045)';
 ctx.fill();
 ctx.fillStyle='#f1f5f9';
 ctx.font='700 22px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.fillText('高分收藏殿堂 Top 6',582,900);
 const rated=stats.top_rated.slice(0,6);
 if(!rated.length){
  ctx.fillStyle='#64748b';
  ctx.font='500 17px "Segoe UI","Microsoft YaHei UI",sans-serif';
  ctx.fillText('给喜欢的影片打 4–5 星即可入选',582,956);
 }else{
  rated.forEach((it,idx)=>{
   const y=948+idx*52;
   ctx.fillStyle='#fbbf24';
   ctx.font='700 18px "Segoe UI",sans-serif';
   ctx.fillText(`★${it.rating}`,582,y);
   ctx.fillStyle='#e2e8f0';
   ctx.font='500 18px "Segoe UI","Microsoft YaHei UI",sans-serif';
   const title=it.title.length>18?`${it.title.slice(0,18)}…`:it.title;
   ctx.fillText(title,638,y);
  });
 }

 // Footer
 ctx.fillStyle='#64748b';
 ctx.font='500 16px "Segoe UI","Microsoft YaHei UI",sans-serif';
 ctx.textAlign='center';
 ctx.fillText('AVHub Cinema OS · Original Quality Local & Hybrid Cinema',W/2,1318);

 const url=canvas.toDataURL('image/png');
 const a=document.createElement('a');
 a.href=url;
 a.download=`avhub-cinema-report-${today}.png`;
 a.click();
}
