const BOUNDARIES='啊芭擦搭蛾发噶哈击喀垃妈拿哦啪期然撒塌挖昔压匝'.split('');
const LETTERS='abcdefghjklmnopqrstwxyz';
const collator=new Intl.Collator('zh-CN');
const initialsCache=new Map<string,string>();

export function pinyinInitials(text:string):string{
 const cached=initialsCache.get(text);
 if(cached!==undefined)return cached;
 let out='';
 for(const ch of text){
  const code=ch.codePointAt(0)??0;
  if((code>=48&&code<=57)||(code>=65&&code<=90)||(code>=97&&code<=122)){
   out+=ch.toLowerCase();
  }else if(code>=0x4e00&&code<=0x9fff){
   let matched='';
   for(let i=BOUNDARIES.length-1;i>=0;i--){
    if(collator.compare(ch,BOUNDARIES[i])>=0){matched=LETTERS[i];break;}
   }
   out+=matched;
  }
 }
 if(initialsCache.size>2000)initialsCache.clear();
 initialsCache.set(text,out);
 return out;
}

export function matchesTextOrPinyin(text:string,rawQuery:string):boolean{
 const q=rawQuery.trim().toLowerCase();
 if(!q)return true;
 if(text.toLowerCase().includes(q))return true;
 if(/^[a-z0-9]+$/.test(q)&&pinyinInitials(text).includes(q))return true;
 return false;
}

export function firstIndexLetter(name:string):string{
 const init=pinyinInitials(name.trim());
 const ch=init[0]?.toUpperCase()??'';
 return ch>='A'&&ch<='Z'?ch:'#';
}
