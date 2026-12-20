function sources(){
 modal('选择主单品',actions(btn('photo:camera','拍照','soft','camera'),btn('photo:gallery','从相册选','soft','image'))+row('fromOwned','从衣橱选','选择一件已有的衣物','ward')+row('use:knit','灰色亨利领针织衫','试用示例单品','','knit')+'<small>照片默认留在本机，确认入橱后才会加入衣橱。</small>')
}
function upload(to,method){
 uploadTo=to;const el=$('#upload');el.value='';if(method==='camera')el.setAttribute('capture','environment');else el.removeAttribute('capture');el.click()
}
$('#upload').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
 const bitmap=await createImageBitmap(file),scale=Math.min(1,1440/Math.max(bitmap.width,bitmap.height));
 const canvas=document.createElement('canvas');canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 let src=canvas.toDataURL('image/jpeg',.9);
 if(src.length>=1800000)src=canvas.toDataURL('image/jpeg',.72);
 pendingFile={src,name:'',cat:uploadTo==='replace'||uploadTo==='wardrobeEdit'?items[editor.draft[editing]].cat:'top'};fileForm()
 }catch{modal('图片没有打开','<p>请重新选择 JPG、PNG 或 WebP 图片。</p>'+btn('close','知道了','primary'))}
};
function cropPreview(){
 const img=$('#previewPhoto'),canvas=$('#previewCrop');
 if(!img||!img.naturalWidth||!canvas)return;
 const w=img.naturalWidth,h=img.naturalHeight;
 const side=Math.min(w,h)*100/Number($('#zoomPhoto').value);
 const x=(w-side)*Number($('#panX').value)/100,y=(h-side)*Number($('#panY').value)/100;
 canvas.width=canvas.height=Math.min(1100,side);
 canvas.getContext('2d').drawImage(img,x,y,side,side,0,0,canvas.width,canvas.height)
}
function fileForm(id=''){
 const it=id?items[id]:pendingFile;
 modal(id?'编辑单品':'确认单品',`<div class="detail">${id?pic(id):`<img class="pic" src="${it.src}" alt="本地照片预览">`}</div><label>单品名称<input id="itemName" maxlength="32" class="field" value="${esc(it.name)}" placeholder="例如，浅灰色针织衫"></label><label>类别<select id="category" ${uploadTo==='replace'&&!id?'disabled':''}>${Object.keys(cats).map(c=>`<option value="${c}" ${it.cat===c?'selected':''}>${cats[c]}</option>`).join('')}</select></label><small>照片默认留在本机，使用在线识别或确认 AI 试穿时才发送。</small>${btn('fileOk:'+id,id?'保存修改':uploadTo==='closet'?'确认加入衣橱':uploadTo==='replace'?'确认替换':'用这件搭配','primary')}`)
 $('#category').parentElement.insertAdjacentHTML('afterend',`<label>衣物细节（可选）<textarea id="itemDetails" class="field" rows="3" maxlength="110" placeholder="例如，细密竖纹、两颗深色纽扣、下摆不收紧">${esc(it.details)}</textarea></label>`);
 if(!id){
  if(live){
   const info=sheet.querySelector('small');
   info.textContent='照片默认留在本机。点击识别会将当前预览图发送至 DeepSeek，按量计费。';
   info.id='recInfo';
   info.before(Object.assign(document.createElement('div'),{innerHTML:btn('recognize','用 DeepSeek 识别','soft','star')}));
  }
  if(uploadTo==='wardrobeEdit'){$('#category').disabled=true;sheet.querySelector('[data-a="fileOk:"]').textContent='加入衣橱并选择'}
  const wrap=sheet.querySelector('.detail'),photo=wrap.querySelector('img');
  photo.id='previewPhoto';
  wrap.insertAdjacentHTML('beforeend','<canvas id="previewCrop" class="pic" hidden></canvas>');
  wrap.insertAdjacentHTML('afterend','<div><label class="cropSwitch"><input id="doCrop" type="checkbox">裁剪截图，只保留单品</label><div id="adjust" hidden><label>缩放<input type="range" id="zoomPhoto" min="100" max="290" value="100"></label><label>左右<input type="range" id="panX" value="50"></label><label>上下<input type="range" id="panY" value="50"></label></div></div>');
  $('#doCrop').onchange=e=>{photo.hidden=e.target.checked;$('#previewCrop').hidden=$('#adjust').hidden=!photo.hidden;cropPreview()};
  $('#adjust').oninput=cropPreview;photo.onload=cropPreview;cropPreview()
 }
}
function fileOk(id){
 const name=$('#itemName').value.trim(),cat=$('#category').value,details=$('#itemDetails').value.trim();
 if(!name){$('#itemName').placeholder='请填写这件衣物的名字';$('#itemName').focus();return}
 if(id){
 const clone={...items[id],name,kw:name,cat,details};
 if(db.owned.includes(id)&&page==='closet'){items[id]=db.custom[id]=clone;delete db.words[id];save();close();render()}
 else {const k=create(clone);selectMain(k)}return
 }
 if($('#doCrop')?.checked)pendingFile.src=$('#previewCrop').toDataURL('image/jpeg',.85);
 const k=create({...pendingFile,name,kw:name,cat,details});pendingFile=null;close();
 if(uploadTo==='wardrobeEdit'){db.owned.unshift(k);save();choice=k;pick()}
 else if(uploadTo==='closet'){db.owned.unshift(k);filter='all';save();render();toast('已加入衣橱')}
 else if(uploadTo==='replace')change(k);else selectMain(k)
}
function detail(id){
 detailId=id;const it=items[id],owned=db.owned.includes(id);
 modal(it.name,`<div class="detail">${pic(id)}</div><div class="between"><span class="muted">${cats[it.cat]} · ${owned?'已在我的衣橱':id===chosen?'本次主单品':'搭配建议'}</span>${it.src||it.asset>=9&&it.asset<=12?btn('original:'+id,'查看原图','link'):''}</div><label>商品搜索词<input id="kw" class="field" value="${esc(db.words[id]||it.kw||it.name)}" maxlength="100"></label>${btn('copy','复制搜索词','primary','copy')}${page==='closet'?btn('use:'+id,'用这件搭配','secondary','hanger')+actions(btn('rename:'+id,'编辑资料','soft'),btn('remove:'+id,'移出衣橱','warn')):actions(!owned?btn('own:'+id,'加入衣橱','soft','plus'):'',page==='looks'&&id!==chosen?btn('editOne:'+id,'替换这件','secondary','pencil'):'')}`)
}
async function copyWord(){
 const input=$('#kw'),value=input.value.trim();if(!value){input.focus();return}
 db.words[detailId]=value;save();let copied=false;
 try{await navigator.clipboard.writeText(value);copied=true}catch{input.select();try{copied=document.execCommand('copy')}catch{}}
 if(sheet.open&&$('#kw')===input){const el=sheet.querySelector('[data-a="copy"]');el.textContent=copied?'已复制':'请长按选中的文字复制';if(!copied)input.select()}
}
function closet(){
 topbar.innerHTML='<div class="logo push">OOTD</div>'+ib('add','plus','添加衣物');
 const list=db.owned.filter(id=>filter==='all'||items[id].cat===filter);
 body.innerHTML=`<div class="row"><h1>我的衣橱</h1><small>${db.owned.length} 件</small></div>${btn('gap','<span class="push">衣橱缺口分析</span>'+icon('right'),'soft','ward')}<div class="pills">${Object.entries({all:'全部',...cats}).map(([k,t])=>btn('filter:'+k,t,filter===k?'sel':'')).join('')}</div>${list.length?grid(list.map(id=>tile(id,'detail:'+id))):`<div class="empty">还没有录入这类衣物${btn('add','添加衣物','soft','plus')}</div>`}<small class="center">仅保存在本机</small>`;
 bottom.innerHTML=nav()
}
function gap(){
 topbar.innerHTML=header('衣橱缺口分析');
 const missing=Object.keys(cats).filter(c=>!db.owned.some(id=>items[id].cat===c)&&!db.dismiss.includes(c));
 const missingTee=!db.owned.some(id=>/白.*[tT恤]/.test(items[id].name))&&!db.dismiss.includes('white')&&db.owned.filter(id=>['bottom','outer'].includes(items[id].cat)).length>=2;
 const candidates=db.owned.filter(id=>['bottom','outer'].includes(items[id].cat)).slice(0,3);
 body.innerHTML=`<h1>先看看已有的衣服</h1><p class="reason">已录入 ${db.owned.length} 件。未录入的品类可能已经有了，确认后再决定是否添置。</p>${missing.map(c=>`<section class="inset"><h3>${cats[c]}尚未录入</h3>${actions(btn('add:'+c,'补录一件','secondary'),btn('dismiss:'+c,'我已经有了','link'))}</section>`).join('')}${missingTee?`<section class="inset"><small>可选添置 · 基础内搭</small><h2>白色圆领短袖 T 恤</h2><p class="reason">纯白能让有图案的裤装更突出，也适合放在短夹克里面。可以搭配这几件。</p><div class="row">${candidates.map(thumb).join('')}</div><p class="muted">${candidates.map(id=>esc(items[id].name)).join('、')}</p>${actions(btn('tee','查看搜索词','secondary'),btn('dismiss:white','已有同款','link'))}</section>`:'<div class="inset">暂时没有明显需要添置的单品。</div>'}${db.dismiss.length?btn('restoreGap','重新检查已忽略的建议','link'):''}`
}
function buy(){
 topbar.innerHTML=header('值得买吗');const list=matches(chosen),shown=expanded?list:list.slice(0,2);
 body.innerHTML=`<div class="line">${thumb(chosen)}<div class="info"><strong>${esc(items[chosen].name)}</strong><small>${db.owned.includes(chosen)?'这件已在衣橱':'待购单品 · 未自动入橱'}</small></div></div><h2>${list.length?'先看买回来能怎么穿':'衣橱里暂无合适的搭配'}</h2><p class="reason">${list.length?'优先试 '+esc(items[list[0]].name)+'。'+(chosen==='knit'&&list[0]==='W01'?'如果平时常穿这条牛仔裤，这件针织衫值得考虑。':'先确认搭配和日常场合合适，再决定是否购买。'):'可以先补录已有衣物，再回来比较。'}</p>${db.owned.some(x=>/迷彩/.test(items[x].name))?`<div class="pills">${btn('exclude',excluded?'✓ 不要迷彩':'不要迷彩',excluded?'sel':'')}</div>`:''}${shown.map((x,i)=>`<div class="compare"><div class="shot">${visual(combo(chosen,x))}</div><div class="side"><span class="flag">${i?'备选':'首选'}</span>${thumb(x)}<strong>${esc(items[x].name)}</strong><p class="reason">${esc(reason(x))}</p>${btn('detail:'+x,'查看衣橱单品','link')}</div></div>`).join('')}${list.length>2?btn('expand',expanded?'收起':'查看更多','soft'):''}${btn('add','补录衣物','soft','plus')}<small>上身图仅供参考，不能用于判断尺码。</small>`;
 bottom.innerHTML=btn('back','返回穿搭','primary')
}
function me(){
 topbar.innerHTML='<div class="logo push">OOTD</div>'+ib('history','history','历史对话');
 body.innerHTML=`<h1>我的</h1><div class="inset">${row('prefs','穿搭偏好',db.preferences+' · '+db.profile+'体型','user')}</div><div>${row('favorites','我的收藏',db.fav.length+' 套','heart')}${row('history','历史对话',db.history.length+' 次搭配','history')}${row('nav:1','我的衣橱',db.owned.length+' 件单品','ward')}${row('about','使用与隐私','本地体验版','more')}</div>`;
 bottom.innerHTML=nav()
}
function archive(fav){
 topbar.innerHTML=header(fav?'我的收藏':'历史对话');
 const a=fav?db.fav:db.history;
 body.innerHTML=a.length?a.map((s,i)=>{const l=s.list[s.pos],ids=l.versions[l.at];return btn('open:'+i,`<div class="thumb">${renderId(l)?cloudPhoto(renderId(l)):visual(ids)}</div><div class="info"><strong>${esc(s.desc||items[s.main].name)}</strong><small>${s.mode==='closet'?'从衣橱搭配':'生成穿搭'} · ${esc(l.style)} · 第 ${s.pos+1} 套</small></div>${icon('right')}`,'line')}).join(''):`<div class="empty">${fav?'点穿搭图上的爱心，就能在这里找到它。':'从首页选一件单品，开始第一次搭配。'}${btn('new','开始搭配','primary')}</div>`
}
function render(){
 $('#toast').className='';
 topbar.innerHTML=bottom.innerHTML='';body.scrollTop=0;
 ({home,closet,looks,edit,me,gap,buy,history:()=>archive(false),favorites:()=>archive(true)})[page]();paintPhotos();
}
function resolveWords(text,cat){
 const found=cat==='shoe'?(/匡威|黑.*帆布/.test(text)?'s5':/运动|跑鞋/.test(text)?'s4':/白.*鞋/.test(text)?'s1':/乐福/.test(text)?'s2':/靴/.test(text)?'s0':''):cat==='bottom'?(/迷彩/.test(text)?'W03':/牛仔/.test(text)?'p1':/黑.*裤|西裤/.test(text)?'p2':/工装/.test(text)?'p0':/白.*裤/.test(text)?'p3':/运动裤|卫裤/.test(text)?'p4':''):'';
 return found||create({name:text,cat,kw:text})
}
function send(){
 const text=$('.compose input').value.trim();if(!text){$('.compose input').focus();return}
 if(live)return runAI('chat',text);
 requestText='';$('.compose input').value='';if(/不要迷彩|不穿迷彩/.test(text))excluded=true;
 if(/缺口/.test(text)){show('gap');return}
 say('user',text);
 if(page==='home'){
 const fromChat=!chosen;
 const only=/只用|衣橱|衣柜|已有的衣服/.test(text);
 if(!chosen&&!only&&!/针织|毛衣|夹克|短袖|恤|穿|搭|通勤|约会|看展|上班|周末|运动|跑步|休闲|出门|旅行|逛街/.test(text)){
  say('assistant','想去什么场合，或者想穿哪件衣服？直接告诉我就好。');render();return
 }
 if(!chosen){chosen=/针织|毛衣/.test(text)?'knit':/蓝.*短袖|蓝.*恤/.test(text)?'W02':/夹克/.test(text)?(/黑/.test(text)?create({name:'黑色短夹克',cat:'outer'}):'W04'):only?db.owned.find(x=>items[x].cat==='top')||db.owned[0]:'knit'}
 if(!chosen){say('assistant','衣橱里还没有衣物。你可以先录入衣物，或告诉我想穿什么风格。');render();return}
 make(only?'closet':'free',text,fromChat);return
 }
 render();
 const m=text.match(/第([一二两三四五1-5])套/);
 if(m){const n=Number(m[1])||'一二三四五'.indexOf(m[1].replace('两','二'))+1;if(n>session.list.length){toast('当前只有 '+session.list.length+' 套');return}jump(n-1)}
 if(/值得买|要不要买/.test(text)){expanded=false;show('buy');return}
 if(/不要迷彩|不穿迷彩|复刻|只用.*衣/.test(text)){make('closet',text);return}
 const cat=/鞋|靴|匡威/.test(text)?'shoe':/裤|迷彩|牛仔/.test(text)?'bottom':/上衣|内搭|短袖|恤/.test(text)?'top':'';
 const i=version().findIndex(x=>items[x].cat===cat&&x!==chosen);
 if(/搜|关键词/.test(text)){if(i>=0)detail(version()[i]);else action('details');return}
 if(/换|改|宽松|运动鞋|匡威/.test(text)&&!mode()){
 startEdit();if(i<0){toast('点击右侧想换的单品');return}
 editing=i;const t=text.replace(/^.*?换(成|双|条|一条|一双)?/,'').replace(/^第.套/,'');
 const id=resolveWords(/宽松一点/.test(text)?'宽松版 '+items[editor.draft[i]].name:t,cat);change(id);toast('已加入修改，点击生成新效果查看');return
 }
 if(mode()&&/换|改|宽松/.test(text)){
  if(cat&&i<0){say('assistant','这套里没有可换的'+cats[cat]+'。主单品会保留，可以换其他配搭。');render();return}
  startEdit();
  if(i<0)return;
  const target=text.match(/迷彩|牛仔|工装|西裤|运动裤|短袖|白色|黑色|蓝色/);
  const candidates=wardrobeChoices(cat).filter(id=>id!==version()[i]&&(!target||items[id].name.includes(target[0])));
  if(target&&candidates.length===1){editing=i;change(candidates[0]);toast('已选衣橱里的'+items[candidates[0]].name)}
  else replace(i);
  return
 }
 if(m)return;
 if(/为什么|怎么搭|理由|合适/.test(text)){say('assistant',current().at?'这套保留了'+items[chosen].name+'，可以点单品查看细节。':current().reason)}
 else say('assistant','可以告诉我想换哪件单品，或者问我这套的商品搜索词。');
 render()
}
function action(a){
 const [k,v]=a.split(':');
 switch(k){
 case 'aiInfo':providerInfo();break;
 case 'recognize':identify();break;
 case 'cancelAI':cancelAI();break;
 case 'close':close();break;
 case 'nav':go(+v);break;
 case 'back':back();break;
 case 'home':selectMain(chosen);break;
 case 'prompt':{const input=$('.compose input');input.value=document.querySelector('[data-a="prompt:'+v+'"] span').textContent;send();break}
 case 'new':selectMain('');break;
 case 'sources':sources();break;
 case 'fromOwned':modal('从衣橱选',db.owned.length?grid(db.owned.map(id=>tile(id,'use:'+id))):btn('add','添加衣物','soft','plus'));break;
 case 'use':selectMain(v);break;
 case 'photo':upload('main',v);break;
 case 'rename':fileForm(v||chosen);break;
 case 'fileOk':fileOk(v);break;
 case 'add':modal('添加衣物',actions(btn('addFile:camera','拍照','soft','camera'),btn('addFile:gallery','从相册选','soft','image'))+'<small>照片默认留在本机，确认后才会加入衣橱。</small>');break;
 case 'addFile':upload(page==='edit'&&mode()?'wardrobeEdit':'closet',v);break;
 case 'replaceFile':upload('replace',v);break;
 case 'make':if(live)runAI(v);else make(v);break;
 case 'prev':case 'next':jump((page==='edit'?editor.at:session.pos)+(k==='next'?1:-1));break;
 case 'details':modal('这套的单品',version().map(id=>row('detail:'+id,items[id].name,id===chosen?'主单品':db.owned.includes(id)?'已在衣橱':'搭配建议','',id)).join(''));break;
 case 'detail':detail(v);break;
 case 'copy':copyWord();break;
 case 'original':{const i=items[v];modal('原始图片',`<img src="${i.src||source(i.asset)}" style="width:100%;max-height:62dvh;object-fit:contain" alt="原图">${btn('detail:'+v,'返回单品','soft')}`);break}
 case 'own':if(!db.owned.includes(v))db.owned.push(v);save();close();render();toast('已加入我的衣橱');break;
 case 'remove':modal('移出衣橱？','<p>以后搭配时将不再推荐这件衣物，历史记录不变。</p>'+actions(btn('close','取消','soft'),btn('removeYes:'+v,'确认移出','primary')));break;
 case 'removeYes':db.owned=db.owned.filter(x=>x!==v);save();close();render();break;
 case 'editOne':{const i=version().indexOf(v);close();startEdit();replace(i);break}
 case 'edit':close();startEdit();break;
 case 'replace':replace(v);break;
 case 'picktab':picker=v;pick();break;
 case 'pick':{choice=v;const scroll=sheet.scrollTop;pick();sheet.scrollTop=scroll;break}
 case 'confirm':if(picker==='words'){const text=$('#words').value.trim();if(!text){$('#words').focus();return}choice=resolveWords(text,items[editor.draft[editing]].cat)}change(choice);break;
 case 'undo':editor.draft=editor.past.pop();render();break;
 case 'generate':if(live)imageOptions();else generate();break;
 case 'imageOptions':imageOptions();break;
 case 'seed':makeImages(v==='batch');break;
 case 'localGenerate':close();generate();break;
 case 'flatVersion':saveDraft();break;
 case 'versions':modal('历史版本',current().versions.map((vs,i)=>row('jump:'+i,(i?'版本 '+i:'原始版本')+(editor.at===i?' ✓':''),vs.map(x=>items[x].name).join(' · '),'',vs[1])).join(''));break;
 case 'jump':jump(+v);break;
 case 'apply':current().at=editor.at;note='';record();back();toast('已采用，保留在第 '+(session.pos+1)+' 套');break;
 case 'fav':{const i=favorite();if(i>=0)db.fav.splice(i,1);else db.fav.unshift(structuredClone(session));save();render();toast(i>=0?'已取消收藏':'已收藏到「我的」');break}
 case 'buy':close();expanded=false;show('buy');break;
 case 'exclude':excluded=!excluded;expanded=false;session.excluded=excluded;record();render();break;
 case 'expand':{const y=body.scrollTop;expanded=!expanded;render();body.scrollTop=y;break}
 case 'filter':filter=v;render();break;
 case 'gap':show('gap');break;
 case 'dismiss':db.dismiss.push(v);save();render();break;
 case 'restoreGap':db.dismiss=[];save();render();break;
 case 'tee':if(!items.white)items.white=db.custom.white={cat:'top',name:'白色圆领短袖 T 恤',kw:'白色 圆领 宽松 纯色短袖 T恤'};detail('white');break;
 case 'history':case 'favorites':show(k);break;
 case 'open':session=structuredClone((page==='history'?db.history:db.fav)[+v]);messages=session.messages||[];chosen=session.main;excluded=!!session.excluded;tab=0;note='';page='looks';previous=['home'];render();break;
 case 'send':send();break;
 case 'basis':showBasis();break;
 case 'prefs':tasteSettings();break;
 case 'styleFile':$('#styleFile').click();break;
 case 'extractTaste':extractTaste();break;
 case 'prefsOk':
  db.preferences=$('#style').value;db.profile=$('#shape').value;
  if(live){db.tasteNotes=$('#tasteNotes').value.trim();db.useFavorites=$('#useFavorites').checked}
  save();close();render();break;
 case 'about':if(live)providerInfo();else modal('使用与隐私','<p>当前是离线版，照片和记录保存在当前浏览器中。清理浏览器数据会清除这些记录。</p><p>离线版使用关键词和本地换装预览。要使用在线对话，请运行「启动 OOTD.cmd」。</p>'+btn('close','知道了','primary'));break
 }
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled){action(b.dataset.a);return}if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientY<r.top||e.clientX<r.left||e.clientX>r.right)close()}});
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.matches('.compose'))send()});
document.addEventListener('input',e=>{if(e.target.matches('.compose input'))requestText=e.target.value});
let gesture=null;
body.addEventListener('pointerdown',e=>{if(e.target.closest('[data-swipe]'))gesture=[e.clientX,e.clientY]});
body.addEventListener('pointercancel',()=>gesture=null);
body.addEventListener('pointerup',e=>{
 if(!gesture)return;const dx=e.clientX-gesture[0],dy=e.clientY-gesture[1];gesture=null;
 if(Math.abs(dx)>39&&Math.abs(dx)>Math.abs(dy)*1.4){const block=e=>{e.preventDefault();e.stopImmediatePropagation()};document.addEventListener('click',block,true);setTimeout(()=>document.removeEventListener('click',block,true),180);action(dx<0?'next':'prev')}
});
document.addEventListener('keydown',e=>{
 if(generatingImages)return;
 if(activeAI){if(e.key==='Escape')cancelAI();return}
 if(sheet.open||/INPUT|SELECT/.test(e.target.tagName))return;
 if(e.key==='Escape'&&previous.length)back();
 if(['looks','edit'].includes(page)&&['ArrowLeft','ArrowRight'].includes(e.key))action(e.key==='ArrowLeft'?'prev':'next')
});
render();
