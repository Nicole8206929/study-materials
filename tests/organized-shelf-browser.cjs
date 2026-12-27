const assert=require('node:assert/strict'),{spawn}=require('node:child_process'),path=require('node:path'),{chromium,firefox}=require('playwright'),{AxeBuilder}=require('@axe-core/playwright');
const data=require('../books.json');
const {assertFirstPage, showAllBooks} = require('./catalogue-pagination.cjs');
const studyEditions=require('../study-editions.json').books;
(async()=>{const server=spawn('python3',['-m','http.server','8782','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});try{
 for(let n=0;n<30;n++){try{if((await fetch('http://127.0.0.1:8782/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 for(const [engine,type]of Object.entries({chromium,firefox})){
  const browser=await type.launch({headless:true});try{
   const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];
   await context.route('**/upload-service.json',r=>r.fulfill({json:{version:1,ready:false}}));page.on('pageerror',e=>errors.push(e.message));
   // Keep the catalogue regression fixtures stable when the published curation changes.
   await context.route('**/shelf-curation.json',r=>r.fulfill({status:404}));
   await page.goto('http://127.0.0.1:8782/shelf.html');await page.waitForSelector('.book');
   assert.equal(await page.locator('#subjectDetails').getAttribute('open'),null);
   // Newly appended records, browser-local favourites and layout preferences.
   const newest = data.books.at(-1);
   assert((await page.locator('#newBookName').innerText()).includes(newest.title));
   await page.locator('#newArrival').click();
   assert.equal(await page.locator('#search').inputValue(), newest.title);
   const newCard = page.locator('.book[data-id="' + newest.id + '"]');
   await newCard.locator('.cover-button').click();
   assert.equal(await page.locator('#previewTitle').innerText(), newest.title);
   await page.locator('#previewClose').click();
   await newCard.locator('.save-book').click();
   await page.locator('#favorites').click();
   await page.locator('#listView').click();
   await page.reload();
   await newCard.waitFor();
   assert.equal(await page.locator('#books').getAttribute('data-layout'), 'list');
   assert.equal(await page.locator('.book').count(), 1);
   assert.equal(await newCard.locator('.owner-download').getAttribute('href'), newest.ownerAccess.download);
   await newCard.locator('.save-book').click();
   assert(await page.locator('#emptyState').isVisible());
   await page.locator('#gridView').click();
   await page.locator('#emptyReset').click();
   await page.locator('#sort').selectOption('recent');
   await page.reload();
   await page.waitForSelector('.book');
   assert.equal(await page.locator('.book').first().getAttribute('data-id'),newest.id);
   await page.locator('.active-filter[data-value="sort"]').click();
   await assertFirstPage(page, data.books.length);
   const hub = page.locator('.subject-hub[data-group="mathematics"]');
   await hub.click();
   assert.equal(new URL(page.url()).searchParams.get('group'), 'mathematics');
   const mathIds = data.categoryGroups.find(group => group.id === 'mathematics').ids;
   await assertFirstPage(page, data.books.filter(b => (b.cats||[b.cat]).some(id => mathIds.includes(id))).length);
   await page.goBack();
   await assertFirstPage(page, data.books.length);
   await page.goForward();
   assert(await page.locator('#subjectDetails').evaluate(el=>el.open));
   await page.locator('.category[data-value="university-math"]').click();
   assert.equal(await page.locator('#subjectDetails').getAttribute('open'),null);assert.equal(await page.locator('#currentCategory').innerText(),'大学数学');
   await page.locator('.subcategory[data-value="probability-statistics"]').click();
   const uploadUrl = new URL(await page.locator('.owner-entry').getAttribute('href'), page.url());
   assert.equal(uploadUrl.searchParams.get('cat'), 'university-math');
   assert.equal(uploadUrl.searchParams.get('subcat'), 'probability-statistics');
   for(const id of ['openintro-stats','bd-8353d999e3be','bd-7f4666c08ea6'])assert(await page.locator('.book[data-id="'+id+'"]').isVisible());
   await page.goto('http://127.0.0.1:8782/?cat=university-math&subcat=differential-geometry');await page.waitForSelector('.book');
   assert.equal(new URL(page.url()).searchParams.get('subcat'),'geometry-topology');assert.equal(new URL(page.url()).searchParams.get('tag'),'微分几何');
   await page.goto('http://127.0.0.1:8782/?cat=artificial-intelligence');await page.waitForSelector('.book');
   const aiIds = data.books.filter(b=>(b.cats||[b.cat]).includes('artificial-intelligence')).map(b=>b.id).sort();
   assert.deepEqual((await showAllBooks(page, aiIds.length)).sort(), aiIds);
   await page.goto('http://127.0.0.1:8782/?cat=statistics');await page.waitForSelector('.book');assert(await page.locator('.book[data-id="openintro-stats"]').isVisible());
   await page.locator('#resetFilters').click();await page.locator('#search').fill('13.Abstract Algebra 3E.pdf');assert.equal(await page.locator('.book').count(),1);
   assert.equal(await page.locator('.book').getAttribute('data-id'),'bd-ac70ba6c42a2');
   await page.locator('.book-details summary').click();assert((await page.locator('.book .desc').innerText()).includes('三个完全相同'));
   await page.locator('.view').click();await page.waitForFunction(()=>document.querySelector('#previewPages img')?.naturalWidth>0);assert.equal(await page.locator('#previewPages img').count(),10);await page.locator('#previewClose').click();
   await page.locator('#clearSearch').click();await page.locator('#tagDetails summary').click();await page.locator('#tagSearch').fill('九学');await page.locator('#tagFilter .tag-chip[data-value="九学"]').click();
   const jiuStudyCount = data.books.filter(b => b.tags.includes('九学')).length;
   const ids=await showAllBooks(page, jiuStudyCount);assert.equal(ids.length,new Set(ids).size);assert(ids.includes('upload-735645128'));
   await page.locator('.active-filter[data-value="tag"]').click();await assertFirstPage(page, data.books.length);
   await page.locator('#tagSearch').fill('not-a-tag');assert((await page.locator('#tagFilter').innerText()).includes('没有匹配'));
   await page.locator('#resetFilters').click();await page.locator('#search').fill('not-a-real-book');assert(await page.locator('#emptyState').isVisible());await page.locator('#emptyReset').click();
   for(const scheme of ['light','dark']){
    await page.emulateMedia({colorScheme:scheme});await page.locator('#tagDetails').evaluate(el=>el.open=true);await page.locator('#tagSearch').fill('');
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
    assert.deepEqual((await new AxeBuilder({page}).analyze()).violations,[]);
   }
   await page.setViewportSize({width:390,height:844});assert.deepEqual((await new AxeBuilder({page}).analyze()).violations,[]);
   await page.locator('#search').fill('Quantitative Trading');assert.equal(await page.locator('.book[data-id="qf-quanttrading"] .owner-download').getAttribute('href'),data.books.find(b=>b.id==='qf-quanttrading').ownerAccess.download);
   await page.goto('http://127.0.0.1:8782/upload.html?legacyUpload=1&cat=statistics');await page.waitForSelector('#uploadSubcategories input[value="probability-statistics"]');
   assert(await page.locator('#uploadCategories input[value="university-math"]').isChecked());assert(await page.locator('#uploadSubcategories input[value="probability-statistics"]').isChecked());
   await page.goto('http://127.0.0.1:8782/upload.html?legacyUpload=1&cat=artificial-intelligence');await page.waitForSelector('#uploadCategories input[value="artificial-intelligence"]');
   assert.equal(new URL(page.url()).searchParams.get('cat'),'artificial-intelligence');assert(await page.locator('#uploadCategories input[value="artificial-intelligence"]').isChecked());
   // Curated entries are absent in results and tag counts; duplicate names still lead to the retained work.
   const retained = data.books.find(book => book.id === 'bd-ac70ba6c42a2');
   const duplicate = {...retained, id:'shelf-test-old-edition', title:'历史版测试书目', searchTitles:['obsolete-textbook-filename.pdf'], tags:['历史版测试标签']};
   const unrelated = {...retained, id:'shelf-test-excluded', title:'无关内容测试条目', searchTitles:[], tags:[]};
   await page.route('**/books.json', route => route.fulfill({json:{...data, books:[...data.books, duplicate, unrelated]}}));
   const view = duplicate.ownerAccess.view;
   await page.route('**/shelf-curation.json', route => route.fulfill({json:{version:1, excluded:{[duplicate.id]:{replacement:retained.id, location:'合订本第 11–22 页', view}, [unrelated.id]:{}}}}));
   await page.goto('http://127.0.0.1:8782/shelf.html'); await page.waitForSelector('.book');
   const displayedIds = await showAllBooks(page, data.books.length);
   assert.equal(displayedIds.length, data.books.length);
   assert.equal(displayedIds.length, new Set(displayedIds).size);
   assert(await page.locator('.result-section').count() > 1);
   await page.locator('#search').fill('obsolete-textbook-filename.pdf');
   assert.deepEqual(await page.locator('.book').evaluateAll(cards => cards.map(card => card.dataset.id)), [retained.id]);
   assert.equal(await page.locator('.result-section').count(), 0);
   await page.locator('.owner-originals summary').click();
   const locations = page.getByRole('list',{name:'收录位置'});
   assert.match(await locations.innerText(), /历史版测试书目.*\n合订本第 11–22 页/);
   assert.equal(await locations.getByRole('link',{name:/单独查看/}).getAttribute('href'), view);
   await page.locator('#search').fill('无关内容测试条目');
   assert(await page.locator('#emptyState').isVisible());
   await page.locator('#resetFilters').click();
   await page.locator('#edition').selectOption('answers');
   const expected = data.books.filter(book => book.ownerAccess && studyEditions[book.id]?.some(entry => entry.answers)).map(book => book.id).sort();
   assert(expected.length > 0);
   assert.deepEqual((await showAllBooks(page, expected.length)).sort(), expected);
   assert.equal(new URL(page.url()).searchParams.get('edition'), 'answers');
   await page.reload(); await page.waitForSelector('.book');
   assert.equal(await page.locator('#edition').inputValue(), 'answers');
   await page.locator('.active-filter[data-value="edition"]').click();
   await assertFirstPage(page, data.books.length);
   await page.route('**/shelf-curation.json', route => route.fulfill({status:500}));
   await page.reload(); await page.locator('#loadError:not([hidden])').waitFor();
   assert.deepEqual(errors,[]);console.log('PASS '+engine+': organized mobile catalogue, legacy URLs, contextual tags, unique search, original download, preview, upload aliases and accessibility.');
  }finally{await browser.close();}
 }
}finally{server.kill();}})().catch(e=>{console.error(e);process.exitCode=1;});
