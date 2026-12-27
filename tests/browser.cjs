const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {AxeBuilder} = require('@axe-core/playwright');
const {spawn} = require('node:child_process');
const path = require('node:path');
const catalog = require('../books.json');
const {assertFirstPage, showAllBooks} = require('./catalogue-pagination.cjs');
const studyEditions = require('../study-editions.json').books;
const total = catalog.books.length;
const bookBySearchTitle = text => {
  const book = catalog.books.find(book => [book.title,...(book.searchTitles||[])].some(title=>title.includes(text)));
  assert(book,`Missing searchable original title: ${text}`);
  return book.id;
};
(async () => {
  const server = spawn('python3', ['-m','http.server','8765','--bind','127.0.0.1'], {cwd:path.join(__dirname,'..'),stdio:'ignore'});
  let browser;
  try {
    for(let n=0;n<30;n++) { try { if((await fetch('http://127.0.0.1:8765/')).ok) break; } catch {} await new Promise(r=>setTimeout(r,100)); }
    browser = await chromium.launch({headless:true});
    const context = await browser.newContext({viewport:{width:1440,height:1000}});
    const page = await context.newPage();
    await context.route('**/upload-service.json',route=>route.fulfill({json:{version:1,ready:false}}));
    await context.route('**/shelf-curation.json',route=>route.fulfill({status:404}));
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:8765/shelf.html');
    await page.waitForSelector('.book');
    assert.equal(await page.locator('input[type=password]').count(),0);
    await assertFirstPage(page, total);
    assert.equal(await page.locator('.category').count(),catalog.categories.length + 1);
    for (const [id, name] of [
      ['high-school-physics','高中物理'], ['university-physics','大学物理'],
      ['high-school-math','高中数学'], ['competition-math','竞赛数学'], ['university-math','大学数学']
    ]) {
      const category = page.locator(`.category[data-value="${id}"]`);
      assert((await category.innerText()).includes(name));
      const count = catalog.books.filter(book=>(book.cats||[book.cat]).includes(id)).length;
      assert.equal(await category.locator('.category-count').innerText(),String(count));
      await category.click();
      await assertFirstPage(page, count);
      if (!count) assert.equal(await page.locator('#emptyStateTitle').innerText(),`${name}暂未添加书籍`);
      await page.reload();
      await page.waitForFunction(()=>document.querySelector('#books').getAttribute('aria-busy')==='false');
      assert.equal(await page.locator(`.category[data-value="${id}"]`).getAttribute('aria-pressed'),'true');
      await assertFirstPage(page, count);
      if (!count) assert(await page.locator('#emptyState').isVisible());
    }
    await page.locator('#resetFilters').click();
    await page.locator('.category[data-value="university-math"]').click();
    assert(await page.locator('#subcategorySection').isVisible());
    for(const [id,name] of [['analysis','分析'],['algebra','代数'],['geometry-topology','几何与拓扑'],['probability-statistics','概率与统计'],['applied-math','应用数学']]) {
      await page.locator(`.subcategory[data-value="${id}"]`).click();
      assert(new URL(page.url()).searchParams.get('subcat')===id);
      await page.reload();await page.waitForFunction(()=>document.querySelector('#books').getAttribute('aria-busy')==='false');
      assert.equal(await page.locator(`.subcategory[data-value="${id}"]`).getAttribute('aria-pressed'),'true');
      const expected=catalog.books.filter(b=>(b.cats||[b.cat]).includes('university-math')&&(b.subcats||(b.subcat?[b.subcat]:[])).includes(id)).length;
      await assertFirstPage(page, expected);
      if(!expected)assert.equal(await page.locator('#emptyStateTitle').innerText(),`${name}暂未添加书籍`);
    }
    await page.locator('#resetFilters').click();
    const completeIds = await showAllBooks(page, total);
    assert.deepEqual(completeIds.slice().sort(), catalog.books.map(book => book.id).sort());
    assert.equal(await page.locator('a[download],.download,iframe').count(),0);
    assert.equal(await page.locator('.book-access').count(),total);
    assert.equal(await page.locator('.owner-download').count(),catalog.books.filter(b=>b.ownerAccess).length);
    const originals = await page.locator('.owner-view,.owner-download').evaluateAll(links => links.map(link => ({
      id:link.closest('.book').dataset.id, intent:link.classList.contains('owner-view') ? 'view' : 'download', href:link.getAttribute('href')
    })));
    for (const {id, intent, href} of originals) {
      if (id === 'upload-737626449') {
        assert.equal(href, 'owner-original.html?book=gtm-20261207&intent=' + intent);
      } else {
        const u=new URL(href);assert.equal(u.origin,'https://github.com');
        assert(u.pathname.startsWith('/Nicole8206929/study-materials-originals/'));assert.equal(u.search,'');assert.equal(u.hash,'');
      }
    }
    assert.deepEqual(originals.filter(link => link.id === 'upload-737626449').map(link => link.intent).sort(), ['download', 'view']);
    const matchingBooks = catalog.books.filter(book => Object.hasOwn(studyEditions, book.id));
    assert.equal(await page.locator('.has-study-editions').count(), matchingBooks.length);
    let searchedEditions = false;
    assert.equal(await page.locator('.study-edition').count(), 0, 'closed owner menus load study editions on demand');
    for (const book of matchingBooks) {
      const card = page.locator('.book[data-id="'+book.id+'"]');
      const details = card.locator('.owner-originals');
      const sourcesOnly = studyEditions[book.id].every(edition => edition.source && !edition.pdf && !edition.answers);
      await details.getByText(sourcesOnly ? '本人PDF与源码' : '本人原件与学习版', {exact: true}).click();
      assert.equal(await details.locator('.owner-download').getAttribute('href'), book.ownerAccess.download);
      const sections = details.locator('.study-edition');
      await sections.first().waitFor();
      const actualEditions = await sections.evaluateAll(nodes => nodes.map(section => ({
        scope: section.querySelector('.study-edition-scope').textContent,
        sample: Boolean(section.querySelector('.study-edition-sample')),
        links: Array.from(section.querySelectorAll('a'), link => ({
          text: link.textContent,
          href: link.getAttribute('href'),
          target: link.target,
          rel: link.rel,
          name: link.getAttribute('aria-label')
        }))
      })));
      assert.equal(actualEditions.length, studyEditions[book.id].length);
      for (const [index, edition] of studyEditions[book.id].entries()) {
        const entry = actualEditions[index];
        assert.equal(entry.scope, edition.scope);
        assert.equal(entry.sample, edition.sample);
        const label = edition.pdf ? '预览重排' : edition.answers ? '预览题解' : '查看文件目录';
        const expectedLinks = [[label, edition.preview]];
        if (edition.original) expectedLinks.push(['下载本份原件', edition.original]);
        if (edition.pdf) expectedLinks.push(['下载 LaTeX 重排', edition.pdf]);
        if (edition.answers) expectedLinks.push(['下载参考答案', edition.answers]);
        if (edition.source) expectedLinks.push(['下载源码（ZIP）', edition.source]);
        if (edition.combined) expectedLinks.push(['下载原件与重排合订', edition.combined]);
        assert.equal(entry.links.length, expectedLinks.length);
        assert.deepEqual(Object.fromEntries(entry.links.map(link => [link.text, link.href])), Object.fromEntries(expectedLinks));
        for (const link of entry.links) {
          assert(link.name.includes(link.text));
          assert.equal(link.target, '_blank');
          assert.equal(link.rel, 'noopener noreferrer');
        }
      }
      if (!searchedEditions && studyEditions[book.id].length >= 8) {
        const input = details.getByRole('searchbox', {name:'查找本书学习版'});
        await input.fill('no-such-chapter-7391');
        assert.equal(await details.locator('.study-edition:visible').count(), 0);
        assert.match(await details.getByRole('status').innerText(), /没有找到/);
        await input.fill(studyEditions[book.id][0].title);
        assert(await sections.first().isVisible());
        await input.fill('');
        assert.equal(await details.locator('.study-edition:visible').count(), studyEditions[book.id].length);
        searchedEditions = true;
      }
      await details.locator('summary').click();
    }
    assert(searchedEditions);
    // Re-sort an expanded shelf, then find a book that was beyond the initial batch.
    const lateBook = catalog.books.find(book => book.id === completeIds.at(-1));
    await page.locator('#sort').selectOption('title');
    await assertFirstPage(page, total);
    await page.locator('#sort').selectOption('default');
    assert.equal(await page.locator('.book[data-id="'+lateBook.id+'"]').count(), 0);
    await page.locator('#search').fill(lateBook.title);
    assert(await page.locator('.book[data-id="'+lateBook.id+'"]').isVisible());
    await page.locator('#resetFilters').click();
    // A malformed source attachment must not hide the book's valid PDF.
    const sourceBook = matchingBooks.find(book => studyEditions[book.id].some(edition => edition.source));
    assert(sourceBook, 'Missing source-download fixture');
    const unsafeEditions = structuredClone(studyEditions);
    unsafeEditions[sourceBook.id] = unsafeEditions[sourceBook.id].map(edition => ({...edition, source:'https://example.com/source.zip'}));
    await page.route('**/study-editions.json', route => route.fulfill({json:{version:1, books:unsafeEditions}}));
    await page.reload(); await page.waitForSelector('.book');
    await page.locator('#search').fill(sourceBook.title);
    const sourceCard = page.locator('.book[data-id="'+sourceBook.id+'"]');
    await sourceCard.locator('.owner-originals > summary').click();
    assert.equal(await sourceCard.locator('.has-study-editions').count(), 0);
    assert.equal(await sourceCard.getByRole('link', {name:/下载源码/}).count(), 0);
    assert.equal(await sourceCard.locator('.owner-download').getAttribute('href'), sourceBook.ownerAccess.download);
    await page.unroute('**/study-editions.json');
    await page.reload(); await page.waitForSelector('.book');
    const managementBook = catalog.books.find(book => book.id === 'robbins-ob');
    await page.locator('#search').fill(managementBook.title);
    assert.equal(await page.locator('[data-id="robbins-ob"] .book-top span').first().innerText(),'管理');
    await page.locator('#search').fill('宏观经济学原理');
    assert(await page.locator(`[data-id="${bookBySearchTitle('宏观经济学原理')}"]`).isVisible());
    await page.locator('#search').fill('  曼昆   微观 ');
    assert(await page.locator(`[data-id="${bookBySearchTitle('曼昆微观经济学原理')}"]`).isVisible());
    await page.reload(); await page.waitForSelector('.book');
    assert(await page.locator(`[data-id="${bookBySearchTitle('曼昆微观经济学原理')}"]`).isVisible());
    await page.locator('#resetFilters').click();
    await page.locator('#format').selectOption('epub');
    assert.equal(await page.locator('.book').count(),catalog.books.filter(book=>book.format==='EPUB').length);
    await page.locator('[data-id="rosenberg-nvc"] .view').click();
    await page.waitForSelector('#previewPages img');
    await page.waitForFunction(()=>document.querySelector('#previewPages img').naturalWidth>0);
    assert.equal(await page.locator('#previewPages img').count(),10);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.querySelector('#previewPages').children.length===0);
    assert.equal(await page.evaluate(()=>document.activeElement.className),'view');
    await page.locator('#resetFilters').click();
    await page.locator('#search').fill('no-such-book');
    assert(await page.locator('#emptyState').isVisible());
    await page.locator('#emptyReset').click();
    // Full originals must not be served, even when their historical paths are known.
    for(const original of ['心理金融书籍/FinancialAccounting_Jonick.pdf','心理金融书籍/Rosenberg_Nonviolent_Communication.epub']) {
      assert.equal((await fetch('http://127.0.0.1:8765/'+encodeURI(original))).status,404);
    }
    for(const scheme of ['light','dark']) {
      await page.emulateMedia({colorScheme:scheme});
      assert.deepEqual((await new AxeBuilder({page}).analyze()).violations,[]);
      for(const width of [320,390,768,1440]) {
        await page.setViewportSize({width,height:900});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.emulateMedia({colorScheme:'light'});
    await page.reload(); await page.waitForSelector('.book');
    assert.equal(await page.locator('#tagDetails').getAttribute('open'),null);
    await page.screenshot({path:'/tmp/locked-shelf-mobile.png',fullPage:true});
    await page.locator('#search').fill(sourceBook.title);
    await sourceCard.locator('.owner-originals > summary').click();
    await sourceCard.getByRole('link', {name:/下载源码/}).waitFor({state:'visible'});
    await sourceCard.getByRole('link', {name:/下载PDF/}).waitFor({state:'visible'});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await sourceCard.screenshot({path:'/tmp/vocabulary-source-mobile.png'});
    await page.locator('#resetFilters').click();
    await page.route('**/books.json',route=>route.fulfill({status:500,body:'error'}));
    await page.reload(); await page.waitForSelector('#loadError:not([hidden])');
    await page.route('**/books.json',route=>route.fulfill({json:catalog}));
    await page.locator('#retryLoad').click(); await page.waitForSelector('.book');
    await assertFirstPage(page, total);
    const hostile={...catalog,books:[{...catalog.books[0],title:'<img src=x onerror=alert(1)>'}]};
    await page.route('**/books.json',route=>route.fulfill({json:hostile}));
    await page.reload(); await page.waitForSelector('.book');
    assert.equal(await page.locator('.book h3').innerText(),hostile.books[0].title);
    assert.deepEqual(await page.locator('.book img').evaluateAll(images=>images.map(image=>image.getAttribute('src'))),[
      new URL(hostile.books[0].preview.images[0],page.url()).href
    ]);
    const singlePage = {...catalog.books[0], pages:1, preview:{kind:'title-card', sourcePageCount:1, pageCount:1, images:catalog.books[0].preview.images.slice(0,1)}};
    await page.route('**/books.json', route => route.fulfill({json:{...catalog, books:[singlePage]}}));
    await page.reload(); await page.locator('.view').click();
    assert.equal(await page.locator('.view').innerText(), '查看题名卡');
    assert.equal(await page.locator('#previewPages figcaption').innerText(), '书目题名卡');
    await page.locator('#previewClose').click();
    await page.unroute('**/books.json');
    await page.goto('http://127.0.0.1:8765/shelf.html');
    await page.locator('.owner-entry').click();
    assert(page.url().endsWith('/upload.html'));
    const upload = page.locator('#privateUpload');
    assert.equal(await upload.getAttribute('href'),'https://github.com/Nicole8206929/study-materials-originals/releases');
    assert.equal(await page.locator('input[type=password]').count(),0);
    assert.equal(await page.locator('#copyBookmark,#installUploadHelper,#tampermonkeyInstall').count(),0);
    assert.equal(await page.locator('script[src^="assets/upload-checker.js"]').count(),1);
    await page.waitForFunction(()=>document.querySelector('#inventoryStatus').textContent.includes('核对记录还没载入'));
    assert.equal(await page.locator('#checkFiles').isDisabled(),false);
    assert((await page.locator('main').innerText()).includes('手机自带浏览器'));
    for (const scheme of ['light','dark']) {
      await page.emulateMedia({colorScheme:scheme});
      assert.deepEqual((await new AxeBuilder({page}).analyze()).violations,[]);
      for (const width of [320,390,768,1440]) {
        await page.setViewportSize({width,height:900});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.emulateMedia({colorScheme:'light'});
    await page.screenshot({path:'/tmp/book-upload-guide-mobile.png',fullPage:true});
    assert.deepEqual(errors,[]);
    console.log('PASS: catalogue, search, limited previews, owner upload navigation, mobile layout, accessibility and error recovery.');
  } finally { if(browser) await browser.close(); server.kill(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
