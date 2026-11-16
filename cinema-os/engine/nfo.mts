import type {RecordItem,Json} from './contracts.mjs';

// Only writes a derived document in the application-owned export directory.
// Unknown/source fields survive in JSON exports; NFO contains known media fields.
export function writeNfo(record:RecordItem){
 const escape=(value:string)=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
 const scalar=(value:Json|undefined)=>typeof value==='string'?value:typeof value==='number'?String(value):'';
 const tag=(key:string,value:Json|undefined)=>scalar(value)?`  <${key}>${escape(scalar(value))}</${key}>`:'';
 const data=record.fields,root=record.mediaType==='series'||record.mediaType==='anime'?'tvshow':'movie';
 const fields=[tag('title',data.title),tag('originaltitle',data.originalTitle),tag('title_zh',data.localizedTitle),tag('plot',data.overview),tag('plot_zh',data.localizedOverview),tag('year',data.year),tag('premiered',data.releaseDate),tag('num',data.number),tag('contentid',data.contentId),tag('maker',data.maker),tag('studio',data.studio??data.maker),tag('label',data.label),tag('set',data.seriesName),tag('director',data.director),typeof data.durationSeconds==='number'?tag('runtime',Math.round(data.durationSeconds/60*100)/100):'',tag('mediatype',record.mediaType)];
 record.assets.filter(asset=>!asset.url.startsWith('local-image:')).forEach(asset=>{if(asset.role==='poster')fields.push(`  <thumb aspect="poster">${escape(asset.url)}</thumb>`);if(asset.role==='cover'&&(asset.variant!=='thumbnail'||!record.assets.some(item=>item.role==='cover'&&item.variant==='original')))fields.push(tag('cover',asset.url));if(asset.role==='backdrop')fields.push(`  <fanart><thumb>${escape(asset.url)}</thumb></fanart>`);});
 const scenes=record.assets.filter(asset=>asset.role==='gallery'&&!asset.url.startsWith('local-image:'));if(scenes.length)fields.push(`  <scene_images>${scenes.map(asset=>`<image>${escape(asset.url)}</image>`).join('')}</scene_images>`);
 if(Array.isArray(data.genres))fields.push(...data.genres.map(value=>tag('genre',value)));
 if(Array.isArray(data.cast))fields.push(...data.cast.flatMap(value=>{if(!value||typeof value!=='object'||Array.isArray(value))return [];const aliases=Array.isArray(value.aliases)?value.aliases.map(alias=>tag('alias',alias)).filter(Boolean).join('\n'):'';return [`  <actor>\n${tag('name',value.name)}${aliases?'\n'+aliases:''}\n  </actor>`];}));
 if(data.rating&&typeof data.rating==='object'&&!Array.isArray(data.rating)&&typeof data.rating.value==='number'&&typeof data.rating.scale==='number')fields.push(`  <ratings><rating name="${escape(scalar(data.rating.source))}" max="${data.rating.scale}" default="true"><value>${data.rating.value}</value></rating></ratings>`);
 return `<?xml version="1.0" encoding="UTF-8"?>\n<${root}>\n${fields.filter(Boolean).join('\n')}\n</${root}>\n`;
}
