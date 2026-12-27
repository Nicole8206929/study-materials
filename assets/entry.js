// Only the old index dispatches. Never copy a login fragment into a query.
(() => {
  const {search, hash} = location;
  const params = new URLSearchParams(search);
  const oldKeys = ['kind','group','cat','subcat','tag','q','sort','format','edition','saved','book','view','page'];
  if (oldKeys.some(k => params.has(k)) || (hash && !['#about','#top','#updates','#content'].includes(hash))) {
    location.replace('shelf.html' + search + hash);
  } else if (hash === '#about') {
    location.replace('about.html');
  }
})();
