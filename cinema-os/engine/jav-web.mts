import {randomUUID} from 'node:crypto';
import {load} from 'cheerio';
import {classifyJavbusPage,parseJavbusDetail,parseJavdbDetail,normalizeText} from './mdcz-pages.mjs';
import type {Candidate,Json} from './contracts.mjs';
import type {Transport} from './providers.mjs';
import {compareCandidateNumber} from './query.mjs';

type WebProvider='javbus'|'javdb';
const origins={javbus:'https://www.javbus.com',javdb:'https://javdb.com'};
export const javImageHosts=['c0.jdbstatic.com','pics.javbus.com','www.javbus.com','pics.dmm.co.jp','cc3001.dmm.co.jp','sampleimg.dmm.co.jp'];

async function page(id:WebProvider,url:URL,signal:AbortSignal,request:Transport){
 const response=await request(url,{method:'GET',headers:{Accept:'text/html','accept-language':'zh-TW,zh;q=0.9'},signal},4*1024*1024);
 if(response.status===429)throw new Error('来源限流，请稍后手动重试');
 if(response.status>=300&&response.status<400)throw new Error('来源要求跳转或验证，当前不自动跟随；请检查来源访问权限');
 if(response.status===401||response.status===403)throw new Error('来源拒绝访问，可能需要登录、验证或存在地区限制');
 if(response.status===404)return null;
 if(response.status!==200)throw new Error(`来源响应失败（HTTP ${response.status}）`);
 if(!(response.headers.get('content-type')??'').includes('text/html'))throw new Error('来源没有返回 HTML 页面');
 const html=Buffer.from(response.bytes).toString('utf8'),$=load(html);
 if(/cf-chl-|id=["']challenge-form|<title>\s*Just a moment/i.test(html))throw new Error('来源返回访问验证页，未绕过验证');
 if(id==='javbus'){
  const classification=classifyJavbusPage(html);
  if(classification==='verification_required'||classification==='login_wall')throw new Error('JavBus 要求年龄、地区验证或登录，未获取影片资料');
 }else if(html.includes('Due to copyright restrictions')||html.includes('banned your access'))throw new Error('JavDB 限制当前地区或 IP 访问');
 return $;
}

function detailURL(id:WebProvider,value:string){
 const url=new URL(value,origins[id]);
 if(url.origin!==origins[id]||url.username||url.password||url.search||url.hash||!(id==='javdb'?/^\/v\/[A-Za-z0-9]+$/:/^\/[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/).test(url.pathname))throw new Error('来源详情地址无效');
 return url;
}

export async function searchJavWeb(id:WebProvider,query:string,signal:AbortSignal,request:Transport):Promise<Candidate[]>{
 const url=new URL(id==='javbus'?`/search/${encodeURIComponent(query)}`:'/search',origins[id]);if(id==='javdb')url.searchParams.set('q',query);
 const $=await page(id,url,signal,request);if(!$)return [];
 const selector=id==='javbus'?'a.movie-box':'.movie-list a.box';
 const cards=$(selector).toArray();
 if(!cards.length){
  if($('.no-results,.empty-message').length||/沒有找到|没有找到|No results found/i.test($('.movie-list,#waterfall,.section-container').text()))return [];
  throw new Error('未识别到来源结果结构；可能需要登录、页面已变化或当前没有可解析的结果，未自动认定无匹配');
 }
 const seen=new Set<string>();
 return cards.slice(0,24).flatMap(element=>{
  const card=$(element),href=card.attr('href');if(!href)return [];
  // Only fixed-source detail links become selectable candidates; external ads are ignored.
  const target=new URL(href,url);if(target.origin!==origins[id]||!(id==='javdb'?/^\/v\/[A-Za-z0-9]+$/:/^\/[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/).test(target.pathname)||target.search||target.hash||seen.has(target.href))return [];
  seen.add(target.href);const externalId=target.pathname.slice(1),number=normalizeText(card.find(id==='javdb'?'.video-title strong':'date').first().text()),title=normalizeText(card.find(id==='javdb'?'.video-title':'.photo-info span').first().text());
  if(!title)return [];
  return [{id:randomUUID(),provider:id,externalId,mediaType:'jav' as const,identity:`${id}:${externalId}`,fields:{title,...(number?{number}:{}),sourceURL:target.href},assets:[],hydrated:false,numberCheck:compareCandidateNumber(query,number),raw:{searchURL:url.href,detailURL:target.href,title,number}}];
 }).slice(0,12);
}

export async function hydrateJavWeb(candidate:Candidate,signal:AbortSignal,request:Transport):Promise<Candidate>{
 const id=candidate.provider;if(id!=='javbus'&&id!=='javdb')throw new Error('无效的网页来源');
 const url=detailURL(id,`/${candidate.externalId}`),$=await page(id,url,signal,request);if(!$)throw new Error('来源详情不存在');
 const data=id==='javbus'?parseJavbusDetail($,url.href):parseJavdbDetail($,url.href);
 if(!data||!data.number){if($('form[action="/user_sessions"]').length)throw new Error('JavDB 此作品要求登录，当前未获取完整资料');throw new Error('来源详情缺少标题或作品编号；可能页面变化，未收录不完整身份');}
 const fields:Record<string,Json>={title:data.title,number:data.number,sourceURL:url.href,genres:data.genres,cast:data.actors.map(name=>({name,aliases:[]}))};
 Object.entries({releaseDate:data.release_date,maker:data.studio,label:data.publisher,seriesName:data.series,director:data.director}).forEach(([key,value])=>{if(value)fields[key]=value;});
 // A rating without an observed scale is preserved as such rather than guessed.
 if(data.rating!==undefined)fields.rating={value:data.rating,scale:null,source:id==='javdb'?'JavDB':'JavBus'};
 const assets=[{role:'cover' as const,url:data.thumb_url},...data.scene_images.slice(0,12).map(url=>({role:'gallery' as const,url}))].flatMap(asset=>{
  if(!asset.url)return [];const url=new URL(asset.url);if(url.protocol!=='https:'||url.port||url.username||url.password||!javImageHosts.includes(url.hostname))return [];
  return [{id:randomUUID(),role:asset.role,url:url.href}];
 });
 return {...candidate,fields,assets,hydrated:true,numberCheck:compareCandidateNumber(candidate.numberCheck?.query??'',candidate.numberCheck?.searchNumber??'',data.number),raw:JSON.parse(JSON.stringify({...data,sourceURL:url.href})) as Json};
}
