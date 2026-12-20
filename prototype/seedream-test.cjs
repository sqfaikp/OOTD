// Test the UI and the real request builder together without a provider account or any paid calls.
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const ark=require('./seedream.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ootd-image-test-'));
 const jpeg=await fs.readFile(path.join(__dirname,'../docs/assets/poc-02/w01-jeans.jpg'));
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
  const p=await b.newPage({viewport:{width:390,height:844}});
  const called=[],errors=[];let rejectAt=0;
  p.setDefaultTimeout(4500);p.on('pageerror',err=>errors.push(err.message));
  await p.route('**/api/style',route=>{
   const {intent}=route.request().postDataJSON();
   if(intent==='recognize')return route.fulfill({json:{result:{name:'蓝色牛仔裤',cat:'bottom',details:'深蓝水洗，裤腿直筒'},metrics:{ms:1}}});
   const closet=intent==='closet';
   const looks=(closet?[1,3]:[0,1,2,3,4]).map(i=>({style:'测试',reason:'测试',ids:closet?['knit','W0'+i]:['knit','p'+i,'s'+i]}));
   return route.fulfill({json:{result:{action:closet?'closet':'free',main:'knit',looks},metrics:{ms:1}}})
  });
  await p.route('**/api/try-on',async route=>{
   try{
    const result=await ark.generate(route.request().postDataJSON(),new AbortController().signal,{
     dir,key:'test',request:async(url,opt)=>{
      assert.equal(url,'https://ark.cn-beijing.volces.com/api/v3/images/generations');
      called.push(JSON.parse(opt.body));
      if(called.length===rejectAt)return Response.json({error:{code:'SetLimitExceeded'}},{status:429});
      return Response.json({data:[{b64_json:jpeg.toString('base64')}]})
     }
    });
    await route.fulfill({json:result})
   }catch(e){if(!e.message.includes('用量上限'))errors.push(e.message);await route.fulfill({status:e.status||500,json:{error:e.message}})}
  });
  await p.route('**/renders/*',async r=>r.fulfill({contentType:'image/jpeg',body:await ark.readPicture(r.request().url().split('/').pop(),dir)}));
  const click=a=>p.locator('[data-a="'+a+'"]:visible').last().click();
  const photo=async()=>p.locator('.model .cloudPhoto').evaluate(async img=>{await img.decode();return img.src});
  await p.goto('http://127.0.0.1:5178/');
  await click('use:knit');await click('make:free');await click('next');await click('imageOptions');
  assert.match(await p.locator('#sheet').innerText(),/0\.36/);assert.equal(called.length,0);
  await click('seed:one');const old=await photo();
  assert.equal(called.length,1);assert.equal(called[0].image.length,3);assert.equal(called[0].model,ark.model);
  assert.match(called[0].prompt,/图1主单品上衣.*纵向凹凸罗纹.*两颗深色圆扣.*落肩/);
  const original=await fs.readFile(path.join(__dirname,'../docs/assets/poc-01/knit-original.jpg'));
  assert.ok(called[0].image[0]==='data:image/jpeg;base64,'+original.toString('base64'));
  await click('edit');await click('replace:2');await click('pick:s5');await click('confirm');await click('generate');
  assert.equal(await p.locator('[data-a="seed:batch"]').count(),0);await click('seed:one');
  await p.waitForSelector('[data-a="apply"]');const changed=await photo();assert.notEqual(changed,old);
  assert.equal(called.length,2);assert.match(called[1].prompt,/只换鞋/);assert.match(called[1].prompt,/匡威/);
  assert.equal(called[1].image[0],'data:image/jpeg;base64,'+jpeg.toString('base64'));
  await click('prev');assert.equal(await photo(),old);await click('next');await click('apply');
  await p.reload();await click('history');await click('open:0');assert.equal(await photo(),changed);assert.equal(called.length,2);
  await click('imageOptions');await click('seed:batch');await p.waitForSelector('#aiWait',{state:'detached'});
  assert.equal(called.length,4);assert.equal(await photo(),changed);assert.equal(await p.locator('[data-a="imageOptions"]').count(),0);
  await click('new');await click('use:knit');await click('make:free');await click('imageOptions');rejectAt=6;
  await click('seed:batch');await p.waitForSelector('#sheet[open]');assert.match(await p.locator('#sheet').innerText(),/用量上限/);assert.equal(called.length,6);
  await click('close');await photo();await click('new');await click('use:knit');await click('make:closet');await click('imageOptions');
  assert.match(await p.locator('#sheet').innerText(),/0\.24/);await click('seed:one');await photo();
  assert.equal(called.length,7);assert.equal(called[6].image.length,2);
  await click('new');
  await p.locator('#upload').setInputFiles({name:'jeans.jpg',mimeType:'image/jpeg',buffer:jpeg});
  await click('recognize');
  await p.waitForFunction(()=>document.querySelector('#itemDetails')?.value==='深蓝水洗，裤腿直筒');
  await p.fill('#itemDetails','膝盖浅色水洗，裤腿宽直');
  await click('fileOk:');
  const uploaded=await p.evaluate(()=>pictureInput({at:0,versions:[['W02',chosen,'s5']]},false));
  const body=await ark.prepare(uploaded,dir);
  assert.match(body.prompt,/图1主单品裤子：蓝色牛仔裤，膝盖浅色水洗，裤腿宽直/);
  assert.doesNotMatch(body.prompt,/罗纹|落肩/);
  assert.ok(body.image[0]===uploaded.parts[1].image);
  assert.equal(called.length,7);
  assert.deepEqual(errors,[]);console.log('Passed: opt-in, references, edit, history, missing images only, quota stop and wardrobe. No billed calls.')
 }finally{
  await b.close();
  for(const name of await fs.readdir(dir))if(/^[a-f0-9-]{36}\.jpg$/.test(name))await fs.unlink(path.join(dir,name));
  await fs.rmdir(dir)
 }
})().catch(e=>{console.error(e.message.slice(0,400),e.stack?.split('\n').filter(x=>x.includes('seedream-test.cjs')).slice(-2));process.exitCode=1})
