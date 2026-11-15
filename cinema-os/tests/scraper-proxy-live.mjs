// Opt-in real Electron HTTPS-through-HTTP/SOCKS5 acceptance. No TLS interception,
// credentials, source metadata, media, or changes to the user's proxy settings.
import {_electron,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {connect,createServer as createTcpServer} from 'node:net';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(fileURLToPath(new URL('../../',import.meta.url)));
mkdirSync(path.join(root,'build/cinema-os'),{recursive:true});
const out=mkdtempSync(path.join(root,'build/cinema-os/c6-proxy-live-'));
const env={...process.env,CINEMA_SCRAPER_HOME:path.join(out,'profile')};
['ELECTRON_RUN_AS_NODE','CINEMA_TMDB_TOKEN','CINEMA_DMM_API_ID','CINEMA_DMM_AFFILIATE_ID'].forEach(key=>delete env[key]);
const report={kind:'Real Electron custom HTTP CONNECT and SOCKS5 transport; not metadata or credentialed acceptance',at:new Date().toISOString(),credentialsSent:false,tlsInterception:false,sourceImagesDownloaded:0,tunnels:[]},sockets=new Set();
const proxy=createServer((_request,response)=>{response.writeHead(405);response.end();});
const socks=createTcpServer(client=>{
 sockets.add(client);client.on('close',()=>sockets.delete(client));client.on('error',()=>{});
 let pending=Buffer.alloc(0),greeted=false;
 const receive=chunk=>{
  pending=Buffer.concat([pending,chunk]);if(pending.length>1024){client.destroy();return;}
  if(!greeted){
   if(pending.length<2||pending.length<2+pending[1])return;
   if(pending[0]!==5||!pending.subarray(2,2+pending[1]).includes(0)){client.destroy();return;}
   pending=pending.subarray(2+pending[1]);greeted=true;client.write(Buffer.from([5,0]));
  }
  if(pending.length<5)return;
  if(pending[0]!==5||pending[1]!==1||pending[2]!==0||pending[3]!==3){client.destroy();return;}
  const length=7+pending[4];if(pending.length<length)return;
  const host=pending.subarray(5,5+pending[4]).toString('ascii'),port=pending.readUInt16BE(5+pending[4]);
  if(host!=='api.themoviedb.org'||port!==443){client.destroy();return;}
  client.removeListener('data',receive);const row={protocol:'socks5',destination:`${host}:${port}`,connected:false,upstreamBytes:0,downstreamBytes:0};report.tunnels.push(row);
  const upstream=connect({host,port});sockets.add(upstream);upstream.setTimeout(20000,()=>upstream.destroy());
  upstream.on('connect',()=>{row.connected=true;client.write(Buffer.from([5,0,0,1,127,0,0,1,0,0]));const head=pending.subarray(length);if(head.length){upstream.write(head);row.upstreamBytes+=head.length;}client.pipe(upstream);upstream.pipe(client);});
  client.on('data',chunk=>{row.upstreamBytes+=chunk.length;});upstream.on('data',chunk=>{row.downstreamBytes+=chunk.length;});
  upstream.on('error',error=>{row.error=error.code??'connection-error';client.destroy();});
  client.on('error',()=>upstream.destroy());client.on('close',()=>upstream.destroy());upstream.on('close',()=>{sockets.delete(upstream);client.destroy();});
 };
 client.on('data',receive);
});
proxy.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket));});
proxy.on('connect',(request,client,head)=>{
 if(request.url!=='api.themoviedb.org:443'){client.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
 const row={protocol:'http',destination:request.url,connected:false,upstreamBytes:0,downstreamBytes:0};report.tunnels.push(row);
 const upstream=connect({host:'api.themoviedb.org',port:443});sockets.add(upstream);
 upstream.setTimeout(20000,()=>upstream.destroy());
 upstream.on('connect',()=>{row.connected=true;client.write('HTTP/1.1 200 Connection Established\r\n\r\n');if(head.length)upstream.write(head);client.pipe(upstream);upstream.pipe(client);});
 client.on('data',chunk=>{row.upstreamBytes+=chunk.length;});upstream.on('data',chunk=>{row.downstreamBytes+=chunk.length;});
 upstream.on('error',error=>{row.error=error.code??'connection-error';client.destroy();});
 client.on('error',()=>upstream.destroy());client.on('close',()=>upstream.destroy());
 upstream.on('close',()=>{sockets.delete(upstream);client.destroy();});
});
let app;
try{
 await new Promise((resolve,reject)=>{proxy.once('error',reject);proxy.listen(0,'127.0.0.1',resolve);});
 await new Promise((resolve,reject)=>{socks.once('error',reject);socks.listen(0,'127.0.0.1',resolve);});
 app=await _electron.launch({args:[path.join(root,'cinema-os/dev-electron/scraper-main.cjs')],env,timeout:30000});
 const page=await app.firstWindow();await expect(page.getByRole('heading',{name:'搜索刮削',exact:true})).toBeVisible();
 for(const [protocol,server] of [['http',proxy],['socks5',socks]]){
 const settings={op:'network-settings',mode:'custom',proxy:`${protocol}://127.0.0.1:${server.address().port}`};
 const configured=await page.evaluate(input=>window.cinemaScraper.command(input),settings);assert.equal(configured.network.mode,'custom');
 const result=await page.evaluate(()=>window.cinemaScraper.command({op:'network-test',provider:'tmdb'}));
 report[protocol]=result.networkTest;assert.equal(result.networkTest.mode,'custom');assert.equal(result.networkTest.status,401);
 assert.ok(report.tunnels.some(row=>row.protocol===protocol&&row.connected&&row.upstreamBytes>0&&row.downstreamBytes>0),'No bidirectional HTTPS tunnel observed');
 }
 const reset=await page.evaluate(()=>window.cinemaScraper.command({op:'network-settings',mode:'direct',proxy:''}));assert.equal(reset.network.mode,'direct');report.resetToDirect=true;report.status='passed';
}catch(error){report.status='not-verified';report.error=error instanceof Error?error.message:String(error);process.exitCode=1;}
finally{
 if(app){const closed=app.waitForEvent('close',{timeout:20000});await app.evaluate(({app})=>{setTimeout(()=>app.quit(),0);});await closed;report.electronClosed=true;}
 sockets.forEach(socket=>socket.destroy());await new Promise(resolve=>proxy.close(resolve));await new Promise(resolve=>socks.close(resolve));report.proxyClosed=true;
 writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));writeFileSync(path.join(root,'build/cinema-os/latest-c6-proxy-live.json'),JSON.stringify({out,status:report.status},null,2));
}
console.log(JSON.stringify({out,...report}));
