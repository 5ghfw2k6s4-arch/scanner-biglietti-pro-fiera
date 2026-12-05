const DB_KEY='sbp_contacts_v2', QUEUE_KEY='sbp_queue_v2';
let photoFile=null, photoData='', mode='single', worker=null, currentTab='scan';
const $=id=>document.getElementById(id);
const read=(k,def=[])=>{try{return JSON.parse(localStorage.getItem(k)||JSON.stringify(def))}catch{return def}};
const write=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
let contacts=read(DB_KEY), queue=read(QUEUE_KEY);

function setTab(tab){
 currentTab=tab;
 document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id===tab));
}
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>setTab(b.dataset.tab)));
$('singleMode').onclick=()=>setMode('single'); $('batchMode').onclick=()=>setMode('batch');
function setMode(m){mode=m;$('singleMode').classList.toggle('selected',m==='single');$('batchMode').classList.toggle('selected',m==='batch');$('captureTitle').textContent=m==='single'?'Fotografa un biglietto':'Aggiungi il prossimo biglietto';}
$('pickButton').onclick=()=>$('cameraInput').click();
$('cameraInput').addEventListener('change',e=>{
 const f=e.target.files?.[0]; if(!f)return;
 photoFile=f; const r=new FileReader();r.onload=()=>{photoData=r.result;$('preview').src=photoData;$('previewWrap').classList.remove('hidden');$('startOcr').disabled=false;$('ocrStatus').textContent='Foto pronta. Premi “Leggi il biglietto”.'};r.readAsDataURL(f);
});
$('removePhoto').onclick=()=>{photoFile=null;photoData='';$('cameraInput').value='';$('previewWrap').classList.add('hidden');$('startOcr').disabled=true;};
function parseText(text){
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const email=(text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)||[])[0]||'';
 const phone=(text.match(/(?:\+?\d[\d\s()./-]{6,}\d)/)||[])[0]?.replace(/\s+/g,' ').trim()||'';
 const vat=(text.match(/\b(?:IT\s?)?\d{11}\b/i)||[])[0]||'';
 const website=(text.match(/(?:https?:\/\/|www\.)[^\s,;]+/i)||[])[0]||'';
 let company='',person='';
 const nonContact=lines.filter(l=>!l.includes('@')&&!/https?:|www\./i.test(l)&&!/(tel|fax|mobile|cell|p\.iva|vat|www)/i.test(l)&&!/\d{6,}/.test(l));
 if(nonContact.length)company=nonContact[0].slice(0,100);
 if(nonContact.length>1)person=nonContact[1].slice(0,80);
 return {company,person,email,phone,vat,website:website?(/^https?:/i.test(website)?website:'https://'+website):'',address:'',role:'',revenue:'',priority:'3',notes:'',rawText:text};
}
async function runOCR(){
 if(!photoData)return;
 if(!window.Tesseract){$('ocrStatus').textContent='Motore OCR non disponibile. Connettiti a Internet e ricarica la pagina.';return;}
 $('startOcr').disabled=true;$('ocrStatus').textContent='Preparazione OCR… alla prima esecuzione serve Internet per scaricare motore e lingue.';
 try{
  if(!worker){
   worker=await Tesseract.createWorker('ita+eng',1,{logger:m=>{if(m.status)$('ocrStatus').textContent=m.status+(m.progress!=null?' '+Math.round(m.progress*100)+'%':'');}});
  }
  $('ocrStatus').textContent='Lettura del biglietto…';
  const result=await worker.recognize(photoData);
  const fields=parseText(result.data.text||'');
  fields.photo=photoData;fields.createdAt=new Date().toISOString();
  if(mode==='single'){openForm(fields);}
  else{queue.unshift({...fields,id:crypto.randomUUID()});write(QUEUE_KEY,queue);render();$('ocrStatus').textContent='Biglietto aggiunto alla coda. Puoi fotografare il successivo.';resetPhoto();}
 }catch(err){console.error(err);$('ocrStatus').textContent='Errore OCR: '+(err.message||'verifica la connessione e riprova.');}
 finally{$('startOcr').disabled=!photoData;}
}
$('startOcr').onclick=runOCR;
function resetPhoto(){photoFile=null;photoData='';$('cameraInput').value='';$('previewWrap').classList.add('hidden');$('startOcr').disabled=true;}
const fields=['company','person','role','email','phone','vat','website','address','revenue','priority','notes','rawText'];
function openForm(data={},id=''){
 $('contactId').value=id;
 $('formTitle').textContent=id?'Modifica contatto':'Verifica i dati';
 fields.forEach(k=>$(k).value=data[k]??'');
 if(data.photo){$('formPhoto').src=data.photo;$('formPhotoWrap').classList.remove('hidden')}else $('formPhotoWrap').classList.add('hidden');
 $('contactDialog').showModal();window.formPhoto=data.photo||'';
}
$('closeDialog').onclick=()=> $('contactDialog').close();$('cancelForm').onclick=()=> $('contactDialog').close();
$('contactForm').addEventListener('submit',e=>{
 e.preventDefault();
 const id=$('contactId').value||crypto.randomUUID();
 const old=contacts.find(c=>c.id===id)||{};
 const c={...old,id,photo:window.formPhoto||old.photo||'',createdAt:old.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
 fields.forEach(k=>c[k]=$(k).value.trim());
 contacts=contacts.filter(x=>x.id!==id);contacts.unshift(c);write(DB_KEY,contacts);
 if(window.queueEditId){queue=queue.filter(x=>x.id!==window.queueEditId);write(QUEUE_KEY,queue);window.queueEditId=null;}
 $('contactDialog').close();render();setTab('archive');resetPhoto();
});
function render(){
 $('queueCount').textContent=queue.length;$('archiveCount').textContent=contacts.length;
 $('queueList').innerHTML='';$('archiveList').innerHTML='';
 $('queueEmpty').classList.toggle('hidden',queue.length>0);$('archiveEmpty').classList.toggle('hidden',contacts.length>0);
 queue.forEach(c=>$('queueList').append(card(c,true)));
 const q=$('searchBox').value?.toLowerCase()||'';
 contacts.filter(c=>[c.company,c.person,c.email,c.phone,c.vat].join(' ').toLowerCase().includes(q)).forEach(c=>$('archiveList').append(card(c,false)));
}
function card(c,isQueue){
 const el=document.createElement('article');el.className='contactCard';
 if(c.photo){const im=document.createElement('img');im.src=c.photo;im.alt='';el.append(im)}
 const body=document.createElement('div');body.className='cardBody';
 const title=document.createElement('b');title.textContent=c.company||c.person||'Contatto senza nome';body.append(title);
 const sub=document.createElement('small');sub.textContent=[c.person,c.email,c.phone].filter(Boolean).join(' · ')||'Dati da completare';body.append(sub);
 const actions=document.createElement('div');actions.className='cardActions';
 const edit=document.createElement('button');edit.className='mini';edit.textContent=isQueue?'Verifica':'Modifica';edit.onclick=()=>{if(isQueue)window.queueEditId=c.id;openForm(c,isQueue?'':c.id);};actions.append(edit);
 if(!isQueue){const del=document.createElement('button');del.className='mini';del.textContent='Elimina';del.onclick=()=>{if(confirm('Eliminare questo contatto?')){contacts=contacts.filter(x=>x.id!==c.id);write(DB_KEY,contacts);render();}};actions.append(del);}
 el.append(body,actions);return el;
}
$('searchBox').addEventListener('input',render);
$('exportJson').onclick=()=>download('scanner-biglietti-backup.json',JSON.stringify({version:2,exportedAt:new Date().toISOString(),contacts},null,2),'application/json');
$('exportCsv').onclick=()=>{
 const cols=['company','person','role','email','phone','vat','website','address','revenue','priority','notes','createdAt'];
 const esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const csv=[cols.join(';'),...contacts.map(c=>cols.map(k=>esc(c[k])).join(';'))].join('\r\n');
 download('scanner-biglietti-contatti.csv','\ufeff'+csv,'text/csv;charset=utf-8');
};
$('importJson').onchange=async e=>{
 const f=e.target.files?.[0];if(!f)return;
 try{const data=JSON.parse(await f.text());const incoming=Array.isArray(data)?data:data.contacts;
  if(!Array.isArray(incoming))throw new Error('Formato JSON non riconosciuto');
  let added=0;incoming.forEach(c=>{const key=(c.vat||c.email||c.phone||'').toLowerCase();const exists=contacts.some(x=>x.id===c.id||(key&&[x.vat,x.email,x.phone].some(v=>(v||'').toLowerCase()===key)));if(!exists){contacts.push({...c,id:c.id||crypto.randomUUID()});added++;}});
  write(DB_KEY,contacts);render();alert('Importazione completata. Nuovi contatti: '+added);
 }catch(err){alert('Impossibile importare: '+err.message);}e.target.value='';
};
function download(name,data,type){const a=document.createElement('a');const u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;a.click();URL.revokeObjectURL(u);}
render();
if('serviceWorker' in navigator && location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(console.warn);
