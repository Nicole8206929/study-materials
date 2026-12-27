const {chromium,firefox}=require('playwright');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const path=require('node:path');
const catalog=require('../books.json');
const excluded=require('../shelf-curation.json').excluded;
const books=catalog.books.filter(b=>!(b.id in excluded));
const book=books.find(b=>b.format==='PDF'&&b.pages>=12);
(async()=>{
 const server=spawn('python3',['-m','http.server','8798','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});
 try{
  const origin='http://127.0.0.1:8798';
  for(let i=0;i<40;i++){try{if((await fetch(origin+'/library-overview.html')).ok)break;}catch{} await new Promise(r=>setTimeout(r,100));}
  for(const [name,engine] of Object.entries({chromium,firefox})){
   const browser=await engine.launch({headless:true});try{
    const page=await browser.newPage({viewport:{width:390,height:800}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/library-overview.html');await page.locator('#content').waitFor({state:'visible'});
    assert.equal(Number(await page.locator('#bookCount').innerText()),books.length);
    for(const w of [320,390,768,1440]){
     await page.setViewportSize({width:w,height:900});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.locator('#bookQuery').fill(book.title);await page.locator('#bookChoice').selectOption(book.id);
    await page.locator('#page').fill('12');await page.locator('#save').click();
    assert.match(await page.locator('#saveStatus').innerText(),/已保存/);
    await page.reload();await page.locator('#content').waitFor({state:'visible'});
    assert.match(await page.locator('#records').innerText(),/已读至第 12 页/);
    assert.equal(await page.locator('#records a').getAttribute('href'),'shelf.html?book='+encodeURIComponent(book.id));
    await page.locator('#records button').click();assert.match(await page.locator('#records').innerText(),/暂无阅读记录/);
    await page.route('**/books.json',r=>r.fulfill({status:503,body:''}));
    await page.reload();await page.locator('#retry').waitFor({state:'visible'});
    await page.unroute('**/books.json');await page.locator('#retry').click();await page.locator('#content').waitFor({state:'visible'});
    assert.deepEqual(errors,[]);console.log('PASS '+name+': responsive overview, local progress, retry');
   }finally{await browser.close();}
  }
 }finally{server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
