import {useEffect,useState} from 'react';
import {UserRound} from 'lucide-react';
import {loadLivePortrait} from '../services/LiveCatalog';

export function ActorAvatar({name,portrait,alt,privateImage=false,large=false}:{name:string;portrait?:string;alt?:string;privateImage?:boolean;large?:boolean}){
 const needsLive=Boolean(portrait&&portrait.startsWith('/actor-portraits/'));
 const [src,setSrc]=useState<string>(needsLive?'':(portrait||''));

 useEffect(()=>{
  if(!portrait){setSrc('');return;}
  if(!portrait.startsWith('/actor-portraits/')){setSrc(portrait);return;}
  const controller=new AbortController();
  void loadLivePortrait(portrait,controller.signal).then(dataUrl=>{
   if(!controller.signal.aborted&&dataUrl)setSrc(dataUrl);
  }).catch(()=>{});
  return ()=>controller.abort();
 },[portrait]);

 if(src){
  return <img src={src} alt={alt??name} className={privateImage?'private-image':undefined}/>;
 }
 const initial=name.trim().slice(0,1).toUpperCase();
 return <span className={`actor-placeholder actor-initial ${large?'is-large':''}`}>{initial||<UserRound size={large?30:22}/>}</span>;
}
