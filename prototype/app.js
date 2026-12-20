'use strict';
const assets=/*PRODUCT_ASSETS*/{};
const $=s=>document.querySelector(s), body=$('#body'), topbar=$('#top'), bottom=$('#bottom'), sheet=$('#sheet');
const paths={
 plus:'M5 12h14M12 5v14', back:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',close:'M6 6l12 12M6 18 18 6',send:'M12 20V4M5 11l7-7 7 7',
 history:'M3 11a9 9 0 1 1 2 7M3 4v7h6M12 7v5l3 2',camera:'M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
 image:'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM3 17l5-5 4 4 4-6 5 6M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
 star:'M10 3Q10 11 2 13Q10 13 10 22Q11 13 19 13Q11 12 10 3ZM19 2v6M16 5h6',ward:'M3 3h18v18H3zM12 3v18M9 11v2m6-2v2',user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-2a8 6 0 0 1 16 0v2Z',
 hanger:'M9 6a3 3 0 1 1 3 3v2l10 6v2H2v-2l10-6',heart:'M20.8 4.9a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.3a5.5 5.5 0 0 0 0-7.8Z',
 pencil:'M4 16 16 4a2.8 2.8 0 0 1 4 4L8 20l-5 1zM14 6l4 4',bag:'M4 7h16l1 14H3zM8 9V6a4 4 0 0 1 8 0v3M9 14l2 2 4-4',check:'M4 12l5 5L20 6',copy:'M9 9h12v12H9zM5 15H3V3h12v2',more:'M4 12h.2M12 12h.2M20 12h.2'
};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(k,fill=false)=>`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}" ${fill?'fill="currentColor"':''}/></svg>`;
const btn=(a,t,cls='',i='',disabled=false)=>`<button type="button" class="${cls}" data-a="${a}" ${disabled?'disabled':''}>${i?icon(i):''}${t}</button>`;
const ib=(a,i,t,dis=false,fill=false)=>`<button type="button" data-a="${a}" class="icon ${i==='heart'?'heart':''}" aria-label="${t}" ${dis?'disabled':''}>${icon(i,fill)}</button>`;
const row=(a,t,sub='',i='',id='')=>btn(a,`${id?thumb(id):i?icon(i):''}<div class="info"><strong>${esc(t)}</strong><small>${esc(sub)}</small></div>${icon('right')}`,'line');
const actions=(...a)=>`<div class="actions">${a.join('')}</div>`;
const grid=a=>`<div class="grid">${a.join('')}</div>`;
const cats={top:'上衣',outer:'外套',bottom:'裤装',shoe:'鞋履'};
const names=['01-cargo','02-denim','03-tailored','04-ecru','05-sport','02-converse','editor-black-trousers','henley-comparison','wardrobe-looks','w01-jeans','w02-tee','w03-cargo','w04-jacket','02-converse-everyday','fitting-studio'];
const items={},urls={};
function register(id,name,cat,asset,crop,kw=name){items[id]={name,cat,asset,crop,kw}}
register('knit','灰色亨利领针织衫','top',1,[62.7,1,37,32.7],'灰色 杂花 亨利领 两扣 罗纹针织衫');
items.knit.reference='knit-original';
items.knit.details='中灰杂花针织，衣身和双袖布满清晰细密的纵向凹凸罗纹，夹杂不规则白色短横纱点。罗纹圆领前开短V，两颗深色圆扣在开口一侧，敞开露白T。宽松落肩长袖，下摆直垂不束腰，无宽收边，白T下沿微露';
const freeLookLimit=3;
const styles=['城市工装','日系休闲','极简通勤','浅色休闲','复古运动'];
const reasons=['橄榄绿工装裤和深棕短靴让下半身更有分量。','水洗蓝衬出灰色的层次，帆布鞋让整套更轻松。','利落的黑色裤线收住针织衫的松量，适合日常通勤。','米白裤子提亮整体，棕色鞋子为浅色搭配压住重心。','深蓝长裤配银灰跑鞋，适合需要多走路的周末。'];
const pants=['橄榄绿工装裤','水洗蓝牛仔裤','黑色直筒西裤','米白休闲裤','藏青运动裤'];
const shoes=['深棕短靴','米白帆布鞋','黑色乐福鞋','棕色德比鞋','银灰运动鞋','黑色帆布鞋'];
const kws=['橄榄绿 宽松直筒 多口袋工装裤','水洗蓝 中腰 直筒牛仔裤','黑色 宽松直筒 西裤','米白色 直筒休闲裤','藏青色 抽绳 不束脚直筒卫裤','深棕色 系带 工装短靴','米白色 低帮 系带帆布鞋','黑色 圆头 乐福鞋','棕色 绒面 德比鞋','银灰色 网面 复古跑鞋','匡威 Chuck Taylor All Star 黑色 低帮 帆布鞋'];
pants.forEach((n,i)=>register('p'+i,n,'bottom',i,[i?63:65, i?34:32,i?36.8:34.8,43],kws[i]));
shoes.forEach((n,i)=>register('s'+i,n,'shoe',i,[i?63:65,77,i?36.8:34.8,22.9],kws[i+5]));
register('W01','深蓝水洗直筒牛仔裤','bottom',9,[21,24.85,58,41.5]);
register('W02','亮蓝圆领短袖 T 恤','top',10,[12,29,76,32]);
register('W03','水墨迷彩工装裤','bottom',11,[24,17,52,55]);
register('W04','灰褐色水洗短夹克','outer',12,[13,28,74,36]);
const storeKey='ootd-studio-v2';
let db={owned:['W02','W01','W03','W04'],custom:{},fav:[],history:[],dismiss:[],profile:'普通',words:{},preferences:'日常休闲'},memory=false;
try{Object.assign(db,JSON.parse(localStorage.getItem(storeKey)||'{}'))}catch{memory=true}
Object.assign(items,db.custom);
function save(){try{localStorage.setItem(storeKey,JSON.stringify(db))}catch{memory=true;toast('本地空间不足，本次更改仅在当前页面有效')}}
function source(n){
 if(!urls[n]){const binary=atob(assets[names[n]]),buf=Uint8Array.from(binary,c=>c.charCodeAt(0));urls[n]=URL.createObjectURL(new Blob([buf],{type:'image/jpeg'}))}
 return urls[n]
}
function picture(n,crop,alt,cls='',fill=false){
 const ratio=n===6?1.6:n===7?1:n===8?2.25:n>=9&&n<=12?.461:.8;
 const [x,y,w,h]=crop,clip="clip"+uid();
 return `<svg viewBox="${x*ratio} ${y} ${w*ratio} ${h}" role="img" aria-label="${esc(alt)}" class="pic ${cls}" preserveAspectRatio="${fill?'xMidYMid slice':'xMidYMid meet'}" style="stroke:none"><defs><clipPath id="${clip}"><rect x="${x*ratio}" y="${y}" width="${w*ratio}" height="${h}"/></clipPath></defs><image clip-path="url(#${clip})" href="${source(n)}" width="${100*ratio}" height="100" preserveAspectRatio="none"/></svg>`
}
function pic(id,cls=''){
 const i=items[id];if(!i)return '';
 if(i.src)return `<img class="pic ${cls}" src="${i.src}" alt="${esc(i.name)}">`;
 if(i.asset===undefined)return `<div class="loading ${cls}">${icon('hanger')}<p>${esc(i.name)}</p></div>`;
 return picture(i.asset,i.crop,i.name,cls)
}
const thumb=id=>`<div class="thumb">${pic(id)}</div>`;
const tile=(id,a,sel=false)=>btn(a,`<div>${pic(id)}</div><span>${sel?'✓ ':''}${esc(items[id].name)}</span>`,'tile'+(sel?' selected':''));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const create=i=>{const id='x'+uid();db.custom[id]=items[id]=i;return id};
let page='home',tab=0,chosen='',session=null,editor=null,filter='all',editing='',choice='',picker='library',pendingFile=null,uploadTo='',toastTimer,job=0,previous=[],excluded=false,expanded=false,detailId='',note='',requestText='';
function toast(msg){let box=$('#toast');box.textContent=msg;box.className='show';clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.className='',2400)}
function modal(title,content){sheet.innerHTML=`<div class="between"><h2>${esc(title)}</h2>${ib('close','close','关闭')}</div>${content}`;if(!sheet.open)sheet.showModal();sheet.scrollTop=0;paintPhotos()}
function close(){sheet.close();sheet.innerHTML=''}
function nav(){return `<nav class="nav">${['AI 搭配','衣橱','我的'].map((n,i)=>btn('nav:'+i,n,tab===i?'active':'',['star','ward','user'][i])).join('')}</nav>`}
function composer(){return `<form class="compose">${ib('sources','plus','添加图片或选择衣物')}<input aria-label="穿搭需求" maxlength="100" placeholder="${page==='looks'?'说说这套想怎么改':'说说你的穿搭需求'}" value="${esc(requestText)}">${ib('send','send','发送')}</form>`}
function header(title='',end=''){return title?ib('back','back','返回')+`<strong class="centerTitle">${title}</strong><span class="push"></span>`+end:`<div class="logo push">OOTD</div>`+(live?liveInfo():'')+ib('history','history','历史对话')+ib('new','plus','新对话')}
function show(next){if(page!==next)previous.push(page);page=next;render()}
function back(){close();job++;if(body.querySelector('.spin')){render();return}if(page==='edit')editor=null;if(page==='looks'&&previous.at(-1)==='home'){selectMain(session?.fromChat?'':chosen);return}page=previous.pop()||'home';if(page==='looks'&&!session)page='home';if(page==='home')tab=0;render()}
function go(t){close();job++;tab=t;page=t===0?(session?'looks':'home'):t===1?'closet':'me';previous=t===0&&session?['home']:[];render()}
let messages=[];
function selectMain(id){job++;messages=[];chosen=id;session=null;editor=null;previous=[];page='home';tab=0;requestText='';excluded=false;note='';close();render()}
const current=()=>session.list[session.pos],version=()=>current().versions[current().at];
const mode=()=>session?.mode==='closet';
function record(){
 if(!session)return;
 db.history=[structuredClone(session),...db.history.filter(s=>s.id!==session.id)].slice(0,25);save()
}
function chatLog(){
 if(!messages.length)return '';
 return `<div class="conversation" aria-live="polite">${messages.map(({role,text})=>`<div class="bubble ${role}">${role==='assistant'?icon('star'):''}<span>${esc(text)}</span></div>`).join('')}</div>`
}
function say(role,text){
 messages.push({role,text});
 if(session){session.messages=messages;record()}
}
function home(){
 topbar.innerHTML=header();
 const upload=`<div class="hero">${btn('sources','上传一件单品','big','camera')}<div class="row">${btn('photo:camera','拍照','','camera')}${btn('photo:gallery','从相册选','','image')}</div></div>
 <div class="example">${btn('use:knit',pic('knit')+'<span class="push">试试灰色亨利领针织衫</span>'+icon('right'))}</div>`;
 const sample=chosen?`<div class="hero selected">${btn('sources','换图','change','camera')}${pic(chosen,'cover')}${btn('rename',esc(items[chosen].name)+icon('pencil'),'name')}${actions(btn('make:closet','从衣橱搭配','secondary','hanger'),btn('make:free','生成穿搭','primary','star'))}</div>`:upload;
 const prompts=chosen?['这件怎么穿适合通勤？','只用衣橱里的衣服，帮我搭配']:['周末去看展，想穿得轻松一点','只用衣橱里的衣服，帮我搭一套'];
 body.innerHTML=(messages.length?chatLog()+(live&&chosen?sample:''):sample)+`<div class="prompts"><small>${messages.length?'可以这样说':chosen?'补充你的穿搭需求':'也可以直接聊穿搭'}</small>${prompts.map((t,i)=>btn('prompt:'+i,`<span>${t}</span>${icon('send')}`)).join('')}${live?'<small>对话和单品名称将发送至 DeepSeek，按量计费。</small>':''}</div>`;
 bottom.innerHTML=composer()+nav();
 if(messages.length)body.scrollTop=body.scrollHeight
}
function matches(id){
 const cat=items[id].cat,target=cat==='bottom'?'top':cat==='shoe'?'bottom':'bottom';
 return db.owned.filter(x=>x!==id&&items[x].cat===target&&!(excluded&&/迷彩/.test(items[x].name))).sort((a,b)=>score(b)-score(a))
}
function score(x){return (x==='W01'?10:x==='W02'?9:x==='W03'?1:3)+(/黑|蓝|白/.test(items[x].name)?1:0)}
function combo(id,x){
 let a=[id,x];
 if(items[id].cat==='outer'&&db.owned.includes('W02'))a.splice(1,0,'W02');
 if(items[id].cat==='shoe'&&db.owned.some(i=>items[i].cat==='top'))a.unshift(db.owned.find(i=>items[i].cat==='top'));
 return a
}
function reason(x){return x==='W01'?'水洗蓝干净耐看，直筒裤型适合日常穿。':x==='W03'?(chosen==='knit'?'迷彩图案与针织纹理叠加，更抢眼。':'浅色迷彩让搭配更有工装感。'):'用已有的'+items[x].name+'搭配，先看颜色和轮廓是否合适。'}
function make(modeName,desc='',fromChat=session?.fromChat||false){
 const closet=modeName==='closet',cat=items[chosen].cat;
 let list=closet?matches(chosen).slice(0,3).map((x,i)=>({style:i===0?'日常首选':'换种穿法',reason:reason(x),ids:combo(chosen,x)})):
 styles.map((style,i)=>{const ids=[chosen];if(cat==='bottom'||cat==='shoe')ids.unshift(i%2?'W02':'knit');if(cat!=='bottom')ids.push('p'+i);if(cat!=='shoe')ids.push('s'+i);
 return {style,reason:chosen==='knit'?reasons[i]:'用'+ids.filter(x=>x!==chosen).map(x=>items[x].name).join('和')+'搭配主单品。',ids}});
 if(!list.length){modal('衣橱里暂时没有合适的搭配',`<p>已保留主单品，可以先补录${cat==='bottom'?'上衣':'裤装'}，或看看更多搭配灵感。</p>${btn('add','补录衣物','primary','plus')}${btn('make:free','生成穿搭','secondary','star')}`);return}
 const focus=/看展|约会|休闲/.test(desc)?1:/通勤|上班/.test(desc)?2:/跑步|运动/.test(desc)?4:0;
 // Select the requested style before limiting new sessions. Saved looks keep their original pages.
 if(!closet){
  if(focus>=freeLookLimit)list.unshift(...list.splice(focus,1));
  list=list.slice(0,freeLookLimit)
 }
 const s={id:session&&desc?session.id:uid(),main:chosen,mode:modeName,pos:closet||focus>=freeLookLimit?0:focus,desc:session?.desc||desc,excluded,messages,fromChat,list:list.map(l=>({...l,at:0,versions:[l.ids]}))};
 const finish=()=>{session=s;note='';record();previous=['home'];page='looks';tab=0;render()};
 if(desc){close();finish()}
 else loading(closet?'正在匹配衣橱里的单品':'正在整理三套穿搭',finish)
}
function loading(t,cb){
 close();const n=++job;topbar.innerHTML=header('搭配中');body.innerHTML=`<div class="loading"><div class="spin"></div><h3>${t}</h3></div>`;bottom.innerHTML='';
 setTimeout(()=>{if(job===n)cb()},680)
}
function modelFor(ids){
 const k=ids.join(',');
 for(let i=0;i<5;i++)if(k==='knit,p'+i+',s'+i)return [i,[0,0,i===0?64:62,100]];
 if(k==='knit,p1,s5')return [db.profile==='普通'?13:5,[0,0,62,100]];
 if(k==='knit,p2,s1'||k==='knit,p2,s5')return [6,[k.endsWith('5')?50:0,0,31.1,100]];
 if(ids.includes('knit')&&ids.length===2&&ids.some(x=>['W01','W03'].includes(x)))return [7,[ids.includes('W03')?50.2:0,0,49.8,100]];
 if(ids.includes('W02')&&ids.some(x=>['W01','W03'].includes(x))&&ids.every(x=>/^W0[1234]$/.test(x))){const n=(ids.includes('W04')?1:0)+(ids.includes('W03')?2:0);return [8,[n*25+.1,0,24.8,100]]}
 return null
}
function visual(ids){
 if(fitting(ids))return fitPhoto(ids);
 const m=modelFor(ids);
 return m?picture(...m,'上身参考图'):`<div class="flat" style="grid-template-rows:repeat(${ids.length},minmax(0,1fr))">${ids.map(x=>`<div>${pic(x)}</div>`).join('')}</div>`
}
const equal=(a,b)=>a.join(',')===b.join(',');
const favorite=()=>db.fav.findIndex(f=>equal(f.list[f.pos].versions[f.list[f.pos].at],version()));
function stage(ids,draft=ids,edit=false){
 const id=renderId(current(),edit?editor.at:current().at);
 const cloud=live&&!edit&&targets(true).length?btn('imageOptions',id?'生成其他套':'AI 试穿','cloudAction','star'):'';
 return `<div class="stage" data-swipe><div class="model">${id?cloudPhoto(id):visual(ids)}${edit?'':ib('fav','heart',favorite()>=0?'取消收藏':'收藏穿搭',false,favorite()>=0)}<span class="tag dark">${id?'Seedream · AI 生成':previewLabel(ids)}</span>${cloud}</div><div class="rail" style="grid-template-rows:${draft.length===3?'32fr 41fr 27fr':'repeat('+draft.length+',1fr)'}">${draft.map((x,i)=>{
 const change=edit&&ids[i]!==x,main=ids[i]===session.main;
 return btn(edit&&!main?'replace:'+i:'detail:'+x,pic(x)+(edit&&!main?`<span class="pencil">${icon('pencil')}</span>`:'')+`<span class="tag">${change?'待生成':main?'主单品':mode()||db.owned.includes(x)?'衣橱 · '+cats[items[x].cat]:esc(items[x].name)}</span>`,'part'+(change?' pending':''))
 }).join('')}</div></div>`
}
function pager(i,len,edit=false,lock=false){
 return `<div class="pager">${ib('prev','back','上一页',!i||lock)}${edit?`<b>${i?'版本 '+i:'原始版本'}</b>`:''}<div class="dots">${Array.from({length:len},(_,j)=>`<i class="${i===j?'on':''}"></i>`).join('')}</div>${ib('next','right','下一页',i===len-1||lock)}</div>`
}
function looks(){
 const l=current(),ids=version();
 topbar.innerHTML=(session.fromChat?'':ib('home','back','返回主单品'))+header();
 const reasonText=l.at?'已更新为'+ids.filter(x=>x!==session.main).map(x=>items[x].name).join('、')+'。':l.reason;
 body.innerHTML=chatLog()+`<section class="result"><div class="between"><h1>${esc(l.style)}</h1><span class="muted">${mode()?'我的衣橱':'搭配灵感'}　${session.pos+1} / ${session.list.length}</span></div>${stage(ids)}${pager(session.pos,session.list.length)}<div class="between"><p class="reason">${esc(note||reasonText)}</p>${session.basis&&!l.at?btn('basis','推荐依据','link basisLink'):''}</div>${actions(btn('buy','值得买吗','secondary','bag'),btn('edit','修改穿搭','primary','pencil'))}</section>`;
 bottom.innerHTML=composer()+nav();
 if(messages.length)body.scrollTop=body.scrollHeight
}
function startEdit(){editor={at:current().at,draft:[...version()],past:[]};show('edit')}
function edit(){
 const vs=current().versions,old=vs[editor.at],diff=old.filter((x,i)=>x!==editor.draft[i]).length;
 topbar.innerHTML=header('修改穿搭',btn('versions','历史','','history',!!diff));
 body.innerHTML=`<p class="muted center">${diff?'上身图尚未更新，确认后统一生成':mode()?'保留主单品，点击右侧单品从衣橱替换':'点击右侧单品替换，保留主单品'}</p>${stage(old,editor.draft,true)}${pager(editor.at,vs.length,true,!!diff)}<div class="between"><b>${diff?'已修改 '+diff+' 件':vs.length>1?'左右滑动对比版本':'当前为原始搭配'}</b>${editor.past.length?btn('undo','撤销修改','link'):''}</div>`;
 bottom.innerHTML=diff||vs.length===1?btn('generate',!live&&diff&&!fitting(editor.draft)?'查看单品拼搭':'生成新效果','primary','star',!diff):btn('apply','采用此版本','primary','check')
}
function jump(i){
 if(page==='edit'){if(!current().versions[i]||!equal(editor.draft,current().versions[editor.at]))return;editor={at:i,draft:[...current().versions[i]],past:[]}}
 else if(page==='looks'){if(!session.list[i])return;session.pos=i;note='';record()}else return;
 close();render()
}
function wardrobeChoices(cat){
 return db.owned.filter(id=>id!==chosen&&items[id].cat===cat&&!(excluded&&/迷彩/.test(items[id].name)))
}
function replace(i){editing=Number(i);choice=editor.draft[editing];picker=mode()?'owned':'library';pick()}
function pick(){
 const cat=items[editor.draft[editing]].cat;
 if(mode()){
  const options=wardrobeChoices(cat);
  const other=options.some(id=>id!==editor.draft[editing]);
  modal('从衣橱替换'+cats[cat],(other?'':'<p class="reason">暂时没有其他符合条件的'+cats[cat]+'。可以先补录一件，再继续修改。</p>')+
    grid(options.map(id=>tile(id,'pick:'+id,id===choice)))+
    btn('add:'+cat,'补录'+cats[cat],'soft','plus')+
    `<div class="sticky">${btn('confirm','确认替换','primary','',!options.includes(choice)||choice===editor.draft[editing])}</div>`);
  return
 }
 const list=(picker==='library'?Object.keys(items).filter(id=>/^[ps]\d$/.test(id)||id==='knit'||id==='W02'):db.owned).filter(id=>items[id].cat===cat);
 modal('替换'+cats[cat],`<div class="pills">${['library','owned','upload','words'].map((v,i)=>btn('picktab:'+v,['推荐','从衣橱选','上传图片','文字描述'][i],picker===v?'sel':'')).join('')}</div>${picker==='words'?`<input id="words" class="field" placeholder="例如，${cat==='shoe'?'黑色匡威帆布鞋':'黑色直筒西裤'}" maxlength="46">`:picker==='upload'?actions(btn('replaceFile:camera','拍照','soft','camera'),btn('replaceFile:gallery','从相册选','soft','image')):list.length?grid(list.map(id=>tile(id,'pick:'+id,choice===id))):'<p class="muted">衣橱里还没有这类单品，试试上传图片。</p>'}${picker==='upload'?'':`<div class="sticky">${btn('confirm','确认替换','primary','',picker!=='words'&&(!list.includes(choice)||choice===editor.draft[editing]))}</div>`}`)
}
function change(id){
 if(mode()&&!wardrobeChoices(items[editor.draft[editing]].cat).includes(id)){pick();return}
 if(editor.draft[editing]!==id){editor.past.push([...editor.draft]);editor.draft[editing]=id}
 close();render()
}
