// Explicit, metered smoke test. Uses a fresh browser profile, synthetic text and a drawn test fixture only.
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
(async()=>{
 if(!process.argv.includes('--live'))throw Error('Pass --live to make metered API calls.');
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
 const page=await b.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 page.setDefaultTimeout(65000);
 page.on('pageerror',e=>console.log('Browser error:',e.name));
 const click=a=>page.locator('[data-a="'+a+'"]:visible').last().click();
 await page.goto('http://127.0.0.1:5178/');
 await page.waitForSelector('.provider',{timeout:3500});
 async function call(a){
  const pending=page.waitForResponse(r=>r.url().endsWith('/api/style'));
  await click(a);
  const resp=await pending,data=await resp.json();
  if(data.error)throw Error(data.error);
  await page.waitForSelector('#aiWait',{state:'detached'});
  await page.waitForTimeout(120);
  console.log(a,data.metrics,data.result?.action||data.result?.cat,data.result?.looks?.length||'');
  if(await page.locator('#sheet[open] h2').innerText({timeout:170}).catch(()=>'')==='本次请求未完成')throw Error(await page.locator('#sheet p').innerText())
 }
 if(process.argv.includes('--styles')){
  await click('use:knit');await call('make:free');
  assert.equal(await page.locator('.dots i').count(),3);
  await page.locator('.compose input').fill('第二套只换成黑色匡威帆布鞋，其他不变');
  await call('send');
  assert.equal(await page.locator('.pending').count(),1);
  await click('generate');await click('localGenerate');await click('apply');
  assert.match(await page.locator('#body').innerText(),/2 \/ 3/);
  await click('new');
 }
 if(process.argv.includes('--closet')){
  await click('use:knit');await page.locator('.compose input').fill('只用衣橱里的裤子，周末去逛街，不要迷彩。');await call('send');
  assert.equal(await page.locator('.dots i').count(),1);assert.equal(await page.locator('[data-a="detail:W01"]').count(),1);
  await page.locator('.compose input').fill('如果要看展，这套的颜色为什么合适？只要简短的文字解释。');await call('send');assert.ok(await page.locator('.assistant').count()>=1);
  await click('new');
 }
 if(process.argv.includes('--image')){
  const sample=await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=c.height=360;
   const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,360,360);
   g.fillStyle='#156ac7';g.fill(new Path2D('M133 44Q180 114 227 44L273 64L341 142L284 188L258 157L258 316L102 316L102 157L76 188L19 142L87 64Z'));
   return c.toDataURL('image/jpeg').split(',')[1]
  });
  await page.locator('#upload').setInputFiles({name:'fixture.jpg',mimeType:'image/jpeg',buffer:Buffer.from(sample,'base64')});
  await call('recognize');assert.equal(await page.locator('#category').inputValue(),'top');
  assert.match(await page.locator('#itemName').inputValue(),/蓝/);console.log('Image recognized:',await page.locator('#itemName').inputValue())
 }
 console.log('Live browser checks passed')
 }finally{await b.close()}
})().catch(e=>{console.error(e.message.slice(0,240));process.exitCode=1})
