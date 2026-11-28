import assert from 'node:assert/strict';
import {_electron,expect} from '@playwright/test';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {generateTestMedia} from '../../electron/test/media-pool.mjs';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});
const out=mkdtempSync(path.join(root,'build/cinema-os/live-playback-')),data=path.join(out,'data'),mediaDir=path.join(out,'media');
mkdirSync(data,{recursive:true});mkdirSync(mediaDir,{recursive:true});
const sample=path.join(mediaDir,'Sample.mp4');
assert.equal(generateTestMedia(['-v','error','-f','lavfi','-i','testsrc2=s=640x360:r=25','-f','lavfi','-i','sine=f=700:r=48000','-t','24','-c:v','libx264','-preset','ultrafast','-g','50','-pix_fmt','yuv420p','-c:a','aac',sample]).status,0);
const beforeHash=createHash('sha256').update(readFileSync(sample)).digest('hex');

const env={...process.env,AVHUB_DATA_DIR:data,AVHUB_APP_HOME:out,AVHUB_HEADLESS_TEST:'0',AVHUB_SMOKE_TEST:'0'};
delete env.ELECTRON_RUN_AS_NODE;delete env.NODE_OPTIONS;

const seeded=spawnSync(process.env.AVHUB_PYTHON||'python',['scripts/python-runtime.py','cinema-os/tests/seed-live-playback.py',data,sample],{cwd:root,env,windowsHide:true,encoding:'utf8'});
assert.equal(seeded.status,0,seeded.stderr);

const app=await _electron.launch({args:[root,'--cinema-read-only'],cwd:root,env,timeout:60000});
const errors=[],report={kind:'real Electron + FastAPI + MPV / isolated media-pool fixture',out,errors,status:'running'};
try{
 const page=await app.firstWindow();
 page.on('pageerror',err=>errors.push(err.message));
 page.setDefaultTimeout(20000);
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'全部媒体',exact:true}).click();
 await expect(page.locator('.media-card')).toHaveCount(1,{timeout:15000});
 await page.locator('.card-title').click();
 await expect(page.getByRole('button',{name:'原生播放',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'原生播放',exact:true}).click();
 await expect(page.getByRole('button',{name:'关闭播放',exact:true})).toBeVisible({timeout:20000});
 await page.waitForTimeout(4500);
 await page.getByRole('button',{name:'关闭播放',exact:true}).click();
 await expect(page.getByRole('button',{name:'关闭播放',exact:true})).toHaveCount(0,{timeout:15000});
 assert.deepEqual(errors,[]);
 report.status='passed';
}catch(err){
 report.status='failed';report.failure=String(err);
 console.error('TRY_FAILED:',err);
 try{console.error('BODY_ON_FAIL:',await app.windows()[0].locator('body').innerText({timeout:2000}));}catch{}
 throw err;
}finally{
 const closed=app.waitForEvent('close',{timeout:20000});
 await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});
 await closed;
 if(report.status==='passed'){
  const check=spawnSync(process.env.AVHUB_PYTHON||'python',['-c',"import sqlite3,json,sys; db=sqlite3.connect(sys.argv[1]); row=db.execute('SELECT progress, last_played FROM media WHERE id=1').fetchone(); print(json.dumps({'progress':row[0],'last_played':row[1]}))",path.join(data,'library.db')],{cwd:root,env,windowsHide:true,encoding:'utf8'});
  assert.equal(check.status,0,check.stderr);
  const saved=JSON.parse(check.stdout);
  report.saved=saved;
  assert.ok(saved.progress>0,`Expected persisted progress > 0, got ${saved.progress}`);
 }
 const afterHash=createHash('sha256').update(readFileSync(sample)).digest('hex');
 assert.equal(afterHash,beforeHash,'Source video bytes must remain untouched');
 writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
}
console.log(JSON.stringify(report));
