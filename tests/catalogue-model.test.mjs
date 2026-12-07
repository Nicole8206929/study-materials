import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCatalogueModel} from '../tools/catalogue-model.mjs';
const data=JSON.parse(readFileSync(new URL('../books.json',import.meta.url))),model=createCatalogueModel(data);
test('legacy subjects and geometry resolve without creating duplicate categories',()=>{
 assert.equal(model.normalizeState({cat:'statistics'}).subcat,'probability-statistics');
 assert.equal(model.normalizeState({cat:'artificial-intelligence'}).cat,'artificial-intelligence');
 const s=model.normalizeState({cat:'university-math',subcat:'differential-geometry'});
 assert.equal(s.subcat,'geometry-topology');assert.equal(s.tag,'微分几何');
 assert(model.matches(data.books.find(b=>b.id==='bd-eb7d47b1ac45'),s));
 assert.equal(model.normalizeState({cat:'__proto__',subcat:'constructor',tag:'toString'}).cat,'all');
});
test('deduplicated filenames and author searches remain useful',()=>{
 for(const name of ['13.Abstract Algebra 3E','Dummit_Foote_Abstract_Algebra_3E','David S. Dummit, Richard M. Foote - Abstract Algebra, 3rd Edition   (2003, Wiley)']){
  for(const q of [name,name+'.pdf'])assert.deepEqual(data.books.filter(b=>model.matches(b,{q})).map(b=>b.id),['bd-ac70ba6c42a2']);
 }
 assert(model.matches(data.books.find(b=>b.id==='bd-8353d999e3be'),{q:'Durrett'}));
});
test('contextual tags count each book once and do not repeat subject navigation',()=>{
 const s=model.normalizeState({cat:'university-math',subcat:'probability-statistics'}),tags=model.tagGroups(data.books,s).flatMap(g=>g.tags);
 assert.equal(new Set(tags.map(t=>t.tag)).size,tags.length);assert(!tags.some(t=>t.tag==='概率与统计'));
 for(const row of tags)assert.equal(row.count,data.books.filter(b=>model.matches(b,{...s,tag:row.tag})).length);
 assert.equal(model.tagGroups(data.books,{q:'no-such-book'}).length,0);
});
test('catalogue has five math branches and valid unique records',()=>{
 assert.equal(data.subcategories.filter(s=>s.parent==='university-math').length,5);
 assert.equal(data.subcategories.filter(s=>s.parent==='informatics-competition').length,4);assert.equal(data.categoryGroups.flatMap(g=>g.ids).length,data.categories.length);
 const ids=new Set(),links=new Set();
 for(const b of data.books){
  assert(!ids.has(b.id));ids.add(b.id);
  if(b.ownerAccess){assert(!links.has(b.ownerAccess.download));links.add(b.ownerAccess.download);}
  else assert(b.tags.includes('原件待补齐'),'A missing original must be clearly labelled');
  assert.equal(model.categories.get(b.cat),b.catName);
  for(const s of b.subcats||[])assert(data.subcategories.some(v=>v.id===s&&(b.cats||[b.cat]).includes(v.parent)));
 }
});

test('subject hubs count unique books and respect specific and legacy subject links', () => {
  assert.equal(model.groups.size, 5);
  for (const group of model.groups.values()) {
    const actual = data.books.filter(model.filterFor({group:group.id})).map(b => b.id);
    const expected = data.books.filter(b => (b.cats || [b.cat]).some(cat => group.ids.includes(cat))).map(b => b.id);
    assert.deepEqual(actual, expected);
    assert.equal(new Set(actual).size, actual.length);
  }
  assert.equal(model.normalizeState({group:'unknown'}).group, '');
  assert.equal(model.normalizeState({group:'business', cat:'statistics'}).group, '');
});
test('a subject search prioritizes its main books over cross-listed works and incidental mentions', () => {
  const primary = {id:'a', title:'算法导论', author:'甲', cat:'computer-science', tags:[]};
  const secondary = {id:'b', title:'学术英语', author:'乙', cat:'english', cats:['english','artificial-intelligence'], tags:[]};
  const mention = {id:'c', title:'英语词汇', author:'丙', cat:'english', tags:[], searchTitles:['计算机词汇补充材料']};
  const scores = model.relevanceFor('计算机');
  for (const book of [primary, secondary, mention]) assert(model.matches(book, {q:'计算机'}));
  assert(scores(primary) > scores(secondary));
  assert(scores(secondary) > scores(mention));
  const branch = {id:'d', title:'专题选讲', author:'丁', cat:'university-math', subcats:['analysis','geometry-topology'], tags:[]};
  const crossListed = {...branch, subcats:['geometry-topology','analysis']};
  assert(model.relevanceFor('分析')(branch) > model.relevanceFor('分析')(crossListed));
});
test('a learning edition title can locate its parent and still respects the selected subject', () => {
  const book = {id:'a', title:'讲义汇编', author:'甲', cat:'university-math', tags:[]};
  const editions = new Map([['a', [{title:'Euler-Lagrange 方程习题'}]]]);
  const scopedModel = createCatalogueModel(data, editions);
  assert(scopedModel.matches(book, {q:'eUlEr 方程', cat:'university-math'}));
  assert(!scopedModel.matches(book, {q:'Euler', cat:'university-physics'}));
  assert(!model.matches(book, {q:'Euler'}));
});
test('search supports author and subject aliases both in filenames and on tags', () => {
  const find = q => data.books.filter(model.filterFor({q})).map(b => b.id);
  for (const [a, b] of [['松松饼','高新雨'], ['Griffiths','格里菲斯'], ['普通物理','普物']]) {
    assert(find(a).length);
    assert.deepEqual(find(b), find(a));
  }
  assert(find('计算机与人工智能').length);
  assert(model.tagGroups(data.books, {}, '高新雨').flatMap(g => g.tags).some(t => t.tag === '松松饼'));
  assert(find('Dummit-Foote-Abstract-Algebra-3E.pdf').includes('bd-ac70ba6c42a2'));
});

test('a filename resolves to the matching original before unrelated fuzzy mentions', () => {
  const catalogue = data.books.filter(model.filterFor({q:'Topology 2E.pdf'}));
  assert.deepEqual(catalogue.map(book => book.id), ['upload-735649236']);

  const entry = (id, title, cat, tags, names) => ({id, title, author:'作者', cat, tags, searchTitles:names, format:'PDF'});
  const fixtures = [
    entry('collection', '拓扑原书', 'university-math', ['拓扑'], ['典藏/UPPER/Topology 2E.pdf']),
    entry('week', '同期讲义', 'university-math', ['讲义'], ['讲义/Topology-2E.PDF']),
    entry('incidental', 'Topology', 'university-physics', ['计算'], ['2e0fa2c']),
    entry('slides', '第一章课件', 'university-physics', [], ['旧文件夹/力学_第一课.pptx']),
    entry('other-slides', '力学 第一课 补充', 'university-physics', [], ['力学第一课导学']),
    {...entry('epub', '另译本', 'university-math', ['讲义'], ['电子版/Topology.2E.EPUB']), format:'EPUB'},
  ];
  const catalog = createCatalogueModel({...data, books:fixtures});
  const find = (s, candidates = fixtures) => candidates.filter(catalog.filterFor(s, {candidates})).map(b => b.id);
  assert.deepEqual(find({q:' TOPOLOGY_2E.PDF '}), ['collection','week']);
  assert.deepEqual(find({q:'典藏\\upper\\topology-2e.pdf'}), ['collection']);
  assert.deepEqual(find({q:'另一个文件夹/topology 2e.pdf'}), ['collection','week']);
  assert.deepEqual(find({q:'Topology 2E.pdf', cat:'university-physics'}), ['incidental']);
  assert.deepEqual(find({q:'Topology 2E.pdf', tag:'计算'}), ['incidental']);
  assert.deepEqual(find({q:'Topology 2E.pdf'}, fixtures.slice(2)), ['incidental','epub']);
  assert.deepEqual(find({q:'Topology 2E'}), ['collection','week','incidental','epub']);
  assert.deepEqual(find({q:'Topology 2E.epub'}), ['epub']);
  assert.deepEqual(find({q:'Topology 2E.ppt'}), ['collection','week','incidental','epub']);
  assert.deepEqual(find({q:'力学-第一课.PPTX'}), ['slides']);
  for (const q of ['Topology 2E.pdf','典藏/upper/topology-2e.pdf']) {
    const tags = catalog.tagGroups(fixtures, {q}).flatMap(g => g.tags);
    assert(tags.some(t => t.tag === '讲义'));
    for (const {tag, count} of tags) assert.equal(count, find({q,tag}).length);
  }
});
