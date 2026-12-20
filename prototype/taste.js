// Derive only recurring tags from the saved version of each favorite.
function favoriteSignals(){
 const tags=['直筒','宽松','阔腿','落肩','短款','低帮','高帮','迷彩','牛仔','针织','帆布鞋','乐福鞋','短靴','运动鞋','工装','日系','复古','通勤','极简','街头','运动','休闲'];
 const counts=new Map();
 for(const favorite of db.fav){
  const look=favorite.list?.[favorite.pos],ids=look?.versions?.[look.at];
  if(!ids)continue;
  const text=[look.at?'':look.style,...ids.map(id=>items[id]?.name)].join(' ');
  for(const tag of tags)if(text.includes(tag))counts.set(tag,(counts.get(tag)||0)+1)
 }
 return [...counts].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([tag])=>tag)
}
function showBasis(){
 const {style,taste,rules,references}=session.basis;
 const group=(title,html)=>`<div class="inset tasteBlock"><strong>${esc(title)}</strong>${html}</div>`;
 const prefs=[style,taste.notes,taste.signals.length?'收藏中常见的元素 · '+taste.signals.join('、'):''].filter(Boolean);
 modal('推荐依据',`<p>${esc(current().reason)}</p><small>以下是生成这组搭配时提供给 AI 的参考信息。案例只提供灵感，不代表你已拥有这些单品。</small>`+
  group('当时的偏好',prefs.map(t=>'<p>'+esc(t)+'</p>').join(''))+
  group('搭配原则',rules.map(t=>'<p>'+esc(t)+'</p>').join(''))+
  (references.length?group('参考案例',references.map(c=>`<p><b>${esc(c.title)}</b> · ${esc(c.lesson)}</p><small>${esc(c.source.split(' · ')[0])}</small>`).join('')):'<small>没有匹配到案例，本轮只提供了搭配原则和偏好。</small>')+
  btn('prefs','调整今后的偏好','secondary'))
}
function tasteSettings(){
 const signals=favoriteSignals();
 const select=(title,id,options,value)=>`<label>${title}<select id="${id}">${options.map(x=>`<option ${value===x?'selected':''}>${x}</option>`).join('')}</select></label>`;
 modal('穿搭偏好',select('常穿风格','style',['日常休闲','极简通勤','复古运动','城市工装','日系休闲','美式复古'],db.preferences)+
  select('偏好的模特体型','shape',['偏瘦','普通','微胖','健壮'],db.profile)+
  (live?`<label>我喜欢的穿法<textarea id="tasteNotes" class="field" rows="3" maxlength="160" placeholder="喜欢短外套、直筒裤和低帮鞋，少用大面积亮色">${esc(db.tasteNotes)}</textarea></label>
   <input type="file" id="styleFile" accept="image/*" hidden>
   ${btn('styleFile','从穿搭图提取偏好','soft','image')}
   <img id="styleThumb" alt="所选穿搭参考图" hidden>
   <div id="styleConfirm" hidden>${btn('extractTaste','发送给 DeepSeek 提取风格','secondary')}</div>
   <small id="tasteInfo" role="status">选图后需确认才会发给 DeepSeek，按量计费。提取结果可修改，只保存文字。</small>
   <div class="inset"><label class="tasteChoice"><input type="checkbox" id="useFavorites" ${db.useFavorites?'checked':''}>参考我的收藏</label>
   <small>${signals.length?'重复出现的元素 · '+esc(signals.join('、')):'至少两套收藏有相同元素时，才会提取偏好。'} 只发送标签，不发送收藏照片。</small></div>
   <small>保存后，新的在线推荐会参考这些偏好。你当次提出的要求优先。</small>`:'<small>使用本机在线版可从穿搭图提取风格，并参考收藏推荐。</small>')+
  btn('prefsOk','保存','primary'));
 if(!live)return;
 const file=$('#styleFile'),info=$('#tasteInfo'),thumb=$('#styleThumb'),confirm=$('#styleConfirm');
 file.onchange=async()=>{
  const picked=file.files[0];if(!picked)return;
  thumb.hidden=confirm.hidden=true;thumb.removeAttribute('src');
  try{
   const bitmap=await createImageBitmap(picked);
   const scale=Math.min(1,1100/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
   canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
   canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
   if(file.files[0]!==picked||!file.isConnected)return;
   thumb.src=canvas.toDataURL('image/jpeg',.84);thumb.hidden=confirm.hidden=false;
   info.textContent='确认后会发送上图并产生识别费用。结果会追加到偏好，保存前可以修改。';
   confirm.scrollIntoView({block:'nearest'})
  }catch{info.textContent='无法打开这张图片，请换一张。'}
 }
}
async function extractTaste(){
 const image=$('#styleThumb')?.getAttribute('src'),notes=$('#tasteNotes'),info=$('#tasteInfo');
 if(!live||!image||!notes||notes.disabled)return;
 const ctrl=new AbortController(),abort=()=>ctrl.abort();
 const controls=[notes,...sheet.querySelectorAll('button:not([data-a="close"])')];
 sheet.addEventListener('close',abort,{once:true});
 controls.forEach(c=>c.disabled=true);info.textContent='正在提取配色、版型和叠穿特点…';
 try{
  const result=await requestAI({intent:'inspiration',image},ctrl.signal);
  if(!notes.isConnected||!sheet.open)return;
  const description=validText(result.notes,80);
  if(!description)throw Error('没有识别到清晰的穿搭。原偏好已保留。');
  const combined=[notes.value.trim(),description].filter(Boolean).join('。');
  $('#styleConfirm').hidden=true;
  if(combined.length>notes.maxLength){info.textContent='偏好字数不足，请手动选取需要的内容。提取结果为「'+description+'」';return}
  notes.value=combined;info.textContent='已填入上方，请核对后保存。';notes.focus()
 }catch(e){if(!ctrl.signal.aborted)info.textContent=e.message}
 finally{sheet.removeEventListener('close',abort);controls.forEach(c=>c.disabled=false)}
}
