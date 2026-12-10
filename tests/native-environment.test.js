import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseJavaHome} from '../scripts/native-environment.mjs';

test('Android subprocess chooses explicit supported Java without changing inherited global Java',()=>{
  const env={JAVA_HOME:'jdk8',YOUSHENGPU_JAVA_HOME:'jbr21'};
  const picked=chooseJavaHome(env,['jdk18'],home=>({jdk8:8,jdk18:18,jbr21:21})[home]);
  assert.equal(picked,'jbr21');assert.equal(env.JAVA_HOME,'jdk8');
});
test('ignores inherited Java8 and selects installed supported candidate',()=>{
  assert.equal(chooseJavaHome({JAVA_HOME:'jdk8'},['missing','jdk18'],home=>({jdk8:8,jdk18:18})[home]),'jdk18');
});
test('an explicit invalid Java override reports a concrete error rather than using a different runtime',()=>{
  assert.throws(()=>chooseJavaHome({YOUSHENGPU_JAVA_HOME:'jdk8'},['jdk21'],home=>({jdk8:8,jdk21:21})[home]),/YOUSHENGPU_JAVA_HOME/);
  assert.throws(()=>chooseJavaHome({},[],()=>undefined),/JDK 17/);
});

import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {javaMajor,javaCandidates,nativeEnvironment} from '../scripts/native-environment.mjs';

test('Java release discovery checks compiler, version and malformed or missing files',()=>{
 const root=mkdtempSync(join(tmpdir(),'youshengpu-jdk-test-'));
 try {
  assert.equal(javaMajor(root),undefined);
  mkdirSync(join(root,'bin'));writeFileSync(join(root,'bin','javac.exe'),'');
  assert.equal(javaMajor(root),undefined);
  writeFileSync(join(root,'release'),'invalid');assert.equal(javaMajor(root),undefined);
  writeFileSync(join(root,'release'),'JAVA_VERSION="1.8.0_504"');assert.equal(javaMajor(root),8);
  writeFileSync(join(root,'release'),'JAVA_VERSION="21.0.7"');assert.equal(javaMajor(root),21);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('native subprocess merges Path keys and selects explicit Java and the pinned project NDK without mutating caller',()=>{
 const root=mkdtempSync(join(tmpdir(),'youshengpu-env-test-'));
 try {
  const jdk=join(root,'jdk21');mkdirSync(join(jdk,'bin'),{recursive:true});writeFileSync(join(jdk,'bin','javac.exe'),'');writeFileSync(join(jdk,'release'),'JAVA_VERSION="21.0.7"');
  const sdk=join(root,'sdk');mkdirSync(join(sdk,'ndk','9.9'),{recursive:true});mkdirSync(join(sdk,'ndk','28.2'),{recursive:true});
  const original={JAVA_HOME:'inherited-jdk8',YOUSHENGPU_JAVA_HOME:jdk,ANDROID_HOME:sdk,Path:'first-path',PATH:'second-path'};
  const environment=nativeEnvironment(original,{android:true});
  assert.equal(original.JAVA_HOME,'inherited-jdk8');assert.equal(original.NDK_HOME,undefined);
  assert.equal(environment.JAVA_HOME,jdk);assert.equal(environment.NDK_HOME,join(sdk,'ndk','28.2.13676358'));
  assert.equal(Object.keys(environment).filter(k=>k.toLowerCase()==='path').length,1);
  assert.match(environment.Path,/first-path/);assert.match(environment.Path,/second-path/);
  const explicit=nativeEnvironment({...original,NDK_HOME:'D:\\explicit-ndk'});assert.equal(explicit.NDK_HOME,'D:\\explicit-ndk');
  assert(nativeEnvironment({ANDROID_HOME:root}));assert(nativeEnvironment({ANDROID_HOME:join(root,'missing')}));
  mkdirSync(join(root,'Java','installedJdk'),{recursive:true});assert(javaCandidates({ProgramFiles:root}).includes(join(root,'Java','installedJdk')));
  assert(Array.isArray(javaCandidates({ProgramFiles:join(root,'missing')})));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('project native downloads, Android directories and temporary output stay on D despite inherited C paths',()=>{
 const env=nativeEnvironment({LOCALAPPDATA:'C:\\Users\\PC\\AppData\\Local',CARGO_HOME:'C:\\Users\\PC\\.cargo',GRADLE_USER_HOME:'C:\\Users\\PC\\.gradle',TEMP:'C:\\Temp',TMP:'C:\\Temp',ANDROID_HOME:'C:\\Android',RUSTUP_HOME:'C:\\Users\\PC\\.rustup'});
 for(const key of ['CARGO_HOME','CARGO_TARGET_DIR','RUSTUP_HOME','TEMP','TMP','GRADLE_USER_HOME','ANDROID_HOME','ANDROID_SDK_ROOT','ANDROID_NDK_HOME','ANDROID_USER_HOME','ANDROID_AVD_HOME'])assert.match(env[key],/^D:[\\/]/i,key+' must remain on D');
});



test('missing explicit Java is rejected and Unix-style PATH remains available to subprocesses',()=>{
 assert.throws(()=>chooseJavaHome({YOUSHENGPU_JAVA_HOME:'missing'},[],()=>undefined),/YOUSHENGPU_JAVA_HOME/);
 const env=nativeEnvironment({Path:'existing-path'},{platform:'linux'});
 assert.match(env.PATH,/existing-path/);assert.equal(env.Path,undefined);
});

test('default compiler caches use physical ASCII D paths to avoid Android linker response-file encoding failures',()=>{
 const env=nativeEnvironment({});
 for (const key of ['CARGO_HOME','RUSTUP_HOME','CARGO_TARGET_DIR','TEMP','GRADLE_USER_HOME','YOUSHENGPU_ANDROID_BUILD_ROOT']) assert.match(env[key],/^D:\\youshengpu-tools[\\/]/,key);
});
