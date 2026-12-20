const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const path=require('node:path'), assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url');
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
 const p=await b.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'}),errors=[];
 p.setDefaultTimeout(3200);p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
 await p.goto(pathToFileURL(path.resolve(__dirname,'../OOTD.html')).href);
 const find=a=>p.locator('[data-a="'+a+'"]:visible').last(),click=async a=>{await find(a).click()},txt=async()=>p.locator('#body').innerText();
 const shot=async n=>{if(process.env.OUT){await p.waitForTimeout(130);await p.screenshot({path:path.join(process.env.OUT,n+'.png')})}};
 const wait=async a=>find(a).waitFor({state:'visible'});
 await shot('homeNew');await click('use:knit');await shot('selected');await click('make:free');await wait('edit');await click('next');await shot('result');
 assert.match(await txt(),/日系休闲/);await click('edit');await click('replace:1');await shot('choose');await click('pick:p2');await click('confirm');await click('replace:2');await click('pick:s5');await click('confirm');await shot('draft');
 assert.match(await txt(),/已修改 2 件/);await click('generate');await wait('apply');await shot('after');await click('prev');await click('next');await click('apply');await shot('applied');
 assert.match(await txt(),/2 \/ 3/);await click('detail:p2');assert.match(await p.locator('#kw').inputValue(),/西裤/);await click('close');await click('fav');
 await click('buy');await shot('buy');assert.equal(await p.locator('.compare').count(),2);await click('exclude');assert.equal(await p.locator('.compare').count(),1);await click('exclude');await click('back');
 await click('home');await click('make:closet');await wait('edit');await shot('matching');assert.equal(await find('make:free').count(),0);assert.equal(await p.locator('.part').count(),2);await click('next');await click('detail:W03');await click('close');
 await click('edit');await click('replace:1');await shot('ownedPicker');
 assert.equal(await p.locator('#sheet [data-a^="picktab:"]').count(),0);
 await click('pick:W01');await click('confirm');await click('generate');await wait('apply');await click('prev');await click('next');await click('apply');
 assert.match(await txt(),/2 \/ 2/);await click('detail:W01');await click('editOne:W01');await click('pick:W03');await click('confirm');await click('undo');await click('back');
 await p.locator('.compose input').fill('换成迷彩裤');await click('send');assert.match(await txt(),/已修改 1 件/);await click('back');
 await click('nav:1');await shot('closet');await click('gap');await shot('gap');await click('dismiss:white');await click('back');await click('detail:W04');await click('use:W04');await click('make:closet');await wait('edit');await shot('jacket');
 await p.reload();await click('nav:2');await click('favorites');await click('open:0');assert.match(await txt(),/黑色直筒西裤/);await click('history');await shot('history');await click('open:0');
 await click('new');await p.locator('.compose input').fill('你好');await click('send');assert.match(await txt(),/想去什么场合/);await p.locator('.compose input').fill('周末看展');await click('send');await wait('edit');await shot('chatNew');assert.equal(await p.locator('.conversation .user').count(),2);assert.equal(await find('home').count(),0);await p.locator('.compose input').fill('第二套换成黑色匡威帆布鞋');await click('send');assert.match(await txt(),/已修改 1 件/);await click('generate');await wait('apply');await click('apply');assert.match(await txt(),/黑色帆布鞋/);
 await click('new');await p.locator('#upload').setInputFiles(path.resolve(__dirname,'../docs/assets/poc-02/w04-jacket.jpg'));await p.locator('#itemName').fill('灰色夹克');await p.selectOption('#category','outer');await click('fileOk:');await click('make:free');await wait('edit');await shot('custom');assert.match(await txt(),/近似款预览/);
 await click('new');await p.setViewportSize({width:320,height:640});await shot('homeNarrow');await click('prompt:1');await wait('edit');await shot('chatNarrow');await click('new');await click('use:knit');await shot('selNarrow');await click('make:free');await wait('edit');await shot('narrow');await p.setViewportSize({width:1280,height:800});await shot('wide');
 await click('new');await click('prompt:0');await wait('edit');await shot('directNew');
 for(const size of [[390,844],[320,640],[375,740],[430,932]]){
  await p.setViewportSize({width:size[0],height:size[1]});
  await click('new');await click('prompt:0');await wait('edit');
  const bubble=await p.locator('.user').last().boundingBox(),top=await p.locator('#top').boundingBox();
  assert.ok(bubble.y>=top.y+top.height-1,'message stays in view '+size);
  assert.equal(await p.locator('#body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  assert.equal(await p.locator('.nav .active').innerText(),'AI 搭配');
  if(size[0]===390)await shot('directPhone');
 }
 await click('new');await p.locator('.compose input').fill('想要运动风穿搭');await click('send');await wait('edit');
 assert.match(await txt(),/复古运动/);assert.equal(await p.locator('.dots i').count(),3);
 await click('next');await click('next');assert.match(await txt(),/3 \/ 3/);assert.ok(await find('next').isDisabled());
 assert.deepEqual(errors,[]);console.log('All interaction checks passed');
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
