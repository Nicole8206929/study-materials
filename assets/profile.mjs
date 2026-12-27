// Only public prose goes in profile.json. Empty sections take up no space.
export const fields = {
  intro: '个人介绍', now: '最近在做的事', journey: '学习经历',
  reading: '我喜欢的书', interests: '学习之外', plans: '接下来想做的事'
};
const intro = document.querySelector('#intro');
const original = [...intro.children];
const personal = document.querySelector('#personal');
function paragraphs(text) {
  return text.split(/\n+/).filter(line => line.trim()).map(line => {
    const p = document.createElement('p');
    p.textContent = line.trim();
    return p;
  });
}
export function showProfile(data) {
  const value = key => typeof data?.[key] === 'string' ? data[key].trim() : '';
  intro.replaceChildren(...(value('intro') ? paragraphs(value('intro')) : original));
  personal.replaceChildren();
  for (const [key, title] of Object.entries(fields)) {
    if (key === 'intro' || !value(key)) continue;
    const section = document.createElement('section');
    section.id = key;
    const h2 = document.createElement('h2');
    h2.textContent = title;
    const div = document.createElement('div');
    div.append(...paragraphs(value(key)));
    section.append(h2, div);
    personal.append(section);
  }
}
export const profile = fetch('assets/profile.json').then(r => {
  if (r.ok) return r.json();
}).catch(() => undefined).then(data => {
  showProfile(data);
  return data || {};
});
