// Real Electron, fictional TMDB/image transport and neutral generated PNG bytes.
import {_electron,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});
const out=mkdtempSync(path.join(root,'build/cinema-os/c6-images-')),env={...process.env,CINEMA_SCRAPER_HOME:path.join(out,'profile')};
['ELECTRON_RUN_AS_NODE','CINEMA_TMDB_TOKEN','CINEMA_DMM_API_ID','CINEMA_DMM_AFFILIATE_ID'].forEach(key=>delete env[key]);
const report={kind:'Real Electron image partial failure, explicit retry, restart and cancellation; neutral transport fixtures, not live source acceptance',out,errors:[],screenshots:[]};let app,page;
const launch=async()=>{
 app=await _electron.launch({args:[path.join(root,'cinema-os/dev-electron/scraper-main.cjs')],env,timeout:30000});page=await app.firstWindow();page.on('pageerror',error=>report.errors.push(error.message));await expect(page.getByRole('heading',{name:'搜索刮削',exact:true})).toBeVisible();
 await app.evaluate(()=>{globalThis.imageCalls=[];globalThis.imageAborts=0;globalThis.fixedFirst=false;globalThis.fixedLast=false;globalThis.holdGood=false;globalThis.fetch=async(url,options)=>{
  const target=new URL(url);if(target.hostname==='api.themoviedb.org')return new Response(JSON.stringify({id:11,title:'虚构图片任务',poster_path:'/bad.jpg',credits:{cast:[]},images:{backdrops:[{file_path:'/good.jpg'},{file_path:'/bad2.jpg'}]}}),{headers:{'content-type':'application/json'}});
  if(target.hostname!=='image.tmdb.org')throw new Error('Unexpected fixture host');globalThis.imageCalls.push(target.pathname);
  if(globalThis.holdGood&&target.pathname.endsWith('/good.jpg'))return new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>{globalThis.imageAborts++;reject(new Error('Fixture aborted'));},{once:true}));
  const fail=target.pathname.endsWith('/bad.jpg')?!globalThis.fixedFirst:target.pathname.endsWith('/bad2.jpg')?!globalThis.fixedLast:false;
  return new Response(fail?'':Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=','base64'),{status:fail?403:200,headers:{'content-type':'image/png'}});
 };});
};
const close=async()=>{const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;app=null;};
const snapshot=()=>page.evaluate(()=>window.cinemaScraper.command({op:'snapshot'}));
const nav=async name=>page.getByRole('navigation',{name:'独立刮削导航'}).getByRole('button',{name,exact:true}).click();
const images=()=>page.locator('.task').filter({has:page.getByRole('heading',{name:'来源图片',exact:true})}).first();
const confirmAll=async()=>{await page.getByRole('button',{name:'全选',exact:true}).click();await page.getByRole('button',{name:/创建图片任务/}).click();};
const shot=async name=>{await page.screenshot({path:path.join(out,name),animations:'disabled'});report.screenshots.push(name);};
try{
 await launch();await page.evaluate(()=>window.cinemaScraper.command({op:'configure',provider:'tmdb',tmdbToken:'FAKE_IMAGE_FIXTURE_TOKEN',remember:false}));
 await page.getByRole('textbox',{name:'真实候选搜索'}).fill('tmdb:movie:11');await page.getByRole('button',{name:'搜索来源',exact:true}).click();await page.locator('.candidate-grid button').first().click();await page.getByRole('checkbox',{name:'我已核对来源 ID、类型和作品身份，确认收录到独立目录'}).check();await page.getByRole('button',{name:'确认收录独立资料'}).click();await page.locator('.scraper-record').click();await page.getByRole('button',{name:'下载来源图片',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'选择下载图片'})).toBeVisible();await expect(page.getByRole('button',{name:'创建图片任务（1）',exact:true})).toBeEnabled();assert.deepEqual(await app.evaluate(()=>globalThis.imageCalls),[]);await page.getByRole('button',{name:'清空选择',exact:true}).click();await expect(page.getByRole('button',{name:'创建图片任务（0）',exact:true})).toBeDisabled();await shot('22-image-download-scope.png');await confirmAll();await expect(page.getByRole('heading',{name:'任务中心',exact:true})).toBeVisible();await expect.poll(async()=>(await snapshot()).tasks.at(-1).state).toBe('partial');await expect(images()).toContainText('部分成功');await images().getByText('图片结果 · 成功 1 · 失败 2 · 待处理 0',{exact:true}).click();await expect(images().getByRole('button',{name:'重试第 1 张图片'})).toBeVisible();await shot('20-partial-image-results.png');
 await app.evaluate(()=>{globalThis.fixedFirst=true;globalThis.imageCalls=[];});await images().getByRole('button',{name:'重试第 1 张图片'}).click();await expect.poll(async()=>(await snapshot()).tasks.at(-1).state).toBe('partial');assert.deepEqual(await app.evaluate(()=>globalThis.imageCalls),['/t/p/original/bad.jpg']);report.singleRetryPreservesSuccessfulImages=true;
 const job=(await snapshot()).tasks.at(-1);await close();await launch();assert.equal((await snapshot()).tasks.at(-1).state,'partial');assert.deepEqual((await snapshot()).tasks.at(-1).imageResults,job.imageResults);report.restartPreservesPerImageResults=true;
 await nav('任务中心');await app.evaluate(()=>{globalThis.fixedLast=true;});await images().getByRole('button',{name:'重试失败图片',exact:true}).click();await expect.poll(async()=>(await snapshot()).tasks.at(-1).state).toBe('complete');assert.deepEqual(await app.evaluate(()=>globalThis.imageCalls),['/t/p/original/bad2.jpg']);report.bulkRetryOnlyFailed=true;await images().getByText('图片结果 · 成功 3 · 失败 0 · 待处理 0',{exact:true}).click();await shot('21-image-retry-complete.png');
 await page.evaluate(()=>window.cinemaScraper.command({op:'clear-cache'}));await app.evaluate(()=>{globalThis.imageCalls=[];});await nav('独立目录');await page.locator('.scraper-record').click();await page.getByRole('button',{name:'下载来源图片',exact:true}).click();await page.getByRole('button',{name:'清空选择',exact:true}).click();await page.getByRole('checkbox',{name:'选择下载图片 2',exact:true}).check();await page.getByRole('button',{name:'创建图片任务（1）',exact:true}).click();await expect.poll(async()=>(await snapshot()).tasks.at(-1).state).toBe('complete');assert.deepEqual(await app.evaluate(()=>globalThis.imageCalls),['/t/p/original/good.jpg']);assert.equal((await snapshot()).tasks.at(-1).imageAssetIds.length,1);report.selectedScopeOnlyRequestsChosenImage=true;await shot('23-selected-image-complete.png');
 // A separate uncached job proves the actual desktop controls abort requests.
 await page.evaluate(()=>window.cinemaScraper.command({op:'clear-cache'}));await app.evaluate(()=>{globalThis.fixedFirst=true;globalThis.fixedLast=true;globalThis.holdGood=true;});await nav('独立目录');await page.locator('.scraper-record').click();await page.getByRole('button',{name:'下载来源图片',exact:true}).click();await confirmAll();await expect.poll(async()=>{const task=(await snapshot()).tasks.at(-1);return task.state==='downloading'&&task.imageResults?.[0].state==='complete';}).toBe(true);
 await images().getByRole('button',{name:'暂停',exact:true}).click();await expect.poll(()=>app.evaluate(()=>globalThis.imageAborts)).toBe(1);await images().getByRole('button',{name:'继续',exact:true}).click();await expect.poll(async()=>(await snapshot()).tasks.at(-1).state).toBe('downloading');await images().getByRole('button',{name:'取消任务',exact:true}).click();await expect.poll(()=>app.evaluate(()=>globalThis.imageAborts)).toBe(2);assert.deepEqual((await snapshot()).tasks.at(-1).imageResults.map(result=>result.state),['complete','pending','pending']);report.pauseAndCancelAbortWithPendingResults=true;
 assert.deepEqual(report.errors,[]);report.status='passed';
}catch(error){report.status='failed';report.failure=String(error);if(page)await shot('failure.png');throw error;}
finally{if(app)await close();report.closed=true;writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-c6-images.json'),JSON.stringify({out,status:report.status},null,2));}
console.log(JSON.stringify({out,status:report.status}));
