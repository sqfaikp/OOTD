'use strict';
// The first three entries come from the prototype's own reviewed renders.
// Other entries are original text examples. Never treat a reference as inventory.
const cases=[
 ['针织衫与直筒裤','top',/针织|亨利领|毛衣/,'杂花针织搭水洗直筒裤，低帮鞋露出鞋头。借鉴松量和裤长。','flash-knit-detail-01.jpg'],
 ['迷彩裤与素色上衣','bottom',/迷彩/,'深色迷彩配低对比灰色上衣，浅色鞋呼应抽绳，保持印花为唯一视觉重点。','auto-pair-01/1.jpg'],
 ['连帽工装夹克','outer',/连帽|帽绳|肩章/,'深色短夹克搭直筒牛仔裤，浅帽提亮脸部。原试穿内搭偏厚，保留帽层并减少叠穿。','auto-pair-01/2.jpg'],
 ['印花与留白','top',/印花|字母|图案/,'印花短袖搭素色直筒裤，从图案取一种颜色呼应鞋面。'],
 ['浅色短袖','top',/短袖|T恤|T 恤/i,'短袖配深色长裤，轻薄鞋面平衡长裤的量感。'],
 ['直筒牛仔裤','bottom',/牛仔|丹宁/,'水洗裤搭短外套和素色内搭，裤脚轻搭鞋面。'],
 ['多口袋下装','bottom',/工装|侧袋|多口袋/,'宽松工装裤配简洁短上衣，避免上衣下摆遮住侧袋。'],
 ['短外套的比例','outer',/短款|短夹克|工装|短外套/,'短夹克配中高腰长裤，内层薄且短，保留腰线。'],
 ['低帮鞋与裤脚','shoe',/低帮|帆布鞋|板鞋/,'低帮鞋搭直筒长裤，裤脚不堆积，保留鞋面轮廓。'],
 ['跑鞋与轻量外套','shoe',/运动鞋|跑鞋/,'跑鞋搭轻薄外套和微锥裤，鞋面的小面积亮色呼应上衣。']
];
function guidance(data){
 const main=data.catalog.find(i=>i.id===data.main);
 const text=main?[main.name,main.details].join(' '):data.text;
 const references=cases.filter(([,cat,pattern])=>(!main||cat===main.cat)&&pattern.test(text))
  .slice(0,2).map(([title,,,lesson,source])=>({title,lesson,source:source?'项目试穿 · '+source:'原创搭配示例'}));
 const rules=['结合场合比较配色、上下身比例、松量与鞋型。每套点明一个与主单品有关的具体原因。'];
 if(/迷彩|大面积印花|满印|格纹|条纹/.test(text))rules.push('主单品的图案是视觉重点，优先用低对比或纯色单品配合，避免叠加醒目图案。');
 if((main?.cat==='outer'||!main)&&/连帽|帽绳|假两件|内层|内搭.*卫衣/.test(text))rules.push('保留原有帽层和门襟，避免再叠连帽衫、厚针织或第二套领口。内搭优先薄款，结构不明时不推断是否可拆。');
 if(/宽松|阔腿|落肩/.test(text))rules.push('保留宽松轮廓，用衣长、腰线或裤脚控制量感，避免一味加宽。');
 return {rules,references}
}
module.exports={guidance};
