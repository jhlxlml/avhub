import type {MediaKind,ProviderId,SearchProvider,NumberCheck} from './contracts.mjs';

export type QueryRecognition={kind:'keyword'|'jav-number'|'fc2'|'dmm-id'|'tmdb-id'|'invalid';query:string;display:string;normalizedNumber:string;part:number|null;source:ProviderId|null;message:string};
export type BatchRow={index:number;input:string;recognition:QueryRecognition;status:'ready'|'duplicate'|'blocked';reason:string};
export type BatchPreview={rows:BatchRow[];readyCount:number;duplicateCount:number;blockedCount:number;availableSlots:number};

export function compareCandidateNumber(query:string,searchNumber:string,detailNumber:string|null=null):NumberCheck{
 const requested=recognizeQuery(query,'jav'),listed=recognizeQuery(searchNumber,'jav'),detail=recognizeQuery(detailNumber??'','jav');
 const expected=requested.normalizedNumber,latest=detailNumber===null?listed.normalizedNumber:detail.normalizedNumber;
 const changed=Boolean(detail.normalizedNumber&&listed.normalizedNumber&&detail.normalizedNumber!==listed.normalizedNumber);
 const status=changed||(expected&&latest&&expected!==latest)?'different':expected&&latest&&expected===latest?'same':'unknown';
 return {query,requestedNumber:expected?requested.display:'',searchNumber,detailNumber,status};
}

// Recognizes supported query formats, not a movie's identity. It never scans
// files, guesses a DMM content ID, removes significant zeros, or merges parts.
export function recognizeQuery(input:string,mediaType:MediaKind):QueryRecognition{
 const raw=input.trim(),ascii=raw.normalize('NFKC');
 const result:QueryRecognition={kind:'keyword',query:raw,display:raw,normalizedNumber:'',part:null,source:null,message:'按关键词检索，候选仍需核对身份'};
 if(!raw)return {...result,kind:'invalid',message:'请输入番号、片名或来源 ID'};
 if(/^(?:[A-Za-z]:[\\/]|file:|\\\\)/i.test(raw))return {...result,kind:'invalid',message:'请使用片名或编号检索，不接受文件路径'};
 if(/^tmdb\s*:/i.test(ascii)){
  const match=ascii.match(/^tmdb\s*:\s*(movie|tv)\s*:\s*([1-9]\d{0,9})$/i);
  if(!match||Number(match[2])>2147483647)return {...result,kind:'invalid',message:'TMDB ID 格式应为 tmdb:movie:数字 或 tmdb:tv:数字'};
  const type=match[1].toLowerCase(),expected=mediaType==='series'||mediaType==='anime'?'tv':'movie';
  if(mediaType==='jav'||mediaType==='other'||type!==expected)return {...result,kind:'invalid',message:'TMDB ID 类型与所选媒体类型不一致'};
  const query=`tmdb:${type}:${match[2]}`;return {...result,kind:'tmdb-id',query,display:query,source:'tmdb',message:'按明确的 TMDB ID 请求，仍需确认候选'};
 }
 if(/^cid\s*:/i.test(ascii)){
  const match=ascii.match(/^cid\s*:\s*([A-Za-z0-9_-]{1,100})$/i);
  if(!match||mediaType!=='jav')return {...result,kind:'invalid',message:'DMM 内容 ID 仅用于 JAV，格式为 cid:字母数字或下划线'};
  return {...result,kind:'dmm-id',query:`cid:${match[1]}`,display:match[1],source:'dmm',message:'使用明确的 DMM 内容 ID，不从番号猜测内容 ID'};
 }
 if(mediaType!=='jav')return result;
 const part=ascii.match(/(?:[-_\s]+)(?:CD|PART|DISC)[-_\s]*(\d{1,2})$/i);
 const withoutPart=part?ascii.slice(0,part.index).trim():ascii;
 if(part&&Number(part[1])<1)return {...result,kind:'invalid',message:'分段序号应大于零'};
 const base=withoutPart
  .replace(/(?:[-_\s]+(?:UC|CH|C|U|4K|8K|FHD|UHD|HD|60FPS|LEAK|UNCENSORED|SUB|RAW))+$/i,'')
  .replace(/(\d{3,8})(?:UC|CH|C|U)$/i,'$1')
  .trim();
 const fc2=base.match(/^FC2[-_\s]*(?:PPV[-_\s]*)?(\d{5,10})$/i);
 if(fc2){const number=`FC2-PPV-${fc2[1]}`;return {...result,kind:'fc2',query:number,display:number,normalizedNumber:`FC2PPV${fc2[1]}`,part:part?Number(part[1]):null,source:'fc2',message:'已识别 FC2；优先使用 FC2 官网，无结果时可回退 JavDB'};}
 const embeddedFc2=base.match(/(?<![A-Za-z0-9])FC2[-_\s]*(?:PPV[-_\s]*)?(\d{5,10})(?![A-Za-z0-9])/i);
 if(embeddedFc2){const number=`FC2-PPV-${embeddedFc2[1]}`;return {...result,kind:'fc2',query:number,display:number,normalizedNumber:`FC2PPV${embeddedFc2[1]}`,part:part?Number(part[1]):null,source:'fc2',message:`已从标题提取 FC2 编号 ${number}；优先使用 FC2 官网，可回退 JavDB`};}
 if(/^FC2(?:[-_\s]|\d)/i.test(base))return {...result,kind:'invalid',message:'FC2 编号格式未被识别，请核对输入；不会转交其他来源'};
 const standard=base.match(/^([A-Za-z]{2,12}|\d{3}[A-Za-z]{1,12}|S-CUTE)[-_\s]*(\d{2,8})$/);
 if(standard){const prefix=standard[1].toUpperCase(),number=`${prefix}-${standard[2]}`;return {...result,kind:'jav-number',query:number,display:number,normalizedNumber:`${prefix}${standard[2]}`,part:part?Number(part[1]):null,source:/^(?:\d{3}|S-CUTE)/.test(prefix)?'mgstage':'dmm',message:part?'按作品番号检索；分段仅作提示，不自动合并文件':'按番号关键词检索；保留前导零，不自动认定同一作品'};}
 const embedded=base.match(/(?<![A-Za-z0-9])(\d{3}[A-Za-z]{1,12}|S-CUTE|[A-Za-z]{2,10})[-_](\d{2,8})(?:(?:UC|CH|C|U)(?![A-Za-z0-9]))?(?![A-Za-z0-9])/i);
 if(embedded&&!/^(?:CD|PART|DISC|EP|HD|SD|BD|FHD|UHD)$/i.test(embedded[1])){
  const prefix=embedded[1].toUpperCase(),number=`${prefix}-${embedded[2]}`;
  return {...result,kind:'jav-number',query:number,display:number,normalizedNumber:`${prefix}${embedded[2]}`,part:part?Number(part[1]):null,source:/^(?:\d{3}|S-CUTE)/.test(prefix)?'mgstage':'dmm',message:`已从标题提取番号 ${number}（保留前导零）`};
 }
 return result;
}

export function recognizeBatch(inputs:readonly string[],mediaType:MediaKind,source:SearchProvider):BatchRow[]{
 const seen=new Set<string>();
 return inputs.map((input,index)=>{
  const recognition=recognizeQuery(input,mediaType);
  const blocked=input.length>300?'单条查询最多 300 字符':recognition.kind==='invalid'?recognition.message:recognition.kind==='fc2'&&!['fc2','javdb','auto'].includes(source)?'FC2 编号仅使用 FC2 或 JavDB 来源':source==='fc2'&&recognition.kind!=='fc2'?'FC2 来源需要明确的 FC2 编号':source==='local'?'本地来源请通过文件选择导入':source==='tmdb'&&['jav','other'].includes(mediaType)?'TMDB 不用于此媒体类型':['dmm','javbus','javdb','avbase','mgstage','fc2'].includes(source)&&mediaType!=='jav'?'此来源仅用于 JAV':(['javbus','javdb','avbase','mgstage'].includes(source))&&recognition.kind==='dmm-id'?'DMM 内容 ID 不用于此来源，请输入番号或片名':'';
  if(blocked)return {index:index+1,input,recognition,status:'blocked',reason:blocked};
  const key=`${source}:${mediaType}:${recognition.query}`;
  if(seen.has(key))return {index:index+1,input,recognition,status:'duplicate',reason:'与本批已有检索请求重复；不合并文件或资料'};
  seen.add(key);return {index:index+1,input,recognition,status:'ready',reason:recognition.message};
 });
}
