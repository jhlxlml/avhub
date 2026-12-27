import {useEffect,useState} from 'react';
import {Download,ImagePlus,Sparkles} from 'lucide-react';
import {Button,Modal} from './ui';
import {renderFilmCardPoster,type FilmCardTheme} from '../lib/filmCardPoster';
import {uploadLiveGalleryImage} from '../services/LiveCatalog';
import type {Media} from '../types/catalog';

export function FilmCardModal({
 media,
 coverSrc,
 onGallerySaved,
 onClose,
}:{
 media:Media;
 coverSrc:string;
 onGallerySaved?:()=>void;
 onClose:()=>void;
}){
 const [theme,setTheme]=useState<FilmCardTheme>('dark');
 const [quote,setQuote]=useState(()=>(media.nativeData?.userNote||media.overview||'').trim().slice(0,420));
 const [previewUrl,setPreviewUrl]=useState('');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');

 useEffect(()=>{
  let alive=true;
  const timer=window.setTimeout(()=>{
   void renderFilmCardPoster(media,{theme,coverSrc,quote}).then(url=>{
    if(alive)setPreviewUrl(url);
   }).catch(()=>{});
  },120);
  return ()=>{alive=false;window.clearTimeout(timer);};
 },[media,theme,coverSrc,quote]);

 const downloadPng=()=>{
  if(!previewUrl)return;
  const a=document.createElement('a');
  const safe=(media.title||'film-card').replace(/[\\/:*?"<>|]+/g,'_').slice(0,48);
  a.href=previewUrl;
  a.download=`${safe}-film-card.png`;
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  setNotice('已导出高清影评海报卡 (.png)');
 };

 const saveToGallery=async()=>{
  const mediaId=media.nativeData?.mediaId;
  if(!mediaId||!previewUrl||busy)return;
  setBusy(true);setNotice('');
  try{
   const res=await uploadLiveGalleryImage(mediaId,previewUrl);
   if(res&&res.ok){
    setNotice('已将影评海报卡存入本片「影像画廊」');
    onGallerySaved?.();
   }else setNotice('存入画廊失败');
  }catch(e){
   setNotice(e instanceof Error?e.message:'存入画廊失败');
  }finally{
   setBusy(false);
  }
 };

 return <Modal wide title="电影级影评分享卡 · 本地生成" onClose={onClose}>
  <div className="hub-modal" style={{display:'grid',gridTemplateColumns:'minmax(240px,320px) 1fr',gap:16,alignItems:'start'}}>
   <div style={{display:'flex',flexDirection:'column',gap:10}}>
    <div style={{borderRadius:14,overflow:'hidden',border:'1px solid var(--border)',background:'var(--bg)',aspectRatio:'900 / 1360',display:'flex',alignItems:'center',justifyContent:'center'}}>
     {previewUrl?<img src={previewUrl} alt="影评分享卡预览" style={{width:'100%',height:'100%',objectFit:'contain',display:'block'}}/>:<span className="muted-inline">正在渲染海报…</span>}
    </div>
   </div>
   <div style={{display:'flex',flexDirection:'column',gap:12}}>
    <div className="hub-banner">
     <Sparkles size={15}/>
     <span>纯本地 Canvas 离线生成 900×1360 高清杂志风影评卡，零网络上传，可自定义摘录文案与胶片/纸感风格。</span>
    </div>
    <div className="hub-segmented" role="group" aria-label="影评卡主题风格">
     <button type="button" className={`hub-seg-btn ${theme==='dark'?'is-active':''}`} onClick={()=>setTheme('dark')}>暗夜胶片</button>
     <button type="button" className={`hub-seg-btn ${theme==='light'?'is-active':''}`} onClick={()=>setTheme('light')}>温暖纸感</button>
    </div>
    <label style={{display:'flex',flexDirection:'column',gap:6,fontSize:12.5}}>
     <span style={{color:'var(--muted)'}}>精选摘录 / 观影寄语（默认读取你的观影笔记或简介）</span>
     <textarea rows={7} maxLength={500} value={quote} onChange={e=>setQuote(e.target.value)} placeholder="写下你对这部作品的一句话短评或观影摘录…" style={{width:'100%',padding:'10px 12px',borderRadius:10,border:'1px solid var(--border)',background:'color-mix(in srgb,var(--bg) 50%,var(--surface))',color:'var(--text)',fontSize:13,lineHeight:1.55,resize:'vertical'}}/>
    </label>
    {notice&&<div className="hub-row-sub" style={{color:'var(--accent)',marginTop:0}}>{notice}</div>}
    <div className="actions" style={{marginTop:4}}>
     <Button className="primary" disabled={!previewUrl} onClick={downloadPng}><Download size={14}/>导出高清 PNG</Button>
     {media.nativeData?.mediaId&&<Button disabled={!previewUrl||busy} onClick={()=>void saveToGallery()}><ImagePlus size={14}/>{busy?'保存中…':'存入作品画廊'}</Button>}
    </div>
   </div>
  </div>
 </Modal>;
}
