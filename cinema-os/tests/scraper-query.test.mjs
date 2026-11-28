import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recognizeQuery,recognizeBatch} from '../../build/cinema-os/scraper-engine/query.mjs';
import {searchProvider} from '../../build/cinema-os/scraper-engine/providers.mjs';

test('supported JAV formats preserve significant zeros and identify explicit parts without file access',()=>{
 const result=recognizeQuery(' ｄｅｍｏ＿００１２３－ＣＤ０２ ','jav');
 assert.equal(result.kind,'jav-number');assert.equal(result.query,'DEMO-00123');assert.equal(result.normalizedNumber,'DEMO00123');assert.equal(result.part,2);
 assert.equal(recognizeQuery('DEMO-123-PART0','jav').kind,'invalid');
 assert.equal(recognizeQuery('DEMO-123','movie').kind,'keyword');
 const unknown=recognizeQuery('未知标题与特殊编号','jav');assert.equal(unknown.kind,'keyword');assert.equal(unknown.query,'未知标题与特殊编号');
 const noisy=recognizeQuery('NHDTB-432 [Uncensored Leaked] An Ekiben Position Creampie J- Slut 4 A School-Wide Aerial Orgasmic - BestJavPorn','jav');
 assert.equal(noisy.kind,'jav-number');assert.equal(noisy.query,'NHDTB-432');assert.equal(noisy.normalizedNumber,'NHDTB432');
});

test('MGStage numeric prefixes and S-CUTE keep leading zeros without guessing content IDs',()=>{
 const result=recognizeQuery('２５９ｌｕｘｕ＿００１２３－ＣＤ０２','jav');assert.equal(result.query,'259LUXU-00123');assert.equal(result.normalizedNumber,'259LUXU00123');assert.equal(result.part,2);assert.equal(result.source,'mgstage');
 assert.equal(recognizeQuery('S-CUTE-00123','jav').query,'S-CUTE-00123');assert.equal(recognizeQuery('259LUXU-123','jav').normalizedNumber,'259LUXU123');assert.notEqual(recognizeQuery('259LUXU-123','jav').normalizedNumber,result.normalizedNumber);
});

test('FC2 is identified but never routed to DMM or TMDB',async()=>{
 const result=recognizeQuery('FC2 PPV 1234567_CD2','jav');assert.equal(result.kind,'fc2');assert.equal(result.display,'FC2-PPV-1234567');assert.equal(result.part,2);assert.equal(result.source,'fc2');
 assert.equal(recognizeQuery('FC2-PPV-','jav').kind,'invalid');
 let calls=0;const request=async()=>{calls++;throw new Error('Should not request');},credentials={tmdbToken:'fixture',dmmApiId:'fixture',dmmAffiliateId:'fixture'};
 for(const provider of ['dmm','tmdb'])await assert.rejects(()=>searchProvider(provider,'FC2-PPV-1234567','jav',credentials,new AbortController().signal,request),/FC2/);
 assert.equal(calls,0);
});

test('explicit DMM content IDs are validated and remain distinct from guessed product IDs',async()=>{
 const result=recognizeQuery('CID : h_001Test00123','jav');assert.equal(result.kind,'dmm-id');assert.equal(result.query,'cid:h_001Test00123');
 for(const query of ['cid:','cid:../private','cid:https://example.com'])assert.equal(recognizeQuery(query,'jav').kind,'invalid');
 assert.equal(recognizeQuery('cid:fixture','movie').kind,'invalid');
 let calls=0;await assert.rejects(()=>searchProvider('dmm','cid:','jav',{tmdbToken:'',dmmApiId:'fixture',dmmAffiliateId:'fixture'},new AbortController().signal,async()=>{calls++;throw new Error('Unexpected request');}),/内容 ID/);assert.equal(calls,0);
});

test('TMDB IDs must match the media type; paths are never sent as queries',()=>{
 assert.equal(recognizeQuery('TMDB : movie : 11','movie').query,'tmdb:movie:11');assert.equal(recognizeQuery('tmdb:tv:11','anime').kind,'tmdb-id');
 for(const query of ['tmdb:movie:0','tmdb:movie:word','tmdb:movie:999999999999','tmdb:tv:11'])assert.equal(recognizeQuery(query,'movie').kind,'invalid');
 for(const query of ['E:\\downloads\\DEMO-123.mkv','file:///E:/downloads/a.mkv','\\\\server\\private\\a.mkv'])assert.equal(recognizeQuery(query,'jav').kind,'invalid');
});

test('batch recognition deduplicates requests without merging identities or removing significant zeros',()=>{
 const rows=recognizeBatch(['ｄｅｍｏ＿００１２３','DEMO-00123-CD2','DEMO-123','FC2-PPV-1234567','E:\\downloads\\private.mkv','x'.repeat(301)],'jav','dmm');
 assert.deepEqual(rows.map(row=>row.status),['ready','duplicate','ready','blocked','blocked','blocked']);
 assert.equal(rows[0].recognition.query,'DEMO-00123');assert.equal(rows[2].recognition.query,'DEMO-123');
 assert.deepEqual(recognizeBatch(['tmdb:movie:11','TMDB : movie : 11','tmdb:tv:11'],'movie','tmdb').map(row=>row.status),['ready','duplicate','blocked']);
 assert.equal(recognizeBatch(['title'],'movie','dmm')[0].status,'blocked');
});
