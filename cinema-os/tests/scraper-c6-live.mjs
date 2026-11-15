// Real Electron HEAD checks and a neutral public translation sample.
// No credentials, user media, source images, login or access-control bypass.
import {_electron,expect} from '@playwright/test';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});const out=mkdtempSync(path.join(root,'build/cinema-os/c6-live-')),env={...process.env,CINEMA_SCRAPER_HOME:path.join(out,'profile')};
['ELECTRON_RUN_AS_NODE','CINEMA_TMDB_TOKEN','CINEMA_DMM_API_ID','CINEMA_DMM_AFFILIATE_ID'].forEach(key=>delete env[key]);
const report={kind:'Real Electron source HEAD connectivity and neutral Google translation; not source metadata acceptance',at:new Date().toISOString(),out,checks:[],credentialsSent:false,sourceImagesDownloaded:0};let app;
try{
 app=await _electron.launch({args:[path.join(root,'cinema-os/dev-electron/scraper-main.cjs')],env,timeout:30000});const page=await app.firstWindow();await expect(page.getByRole('heading',{name:'搜索刮削',exact:true})).toBeVisible();
 for(const mode of ['direct','system']){
  await page.evaluate(mode=>window.cinemaScraper.command({op:'network-settings',mode,proxy:''}),mode);
  for(const provider of ['tmdb','dmm','javdb','javbus','avbase','mgstage','fc2']){
   const row={mode,provider};try{const value=await page.evaluate(provider=>window.cinemaScraper.command({op:'network-test',provider}),provider);Object.assign(row,value.networkTest);}catch(error){row.error=String(error).replace(/.*Error: /,'');}
   report.checks.push(row);writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(row));
  }
 }
 await page.evaluate(()=>window.cinemaScraper.command({op:'import',items:[{name:'neutral-live-probe.json',mediaType:'movie',fields:{title:'Hello, world.'}}]}));const initial=await page.evaluate(()=>window.cinemaScraper.command({op:'snapshot'})),record=initial.records[0];await page.evaluate(record=>window.cinemaScraper.command({op:'review-record',id:record.id,revision:record.revision}),record);
 for(const mode of ['direct','system']){
  await page.evaluate(mode=>window.cinemaScraper.command({op:'network-settings',mode,proxy:''}),mode);const value=await page.evaluate(()=>window.cinemaScraper.command({op:'snapshot'})),task=value.tasks[0];await page.evaluate(input=>window.cinemaScraper.command(input),{op:'enrich',taskId:task.id,candidateId:task.candidates[0].id,type:'translate',keys:['title'],target:'zh-CN',confirmed:true});const after=await page.evaluate(()=>window.cinemaScraper.command({op:'snapshot'})),translated=after.tasks[0].candidates[0].fields.localizedTitle;
  report.neutralTranslation={mode,success:typeof translated==='string'&&translated.length>0,outputCharacters:typeof translated==='string'?translated.length:0,reason:after.tasks[0].reason};if(report.neutralTranslation.success)break;
 }
}finally{if(app){const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;}report.closed=true;writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-c6-live.json'),JSON.stringify({out},null,2));}
console.log(JSON.stringify({out,neutralTranslation:report.neutralTranslation}));
