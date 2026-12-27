const assert=require('node:assert/strict');
const {chromium,firefox}=require('playwright');
const {spawn}=require('node:child_process');
const {createHash,createCipheriv,randomBytes}=require('node:crypto');
const path=require('node:path');
const origin='http://127.0.0.1:8797',service='https://nicole-private-book-upload.vibrantcloth2.chatgpt.site';
(async()=>{
 const server=spawn('python3',['-m','http.server','8797','--bind','127.0.0.1'],{cwd:path.join(__dirname,'..'),stdio:'ignore'});
 try{
  for(let i=0;i<30;i++){try{if((await fetch(origin)).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  for(const [name,type] of Object.entries({chromium,firefox})){
   const browser=await type.launch();
   try{
    const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();
    const errors=[];context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    let challenge,sessionToken,holdHealth=false,releaseHealth,githubReady=true,failLoginStart=false;
    let unsafeTicket=false, ticketDenied=false, tickets=[], originals=[];
    const healthGate=new Promise(resolve=>{releaseHealth=resolve;});
    const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Content-Type':'application/json'};
    await context.route(service+'/**',async route=>{
     const req=route.request(),url=new URL(req.url()),send=(data,status=200)=>route.fulfill({status,headers:cors,body:JSON.stringify(data)});
     if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors});
     if(url.pathname==='/library-state')return send({version:1,removedIds:[]});
     if(url.pathname==='/health'){if(holdHealth&&req.frame().page()===page)await healthGate;return send({archiveReady:true,githubLoginReady:githubReady});}
     if(url.pathname==='/api/session')return sessionToken&&req.headers().authorization==='Bearer '+sessionToken?send({connected:true}):send({error:{code:'session_required',message:'请先登录'}},401);
     if(url.pathname==='/api/batches')return send({batches:[]});
     if(url.pathname==='/api/originals/gtm-20261207/ticket'){
      assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,'Bearer '+sessionToken);
      if(ticketDenied)return send({error:{code:'session_expired',message:'请重新登录'}},401);
      const {intent}=req.postDataJSON();assert(['view','download'].includes(intent));tickets.push(intent);
      const expires=Math.floor(Date.now()/1000)+3600;
      const original=new URL('/originals/gtm-20261207',unsafeTicket?'https://example.invalid':service);
      original.search=new URLSearchParams({intent,expires,signature:'b'.repeat(64)});
      return send({url:original.href,expires});
     }
     if(url.pathname==='/originals/gtm-20261207'){
      assert.equal(req.headers().authorization,undefined);assert.equal(req.headers().referer,undefined);
      const intent=url.searchParams.get('intent');originals.push(intent);
      if(intent==='download')return route.fulfill({headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="GTM.pdf"'},body:'%PDF-1.7\nfixture'});
      return route.fulfill({contentType:'text/plain',body:'Full reading copy fixture'});
     }
     if(url.pathname==='/auth/github/start'||url.pathname==='/auth/github/bootstrap'){
      if(failLoginStart){failLoginStart=false;return send({error:{code:'github_unavailable',message:'暂时无法连接 GitHub，请重试。'}},503);}
      const body=req.postDataJSON();challenge=body.challenge;assert.match(challenge,/^[A-Za-z0-9_-]{43}$/);if(url.pathname.endsWith('bootstrap'))assert.equal(body.key,'s'.repeat(43));return send({url:service+'/auth/github/'+(!githubReady||url.pathname.endsWith('bootstrap')?'setup':'authorize')+'?state=browser-fixture'});
     }
     if(['/auth/github/authorize','/auth/github/setup'].includes(url.pathname)){githubReady=true;return route.fulfill({status:303,headers:{Location:origin+'/upload.html#github='+'g'.repeat(43)+'&challenge='+challenge}});}
     if(url.pathname==='/auth/github/complete'){
      const body=req.postDataJSON();assert.equal(createHash('sha256').update(body.verifier).digest('base64url'),challenge);assert.equal(body.grant,'g'.repeat(43));assert.match(body.clientToken,/^[A-Za-z0-9_-]{43}$/);sessionToken=body.clientToken;return send({token:sessionToken,scope:'owner',expires:Date.now()/1000+86400});
     }
     throw new Error('Unexpected service route '+url.pathname);
    });
    await page.goto(origin+'/upload.html',{waitUntil:'networkidle'});
    // Let initial authentication complete before deliberately holding the reconnect response.
    await page.locator("#githubLogin").waitFor({state:"visible"});
    await page.locator('#directFiles').setInputFiles({name:'手机原文件.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\nbook')});
    holdHealth=true;await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.locator('#githubLogin').click({timeout:5000});
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('nicole-direct-session-v1')||'null')?.token,{},{timeout:10000});
    holdHealth=false;releaseHealth();
    await page.waitForFunction(()=>document.querySelector('#directOwnerState').textContent.includes('私有资料库已连接'),{},{timeout:15000});
    assert.equal(await page.locator('#directFileList li').count(),1,'the original selected phone File survives sign-in');
    assert.equal(await page.locator('#startNewUpload').isEnabled(),true);
    assert.equal(new URL(page.url()).origin,origin);assert.deepEqual(errors,[]);
    assert.equal(await page.locator('#directActivation').isVisible(),false);
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('nicole-direct-session-v1')));assert.equal(saved.token,sessionToken);assert.equal(saved.scope,'owner');
    await page.reload({waitUntil:'networkidle'});await page.waitForFunction(()=>document.querySelector('#directOwnerState').textContent.includes('私有资料库已连接'));
    await page.evaluate(()=>localStorage.clear());sessionToken=undefined;
    await page.goto(origin+'/upload.html?first-github-connection=1#githubSetup='+'s'.repeat(43),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#directOwnerState').textContent.includes('私有资料库已连接'),{},{timeout:15000});
    assert.equal(new URL(page.url()).hash,'');assert.deepEqual(errors,[]);
    const key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    const encrypted=Buffer.concat([cipher.update(JSON.stringify({version:1,checkedAt:new Date().toISOString(),expectedCount:1,uploaded:[]})),cipher.final(),cipher.getAuthTag()]);
    await context.route('**/upload-check-data/*.json',r=>r.fulfill({json:{version:1,iv:iv.toString('base64url'),data:encrypted.toString('base64url')}}));
    await context.route('**/upload-service.json',async r=>{await new Promise(resolve=>setTimeout(resolve,200));return r.fulfill({json:{version:1,ready:true,endpoint:service}});});
    await page.evaluate(({id,key})=>{localStorage.clear();localStorage.setItem('nicole-upload-check-context-v1',JSON.stringify({id,key}));},{id:'a'.repeat(32),key:key.toString('base64url')});sessionToken=undefined;
    await page.goto(origin+'/upload.html?first-github-connection=2#githubSetup='+'s'.repeat(43),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('#directOwnerState').textContent.includes('私有资料库已连接'),{},{timeout:10000});
    assert.deepEqual(errors,[]);
    await page.evaluate(()=>localStorage.removeItem('nicole-direct-session-v1'));sessionToken=undefined;githubReady=false;
    await page.goto(origin+'/upload.html?connect=github',{waitUntil:'networkidle'});
    await page.locator('#githubLogin').waitFor({state:'visible',timeout:3000});
    assert.match(await page.locator('#githubLogin').innerText(),/连接 GitHub/);
    failLoginStart=true;await page.locator('#githubLogin').click();
    await page.waitForFunction(()=>document.querySelector('#githubLoginNotice')?.textContent.includes('暂时无法连接 GitHub'));
    assert.equal(await page.locator('#githubLogin').isEnabled(),true);
    await page.locator('#githubLogin').click();
    await page.waitForFunction(()=>document.querySelector('#directOwnerState').textContent.includes('私有资料库已连接'),{},{timeout:10000});
    assert.equal(new URL(page.url()).hash,'');assert.deepEqual(errors,[]);
    const originalPage=origin+'/owner-original.html?book=gtm-20261207&intent=';
    ticketDenied=true;await page.goto(originalPage+'download');
    await page.getByRole('button',{name:'使用 GitHub 登录'}).waitFor();
    assert.equal(originals.length,0);ticketDenied=false;
    await page.goto(origin+'/?q=GTM');
    const gtm=page.locator('.book[data-id="upload-737626449"]');
    await gtm.locator('.owner-originals > summary').click();
    const readerOpened=page.waitForEvent('popup');
    await gtm.locator('.owner-view').click();
    const reader=await readerOpened;
    await reader.waitForURL(service+'/originals/gtm-20261207?**');
    assert.deepEqual(originals,['view']);
    await reader.close();
    // GitHub returns to its existing upload callback; the verified challenge remembers the original in this tab.
    await page.goto(origin+'/owner-original.html?book=unknown&intent=view');
    await page.getByText('原件链接无效，请返回书目重新打开。').waitFor();
    assert.deepEqual(tickets,['view']);
    await page.evaluate(()=>localStorage.clear());sessionToken=undefined;
    await page.goto(originalPage+'download');
    await page.getByRole('button',{name:'使用 GitHub 登录'}).waitFor();
    assert.deepEqual(tickets,['view']);
    const downloadEvent=page.waitForEvent('download');
    await page.getByRole('button',{name:'使用 GitHub 登录'}).click();
    const download=await downloadEvent;
    assert.equal(download.suggestedFilename(),'GTM.pdf');assert.equal(await download.failure(),null);
    assert.deepEqual(originals,['view','download']);assert.deepEqual(tickets,['view','download']);
    // An untrusted ticket URL leaves the reader on the local page and can be retried.
    unsafeTicket=true;await page.goto(originalPage+'view');
    await page.getByRole('button',{name:'重试'}).waitFor();
    assert.equal(page.url(),originalPage+'view');assert.equal(originals.length,2);
    unsafeTicket=false;await page.getByRole('button',{name:'重试'}).click();
    await page.waitForURL(service+'/originals/gtm-20261207?**');
    assert.deepEqual(originals,['view','download','view']);assert.deepEqual(errors,[]);
    console.log('PASS '+name+': GitHub login, upload selection, authenticated GTM view/download and same-book login return. Denied sessions and untrusted original destinations are blocked. GitHub and receiver responses are fixtures.');
   }finally{await browser.close();}
  }
 }finally{server.kill('SIGTERM');}
})().catch(e=>{console.error(e);process.exitCode=1;});
