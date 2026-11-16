import {useState} from 'react';
import {Download} from 'lucide-react';
import {Button,Modal,Notice} from './ui';
import type {RecordItem} from '../../engine/contracts.mjs';

export function ScraperImageDownload({record,busy,run,onCreated}:{record:RecordItem;busy:boolean;run:(input:Record<string,unknown>)=>Promise<boolean>;onCreated:()=>void}){
 const assets=record.assets.filter(asset=>asset.url.startsWith('https:')),[selection,setSelection]=useState<{revision:number;ids:string[]}|null>(null),[page,setPage]=useState(1);
 const groups=[['original','原始封面'],['thumbnail','来源缩略图'],['cover','封面'],['poster','海报'],['backdrop','背景图'],['gallery','剧照'],['actor','演员图片']] as const;
 const groupOf=(asset:RecordItem['assets'][number])=>asset.variant??asset.role;
 const chosen=assets.filter(asset=>selection?.ids.includes(asset.id)),requests=new Set(chosen.map(asset=>asset.url)).size;
 return <><Button disabled={busy||!assets.length} onClick={()=>{setPage(1);setSelection({revision:record.revision,ids:assets.filter(asset=>asset.role==='poster'||asset.role==='cover'&&(asset.variant!=='thumbnail'||!assets.some(item=>item.variant==='original'&&item.role==='cover'))).map(asset=>asset.id)});}}><Download size={16}/>下载来源图片</Button>{selection&&<Modal title="选择下载图片" onClose={()=>setSelection(null)}>
  <div className="actions"><Button disabled={busy} onClick={()=>setSelection({...selection,ids:assets.map(asset=>asset.id)})}>全选</Button><Button disabled={busy} onClick={()=>setSelection({...selection,ids:[]})}>清空选择</Button></div>
  <div className="actions">{groups.map(([key,label])=>{const items=assets.filter(asset=>groupOf(asset)===key);return items.length>0&&<label className="checkbox-line" key={key}><input aria-label={`下载类别 ${label}`} type="checkbox" disabled={busy} checked={items.every(asset=>selection.ids.includes(asset.id))} onChange={event=>setSelection({...selection,ids:event.target.checked?[...new Set([...selection.ids,...items.map(asset=>asset.id)])]:selection.ids.filter(id=>!items.some(asset=>asset.id===id))})}/>{label} {items.filter(asset=>selection.ids.includes(asset.id)).length}/{items.length}</label>;})}</div>
  <p>已选 {chosen.length} 张 · {requests} 个下载地址</p>
  <ul className="scraper-image-results">{assets.slice((page-1)*24,page*24).map((asset,index)=><li key={asset.id}><label className="checkbox-line"><input aria-label={`选择下载图片 ${(page-1)*24+index+1}`} type="checkbox" disabled={busy} checked={selection.ids.includes(asset.id)} onChange={event=>setSelection({...selection,ids:event.target.checked?[...selection.ids,asset.id]:selection.ids.filter(id=>id!==asset.id)})}/>{(page-1)*24+index+1}. {groups.find(([key])=>key===groupOf(asset))?.[1]??'图片'}</label></li>)}</ul>
  {assets.length>24&&<div className="pagination"><Button disabled={page===1} onClick={()=>setPage(value=>value-1)}>上一页</Button><span>{page} / {Math.ceil(assets.length/24)}</span><Button disabled={page*24>=assets.length} onClick={()=>setPage(value=>value+1)}>下一页</Button></div>}
  {selection.revision!==record.revision&&<Notice tone="error">资料已更新，请关闭后重新选择图片。</Notice>}
  <Button className="primary" disabled={busy||!chosen.length||selection.revision!==record.revision} onClick={()=>void run({op:'images',id:record.id,revision:selection.revision,assetIds:selection.ids}).then(success=>{if(success){setSelection(null);onCreated();}})}>创建图片任务（{chosen.length}）</Button>
 </Modal>}</>;
}
