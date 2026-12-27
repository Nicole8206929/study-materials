import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarize,formatBytes,parseProgress,normalized} from '../tools/library-overview.mjs';
import fs from 'node:fs';
test('distinct books, overlapping classifications and edition count',()=>{
 const books=[{id:'1',cats:['a','b','b'],bytes:500,preview:{images:['one']}},{id:'2',cat:'a'}];
 const s=summarize(books,{'1':[{}],'unused':[{}]},[{id:'a'},{id:'b'}]);
 assert.equal(s.books,2);assert.equal(s.bytes,500);assert.equal(s.missing,1);
 assert.equal(s.previews,1);assert.equal(s.editions,1);assert.deepEqual(s.categories.map(c=>c.count),[2,1]);
 assert.equal(formatBytes(2**30),'1.00 GiB');
});
test('invalid local data cannot become reading records',()=>{
 assert.deepEqual(parseProgress('broken'),{});
 assert.deepEqual(parseProgress('{"ok":{"page":3,"updated":9},"x":{"page":-1,"updated":2},"x!":{"page":3,"updated":2}}'),{ok:{page:3,updated:9}});
 assert.equal(normalized('ＡＢＣ'), 'abc');
});
test('real catalogue and curated IDs remain distinct',()=>{
 const read=filename=>JSON.parse(fs.readFileSync(new URL('../'+filename,import.meta.url),'utf8'));
 const c=read('books.json'),curation=read('shelf-curation.json'),ed=read('study-editions.json');
 const books=c.books.filter(b=>!(b.id in curation.excluded));
 const s=summarize(books,ed.books,c.categories);
 assert.equal(s.books,new Set(books.map(b=>b.id)).size);
 assert(s.books>100 && s.bytes>0 && s.previews>0);
});
