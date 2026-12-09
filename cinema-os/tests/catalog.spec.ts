import {test,expect} from '@playwright/test';
import {createPreviewCatalog} from '../src/services/PreviewCatalog';
import {createPreviewMedia} from '../src/data/preview';
import {orderCollection} from '../src/services/collectionOrder';
import {matchesTextOrPinyin,pinyinInitials} from '../src/services/pinyin';
import {recognizeQuery} from '../engine/query.mjs';

test('resolution uses short edge and sorting preserves missing values at the end',()=>{
 const base=createPreviewMedia()[0];
 const media=[
  {...base,id:'portrait',title:'作品 2',duration:90,fileSizeBytes:100,technical:{...base.technical,resolution:'1080 × 1920'}},
  {...base,id:'ultrawide',title:'作品 10',duration:120,fileSizeBytes:300,technical:{...base.technical,resolution:'3840 × 1600'}},
  {...base,id:'uhd',title:'作品 1',duration:30,fileSizeBytes:200,technical:{...base.technical,resolution:'3840 × 2160'}},
  {...base,id:'unknown',title:'作品 3',duration:0,fileSizeBytes:undefined,fileModifiedAt:undefined,technical:{...base.technical,resolution:'未提供',size:'未提供'}}
 ];
 expect(orderCollection(media,'duration','asc','').map(m=>m.id)).toEqual(['uhd','portrait','ultrawide','unknown']);
 expect(orderCollection(media,'duration','desc','').map(m=>m.id)).toEqual(['ultrawide','portrait','uhd','unknown']);
 expect(orderCollection(media,'size','desc','').map(m=>m.id)).toEqual(['ultrawide','uhd','portrait','unknown']);
 expect(orderCollection(media,'title','asc','').map(m=>m.id)).toEqual(['uhd','portrait','unknown','ultrawide']);
 expect(orderCollection(media,'resolution','desc','FHD').map(m=>m.id)).toEqual(['portrait']);
 expect(orderCollection(media,'resolution','desc','QHD').map(m=>m.id)).toEqual(['ultrawide']);
 expect(orderCollection(media,'resolution','desc','4K').map(m=>m.id)).toEqual(['uhd']);
 expect(orderCollection(media,'resolution','asc','unknown').map(m=>m.id)).toEqual(['unknown']);
 expect(orderCollection(media,'modified','asc','').at(-1)?.id).toBe('unknown');
});
test('metadata model covers media kinds, JAV variants, seasons and exceptional states',()=>{
 const items=createPreviewMedia();
 expect(new Set(items.map(m=>m.mediaType)).size).toBe(6);
 expect(items.some(m=>m.mediaType==='jav'&&m.number.startsWith('FC2-PPV'))).toBe(true);
 expect(items.some(m=>m.mediaType==='jav'&&m.number.includes('_'))).toBe(true);
 expect(items.some(m=>m.mediaType==='jav'&&m.parts.length>1)).toBe(true);
 expect(items.some(m=>m.mediaType==='series'&&m.seasons.some(s=>s.number===0))).toBe(true);
 expect(new Set(items.map(m=>m.metadataStatus)).size).toBe(4);
 expect(new Set(items.map(m=>m.fileState)).size).toBe(4);
 expect(items.some(m=>!m.poster)).toBe(true);
});
test('scrape applies selected sources without overwriting manual data or changing identity',()=>{
 const catalog=createPreviewCatalog(),m=catalog.detail('preview-5')!;
 catalog.edit(m.id,{title:'人工锁定标题'});
 const candidate=catalog.searchCandidates('DEMO-105','jav','auto')[1];
 expect(candidate).toBeTruthy();
 const priorId=m.id;
 const patch=catalog.previewUpdate(m.id,candidate,{title:'应忽略的来源标题',overview:'选中的来源摘要'},{title:'合成来源 B',overview:'合成来源 B'});
 expect(m.overview).not.toBe('选中的来源摘要');
 catalog.applyUpdate(patch);
 expect(m.title).toBe('人工锁定标题');
 expect(m.overview).toBe('选中的来源摘要');
 expect(m.fieldSources.title).toBe('用户手动');
 expect(m.id).toBe(priorId);
 expect(m.sourceRecords.at(-1)?.raw).toEqual(candidate.fields);
});
test('large synthetic catalogue has distinct stable preview identities',()=>{
 const items=createPreviewMedia(5000);
 expect(items).toHaveLength(5000);
 expect(new Set(items.map(m=>m.id)).size).toBe(5000);
 expect(items.every(m=>m.provider==='PreviewCatalog')).toBe(true);
});
test('source replacement makes a new preview identity and snapshot restoration is independent',()=>{
 const catalog=createPreviewCatalog();
 const m=catalog.detail('preview-28')!;
 m.favorite=true;m.progress=54;m.manualEdits.title='人工标题';
 const snapshot=structuredClone(catalog.list());
 const renewed=catalog.renewIdentity(m.id)!;
 expect(renewed.id).not.toBe(m.id);
 expect(renewed.favorite).toBe(false);
 expect(renewed.progress).toBe(0);
 expect(renewed.manualEdits).toEqual({});
 expect(catalog.detail(m.id)).toBeUndefined();
 catalog.restore(snapshot);
 expect(catalog.detail(m.id)?.favorite).toBe(true);
 catalog.detail(m.id)!.progress=0;
 expect(snapshot.find(x=>x.id===m.id)?.progress).toBe(54);
 catalog.removeMissing('preview-18');
 expect(catalog.detail('preview-18')).toBeUndefined();
 catalog.removeMissing('preview-0');
 expect(catalog.detail('preview-0')).toBeDefined();
 catalog.purgeRecycled('preview-0');
 expect(catalog.detail('preview-0')).toBeDefined();
 catalog.detail('preview-0')!.fileState='recycled';
 catalog.purgeRecycled('preview-0');
 expect(catalog.detail('preview-0')).toBeUndefined();
});
test('JAV suffix cleaning preserves leading zeros and pinyin initials match Chinese titles',()=>{
 expect(recognizeQuery('SSIS-001-C','jav')).toMatchObject({kind:'jav-number',query:'SSIS-001',normalizedNumber:'SSIS001'});
 expect(recognizeQuery('ABP-456UC','jav')).toMatchObject({kind:'jav-number',query:'ABP-456',normalizedNumber:'ABP456'});
 expect(recognizeQuery('IPX-789CH-CD2','jav')).toMatchObject({kind:'jav-number',query:'IPX-789',part:2});
 expect(recognizeQuery('SONE-009-4K-60FPS','jav')).toMatchObject({kind:'jav-number',query:'SONE-009',normalizedNumber:'SONE009'});
 expect(recognizeQuery('FC2-PPV-1234567-C','jav')).toMatchObject({kind:'fc2',query:'FC2-PPV-1234567'});
 expect(pinyinInitials('流浪地球')).toBe('lldq');
 expect(matchesTextOrPinyin('流浪地球','lldq')).toBe(true);
 expect(matchesTextOrPinyin('流浪地球','xyz')).toBe(false);
});
