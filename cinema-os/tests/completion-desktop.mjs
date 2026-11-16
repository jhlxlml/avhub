import {resizeDesktop} from './desktop-window.mjs';
import {_electron,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});
const out=mkdtempSync(path.join(root,'build/cinema-os/completion-desktop-'));
const env={...process.env,CINEMA_TEST_PROFILE:path.join(out,'profile')};delete env.ELECTRON_RUN_AS_NODE;
const app=await _electron.launch({args:[path.join(root,'cinema-os/dev-electron/main.cjs')],env});
const errors=[],requests=[],report={kind:'real Electron / C0–C5 independent UI completion; synthetic data only',out,errors,requests,screenshots:[],soak:[],sizes:[]};
const page=await app.firstWindow();page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(/^https?:/.test(request.url()))requests.push(request.url());});
page.setDefaultTimeout(15000);
const nav=async(name)=>{await (name==='设置'?page.getByRole('button',{name,exact:true}):page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name,exact:true})).click();await page.evaluate(()=>scrollTo(0,0));};
const shot=async(name)=>{await page.screenshot({path:path.join(out,name)});report.screenshots.push(name);};
try{
 await expect(page.locator('.hero h1')).toBeVisible();
 assert.equal(await page.evaluate(()=>typeof window.cinemaReadOnly),'undefined');
 await nav('我的片单');await page.getByRole('button',{name:'重命名片单'}).click();await page.getByRole('textbox',{name:'片单名称'}).fill('在群山与海洋之间收藏那些值得反复回望的光影故事与漫长周末');await page.getByRole('button',{name:'保存片单名称'}).click();await shot('01-playlist-desktop.png');
 await page.getByRole('button',{name:'删除片单',exact:true}).click();await page.getByRole('button',{name:'确认删除片单'}).click();await page.getByRole('button',{name:'撤销片单更改'}).click();await expect(page.locator('.work-row:visible')).toHaveCount(3);
 await nav('设置');await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'播放',exact:true}).click();await page.getByRole('checkbox',{name:'继续上次进度'}).uncheck();await page.getByRole('textbox',{name:'截图目录标签'}).fill('Preview:/Desktop-shots');await shot('02-playback-settings.png');
 await nav('电视剧');await page.locator('.card-title').first().click();await page.getByRole('combobox',{name:'季选择'}).selectOption('2');await page.locator('.episode-list article').nth(1).getByRole('button',{name:/播放/}).click();await expect(page.locator('.player-heading')).toContainText('第 2 季');await page.getByRole('slider',{name:'播放进度'}).fill('77');await shot('03-episode-simulator.png');await page.getByRole('button',{name:'退出播放器'}).click();await page.getByRole('combobox',{name:'季选择'}).selectOption('2');await expect(page.locator('.episode-list article').nth(1).getByRole('progressbar')).toHaveAttribute('value','77');
 await nav('设置');await page.getByRole('navigation',{name:'设置分组'}).getByRole('button',{name:'性能',exact:true}).click();await page.getByRole('combobox',{name:'合成目录规模'}).selectOption('5000');await page.getByRole('button',{name:'采集当前 UI 诊断'}).click();await shot('04-ui-diagnostics.png');
 const cdp=await page.context().newCDPSession(page);await cdp.send('Performance.enable');
 const started=Date.now();
 while(Date.now()-started<60000){
  await nav('全部媒体');await expect(page.locator('.media-card:visible')).toHaveCount(48);await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));await nav('JAV 影像库');await nav('首页');
  const {metrics}=await cdp.send('Performance.getMetrics');
  report.soak.push({...Object.fromEntries(metrics.filter(metric=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','JSEventListeners'].includes(metric.name)).map(metric=>[metric.name,metric.value])),...await page.evaluate(()=>({at:Date.now(),heapBytes:performance.memory?.usedJSHeapSize??null,visibleImages:Array.from(document.images).filter(image=>image.checkVisibility()).length,dialogs:document.querySelectorAll('dialog[open]').length}))});
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 report.soakDurationMs=Date.now()-started;
 for(const [width,height] of [[1920,1080],[1440,900],[1280,720],[1024,768],[800,600],[608,400]]){
  const sizing=await resizeDesktop(app,width,height);assert.deepEqual(sizing.actual,{width,height});await expect.poll(()=>page.evaluate(()=>({width:innerWidth,height:innerHeight}))).toEqual({width,height});await nav('我的片单');
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await shot(`playlist-${width}x${height}.png`);
  await page.getByRole('button',{name:'新建片单',exact:true}).click();await page.getByRole('textbox',{name:'创建片单',exact:true}).fill('一个具有较长名称的独立预览片单');await expect.poll(()=>page.getByRole('dialog').evaluate(dialog=>{const rect=dialog.getBoundingClientRect();return rect.x>=0&&rect.y>=0&&rect.right<=innerWidth&&rect.bottom<=innerHeight;})).toBe(true);
  await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>Boolean(document.activeElement?.closest('dialog'))),true);await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);report.sizes.push({width,height,sizing,overflow:false,dialogInBounds:true});
 }
 await resizeDesktop(app,1280,720);await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1.5));await nav('设置');await expect.poll(()=>page.locator('.settings-content').evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true);await expect.poll(()=>page.locator('.settings-content').evaluate(element=>Array.from(element.querySelectorAll('input,select,button,.setting-row')).filter(item=>item.checkVisibility()).every(item=>item.getBoundingClientRect().right<=innerWidth&&item.scrollWidth<=item.clientWidth))).toBe(true);await shot('05-settings-150-percent-zoom.png');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);report.zoomFactor=1.5;
 const hash=createHash('sha256');
 const sourceFiles=readdirSync(path.join(root,'cinema-os/src'),{recursive:true}).filter(file=>/\.(tsx?|css)$/.test(file)).sort();
 sourceFiles.forEach(file=>hash.update(file).update(readFileSync(path.join(root,'cinema-os/src',file))));report.sourceSha256=hash.digest('hex');
 const built=createHash('sha256');readdirSync(path.join(root,'cinema-os/dist/assets')).sort().forEach(file=>built.update(file).update(readFileSync(path.join(root,'cinema-os/dist/assets',file))));report.builtAssetsSha256=built.digest('hex');
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);report.status='passed';
}catch(error){report.status='failed';report.failure=String(error);await shot('failure.png');throw error;}
finally{await app.close();report.closed=true;writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-completion.json'),JSON.stringify({out,status:report.status},null,2));}
console.log(JSON.stringify({out,status:report.status,soakDurationMs:report.soakDurationMs,samples:report.soak.length,screenshots:report.screenshots.length}));
