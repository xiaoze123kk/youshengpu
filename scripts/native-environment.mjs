import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {join,delimiter,dirname} from 'node:path';
import {homedir} from 'node:os';

export function chooseJavaHome(environment,candidates,versionOf) {
  const override=environment.YOUSHENGPU_JAVA_HOME;
  if(override) {
    if((versionOf(override)??0)<17)throw new Error('YOUSHENGPU_JAVA_HOME 必须指向 JDK 17 或更新版本');
    return override;
  }
  for(const candidate of [environment.JAVA_HOME,...candidates])if(candidate&&(versionOf(candidate)??0)>=17)return candidate;
  throw new Error('Android 构建需要 JDK 17 或更新版本；请设置本次命令的 YOUSHENGPU_JAVA_HOME');
}
export function javaMajor(home) {
  try {
    if(!existsSync(join(home,'bin','javac.exe')))return undefined;
    const version=readFileSync(join(home,'release'),'utf8').match(/^JAVA_VERSION="([\d.]+)/m)?.[1];
    if(!version)return undefined;
    const parts=version.split('.').map(Number);return parts[0]===1?parts[1]:parts[0];
  }catch{return undefined;}
}
export function javaCandidates(environment) {
  const directories=[join(environment.ProgramFiles||'C:\\Program Files','Java'),join(homedir(),'.jdks')];
  return directories.flatMap(directory=>{
    try{return readdirSync(directory,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>join(directory,e.name));}catch{return [];}
  });
}
function onD(value) {return typeof value==='string'&&/^D:[\\/]/i.test(value);}
function projectPath(value,fallback) {return onD(value)?value:fallback;}
export function nativeEnvironment(original,{android=false,platform=process.platform}={}) {
  const environment={...original};
  const cacheRoot=projectPath(original.YOUSHENGPU_CACHE_ROOT,'D:\\youshengpu-tools');
  const directories={
    CARGO_HOME:join(cacheRoot,'cargo-home'),
    CARGO_TARGET_DIR:join(cacheRoot,'native-target'),
    RUSTUP_HOME:join(cacheRoot,'rustup'),
    TEMP:join(cacheRoot,'android-temp'),
    TMP:join(cacheRoot,'android-temp'),
    GRADLE_USER_HOME:join(cacheRoot,'gradle'),
    ANDROID_HOME:'D:\\youshengpu-native\\.cache\\android-sdk',
    ANDROID_USER_HOME:'D:\\youshengpu-native\\.cache\\android-user',
    ANDROID_AVD_HOME:'D:\\youshengpu-native\\.cache\\android-avd',
    YOUSHENGPU_GRADLE_PROJECT_CACHE:join(cacheRoot,'gradle-project-cache'),
    YOUSHENGPU_ANDROID_BUILD_ROOT:join(cacheRoot,'android-build'),
    npm_config_cache:join(cacheRoot,'npm-cache'),
  };
  for(const [key,fallback]of Object.entries(directories))environment[key]=projectPath(original[key],fallback);
  environment.ANDROID_SDK_ROOT=environment.ANDROID_HOME;
  environment.ANDROID_EMULATOR_HOME=environment.ANDROID_USER_HOME;
  environment.NDK_HOME=projectPath(original.NDK_HOME,join(environment.ANDROID_HOME,'ndk','28.2.13676358'));
  environment.ANDROID_NDK_HOME=environment.NDK_HOME;
  environment.ANDROID_NDK_ROOT=environment.NDK_HOME;
  const pathKeys=Object.keys(environment).filter(key=>key.toLowerCase()==='path');
  const inherited=pathKeys.map(key=>environment[key]).filter(Boolean).join(delimiter);
  pathKeys.forEach(key=>delete environment[key]);
  const entries=[dirname(process.execPath),join(homedir(),'.cargo','bin')];
  if(android) {
    environment.JAVA_HOME=chooseJavaHome(environment,javaCandidates(environment),javaMajor);
    entries.unshift(join(environment.JAVA_HOME,'bin'));
    const javaHome=join(cacheRoot,'android-java-user');
    environment.JAVA_TOOL_OPTIONS=[original.JAVA_TOOL_OPTIONS,`-Duser.home=${javaHome}`,`-Djava.io.tmpdir=${environment.TEMP}`].filter(Boolean).join(' ');
    environment.GRADLE_OPTS=[original.GRADLE_OPTS,`-Djava.io.tmpdir=${environment.TEMP}`].filter(Boolean).join(' ');
  }
  environment[platform==='win32'?'Path':'PATH']=[...entries,inherited].join(delimiter);
  return environment;
}
