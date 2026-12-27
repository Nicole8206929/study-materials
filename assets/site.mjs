const top = document.querySelector('.site-head');
if (top) {
  const current = top.dataset.page;
  const nav = [['home','./','首页'],['shelf','shelf.html','书架'],['notes','notes.html','笔记与讲义'],['projects','projects.html','项目'],['about','about.html','关于我']];
  top.innerHTML = `<a href="./" class="signature"><img src="assets/mark.svg" alt="" width="36" height="36">kees</a>
    <nav aria-label="主导航">${nav.map(([key,href,label])=>`<a data-route="${key}" href="${href}" ${current===key?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
    <a class="gh" aria-label="kees 的 GitHub" title="GitHub" href="https://github.com/Nicole8206929" rel="noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .75a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.55v-2.15c-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.04 1.77 2.71 1.26 3.37.96.1-.75.41-1.26.74-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.16 1.17a10.9 10.9 0 0 1 5.76 0c2.2-1.48 3.16-1.17 3.16-1.17.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.7 5.38-5.26 5.67.42.36.78 1.06.78 2.14v3.14c0 .31.21.66.8.55A11.5 11.5 0 0 0 12 .75Z"/></svg></a>
    <button class="menu-toggle" type="button" aria-controls="extraNav" aria-expanded="false" aria-label="展开导航"><svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
    <div id="extraNav" hidden></div>`;
  const toggle = top.querySelector('button'), extra = top.querySelector('#extraNav');
  extra.append(...[...top.querySelectorAll('[data-route]:not([data-route=shelf]),.gh')].map(a=>a.cloneNode(true)));
  function setMenu(open) {
    extra.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open?'收起导航':'展开导航');
  }
  toggle.addEventListener('click',()=>setMenu(extra.hidden));
  document.addEventListener('click',e=>{ if(!toggle.contains(e.target))setMenu(false); });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!extra.hidden){setMenu(false);toggle.focus();}});
  top.addEventListener('focusout',e=>{if(!top.contains(e.relatedTarget))setMenu(false);});
}
