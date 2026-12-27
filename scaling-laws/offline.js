const prefix='scaling-laws:'+self.registration.scope+':',version=prefix+'9f9bf8ab20ce';
const files=['index.html','icon-180.png','icon-192.png','icon-512.png','icon-maskable-512.png','manifest.webmanifest'].map(file=>new URL(file,self.registration.scope).href);
self.addEventListener('install',e=>e.waitUntil((async()=>{const store=await caches.open(version);await store.addAll(files);await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==version)await caches.delete(name);await clients.claim()})()));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const url=new URL(e.request.url);
 if(!url.href.startsWith(self.registration.scope))return;
 url.search='';url.hash='';
 const key=url.href===self.registration.scope?files[0]:url.href;
 if(!files.includes(key))return;
 e.respondWith((async()=>{
   const store=await caches.open(version);
   if(key===files[0]){try{const fresh=await fetch(e.request);if(fresh.ok){await store.put(key,fresh.clone());return fresh}}catch{}}
   return await store.match(key)||fetch(e.request)
 })())
});