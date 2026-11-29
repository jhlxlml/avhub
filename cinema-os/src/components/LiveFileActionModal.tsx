import {useEffect,useState} from 'react';
import type {Media} from '../types/catalog';
import {fileOpLive,type LiveFileActions} from '../services/LiveCatalog';
import {Button,Modal,Notice} from './ui';

export function LiveFileActionModal({target,getFileActions,onRenamed,onRecycled,onClose,notify}:{
 target:Media;
 getFileActions:(mediaId:number)=>Promise<LiveFileActions>;
 onRenamed:()=>void;
 onRecycled:(record:{id:string;title:string}|null)=>void;
 onClose:()=>void;
 notify:(msg:string)=>void;
}){
 const [info,setInfo]=useState<LiveFileActions|null>(null);
 const [stem,setStem]=useState(target.filename.replace(/\.[^.]+$/,''));
 const [confirmRecycle,setConfirmRecycle]=useState(false);

 useEffect(()=>{
  const id=target.nativeData?.mediaId;
  if(!id)return;
  let cancelled=false;
  setInfo(null);
  setConfirmRecycle(false);
  setStem(target.filename.replace(/\.[^.]+$/,''));
  void getFileActions(id).then(res=>{
   if(!cancelled)setInfo(res);
  }).catch(err=>{
   if(!cancelled)notify(err instanceof Error?err.message:'读取文件权限失败');
  });
  return ()=>{cancelled=true;};
 },[target.id]);

 const extMatch=/(\.[^.]+)$/.exec(target.filename);
 const ext=extMatch?extMatch[1]:'';
 const suggestedStem=(()=>{
  const num=target.mediaType==='jav'&&target.number?target.number.trim():'';
  const title=(target.localizedTitle||target.title||'').trim();
  const combined=num&&title&&!title.toUpperCase().includes(num.toUpperCase())?`${num} ${title}`:title||num;
  return combined.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().slice(0,120);
 })();
 const doRename=async()=>{
  const id=target.nativeData?.mediaId;if(!id||!info?.rename||!stem.trim())return;
  try{
   await fileOpLive({action:'rename',id,stem:stem.trim()});
   onClose();
   onRenamed();
   notify('文件已重命名。');
  }catch(err){notify(err instanceof Error?err.message:'重命名失败');}
 };

 return <Modal title={`整理文件 · ${target.filename}`} onClose={onClose}>
  {!info?<Notice>正在检查目录权限与文件占用…</Notice>:<div className="stack">
   {info.reason&&<Notice>{info.reason}</Notice>}
   <form className="stack" onSubmit={e=>{e.preventDefault();void doRename();}}>
    <div className="rename-input-row">
     <input aria-label="新文件名（不含扩展名）" value={stem} onChange={e=>setStem(e.target.value)} disabled={!info.rename}/>
     {ext&&<span className="rename-ext-pill" title="保留原扩展名">{ext}</span>}
     <Button className="primary" type="submit" disabled={!info.rename||!stem.trim()}>重命名文件</Button>
    </div>
    {info.rename&&suggestedStem&&suggestedStem!==stem&&<div className="actions"><Button type="button" onClick={()=>setStem(suggestedStem)}>使用元数据建议名：{suggestedStem.slice(0,36)}{suggestedStem.length>36?'…':''}</Button></div>}
   </form>
   <div className="actions">
    {!confirmRecycle?<Button className="danger" disabled={!info.recycle} onClick={()=>setConfirmRecycle(true)}>移入系统回收站</Button>:<>
     <Button className="danger" onClick={async()=>{
      const id=target.nativeData?.mediaId;const name=target.filename||target.title;if(!id)return;
      try{
       const res=await fileOpLive({action:'recycle',id});
       if(!res||res.ok!==true)throw new Error('回收结果未确认，请核对回收记录');
       onClose();
       onRecycled(typeof res.operation_id==='string'&&res.operation_id?{id:res.operation_id,title:name}:null);
      }catch(err){notify(err instanceof Error?err.message:'回收失败');}
     }}>确认移入系统回收站</Button>
     <Button onClick={()=>setConfirmRecycle(false)}>取消</Button>
    </>}
   </div>
  </div>}
 </Modal>;
}
