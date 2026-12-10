import {execFileSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

// This small independent APK exists only to cause real AudioManager focus competition.
const root='D:/youshengpu-test/audio-focus-probe';
const sdk=process.env.ANDROID_HOME||'D:/有声谱/.cache/android-sdk';
const java=process.env.YOUSHENGPU_JAVA_HOME||'C:/Program Files/JetBrains/IntelliJ IDEA 2024.3.7.1/jbr';
const tools=path.join(sdk,'build-tools/36.0.0'),platform=path.join(root,'android.jar');
const fixture=fileURLToPath(new URL('./fixtures/android-focus-probe/',import.meta.url));
const env={...process.env,TEMP:root,TMP:root};
function run(executable,args){execFileSync(executable,args,{cwd:root,env,stdio:'inherit'});}
for(const directory of [root,path.join(root,'classes'),path.join(root,'dex')])mkdirSync(directory,{recursive:true});
copyFileSync(path.join(sdk,'platforms/android-36/android.jar'),platform);
for(const name of ['AndroidManifest.xml','FocusService.java','AppendDex.java'])copyFileSync(path.join(fixture,name),path.join(root,name));
run(path.join(java,'bin/javac.exe'),['-encoding','UTF-8','-source','8','-target','8','-classpath',platform,'-d','classes','FocusService.java']);
const classes=readdirSync(path.join(root,'classes/com/youshengpu/focusprobe')).filter(name=>name.endsWith('.class')).map(name=>path.join(root,'classes/com/youshengpu/focusprobe',name));
run(path.join(java,'bin/java.exe'),['-cp',path.join(tools,'lib/d8.jar'),'com.android.tools.r8.D8','--min-api','29','--lib',platform,'--output',path.join(root,'dex'),...classes]);
run(path.join(tools,'aapt2.exe'),['link','-o','probe-unsigned.apk','--manifest','AndroidManifest.xml','-I',platform]);
run(path.join(java,'bin/java.exe'),['AppendDex.java','probe-unsigned.apk','dex/classes.dex']);
run(path.join(tools,'zipalign.exe'),['-f','4','probe-unsigned.apk','probe-aligned.apk']);
const keystore=path.join(root,'debug.keystore');
if(!existsSync(keystore))run(path.join(java,'bin/keytool.exe'),['-genkeypair','-keystore',keystore,'-storepass','android','-keypass','android','-alias','androiddebugkey','-keyalg','RSA','-keysize','2048','-validity','3650','-dname','CN=Android Debug,O=Youshengpu Test,C=CN']);
run(path.join(java,'bin/java.exe'),['-jar',path.join(tools,'lib/apksigner.jar'),'sign','--ks',keystore,'--ks-pass','pass:android','--key-pass','pass:android','--out','focus-probe.apk','probe-aligned.apk']);
run(path.join(java,'bin/java.exe'),['-jar',path.join(tools,'lib/apksigner.jar'),'verify','focus-probe.apk']);
const artifact=fileURLToPath(new URL('../artifacts/b0/android-focus-probe/',import.meta.url));
mkdirSync(artifact,{recursive:true});copyFileSync(path.join(root,'focus-probe.apk'),path.join(artifact,'focus-probe.apk'));
writeFileSync(path.join(artifact,'build.json'),JSON.stringify({purpose:'independent Android AudioManager focus competitor; not production app',sdk:36,targetSdk:29,artifact:path.join(artifact,'focus-probe.apk')},null,2));
console.log(path.join(artifact,'focus-probe.apk'));
