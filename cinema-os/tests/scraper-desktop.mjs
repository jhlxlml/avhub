import {_electron,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});const out=mkdtempSync(path.join(root,'build/cinema-os/scraper-desktop-')),home=path.join(out,'profile');
const env={...process.env,CINEMA_SCRAPER_HOME:home};['ELECTRON_RUN_AS_NODE','CINEMA_TMDB_TOKEN','CINEMA_DMM_API_ID','CINEMA_DMM_AFFILIATE_ID'].forEach(key=>delete env[key]);
let app,page;const errors=[],rendererRequests=[],report={kind:'Real Electron C6 / offline UI + real local persistence and Windows encryption; no live source success claimed',out,errors,rendererRequests,screenshots:[]};
const nav=async(name)=>page.getByRole('navigation',{name:'独立刮削导航'}).getByRole('button',{name,exact:true}).click();
const shot=async(name)=>{await page.screenshot({path:path.join(out,name)});report.screenshots.push(name);};
const launch=async()=>{
 app=await _electron.launch({args:[path.join(root,'cinema-os/dev-electron/scraper-main.cjs')],env,timeout:30000});page=await app.firstWindow();page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(/^https?:/.test(request.url()))rendererRequests.push(request.url());});page.setDefaultTimeout(15000);
 await app.evaluate(()=>{globalThis.scraperNetworkAttempts=0;globalThis.fetch=async()=>{globalThis.scraperNetworkAttempts++;throw new Error('Offline desktop acceptance prohibits remote requests');};});
 await expect(page.getByRole('heading',{name:'搜索刮削',exact:true})).toBeVisible();
};
const close=async()=>{const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;app=null;};
try{
 await launch();
 report.security=await app.evaluate(({BrowserWindow,safeStorage})=>{const preferences=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();return {contextIsolation:preferences.contextIsolation,nodeIntegration:preferences.nodeIntegration,sandbox:preferences.sandbox,encryptionAvailable:safeStorage.isEncryptionAvailable()};});
 assert.equal(report.security.contextIsolation,true);assert.equal(report.security.nodeIntegration,false);assert.equal(report.security.sandbox,true);
 assert.deepEqual(await page.evaluate(()=>({formal:typeof window.avhubDesktop,readOnly:typeof window.cinemaReadOnly,node:typeof window.require})),{formal:'undefined',readOnly:'undefined',node:'undefined'});
 await page.getByRole('combobox',{name:'刮削媒体类型'}).selectOption('jav');await page.getByRole('textbox',{name:'真实候选搜索'}).fill('ｄｅｍｏ＿００１２３－ＣＤ０２');await expect(page.getByLabel('查询识别结果')).toContainText('DEMO-00123');await expect(page.getByLabel('查询识别结果')).toContainText('Part 2');await shot('05-jav-query-recognition.png');
 await page.getByRole('textbox',{name:'真实候选搜索'}).fill('FC2-PPV-1234567');await expect(page.getByLabel('查询识别结果')).toContainText('FC2');await expect(page.getByRole('button',{name:'搜索来源',exact:true})).toBeDisabled();assert.equal((await page.evaluate(()=>window.cinemaScraper.command({op:'snapshot'}))).tasks.length,0);
 await page.getByRole('textbox',{name:'真实候选搜索'}).fill('cid:');await expect(page.getByRole('alert')).toContainText('内容 ID');await expect(page.getByRole('button',{name:'搜索来源',exact:true})).toBeDisabled();await page.getByRole('combobox',{name:'刮削媒体类型'}).selectOption('movie');
 await page.getByRole('textbox',{name:'真实候选搜索'}).fill('无凭证请求样本');await page.getByRole('button',{name:'搜索来源',exact:true}).click();await expect(page.locator('.task:visible')).toContainText('Token');await expect(page.locator('.task:visible')).toContainText('失败');await shot('01-real-task-credentials-required.png');
 await nav('来源与配置');await expect(page.locator('main')).toContainText('尚未接入');await expect(page.locator('.tmdb-credit-logo')).toBeVisible();
 await page.getByRole('textbox',{name:'TMDB Token'}).fill('FAKE_TEST_SECRET_NOT_A_REAL_TOKEN');if(!report.security.encryptionAvailable)await page.getByRole('checkbox',{name:'记住凭证（Windows 加密）'}).uncheck();await page.getByRole('button',{name:'保存 TMDB 凭证'}).click();await expect(page.getByRole('textbox',{name:'TMDB Token'})).toHaveValue('');await expect(page.locator('main')).toContainText('已配置 · 待实际请求验证');
 if(report.security.encryptionAvailable){assert.ok(!readFileSync(path.join(home,'credentials.enc')).includes(Buffer.from('FAKE_TEST_SECRET_NOT_A_REAL_TOKEN')));report.encryptedCredentialBytes=readFileSync(path.join(home,'credentials.enc')).length;}
 const publicSnapshot=await page.evaluate(()=>window.cinemaScraper.command({op:'snapshot'}));assert.ok(!JSON.stringify(publicSnapshot).includes('FAKE_TEST_SECRET_NOT_A_REAL_TOKEN'));
 await page.getByRole('button',{name:'清除 TMDB 凭证'}).click();await expect(page.locator('main')).toContainText('待配置凭证');await shot('02-sources-and-secure-config.png');
 await nav('独立目录');await page.getByLabel('独立刮削资料文件').setInputFiles({name:'owned-metadata.nfo',mimeType:'application/xml',buffer:Buffer.from('<movie><title>独立虚构作品</title><num>DEMO-C6</num><plot>原简介</plot><runtime>90</runtime><actor><name>虚构演员</name><alias>演示别名</alias></actor><custom>未知字段保留</custom></movie>')});
 await expect(page.locator('.scraper-record')).toHaveCount(1);await page.locator('.scraper-record').click();await expect(page.locator('.scraper-record-heading h2')).toHaveText('独立虚构作品');await page.getByRole('button',{name:'人工更正'}).click();await page.getByRole('textbox',{name:'简介',exact:true}).fill('');await page.getByRole('button',{name:'保存人工字段'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('main')).toContainText('人工锁定');
 await page.getByRole('button',{name:'导出 JSON',exact:true}).click();await expect(page.locator('main')).toContainText('已导出');await page.getByRole('button',{name:'导出 NFO',exact:true}).click();
 const exports=path.join(home,'scrape-data/exports');await expect.poll(()=>readdirSync(exports).length).toBe(2);const exported=JSON.parse(readFileSync(path.join(exports,readdirSync(exports).find(file=>file.endsWith('.json'))),'utf8'));assert.equal(exported.fields.overview,'');assert.equal(exported.manualEdits.overview,'');assert.equal(exported.fields.durationSeconds,5400);assert.equal(exported.fields.cast[0].aliases[0],'演示别名');
 await shot('03-independent-record-and-export.png');
 await assert.rejects(()=>page.evaluate(()=>window.cinemaScraper.command({op:'reveal-export',id:'../../library.db'})),/无效/);
 report.idBefore=exported.id;report.mainNetworkAttempts=await app.evaluate(()=>globalThis.scraperNetworkAttempts);assert.equal(report.mainNetworkAttempts,0);await close();await launch();await nav('独立目录');await expect(page.locator('.scraper-record')).toHaveCount(1);await page.locator('.scraper-record').click();const reopened=await page.evaluate(()=>window.cinemaScraper.command({op:'snapshot'}));assert.equal(reopened.records[0].id,report.idBefore);assert.equal(reopened.records[0].manualEdits.overview,'');report.restartRetainsIdentityAndManualValues=true;
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(608,400));await nav('来源与配置');await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await shot('04-compact-sources.png');
 assert.deepEqual(errors,[]);assert.deepEqual(rendererRequests,[]);report.status='passed';
}catch(error){report.status='failed';report.failure=String(error);if(page)await shot('failure.png');throw error;}
finally{if(app)await close();report.closed=true;writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-scraper.json'),JSON.stringify({out,status:report.status},null,2));}
console.log(JSON.stringify({out,status:report.status,restart:report.restartRetainsIdentityAndManualValues}));
