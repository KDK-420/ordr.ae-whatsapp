// The distributors landing page: the sample order, the time calculator, the request dialog and the hero
// animation. The page is built once per language, so the language comes from <html lang>.
'use strict';
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const arabic=document.documentElement.lang==='ar';
let format=0,approved=false,chosen='',entry='';
const t=(en,ar)=>arabic?ar:en;
const track=(event,detail={})=>{const data={language:arabic?'ar':'en',...detail};if(typeof window.gtag==='function')window.gtag('event',event,data);else(window.dataLayer=window.dataLayer||[]).push({event,...data})};
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';

// The sample order. Three formats from three trades (a café, a contractor, a garage), each with two lines
// that match and one that a person has to settle.
function example(){
 all('[data-format]').forEach((btn,i)=>btn.setAttribute('aria-pressed',i===format));
 const data=[
  [['Milk, 1 L','حليب، ١ لتر','MK-100','10 cartons','١٠ كراتين'],['Orange juice, 1 L','عصير برتقال، ١ لتر','OJ-100','5 cases','٥ صناديق'],['“Usual cheese”','«الجبن المعتاد»','2 blocks','قطعتان','Cheddar','شيدر','Mozzarella','موزاريلا']],
  [['Portland cement, 50 kg','إسمنت بورتلاندي، ٥٠ كغ','CM-500','40 bags','٤٠ كيساً'],['Gypsum board, 12.5 mm','ألواح جبس، ١٢٫٥ مم','GB-125','60 sheets','٦٠ لوحاً'],['“Tile adhesive”','«لاصق بلاط»','25 bags','٢٥ كيساً','Tile adhesive, standard','لاصق بلاط عادي','Tile adhesive, flexible','لاصق بلاط مرن']],
  [['Oil filter, 1.6 L petrol','فلتر زيت، بنزين ١٫٦ لتر','OF-160','24 pcs','٢٤ قطعة'],['Brake pad set, front','طقم فحمات فرامل أمامية','BP-F12','12 sets','١٢ طقماً'],['“Wiper blades”','«مساحات زجاج»','20 pcs','٢٠ قطعة','Wiper blade, 18 in','مساحة زجاج ١٨ بوصة','Wiper blade, 22 in','مساحة زجاج ٢٢ بوصة']]
 ][format];
 const last=data[2],qty=t(last[2],last[3]);
 $('#received').innerHTML=[
 '<div class="message"><b>'+t('Marina Café','مقهى المارينا')+'</b>'+t('Hi, for tomorrow please:<br>10 ctn milk 1L<br><bdi dir="rtl">٥ صناديق عصير برتقال ١ لتر</bdi><br>2 blocks of the usual cheese','السلام عليكم، طلبنا لبكرة<br><bdi dir="ltr">10 ctn milk 1L</bdi><br>٥ صناديق عصير برتقال ١ لتر<br>قطعتين من الجبن المعتاد')+'<time>09:42</time></div>',
 '<div class="paper"><b>'+t('Purchase order #423','أمر شراء رقم ٤٢٣')+'</b>'+t('40 bags cement 50kg<br>60 sheets gypsum board 12.5mm<br>25 bags tile adhesive','٤٠ كيس إسمنت ٥٠ كغ<br>٦٠ لوح جبس ١٢٫٥ مم<br>٢٥ كيس لاصق بلاط')+'</div>',
 '<table><tr><th>'+t('Item','الصنف')+'</th><th>'+t('Qty','الكمية')+'</th></tr><tr><td>'+t('Oil filter 1.6 petrol','فلتر زيت ١٫٦ بنزين')+'</td><td>24</td></tr><tr><td>'+t('Front brake pads','فحمات فرامل أمامية')+'</td><td>12</td></tr><tr><td>'+t('Wiper blades','مساحات زجاج')+'</td><td>20</td></tr></table>'
 ][format];
 $('#lines').innerHTML=data.slice(0,2).map(row=>'<div class="line"><div>'+t(row[0],row[1])+'<small><bdi>'+row[2]+'</bdi> · '+t(row[3],row[4])+'</small></div><i>'+icon('check')+'</i></div>').join('')+
 '<div class="line"><div>'+t(last[0],last[1])+'<small>'+qty+'</small></div><select id="resolve" aria-label="'+t('Select the product','اختر المنتج')+'"><option value="">'+t('Select product','اختر المنتج')+'</option><option value="1">'+t(last[4],last[5])+'</option><option value="2">'+t(last[6],last[7])+'</option></select></div>';
 $('#resolve').value=chosen;
 $('#resolve').onchange=e=>{chosen=e.target.value;state()};
 state();
}
function state(){
 $('#resolve').disabled=approved;
 $('#approve').disabled=!chosen;
 $('#approve').textContent=approved?t('Try again','جرّب مرة أخرى'):t('Approve draft','اعتماد المسودة');
 $('#stat').textContent=approved?t('Approved','معتمد'):chosen?t('Ready to review','جاهز للمراجعة'):t('2 matched · 1 to check','مطابقة ٢ · مراجعة ١');
 $('#hint').textContent=approved?t('Sample approved. Your team could now export the file.','تم اعتماد المثال. يمكن لفريقك الآن تصدير الملف.'):chosen?t('Review all three items before approval.','راجع الأصناف الثلاثة قبل الاعتماد.'):t('Pick the missing product to continue.','حدّد المنتج المطلوب للمتابعة.');
}
all('[data-format]').forEach((btn,i)=>btn.onclick=()=>{if(i!==format){format=i;approved=false;chosen='';example();track('sample_format',{format:btn.innerText})}});
$('#approve').onclick=()=>{if(approved){approved=false;chosen='';state();$('#resolve').focus()}else if(chosen){approved=true;state();track('sample_approved',{format})}};

// The calculator works only from the visitor's own four numbers: hours spent entering orders, and how many
// orders a month need a correction. It claims no saving.
const ranges=all('input[type=range]');
function calculate(){
 ranges.forEach(r=>{r.previousElementSibling.querySelector('output').value=r.value;r.style.setProperty('--percent',100*(r.value-r.min)/(r.max-r.min)+'%')});
 const n=id=>Number($('#'+id).value),orders=n('volume')*n('days'),hours=orders*n('minutes')/60;
 $('#total').textContent=hours<1?'<1':Math.round(hours).toLocaleString('en');
 $('#fixes').textContent=Math.round(orders*n('errors')/100).toLocaleString('en');
}
ranges.forEach(r=>{r.oninput=calculate;r.onchange=()=>track('calculator_change')});

const menu=open=>{$('#hamburger').setAttribute('aria-expanded',open);$('#nav').classList.toggle('open',open);$('#hamburger use').setAttribute('href',open?'#close':'#menu')};
$('#hamburger').onclick=()=>menu(!$('#nav').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('#hamburger'))menu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});
$('#chat').onclick=()=>track('whatsapp_click');
all('[data-contact]').forEach(a=>a.addEventListener('click',()=>track('contact_click',{channel:a.dataset.contact})));

// The request dialog. "Continue on WhatsApp" writes the message for the visitor to send from their own app.
// "Send without WhatsApp" posts it to the app, which forwards it to the team by email and stores nothing; if
// that fails the visitor is handed the WhatsApp message instead, so the request is not lost.
const form=$('#request'),dialog=$('#lead'),confirmNote=$('#confirm'),waiting=confirmNote.textContent;
all('[data-lead]').forEach(btn=>btn.onclick=()=>{
 entry=btn.dataset.lead;
 if(entry==='calculator')form.elements.orders.value=$('#volume').value;
 confirmNote.textContent=waiting;
 dialog.showModal();track('test_form_open',{entry});
});
$('#closeDialog').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
form.onsubmit=async e=>{
 e.preventDefault();
 const name=form.elements.contact.value.trim(),company=form.elements.company.value.trim(),phone=form.elements.phone.value.trim(),orders=form.elements.orders.value;
 const volume=orders?t('We process about '+orders+' orders per day.','نستقبل نحو '+orders+' طلباً يومياً.'):'';
 const msg=t('Hi ordr, I’m '+name+' from '+company+'. I’d like a free test on our past orders.', 'مرحباً، أنا '+name+' من شركة '+company+'. أود طلب اختبار مجاني على طلباتنا السابقة.')+
 (volume?' '+volume:'')+t(' What samples should I prepare?',' ما العينات التي يجب أن أجهزها؟');
 const url='https://wa.me/971501122420?text='+encodeURIComponent(msg);
 const whatsapp=()=>{
  confirmNote.innerHTML=t('Send the message in WhatsApp to finish. If it didn’t open, ','أرسل الرسالة في واتساب لإكمال الطلب. إن لم يُفتح، ')+'<a target="_blank" rel="noopener">'+t('try again','حاول مرة أخرى')+'</a>'+t(' or call ',' أو اتصل على ')+'<a dir="ltr" href="tel:+971501122420">+971 50 11 22 420</a>.';
  confirmNote.querySelector('a').href=url;
  window.open(url,'_blank','noopener,noreferrer');
 };
 if(e.submitter?.value!=='send'){track('test_contact_click',{entry,channel:'whatsapp'});whatsapp();return}
 const buttons=all('#request button[type=submit]');
 buttons.forEach(b=>b.disabled=true);
 confirmNote.textContent=t('Sending…','جارٍ الإرسال…');
 try{
  const res=await fetch(form.dataset.api,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),body:JSON.stringify({
   name,company,phone,businessType:'Distributor (free order test)',city:'Not given',message:volume||undefined,
   page:location.host+location.pathname,lang:arabic?'ar':'en',website:form.elements.website.value})});
  if(res.status===429)confirmNote.textContent=t('Too many requests from here. Please try again in a few minutes, or use WhatsApp.','طلبات كثيرة من هذا الجهاز. حاول بعد دقائق أو استخدم واتساب.');
  else if(!res.ok)throw new Error(String(res.status));
  else{
   track('test_contact_click',{entry,channel:'form'});
   form.reset();
   confirmNote.textContent=t('Sent. Our Dubai team will contact you about the test.','تم الإرسال. سيتواصل معك فريقنا في دبي بخصوص الاختبار.');
  }
 }catch{
  track('test_contact_click',{entry,channel:'whatsapp_fallback'});
  whatsapp();
 }
 buttons.forEach(b=>b.disabled=false);
};
example();calculate();

// The hero animation: a path from the incoming order to the draft, and a pause button.
(() => {
  const scene = document.querySelector('.art');
  const toggle = scene.querySelector('.motion');
  const original = scene.querySelector('.in');
  const draft = scene.querySelector('.out');
  const path = scene.querySelector('#order-route');
  // Anchor the route to the two notifications, including when text resizes.
  function positionRoute() {
    const box = scene.getBoundingClientRect();
    const from = original.getBoundingClientRect();
    const to = draft.getBoundingClientRect();
    const w = box.width, h = box.height;
    const sx = from.left - box.left + from.height * .47;
    const sy = from.bottom - box.top - 5;
    const ex = to.left - box.left + to.height * .5;
    const ey = to.top - box.top + to.height * .5;
    const elbow = Math.max(h * .76, ey);
    path.setAttribute('d', [
      'M',sx,sy,
      'C',sx,sy+h*.075,w*.015,sy+h*.02,w*.015,sy+h*.14,
      'L',w*.015,h*.665,
      'Q',w*.015,h*.712,w*.062,h*.74,
      'L',w*.33,elbow-h*.016,
      'Q',w*.36,elbow,w*.4,elbow,
      'L',ex,ey
    ].join(' '));
  }
  const resize = new ResizeObserver(positionRoute);
  [scene,original,draft].forEach(el => resize.observe(el));
  positionRoute();
  const watch = new IntersectionObserver(([visible])=>{
    scene.classList.toggle('offscreen',!visible.isIntersecting);
  });
  watch.observe(scene);
  function label(){
    const paused=scene.classList.contains('paused');
    const text=paused?t('Play order animation','تشغيل حركة معالجة الطلب'):t('Pause order animation','إيقاف حركة معالجة الطلب مؤقتاً');
    toggle.setAttribute('aria-label',text);
    toggle.title=text;
  }
  toggle.addEventListener('click',()=>{scene.classList.toggle('paused');label()});
  // Each loop of the animation shows an order from another trade. The swap happens as a loop starts, while
  // the finished draft from the loop before is still on show.
  const orders=JSON.parse(scene.dataset.orders||'[]'),parts=scene.querySelectorAll('.order-part');
  const matches=['.milk small','.juice small'].map(s=>scene.querySelector('.phases '+s));
  let turn=0;
  if(orders.length>1&&parts.length===2)scene.querySelector('.phases .ready').addEventListener('animationiteration',()=>{
    const o=orders[turn=(turn+1)%orders.length];
    parts[0].textContent=o[0];parts[1].textContent=o[1];matches[0].textContent=o[2];matches[1].textContent=o[3];
  });
  label();
})();
