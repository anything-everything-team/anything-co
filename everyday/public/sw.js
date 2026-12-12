const version="ac-everyday-0452e8f01caa", assets=new Set(["/","/style.css","/brand.css","/theme.js","/tools.css","/suite.css","/manrope.woff2","/scene.svg","/offline.js","/manifest.webmanifest","/logo.png","/icon.png","/pdf/","/pdf.js","/images/","/images.js","/wifi/","/wifi.js","/time/","/time.js","/receipts/","/receipts.js","/packing/","/packing.js"]);
self.addEventListener("install",event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll([...assets])).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("ac-everyday-")&&key!==version).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=="GET"||url.origin!==location.origin||!assets.has(url.pathname))return;
  event.respondWith(fetch(event.request).catch(()=>caches.open(version).then(cache=>cache.match(url.pathname))));
});
