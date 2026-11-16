// Opt-in real source round trip in an isolated Electron profile. One source
// image is cached without displaying it; no user media or formal library access.
import {_electron,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {load} from 'cheerio';
import {transport} from '../../build/cinema-os/scraper-engine/providers.mjs';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});
const out=mkdtempSync(path.join(root,'build/cinema-os/c6-record-live-'));
const env={...process.env,CINEMA_SCRAPER_HOME:path.join(out,'profile')};
const provider=process.env.CINEMA_JAV_PROVIDER||'javdb';
if(!['javdb','fc2'].includes(provider))throw new Error('Live record acceptance supports javdb / fc2 only');
const imageVariant=process.env.CINEMA_SCRAPER_IMAGE||'original';
if(!['original','thumbnail'].includes(imageVariant))throw new Error('Image variant must be original / thumbnail');
const network=process.env.CINEMA_SCRAPER_NETWORK||'direct';
if(!['direct','system'].includes(network))throw new Error('Live record acceptance supports direct / system network only');
['ELECTRON_RUN_AS_NODE','CINEMA_TMDB_TOKEN','CINEMA_DMM_API_ID','CINEMA_DMM_AFFILIATE_ID'].forEach(key=>delete env[key]);
const report={kind:'Real Electron source identity, one source image, isolated apply and offline restart; not user-file identity acceptance',provider,network,at:new Date().toISOString(),credentialsSent:false,userMediaAccessed:false,humanIdentityReviewed:false,recordsApplied:0,sourceImagesDownloaded:0,errors:[]};
let app,page;
const launch=async()=>{app=await _electron.launch({args:[path.join(root,'cinema-os/dev-electron/scraper-main.cjs')],env,timeout:30000});page=await app.firstWindow();page.on('pageerror',error=>report.errors.push(error.message));await expect(page.getByRole('heading',{name:'搜索刮削',exact:true})).toBeVisible();};
const close=async()=>{const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;app=null;};
const command=input=>page.evaluate(input=>window.cinemaScraper.command(input),input);
const task=async id=>(await command({op:'snapshot'})).tasks.find(task=>task.id===id);
const search=async query=>{
 const {id}=await command({op:'search',provider,mediaType:'jav',query});
 await expect.poll(async()=>['needs-confirmation','failed','complete'].includes((await task(id)).state),{timeout:30000}).toBe(true);
 const result=await task(id);assert.equal(result.state,'needs-confirmation',result.reason);assert.ok(result.candidates.length);return result;
};
try{
 let query=process.env.CINEMA_JAV_QUERY||'DEMO-001';
 if(provider==='fc2'&&!process.env.CINEMA_JAV_QUERY){
  // Public listing discovery is a Node harness step, not desktop acceptance.
  // Do not proceed through an age gate, login, redirect, or challenge.
  const response=await transport(new URL('https://adult.contents.fc2.com/'),{method:'GET'},4*1024*1024);
  assert.equal(response.status,200);assert.ok(response.headers.get('content-type')?.includes('text/html'));
  const html=Buffer.from(response.bytes).toString('utf8'),$=load(html);
  assert.ok(!/年齢確認|年齢認証|Age Verification/i.test($('title,h1,h2').text())&&!/cf-chl-|challenge-form|<title>\s*Just a moment/i.test(html),'FC2 discovery returned a verification page');
  const number=$('a[href]').toArray().flatMap(element=>{const url=new URL($(element).attr('href'),'https://adult.contents.fc2.com/');return url.origin==='https://adult.contents.fc2.com'?url.pathname.match(/^\/article\/(\d{5,10})\/$/)?.slice(1)??[]:[];})[0];
  assert.ok(number,'No public FC2 article link found');query=`FC2-PPV-${number}`;report.discovery={kind:'Node public-listing harness',status:response.status,articleLinkFound:true,verificationBypassed:false};
 }
 await launch();
 await command({op:'network-settings',mode:network,proxy:''});
 // Synthetic discovery is never applied. Re-query the observed source number
 // and independently require the same page, title, and three-way number match.
 const discovery=await search(query),sample=discovery.candidates[0];
 await command({op:'hydrate',taskId:discovery.id,candidateId:sample.id});
 const observed=(await task(discovery.id)).candidates.find(candidate=>candidate.id===sample.id);
 assert.ok(observed.hydrated);assert.equal(typeof observed.fields.number,'string');
 const repeated=await search(observed.fields.number),samePage=repeated.candidates.find(candidate=>candidate.identity===observed.identity);
 assert.ok(samePage,'Observed source page was not returned by its actual number');
 await command({op:'hydrate',taskId:repeated.id,candidateId:samePage.id});
 const candidate=(await task(repeated.id)).candidates.find(candidate=>candidate.id===samePage.id);
 assert.ok(candidate.hydrated);assert.equal(candidate.numberCheck?.status,'same');assert.equal(candidate.fields.title,observed.fields.title);assert.equal(candidate.fields.number,observed.fields.number);
 report.sourceIdentityReview={provider,sameSourcePage:true,sameTitle:true,numberStatus:'same',userFileMatchAsserted:false};
 const asset=(provider==='fc2'?candidate.assets.find(asset=>asset.role==='cover'&&asset.variant===imageVariant):candidate.assets.find(asset=>asset.role==='cover'))??(provider==='fc2'?undefined:candidate.assets.find(asset=>asset.role==='poster'));assert.ok(asset,'Source did not provide a cover/poster');
 const preview=await command({op:'candidate-image',taskId:repeated.id,candidateId:candidate.id,assetId:asset.id});
 const bytes=Buffer.from(preview.dataUrl.split(',')[1],'base64');assert.ok(bytes.length);report.sourceImagesDownloaded=1;
 report.image={role:asset.role,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),...(provider==='fc2'?{pageOriginalUrlUsed:candidate.raw.original_cover_url===asset.url,thumbnailFallbackUsed:candidate.raw.poster_url===asset.url}:{})};
 report.image.decoded=await page.evaluate(async dataUrl=>{const image=new Image();image.src=dataUrl;await image.decode();return {width:image.naturalWidth,height:image.naturalHeight};},preview.dataUrl);
 assert.ok(report.image.decoded.width>0&&report.image.decoded.height>0);
 await command({op:'apply',taskId:repeated.id,candidateId:candidate.id,keys:Object.keys(candidate.fields),includeImages:true,confirmed:true});
 const before=await command({op:'snapshot'}),record=before.records[0];assert.equal(before.records.length,1);assert.equal(record.identity,candidate.identity);assert.equal(record.sources[0].numberCheck.status,'same');report.recordsApplied=1;
 let imageTask;
 if(process.env.CINEMA_SCRAPER_DOWNLOAD_ALL==='1'){
  const {id}=await command({op:'images',id:record.id,revision:record.revision});
  await expect.poll(async()=>['complete','partial','failed'].includes((await task(id)).state),{timeout:240000,intervals:[1000]}).toBe(true);
  imageTask=await task(id);assert.ok(['complete','partial'].includes(imageTask.state),imageTask.reason);assert.ok(imageTask.imageResults.every(result=>result.state!=='pending'));
  const original=record.assets.find(asset=>asset.variant==='original');report.imageTask={state:imageTask.state,complete:imageTask.imageResults.filter(result=>result.state==='complete').length,failed:imageTask.imageResults.filter(result=>result.state==='failed').length,originalState:imageTask.imageResults.find(result=>result.url===original?.url)?.state,allItemsAttempted:true};report.sourceImagesDownloaded=report.imageTask.complete;
 }
 await close();await launch();
 await app.evaluate(({session})=>{globalThis.restartRequests=0;globalThis.fetch=async()=>{globalThis.restartRequests++;throw new Error('Restart acceptance prohibits remote requests');};session.fromPartition('cinema-scraper-network').webRequest.onBeforeRequest((_details,callback)=>{globalThis.restartRequests++;callback({cancel:true});});});
 const after=await command({op:'snapshot'});assert.deepEqual(after.records[0],record);assert.equal(after.records.length,1);
 if(imageTask){assert.deepEqual(after.tasks.find(task=>task.id===imageTask.id).imageResults,imageTask.imageResults);report.imageTask.restartPreservesResults=true;}
 const cached=await command({op:'image',id:record.id,assetId:asset.id});assert.equal(cached.dataUrl,preview.dataUrl);
 await page.evaluate(async dataUrl=>{const image=new Image();image.src=dataUrl;await image.decode();},cached.dataUrl);
 report.restartNetworkAttempts=await app.evaluate(()=>globalThis.restartRequests);assert.equal(report.restartNetworkAttempts,0);report.restartPreservesRecordAndOriginalImage=true;assert.deepEqual(report.errors,[]);report.status='passed';
}catch(error){report.status='not-verified';report.error=error instanceof Error?error.message:String(error);process.exitCode=1;}
finally{
 if(app)await close();report.closed=true;
 writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-c6-record-live.json'),JSON.stringify({out,status:report.status},null,2));
}
console.log(JSON.stringify({out,...report}));
