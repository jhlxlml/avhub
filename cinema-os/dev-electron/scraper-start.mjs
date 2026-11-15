import {spawn} from 'node:child_process';
import electron from 'electron';
import {fileURLToPath} from 'node:url';
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
const child=spawn(electron,[fileURLToPath(new URL('scraper-main.cjs',import.meta.url))],{env,stdio:'inherit',windowsHide:false});
child.once('exit',code=>{process.exitCode=code??1;});child.once('error',error=>{console.error(error.message);process.exitCode=1;});
