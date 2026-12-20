// Checks the actual displayed image across draft, generation, history, adoption and reload.
// Use --served to check the loopback UI with a deterministic plan (no external API credits).
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(4200);
  const served=process.argv.includes('--served');
  if(served)await p.route('**/api/style',route=>{
   const data=route.request().postDataJSON();
   const result=data.intent==='chat'?{action:'edit',position:1,ids:['knit','p0','s5']}:{action:'free',main:'knit',looks:[0,1,2,3,4].map(n=>({style:'示例',ids:['knit','p'+n,'s'+n],reason:'试穿'}))};
   return route.fulfill({json:{result,metrics:{ms:1}}})
  });
  await p.goto(served?'http://127.0.0.1:5178/':pathToFileURL(path.join(__dirname,'../OOTD.html')).href);
  const click=a=>p.locator('[data-a="'+a+'"]:visible').last().click();
  const pixels=async()=>p.locator('.model .tryon[src]').evaluate(async img=>{
   await img.decode();const c=document.createElement('canvas');c.width=340;c.height=810;
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
   return [[0,350],[430,190],[712,50]].map(([y,h])=>{let hash=2166136261;for(const n of ctx.getImageData(0,y,c.width,h).data)hash=Math.imul(hash^n,16777619);return hash})
  });
  await click('use:knit');await click('make:free');const base=await pixels();
  // Even if the model overproduces five valid looks, the UI must only show three.
  assert.equal(await p.locator('.dots i').count(),3);
  if(served){
   await p.fill('.compose input','第一套换黑色匡威');await click('send')
  }else{
   await click('edit');await click('replace:2');await click('pick:s5');await click('confirm')
  }
  assert.deepEqual(await pixels(),base);
  await click('generate');if(served)await click('localGenerate');await p.waitForSelector('[data-a="apply"]');const changed=await pixels();
  assert.deepEqual(changed.slice(0,2),base.slice(0,2));assert.notEqual(changed[2],base[2]);
  await click('prev');assert.deepEqual(await pixels(),base);await click('next');assert.deepEqual(await pixels(),changed);
  await click('apply');assert.deepEqual(await pixels(),changed);
  await click('edit');await click('replace:1');await click('pick:p3');await click('confirm');
  await click('generate');if(served)await click('localGenerate');await p.waitForSelector('.pager b:text("版本 2")');
  const pants=await pixels();assert.notEqual(pants[1],changed[1]);assert.equal(pants[0],changed[0]);
  await click('apply');await p.reload();await click('history');await click('open:0');assert.deepEqual(await pixels(),pants);
  const count=await p.evaluate(async()=>{
   const frames=new Set();
   for(const top of ['knit','W02'])for(const bottom of ['p0','p1','p2','p3','p4','W01','W03'])for(const shoe of ['s0','s1','s2','s3','s4','s5']){
    const frame=await previewURL(fitting([top,bottom,shoe]));
    if(!frame.startsWith('data:image/jpeg;'))throw Error('Invalid preview');
    frames.add(frame)
   }
   return frames.size
  });
  assert.equal(count,84);assert.deepEqual(errors,[]);
  console.log('Passed: 84 distinct previews, shoe-only pixels, trouser pixels, rollback, adoption, persistence.',served?'served':'offline')
 }finally{await browser.close()}
})().catch(err=>{console.error(err.message.slice(0,400));process.exitCode=1})
