import {useState} from 'react';
import {ArrowUpRight,X} from 'lucide-react';
import {Badge,Button} from './ui';
import type {LiveActorCostar} from '../services/LiveCatalog';

export function ActorCostarGraph({
 actorName,
 actorPortrait,
 actorCategory,
 costars,
 privacy,
 selectedCostarName,
 onSelectCostar,
 onNavigateCostar,
}:{
 actorName:string;
 actorPortrait:string;
 actorCategory:string;
 costars:readonly LiveActorCostar[];
 privacy:boolean;
 selectedCostarName:string;
 onSelectCostar:(name:string)=>void;
 onNavigateCostar:(cs:LiveActorCostar)=>void;
}){
 const [hoveredId,setHoveredId]=useState<number|null>(null);
 const nodes=costars.slice(0,12);
 const maxShared=Math.max(1,...nodes.map(n=>n.sharedCount));
 const W=680,H=340,cx=W/2,cy=H/2;
 const rx=nodes.length>8?235:205;
 const ry=nodes.length>8?124:112;
 const hideCenter=privacy&&actorCategory==='jav';
 const selectedCs=nodes.find(n=>n.name===selectedCostarName)??null;

 return <div className="panel" style={{padding:'14px 16px',marginBottom:14}}>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',marginBottom:8}}>
   <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
    <span style={{fontSize:12.5,color:'var(--muted)'}}>单击搭档节点筛选同框作品 · 双击进入对方演员宇宙</span>
    {selectedCs&&<Badge tone="green">正在筛选与「{selectedCs.name}」同框作品（{selectedCs.sharedCount} 部）</Badge>}
   </div>
   {selectedCs&&<div className="actions" style={{gap:6}}>
    <Button style={{minHeight:26,padding:'2px 9px',fontSize:12}} onClick={()=>onNavigateCostar(selectedCs)}>进入 {selectedCs.name} 宇宙<ArrowUpRight size={12}/></Button>
    <Button style={{minHeight:26,padding:'2px 9px',fontSize:12}} onClick={()=>onSelectCostar('')}><X size={12}/>显示全部</Button>
   </div>}
  </div>
  <svg viewBox={`0 0 ${W} ${H}`} style={{width:'100%',maxHeight:340,display:'block',overflow:'visible'}} role="img" aria-label={`${actorName} 的合作演员关系星图`}>
   <defs>
    <clipPath id="costar-center-clip"><circle cx={cx} cy={cy} r={30}/></clipPath>
    {nodes.map((cs,i)=>{
     const angle=(i/nodes.length)*Math.PI*2-Math.PI/2;
     const x=cx+Math.cos(angle)*rx;
     const y=cy+Math.sin(angle)*ry;
     const r=16+Math.round((cs.sharedCount/maxShared)*8);
     return <clipPath key={`clip-${cs.id}`} id={`costar-clip-${cs.id}`}><circle cx={x} cy={y} r={r}/></clipPath>;
    })}
   </defs>
   <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="var(--border)" strokeDasharray="4 6" strokeOpacity={0.7}/>
   {nodes.map((cs,i)=>{
    const angle=(i/nodes.length)*Math.PI*2-Math.PI/2;
    const x=cx+Math.cos(angle)*rx;
    const y=cy+Math.sin(angle)*ry;
    const ratio=cs.sharedCount/maxShared;
    const active=selectedCostarName===cs.name||hoveredId===cs.id;
    const strokeW=1.4+ratio*3.2+(active?1.4:0);
    const mx=(cx+x)/2,my=(cy+y)/2;
    return <g key={`edge-${cs.id}`} style={{cursor:'pointer'}} onClick={()=>onSelectCostar(selectedCostarName===cs.name?'':cs.name)}>
     <line x1={cx} y1={cy} x2={x} y2={y} stroke={active?'var(--accent)':'var(--border)'} strokeWidth={strokeW} strokeOpacity={active?0.95:0.65}/>
     {active&&<g transform={`translate(${mx},${my})`}>
      <rect x={-22} y={-10} width={44} height={20} rx={10} fill="var(--accent)"/>
      <text x={0} y={4} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="var(--accent-ink)">{cs.sharedCount} 部</text>
     </g>}
    </g>;
   })}
   <g>
    <circle cx={cx} cy={cy} r={33} fill="var(--surface)" stroke="var(--accent)" strokeWidth={2.5}/>
    {actorPortrait&&!hideCenter?<image href={actorPortrait} x={cx-30} y={cy-30} width={60} height={60} preserveAspectRatio="xMidYMid slice" clipPath="url(#costar-center-clip)"/>:<circle cx={cx} cy={cy} r={30} fill="color-mix(in srgb,var(--accent) 22%,var(--surface))"/>}
    {(!actorPortrait||hideCenter)&&<text x={cx} y={cy+5} textAnchor="middle" fontSize={16} fontWeight={700} fill="var(--text)">{actorName.slice(0,1)}</text>}
    <text x={cx} y={cy+48} textAnchor="middle" fontSize={12.5} fontWeight={700} fill="var(--text)">{actorName.length>12?actorName.slice(0,11)+'…':actorName}</text>
   </g>
   {nodes.map((cs,i)=>{
    const angle=(i/nodes.length)*Math.PI*2-Math.PI/2;
    const x=cx+Math.cos(angle)*rx;
    const y=cy+Math.sin(angle)*ry;
    const r=16+Math.round((cs.sharedCount/maxShared)*8);
    const active=selectedCostarName===cs.name||hoveredId===cs.id;
    const hideNode=privacy&&cs.category==='jav';
    const labelY=y>cy?y+r+14:y-r-6;
    const shortName=cs.name.length>10?cs.name.slice(0,9)+'…':cs.name;
    return <g
     key={cs.id}
     style={{cursor:'pointer'}}
     onMouseEnter={()=>setHoveredId(cs.id)}
     onMouseLeave={()=>setHoveredId(prev=>prev===cs.id?null:prev)}
     onClick={()=>onSelectCostar(selectedCostarName===cs.name?'':cs.name)}
     onDoubleClick={()=>onNavigateCostar(cs)}
    >
     <title>{`${cs.name} · 合作 ${cs.sharedCount} 部（单击筛选同框作品，双击进入宇宙）`}</title>
     <circle cx={x} cy={y} r={r+2.5} fill="var(--surface)" stroke={active?'var(--accent)':'var(--border)'} strokeWidth={active?2.5:1.5}/>
     {cs.portrait&&!hideNode?<image href={cs.portrait} x={x-r} y={y-r} width={r*2} height={r*2} preserveAspectRatio="xMidYMid slice" clipPath={`url(#costar-clip-${cs.id})`}/>:<circle cx={x} cy={y} r={r} fill="color-mix(in srgb,var(--accent) 14%,var(--surface))"/>}
     {(!cs.portrait||hideNode)&&<text x={x} y={y+4} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--text)">{cs.name.slice(0,1)}</text>}
     <text x={x} y={labelY} textAnchor="middle" fontSize={11.5} fontWeight={active?700:500} fill={active?'var(--accent)':'var(--text)'}>{shortName}</text>
    </g>;
   })}
  </svg>
 </div>;
}
