import {useState} from 'react';
// Storage values are validated once here; only scalar preview preferences persist.
export function usePreference<T extends string|boolean|number>(key:string,initial:T){
 const [value,setValue]=useState<T>(()=>{const raw=localStorage.getItem(`cinema-os-v2:${key}`);if(raw===null)return initial;if(typeof initial==='boolean')return (raw==='true') as T;if(typeof initial==='number')return (Number.isFinite(Number(raw))?Number(raw):initial) as T;return raw as T;});
 return [value,(next:T)=>{setValue(next);localStorage.setItem(`cinema-os-v2:${key}`,String(next));}] as const;
}
