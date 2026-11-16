import {resizeDesktop} from './desktop-window.mjs';
import {_electron as electron,expect} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../../',import.meta.url));
const out=path.join(root,'build','cinema-os',`desktop-${new Date().toISOString().replaceAll(/[:.]/g,'-')}`);
mkdirSync(out,{recursive:true});
const env={...process.env,CINEMA_TEST_PROFILE:path.join(out,'profile')};delete env.ELECTRON_RUN_AS_NODE;
const started=performance.now();
const app=await electron.launch({args:[path.join(root,'cinema-os','dev-electron','main.cjs')],env,timeout:30000});
const processHandle=app.process();
const page=await app.firstWindow();await resizeDesktop(app,1440,900);await expect.poll(()=>page.evaluate(()=>({width:innerWidth,height:innerHeight}))).toEqual({width:1440,height:900});
await page.emulateMedia({reducedMotion:'reduce'});
page.setDefaultTimeout(15000);
const errors=[],externalRequests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))externalRequests.push(r.url());});
const results={kind:'real Electron / isolated synthetic UI',startedAt:new Date().toISOString(),out,platform:process.platform,versions:{},screenshots:[],windowSizes:[],errors};
const nav=async(name)=>{await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true}).click();await page.evaluate(()=>scrollTo(0,0));};
const shot=async(name)=>{
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).filter(img=>{const r=img.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0&&r.width>0;}).map(img=>img.decode().catch(()=>{})));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 const png=await app.evaluate(async({BrowserWindow})=>{const win=BrowserWindow.getAllWindows()[0];return (await win.webContents.capturePage()).toPNG().toString('base64');});
 writeFileSync(path.join(out,`${name}.png`),Buffer.from(png,'base64'));results.screenshots.push(`${name}.png`);
};
try{
 await expect(page.locator('.hero h1')).toBeVisible();
 await expect.poll(()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].isVisible())).toBe(true);
 results.firstHeadingMs=Math.round(performance.now()-started);
 results.versions=await app.evaluate(()=>process.versions);
 results.security=await app.evaluate(({BrowserWindow,app})=>{const w=BrowserWindow.getAllWindows()[0];const p=w.webContents.getLastWebPreferences();return {contextIsolation:p.contextIsolation,nodeIntegration:p.nodeIntegration,sandbox:p.sandbox,visible:w.isVisible(),userData:app.getPath('userData'),windows:BrowserWindow.getAllWindows().length};});
 assert.equal(results.security.contextIsolation,true);assert.equal(results.security.nodeIntegration,false);assert.equal(results.security.sandbox,true);assert.ok(results.security.userData.startsWith(out));
 await shot('01-home-1440');const firstFeature=await page.locator('.feature-hero').getAttribute('data-feature-id');await page.getByRole('button',{name:'下一部精选',exact:true}).click();await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',firstFeature);await shot('01b-home-next-feature-1440');await page.getByRole('button',{name:'上一部精选',exact:true}).click();
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'首页',exact:true}).click();await expect(page.getByRole('checkbox',{name:'自动切换精选作品'})).toBeChecked();await page.getByRole('slider',{name:'精选自动切换间隔'}).fill('5');await page.getByRole('checkbox',{name:'鼠标悬停时暂停精选轮播'}).uncheck();await page.getByRole('checkbox',{name:'焦点位于精选区域时暂停轮播'}).uncheck();await shot('01c-home-rotation-settings-1440');
 await nav('首页');await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus());const beforeAuto=await page.locator('.feature-hero').getAttribute('data-feature-id');await expect(page.locator('.feature-hero')).not.toHaveAttribute('data-feature-id',beforeAuto,{timeout:8000});await shot('01d-home-auto-advanced-1440');results.homeAutoRotation={intervalSeconds:5,realTimer:true,advanced:true};await page.getByRole('button',{name:'暂停精选轮播',exact:true}).click();
 await page.emulateMedia({reducedMotion:'no-preference'});const beforeFade=await page.locator('.feature-hero').getAttribute('data-feature-id');await page.getByRole('button',{name:'下一部精选',exact:true}).click();await expect(page.locator('.feature-hero')).toHaveAttribute('data-transition-state','fading');const outgoing=page.locator('.feature-backdrop-outgoing');await expect.poll(()=>outgoing.evaluate(element=>Number(getComputedStyle(element).opacity))).toBeLessThan(.95);const fadeOpacity=await outgoing.evaluate(element=>Number(getComputedStyle(element).opacity));assert.ok(fadeOpacity>0&&fadeOpacity<1);await shot('01e-home-fade-mid-1440');await expect(page.locator('.feature-hero')).toHaveAttribute('data-transition-state','idle');await expect(outgoing).toHaveCount(0);assert.notEqual(await page.locator('.feature-hero').getAttribute('data-feature-id'),beforeFade);await shot('01f-home-fade-complete-1440');results.homeFade={realAnimation:true,durationMs:500,sampledOpacity:fadeOpacity,completed:true};await page.emulateMedia({reducedMotion:'reduce'});


 await nav('全部媒体');await expect(page.locator('.media-card')).toHaveCount(48);await shot('02-library-1440');await nav('继续观看');await expect(page.getByRole('heading',{name:'继续观看',exact:true})).toHaveCount(1);await shot('02a-continue-title-1440');
 await page.getByRole('group',{name:'当前集合媒体类型',exact:true}).getByRole('button',{name:'电影',exact:true}).click();await expect(page.getByRole('heading',{name:'继续观看',exact:true})).toBeVisible();await expect(page.locator('.media-card:visible')).toHaveCount(4);await shot('02e-continue-movies-1440');
 await nav('我的收藏');await page.getByRole('group',{name:'当前集合媒体类型',exact:true}).getByRole('button',{name:'电视剧',exact:true}).click();await expect(page.getByRole('heading',{name:'我的收藏',exact:true})).toBeVisible();await expect(page.locator('.media-card:visible')).toHaveCount(1);await shot('02f-favorite-series-1440');
 await nav('继续观看');await expect(page.getByRole('group',{name:'当前集合媒体类型',exact:true}).getByRole('button',{name:'电影',exact:true})).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:'一键清除',exact:true}).click();await expect(page.locator('.media-card:visible')).toHaveCount(22);results.scopedCollections={continueMovies:4,favoriteSeries:1,independentState:true,clearRetainsCollection:true};await nav('全部媒体');
 const firstPoster=await page.locator('.media-card:visible').first().boundingBox();assert.ok(firstPoster.y<260);results.collectionFirstPosterY=firstPoster.y;
 await page.getByRole('button',{name:'筛选',exact:true}).click();await page.getByRole('button',{name:'目录',exact:true}).click();await expect(page.locator('.folder-strip:visible')).toHaveCount(1);await shot('02b-library-expanded-1440');
 await page.getByRole('button',{name:'目录',exact:true}).click();await expect(page.locator('.folder-strip:visible')).toHaveCount(0);await page.getByRole('button',{name:'筛选',exact:true}).click();
 await page.getByRole('button',{name:'筛选 FHD',exact:true}).click();await page.getByRole('combobox',{name:'排序',exact:true}).selectOption('duration');await page.getByRole('button',{name:'切换为升序',exact:true}).click();await expect(page.locator('.media-card:visible')).toHaveCount(15);await expect(page.locator('.media-card:visible').first()).toHaveAttribute('data-media-id','preview-1');await shot('02c-resolution-sorting-1440');await page.getByRole('textbox',{name:'媒体搜索'}).fill('长日');await shot('02d-active-conditions-1440');await page.getByRole('button',{name:'一键清除',exact:true}).click();await expect(page.getByRole('group',{name:'已选条件'})).toHaveCount(0);await expect(page.locator('.media-card:visible')).toHaveCount(48);
 await page.getByRole('button',{name:'全部分辨率',exact:true}).click();await page.getByRole('combobox',{name:'排序',exact:true}).selectOption('added');await page.getByRole('button',{name:'切换为降序',exact:true}).click();

 await page.getByRole('textbox',{name:'媒体搜索'}).fill('寂静轨道');await page.locator('.card-title').first().click();await shot('03-movie-detail-1440');
 await nav('电视剧');await page.locator('.card-title').first().click();await page.getByLabel('季选择').selectOption('2');await shot('04-series-detail-1440');
 await nav('JAV 影像库');await shot('05-jav-library-1440');await page.getByRole('textbox',{name:'番号或演员搜索'}).fill('DEMO-105');await page.locator('.card-title').first().click();await shot('06-jav-detail-1440');
 await page.getByRole('button',{name:'影像画廊',exact:true}).click();await shot('06c-jav-gallery-1440');await page.getByRole('button',{name:'查看完整封面',exact:true}).click();await shot('06d-gallery-viewer-1440');await page.keyboard.press('Escape');await page.getByRole('button',{name:'媒体文件',exact:true}).click();await shot('06e-jav-files-1440');await page.getByRole('button',{name:'来源与字段',exact:true}).click();await shot('06f-jav-sources-1440');await page.getByRole('button',{name:'作品概览',exact:true}).click();
await page.getByText('更多作品资料',{exact:true}).click();await shot('06b-jav-extra-fields-1440');await page.getByText('更多作品资料',{exact:true}).click();
 await page.getByRole('button',{name:'作品更多操作'}).click();await page.getByRole('button',{name:'重新刮削'}).click();await shot('07-scrape-search-1440');await page.getByRole('button',{name:'搜索候选'}).click();await shot('08-match-results-1440');await page.locator('.candidate').first().click();await page.getByRole('checkbox',{name:/我已核对候选身份/}).check();await page.getByRole('button',{name:'预览将更新的资料'}).click();await shot('09-field-review-1440');await page.keyboard.press('Escape');
 await nav('刮削中心');await page.getByRole('button',{name:'创建批量演示'}).click();await page.locator('.task').first().getByRole('button',{name:'推进演示状态'}).click();await shot('10-batch-tasks-1440');
 await nav('演员');await page.locator('.actor-tile').first().click();await shot('11-actor-1440');
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'外观',exact:true}).click();await shot('12-settings-1440');
 await nav('媒体管理');await shot('13-management-1440');
 await nav('首页');await page.getByRole('button',{name:'模拟播放',exact:true}).first().click();await shot('14-player-1440');await page.getByLabel('呈现模式').selectOption('independent');await shot('15-native-console-1440');
 await nav('首页');
 for(const [width,height] of [[1920,1080],[1440,900],[1280,720],[1024,768],[800,600],[608,400]]){
  const sizing=await resizeDesktop(app,width,height);assert.deepEqual(sizing.actual,{width,height});
  await expect.poll(()=>page.evaluate(()=>({width:innerWidth,height:innerHeight}))).toEqual({width,height});
  const layout=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,dpr:devicePixelRatio}));
  assert.ok(layout.scrollWidth<=layout.width,`Home overflow at ${width}`);
  await shot(`home-${width}x${height}`);
  await page.getByRole('button',{name:'自定义首页'}).click();
  const box=await page.getByRole('dialog').boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1);
  await page.keyboard.press('Tab');assert.ok(await page.getByRole('dialog').evaluate(el=>el.contains(document.activeElement)));
  await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
  await nav('JAV 影像库');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await shot(`jav-${width}x${height}`);
  await nav('首页');results.windowSizes.push({...layout,sizing,dialogInBounds:true,focusContained:true});
 }
 const compact=async(name)=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} overflow`);await shot(`compact-${name}-608x400`);};
 await nav('电影');await page.locator('.card-title:visible').first().click();await compact('movie');
 await nav('电视剧');await page.locator('.card-title:visible').first().click();await compact('series');
 await nav('JAV 影像库');await page.locator('.card-title:visible').first().click();await compact('jav-detail');await page.getByRole('button',{name:'影像画廊',exact:true}).click();await compact('jav-gallery');await page.getByRole('button',{name:'查看完整封面',exact:true}).click();await shot('compact-gallery-viewer-608x400');await page.keyboard.press('Escape');await page.getByRole('button',{name:'媒体文件',exact:true}).click();await compact('jav-files');await page.getByRole('button',{name:'来源与字段',exact:true}).click();await compact('jav-sources');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.getByRole('button',{name:'作品概览',exact:true}).click();
 await page.getByRole('button',{name:'作品更多操作'}).click();await page.getByRole('button',{name:'重新刮削'}).click();await shot('compact-scrape-608x400');await page.getByRole('button',{name:'搜索候选'}).click();await shot('compact-candidates-608x400');await page.keyboard.press('Escape');
 await nav('刮削中心');await page.getByRole('button',{name:'任务中心',exact:true}).click();await compact('tasks');
 await nav('演员');await page.locator('.actor-tile').first().click();await compact('actor');
 await page.getByRole('button',{name:'设置',exact:true}).click();await compact('settings');await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'首页',exact:true}).click();await compact('home-rotation-settings');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await nav('媒体管理');await compact('management');
 await nav('首页');await page.getByRole('button',{name:'模拟播放',exact:true}).first().click();await compact('player');
 await resizeDesktop(app,1440,900);await expect.poll(()=>page.evaluate(()=>({width:innerWidth,height:innerHeight}))).toEqual({width:1440,height:900});
 await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'媒体库',exact:true}).click();
 const largeStart=performance.now();await page.getByRole('combobox',{name:'合成目录规模'}).selectOption('5000');await nav('全部媒体');await expect(page.locator('.media-card')).toHaveCount(48);results.generate5000AndNavigateMs=Math.round(performance.now()-largeStart);
 results.largeCatalog=await page.evaluate(()=>({cards:document.querySelectorAll('.media-card').length,images:document.querySelectorAll('.poster img').length,heapBytes:performance.memory?.usedJSHeapSize??null}));
 results.uiScrollFrames=await page.evaluate(()=>new Promise(resolve=>{const intervals=[];let previous;const tick=now=>{if(previous!==undefined)intervals.push(now-previous);previous=now;scrollBy(0,30);if(intervals.length<60)requestAnimationFrame(tick);else{const sorted=intervals.toSorted((a,b)=>a-b);resolve({samples:intervals.length,medianMs:sorted[30],p95Ms:sorted[56],maxMs:sorted.at(-1),kind:'UI requestAnimationFrame cadence, NOT decoded video frames'});}};requestAnimationFrame(tick);}));
 await page.evaluate(()=>scrollTo(0,0));
 await shot('16-library-5000');
 await page.getByRole('button',{name:'切换主题'}).click();
 await nav('首页');await expect(page.locator('.feature-thumbnail')).toHaveCount(5);await shot('17-home-light-1440');
 await nav('全部媒体');await page.getByRole('textbox',{name:'媒体搜索'}).fill('');await shot('18-library-light-1440');
 await page.locator('.card-title:visible').first().click();const headerBack=page.locator('.topbar').getByRole('button',{name:'返回浏览',exact:true});await expect(headerBack).toHaveText('');await expect(page.locator('main').getByRole('button',{name:'返回浏览',exact:true})).toHaveCount(0);await shot('18b-movie-detail-light-1440');await page.getByRole('button',{name:'收起或展开导航',exact:true}).click();await shot('18c-movie-detail-light-collapsed-1440');await headerBack.click();await expect(page.getByRole('heading',{name:'全部媒体',exact:true})).toBeVisible();await page.getByRole('button',{name:'收起或展开导航',exact:true}).click();

 await nav('只读快照');await shot('19-snapshot-empty-1440');
 await page.getByLabel('选择快照文件',{exact:true}).setInputFiles({name:'desktop-sample.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({schemaVersion:1,items:[{mediaType:'jav',title:'桌面快照样本',number:'TEST-001',maker:'样本片商',cast:[{name:'样本人物',aliases:['测试别名']}],parts:['sample-a.mkv','sample-b.mkv'],rating:0,poster:'https://example.com/unselected.jpg'}]}))});
 await expect(page.getByRole('heading',{name:'准备预览 1 条资料'})).toBeVisible();await shot('20-snapshot-review-1440');
 await page.getByRole('button',{name:'开始只读预览'}).click();await page.locator('[data-snapshot-list] .card-title').click();await expect(page.getByRole('heading',{name:'桌面快照样本',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'作品更多操作'})).toHaveCount(0);await shot('21-snapshot-jav-detail-1440');
 await resizeDesktop(app,608,400);await expect.poll(()=>page.evaluate(()=>({width:innerWidth,height:innerHeight}))).toEqual({width:608,height:400});await shot('22-snapshot-jav-detail-608x400');await page.getByRole('button',{name:'返回浏览'}).click();await shot('23-snapshot-library-608x400');
 results.readOnlySnapshot={fixture:'owned synthetic JSON buffer, no user files',records:1,externalImagesBlocked:true,mutatingActionsAbsent:true};
 results.externalRequests=externalRequests;assert.deepEqual(externalRequests,[]);
 const popups=await page.evaluate(()=>{const w=window.open('https://example.com');return w===null;});assert.equal(popups,true);
 results.popupDenied=popups;
 assert.deepEqual(errors,[]);
 results.status='passed';
}catch(error){results.status='failed';results.failure=String(error.stack||error);await page.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});throw error;}
finally{await app.close();results.closed=true;results.processExited=processHandle.exitCode!==null;writeFileSync(path.join(out,'report.json'),JSON.stringify(results,null,2));writeFileSync(path.join(root,'build','cinema-os','latest-desktop.json'),JSON.stringify({out,status:results.status},null,2));console.log(JSON.stringify(results,null,2));}
