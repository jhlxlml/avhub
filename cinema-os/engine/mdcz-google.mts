// SPDX-License-Identifier: GPL-3.0-only
// Adapted from MDCz e869dc74e44d7e21d5ad5ed33ad9e40e5abed9be GoogleTranslator.ts.
// Reuses public client response parsing; no Zod/runtime gateway dependency.
// Attribution and endpoint stability limits: ../docs/MDCZ-REUSE.md.
import type {Transport} from './providers.mjs';
export const extractGoogleTranslatedText = (payload: unknown): string | null => {
  if (!Array.isArray(payload)) {
    return null;
  }

  const root = payload;
  const first = root[0];
  if (!Array.isArray(first)) {
    return null;
  }

  const segments: string[] = [];
  for (const segment of first) {
    if (!Array.isArray(segment)) {
      continue;
    }
    const translated = segment[0];
    if (typeof translated === "string" && translated.trim().length > 0) {
      segments.push(translated);
    }
  }

  const result = segments.join("");
  return result.trim().length > 0 ? result : null;
};


export async function translateGoogle(text:string,target:'zh-CN'|'zh-TW',signal:AbortSignal,request:Transport){
 if(!text.trim()||text.length>2000)throw new Error('翻译文本需要 1–2000 个字符');
 signal.throwIfAborted();
 const url=new URL('https://translate.googleapis.com/translate_a/single');
 Object.entries({client:'gtx',sl:'auto',tl:target,dt:'t',q:text}).forEach(([key,value])=>url.searchParams.set(key,value));
 const response=await request(url,{method:'GET',signal},512*1024);
 if(response.status!==200)throw new Error('翻译服务暂不可用（HTTP '+response.status+'）');
 if(!(response.headers.get('content-type')??'').includes('json'))throw new Error('翻译服务没有返回 JSON');
 let payload:unknown;try{payload=JSON.parse(Buffer.from(response.bytes).toString('utf8'));}catch{throw new Error('翻译响应格式错误');}
 const translated=extractGoogleTranslatedText(payload);if(!translated)throw new Error('翻译服务未返回有效译文');
 return translated;
}
