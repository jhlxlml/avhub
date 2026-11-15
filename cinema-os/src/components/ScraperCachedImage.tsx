import {useEffect,useState} from 'react';
import type {RecordItem} from '../../engine/contracts.mjs';
export function CachedImage({record,assetId}:{record:RecordItem;assetId:string}){
 const [image,setImage]=useState('');
 useEffect(()=>{let active=true;setImage('');void window.cinemaScraper!.command({op:'image',id:record.id,assetId}).then(value=>{if(active)setImage((value as {dataUrl:string}).dataUrl);}).catch(()=>{});return()=>{active=false;};},[record.id,record.revision,assetId]);
 return image?<img src={image} alt="独立缓存图片" loading="lazy"/>:<span className="scraper-image-placeholder">尚未缓存</span>;
}
