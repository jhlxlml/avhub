// Opt-in real source round trip in an isolated Electron profile. One source
// image is cached without displaying it; no user media or formal library access.
import {_electron,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});
const out=mkdtempSync(path.join(root,'build/cinema-os/c6-record-live-'));
const env={...process.env,CINEMA_SCRAPER_HOME:path.join(out,'profile')};
['ELECTRON_RUN_AS_NODE','CINEMA_TMDB_TOKEN','CINEMA_DMM_API_ID','CINEMA_DMM_AFFILIATE_ID'].forEach(key=>delete env[key]);
const report={kind:'Real Electron JavDB source identity, one original image, isolated apply and offline restart; not user-file identity acceptance',at:new Date().toISOString(),credentialsSent:false,userMediaAccessed:false,humanIdentityReviewed:false,recordsApplied:0,sourceImagesDownloaded:0,errors:[]};
let app,page;
const launch=async()=>{app=await _electron.launch({args:[path.join(root,'cinema-os/dev-electron/scraper-main.cjs')],env,timeout:30000});page=await app.firstWindow();page.on('pageerror',error=>report.errors.push(error.message));await expect(page.getByRole('heading',{name:'搜索刮削',exact:true})).toBeVisible();};
const close=async()=>{const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;app=null;};
const command=input=>page.evaluate(input=>window.cinemaScraper.command(input),input);
const task=async id=>(await command({op:'snapshot'})).tasks.find(task=>task.id===id);
const search=async query=>{
 const {id}=await command({op:'search',provider:'javdb',mediaType:'jav',query});
 await expect.poll(async()=>['needs-confirmation','failed','complete'].includes((await task(id)).state),{timeout:30000}).toBe(true);
 const result=await task(id);assert.equal(result.state,'needs-confirmation',result.reason);assert.ok(result.candidates.length);return result;
};
try{
 await launch();
 // Synthetic discovery is never applied. Re-query the observed source number
 // and independently require the same page, title, and three-way number match.
 const discovery=await search(process.env.CINEMA_JAV_QUERY||'DEMO-001'),sample=discovery.candidates[0];
 await command({op:'hydrate',taskId:discovery.id,candidateId:sample.id});
 const observed=(await task(discovery.id)).candidates.find(candidate=>candidate.id===sample.id);
 assert.ok(observed.hydrated);assert.equal(typeof observed.fields.number,'string');
 const repeated=await search(observed.fields.number),samePage=repeated.candidates.find(candidate=>candidate.identity===observed.identity);
 assert.ok(samePage,'Observed source page was not returned by its actual number');
 await command({op:'hydrate',taskId:repeated.id,candidateId:samePage.id});
 const candidate=(await task(repeated.id)).candidates.find(candidate=>candidate.id===samePage.id);
 assert.ok(candidate.hydrated);assert.equal(candidate.numberCheck?.status,'same');assert.equal(candidate.fields.title,observed.fields.title);assert.equal(candidate.fields.number,observed.fields.number);
 report.sourceIdentityReview={provider:'javdb',sameSourcePage:true,sameTitle:true,numberStatus:'same',userFileMatchAsserted:false};
 const asset=candidate.assets.find(asset=>asset.role==='cover')??candidate.assets.find(asset=>asset.role==='poster');assert.ok(asset,'Source did not provide a cover/poster');
 const preview=await command({op:'candidate-image',taskId:repeated.id,candidateId:candidate.id,assetId:asset.id});
 const bytes=Buffer.from(preview.dataUrl.split(',')[1],'base64');assert.ok(bytes.length);report.sourceImagesDownloaded=1;
 report.image={role:asset.role,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
 report.image.decoded=await page.evaluate(async dataUrl=>{const image=new Image();image.src=dataUrl;await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};},preview.dataUrl);
 assert.ok(report.image.decoded.width>0&&report.image.decoded.height>0);
 await command({op:'apply',taskId:repeated.id,candidateId:candidate.id,keys:Object.keys(candidate.fields),includeImages:true,confirmed:true});
 const before=await command({op:'snapshot'}),record=before.records[0];assert.equal(before.records.length,1);assert.equal(record.identity,candidate.identity);assert.equal(record.sources[0].numberCheck.status,'same');report.recordsApplied=1;
 await close();await launch();
 await app.evaluate(({session})=>{globalThis.restartRequests=0;globalThis.fetch=async()=>{globalThis.restartRequests++;throw new Error('Restart acceptance prohibits remote requests');};session.fromPartition('cinema-scraper-network').webRequest.onBeforeRequest((_details,callback)=>{globalThis.restartRequests++;callback({cancel:true});});});
 const after=await command({op:'snapshot'});assert.deepEqual(after.records[0],record);assert.equal(after.records.length,1);
 const cached=await command({op:'image',id:record.id,assetId:asset.id});assert.equal(cached.dataUrl,preview.dataUrl);
 await page.evaluate(async dataUrl=>{const image=new Image();image.src=dataUrl;await image.decode();},cached.dataUrl);
 report.restartNetworkAttempts=await app.evaluate(()=>globalThis.restartRequests);assert.equal(report.restartNetworkAttempts,0);report.restartPreservesRecordAndOriginalImage=true;assert.deepEqual(report.errors,[]);report.status='passed';
}catch(error){report.status='not-verified';report.error=error instanceof Error?error.message:String(error);process.exitCode=1;}
finally{
 if(app)await close();report.closed=true;
 writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-c6-record-live.json'),JSON.stringify({out,status:report.status},null,2));
}
console.log(JSON.stringify({out,...report}));
