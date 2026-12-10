import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const env = { ...process.env };
const pathKey=Object.keys(env).find(key=>key.toLowerCase()==='path');
const inheritedPath=pathKey ? env[pathKey] : '';
for(const key of Object.keys(env).filter(key=>key.toLowerCase()==='path'))delete env[key];
env[process.platform==='win32'?'Path':'PATH']=[dirname(process.execPath),join(homedir(),'.cargo','bin'),inheritedPath].join(delimiter);
const sdk = env.ANDROID_HOME || join(env.LOCALAPPDATA || '', 'Android', 'Sdk');
if (existsSync(sdk)) {
  env.ANDROID_HOME = sdk;
  if (!env.NDK_HOME && existsSync(join(sdk, 'ndk'))) {
    const versions = readdirSync(join(sdk, 'ndk'), { withFileTypes: true }).filter(x => x.isDirectory()).map(x => x.name).sort((a,b) => a.localeCompare(b, undefined, { numeric: true }));
    if (versions.length) env.NDK_HOME = join(sdk, 'ndk', versions.at(-1));
  }
}
// On Windows launch the JS entry directly; do not pass user arguments through cmd.exe.
const entry = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const child = spawn(process.execPath, [entry, ...process.argv.slice(2)], { cwd: root, env, stdio: 'inherit', windowsHide: true });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
