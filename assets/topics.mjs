import {guides} from './guides.mjs';

// Small, decorative margin sketches. The adjacent titles carry the links.
const figures = {
  matching: '<path d="M27 19L91 19M27 85L91 52" stroke-dasharray="4 5"/><path stroke-width="3" d="M27 19L91 52M27 52L91 19M27 85L91 85"/><g class="tint"><circle cx="27" cy="19" r="9"/><circle cx="27" cy="52" r="9"/><circle cx="27" cy="85" r="9"/></g><g class="gold"><circle cx="91" cy="19" r="9"/><circle cx="91" cy="52" r="9"/><circle cx="91" cy="85" r="9"/></g>',
  plane: '<path class="tint" d="M5 82L40 48L115 54L80 91Z"/><path d="M61 69V15M55 24L61 15L67 24M61 60L70 61V70L61 69" /><path d="M61 69L101 72M61 15L101 72" stroke-dasharray="4 5"/><circle class="gold" cx="61" cy="15" r="5"/><circle cx="61" cy="69" r="3" fill="currentColor"/>',
  field: '<path class="tint" d="M29 34L51 17H94V67L72 84H29Z"/><path d="M29 34H72V84M72 34L94 17M51 17V67H94M51 67L29 84" stroke-dasharray="4 4"/><path class="flow" d="M5 43H114L108 38M114 43L108 48M5 58H114L108 53M114 58L108 63M5 73H114L108 68M114 73L108 78"/>',
  gradient: '<path d="M4 86H116L110 81M60 96V8L55 14" stroke-width="1.35" opacity=".65"/><path d="M8 12Q60 160 112 12" stroke-width="2.8"/><path class="flow" d="M14 28L37 71L62 86M32 67L37 71L38 64"/><g class="gold"><circle cx="14" cy="28" r="5"/><circle cx="37" cy="71" r="5"/><circle cx="49" cy="83" r="4"/></g>'
};
export function diagram(slug) {
  if (!Object.hasOwn(figures,slug)) return '';
  return '<svg class="diagram" aria-hidden="true" viewBox="0 0 120 104" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+figures[slug]+'</svg>';
}
const rail = document.querySelector('[data-topics]');
if (rail) {
  for (const g of guides.filter(g => ['plane','field','gradient'].includes(g.slug))) {
    rail.insertAdjacentHTML('beforeend','<a href="notes.html?topic='+g.slug+'">'+diagram(g.slug)+'<div><small>'+g.topic+'</small><h3>'+g.title+'</h3></div></a>');
  }
}
