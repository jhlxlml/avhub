import {useEffect,useState} from 'react';
import {Cloud,Folder,Globe,Heart,Info,Play,Plus,RefreshCw,Search,Subtitles,Trash2,Upload} from 'lucide-react';
import {Badge,Button,Empty,Modal} from './ui';
import {addLiveRemoteStream,browseLiveWebDavVideos,deleteLiveRemoteStream,formatBytes,importLiveRemoteM3u,listLiveRemoteStreams,playLiveRemoteStream,updateLiveRemoteStream,type LiveRemoteStream} from '../services/LiveCatalog';

export function RemoteStreamsModal({
 onClose,
 notify,
}:{
 onClose:()=>void;
 notify:(msg:string)=>void;
}){
 const [tab,setTab]=useState<'streams'|'webdav'>('streams');
 const [items,setItems]=useState<LiveRemoteStream[]>([]);
 const [loading,setLoading]=useState(true);
 const [title,setTitle]=useState('');
 const [url,setUrl]=useState('');
 const [note,setNote]=useState('');
 const [filterQ,setFilterQ]=useState('');
 const [busy,setBusy]=useState(false);

 const [davUrl,setDavUrl]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:remote-dav-url')||localStorage.getItem('cinema-os-v2:webdav-url')||'';}catch{return '';}});
 const [davUser,setDavUser]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:remote-dav-user')||localStorage.getItem('cinema-os-v2:webdav-user')||'';}catch{return '';}});
 const [davPass,setDavPass]=useState(()=>{try{return localStorage.getItem('cinema-os-v2:remote-dav-pass')||localStorage.getItem('cinema-os-v2:webdav-pass')||'';}catch{return '';}});
 const [davHistory,setDavHistory]=useState<string[]>([]);
 const [davFolders,setDavFolders]=useState<{name:string;url:string}[]>([]);
 const [davVideos,setDavVideos]=useState<{name:string;url:string;size:number;ext:string}[]>([]);
 const [davBusy,setDavBusy]=useState(false);
 const [davErr,setDavErr]=useState('');

 const refresh=async()=>{
  setLoading(true);
  try{setItems(await listLiveRemoteStreams());}
  catch{setItems([]);}
  finally{setLoading(false);}
 };

 useEffect(()=>{void refresh();},[]);

 const browseDir=async(targetUrl?:string,pushHistory=false)=>{
  const nextUrl=(targetUrl??davUrl).trim();
  if(!nextUrl)return;
  setDavBusy(true);setDavErr('');
  try{
   if(pushHistory&&davUrl.trim()&&davUrl.trim()!==nextUrl)setDavHistory(prev=>[...prev,davUrl.trim()]);
   const res=await browseLiveWebDavVideos(nextUrl,davUser.trim(),davPass);
   setDavUrl(res.url);
   try{localStorage.setItem('cinema-os-v2:remote-dav-url',res.url);localStorage.setItem('cinema-os-v2:remote-dav-user',davUser.trim());localStorage.setItem('cinema-os-v2:remote-dav-pass',davPass);}catch{}
   setDavFolders(res.folders);
   setDavVideos(res.videos);
  }catch(err){
   setDavErr(err instanceof Error?err.message:'浏览远程目录失败');
  }finally{setDavBusy(false);}
 };

 return <Modal wide title="远程媒体源 & 直链影院（MPV 原画流式直播）" onClose={onClose}>
  <div className="hub-modal">
   <div className="hub-segmented" role="tablist">
    <button type="button" role="tab" aria-selected={tab==='streams'} className={`hub-seg-btn ${tab==='streams'?'is-active':''}`} onClick={()=>setTab('streams')}><Globe size={14}/>我的直链影院 ({items.length})</button>
    <button type="button" role="tab" aria-selected={tab==='webdav'} className={`hub-seg-btn ${tab==='webdav'?'is-active':''}`} onClick={()=>setTab('webdav')}><Cloud size={14}/>WebDAV / Alist 网盘浏览</button>
   </div>

   {tab==='streams'&&<>
    <div className="hub-banner">
     <Info size={15} style={{flexShrink:0}}/>
     <span>添加 HTTP(S) / M3U8 / Alist / WebDAV 视频直链或批量导入 <code>.m3u</code> 播单，免下载拉起独立 MPV 原画流式播放，自动断点续播并支持挂载本地外挂字幕。</span>
    </div>
    <form className="hub-form-bar" onSubmit={async e=>{
     e.preventDefault();
     const u=url.trim();
     if(!u||busy)return;
     const t=title.trim()||u.split('/').pop()?.split('?')[0]||'远程视频流';
     setBusy(true);
     try{
      await addLiveRemoteStream({title:t,url:u,note:note.trim()});
      setTitle('');setUrl('');setNote('');
      await refresh();
      notify(`已添加远程流「${t}」`);
     }catch(err){notify(err instanceof Error?err.message:'添加远程流失败');}
     finally{setBusy(false);}
    }}>
     <input aria-label="直链名称" placeholder="片名 / 名称（可选）" value={title} onChange={e=>setTitle(e.target.value)} style={{flex:1,minWidth:130}}/>
     <input aria-label="视频直链 URL" placeholder="https://... (.mp4 / .mkv / .m3u8)" value={url} onChange={e=>setUrl(e.target.value)} style={{flex:2,minWidth:200}}/>
     <input aria-label="备注" placeholder="分组 / 备注" value={note} onChange={e=>setNote(e.target.value)} style={{flex:1,minWidth:100}}/>
     <Button className="primary" type="submit" disabled={busy||!url.trim()}><Plus size={14}/>添加</Button>
     <label className="button" style={{cursor:busy?'wait':'pointer'}}>
      <Upload size={14}/>导入 M3U
      <input type="file" accept=".m3u,.m3u8,text/plain" hidden disabled={busy} onChange={e=>{
       const file=e.target.files?.[0];e.target.value='';
       if(!file)return;
       if(file.size>1_900_000){notify('M3U 播单文件不能超过 1.9 MB');return;}
       const reader=new FileReader();
       reader.onload=async()=>{
        setBusy(true);
        try{
         const res=await importLiveRemoteM3u(String(reader.result||''));
         await refresh();
         notify(`M3U 导入完成：新增 ${Number(res.added??0)} 条，跳过重复 ${Number(res.skipped??0)} 条。`);
        }catch(err){notify(err instanceof Error?err.message:'导入 M3U 播单失败');}
        finally{setBusy(false);}
       };
       reader.readAsText(file,'utf-8');
      }}/>
     </label>
    </form>
    {items.length>4&&<div className="inline-search-box" style={{width:'100%'}}>
     <Search size={14}/>
     <input aria-label="筛选远程直链" placeholder="按名称、分组或地址筛选…" value={filterQ} onChange={e=>setFilterQ(e.target.value)}/>
    </div>}
    {loading?<div className="skeleton"/>:!items.length?<Empty title="暂无远程直链视频">可在上方粘贴视频直链、导入 .m3u 播单，或切到「WebDAV / Alist 网盘浏览」浏览网盘与 NAS 目录。</Empty>:<div className="hub-list">
     {items.filter(it=>!filterQ.trim()||`${it.title} ${it.note} ${it.url}`.toLowerCase().includes(filterQ.trim().toLowerCase())).map(it=><div key={it.id} className="hub-row">
      <div className="hub-row-main">
       <div className="hub-row-head">
        <Badge tone="green">{it.source_type.toUpperCase()}</Badge>
        {it.has_auth&&<Badge tone="amber">已鉴权</Badge>}
        <strong className="hub-row-title">{it.title}</strong>
       </div>
       <div className="hub-row-sub" title={it.url}>{it.note?`${it.note} · `:''}{it.url}</div>
      </div>
      <div className="actions" style={{flexShrink:0}}>
       <Button className="primary" onClick={async()=>{
        try{await playLiveRemoteStream(it.id,false);notify(`已启动 MPV 原画流式播放：${it.title}`);}
        catch(err){notify(err instanceof Error?err.message:'启动远程流播放失败');}
       }}><Play size={13} fill="currentColor"/>原画直播</Button>
       <Button title="挂载本地外挂字幕并原画播放" onClick={async()=>{
        try{const res=await playLiveRemoteStream(it.id,true);if(!res.cancelled)notify(`已挂载外挂字幕并启动播放：${it.title}`);}
        catch(err){notify(err instanceof Error?err.message:'带字幕启动播放失败');}
       }}><Subtitles size={14}/></Button>
       <Button className="remote-fav-btn" aria-label={it.favorite?'取消收藏':'收藏'} aria-pressed={it.favorite} title={it.favorite?'取消收藏':'收藏'} onClick={async()=>{try{await updateLiveRemoteStream(it.id,{favorite:!it.favorite});await refresh();}catch{}}}><Heart size={14} fill={it.favorite?'currentColor':'none'}/></Button>
       <Button className="danger" title="删除" onClick={async()=>{try{await deleteLiveRemoteStream(it.id);setItems(prev=>prev.filter(x=>x.id!==it.id));}catch{}}}><Trash2 size={14}/></Button>
      </div>
     </div>)}
    </div>}
   </>}

   {tab==='webdav'&&<>
    <form className="hub-form-grid" onSubmit={e=>{e.preventDefault();void browseDir();}}>
     <input aria-label="WebDAV / Alist 目录地址" placeholder="如 http://192.168.1.10:5244/dav/Movies" value={davUrl} onChange={e=>setDavUrl(e.target.value)}/>
     <input aria-label="用户名" placeholder="用户名（可选）" value={davUser} onChange={e=>setDavUser(e.target.value)}/>
     <input aria-label="密码" type="password" placeholder="密码（可选）" value={davPass} onChange={e=>setDavPass(e.target.value)}/>
     <Button className="primary" type="submit" disabled={davBusy||!davUrl.trim()}><RefreshCw size={14} className={davBusy?'icon-spin':''}/>{davBusy?'读取中…':'浏览目录'}</Button>
    </form>
    {davHistory.length>0&&<div><Button onClick={()=>{const prev=davHistory[davHistory.length-1];setDavHistory(h=>h.slice(0,-1));void browseDir(prev,false);}}>← 返回上级目录</Button></div>}
    {davErr&&<div className="hub-banner is-error">{davErr}</div>}
    {!davFolders.length&&!davVideos.length?<Empty title="输入 Alist / 群晖 / 坚果云 WebDAV 目录地址">支持逐层浏览远程文件夹，一键把网盘原盘导入直链影院或直接 MPV 原画播放。</Empty>:<div className="hub-list">
     {davFolders.map(f=><button key={f.url} type="button" className="hub-row hub-row-btn" onClick={()=>void browseDir(f.url,true)}>
      <div className="hub-row-head"><Folder size={16}/><strong className="hub-row-title">{f.name}</strong></div>
     </button>)}
     {davVideos.map(v=><div key={v.url} className="hub-row">
      <div className="hub-row-main">
       <div className="hub-row-head"><Badge>{v.ext}</Badge><strong className="hub-row-title">{v.name}</strong></div>
       {v.size>0&&<div className="hub-row-sub">{formatBytes(v.size)}</div>}
      </div>
      <div className="actions" style={{flexShrink:0}}>
       <Button className="primary" onClick={async()=>{
        try{
         const saved=await addLiveRemoteStream({title:v.name.replace(/\.[^.]+$/,''),url:v.url,source_type:'webdav',username:davUser.trim(),password:davPass});
         await refresh();
         if(typeof saved.id==='number')await playLiveRemoteStream(saved.id);
         notify(`已开始 MPV 原画流式播放：${v.name}`);
        }catch(err){notify(err instanceof Error?err.message:'启动网盘播放失败');}
       }}><Play size={13} fill="currentColor"/>原画播放</Button>
       <Button onClick={async()=>{
        try{
         await addLiveRemoteStream({title:v.name.replace(/\.[^.]+$/,''),url:v.url,source_type:'webdav',username:davUser.trim(),password:davPass});
         await refresh();
         notify(`已收藏到直链影院：${v.name}`);
        }catch(err){notify(err instanceof Error?err.message:'导入失败');}
       }}><Plus size={13}/>收藏</Button>
      </div>
     </div>)}
    </div>}
   </>}
  </div>
 </Modal>;
}
