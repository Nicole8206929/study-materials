import {diagram} from './topics.mjs';
import {guides,guideDate} from './guides.mjs';
const root=document.querySelector('.reader');
const guide=guides.find(g=>g.slug===new URL(location.href).searchParams.get('topic'));
const dated=g=>`<p class="kind">${g.topic}导读 <time datetime="${g.date||guideDate}">${g.date||guideDate}</time></p>`;
const shelf=g=>`shelf.html?book=${encodeURIComponent(g.book)}`;
if(!guide) {
  root.classList.add("guide-list");
  for(const g of guides) {
    root.insertAdjacentHTML('beforeend',`<article>${diagram(g.slug)}<div>${dated(g)}
      <h2><a href="?topic=${g.slug}">${g.title}</a></h2>
      <p>${g.intro}</p><p class="basis">${g.level}　<a href="${shelf(g)}">${g.label}</a></p></div></article>`);
  }
  root.insertAdjacentHTML('beforeend','<section><h2>找配套讲义</h2><div class="choices"><a href="shelf.html?tag=讲义">按讲义筛选</a><a href="shelf.html?edition=retypeset">有重排版的书目</a></div></section>');
} else {
  const g=guide;
  document.title=g.title+' · kees';
  root.innerHTML=`<a class="back" href="notes.html">← 笔记与讲义</a>
    <header class="guide-heading">${dated(g)}<h1>${g.title}</h1>
    <p class="basis">阅读基础　${g.level}</p>
    <p class="source"><a href="${shelf(g)}">${g.label} · 查看书目与试读</a></p></header>
    ${g.slug==='matching'?'<figure data-graph></figure>':''}
    ${g.sections.map(([head,...parts])=>`<section><h2>${head}</h2>${parts.map(p=>Array.isArray(p)?`<div class="equation">${p.map(line=>`<div>${line}</div>`).join('')}</div>`:`<p>${p}</p>`).join('')}</section>`).join('')}
    <div class="choices"><a class="solid" href="${shelf(g)}&amp;view=preview">打开试读</a><a href="${shelf(g)}">返回相关书目</a></div>`;
  if(g.slug==='matching')await import('./matching.mjs');
}
