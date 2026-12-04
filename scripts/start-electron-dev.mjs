import {developmentIndependentRuntime} from './development-independent-runtime.mjs';
// Development startup for AVHub Cinema OS with independent MPV playback.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..'),require=createRequire(import.meta.url);
const independentCandidate=developmentIndependentRuntime(root,process.env.AVHUB_MPV_RUNTIME_CANDIDATE);
if(independentCandidate){
 const {independentRuntimeLayout}=require('../electron/dist/independentRuntimeLayout.js'),{NativeRuntime}=require('../electron/dist/nativeRuntime.js');
 const selected=independentRuntimeLayout(root,false,'',independentCandidate);
 const status=await new NativeRuntime(()=>selected.executable,selected.manifest).check(true);
 if(!status.available)throw new Error(status.reason);
 console.log('独立 MPV · 已校验开发运行库 '+independentCandidate);
}
if(process.argv.includes('--check'))process.exit(0);
const env={...process.env,...(independentCandidate?{AVHUB_MPV_RUNTIME_CANDIDATE:independentCandidate}:{})};
delete env.ELECTRON_RUN_AS_NODE;
const child=spawn(require('electron'),['.'],{cwd:root,env,stdio:'inherit',windowsHide:false});
child.once('error',error=>{console.error(error.message);process.exitCode=1;});
child.once('exit',(code,signal)=>{process.exitCode=code??(signal?1:0);});
