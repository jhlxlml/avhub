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
const errors=[],requests=[],report={kind:'real Electron + real FastAPI / unified Cinema OS App UI',out,errors,requests,screenshots:[]};
const shot=async(page,name)=>{await page.screenshot({path:path.join(out,name)});report.screenshots.push(name);};
try{
 const page=await app.firstWindow();page.on('pageerror',error=>errors.push(error.message));
 await app.evaluate(()=>{
  const original=globalThis.fetch;globalThis.cinemaTestReads=[];
  globalThis.fetch=(input,options)=>{globalThis.cinemaTestReads.push({url:String(input),method:options?.method??'GET'});return original(input,options);};
 });
 page.setDefaultTimeout(15000);
 const nav=async(name)=>page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true}).click();
 await expect(page.locator('.hero')).toBeVisible({timeout:15000});
 await expect(page.locator('.feature-artwork-error')).toHaveCount(0);
 if(await page.locator('.feature-hero').count()){
  await expect(page.locator('.feature-hero')).toHaveAttribute('style',/data:image\/jpeg;base64,/);
  await expect(page.locator('.feature-thumbnail img').first()).toHaveAttribute('src',/^data:image\/jpeg;base64,/);
 }
 assert.equal(await page.evaluate(()=>typeof window.avhubDesktop),'undefined');
 report.security=await app.evaluate(({BrowserWindow})=>{const preferences=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();return {contextIsolation:preferences.contextIsolation,nodeIntegration:preferences.nodeIntegration,sandbox:preferences.sandbox};});
 assert.deepEqual(report.security,{contextIsolation:true,nodeIntegration:false,sandbox:true});
 await shot(page,'01-live-home.png');

 await nav('全部媒体');
 await expect(page.locator('.media-card')).toHaveCount(48);
 await expect(page.locator('.media-card.landscape').first()).toBeVisible();
 await page.getByRole('button',{name:'切换横竖封面',exact:true}).click();
 await expect(page.locator('.media-card.landscape')).toHaveCount(0);
 await page.getByRole('button',{name:'切换横竖封面',exact:true}).click();
 await expect(page.locator('.media-card.landscape').first()).toBeVisible();
 await expect(page.locator('.result-bar')).toContainText('125');
 await page.getByRole('button',{name:'下一页',exact:true}).click();await expect(page.locator('.media-card')).toHaveCount(48);await expect(page.locator('.pagination')).toContainText('2 / 3');
 await page.getByRole('button',{name:'下一页',exact:true}).click();await expect(page.locator('.media-card')).toHaveCount(29);
 await page.getByRole('button',{name:'切换为升序',exact:true}).click();await expect(page.locator('.media-card').first()).toHaveAttribute('data-media-id','live:media:1');
 await expect(page.locator('[data-media-id="live:media:1"] .poster img')).toHaveAttribute('src',/^data:image\/jpeg;base64,/);
 await shot(page,'02-live-library.png');

 await page.getByRole('textbox',{name:'媒体搜索'}).fill('作品 001');await expect(page.locator('.media-card')).toHaveCount(1);await page.locator('.card-title').click();
 await expect(page.locator('.detail-hero h1')).toHaveText('作品 001');await expect(page.locator('.detail-summary-meta')).toContainText('我的评分：4/5');await expect(page.locator('.detail-summary-meta')).toContainText('90 分钟');await expect(page.getByRole('group',{name:'我的评分'})).toBeVisible();await expect(page.getByRole('button',{name:'评分 4 星'})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('button',{name:'模拟播放',exact:true})).toHaveCount(0);await expect(page.locator('.detail-main-actions').getByRole('button',{name:'播放',exact:true})).toHaveCount(1);await expect(page.getByRole('button',{name:'去刮削中心',exact:true})).toBeVisible();await page.locator('.detail-main-actions').getByRole('button',{name:'作品更多操作',exact:true}).click();await expect(page.getByRole('button',{name:'恢复默认封面',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'在资源管理器中显示',exact:true})).toBeVisible();await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'媒体文件',exact:true}).click();await expect(page.locator('.detail-tab-section')).toContainText('Owned 001.mkv');await expect(page.locator('.detail-tab-section')).not.toContainText('快照');
 await shot(page,'03-live-detail.png');await page.getByRole('button',{name:'返回浏览',exact:true}).click();

 await nav('我的片单');await expect(page.getByRole('button',{name:'新建片单',exact:true})).toBeVisible();
 await nav('刮削中心');await expect(page.getByRole('button',{name:'独立目录',exact:true})).toBeVisible();await expect(page.getByRole('navigation',{name:'主导航'})).toBeVisible();
 await nav('媒体管理');await expect(page.getByRole('heading',{name:'媒体目录整理权限（默认只读）'})).toBeVisible();await expect(page.getByRole('button',{name:'添加媒体目录',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'扫描全部目录',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'重定位',exact:true}).first()).toBeVisible();await expect(page.getByRole('button',{name:'移除目录',exact:true}).first()).toBeVisible();await expect(page.getByLabel('允许永久删除').first()).toBeVisible();
 await page.getByRole('button',{name:'设置',exact:true}).click();await expect(page.getByText('本地媒体库')).toBeVisible();await expect(page.getByRole('combobox',{name:'合成目录规模'})).toHaveCount(0);
 assert.equal(await page.locator('.settings-filter-box').evaluate(el=>getComputedStyle(el).flexDirection),'row');
 await page.getByRole('textbox',{name:'筛选设置分组'}).fill('不存在的设置项xyz');await expect(page.getByText('未找到与「不存在的设置项xyz」匹配的设置项')).toBeVisible();await page.getByRole('button',{name:'清空搜索'}).first().click();
 await page.getByRole('textbox',{name:'筛选设置分组'}).fill('字幕字号');await page.locator('.settings-search-hit').first().click();await expect(page.getByLabel('字幕字号')).toBeVisible();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'播放',exact:true}).click();await expect(page.getByLabel('跳播模式')).toBeVisible();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'字幕',exact:true}).click();await expect(page.getByLabel('字幕字号')).toBeVisible();
 await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'快捷键',exact:true}).click();await expect(page.getByText('旋转画面')).toBeVisible();
 await nav('全部媒体');await page.getByRole('button',{name:'筛选',exact:true}).click();await expect(page.getByRole('dialog',{name:'筛选条件'})).toBeVisible();await expect(page.getByRole('group',{name:'观看状态'})).toBeVisible();await expect(page.getByRole('group',{name:'时长筛选'})).toBeVisible();await page.getByRole('button',{name:'关闭筛选',exact:true}).click();
 await page.getByRole('button',{name:'回收站记录',exact:true}).click();await page.getByRole('menuitem',{name:'全部回收记录',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('回收记录');await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'一键清除',exact:true}).click();
 await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].setContentSize(608,400);});await shot(page,'04-live-compact.png');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);

 report.blocked=await page.evaluate(async()=>{
  const paths=['/api/media/1/progress','/api/backup','https://example.com/api/media?page=1','//example.com/api/media?page=1','/api/media','/api/media?page=1&sort=added&sort=recent'];
  return Promise.all(paths.map(async p=>{try{await window.cinemaReadOnly.read(crypto.randomUUID(),p);return false;}catch{return true;}}));
 });assert.ok(report.blocked.every(Boolean));

 requests.push(...await app.evaluate(()=>globalThis.cinemaTestReads));assert.ok(requests.every(request=>request.method==='GET'&&new URL(request.url).hostname==='127.0.0.1'));

 const mutated=await page.evaluate(async()=>{
  const blocked=await Promise.all([
   window.cinemaReadOnly.mutate('DELETE','/api/media/1').then(()=>false,()=>true),
   window.cinemaReadOnly.mutate('PATCH','/api/media/1',{title:'blocked'}).then(()=>false,()=>true),
   window.cinemaReadOnly.mutate('POST','/api/file-operations/preview',{}).then(()=>false,()=>true),
   window.cinemaReadOnly.mutate('PUT','/api/media/1/cover',{dataUrl:'https://example.com/x.jpg'}).then(()=>false,()=>true),
  ]);
  const scanState=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/scan');
  const folderPage=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/roots/1/folders?page=1&page_size=48');
  const before=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1');
  await window.cinemaReadOnly.mutate('PUT','/api/media/1/favorite',{favorite:!before.favorite});
  await window.cinemaReadOnly.mutate('PATCH','/api/media/1',{rating:5});
  const pl=await window.cinemaReadOnly.mutate('POST','/api/playlists',{name:'C7-2 临时片单',media_id:1});
  await window.cinemaReadOnly.mutate('POST',`/api/playlists/${pl.id}/items/2`);
  await window.cinemaReadOnly.mutate('PUT',`/api/playlists/${pl.id}/items`,{media_ids:[2,1]});
  const after=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1');
  await window.cinemaReadOnly.mutate('DELETE',`/api/playlists/${pl.id}`);
  await window.cinemaReadOnly.mutate('PUT','/api/media/1/favorite',{favorite:Boolean(before.favorite)});
  await window.cinemaReadOnly.mutate('PATCH','/api/media/1',{rating:before.rating??null});
  const records=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/recycle-records?page=1');
  const denied=await window.cinemaReadOnly.fileOp({action:'recycle',id:1}).then(()=>false,()=>true);
  const catBefore=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1/catalog');
  await window.cinemaReadOnly.mutate('PUT','/api/media/1/catalog/bind',{media_type:'movie',year:2025,overview:'C7-3 bound overview'});
  const catAfter=await window.cinemaReadOnly.read(crypto.randomUUID(),'/api/media/1/catalog');
  return {blocked:blocked.every(Boolean),toggled:after.favorite!==before.favorite,rated:after.rating===5,playlistId:pl.id,hasRecords:Array.isArray(records.items),hasScan:scanState===null||typeof scanState.status==='string',hasFolders:Array.isArray(folderPage.items),denied,bound:!catBefore.bound&&catAfter.bound&&catAfter.year===2025};
 });
 assert.ok(mutated.blocked&&mutated.toggled&&mutated.rated&&mutated.playlistId>0&&mutated.hasRecords&&mutated.hasScan&&mutated.hasFolders&&mutated.denied&&mutated.bound);
 assert.deepEqual(errors,[]);report.status='passed';
}catch(error){report.status='failed';report.failure=String(error);try{report.bodyText=await app.windows()[0].locator('body').innerText({timeout:2000});}catch(e){report.bodyTextError=String(e);}throw error;}
finally{
 const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;
 const checked=spawnSync(process.env.AVHUB_PYTHON||'python',['-c',"import sqlite3,json,sys; db=sqlite3.connect(sys.argv[1]); db.row_factory=sqlite3.Row; print(json.dumps([dict(row) for row in db.execute('SELECT id,path,title,kind,series_id,favorite,rating,progress,watched,last_played FROM media ORDER BY id')]))",path.join(data,'library.db')],{cwd:root,env,windowsHide:true,encoding:'utf8'});
 assert.equal(checked.status,0,checked.stderr);assert.deepEqual(JSON.parse(checked.stdout),JSON.parse(readFileSync(path.join(out,'before.json'),'utf8')));report.indexUnchanged=true;
 writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-live.json'),JSON.stringify({out,status:report.status},null,2));
}
console.log(JSON.stringify({out,status:report.status,indexUnchanged:report.indexUnchanged}));
