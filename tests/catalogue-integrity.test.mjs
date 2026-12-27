// Run with node --test tests/catalogue-integrity.test.mjs.
// Set SHELF_BASE to a local Git revision for a pre-deploy preservation check.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createCatalogueModel} from '../tools/catalogue-model.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => JSON.parse(readFileSync(root + name, 'utf8'));
const data = read('books.json');
const editions = read('study-editions.json').books;
const removed = read('shelf-curation.json').excluded;
const visible = data.books.filter(b => !Object.hasOwn(removed, b.id));
const byId = new Map(data.books.map(b => [b.id, b]));
const volumes = data.collectionContents;
const model = createCatalogueModel({...data, books:visible}, new Map(Object.entries(editions)));
const fields = b => b.cats ?? [b.cat];
const branches = b => b.subcats ?? (b.subcat ? [b.subcat] : []);
const find = (q, scope = {}) => visible.filter(model.filterFor({...scope, q})).map(b => b.id);

test('subject aliases, editions and curation always resolve into known records', () => {
  assert.equal(byId.size, data.books.length);
  assert(data.previewLimit <= 10);
  for (const id of Object.keys(editions)) assert(byId.has(id), 'orphan study edition');
  for (const item of Object.values(removed)) {
    if (item.replacement) assert(byId.has(item.replacement) && !Object.hasOwn(removed, item.replacement));
  }
  for (const b of byId.values()) {
    assert.equal(fields(b)[0], b.cat);
    if (branches(b).length) assert.equal(branches(b)[0], b.subcat);
    assert(b.preview.images.length <= 10);
    assert.equal(new Set(b.preview.images).size, b.preview.images.length);
    assert.equal(new Set(b.searchTitles || []).size, (b.searchTitles || []).length);
    for (const key of ['title', 'author', 'desc']) assert(!b[key].includes('。，'));
  }
});

test('title, author, topic, ISBN and old collection names match once in the full catalogue', () => {
  for (const q of ['徐俊明', '网络流', '9787312044533', '图论及其应用 第四版']) {
    assert.equal(find(q).filter(id => id === 'bd-c9ca9940b9e8').length, 1);
    assert.equal(find(q, {cat:'english'}).includes('bd-c9ca9940b9e8'), false);
  }
  assert.deepEqual(find('GTM 代数合订本'), ['upload-737626449']);
  for (const alias of ['kees 自学资料','Nicole 自学资料']) assert.deepEqual(find(alias),['vocabulary-usage-a4-full']);
  assert.deepEqual(find('高新雨'), find('松松饼'));
  assert.deepEqual(find('格里菲斯'), find('Griffiths'));
  assert(find('陶哲轩').includes('core-tao-measure'));
  const id = 'upload-735644213';
  assert(editions[id].length > 1);
  assert(find(editions[id].at(-1).title).includes(id));
  assert(find('GTM 169 Matrix Analysis').includes('upload-737626449'));
  assert(find('', {tag:'图论与组合'}).includes('bd-c9ca9940b9e8'));
});

test('all collection entries have searchable names and non-overlapping PDF page ranges', () => {
  for (const [id, entries] of Object.entries(volumes)) {
    const book = byId.get(id);
    assert(book && entries.length >= 2);
    let last = 0;
    for (const entry of entries) {
      const {title, start, end} = entry;
      assert.deepEqual(Object.keys(entry).sort(), ['end', 'start', 'title']);
      assert(title.trim() && !/https?:|(?:raw|blob)\/|\.pdf\b/i.test(title));
      assert(Number.isInteger(start) && Number.isInteger(end));
      assert(start > last && start <= end && end <= book.pages);
      assert(book.searchTitles.includes(title));
      if (!Object.hasOwn(removed, id)) assert(find(title).includes(id), 'unsearchable volume title');
      last = end;
    }
  }
  const gtm = volumes['upload-737626449'];
  assert.equal(gtm.length, 34);
  assert.equal(gtm.at(-1).end, 14513);
  assert.deepEqual([gtm[5].start, gtm[5].end], [1681, 1858]);
});

const revision = process.env.SHELF_BASE;
test('metadata-only edit keeps every ID, original reference, preview, edition, subject and old search term',
     {skip:!revision}, () => {
  function oldFile(name) {
    assert(/^[A-Za-z0-9_.\/-]+$/.test(revision) && !revision.startsWith('-'));
    return JSON.parse(execFileSync('git', ['show', revision + ':' + name], {cwd:root, maxBuffer:16*1024*1024}));
  }
  const old = oldFile('books.json');
  // Avoid emitting access locations in failed assertion logs.
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  assert(same(oldFile('study-editions.json').books, editions), 'version attachment changed');
  assert(same(oldFile('shelf-curation.json').excluded, removed), 'curation changed');
  for (const key of ['categoryGroups','categories','subcategories','categoryAliases','subcategoryAliases']) {
    assert(same(old[key], data[key]), 'subject schema changed');
  }
  assert.equal(old.books.length, byId.size);
  for (const [k,v] of Object.entries(old.tagAliases)) assert.equal(data.tagAliases[k], v);
  for (const before of old.books) {
    const now = byId.get(before.id);
    assert(now, 'missing book');
    if (Object.hasOwn(removed,before.id)) assert(same(before,now), 'hidden item changed');
    for (const key of ['preview','pages','bytes','format','ownerAccess']) {
      assert(same(before[key], now[key]), 'preview, original or physical metadata changed');
    }
    for (const list of [fields,branches]) assert(same(list(before),list(now)), 'subject changed');
    for (const key of ['tags','searchTitles']) assert((before[key] || []).every(v => now[key].includes(v)));
    assert(before.title === now.title || now.searchTitles.includes(before.title));
  }
});
