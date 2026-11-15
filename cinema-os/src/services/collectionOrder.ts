import type {Media} from '../types/catalog';

export const resolutionOptions=[['8K','8K'],['4K','4K'],['QHD','2K'],['FHD','FHD'],['HD','HD'],['SD','SD'],['unknown','未知']] as const;
export const collectionSorts=[['added','添加时间'],['lastPlayed','观看时间'],['modified','文件修改时间'],['title','名称'],['duration','时长'],['resolution','分辨率'],['size','文件大小'],['rating','评分'],['year','发行年份']] as const;

export function orderCollection(items:Media[],sort:string,direction:string,resolution:string){
 const entries=items.map(media=>{
  const dimensions=media.technical.resolution.match(/^(\d+)\s*[×x]\s*(\d+)$/i);
  const edge=dimensions?Math.min(Number(dimensions[1]),Number(dimensions[2])):0;
  const tier=edge>=4320?'8K':edge>=2160?'4K':edge>=1440?'QHD':edge>=1080?'FHD':edge>=720?'HD':edge>0?'SD':'unknown';
  const size=media.technical.size.match(/^([\d.]+)\s*(B|[KMGT]i?B)(?:\s|$|（)/i);
  const unit=size?.[2].toUpperCase();
  const bytes=media.fileSizeBytes??(size?Number(size[1])*((unit?.includes('I')?1024:1000)**(['B','KB','MB','GB','TB'].indexOf(unit!.replace('I','')))):0);
  const value=sort==='title'?media.title:sort==='number'?(media.mediaType==='jav'?media.number:null):sort==='maker'?(media.mediaType==='jav'?media.maker||null:null):sort==='releaseDate'?(media.mediaType==='jav'?media.releaseDate||null:null):sort==='rating'?media.rating:sort==='year'?media.year||null:sort==='duration'?media.duration||null:sort==='resolution'?edge||null:sort==='size'?bytes||null:sort==='modified'?media.fileModifiedAt??null:sort==='lastPlayed'?media.lastPlayed||null:media.added;
  return {media,tier,value};
 });
 return entries.filter(entry=>!resolution||entry.tier===resolution).toSorted((a,b)=>{
  if(a.value===null)return b.value===null?0:1;
  if(b.value===null)return -1;
  const compared=typeof a.value==='string'&&typeof b.value==='string'?a.value.localeCompare(b.value,'zh',{numeric:true}):Number(a.value)-Number(b.value);
  return direction==='asc'?compared:-compared;
 }).map(entry=>entry.media);
}
