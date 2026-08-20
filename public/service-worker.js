// Minimal service worker — required for a page to qualify as an installable PWA.
// Not doing offline caching here since this app needs the network anyway
// (camera photo -> live AI analysis), but this satisfies install criteria.

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Pass-through: no offline caching for this version.
});
