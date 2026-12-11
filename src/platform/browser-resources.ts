/** Retire the former offline runtime cache without touching SQLite scores or other workers. */
export async function clearLegacyBrowserResources():Promise<void>{
 const tasks:Promise<unknown>[]=[];
 if('serviceWorker' in navigator)tasks.push(navigator.serviceWorker.getRegistrations().then(registrations=>Promise.all(registrations.filter(registration=>[registration.active,registration.waiting,registration.installing].some(worker=>worker&&new URL(worker.scriptURL).pathname==='/practice-resources-sw.js')).map(registration=>registration.unregister()))));
 if(globalThis.caches)tasks.push(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('youshengpu-runtime-')).map(key=>caches.delete(key)))));
 await Promise.allSettled(tasks);
}
