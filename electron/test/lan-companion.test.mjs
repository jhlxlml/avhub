import assert from 'node:assert/strict';
import test from 'node:test';
import {LanCompanionServer} from '../dist/lanCompanion.js';

test('LanCompanionServer enforces PIN auth, proxies MPV remote commands, and rotates PIN cleanly',async()=>{
 const calls=[];
 let bossHidden=false;
 const srv=new LanCompanionServer({
  origin:'http://127.0.0.1:9',
  token:'test-token',
  playback:async(action,input)=>{
   calls.push({action,input});
   if(action==='snapshot')return {session:'sess-1',mediaId:42,title:'Demo Film',properties:{'time-pos':120,duration:600,pause:false,mute:false,volume:85,speed:1}};
   return {ok:true};
  },
  onBossHide:()=>{bossHidden=true;},
 });

 assert.equal(srv.status().running,false);
 const started=await srv.start();
 assert.equal(started.running,true);
 assert.ok(started.port>0);
 assert.match(started.pin,/^\d{6}$/);
 const base=`http://127.0.0.1:${started.port}`;

 try{
  const unauth=await fetch(`${base}/companion/api/status`);
  assert.equal(unauth.status,401);

  const badAuth=await fetch(`${base}/companion/api/auth`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:'000000'})});
  assert.equal(badAuth.status,401);

  const okAuth=await fetch(`${base}/companion/api/auth`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:started.pin})});
  assert.equal(okAuth.status,200);
  const setCookie=okAuth.headers.get('set-cookie')||'';
  assert.ok(setCookie.includes('avhub_companion='));
  const cookie=setCookie.split(';')[0];

  const statusRes=await fetch(`${base}/companion/api/status`,{headers:{Cookie:cookie}});
  assert.equal(statusRes.status,200);
  const statusJson=await statusRes.json();
  assert.equal(statusJson.active,true);
  assert.equal(statusJson.title,'Demo Film');
  assert.equal(statusJson.volume,85);

  const pauseRes=await fetch(`${base}/companion/api/remote`,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'toggle-pause'})});
  assert.equal(pauseRes.status,200);
  assert.ok(calls.some(c=>c.action==='toggle-pause'));

  const bossRes=await fetch(`${base}/companion/api/remote`,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'boss-hide'})});
  assert.equal(bossRes.status,200);
  assert.equal(bossHidden,true);

  const rotated=srv.rotatePin();
  assert.match(rotated.pin,/^\d{6}$/);
  const staleRes=await fetch(`${base}/companion/api/status`,{headers:{Cookie:cookie}});
  assert.equal(staleRes.status,401);
 }finally{
  const stopped=await srv.stop();
  assert.equal(stopped.running,false);
 }
});
