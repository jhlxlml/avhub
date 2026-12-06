import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync,statfsSync,lstatSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {transport,type Transport} from './providers.mjs';
import {isJavImageHost} from './jav-web.mjs';
import {isGfriendsImageUrl} from './gfriends.mjs';
import {airavImageHosts} from './mdcz-airav.mjs';

type Entry={url:string;file:string;sha256:string;bytes:number;mime:string;updatedAt:number;usedAt:number;etag:string};
export class AssetCache{
 private entries:Entry[]=[];
 private readers=new Set<string>();
 readonly limit=512*1024*1024;
 private directory:string;
 constructor(private root:string,private request:Transport=transport){
  this.directory=path.join(root,'images');mkdirSync(this.directory,{recursive:true});
  if(lstatSync(this.directory).isSymbolicLink())throw new Error('图片缓存不能是链接目录');
  const index=path.join(root,'images.json');
  if(existsSync(index)){
   const parsed=JSON.parse(readFileSync(index,'utf8')) as {owner?:string;entries?:Entry[]};
   if(parsed.owner!=='avhub-cinema-scraper-v1'||!Array.isArray(parsed.entries)||parsed.entries.some(entry=>!entry||typeof entry.file!=='string'||!/^[a-f0-9]{64}\.(jpg|png|webp)$/.test(entry.file)||typeof entry.url!=='string'||!Number.isFinite(entry.bytes)||entry.bytes<0))throw new Error('图片缓存索引无效，拒绝清理');
   this.entries=parsed.entries.filter(entry=>existsSync(path.join(this.directory,entry.file)));
  }
  // A crash may leave a completed blob before its index commit. Remove only
  // our generated orphan names, never arbitrary files or links in the directory.
  const retained=new Set(this.entries.map(entry=>entry.file));
  readdirSync(this.directory).filter(file=>!retained.has(file)&&(/^[a-f0-9]{64}\.(jpg|png|webp)$/.test(file)||/^[a-f0-9-]{36}\.tmp$/.test(file))).forEach(file=>{const target=path.join(this.directory,file);if(lstatSync(target).isFile()&&!lstatSync(target).isSymbolicLink())unlinkSync(target);});
 }
 private save(){const target=path.join(this.root,'images.json'),temp=`${target}.${randomUUID()}.tmp`;writeFileSync(temp,JSON.stringify({owner:'avhub-cinema-scraper-v1',entries:this.entries}),{mode:0o600});renameSync(temp,target);}
 stats(){return {bytes:[...new Map(this.entries.map(entry=>[entry.file,entry.bytes])).values()].reduce((total,size)=>total+size,0),limit:this.limit,entries:this.entries.length};}
 has(url:string){return this.entries.some(entry=>entry.url===url&&existsSync(path.join(this.directory,entry.file)));}
 read(url:string){
  const entry=this.entries.find(entry=>entry.url===url);if(!entry)throw new Error('图片尚未下载到独立缓存');
  const file=path.join(this.directory,entry.file);this.readers.add(entry.file);
  try{
   const info=lstatSync(file);if(info.isSymbolicLink()||!info.isFile()||info.size>12*1024*1024)throw new Error('缓存文件类型或大小无效');
   const bytes=readFileSync(file);if(createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('图片缓存校验失败，请重新下载');
   entry.usedAt=Date.now();return `data:${entry.mime};base64,${bytes.toString('base64')}`;
  }finally{this.readers.delete(entry.file);}
 }
 clear(){
  const keep=this.entries.filter(entry=>this.readers.has(entry.file));
  this.entries.filter(entry=>!this.readers.has(entry.file)).forEach(entry=>{const file=path.join(this.directory,entry.file);if(existsSync(file)){if(lstatSync(file).isSymbolicLink())throw new Error('缓存文件归属异常，拒绝删除');unlinkSync(file);}});
  this.entries=keep;this.save();return this.stats();
 }
 async download(source:string,signal:AbortSignal){
  if(/^local-image:[a-f0-9]{64}$/.test(source)){if(!this.has(source))throw new Error('本地图片副本已清理，请重新选择源图片');this.read(source);return;}
  const url=new URL(source);
  if(url.protocol!=='https:'||url.port||url.username||url.password||!(url.hostname==='image.tmdb.org'||isJavImageHost(url.hostname)||isGfriendsImageUrl(url)||airavImageHosts.includes(url.hostname)||url.hostname.endsWith('.airav.io')||url.hostname.endsWith('.airav.wiki')))throw new Error('图片来源不在允许名单中');
  const existing=this.entries.find(entry=>entry.url===url.href);
  if(existing&&Date.now()-existing.updatedAt<7*86400000&&this.has(source)){this.read(source);return;}
  const response=await this.request(url,{method:'GET',redirect:'follow',signal,headers:{...(existing?.etag?{'If-None-Match':existing.etag}:{}),...(['pics.javbus.com','www.javbus.com'].includes(url.hostname)?{Referer:'https://www.javbus.com/'}:{})}},12*1024*1024);
  if(signal.aborted)throw new Error('图片任务已取消');
  if(response.status===304&&existing){this.read(source);existing.updatedAt=Date.now();this.save();return;}
  if(response.status!==200)throw new Error(`图片请求失败（HTTP ${response.status}）`);
  this.store(url.href,Buffer.from(response.bytes),response.headers.get('etag')??'');
 }
 private store(source:string,bytes:Buffer,etag:string){
  if(bytes.length===0||bytes.length>12*1024*1024)throw new Error('图片需要 1 字节至 12 MiB');
  const existing=this.entries.find(entry=>entry.url===source);
  const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpeg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255,webp=bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
  const extension=png?'png':jpeg?'jpg':webp?'webp':null;if(!extension)throw new Error('图片内容不是受支持的 PNG、JPEG 或 WebP');
  const storage=statfsSync(this.root);if(storage.bavail*storage.bsize<256*1024*1024+bytes.length)throw new Error('剩余空间不足，已停止写入图片缓存');
  const digest=createHash('sha256').update(bytes).digest('hex'),file=`${digest}.${extension}`,destination=path.join(this.directory,file);
  // Evict only owned, inactive cache files. Sources are never copied or removed.
  const evict=this.entries.toSorted((a,b)=>a.usedAt-b.usedAt);
  while(this.stats().bytes+(this.entries.some(entry=>entry.file===file)?0:bytes.length)>this.limit){const entry=evict.shift();if(!entry)throw new Error('缓存容量不足');if(this.readers.has(entry.file))continue;const target=path.join(this.directory,entry.file);if(existsSync(target)){if(lstatSync(target).isSymbolicLink())throw new Error('缓存归属异常');unlinkSync(target);}this.entries=this.entries.filter(item=>item.file!==entry.file);}
  if(!existsSync(destination)){const temp=path.join(this.directory,`${randomUUID()}.tmp`);writeFileSync(temp,bytes,{mode:0o600});renameSync(temp,destination);}
  const entry:Entry={url:source,file,sha256:digest,bytes:bytes.length,mime:`image/${extension==='jpg'?'jpeg':extension}`,updatedAt:Date.now(),usedAt:Date.now(),etag};
  this.entries=[...this.entries.filter(item=>item.url!==source),entry];this.save();
  if(existing&&existing.file!==file&&!this.entries.some(entry=>entry.file===existing.file)&&!this.readers.has(existing.file)){
   const obsolete=path.join(this.directory,existing.file);if(existsSync(obsolete)){if(lstatSync(obsolete).isSymbolicLink())throw new Error('失效缓存归属异常');unlinkSync(obsolete);}
  }
 }
 importImage(bytes:Buffer){
  const source='local-image:'+createHash('sha256').update(bytes).digest('hex');
  if(this.has(source)){this.read(source);return source;}
  this.store(source,bytes,'');return source;
 }
}
