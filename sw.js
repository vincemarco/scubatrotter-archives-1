const V='plongee-v314';
// Tuiles de carte déjà affichées : cache séparé, gardé d'une version à l'autre.
const TUILES='plongee-tuiles-1',TMAX=600,TAGE=7*864e5;
// Voix enregistrée (dépôts voix-1 à voix-3) : d'abord les packs choisis par la personne (jamais raccourcis), sinon les 800 dernières phrases écoutées, environ 7 Mo
const PACKS='plongee-packs-1',SONS='plongee-sons-2',SMAX=800,VOIX=/^https:\/\/vincemarco\.github\.io\/voix-\d\/.+(?:\.mp3|\/demander\/index\.json)$/;
const FILES=['index.html','eu.json','pays.json','manifest.webmanifest','vendor/leaflet.js','vendor/leaflet.css','vendor/leaflet.markercluster.js','vendor/MarkerCluster.css','icons/da-192.png','icons/logo-rond.png','icons/da-512.png','icons/da-32.png','icons/da-16.png','icons/apple-touch-icon.png','fonts/overpass-latin-400-normal.woff2','fonts/overpass-latin-600-normal.woff2','fonts/overpass-latin-800-normal.woff2','fonts/overpass-latin-ext-400-normal.woff2','fonts/overpass-latin-ext-600-normal.woff2','fonts/overpass-latin-ext-800-normal.woff2'];
const FRESH=/(\/|index\.html|eu\.json|langues\/[\w-]+\.js)$/;
// Seulement OpenStreetMap, et seulement les tuiles affichées (pas de téléchargement en masse). Les conditions d'Esri excluent l'usage hors ligne.
// Fond vectoriel OpenFreeMap : cache à part, limité aux 200 derniers éléments affichés
const VECT='plongee-tuiles-vect-1',vect=u=>u.hostname==='tiles.openfreemap.org';
const isTile=u=>vect(u)||u.hostname==='tile.openstreetmap.org'||u.hostname.endsWith('.tile.openstreetmap.fr');
const after=(ms,v)=>new Promise(r=>setTimeout(()=>r(v),ms));

const menage=()=>caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('plongee-v')&&x!==V||x==='plongee-sons-1').map(x=>caches.delete(x))));
// Sons réenregistrés (liste voix-1, fr/refaits.json ; n augmente à chaque ajout) : les anciens sont oubliés, ceux des packs remplacés sur place
const refaits=async()=>{const B='https://vincemarco.github.io/voix-1/fr/',R=await caches.open('plongee-refaits-1'),m=await R.match('/refaits'),n=m?+await m.text():0,j=await fetch(B+'refaits.json',{cache:'no-cache'}).then(r=>r.json());
  if(!(j.n>n))return;const p=await caches.open(PACKS),c=await caches.open(SONS);let ko=0;
  for(const k of j.k){const u=B+k;await c.delete(u);if(await p.match(u))await fetch(u,{cache:'reload'}).then(r=>r.ok?p.put(u,r):ko++).catch(()=>ko++)}
  if(!ko)await R.put('/refaits',new Response(String(j.n)))};
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(menage().then(()=>self.clients.claim()));e.waitUntil(refaits().catch(()=>{}))});

// Réseau d'abord : la carte est toujours à jour en ligne. Le cache sert hors ligne, ou après 4 s si le réseau est trop faible.
async function fresh(e,u){
  const c=await caches.open(V),key=u.origin+u.pathname.replace(/\/$/,'/index.html');   // « / » et index.html : une seule copie
  const hit=await c.match(key)||(e.request.mode==='navigate'?await c.match('index.html'):undefined);
  const net=fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok)e.waitUntil(c.put(key,r.clone()));return r});
  if(!hit)return net;
  e.waitUntil(net.catch(()=>{}));
  return Promise.race([net.then(r=>r.status>=500?hit:r).catch(()=>hit),after(4000,hit)]);
}
async function fixe(e){
  const c=await caches.open(V),hit=await c.match(e.request);
  const net=fetch(e.request).then(r=>{if(r.ok)e.waitUntil(c.put(e.request,r.clone()));return r});
  if(!hit)return net;
  e.waitUntil(net.catch(()=>{}));return hit;
}
async function trim(c,n){const k=await c.keys();await Promise.all(k.slice(0,Math.max(0,k.length-n)).map(x=>c.delete(x)))}
async function tuile(e){
  const ve=vect(new URL(e.request.url)),c=await caches.open(ve?VECT:TUILES),url=e.request.url,hit=await c.match(url);
  if(hit&&Date.now()-hit.headers.get('x-date')<TAGE)return hit;
  const net=fetch(e.request).then(r=>{
    if(r.ok&&!/no-store|no-cache/.test(r.headers.get('cache-control')||''))
      e.waitUntil(r.clone().blob().then(b=>c.put(url,new Response(b,{headers:{'content-type':b.type,'x-date':Date.now()}}))).then(()=>Math.random()<.03?trim(c,ve?200:TMAX):0).catch(()=>{}));
    return r});
  if(!hit)return net;
  e.waitUntil(net.catch(()=>{}));
  return Promise.race([net.then(r=>r.ok?r:hit).catch(()=>hit),after(3000,hit)]);
}
async function son(e){
  const u=e.request.url,p=await caches.match(u,{cacheName:PACKS});if(p)return p;
  const c=await caches.open(SONS),m=await c.match(u);
  if(m&&u.endsWith('.mp3'))return m;
  const net=fetch(e.request).then(r=>{if(r.ok)e.waitUntil(c.put(u,r.clone()).then(()=>Math.random()<.05?trim(c,SMAX):0).catch(()=>{}));return r});
  return m?net.catch(()=>m):net}
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET')return;
  if(isTile(u)){if(e.request.mode==='cors')e.respondWith(tuile(e));return}
  // Une adresse en « ?pack » passe tout droit : la page remplit elle-même un pack
  if(VOIX.test(u.href)){if(e.request.mode==='cors'&&!e.request.headers.has('range'))e.respondWith(son(e));return}
  // L'ancienne adresse de l'app et les dépôts de voix ont la même origine : ne rien garder deux fois
  if(u.origin!==location.origin||/^\/voix-\d\//.test(u.pathname))return;
  // Son lu par morceaux (Safari) : directement par le réseau, une réponse entière du cache serait refusée
  if(e.request.headers.has('range'))return;
  if(e.request.mode==='navigate')e.waitUntil(menage().catch(()=>{}));
  e.respondWith(e.request.mode==='navigate'||FRESH.test(u.pathname)?fresh(e,u):fixe(e));
});
