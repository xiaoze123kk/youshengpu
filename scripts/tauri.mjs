import {spawn} from 'node:child_process';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdirSync} from 'node:fs';
import {nativeEnvironment} from './native-environment.mjs';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
let env;
try {env=nativeEnvironment(process.env,{android:process.argv.slice(2).includes('android')});}
catch(error) {console.error(error.message);process.exit(1);}
for(const key of ['TEMP','TMP','CARGO_HOME','CARGO_TARGET_DIR','GRADLE_USER_HOME','ANDROID_USER_HOME','ANDROID_AVD_HOME'])mkdirSync(env[key],{recursive:true});
// Child-only environment: the user's global Java and other projects remain unchanged.
const entry=join(root,'node_modules','@tauri-apps','cli','tauri.js');
const child=spawn(process.execPath,[entry,...process.argv.slice(2)],{cwd:root,env,stdio:'inherit',windowsHide:true});
child.on('error',error=>{console.error(error.message);process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??1;});
