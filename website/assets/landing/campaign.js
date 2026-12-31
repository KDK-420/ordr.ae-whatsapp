// A campaign landing page: the contact clicks, the jumps to the request form and the form itself. The page is
// built once per language, so the language comes from <html lang> and the wording from each form's data-copy.
'use strict';
const all=(s,root=document)=>[...root.querySelectorAll(s)];
const arabic=document.documentElement.lang==='ar';
const track=(event,detail={})=>{const data={language:arabic?'ar':'en',...detail};if(typeof window.gtag==='function')window.gtag('event',event,data);else(window.dataLayer=window.dataLayer||[]).push({event,...data})};

all('[data-contact]').forEach(a=>a.addEventListener('click',()=>track('contact_click',{channel:a.dataset.contact})));

// "Book a free demo" anywhere on the page goes to the form on the first screen and puts the cursor in it.
all('[data-jump]').forEach(a=>a.addEventListener('click',e=>{
 e.preventDefault();
 track('demo_form_open',{entry:a.dataset.jump});
 const card=document.getElementById('demo'),first=card.querySelector('input:not([tabindex="-1"])');
 card.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'center'});
 if(first)first.focus({preventScroll:true});
}));

// The bar at the bottom of a phone screen steps aside while a form is being filled in or is on screen.
const dock=document.querySelector('.c-dock');
if(dock){
 const seen=new Set(),sync=()=>dock.classList.toggle('away',seen.size>0||!!document.activeElement?.closest('.c-form'));
 const watch=new IntersectionObserver(list=>{list.forEach(x=>x.isIntersecting?seen.add(x.target):seen.delete(x.target));sync()},{threshold:.35});
 all('.c-form').forEach(f=>watch.observe(f));
 document.addEventListener('focusin',sync);document.addEventListener('focusout',()=>setTimeout(sync));
}

// The request form, on the first screen and again at the end. The main button posts the request to the app,
// which forwards it to the team by email and stores nothing. "Continue on WhatsApp" writes the message for the
// visitor to send from their own app, and is also what happens if the post fails, so no request is lost.
all('.c-form').forEach(form=>{
 const note=form.querySelector('.c-note'),copy=JSON.parse(form.dataset.copy),entry=form.dataset.entry;
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const name=form.elements.contact.value.trim(),company=form.elements.company.value.trim(),phone=form.elements.phone.value.trim();
  const url='https://wa.me/971501122420?text='+encodeURIComponent(copy.intro.replace('{name}',name).replace('{company}',company));
  const whatsapp=()=>{
   note.textContent=copy.sendWa+' ';
   const again=document.createElement('a');again.target='_blank';again.rel='noopener';again.href=url;again.textContent=copy.retry;
   const call=document.createElement('a');call.dir='ltr';call.href='tel:+971501122420';call.textContent='+971 50 11 22 420';
   note.append(again,' '+copy.orCall+' ',call,'.');
   window.open(url,'_blank','noopener,noreferrer');
  };
  if(e.submitter?.value==='whatsapp'){track('demo_contact_click',{entry,channel:'whatsapp'});whatsapp();return}
  const buttons=all('button[type=submit]',form);
  buttons.forEach(b=>b.disabled=true);
  note.textContent=copy.sending;
  try{
   const res=await fetch(form.dataset.api,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),body:JSON.stringify({
    name,company,phone,businessType:copy.product+' (demo request)',city:'Not given',
    page:location.host+location.pathname,lang:arabic?'ar':'en',website:form.elements.website.value})});
   if(res.status===429)note.textContent=copy.busy;
   else if(!res.ok)throw new Error(String(res.status));
   else{
    track('demo_contact_click',{entry,channel:'form'});track('generate_lead',{entry,product:copy.product});
    form.querySelector('.c-fields').hidden=true;
    const done=form.querySelector('.c-done');done.hidden=false;done.setAttribute('tabindex','-1');done.focus({preventScroll:true});
   }
  }catch{
   track('demo_contact_click',{entry,channel:'whatsapp_fallback'});
   whatsapp();
  }
  buttons.forEach(b=>b.disabled=false);
 });
});
