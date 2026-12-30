/* MK Admin service worker: network first for the admin's own files (always the latest version, and the Cloudflare
   Access sign-in still works), the last good copy only when offline. Nothing else is touched: GitHub, Firebase and the
   MapKoon server go straight to the network and are never stored. */
var CACHE='mk-admin-v4',SHELL=['./','manifest.json','icon-192.png','icon-512.png','qrcode.js'];
self.addEventListener('install',function(e){self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function(c){return Promise.all(SHELL.map(function(u){
    return fetch(u,{credentials:'include'}).then(function(r){if(r.ok&&r.type==='basic') return c.put(u,r);}).catch(function(){});}));}));});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(ks){
  return Promise.all(ks.filter(function(k){return k!==CACHE&&k.indexOf('mk-admin-')===0;}).map(function(k){return caches.delete(k);}));}).then(function(){return self.clients.claim();}));});
self.addEventListener('fetch',function(e){var q=e.request,u=new URL(q.url);
  if(q.method!=='GET'||u.origin!==location.origin||u.pathname.indexOf('/admin/')!==0) return;
  if(u.pathname.indexOf('/admin/media/')===0) return;   /* (the promo videos: straight from the network, with seeking; never stored) */
  e.respondWith(fetch(q).then(function(r){
    /* only real pages and files: a Cloudflare Access redirect or an error is passed on, never stored */
    if(r.ok&&r.type==='basic'){var c=r.clone(),key=q.mode==='navigate'?'./':q;caches.open(CACHE).then(function(x){x.put(key,c);});}
    return r;
  }).catch(function(){return caches.match(q.mode==='navigate'?'./':q,{ignoreSearch:true}).then(function(m){return m||Response.error();});}));});
