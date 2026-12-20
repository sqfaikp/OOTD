'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const {randomUUID}=require('node:crypto');
const model='doubao-seedream-5-0-flash-260915';
const endpoint='https://ark.cn-beijing.volces.com/api/v3/images/generations';
const folder=path.join(__dirname,'../output/seedream/renders');
const valid=id=>typeof id==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
const categories={top:'上衣',outer:'外套',bottom:'裤子',shoe:'鞋'};
class ImageError extends Error{constructor(message,status=502){super(message);this.status=status}}
function verify(ok){if(!ok)throw new ImageError('单品或参考图有误，请重新选择。',400)}
async function readPicture(id,dir=folder){
 if(!valid(id))return null;
 try{return await fs.readFile(path.join(dir,id+'.jpg'))}catch{return null}
}
function userImage(src){
 verify(typeof src==='string'&&src.length<=1800000&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(src));
 return src
}
async function prepare(input,dir=folder){
 const {parts,profile,previous,base}=input||{};
 verify(Array.isArray(parts)&&parts.length>=2&&parts.length<=4);
 verify(['普通','偏瘦','微胖','健壮'].includes(profile));
 const image=[],seen=new Set(),changes=[];
 if(previous){
  const bytes=await readPicture(previous,dir);
  if(!bytes)throw new ImageError('找不到上一版图片，请先检查本地图片。',404);
  image.push('data:image/jpeg;base64,'+bytes.toString('base64'))
 }else if(base)image.push(userImage(base));
 const editing=!!(previous||base);
 const ordered=[...parts].sort((a,b)=>Number(b?.main===true)-Number(a?.main===true));
 const pieces=ordered.map(p=>{
  verify(p&&Object.hasOwn(categories,p.cat)&&!seen.has(p.cat)&&typeof p.name==='string'&&p.name.trim());
  seen.add(p.cat);
  if(p.changed===true)changes.push(categories[p.cat]);
  if(p.image)image.push(userImage(p.image));
  const details=typeof p.details==='string'?p.details.trim().replace(/\s+/g,' ').slice(0,110):'';
  return (p.image?'图'+image.length:'')+(p.main===true?'主单品':'')+categories[p.cat]+'：'+p.name.trim().slice(0,38)+(details?'，'+details:'')
 });
 verify(seen.has('bottom')&&(seen.has('outer')||seen.has('top')));
 if(editing)verify(changes.length>0);
 const instructions=editing?
  '图1为原上身照，只换'+changes.join('、')+'。原人物的五官、体型、动作、未修改的衣物、裤脚遮挡关系、背景、光线、构图都保持不变。':
  '写实日常穿搭街拍，成年东亚男性，'+profile+'身材，真实比例，正面放松站立，微笑，单手插袋。木色店铺前，背景轻虚化，柔和侧光照清衣物。';
 const prompt=instructions+pieces.join('。')+'。以单品图为准，逐件保留原色、纹理方向与疏密、图案位置、轮廓和收边。衣物清晰对焦。竖幅单人全身，头和鞋完整。忽略衣架、界面和参考图文字，不拼图，不加配饰或字幕。';
 return {model,prompt,...(image.length?{image}:{}),size:'1152x2048',output_format:'jpeg',response_format:'b64_json',stream:false}
}
async function generate(input,signal,{request=fetch,dir=folder,key=process.env.ARK_API_KEY?.trim()}={}){
 if(!key)throw new ImageError('服务没有读取到 ARK_API_KEY，请重新启动 OOTD。',503);
 const body=await prepare(input,dir);
 const r=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(150000)]),
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(body)});
 const data=await r.json().catch(()=>null),result=data?.data?.[0];
 const err=data?.error||result?.error;
 if(!r.ok||err){
  const messages={
   ModelNotOpen:'尚未开通 Seedream 5.0 Flash，请查看火山方舟的开通管理。',
   SetLimitExceeded:'已达到方舟设置的用量上限。请在开通管理中查看 Seedream 5.0 Flash 的安心体验模式。',
   QuotaExceeded:'Seedream 免费额度已用完，请查看方舟的用量设置。'
  };
  const status={401:'方舟密钥未通过验证。',403:'方舟未授权此次生图。',429:'方舟用量受限或服务繁忙，请查看控制台。',400:'方舟未接受本次单品图片或描述。'};
  throw new ImageError(Object.hasOwn(messages,err?.code)?messages[err.code]:status[r.status]||'方舟未能生成图片，请检查模型状态。')
 }
 const bytes=Buffer.from(typeof result?.b64_json==='string'?result.b64_json:'','base64');
 // Some JPEG encoders append metadata after the end-of-image marker.
 if(bytes.length<100||bytes[0]!==255||bytes[1]!==216||bytes.lastIndexOf(Buffer.from([255,217]))<2)
  throw new ImageError('方舟未返回有效的 JPEG 图片，请先查看用量。');
 const id=randomUUID();
 await fs.mkdir(dir,{recursive:true});
 await fs.writeFile(path.join(dir,id+'.jpg'),bytes,{flag:'wx'});
 return {id,model}
}
module.exports={generate,readPicture,prepare,model,ImageError};
