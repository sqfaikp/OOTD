// Only explicit confirmation sends reference images. Page changes never start a paid request.
let generatingImages=false;
const renderId=(look,at=look.at)=>live&&look.renders?.[at];
const priceFor=n=>'约 ¥'+(n*.12).toFixed(2);
function cloudPhoto(id){
 return '<img class="pic cloudPhoto" src="/renders/'+esc(id)+'" alt="Seedream 生成的上身图">'
}
function targets(all){
 const indices=[session.pos];
 if(all)session.list.forEach((_,i)=>{if(i!==session.pos)indices.push(i)});
 return indices.filter(i=>!renderId(session.list[i])).slice(0,freeLookLimit)
}
function imageOptions(){
 if(!live||generatingImages)return;
 const editing=page==='edit',count=editing?1:targets(true).length;
 const existing=editing?current().versions.findIndex(v=>equal(v,editor.draft)):-1;
 if(editing&&equal(current().versions[editor.at],editor.draft))return;
 if(existing>=0&&renderId(current(),existing)){saveDraft();return}
 const single=editing||!renderId(current());
 const group=!editing&&count>(single?1:0);
 modal('Seedream 5.0 Flash',
  '<p>将所选单品的图片、名称、衣物细节和体型偏好发给火山方舟。修改时还会发送原上身图。每张约 0.12 元，以方舟账单为准。</p>'+
  (single?btn('seed:one',(editing?'只改这一套':'只生成这套')+' · '+priceFor(1),'primary','star'):'')+
  (group?btn('seed:batch','生成剩余 '+count+' 套 · '+priceFor(count),'secondary'):'')+
  (editing?btn('localGenerate','仅用本地预览 · 不计生图费','soft'):btn('close','保留本地预览','soft')))
}
async function referenceImage(item){
 if(item.src)return item.src;
 if(item.reference&&assets[item.reference])return 'data:image/jpeg;base64,'+assets[item.reference];
 if(item.asset===undefined)return;
 const photo=await loadPhoto(source(item.asset));
 const [x,y,w,h]=item.crop.map((pct,i)=>pct*(i%2?photo.height:photo.width)/100);
 const canvas=document.createElement('canvas');
 canvas.width=Math.round(w);canvas.height=Math.round(h);
 canvas.getContext('2d').drawImage(photo,x,y,w,h,0,0,canvas.width,canvas.height);
 return canvas.toDataURL('image/jpeg',.92)
}
async function pictureInput(look,editing){
 const old=editing?look.versions[editor.at]:null;
 const ids=editing?editor.draft:look.versions[look.at];
 const parts=await Promise.all(ids.map(async(id,i)=>{
  const item=items[id];
  return {name:id==='s5'?item.kw:item.name,cat:item.cat,details:item.details||'',main:id===(session?.main||chosen),image:await referenceImage(item),changed:!!old&&old[i]!==id}
 }));
 const input={parts,profile:db.profile};
 if(editing){
  input.previous=renderId(look,editor.at);
  if(!input.previous&&fitting(old))input.base=await previewURL(fitting(old))
 }
 return input
}
async function pictureRequest(look,editing){
 const input=await pictureInput(look,editing);
 const response=await fetch('/api/try-on',{method:'POST',headers:{'Content-Type':'application/json','X-OOTD':'1'},body:JSON.stringify(input)});
 const data=await response.json();
 if(!response.ok||!data.id)throw Error(data.error||'未收到图片，请先检查方舟用量。');
 return data.id
}
async function makeImages(all){
 if(!live||generatingImages||!sheet.open||!session)return;
 const editing=page==='edit',queue=editing?[session.pos]:targets(all);
 if(!queue.length)return;
 generatingImages=true;close();
 body.inert=bottom.inert=topbar.inert=true;
 $('#phone').insertAdjacentHTML('beforeend','<div id="aiWait" role="status"><div class="inset"><div class="spin"></div><b></b><small>请保持页面打开</small></div></div>');
 let done=0,problem='';
 try{
  for(const pos of queue){
   $('#aiWait b').textContent='正在生成上身图 '+(done+1)+' / '+queue.length;
   const look=session.list[pos];
   const id=await pictureRequest(look,editing);
   if(editing){
    let at=look.versions.findIndex(v=>equal(v,editor.draft));
    if(at<0)at=look.versions.push([...editor.draft])-1;
    editor.at=at;editor.past=[]
   }
   (look.renders??={})[editing?editor.at:look.at]=id;
   done++;record()
  }
 }catch(e){problem=e.message||'生图失败，请检查网络和用量。'}
 finally{
  generatingImages=false;$('#aiWait')?.remove();
  body.inert=bottom.inert=topbar.inert=false;render()
 }
 if(problem)modal('本次生图已停止','<p>'+esc(problem)+'</p><small>'+(done?'已保留 '+done+' 张成功的上身图。':'已保留原来的搭配和修改。')+'没有自动重试。</small>'+btn('close','返回穿搭','primary'));
 else toast('已生成 '+done+' 张上身图')
}
