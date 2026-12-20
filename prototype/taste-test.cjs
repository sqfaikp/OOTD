// Replay the two recorded recognition results with no requests to paid providers.
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const {messagesFor}=require('./server.cjs');
const path=require('node:path');
const dir=path.join(__dirname,'../output/seedream/auto-pair-01');
const examples=[1,2].map(i=>require(path.join(dir,i+'-report.json')));
const payload=input=>JSON.parse(messagesFor(input)[1].content);
for(const [i,record] of examples.entries()){
 const item=record.recognition.result;
 const input={intent:'free',text:'推荐三套',main:'main',catalog:[{id:'main',...item}]};
 const sent=payload(input);
 assert.equal(sent.catalog[0].details,item.details);
 assert.ok(sent.guidance.references.some(r=>r.source.includes((i+1)+'.jpg')));
 assert.match(sent.guidance.rules.join(' '),i?/帽层/:/图案/);
 assert.doesNotMatch(messagesFor(input)[0].content,/p0\+s0|优先考虑水洗牛仔裤/);
 console.log(item.name,sent.guidance.references.map(r=>r.title))
}
assert.deepEqual(payload({intent:'chat',text:'你好',catalog:[]}).guidance.references,[]);
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const errors=[],calls=[];p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/**',async route=>{
   if(!route.request().url().endsWith('/api/style')){errors.push('unexpected API');return route.abort()}
   const input=route.request().postDataJSON();calls.push(input);
   const messages=messagesFor(input);
   if(input.intent==='inspiration'){
    assert.equal(messages[1].content[1].image_url.url,input.image);
    return route.fulfill({json:{result:{notes:'低饱和配色，偏好短外套'},metrics:{ms:1}}})
   }
   const looks=[['knit','p1','s1'],['knit','p2','s1'],['knit','p3','s3']].map(ids=>({ids,style:'休闲',reason:'裤长露出鞋面。'}));
   await route.fulfill({json:{result:{action:'free',main:'knit',looks},basis:JSON.parse(messages[1].content).guidance,metrics:{ms:1}}})
  });
  const click=a=>p.locator('[data-a="'+a+'"]:visible').last().click();
  await p.goto('http://127.0.0.1:5178/');
  await click('use:knit');await click('make:free');await click('fav');await click('next');await click('fav');
  assert.deepEqual(await p.evaluate(()=>contextFor('free','测试').taste.signals),[]);
  await click('basis');assert.match(await p.locator('#sheet').innerText(),/针织衫与直筒裤/);
  await click('prefs');await p.locator('#useFavorites').check();
  await p.locator('#styleFile').setInputFiles(path.join(dir,'2.jpg'));
  await p.waitForSelector('#styleConfirm:visible');assert.equal(calls.length,1);
  await click('extractTaste');await p.waitForFunction(()=>document.querySelector('#tasteNotes').value.includes('低饱和'));
  await p.fill('#tasteNotes','低饱和配色，喜欢短夹克');
  await click('prefsOk');await p.reload();await click('use:knit');await click('make:free');await click('basis');
  assert.equal(calls.length,3);
  const taste=payload(calls[2]).taste;
  assert.equal(taste.notes,'低饱和配色，喜欢短夹克');
  assert.ok(taste.signals.includes('帆布鞋'));assert.ok(!taste.signals.includes('牛仔'));
  assert.ok(!JSON.stringify(calls[2]).includes('base64'));
  assert.match(await p.locator('#sheet').innerText(),/短夹克/);
  await click('close');await click('fav');
  assert.deepEqual(await p.evaluate(()=>favoriteSignals()),[]);
  await p.setViewportSize({width:320,height:640});await click('nav:2');await click('prefs');
  assert.ok(await p.locator('#sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await p.locator('#useFavorites').uncheck();await p.fill('#tasteNotes','');await click('prefsOk');
  assert.deepEqual(await p.evaluate(()=>contextFor('free','测试').taste),{notes:'',signals:[]});
  const rejected=await p.evaluate(()=>{
   const ctx=contextFor('closet','只用衣橱');
   try{planResult({action:'closet',looks:[{ids:['knit','p1']}]},ctx);return false}catch{return true}
  });
  assert.ok(rejected);assert.deepEqual(errors,[]);
  console.log('Passed preferences, confirmation, favorite removal, history, narrow screen and closet limits. No billed requests.')
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,300),e.stack?.split('\n').filter(x=>x.includes('taste-test')).slice(-2));process.exitCode=1})
