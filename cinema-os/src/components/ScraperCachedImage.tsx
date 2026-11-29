import {useEffect,useState} from 'react';
import type {RecordItem} from '../../engine/contracts.mjs';
export function CachedImage({record,assetId,onOpen,className}:{record:RecordItem;assetId:string;onOpen?:()=>void;className?:string}){
 const [image,setImage]=useState('');
 useEffect(()=>{let active=true;setImage('');void window.cinemaScraper!.command({op:'image',id:record.id,assetId,optional:true}).then(value=>{if(active)setImage((value as {dataUrl:string}).dataUrl);}).catch(()=>{});return()=>{active=false;};},[record.id,record.revision,assetId]);
 return image?(onOpen?<button type="button" className="gallery-item" aria-label="查看大图" onClick={onOpen}><img className={className} src={image} alt="独立缓存图片" loading="lazy"/></button>:<img className={className} src={image} alt="独立缓存图片" loading="lazy"/>):<span className="scraper-image-placeholder">尚未缓存</span>;
}
