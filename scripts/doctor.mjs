import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const sdk = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const checks = [
  ['Node', process.execPath, ['--version']],
  ['Rust', join(homedir(), '.cargo', 'bin', 'rustc.exe'), ['--version']],
  ['Cargo', join(homedir(), '.cargo', 'bin', 'cargo.exe'), ['--version']],
  ['Java', process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java.exe') : 'java', ['--version']],
  ['Android adb', join(sdk, 'platform-tools', 'adb.exe'), ['version']],
];
let missing = false;
for (const [name, command, args] of checks) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
  const ok = result.status === 0;
  missing ||= !ok;
  console.log(`${ok ? 'OK' : 'MISSING'} ${name}: ${ok ? (result.stdout || result.stderr).trim().split('\n')[0] : result.error?.message || result.stderr}`);
}
console.log(`Android SDK: ${sdk}`);
console.log(`Android NDK: ${existsSync(join(sdk, 'ndk')) ? 'installed' : 'missing'}`);
console.log('本命令只检查工具是否可执行，不代表安装包或真机验收通过。');
process.exitCode = missing ? 1 : 0;
