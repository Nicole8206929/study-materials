const assert=require('node:assert/strict');
const {chromium,firefox}=require('playwright');
const {spawn}=require('node:child_process');
const path=require('node:path');
const catalogue=require('../books.json');
const {assertFirstPage, showAllBooks} = require('./catalogue-pagination.cjs');
(async()=>{
 const server=spawn('python3',['-m','http.server','8769','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});
 try {
  for(let i=0;i<30;i++){try{if((await fetch('http://127.0.0.1:8769/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  const original=catalogue.books.find(b=>b.cat==='high-school-physics')||catalogue.books[0];
  const book={...original,cats:[...new Set([original.cat,'university-physics','university-math'])],subcat:'analysis',subcats:['analysis','algebra'],tags:[...original.tags,'跨学科验收']};
  const fixture={...catalogue,books:catalogue.books.map(b=>b.id===book.id?book:b)};
  for(const [name,type] of Object.entries({chromium,firefox})){
   const browser=await type.launch();
   try {
    const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/books.json',r=>r.fulfill({json:fixture}));
    await page.route('**/shelf-curation.json',r=>r.fulfill({status:404}));
    await page.route('**/upload-service.json',r=>r.fulfill({json:{version:1,ready:false}}));
    for(const cat of book.cats){
     await page.goto(`http://127.0.0.1:8769/?cat=${cat}`);
     await page.waitForSelector('.book');
     const subjectCount = fixture.books.filter(b => (b.cats||[b.cat]).includes(cat)).length;
     await showAllBooks(page, subjectCount);
     assert.equal(await page.locator(`[data-id="${book.id}"]`).count(),1);
     await page.locator('#subjectDetails summary').click();
     assert.equal(await page.locator(`.category[data-value="${cat}"] .category-count`).innerText(),String(subjectCount));
     await page.locator('#subjectDetails summary').click();
     await page.locator('#search').fill(book.title);assert(await page.locator(`[data-id="${book.id}"]`).isVisible());
    }
    for(const child of ['analysis','algebra']){
     await page.goto(`http://127.0.0.1:8769/?cat=university-math&subcat=${child}&tag=${encodeURIComponent('跨学科验收')}`);
     await page.locator(`[data-id="${book.id}"]`).waitFor({timeout:5000});
     assert.equal(await page.locator(`[data-id="${book.id}"] .owner-download`).getAttribute('href'),original.ownerAccess.download);
     await page.reload();await page.locator(`[data-id="${book.id}"]`).waitFor();
    }
    await page.goto('http://127.0.0.1:8769/?cat=informatics-competition&subcat=ic-basics');
    await page.waitForSelector('.book');
    assert.equal(await page.locator('#subcategoryTitle').innerText(),'信息学竞赛小分类');
    assert.equal(await page.getByRole('group',{name:'信息学竞赛小分类'}).locator('button[aria-pressed="true"]').getAttribute('data-value'),'ic-basics');
    await page.locator('.owner-entry').click();
    await page.waitForSelector('#uploadSubcategories input[value="ic-basics"]:checked');
    assert.deepEqual(await page.locator('#uploadSubcategories legend').allTextContents(),['信息学竞赛']);
    await page.locator('#uploadCategories input[value="university-math"]').check();
    await page.locator('#uploadSubcategories input[value="analysis"]').check();
    assert.deepEqual(await page.locator('#uploadSubcategories legend').allTextContents(),['大学数学','信息学竞赛']);
    await page.locator('#uploadCategories input[value="university-math"]').uncheck();
    assert.deepEqual(await page.locator('#uploadSubcategories input:checked').evaluateAll(nodes=>nodes.map(node=>node.value)),['ic-basics']);
    await page.goto('http://127.0.0.1:8769/shelf.html');await page.waitForSelector('.book');
    await assertFirstPage(page, catalogue.books.length);assert.deepEqual(errors,[]);
    console.log(`PASS ${name}: cross-listed books, informatics and mathematics shelf-to-upload branches, private original links and unique counts.`);
   }finally{await browser.close();}
  }
 }finally{server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
