export type PrivacyScope='all'|'jav';

export function isMediaPrivate(privacy:boolean,mediaType:string|undefined,scope:PrivacyScope='all'):boolean{
 if(!privacy)return false;
 return scope==='all'||mediaType==='jav';
}

export function isActorPrivate(privacy:boolean,category:string|undefined,scope:PrivacyScope='all'):boolean{
 if(!privacy)return false;
 return scope==='all'||category==='jav';
}
