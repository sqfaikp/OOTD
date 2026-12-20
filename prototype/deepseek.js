// Only the loopback server enables API actions. The standalone HTML remains offline.
const live=document.querySelector('meta[name="ootd-provider"]')?.content==='deepseek-flash'&&location.origin==='http://127.0.0.1:5178';
let activeAI=null,metrics=null;
const liveInfo=()=>btn('aiInfo',icon('star')+'DeepSeek'+(metrics?' · '+(metrics.ms/1000).toFixed(1)+' 秒':''),'provider');
function providerInfo(){
 const cost=metrics?`<div class="inset"><strong>最近一次请求</strong><span>${(metrics.ms/1000).toFixed(2)} 秒 · 输入 ${Number(metrics.input)||0} tokens · 输出 ${Number(metrics.output)||0} tokens</span></div>`:'';
 modal('DeepSeek Flash',`<p>文字对话和搭配请求会发送本轮需求、近期对话、风格偏好、单品名称与细节，以及你启用的收藏偏好标签给 DeepSeek，按用量计费。</p><p>上传照片默认留在本机。点击识别单品或提取风格后才会向 DeepSeek 发送相应图片。确认 AI 试穿后，所选单品图片、商品描述、体型偏好和修改时的原上身图会发送至火山方舟，Seedream 5.0 Flash 每张约 0.12 元。请先裁掉无关信息。</p><p>本地预览由本机组合模特和衣物素材，近似款仅参考颜色和轮廓，不代表实物试穿。无法预览的品类会提示。购买分析、衣橱缺口和手动换款仍使用本地逻辑。</p>${cost}${btn('close','知道了','primary')}`)
}
async function requestAI(data,signal){
 let r;
 try{r=await fetch('/api/style',{method:'POST',headers:{'Content-Type':'application/json','X-OOTD':'1'},body:JSON.stringify(data),signal})}
 catch{throw Error('无法连接本地服务，请重新启动 OOTD。')}
 const json=await r.json();
 if(!r.ok)throw Error(json.error||'请求失败，请稍后重试。');
 metrics=json.metrics;return {...json.result,basis:json.basis}
}
function validText(value,max){return typeof value==='string'?value.trim().slice(0,max):''}
function planResult(raw,context){
 const reply=validText(raw?.reply,500);
 if(raw?.action==='reply'&&reply)return {reply};
 const strict=context.strict||(context.intent==='chat'&&raw?.action==='closet');
 const edit=context.intent==='chat'&&raw?.action==='edit';
 const catalog=new Map(context.catalog.map(i=>[i.id,i]));
 const extra=new Map();
 if(!strict&&Array.isArray(raw?.extra)){
  for(const i of raw.extra.slice(0,12)){
   if(!i||!/^n([1-9]|1[0-2])$/.test(i.id)||!Object.hasOwn(cats,i.cat)||!validText(i.name,32))continue;
   const name=validText(i.name,32);
   extra.set(i.id,{name,cat:i.cat,kw:validText(i.kw,70)||name})
  }
 }
 const info=id=>catalog.get(id)||extra.get(id);
 const main=context.main||raw.main;
 const allowed=id=>typeof id==='string'&&info(id)&&(!strict||id===context.main||context.owned.includes(id))&&
    (id===context.main||!context.noCamo||! /迷彩/.test(info(id).name));
 const fits=ids=>Array.isArray(ids)&&ids.length>=2&&ids.length<=4&&ids.includes(main)&&ids.every(allowed)&&
    new Set(ids.map(id=>info(id).cat)).size===ids.length;
 const saved=new Map();
 function localId(id){
  if(!extra.has(id))return id;
  if(!saved.has(id))saved.set(id,create(extra.get(id)));
  return saved.get(id)
 }
 if(edit){
  const pos=Number(raw.position||context.position)-1,old=context.current[pos];
  if(!old||!fits(raw.ids)||old.length!==raw.ids.length||!old.every((id,i)=>info(id)?.cat===info(raw.ids[i]).cat))
   throw Error('没有找到符合条件的替换，原搭配已保留。');
  const ids=raw.ids.map(localId);
  if(equal(ids,old))return {reply:'已选的是同一件单品。可以换个颜色或款式试试。'};
  return {edit:true,pos,ids,reply}
 }
 if(!allowed(main)||!Array.isArray(raw.looks))throw Error('没有得到可用搭配，请补充场合或单品再试。');
 const seen=new Set(),looks=[];
 for(const look of raw.looks.slice(0,8)){
  if(!fits(look?.ids))continue;
  const types=look.ids.map(x=>info(x).cat);
  if(!types.includes('bottom')||!types.some(c=>['top','outer'].includes(c)))continue;
  const key=look.ids.map(id=>{const i=info(id);return i.cat+':'+i.name.replace(/\s/g,'').toLowerCase()}).sort().join('|');if(seen.has(key))continue;
  seen.add(key);looks.push(look);
  if(looks.length===(strict?2:freeLookLimit))break
 }
 if(!looks.length)throw Error(strict?'没有找到符合当前限制的衣橱搭配，请检查已录入的衣物。':'没有得到完整穿搭，请重试。');
 const list=looks.map((l,i)=>({style:validText(l.style,12)||'穿搭 '+(i+1),reason:validText(l.reason,120),at:0,versions:[l.ids.map(localId)]}));
 return {list,main:localId(main),mode:strict?'closet':'free',reply:!strict&&list.length<freeLookLimit?'本次有 '+list.length+' 套符合要求。':reply}
}
function contextFor(intent,text){
 const only=/只用|仅用|衣橱|衣柜|已有的衣服/.test(text);
 const strict=intent==='closet'||(intent==='chat'&&(only||mode()));
 const noCamo=excluded||/不要迷彩|不穿迷彩|避开迷彩/.test(text);
 const currentLooks=session?session.list.map(l=>l.versions[l.at]):[];
 const owned=db.owned.filter(id=>!noCamo||!/迷彩/.test(items[id].name)).slice(0,96);
 const ids=new Set([chosen,...currentLooks.flat(),...(strict?[]:['knit',...pants.map((_,i)=>'p'+i),...shoes.map((_,i)=>'s'+i)]),...owned]);
 const catalog=[...ids].filter(id=>id&&items[id]).map(id=>({id,name:items[id].name,cat:items[id].cat,details:items[id].details?.slice(0,id===chosen?110:44)}));
 const taste={notes:db.tasteNotes||'',signals:db.useFavorites?favoriteSignals():[]};
 return {intent,text,history:messages.slice(-10),main:chosen,catalog,owned,strict,current:currentLooks,position:(session?.pos||0)+1,style:db.preferences,taste,noCamo}
}
function cancelAI(){
 if(!activeAI)return;
 activeAI.abort();activeAI=null;
 body.inert=false;bottom.inert=false;topbar.inert=false;
 $('#aiWait')?.remove()
}
async function runAI(intent,text){
 if(!live||activeAI)return;
 close();
 const question=text|| (intent==='closet'?'只从我的衣橱中选择最合适的搭配，最多两套。':'围绕选中的主单品推荐三套不同风格的完整穿搭。');
 const context=contextFor(intent,question),fromChat=session?.fromChat??!chosen;
 const controller=activeAI=new AbortController();
 topbar.inert=bottom.inert=body.inert=true;
 $('#phone').insertAdjacentHTML('beforeend',`<div id="aiWait" role="status"><div class="inset"><div class="spin"></div><b>DeepSeek 正在${intent==='chat'?'回复':'搭配'}</b>${btn('cancelAI','取消','link')}</div></div>`);
 let answer;
 try{
  const raw=await requestAI(context,controller.signal);
  if(controller.signal.aborted)return;
  answer=planResult(raw,context)
  if(answer.list&&raw.basis)answer.basis={...raw.basis,style:context.style,taste:context.taste};
 }catch(e){
  if(!controller.signal.aborted){
   modal('本次请求未完成',`<p>${esc(e.message)}</p><small>原有选择和输入均已保留，没有切换到模拟回答。</small>${btn('close','返回','primary')}`)
  }
  return
 }finally{if(activeAI===controller)cancelAI()}
 excluded=context.noCamo;
 requestText='';
 if(text)messages.push({role:'user',text});
 if(answer.edit){
  session.pos=answer.pos;
  session.messages=messages;record();render();startEdit();
  editor.past.push([...editor.draft]);editor.draft=answer.ids;render();toast('已更新草稿，确认后再生成');return
 }
 if(!answer.list){
  messages.push({role:'assistant',text:answer.reply});
  if(session){session.messages=messages;record()}
  render();
  if(session)body.scrollTop=Math.max(0,$('.conversation').offsetHeight-body.clientHeight+100);
  return
 }
 chosen=answer.main;
 if(answer.reply&&(!text||answer.list.length<freeLookLimit&&answer.mode==='free'))messages.push({role:'assistant',text:answer.reply});
 session={id:session?.id||uid(),main:chosen,mode:answer.mode,pos:0,desc:session?.desc||text||'',excluded,messages,fromChat,list:answer.list,basis:answer.basis};
 note='';record();previous=['home'];page='looks';tab=0;render()
}
async function identify(){
 const button=sheet.querySelector('[data-a="recognize"]');
 if(!live||!button||button.disabled||activeAI)return;
 const crop=$('#doCrop')?.checked,image=crop?$('#previewCrop').toDataURL('image/jpeg',.85):pendingFile.src;
 const controls=Array.from(sheet.querySelectorAll('button:not([data-a="close"]),select,input,textarea')).filter(el=>!el.disabled);
 controls.forEach(el=>el.disabled=true);button.textContent='正在识别…';
 const ctrl=new AbortController();
 const stop=()=>ctrl.abort();sheet.addEventListener('close',stop,{once:true});
 const info=$('#recInfo');
 try{
  const data=await requestAI({intent:'recognize',image},ctrl.signal);
  if(!button.isConnected||!sheet.open)return;
  const n=validText(data.name,32);
  if(!n||!Object.hasOwn(cats,data.cat))throw Error('未识别到支持的服饰，请手动填写。');
  if(!controls.includes($('#category'))&&$('#category').value!==data.cat)throw Error('识别的品类与待替换单品不同，请核对照片。');
  $('#itemName').value=n;$('#category').value=data.cat;
  const details=validText(data.details,110);
  if(details)$('#itemDetails').value=details;
  info.textContent=details?'已识别，请核对名称、类别和衣物细节。':'请核对名称和类别，可补充衣物细节。'
 }catch(e){if(!ctrl.signal.aborted)info.textContent=e.message}
 finally{sheet.removeEventListener('close',stop);controls.forEach(el=>el.disabled=false);button.textContent='用 DeepSeek 识别'}
}
