// A campaign landing page: the menu, the contact clicks and the request dialog. The page is built once per
// language, so the language comes from <html lang> and the wording from the form's data-copy.
'use strict';
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const arabic=document.documentElement.lang==='ar';
const track=(event,detail={})=>{(window.dataLayer=window.dataLayer||[]).push({event,language:arabic?'ar':'en',...detail})};

const menu=open=>{$('#hamburger').setAttribute('aria-expanded',open);$('#nav').classList.toggle('open',open);$('#hamburger use').setAttribute('href',open?'#close':'#menu')};
$('#hamburger').onclick=()=>menu(!$('#nav').classList.contains('open'));
document.addEventListener('click',e=>{if(!e.target.closest('#hamburger'))menu(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape')menu(false)});
all('[data-contact]').forEach(a=>a.addEventListener('click',()=>track('contact_click',{channel:a.dataset.contact})));

// The request dialog. "Continue on WhatsApp" writes the message for the visitor to send from their own app.
// "Send without WhatsApp" posts it to the app, which forwards it to the team by email and stores nothing; if
// that fails the visitor is handed the WhatsApp message instead, so the request is not lost.
const form=$('#request'),dialog=$('#lead'),note=$('#confirm'),waiting=note.textContent,copy=JSON.parse(form.dataset.copy);
let entry='';
all('[data-lead]').forEach(btn=>btn.onclick=()=>{entry=btn.dataset.lead;note.textContent=waiting;dialog.showModal();track('demo_form_open',{entry})});
$('#closeDialog').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
form.onsubmit=async e=>{
 e.preventDefault();
 const name=form.elements.contact.value.trim(),company=form.elements.company.value.trim(),phone=form.elements.phone.value.trim();
 const msg=copy.intro.replace('{name}',name).replace('{company}',company);
 const url='https://wa.me/971501122420?text='+encodeURIComponent(msg);
 const whatsapp=()=>{
  note.textContent=copy.sendWa+' ';
  const again=document.createElement('a');again.target='_blank';again.rel='noopener';again.href=url;again.textContent=copy.retry;
  const call=document.createElement('a');call.dir='ltr';call.href='tel:+971501122420';call.textContent='+971 50 11 22 420';
  note.append(again,' '+copy.orCall+' ',call,'.');
  window.open(url,'_blank','noopener,noreferrer');
 };
 if(e.submitter?.value!=='send'){track('demo_contact_click',{entry,channel:'whatsapp'});whatsapp();return}
 const buttons=all('#request button[type=submit]');
 buttons.forEach(b=>b.disabled=true);
 note.textContent=copy.sending;
 try{
  const res=await fetch(form.dataset.api,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(10000),body:JSON.stringify({
   name,company,phone,businessType:copy.product+' (demo request)',city:'Not given',
   page:location.host+location.pathname,lang:arabic?'ar':'en',website:form.elements.website.value})});
  if(res.status===429)note.textContent=copy.busy;
  else if(!res.ok)throw new Error(String(res.status));
  else{track('demo_contact_click',{entry,channel:'form'});form.reset();note.textContent=copy.sent}
 }catch{
  track('demo_contact_click',{entry,channel:'whatsapp_fallback'});
  whatsapp();
 }
 buttons.forEach(b=>b.disabled=false);
};
