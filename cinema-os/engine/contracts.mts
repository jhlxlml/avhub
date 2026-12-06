export type Json=string|number|boolean|null|Json[]|{[key:string]:Json};
export type MediaKind='movie'|'series'|'anime'|'documentary'|'jav'|'other';
export type ProviderId='tmdb'|'dmm'|'local'|'javbus'|'javdb'|'avbase'|'mgstage'|'fc2'|'airav';
export type SearchProvider=ProviderId|'auto';
export type ActorPortraitSource='auto'|'gfriends'|'avbase'|'javbus'|'tmdb';
export type MirrorHosts={javdb?:string;javbus?:string};
export type ScraperPreferences={javPriority:ProviderId[];mode:'first'|'all';actorPortraitSource?:ActorPortraitSource;mirrors?:MirrorHosts};
export const defaultScraperPreferences:ScraperPreferences={javPriority:['avbase','airav','mgstage','javbus','javdb','dmm'],mode:'first',actorPortraitSource:'auto',mirrors:{}};
export type SourceAttempt={provider:ProviderId;state:'candidates'|'empty'|'failed';count:number;reason:string};
export type NetworkSettings={mode:'direct'|'system'|'custom';proxy:string;userAgent?:string};
export type Asset={id:string;role:'poster'|'cover'|'backdrop'|'gallery'|'actor';url:string;variant?:'original'|'thumbnail'};
export type NumberCheck={query:string;requestedNumber:string;searchNumber:string;detailNumber:string|null;status:'same'|'different'|'unknown'};
export type Candidate={id:string;provider:ProviderId;externalId:string;mediaType:MediaKind;identity:string;fields:Record<string,Json>;raw:Json;assets:Asset[];hydrated:boolean;numberCheck?:NumberCheck;fieldOrigins?:Record<string,string>};
export type Source={provider:ProviderId;externalId:string;at:string;fields:Record<string,Json>;raw:Json;numberCheck?:NumberCheck;numberDifferenceConfirmed?:boolean;fieldOrigins?:Record<string,string>};
export type RecordItem={id:string;mediaType:MediaKind;identity:string;revision:number;fields:Record<string,Json>;manualEdits:Record<string,Json>;fieldSources:Record<string,string>;sources:Source[];assets:Asset[];manualAssets?:Asset[];updatedAt:string};
export type ImageResult={url:string;state:'pending'|'complete'|'failed';reason:string};
export type Task={id:string;kind:'search'|'images';provider:SearchProvider;query:string;mediaType:MediaKind;state:'queued'|'searching'|'downloading'|'needs-confirmation'|'complete'|'partial'|'failed'|'paused'|'cancelled';progress:number;reason:string;logs:string[];candidates:Candidate[];sourceAttempts?:SourceAttempt[];imageResults?:ImageResult[];imageAssetIds?:string[];recordId?:string;recordRevision?:number;createdAt:string;updatedAt:string};
export type Store={owner:'avhub-cinema-scraper-v1';version:1;records:RecordItem[];tasks:Task[];preferences?:ScraperPreferences};
export type Credentials={tmdbToken:string;dmmApiId:string;dmmAffiliateId:string;javdbCookie?:string;javbusCookie?:string};
export type ProviderStatus={id:string;label:string;status:'configured'|'credentials-required'|'local'|'not-implemented'|'public-page';description:string};
export type Snapshot={storageError:string;records:RecordItem[];tasks:Task[];providers:ProviderStatus[];preferences:ScraperPreferences;network?:NetworkSettings;cache:{bytes:number;limit:number;entries:number};credentialStorage:'encrypted'|'session'|'empty';cookieConfigured?:{javdb:boolean;javbus:boolean}};

export function object(value:unknown){if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('需要对象格式的数据');return value as Record<string,unknown>;}
export function string(value:unknown,max=1000){if(typeof value!=='string'||value.length>max)throw new Error('文本格式或长度不正确');return value.trim();}
export function list(value:unknown,max=500){if(!Array.isArray(value)||value.length>max)throw new Error('列表格式或数量不正确');return value as unknown[];}
export function kind(value:unknown):MediaKind{if(!['movie','series','anime','documentary','jav','other'].includes(String(value)))throw new Error('不支持的媒体类型');return value as MediaKind;}
export function provider(value:unknown):ProviderId{if(!['tmdb','dmm','local','javbus','javdb','avbase','mgstage','fc2','airav'].includes(String(value)))throw new Error('此来源尚未实现适配器');return value as ProviderId;}
export function json(value:unknown,depth=0):Json{
 if(depth>10)throw new Error('资料嵌套过深');
 if(value===null||typeof value==='boolean')return value;
 if(typeof value==='string'){if(value.length>1024*1024)throw new Error('资料文本过长');return value;}
 if(typeof value==='number'&&Number.isFinite(value))return value;
 if(Array.isArray(value))return list(value).map(item=>json(item,depth+1));
 return Object.fromEntries(Object.entries(object(value)).map(([key,item])=>{if(key.length>100)throw new Error('资料字段名过长');return [key,json(item,depth+1)];}));
}
export function fields(value:unknown){return object(json(value)) as Record<string,Json>;}
export function revision(value:unknown){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)throw new Error('资料版本无效');return value;}
