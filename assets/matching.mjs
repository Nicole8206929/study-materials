// One small graph used by both the home page and the reading guide.
const edges=['A1','A2','B1','C2','C3'];
const pairs=[['A1','C2'],['A2','B1','C3']];
const labels='ABC123';
const x=i=>i<3?100:304, y=i=>52+(i%3)*80;
function sketch(host) {
  const coord=k=>[x(labels.indexOf(k)),y(labels.indexOf(k))];
  host.innerHTML=`<div class="sheet"><svg viewBox="0 0 424 267" class="network" aria-hidden="true">
   <defs><filter id="ink"><feTurbulence type="fractalNoise" baseFrequency=".046" numOctaves="3" seed="74" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.8"/></filter></defs>
   <g filter="url(#ink)">
   ${edges.map(e=>`<path class="edge" data-e="${e}" d="M${coord(e[0])} L${coord(e[1])}"/>`).join('')}
   ${[...labels].map((s,i)=>`<circle cx="${x(i)}" cy="${y(i)}" r="22" class="dot ${i>2?'right':''}"/>`).join('')}
   <path class="scribble" d="M45 23 Q24 28 29 61 M21 53 L29 63 L36 50 M349 223q6 12 27 15m-6-6l8 6-9 6"/>
   <path class="star" d="M367 37q1 14 15 15-14 2-15 16-2-14-15-16 13-1 15-15Zm19-13v17m-8-9h16M43 187v18m-9-9h18M28 210v10m-5-5h10"/>
   </g>
   ${[...labels].map((s,i)=>`<text x="${x(i)}" y="${y(i)+8}">${s}</text>`).join('')}
   <text x="55" y="27" class="set">U</text><text x="389" y="245" class="set">V</text>
   <g class="counter" transform="translate(202 213) rotate(-4)"><rect x="-51" y="17" width="103" height="13" rx="3"/><text y="27"></text></g>
  </svg></div>
  <figcaption><span aria-live="polite"></span><button type="button"></button></figcaption>`;
  let index=1;
  const btn=host.querySelector('button');
  function draw() {
    const active=pairs[index];
    for(const line of host.querySelectorAll('[data-e]'))line.classList.toggle('in',active.includes(line.dataset.e));
    host.querySelector('.counter text').textContent='| M | = '+active.length;
    const msg=host.querySelector('figcaption span');
    msg.textContent=index?'实线选中三对，端点各用一次。':'只选两对，B 和 3 还空着。';
    msg.setAttribute('aria-label',msg.textContent+'选中的边为 '+active.join('、'));
    btn.textContent=index?'看初始配对':'沿路径换边';
  }
  btn.addEventListener('click',()=>{index=1-index;draw();});
  draw();
}
document.querySelectorAll('[data-graph]').forEach(sketch);
