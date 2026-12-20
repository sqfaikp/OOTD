// One aligned studio photograph provides interchangeable looks at a fixed scale.
// Coordinates refer to the 2041 x 771 master plate. No camera images leave this browser.
const studioX=[226,553,876,1201,1519,1839];
const studioPieces={
 knit:['top',1],W02:['top',4],W04:['outer',5],
 W01:['bottom',1,'#364f69'],W03:['bottom',5],
 p0:['bottom',0],p1:['bottom',1],p2:['bottom',2],p3:['bottom',3],p4:['bottom',4],
 s0:['shoe',0],s1:['shoe',1],s2:['shoe',2],s3:['shoe',3],s4:['shoe',4],s5:['shoe',5]
};
const shades=[['米白|奶白|象牙','#efe4d2'],['藏青|深蓝|海军蓝','#243047'],['浅蓝|天蓝','#9cbeda'],['浅灰|银灰','#b7b9bd'],['炭灰|深灰','#46474b'],['卡其|驼色','#bc9862'],['浅棕|焦糖','#a06c40'],['深棕|咖啡','#51332a'],['军绿|橄榄','#626143'],['黑','#242427'],['白','#ecebea'],['灰','#838487'],['蓝','#325e9b'],['红','#aa3435'],['绿','#4a755e'],['棕|褐','#765340'],['粉','#e5a7b6'],['紫','#74588c'],['黄','#d4a536'],['橙','#d0733d']];
const previewCache=new Map();
let plate;
function garment(id){
 const it=items[id],native=studioPieces[id];
 if(!it)return null;
 if(native&&!db.custom[id])return {kind:native[0],slot:native[1],shade:native[2]};
 const name=it.name;
 if(/短裤|七分|五分|裙|凉鞋|拖鞋|高跟|大衣|长款|风衣|背心|连衣|西装外套/.test(name))return null;
 const kind=it.cat;
 let slot;
 if(kind==='shoe')slot=/靴/.test(name)?0:/乐福|皮鞋/.test(name)?2:/德比/.test(name)?3:/运动|网面|跑鞋/.test(name)?4:/匡威|黑.*帆布/.test(name)?5:1;
 else if(kind==='bottom')slot=/迷彩/.test(name)?5:/工装/.test(name)?0:/牛仔/.test(name)?1:/运动|卫裤/.test(name)?4:/休闲|卡其|米白/.test(name)?3:2;
 else if(kind==='top')slot=/短袖|恤|[Tt]ee/.test(name)?4:1;
 else if(kind==='outer')slot=5;
 else return null;
 const shade=shades.find(([r])=>new RegExp(r).test(name))?.[1];
 if(!it.src&&!shade&&!/迷彩|牛仔|匡威|运动鞋|西裤|针织|工装|夹克|帆布鞋|毛衣/.test(name))return null;
 return {kind,slot,shade,src:it.src,approx:true}
}
function fitting(ids){
 const parts={};
 for(const id of ids){
  const g=garment(id);
  if(!g||parts[g.kind])return null;
  parts[g.kind]=g
 }
 if(!parts.bottom||(!parts.top&&!parts.outer))return null;
 const approx=Object.values(parts).some(x=>x.approx)||!!(parts.outer&&parts.top&&parts.top.slot!==4);
 return {...parts,approx,key:JSON.stringify(ids.map(id=>[id,items[id].name,items[id].cat]))}
}
function loadPhoto(src){
 const img=new Image();img.src=src;
 return img.decode().then(()=>img)
}
async function garmentColor(g){
 if(!g.src)return g.shade;
 const img=await loadPhoto(g.src);
 const c=document.createElement('canvas');c.width=c.height=24;
 const ctx=c.getContext('2d');ctx.drawImage(img,0,0,24,24);
 const samples=ctx.getImageData(8,8,8,8).data,channels=[[],[],[]];
 for(let i=0;i<samples.length;i+=4)for(let j=0;j<3;j++)channels[j].push(samples[i+j]);
 const rgb=channels.map(v=>v.sort((a,b)=>a-b)[32]);
 if(Math.min(...rgb)>240&&g.shade)return g.shade;
 return '#'+rgb.map(x=>x.toString(16).padStart(2,'0')).join('')
}
// Only material regions are tinted. Keep skin, hems, highlights and shoe soles intact.
function tint(ctx,shade,area,base,keepSkin=false){
 if(!shade)return;
 const [x,y,w,h]=area;
 const px=ctx.getImageData(x,y,w,h),a=px.data;
 const rgb=[1,3,5].map(i=>parseInt(shade.slice(i,i+2),16));
 for(let i=0;i<a.length;i+=4){
  const r=a[i],g=a[i+1],b=a[i+2],light=(r*3+g*6+b)/10;
  if(!a[i+3]||light>246||(keepSkin&&r>g+20&&g>b+7&&r>125))continue;
  const contrast=light<base?Math.pow(light/base,.74):1;
  const high=Math.max(0,(light-base)/(255-base));
  for(let j=0;j<3;j++)a[i+j]=Math.min(255,rgb[j]*contrast+(255-rgb[j])*high*.68)
 }
 ctx.putImageData(px,x,y)
}
function drawPreview(photo,spec,colors){
 const c=document.createElement('canvas');c.width=340;c.height=spec.shoe?810:740;
 const ctx=c.getContext('2d');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
 const draw=(slot,top,end,dx=0,dy=0)=>ctx.drawImage(photo,studioX[slot]-145,top,290,end-top,25+dx,top+dy,290,end-top);
 const pants=spec.bottom.slot,upper=spec.outer||spec.top;
 const top=upper.slot,shoe=spec.shoe?.slot;
 if(spec.shoe){
  const y=[695,703,707,703,703,708],dx=[0,-1,0,0,0,2];
  // Align each shoe independently, avoiding residual trouser cuffs from the donor.
  ctx.save();ctx.translate(dx[pants]-dx[shoe],y[pants]-y[shoe]);
  const foot=new Path2D('M30 769V731H87L99 714L105 687H145V718L151 726H189L196 718V687H235L242 714L253 731H310V769Z');
  ctx.clip(foot);draw(shoe,680,771);ctx.restore();
  if(colors.shoe)tint(ctx,colors.shoe,[67,690,210,49],[68,210,36,126,154,45][shoe])
 }
 // Retain the original trouser silhouette across the instep, independent of shoe color.
 const cuffs=[
 'L-74 699 Q-52 690 -26 699 L-12 699 H12 L23 699 Q50 690 71 699',
 'L-79 710 Q-52 696 -21 712 L-12 708 H10 L21 712 Q47 697 74 712',
 'L-70 709 Q-48 701 -21 712 L-13 710 H12 L22 712 Q47 699 71 709',
 'L-69 707 Q-48 696 -19 708 L-13 706 H11 L22 708 Q45 696 67 707',
 'L-73 709 Q-51 696 -20 711 L-9 709 H12 L23 711 Q50 698 74 709',
 'L-72 713 Q-48 701 -20 714 L-10 710 H11 L24 714 Q50 701 76 713'
 ];
 ctx.save();ctx.translate(170,0);
 const clip=new Path2D('M-145 366 V700 '+cuffs[pants]+' L145 700V366Z');ctx.clip(clip);ctx.translate(-170,0);
 const dy=[0,0,0,0,-4,-2][pants];
 const leg=document.createElement('canvas');leg.width=340;leg.height=720;
 const lc=leg.getContext('2d');
 lc.drawImage(photo,studioX[pants]-145,360-dy,290,356+dy,25,360,290,356);
 if(colors.bottom)tint(lc,colors.bottom,[78,374,184,342],[78,96,37,225,48,185][pants],true);
 ctx.drawImage(leg,0,0);ctx.restore();
 // Match hands at the wrist and follow the shirt hem to keep the waistband hidden.
 ctx.save();
 const join=new Path2D('M25 0H315V389H270L266 375H247L239 379Q170 383 101 379L93 374H74L70 389H25Z');
 ctx.clip(join);
 draw(top,0,395,0,[0,0,0,0,-5,-2][top]);ctx.restore();
 if(colors[upper.kind])tint(ctx,colors[upper.kind],[32,128,276,248],top===4?98:top===5?90:119,true);
 if(spec.outer&&spec.top){
  const shade=colors.top||(spec.top.slot===1?'#818181':null);
  if(shade){
   ctx.save();const insert=new Path2D('M144 131 Q170 150 195 131 L182 167 L187 372 H152 L156 167Z');
   ctx.clip(insert);
   ctx.fillStyle=shade;ctx.globalCompositeOperation='source-over';ctx.fill(insert);ctx.restore()
  }
 }
 if(!spec.shoe){ctx.fillStyle='white';ctx.fillRect(0,693,c.width,47)}
 return c.toDataURL('image/jpeg',.94)
}
async function previewURL(spec){
 if(previewCache.has(spec.key))return previewCache.get(spec.key);
 const work=(async()=>{
  plate??=loadPhoto(source(14)).catch(e=>{plate=null;throw e});
  const colors={};
  for(const part of [spec.top,spec.outer,spec.bottom,spec.shoe])if(part)colors[part.kind]=await garmentColor(part);
  const url=drawPreview(await plate,spec,colors);
  await loadPhoto(url);
  return url
 })();
 previewCache.set(spec.key,work);
 if(previewCache.size>32)previewCache.delete(previewCache.keys().next().value);
 try{return await work}catch(e){previewCache.delete(spec.key);throw e}
}
function fitPhoto(ids){
 const label=esc(ids.map(id=>items[id].name).join('、'));
 return `<img class="pic tryon" data-fit="${esc(ids.join(','))}" alt="${label} 上身预览">`
}
function previewLabel(ids){
 const spec=fitting(ids);
 return spec?(spec.approx?'近似款预览':'本地上身预览'):modelFor(ids)?'AI 上身参考':'单品拼搭'
}
function saveDraft(){
 close();
 const vs=current().versions,draft=[...editor.draft];
 let i=vs.findIndex(v=>equal(v,draft));
 if(i<0)i=vs.push(draft)-1;
 editor.at=i;editor.past=[];record();render()
}
async function generate(){
 const old=current().versions[editor.at],spec=fitting(editor.draft);
 if(equal(old,editor.draft))return;
 if(!spec){
  modal('这组单品暂不支持上身预览','<p>目前能预览常见上衣、夹克、长裤和鞋子。这次修改可以保存为单品拼搭，原上身图会保留在历史版本中。</p>'+btn('close','继续修改','primary')+btn('flatVersion','只保存单品拼搭','secondary'));return
 }
 const n=++job,draft=[...editor.draft],state=editor;
 const button=bottom.querySelector('[data-a="generate"]');
 if(!button||button.disabled)return;
 button.disabled=true;button.textContent='正在生成上身预览…';
 try{
  const url=await previewURL(spec);
  const before=fitting(old);
  const unchanged=before&&url===await previewURL(before);
  if(n!==job||editor!==state||!equal(draft,state.draft))return;
  if(unchanged){
   modal('当前素材无法表现这处差别','<p>这两件衣物使用了相同的近似款，预览没有变化。你可以换一种颜色或版型，也可以只保存单品清单。</p>'+btn('close','继续修改','primary')+btn('flatVersion','保存单品变更','secondary'));return
  }
  saveDraft()
 }catch{
  if(n===job&&state===editor)toast('预览未生成，修改已保留，请重试')
 }finally{
  if(button.isConnected){button.disabled=false;button.textContent='生成新效果'}
 }
}
function paintPhotos(){
 document.querySelectorAll('img[data-fit]:not([src])').forEach(async el=>{
  const ids=el.dataset.fit.split(',');
  try{
   const url=await previewURL(fitting(ids));
   if(el.isConnected)el.src=url
  }catch{
   if(el.isConnected){el.replaceWith(document.createTextNode('预览加载失败，请重试'));const label=document.querySelector('.model .tag');if(label)label.textContent='预览不可用'}
  }
 })
}
