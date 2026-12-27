const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const {chromium} = require('playwright');
const {AxeBuilder} = require('@axe-core/playwright');

// Deliberately no root-level files. A stray /assets URL must fail this test.
const root = path.resolve(__dirname, '..');
const prefix = '/study-materials/';
const types = {html:'text/html; charset=utf-8', css:'text/css', mjs:'text/javascript',js:'text/javascript', json:'application/json', webp:'image/webp',jpg:'image/jpeg',woff:'font/woff',svg:'image/svg+xml'};
const server = http.createServer((req,res)=>{
  const route=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,route.slice(prefix.length)||'index.html');
  if(!route.startsWith(prefix)||!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){
    res.writeHead(404);res.end();return;
  }
  res.setHeader('Content-Type',types[file.split('.').at(-1)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
const catalog=require('../books.json');
const id='bd-c9ca9940b9e8';
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port+prefix;
  const browser=await chromium.launch();
  try{
    const ctx=await browser.newContext({hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce',permissions:['clipboard-read','clipboard-write']});
    await ctx.route('**/upload-service.json',r=>r.fulfill({json:{version:1,ready:false}}));
    const page=await ctx.newPage();
    const errors=[], images=new Set();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.url().includes('/previews/'))images.add(r.url());});
    const open=async route=>{await page.goto(base+route);await page.waitForSelector('#books[aria-busy=false]',{state:'attached'});};
    const click=sel=>page.locator(sel).first().click();
    const exists=sel=>page.waitForSelector(sel);
    const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('dialog[open], #detailContent')].every(e=>e.scrollWidth<=e.clientWidth+1)), 'overflow at '+page.viewportSize().width+'px');
    await page.goto(base);
    assert.equal(images.size,0);
    assert.equal(await page.locator('.signature').innerText(),'kees');
    assert.equal(await page.locator('[data-topics] a').count(),3);
    await page.locator('.choices a[href="about.html"]').tap();
    await page.waitForURL(base+'about.html');
    assert.equal(await page.locator('h1 strong').innerText(),'kees');
    await page.locator('.menu-toggle').tap();
    await exists('#extraNav [data-route=about][aria-current=page]');
    await page.keyboard.press('Escape');
    await page.goto(base+'#about');
    await page.waitForURL(base+'about.html');
    await page.reload();
    await exists('#intro a');
    assert.equal(await page.locator('#personal section').count(),0);
    await page.route('**/assets/profile.json',r=>r.fulfill({json:{intro:'第一段\n第二段',journey:'',now:'<b>文字</b>',interests:'测'.repeat(150)}}));
    await page.reload();
    await exists('#personal #interests');
    await fits();
    assert.equal(await page.locator('#intro p').count(),2);
    assert.equal(await page.locator('#personal section').count(),2);
    assert.equal(await page.locator('#now p').innerText(),'<b>文字</b>');
    await page.unroute('**/assets/profile.json');
    await page.goto(base);
    console.log('PASS: kees identity, guide links, mobile about menu, legacy #about, multiline text, blank and escaped fields.');
    await page.locator('[data-graph] button').tap();
    assert.equal(await page.locator('.edge.in').count(),2);
    await page.locator('[data-graph] button').tap();
    assert.equal(await page.locator('.edge.in').count(),3);
    await page.locator('.site-head nav [data-route=shelf]').tap();
    await exists('.book');
    assert(images.size<catalog.books.length);
    for(const query of ['徐俊明','网络流','9787312044533','图论及其应用 第四版']){
      await page.fill('#search',query);
      assert.equal(await page.locator('#books [data-id="'+id+'"]').count(),1);
    }
    await click('.book-link');
    await exists('dialog#detail[open]');
    await click('.share-link');
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),base+'shelf.html?book='+id);
    await click('#detail .related-guide');
    await exists('.equation');
    await click('.source a');
    await exists('dialog#detail[open]');
    const image=catalog.books.find(x=>x.id===id).preview.images[2];
    await page.route(base+image,r=>r.abort(),{times:1});
    await click('#detail .view');
    await click('#previewPages .primary');
    await page.waitForFunction(()=>document.querySelectorAll('#previewPages img')[2]?.naturalWidth>0);
    await page.goBack();
    await exists('dialog#detail[open]');
    assert.equal(await page.locator('#previewModal[open]').count(),0);
    await page.goForward();
    await exists('#previewModal[open]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#previewModal',{state:'hidden'});
    console.log('PASS: subpath, no eager shelf on homepage, graph interaction, four queries, clean link, guide, retry and dialog navigation.');
    for(const q of ['?group=mathematics','?cat=university-math&subcat=analysis']){
      await open(q);await page.reload();await exists('.book');
      assert.equal(new URL(page.url()).search,q);
      await click('#moreBooks');await page.waitForSelector('#books .books .book');
      const count=await page.locator('#books .book').count();
      assert(count>24);
      const card=page.locator('#books .book').nth(count-2);
      await card.scrollIntoViewIfNeeded();
      const pos=await page.evaluate(()=>scrollY);
      await card.locator('.view').click();await exists('#previewModal[open]');
      await page.goBack();await page.waitForSelector('#previewModal',{state:'hidden'});
      assert.equal(await page.locator('#books .book').count(),count);
      assert.equal(new URL(page.url()).search,q);
      assert(Math.abs(await page.evaluate(()=>scrollY)-pos)<6);
    }
    await open('?q=all');await page.reload();await exists('.book');assert.equal(await page.inputValue('#search'),'all');
    await open('#catalogSearch');assert.equal(new URL(page.url()).hash,'#catalogSearch');
    await open('?cat=english&q=徐俊明');await click('#emptyGlobal');await exists('.book[data-id="'+id+'"]');
    await page.fill('#search','GTM 代数合订本');await click('.book-link');await click('#detail .parts summary');
    assert.equal(await page.locator('.parts li').count(),34);
    await open('shelf.html?kind=讲义');
    assert((await page.locator('.book').count())>0);
    assert.equal(await page.inputValue('#kind'),'讲义');
    await open('shelf.html?book=upload-735644213');await click('#detail .owner-originals summary');
    await page.fill('#detail .edition-query input','预科物理');await exists('#detail .study-edition:not([hidden])');
    await open('shelf.html?book='+Object.keys(require('../shelf-curation.json').excluded)[0]);
    assert.equal(await page.locator('#detail[open]').count(),0);
    await exists('#collectionNotice');
    console.log('PASS: saved filters, expanded result count and scroll, legacy anchors, global scope, contents, multiple editions and exclusions.');
    for(const [w,h] of [[360,780],[390,844],[768,1024],[1024,768],[1440,900]]){
      await page.setViewportSize({width:w,height:h});
      await page.emulateMedia({colorScheme:w===1024?'dark':'light'});
      for(const slug of ['', 'about.html','notes.html','notes.html?topic=gradient','projects.html','shelf.html?book=qf-activeportfolio']){
        await page.goto(base+slug);
        if(slug.startsWith('shelf'))await exists('#detail[open]');
        assert((await page.title()).includes('kees'));
        assert(!(await page.locator('body').innerText()).includes('Nicole'));
        await fits();
        if(w===360||w===768) {
          await page.evaluate(()=>document.documentElement.style.fontSize='200%');
          await fits();
        }
      }
    }
    await page.setViewportSize({width:360,height:350});
    await page.route('**/previews/**',r=>r.abort());
    await open('shelf.html?q=徐俊明');
    await exists('.cover-fallback');
    await page.fill('#search','徐俊明');await page.keyboard.press('Enter');await fits();
    await page.unroute('**/previews/**');
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+'notes.html?topic=matching');
    for(const slug of ['', 'about.html','notes.html','notes.html?topic=matching','projects.html','shelf.html?book='+id+'&view=preview']){
      await page.goto(base+slug);
      if(slug.startsWith('shelf'))await exists('#previewModal[open]');
      const result=await new AxeBuilder({page}).analyze();
      assert.deepEqual(result.violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),[]);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: five widths, 200% text, keyboard-sized viewport, missing cover, dark mode, public page accessibility.');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
