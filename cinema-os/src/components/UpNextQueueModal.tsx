import {Plus,X} from 'lucide-react';
import {Badge,Button,Modal} from './ui';
import {formatClock} from '../services/LiveCatalog';
import {isMediaPrivate,type PrivacyScope} from '../services/privacy';
import type {Media} from '../types/catalog';

export type QueueEntry={media:Media;position?:number;endPosition?:number|null;label?:string;tag?:string};

export function UpNextQueueModal({
 activeQueue,
 currentIndex,
 currentMedia,
 suggestions,
 privacy,
 privacyScope,
 onJump,
 onMove,
 onRemove,
 onShuffleRemaining,
 onSaveAsPlaylist,
 onAppendSuggestion,
 onClose,
}:{
 activeQueue:readonly QueueEntry[];
 currentIndex:number;
 currentMedia?:Media;
 suggestions:readonly Media[];
 privacy:boolean;
 privacyScope:PrivacyScope;
 onJump:(idx:number)=>void;
 onMove:(from:number,to:number)=>void;
 onRemove:(idx:number)=>void;
 onShuffleRemaining:()=>void;
 onSaveAsPlaylist:()=>Promise<void>;
 onAppendSuggestion:(media:Media)=>void;
 onClose:()=>void;
}){
 return <Modal wide title={`接下来播放 · Up Next (${activeQueue.length||(currentMedia?1:0)})`} onClose={onClose}>
  <div className="hub-modal">
   <div className="actions queue-modal-toolbar">
    <span className="muted-inline">点击任意条目立即切换，支持上下调序、打乱剩余或追加推荐影片</span>
    <div className="actions">
     {activeQueue.length>2&&<Button onClick={onShuffleRemaining}>打乱剩余</Button>}
     {activeQueue.length>0&&<Button onClick={()=>void onSaveAsPlaylist()}>另存为片单</Button>}
    </div>
   </div>
   {activeQueue.length>0?<div className="table-wrap queue-table-scroll">
    <table>
     <tbody>
      {activeQueue.map((entry,idx)=>{
       const isCurrent=currentIndex===idx;
       const hideEntry=isMediaPrivate(privacy,entry.media.mediaType,privacyScope);
       return <tr key={`${entry.media.id}-${entry.position??'m'}-${idx}`} className={isCurrent?'is-current-queue-row':undefined}>
        <td><small>{idx+1}</small></td>
        <td>
         <button type="button" className="text-button" onClick={()=>onJump(idx)}>
          {isCurrent&&<Badge tone="amber">播放中</Badge>} {hideEntry?'隐私作品':entry.media.title}{entry.position!==undefined?` · ${formatClock(entry.position)}${entry.label&&!hideEntry?` (${entry.label})`:''}`:''}
         </button>
        </td>
        <td>
         <div className="actions" style={{gap:4,justifyContent:'flex-end'}}>
          <Button disabled={idx===0} aria-label="上移" title="上移" onClick={()=>onMove(idx,idx-1)}>↑</Button>
          <Button disabled={idx===activeQueue.length-1} aria-label="下移" title="下移" onClick={()=>onMove(idx,idx+1)}>↓</Button>
          <Button aria-label={`从队列移除第 ${idx+1} 项`} onClick={()=>onRemove(idx)}><X size={13}/></Button>
         </div>
        </td>
       </tr>;
      })}
     </tbody>
    </table>
   </div>:<p className="tab-context">当前仅播放单部影片，可从下方一键追加推荐影片组成连续播放队列。</p>}
   {suggestions.length>0&&<div className="hub-section-card" style={{padding:'10px 12px'}}>
    <div style={{fontSize:12,color:'var(--muted)',marginBottom:8}}>推荐追加到队尾（猜你想看）</div>
    <div style={{display:'flex',flexDirection:'column',gap:6}}>
     {suggestions.map(s=><div key={s.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
      <span style={{fontSize:12.5,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{isMediaPrivate(privacy,s.mediaType,privacyScope)?'隐私作品':s.title}</span>
      <Button style={{minHeight:26,padding:'2px 9px',fontSize:11.5,flexShrink:0}} onClick={()=>onAppendSuggestion(s)}><Plus size={12}/>追加</Button>
     </div>)}
    </div>
   </div>}
  </div>
 </Modal>;
}
