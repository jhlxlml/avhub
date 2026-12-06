import {existsSync,readFileSync,renameSync,statSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import type {Transport} from './providers.mjs';

const GFRIENDS_INDEX_URL='https://raw.githubusercontent.com/gfriends/gfriends/master/Filetree.json';
const GFRIENDS_CONTENT_BASE='https://raw.githubusercontent.com/gfriends/gfriends/master/Content';
const INDEX_TTL_MS=24*60*60*1000;

type GfriendsIndex=Map<string,string>;

let memoryIndex:{expiresAt:number;map:GfriendsIndex}|null=null;

function parseFiletree(raw:unknown):GfriendsIndex{
 const map:GfriendsIndex=new Map();
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return map;
 const content=(raw as {Content?:unknown}).Content;
 if(!content||typeof content!=='object'||Array.isArray(content))return map;
 for(const [company,entries] of Object.entries(content as Record<string,unknown>)){
  if(!entries||typeof entries!=='object'||Array.isArray(entries))continue;
  const encodedCompany=encodeURIComponent(company);
  for(const [key,val] of Object.entries(entries as Record<string,unknown>)){
   if(typeof val!=='string'||!val.trim())continue;
   const stem=key.replace(/\.(?:jpg|jpeg|png|webp)$/i,'').trim().toLowerCase();
   if(!stem||map.has(stem))continue;
   const [relPath,query]=val.split('?');
   const encodedPath=relPath.split('/').map(seg=>encodeURIComponent(seg)).join('/');
   const fullUrl=`${GFRIENDS_CONTENT_BASE}/${encodedCompany}/${encodedPath}${query?`?${query}`:''}`;
   map.set(stem,fullUrl);
  }
 }
 return map;
}

export function isGfriendsImageUrl(url:URL):boolean{
 return url.protocol==='https:'&&url.hostname==='raw.githubusercontent.com'&&url.pathname.startsWith('/gfriends/gfriends/master/Content/')&&!url.pathname.includes('..');
}

export async function findGfriendsPortrait(names:readonly string[],cacheDir:string,signal:AbortSignal,request:Transport):Promise<string>{
 const cleanNames=names.map(n=>n.trim().toLowerCase()).filter(Boolean);
 if(!cleanNames.length)return '';
 const now=Date.now();
 if(!memoryIndex||memoryIndex.expiresAt<now){
  const cacheFile=path.join(cacheDir,'gfriends-filetree.json');
  let parsed:unknown=null;
  if(existsSync(cacheFile)){
   try{
    const st=statSync(cacheFile);
    if(now-st.mtimeMs<INDEX_TTL_MS){
     parsed=JSON.parse(readFileSync(cacheFile,'utf8'));
    }
   }catch{}
  }
  if(!parsed){
   const res=await request(new URL(GFRIENDS_INDEX_URL),{method:'GET',redirect:'follow',headers:{Accept:'application/json'},signal},24*1024*1024);
   if(res.status!==200)throw new Error(`Gfriends 索引获取失败（HTTP ${res.status}）`);
   const text=Buffer.from(res.bytes).toString('utf8');
   parsed=JSON.parse(text);
   try{
    const tmp=path.join(cacheDir,`.gfriends-${randomUUID()}.tmp`);
    writeFileSync(tmp,text,'utf8');
    renameSync(tmp,cacheFile);
   }catch{}
  }
  const map=parseFiletree(parsed);
  if(!map.size)throw new Error('Gfriends 索引为空或格式已变化');
  memoryIndex={expiresAt:now+INDEX_TTL_MS,map};
 }
 for(const name of cleanNames){
  const hit=memoryIndex.map.get(name);
  if(hit)return hit;
  const compact=name.replace(/\s+/g,'');
  if(compact!==name){
   const hitCompact=memoryIndex.map.get(compact);
   if(hitCompact)return hitCompact;
  }
 }
 return '';
}
