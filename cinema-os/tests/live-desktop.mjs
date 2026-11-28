import assert from 'node:assert/strict';
import {_electron,expect} from '@playwright/test';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});
const out=mkdtempSync(path.join(root,'build/cinema-os/live-desktop-')),data=path.join(out,'data');
const env={...process.env,AVHUB_DATA_DIR:data,AVHUB_APP_HOME:out,AVHUB_HEADLESS_TEST:'1',AVHUB_SMOKE_TEST:'0'};delete env.ELECTRON_RUN_AS_NODE;
const seeded=spawnSync(process.env.AVHUB_PYTHON||'python',['scripts/python-runtime.py','cinema-os/tests/seed-live.py'],{cwd:root,env,windowsHide:true,encoding:'utf8'});
assert.equal(seeded.status,0,seeded.stderr);
const app=await _electron.launch({args:[root,'--cinema-read-only'],cwd:root,env,timeout:60000});
const errors=[],requests=[],report={kind:'real Electron + real FastAPI / isolated index-only fixtures',out,errors,requests,screenshots:[]};
const shot=async(page,name)=>{await page.screenshot({path:path.join(out,name)});report.screenshots.push(name);};
try{
 const page=await app.firstWindow();page.on('pageerror',error=>errors.push(error.message));
 await app.evaluate(()=>{
  const original=globalThis.fetch;globalThis.cinemaTestReads=[];
  globalThis.fetch=(input,options)=>{globalThis.cinemaTestReads.push({url:String(input),method:options?.method??'GET'});return original(input,options);};
 });
 page.setDefaultTimeout(15000);
 const nav=async(name)=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true}).click();
 await expect(page.locator('.media-card')).toHaveCount(48);
 await expect(page.locator('.library-meta')).toContainText('125');
 assert.equal(await page.evaluate(()=>typeof window.avhubDesktop),'undefined');
 report.security=await app.evaluate(({BrowserWindow})=>{const preferences=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();return {contextIsolation:preferences.contextIsolation,nodeIntegration:preferences.nodeIntegration,sandbox:preferences.sandbox};});
 assert.deepEqual(report.security,{contextIsolation:true,nodeIntegration:false,sandbox:true});
 await page.getByRole('button',{name:'下一页',exact:true}).click();await expect(page.locator('.media-card')).toHaveCount(48);await expect(page.locator('.pagination')).toContainText('2 / 3');
 await page.getByRole('button',{name:'下一页',exact:true}).click();await expect(page.locator('.media-card')).toHaveCount(29);
 await page.getByRole('combobox',{name:'排序',exact:true}).selectOption('name');await page.getByRole('button',{name:'切换为升序',exact:true}).click();await expect(page.locator('.media-card').first()).toHaveAttribute('data-media-id','live:media:1');
 await expect(page.locator('[data-media-id="live:media:1"] .poster img')).toHaveAttribute('src',/^data:image\/jpeg;base64,/);
 await shot(page,'01-live-library.png');
 await page.getByRole('button',{name:'继续观看',exact:true}).click();await expect(page.locator('.library-meta')).toContainText('41');
 await page.getByRole('combobox',{name:'媒体类型',exact:true}).selectOption('movie');await expect(page.locator('.library-meta')).toContainText('36');
 await page.getByRole('button',{name:'我的收藏',exact:true}).click();await page.getByRole('combobox',{name:'媒体类型',exact:true}).selectOption('episode');await expect(page.locator('.library-meta')).toContainText('7');
 await nav('继续观看');await expect(page.getByRole('combobox',{name:'媒体类型',exact:true})).toHaveValue('movie');await expect(page.locator('.library-meta')).toContainText('36');
 await page.getByRole('button',{name:'一键清除',exact:true}).click();await expect(page.locator('.library-meta')).toContainText('41');
 await nav('全部媒体');await page.getByRole('textbox',{name:'媒体搜索'}).fill('作品 001');await expect(page.locator('.media-card')).toHaveCount(1);await page.locator('.card-title').click();
 await expect(page.locator('.detail-hero h1')).toHaveText('作品 001');await expect(page.locator('.detail-summary-meta')).toContainText('我的评分：4/5');await expect(page.locator('.detail-summary-meta')).toContainText('90 分钟');
 await expect(page.getByRole('button',{name:'模拟播放',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'原生播放',exact:true})).toHaveCount(1);
 await page.getByRole('button',{name:'媒体文件',exact:true}).click();await expect(page.locator('.detail-tab-section')).toContainText('Owned 001.mkv');await expect(page.locator('.detail-tab-section')).not.toContainText('快照');
 await shot(page,'02-live-detail.png');await page.getByRole('button',{name:'返回浏览',exact:true}).click();
 await nav('全部媒体');await page.getByRole('button',{name:'一键清除',exact:true}).click();await page.getByRole('combobox',{name:'根目录',exact:true}).selectOption('1');await page.getByRole('button',{name:'目录',exact:true}).click();await page.getByRole('button',{name:/nested/}).click();await expect(page.locator('.media-card')).toHaveCount(3);await page.getByRole('checkbox',{name:'包含子目录'}).uncheck();await expect(page.locator('.library-meta')).toContainText('3');await page.getByRole('button',{name:'目录',exact:true}).click();await expect(page.locator('.live-directory')).toHaveCount(0);
 await nav('电视剧');await expect(page.locator('.live-series-grid > button')).toHaveCount(1);await page.locator('.live-series-grid > button').click();await expect(page.locator('.media-card')).toHaveCount(15);await page.getByRole('combobox',{name:'季选择'}).selectOption('unknown');await expect(page.locator('.media-card')).toHaveCount(1);await page.locator('.card-title').click();
 const identity=await page.evaluate(async()=>await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/125'));assert.equal(identity.id,125);assert.equal(identity.episode,15);assert.equal(identity.kind,'episode');
 await expect(page.locator('.detail-hero h1')).toHaveText('隔离剧集');await shot(page,'03-live-episode.png');
 report.blocked=await page.evaluate(async()=>{
  const paths=['/api/media/1/progress','/api/backup','https://example.com/api/media?page=1','//example.com/api/media?page=1','/api/media','/api/media?page=1&sort=added&sort=recent'];
  return Promise.all(paths.map(async path=>{try{await window.cinemaReadOnly.read(crypto.randomUUID(),path);return false;}catch{return true;}}));
 });assert.ok(report.blocked.every(Boolean));
 await nav('全部媒体');await page.getByRole('button',{name:'一键清除',exact:true}).click();await page.getByRole('textbox',{name:'媒体搜索'}).fill('不存在的作品');await expect(page.getByRole('heading',{name:'没有符合条件的媒体'})).toBeVisible();
 await page.getByRole('textbox',{name:'媒体搜索'}).fill('作品 001');await page.getByRole('textbox',{name:'媒体搜索'}).fill('作品 002');await expect(page.locator('.media-card')).toHaveCount(1);await expect(page.locator('.card-title')).toHaveText('作品 002');

 await page.getByRole('button',{name:'一键清除',exact:true}).click();await page.getByRole('combobox',{name:'根目录',exact:true}).selectOption('2');await expect(page.getByRole('heading',{name:'没有符合条件的媒体'})).toBeVisible();await expect(page.getByRole('combobox',{name:'根目录',exact:true})).toContainText('不可访问');
 await page.getByRole('button',{name:'一键清除',exact:true}).click();
 await app.evaluate(()=>{const previous=globalThis.fetch;globalThis.fetch=(input,options)=>new URL(String(input)).pathname==='/api/media'?Promise.resolve(new Response('{}',{status:503,headers:{'content-type':'application/json'}})):previous(input,options);globalThis.cinemaRestoreFetch=()=>{globalThis.fetch=previous;};});
 await page.getByRole('textbox',{name:'媒体搜索'}).fill('故障');await expect(page.getByRole('alert')).toContainText('503');await app.evaluate(()=>globalThis.cinemaRestoreFetch());await page.getByRole('button',{name:'重试',exact:true}).click();await expect(page.getByRole('heading',{name:'没有符合条件的媒体'})).toBeVisible();
 await app.evaluate(()=>{const previous=globalThis.fetch;globalThis.fetch=async(input,options)=>{if(new URL(String(input)).pathname==='/api/media')await new Promise(resolve=>setTimeout(resolve,1500));return previous(input,options);};globalThis.cinemaRestoreFetch=()=>{globalThis.fetch=previous;};});
 await page.getByRole('textbox',{name:'媒体搜索'}).fill('作品');await page.getByRole('button',{name:'取消读取',exact:true}).click();await expect(page.getByRole('alert')).toContainText('读取已取消');await app.evaluate(()=>globalThis.cinemaRestoreFetch());await page.getByRole('button',{name:'重试',exact:true}).click();await expect(page.locator('.media-card')).toHaveCount(48);
 await app.evaluate(()=>{const previous=globalThis.fetch;globalThis.fetch=(input,options)=>new URL(String(input)).pathname==='/api/health'?Promise.resolve(new Response(JSON.stringify({api_protocol:2,build_id:'wrong'}),{headers:{'content-type':'application/json'}})):previous(input,options);globalThis.cinemaRestoreFetch=()=>{globalThis.fetch=previous;};});
 await page.getByRole('button',{name:'刷新媒体库'}).click();await expect(page.getByRole('alert')).toContainText('版本不匹配');await app.evaluate(()=>globalThis.cinemaRestoreFetch());await page.getByRole('button',{name:'重试连接'}).click();await expect(page.locator('.media-card')).toHaveCount(48);
 await page.getByRole('textbox',{name:'媒体搜索'}).fill('作品 002');await expect(page.locator('.media-card')).toHaveCount(1);
 await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setContentSize(608,400);});await shot(page,'04-live-compact.png');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 requests.push(...await app.evaluate(()=>globalThis.cinemaTestReads));assert.ok(requests.every(request=>request.method==='GET'&&new URL(request.url).hostname==='127.0.0.1'));
 // Verify C7-2 personal-state & playlist mutations + bridge allowlist, then restore fixture state.
 const mutated=await page.evaluate(async()=>{
  const blocked=await Promise.all([
   window.cinemaReadOnly.mutate('DELETE','/api/media/1').then(()=>false,()=>true),
   window.cinemaReadOnly.mutate('PATCH','/api/media/1',{title:'blocked'}).then(()=>false,()=>true),
   window.cinemaReadOnly.mutate('POST','/api/file-operations/preview',{}).then(()=>false,()=>true),
  ]);
  const before=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1');
  await window.cinemaReadOnly.mutate('PUT','/api/media/1/favorite',{favorite:!before.favorite});
  await window.cinemaReadOnly.mutate('PATCH','/api/media/1',{rating:5});
  const pl=await window.cinemaReadOnly.mutate('POST','/api/playlists',{name:'C7-2 临时片单',media_id:1});
  const after=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1');
  await window.cinemaReadOnly.mutate('DELETE',`/api/playlists/${pl.id}`);
  await window.cinemaReadOnly.mutate('PUT','/api/media/1/favorite',{favorite:Boolean(before.favorite)});
  await window.cinemaReadOnly.mutate('PATCH','/api/media/1',{rating:before.rating??null});
  return {blocked:blocked.every(Boolean),toggled:after.favorite!==before.favorite,rated:after.rating===5,playlistId:pl.id};
 });
 assert.ok(mutated.blocked&&mutated.toggled&&mutated.rated&&mutated.playlistId>0);
 const fileCheck=await page.evaluate(async()=>{
  const records=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/recycle-records?page=1');
  const denied=await window.cinemaReadOnly.fileOp({action:'recycle',id:1}).then(()=>false,()=>true);
  const catBefore=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1/catalog');
  await window.cinemaReadOnly.mutate('PUT','/api/media/1/catalog/bind',{media_type:'movie',year:2025,overview:'C7-3 bound overview'});
  const catAfter=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1/catalog');
  return {hasRecords:Array.isArray(records.items),denied,bound:!catBefore.bound&&catAfter.bound&&catAfter.year===2025};
 });
 assert.ok(fileCheck.hasRecords&&fileCheck.denied&&fileCheck.bound);
 assert.deepEqual(errors,[]);report.status='passed';
}catch(error){report.status='failed';report.failure=String(error);try{report.bodyText=await app.windows()[0].locator('body').innerText({timeout:2000});}catch(e){report.bodyTextError=String(e);}throw error;}
finally{
 const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;
 const checked=spawnSync(process.env.AVHUB_PYTHON||'python',['-c',"import sqlite3,json,sys; db=sqlite3.connect(sys.argv[1]); db.row_factory=sqlite3.Row; print(json.dumps([dict(row) for row in db.execute('SELECT id,path,title,kind,series_id,favorite,rating,progress,watched,last_played FROM media ORDER BY id')]))",path.join(data,'library.db')],{cwd:root,env,windowsHide:true,encoding:'utf8'});
 assert.equal(checked.status,0,checked.stderr);assert.deepEqual(JSON.parse(checked.stdout),JSON.parse(readFileSync(path.join(out,'before.json'),'utf8')));report.indexUnchanged=true;
 writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-live.json'),JSON.stringify({out,status:report.status},null,2));
}
console.log(JSON.stringify({out,status:report.status,indexUnchanged:report.indexUnchanged}));
