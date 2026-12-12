// Real MPV runtime smoke test for the generated avhub_ui.lua controller.
// Runs mpv.exe with --vo=null --ao=null and fails on any Lua syntax or runtime error.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {connect} from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';

const require=createRequire(import.meta.url);
const {independentControllerForTheme}=require('../dist/independentController.js');
const {nativeThemeColors}=require('../dist/nativeTheme.js');
const {independentInput}=require('../dist/independentInput.js');

const mpvPath=path.resolve('bin/mpv/mpv.exe');
if(!existsSync(mpvPath)){
 console.log('SKIP: bin/mpv/mpv.exe not present.');
 process.exit(0);
}

const dir=await mkdtemp(path.join(os.tmpdir(),'avhub-lua-smoke-'));
const luaFile=path.join(dir,'avhub_ui.lua');
const inputFile=path.join(dir,'input.conf');
const pipe=`\\\\.\\pipe\\avhub-lua-smoke-${randomBytes(8).toString('hex')}`;

await writeFile(luaFile,independentControllerForTheme(nativeThemeColors('dark'),'fast'),'utf8');
await writeFile(inputFile,independentInput(5),'utf8');

let output='';
const child=spawn(mpvPath,[
 '--no-config','--load-scripts=no','--idle=yes','--vo=null','--ao=null','--no-audio','--no-video',
 `--script=${luaFile}`,`--input-conf=${inputFile}`,`--input-ipc-server=${pipe}`,'--msg-level=all=warn,avhub_ui=error'
],{windowsHide:true,stdio:['ignore','pipe','pipe']});
child.stdout.on('data',d=>{output+=String(d);});
child.stderr.on('data',d=>{output+=String(d);});

const exited=new Promise(resolve=>child.once('exit',code=>resolve(code)));
let socket=null;
try{
 const deadline=Date.now()+8000;
 while(Date.now()<deadline){
  try{
   socket=await new Promise((resolve,reject)=>{
    const s=connect(pipe);
    s.once('error',reject);
    s.once('connect',()=>{s.removeListener('error',reject);resolve(s);});
   });
   break;
  }catch{await delay(30);}
 }
 assert.ok(socket,'Failed to connect to MPV IPC pipe');
 let seq=0;
 const send=cmd=>new Promise((resolve,reject)=>{
  const id=++seq;
  let buf='';
  const onData=chunk=>{
   buf+=String(chunk);
   for(const line of buf.split('\n')){
    if(!line.trim())continue;
    try{
     const msg=JSON.parse(line);
     if(msg.request_id===id){socket.off('data',onData);resolve(msg);}
    }catch{}
   }
  };
  socket.on('data',onData);
  socket.write(JSON.stringify({command:cmd,request_id:id})+'\n');
  setTimeout(()=>{socket.off('data',onData);reject(new Error('IPC timeout: '+JSON.stringify(cmd)));},3000);
 });
 // Exercise script-messages handled by avhub_ui.lua
 for(const cmd of [
  ['script-message-to','avhub_ui','title','Smoke Test Video'],
  ['script-message-to','avhub_ui','toast','测试通知','1.5','info'],
  ['script-message-to','avhub_ui','seek-policy','smart'],
  ['script-message-to','avhub_ui','seek-relative','5'],
  ['script-message-to','avhub_ui','show-settings'],
  ['script-message-to','avhub_ui','capture','pending'],
  ['script-message-to','avhub_ui','capture','saved'],
 ]){
  const res=await send(cmd);
  assert.equal(res.error,'success',`MPV command failed: ${JSON.stringify(cmd)} -> ${JSON.stringify(res)}`);
 }
 await delay(150);
 await send(['quit']).catch(()=>{});
 await Promise.race([exited,delay(3000)]);
}finally{
 socket?.destroy();
 if(child.exitCode===null)child.kill();
 await rm(dir,{recursive:true,force:true}).catch(()=>{});
}

assert.doesNotMatch(output,/stack traceback|attempt to call|attempt to index|syntax error|error loading script/i,`Lua runtime/syntax error detected:\n${output}`);
console.log('Independent Lua controller real MPV smoke passed: zero Lua syntax or runtime errors.');
