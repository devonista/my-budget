/* My Budget — local-first application. No server or account integration. */
'use strict';
const LEGACY_KEY='revan-personal-budget-v1',KEY='revan-personal-budget-v2',MAX_CENTS=99999999999;
const $=id=>document.getElementById(id);
const cats={expense:['Ərzaq','Nəqliyyat','Ev və kommunal','Restoran və kafe','Alış-veriş','Sağlamlıq','Əyləncə','Təhsil','Kredit ödənişi','Digər xərc'],income:['Maaş','Əlavə gəlir','Hədiyyə','Başlanğıc qalıq','Digər gəlir']};
const categoryIcons={'Ərzaq':'🛒','Nəqliyyat':'🚌','Ev və kommunal':'💡','Restoran və kafe':'☕','Alış-veriş':'🛍️','Sağlamlıq':'🩺','Əyləncə':'🎬','Təhsil':'📚','Kredit ödənişi':'💳','Digər xərc':'🧾','Maaş':'💼','Əlavə gəlir':'💰','Hədiyyə':'🎁','Başlanğıc qalıq':'👛','Digər gəlir':'💵'};
const clone=o=>JSON.parse(JSON.stringify(o));
function defaults(){return {version:2,updatedAt:0,entries:[],settings:{mode:'calendar',payday:1,privacy:false,smallThreshold:1000},limits:[],goals:[],templates:[],recurring:[],achievements:[]}}
let state=defaults(),type='expense',editing=null,undoStack=[],db=null,saveQueue=Promise.resolve(),storageState={local:false,idb:false,saving:false,pending:0,last:0,warning:''},ready=false;
function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s.slice(0,4)==='0000')return false;const d=new Date(s+'T12:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s}
function validMonth(s){return typeof s==='string'&&validDate(s+'-01')}
function shiftMonth(m,delta){const [y,mo]=m.split('-').map(Number);const d=new Date(Date.UTC(y,mo-1+delta,1,12));return d.toISOString().slice(0,7)}
function monthDay(month,day){const [y,m]=month.split('-').map(Number);const last=new Date(Date.UTC(y,m,0,12)).getUTCDate();return month+'-'+String(Math.min(day,last)).padStart(2,'0')}
function daysBetween(a,b){return Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000)}
function addDays(a,n){return new Date(Date.parse(a+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)}
function periodBounds(month,settings=state.settings){const day=settings.mode==='salary'?settings.payday:1;return {start:monthDay(month,day),end:monthDay(shiftMonth(month,1),day),month,key:settings.mode+':'+month+(settings.mode==='salary'?':'+day:'')}}
function currentAnchor(settings=state.settings,now=today()){let m=now.slice(0,7);if(settings.mode==='salary'&&now<monthDay(m,settings.payday))m=shiftMonth(m,-1);return m}
function selectedBounds(){return periodBounds($('month').value)}
function periodEntries(entries,bounds){return entries.filter(e=>e.date>=bounds.start&&e.date<bounds.end).sort((a,b)=>a.date.localeCompare(b.date))}
function monthLabel(month){return ['Yanvar','Fevral','Mart','Aprel','May','İyun','İyul','Avqust','Sentyabr','Oktyabr','Noyabr','Dekabr'][Number(month.slice(5,7))-1]+' '+month.slice(0,4)}
function boundsLabel(b){return b.start.split('-').reverse().join('.')+' — '+addDays(b.end,-1).split('-').reverse().join('.')}
function parseAmount(s,allowZero=false){s=String(s).trim().replace(',','.');if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))return null;const [w,f='']=s.split('.');const n=Number(w)*100+Number(f.padEnd(2,'0'));return Number.isSafeInteger(n)&&n<=(MAX_CENTS)&&n>=(allowZero?0:1)?n:null}
function rawMoney(n){return new Intl.NumberFormat('az-AZ',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100)+' ₼'}
function money(n){return state.settings.privacy?'•••• ₼':rawMoney(n)}
function moneyInput(n){return (n/100).toFixed(2).replace('.',',')}
function uid(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function summarize(entries){return entries.reduce((r,e)=>(r[e.type]+=e.cents,r),{income:0,expense:0})}
function withRunningBalance(entries){let b=0;return entries.map(e=>({...e,balance:(b+=e.type==='income'?e.cents:-e.cents)}))}
function budgetHealth(i,e,has=true){return !has?{kind:'empty',label:''}:i>e?{kind:'profit',label:''}:i<e?{kind:'deficit',label:''}:{kind:'balanced',label:''}}
function text(tag,value='',cls){const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el}
function iconText(tag,label,icon,cls){const el=text(tag,label,cls),i=text('span',icon,'right-icon');i.setAttribute('aria-hidden','true');el.append(i);return el}
function button(label,icon,action,cls){const b=iconText('button',label,icon,cls);b.type='button';b.onclick=action;return b}
function empty(container,msg){container.append(text('p',msg,'empty'))}
function toast(msg,error=false){for(const id of ['globalStatus','workspaceStatus','status']){$(id).textContent=msg;$(id).classList.toggle('error',error)}}
function status(msg,error=false){$('status').textContent=msg;$('status').classList.toggle('error',error)}
function markAmount(el,n){el.textContent=money(n);el.classList.toggle('positive',n>0);el.classList.toggle('negative',n<0);el.dataset.sensitive='true'}
function validId(s){return typeof s==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(s)}
function cents(n,zero=false){return Number.isSafeInteger(n)&&n>=(zero?0:1)&&n<=MAX_CENTS}
function short(s,n=160){return typeof s==='string'&&s.length<=n}
function unique(a){return new Set(a.map(x=>x.id)).size===a.length}
function validEntry(e){return e&&validId(e.id)&&['income','expense'].includes(e.type)&&cents(e.cents)&&validDate(e.date)&&cats[e.type].includes(e.category)&&short(e.note)&&(e.recId===undefined||(e.type==='expense'&&validId(e.recId)&&validMonth(e.occurrence)))}
function normalizeData(raw){if(!raw||![1,2].includes(raw.version)||!Array.isArray(raw.entries)||raw.entries.length>20000||!raw.entries.every(validEntry)||!unique(raw.entries)||new Set(raw.entries.filter(e=>e.recId).map(e=>e.recId+'|'+e.occurrence)).size!==raw.entries.filter(e=>e.recId).length)throw Error('Əməliyyat məlumatları uyğun deyil.');const out=defaults();out.entries=raw.entries.map(e=>({id:e.id,type:e.type,cents:e.cents,date:e.date,category:e.category,note:e.note,...(e.recId?{recId:e.recId,occurrence:e.occurrence}:{})}));
 if(raw.version===1)return out;
 const st=raw.settings;if(!st||!['calendar','salary'].includes(st.mode)||!Number.isInteger(st.payday)||st.payday<1||st.payday>31||typeof st.privacy!=='boolean'||!cents(st.smallThreshold))throw Error('Ayarlar uyğun deyil.');out.settings={mode:st.mode,payday:st.payday,privacy:st.privacy,smallThreshold:st.smallThreshold};
 for(const key of ['limits','goals','templates','recurring','achievements'])if(!Array.isArray(raw[key]))throw Error('Yedəkdə '+key+' yoxdur.');
 if(raw.limits.length>2400||!raw.limits.every(l=>l&&validId(l.id)&&/^((calendar:\d{4}-\d{2})|(salary:\d{4}-\d{2}:([1-9]|[12]\d|3[01])))$/.test(l.period)&&validMonth(l.period.split(':')[1])&&cats.expense.includes(l.category)&&cents(l.cents))||!unique(raw.limits)||new Set(raw.limits.map(l=>l.period+'|'+l.category)).size!==raw.limits.length)throw Error('Limitlər uyğun deyil.');out.limits=raw.limits.map(l=>({id:l.id,period:l.period,category:l.category,cents:l.cents}));
 if(raw.goals.length>100||!raw.goals.every(g=>g&&validId(g.id)&&short(g.name,60)&&g.name.trim()&&cents(g.target)&&cents(g.saved,true))||!unique(raw.goals))throw Error('Hədəflər uyğun deyil.');out.goals=raw.goals.map(g=>({id:g.id,name:g.name,target:g.target,saved:g.saved}));
 if(raw.templates.length>100||!raw.templates.every(t=>t&&validId(t.id)&&short(t.label,60)&&t.label.trim()&&cats.expense.includes(t.category)&&cents(t.cents))||!unique(raw.templates))throw Error('Şablonlar uyğun deyil.');out.templates=raw.templates.map(t=>({id:t.id,label:t.label,category:t.category,cents:t.cents}));
 if(raw.recurring.length>100||!raw.recurring.every(r=>r&&validId(r.id)&&short(r.label,60)&&r.label.trim()&&cats.expense.includes(r.category)&&cents(r.cents)&&Number.isInteger(r.day)&&r.day>=1&&r.day<=31&&validMonth(r.startMonth))||!unique(raw.recurring))throw Error('Planlı ödənişlər uyğun deyil.');out.recurring=raw.recurring.map(r=>({id:r.id,label:r.label,category:r.category,cents:r.cents,day:r.day,startMonth:r.startMonth}));
 if(raw.achievements.length>5000||!raw.achievements.every(a=>a&&short(a.key,140)&&short(a.label,160)&&validDate(a.date)))throw Error('Nailiyyətlər uyğun deyil.');out.achievements=raw.achievements.map(a=>({key:a.key,label:a.label,date:a.date}));out.updatedAt=Number.isSafeInteger(raw.updatedAt)&&raw.updatedAt>=0?raw.updatedAt:0;return out}
function achievement(s,key,label){if(!s.achievements.some(a=>a.key===key))s.achievements.push({key,label,date:today()})}
function awardBadges(s){if(s.entries.length)achievement(s,'first-record','İlk maliyyə qeydim');for(const g of s.goals)if(g.saved>=g.target)achievement(s,'goal-'+g.id,'Yığım hədəfi tamamlandı: '+g.name);const byPeriod=new Map();for(const l of s.limits){if(!byPeriod.has(l.period))byPeriod.set(l.period,[]);byPeriod.get(l.period).push(l)}for(const [key,limits] of byPeriod){const parts=key.split(':'),b=periodBounds(parts[1],{mode:parts[0],payday:Number(parts[2])||1});if(b.end>today())continue;const es=periodEntries(s.entries,b).filter(e=>e.type==='expense');if(es.length&&limits.every(l=>es.filter(e=>e.category===l.category).reduce((n,e)=>n+e.cents,0)<=l.cents))achievement(s,'limits-'+key,monthLabel(parts[1])+': təyin edilmiş limitlər aşılmadı')}}
function updateStorageStatus(){const durable=storageState.idb||storageState.local;const base=storageState.saving?'Yaddaşa yazılır…':storageState.idb?(storageState.last?'IndexedDB yaddaşına yazıldı':'IndexedDB yaddaşı əlçatandır')+(storageState.local?' · ehtiyat brauzer nüsxəsi də var.':'.'):storageState.local?'Brauzerin lokal yaddaşında saxlanır.':'Daimi saxlama əlçatan deyil: məlumatlar yalnız bu sessiyada qala bilər. Yedək endir.';const msg=base+(storageState.warning?' '+storageState.warning:'');$('storageNote').textContent=msg;$('historyStorage').textContent=msg;$('storageState').textContent=msg;for(const id of ['storageNote','historyStorage','storageState']){$(id).classList.toggle('negative',!durable&&!storageState.saving);$(id).classList.toggle('error',Boolean(storageState.warning)&&!storageState.saving)}if(!durable&&!storageState.saving)toast('Qeydlər yaddaşa yazılmadı. Yedək endir.',true)}
function openDatabase(){return new Promise((resolve,reject)=>{if(!globalThis.indexedDB)return reject(Error('IndexedDB yoxdur'));let done=false;const t=setTimeout(()=>{done=true;reject(Error('IndexedDB cavab vermədi'))},2500);let req;try{req=indexedDB.open('revan-budget-local',1)}catch(e){clearTimeout(t);return reject(e)}req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('snapshots'))req.result.createObjectStore('snapshots')};req.onsuccess=()=>{if(done){req.result.close();return}done=true;clearTimeout(t);resolve(req.result)};req.onerror=req.onblocked=()=>{if(done)return;done=true;clearTimeout(t);reject(Error('IndexedDB açılmadı'))}})}
function dbRequest(mode,value){return new Promise((resolve,reject)=>{if(!db)return reject(Error('Yaddaş bağlıdır'));let tx,result;const timeout=setTimeout(()=>{try{tx?.abort()}catch(e){}reject(Error('Yaddaş vaxtı bitdi'))},3000);try{tx=db.transaction('snapshots',mode);const store=tx.objectStore('snapshots');const req=mode==='readonly'?store.get('current'):store.put(value,'current');req.onsuccess=()=>result=req.result;tx.oncomplete=()=>{clearTimeout(timeout);resolve(result)};tx.onerror=tx.onabort=()=>{clearTimeout(timeout);reject(Error('Yaddaş əməliyyatı alınmadı'))}}catch(e){clearTimeout(timeout);reject(e)}})}
function persist(){const snapshot=clone(state);let localWritten=false,idbWritten=false;storageState.pending++;storageState.saving=true;try{localStorage.setItem(KEY,JSON.stringify(snapshot));localWritten=true;storageState.local=true}catch(e){storageState.local=false}updateStorageStatus();saveQueue=saveQueue.catch(()=>{}).then(async()=>{if(db){try{await dbRequest('readwrite',snapshot);idbWritten=true;storageState.idb=true}catch(e){storageState.idb=false}}storageState.pending--;storageState.saving=storageState.pending>0;storageState.last=snapshot.updatedAt;updateStorageStatus();return localWritten||idbWritten});return saveQueue}
function commit(mutator,label,animateId=null){const before=clone(state),next=clone(state);try{mutator(next);awardBadges(next);next.updatedAt=Math.max(Date.now(),state.updatedAt+1);const safe=normalizeData(next);undoStack.push({state:before,label});if(undoStack.length>20)undoStack.shift();state=safe;persist();render(animateId);toast(label+' · '+(storageState.local||storageState.idb?'Saxlama yoxlanır.':'Yaddaş vəziyyətini yoxla.'));return true}catch(e){toast(e.message||'Dəyişiklik alınmadı.',true);return false}}
function undo(){const last=undoStack.pop();if(!last)return;state=last.state;state.updatedAt=Math.max(Date.now(),state.updatedAt+1);reset();persist();render();toast('Geri alındı: '+last.label)}
function occurrences(s,bounds){const results=[];let m=bounds.start.slice(0,7),last=addDays(bounds.end,-1).slice(0,7);for(let step=0;step<3&&m<=last;step++,m=shiftMonth(m,1))for(const r of s.recurring){if(m<r.startMonth)continue;const due=monthDay(m,r.day);if(due<bounds.start||due>=bounds.end)continue;const entry=s.entries.find(e=>e.recId===r.id&&e.occurrence===m);results.push({...r,due,occurrence:m,paid:!!entry,entryId:entry?.id})}return results.sort((a,b)=>a.due.localeCompare(b.due))}
function dailyBudget(s,b,now=today()){const current=b.start<=now&&now<b.end;if(!current)return {current:false};const es=periodEntries(s.entries,b).filter(e=>e.date<=now),sum=summarize(es);const reserve=occurrences(s,b).filter(o=>!o.paid).reduce((n,o)=>n+o.cents,0);const net=sum.income-sum.expense,available=net-reserve,days=daysBetween(now,b.end);return {current:true,net,reserve,available,days,daily:Math.floor(Math.max(0,available)/Math.max(1,days))}}
function limitUsage(s,b){const es=periodEntries(s.entries,b);return s.limits.filter(l=>l.period===b.key).map(l=>({...l,used:es.filter(e=>e.type==='expense'&&e.category===l.category).reduce((n,e)=>n+e.cents,0)}))}
function smallExpenses(entries,threshold){const map=new Map();for(const e of entries)if(e.type==='expense'&&e.cents<=threshold){const key=e.category+'|'+e.note.trim().toLocaleLowerCase('az');if(!map.has(key))map.set(key,{label:e.note||e.category,category:e.category,total:0,count:0});const g=map.get(key);g.total+=e.cents;g.count++}return [...map.values()].filter(g=>g.count>=3).sort((a,b)=>b.total-a.total)}
function populate(select,items){select.replaceChildren(...items.map(c=>new Option(c+' '+(categoryIcons[c]||''),c)))}
function chooseType(t){type=t;$('expenseType').parentElement.dataset.entryType=t;$('expenseType').setAttribute('aria-pressed',String(t==='expense'));$('incomeType').setAttribute('aria-pressed',String(t==='income'));populate($('category'),cats[t].filter(c=>c!=='Maaş'));renderEditorEntries()}
function reset(){editing=null;chooseType('expense');$('amount').value='';$('note').value='';setSilkSaveLabel('Əlavə et');$('editorTitle').textContent='Yeni əməliyyat';$('cancel').hidden=true}
function renderHistory(){const months=[...new Set(state.entries.map(e=>e.date.slice(0,7)))].sort().reverse();$('historyCount').textContent=months.length+' ay';$('historyCards').replaceChildren();const all=months.map(month=>{const es=state.entries.filter(e=>e.date.startsWith(month));const sum=summarize(es);return {month,...sum,balance:sum.income-sum.expense,credit:es.filter(e=>e.category==='Kredit ödənişi'&&e.type==='expense').reduce((n,e)=>n+e.cents,0),count:es.length}}),max=Math.max(1,...all.flatMap(r=>[r.income,r.expense]));if(!all.length)empty($('historyCards'),'Aylar üzrə hesabatlar qeydlər əlavə etdikdə yaranacaq.');for(const r of all){const card=text('article','','history-card');card.dataset.gleanId='history-'+r.month;card.dataset.budgetKind=budgetHealth(r.income,r.expense,true).kind;card.append(iconText('h3',monthLabel(r.month),'📅'));const values=text('div','','history-amounts');for(const [label,n] of [['Qalıq',r.balance],['Kredit · xərcə daxildir',r.credit]]){const box=text('div');box.append(text('div',label,'history-caption'),text('div',money(n),'history-value '+(label==='Qalıq'&&n>=0?'positive':'negative')));values.append(box)}card.append(values);for(const [label,n,kind] of [['Gəlir',r.income,'income'],['Xərc',r.expense,'expense']]){const line=text('div','','history-scale-label');line.append(text('span',label),text('span',money(n),kind==='income'?'positive':'negative'));card.append(line,bar(n,max,kind))}card.append(text('p',r.count+' əməliyyat · Təqvim ayı; maaş dövründən ayrıdır.','history-detail'),button('Bu ayın qeydlərini aç','📂',()=>{if(state.settings.mode!=='calendar'&&!confirm('Bu hesabat təqvim ayıdır. Təqvim rejiminə keçilsin?'))return;if(state.settings.mode!=='calendar')commit(s=>s.settings.mode='calendar','Təqvim rejimi seçildi');$('month').value=r.month;reset();render();openSection('overviewPanel');$('overviewPanel').scrollIntoView({block:'start'})},'history-open'));$('historyCards').append(card)}updateStorageStatus()}
function bar(value,max,kind){const track=text('div','','bar');track.setAttribute('aria-hidden','true');const fill=text('span','','history-fill-'+kind);fill.style.width=Math.min(100,Math.max(0,value/Math.max(max,1)*100))+'%';track.append(fill);return track}
function renderEditorEntries(list=null,animateId=null){
 const container=$('editorRecordsList');if(!container||!validMonth($('month').value))return;
 const bounds=selectedBounds(),kind=type==='income'?'income':'expense';
 const rows=(list||periodEntries(state.entries,bounds)).filter(entry=>entry.type===kind).slice().reverse();
 $('editorRecordsHeading').textContent=kind==='income'?'Bu dövrün gəlirləri':'Bu dövrün xərcləri';
 $('editorRecordsCount').textContent=rows.length+' qeyd';
 $('editorRecordsPeriod').textContent=boundsLabel(bounds)+' · Ən yeni tarix əvvəl göstərilir.';
 container.setAttribute('aria-label',kind==='income'?'Seçilmiş dövrün gəlirləri':'Seçilmiş dövrün xərcləri');
 container.replaceChildren();
 if(!rows.length){empty(container,kind==='income'?'Bu dövr üçün hələ gəlir qeydi yoxdur.':'Bu dövr üçün hələ xərc qeydi yoxdur.');return}
 for(const entry of rows){
  const row=text('article','','editor-record'+(entry.id===animateId?' editor-record-new':''));
  row.setAttribute('role','listitem');row.dataset.gleanId='editor-entry-'+entry.id;row.dataset.entryKind=entry.type;
  const details=text('div','','editor-record-details');
  details.append(iconText('p',entry.note||entry.category,categoryIcons[entry.category]||'','editor-record-title'),text('p',entry.date.split('-').reverse().join('.')+' · '+entry.category+(entry.recId?' · Planlı ödəniş':''),'editor-record-meta'));
  const amount=text('span',(state.settings.privacy?'':kind==='income'?'+':'−')+money(entry.cents),'editor-record-amount '+(kind==='income'?'positive':'negative'));
  amount.dataset.sensitive='true';row.append(details,amount);container.append(row);
 }
}
function renderEntries(list,animateId){$('count').textContent=list.length+' qeyd';$('entries').replaceChildren();if(!list.length)empty($('entries'),'Bu dövr üçün hələ qeyd yoxdur.');for(const e of withRunningBalance(list)){const row=text('article','','entry'+(animateId===e.id?' entry-enter':''));row.dataset.gleanId='entry-'+e.id;row.dataset.entryKind=e.type;const top=text('div','','entry-top'),left=text('div');left.append(iconText('div',e.note||e.category,categoryIcons[e.category],'entry-title'),text('div',e.date.split('-').reverse().join('.')+' · '+e.category+(e.recId?' · Planlı ödəniş':''),'entry-meta'));top.append(left,text('div',(state.settings.privacy?'':e.type==='income'?'+':'−')+money(e.cents),'entry-amount '+(e.type==='income'?'positive':'negative')));row.append(top,text('p','Bu qeyddən sonra qalıq: '+money(e.balance),'running'));const acts=text('div','','entry-actions');acts.append(button('Düzəlt','✏️',()=>editEntry(e.id)),button('Sil','🗑️',()=>{if(!confirm('Bu qeyd silinsin? Planlı ödənişlə bağlıdırsa, yenidən ödənilməmiş görünəcək.'))return;commit(s=>s.entries=s.entries.filter(x=>x.id!==e.id),'Qeyd silindi');if(editing===e.id)reset()}));row.append(acts);$('entries').append(row)}}
function renderCategories(list){const map=new Map();for(const e of list)if(e.type==='expense')map.set(e.category,(map.get(e.category)||0)+e.cents);const rows=[...map].sort((a,b)=>b[1]-a[1]),max=rows[0]?.[1]||1;$('categories').replaceChildren();if(!rows.length)empty($('categories'),'Xərclərin bölgüsü burada görünəcək.');for(const [cat,n] of rows){const row=text('div','','category-row');row.dataset.gleanId='category-'+cats.expense.indexOf(cat);const label=text('div','','bar-label');label.append(iconText('span',cat,categoryIcons[cat]),text('span',money(n),'negative'));row.append(label,bar(n,max,'expense'));$('categories').append(row)}}
function renderDaily(b){const d=dailyBudget(state,b);$('dailyDetails').replaceChildren();if(!d.current){$('dailyAmount').textContent='Cari dövrü seç';empty($('dailyDetails'),'Gündəlik büdcə və alış simulyatoru yalnız bugünün daxil olduğu hesabat dövrü üçün hesablanır.');$('simResult').textContent='Cari hesabat dövrünü aç.';return}markAmount($('dailyAmount'),d.daily);$('dailyDetails').append(text('p',d.days+' gün qalır · Bu gün daxildir.','muted'),text('p','Faktiki qalıq: '+money(d.net)+' · Ödənilməmiş planlara ayrılan: '+money(d.reserve),'note'),text('p',d.available<0?'Planları qarşılamaq üçün çatışmır: '+money(-d.available):'Planlardan sonra sərbəst məbləğ: '+money(d.available),d.available<0?'negative':'note'));renderSimulation()}
function renderSimulation(){const amount=parseAmount($('simAmount').value),d=dailyBudget(state,selectedBounds());if(!d.current){$('simResult').textContent='Cari hesabat dövrünü seç.';return}if(amount===null){$('simResult').textContent='Almaq istədiyin məhsulun məbləğini yaz. Heç bir qeyd dəyişməyəcək.';return}const left=d.available-amount;$('simResult').textContent=(left>=0?'Planlı ödənişlərə toxunmadan ala bilərsən. ':'Bu alış planlardan sonrakı sərbəst büdcəni aşır. ')+'Alışdan sonra: '+money(left)+' · Gündəlik büdcə: '+money(Math.floor(Math.max(0,left)/d.days));$('simResult').classList.toggle('negative',left<0)}
function renderTemplates(){const box=$('templateList');box.replaceChildren();if(!state.templates.length)empty(box,'Tez-tez etdiyin xərcləri məbləği ilə şablon kimi saxla.');for(const t of state.templates){const item=text('div','','mini-record');item.dataset.gleanId='template-'+t.id;item.append(button(t.label+' · '+money(t.cents),categoryIcons[t.category],()=>{const e={id:uid(),type:'expense',cents:t.cents,date:today(),category:t.category,note:t.label};$('month').value=currentAnchor();commit(s=>s.entries.push(e),'Sürətli xərc əlavə edildi',e.id)},'quick-template'),button('Sil','🗑️',()=>{if(confirm('Şablon silinsin? Əvvəlki xərclər silinmir.'))commit(s=>s.templates=s.templates.filter(x=>x.id!==t.id),'Şablon silindi')}));box.append(item)}}
function renderPlans(b){const box=$('planList');box.replaceChildren();const os=occurrences(state,b);if(!os.length)empty(box,'Bu dövr üçün planlı ödəniş yoxdur.');for(const o of os){const row=text('article','','feature-record');row.dataset.gleanId='plan-'+o.id+'-'+o.occurrence;row.append(iconText('strong',o.label,categoryIcons[o.category]),text('p',money(o.cents)+' · Son gün: '+o.due.split('-').reverse().join('.')+' · '+(o.paid?'Ödənilib':o.due<today()?'Gecikib · ödənilməyib':'Planlaşdırılıb'),o.paid?'note':'note'));if(!o.paid)row.append(button('Ödənildi kimi qeyd et','✅',()=>payOccurrence(o.id,o.occurrence)));box.append(row)}const defs=$('planDefinitions');defs.replaceChildren();for(const r of state.recurring){const row=text('div','','mini-record');row.append(text('span',r.label+' · hər ayın '+r.day+'-i · '+money(r.cents)),button('Planı sil','🗑️',()=>{if(confirm('Bu plan və gələcək təkrarları silinsin? Faktiki ödənişlər qalacaq.'))commit(s=>s.recurring=s.recurring.filter(x=>x.id!==r.id),'Təkrarlanan plan silindi')}));defs.append(row)}}
function payOccurrence(id,month){const r=state.recurring.find(x=>x.id===id);if(!r)return;if(state.entries.some(e=>e.recId===id&&e.occurrence===month)){toast('Bu ödəniş artıq qeydə alınıb.',true);return}const date=$('paymentDate').value;if(!validDate(date)||date>today()){toast('Ödəniş üçün bugünkü və ya keçmiş düzgün tarix seç.',true);return}const e={id:uid(),type:'expense',cents:r.cents,date,category:r.category,note:r.label,recId:id,occurrence:month};commit(s=>s.entries.push(e),'Ödəniş bir dəfə xərcə yazıldı',e.id)}
function renderLimits(b){const box=$('limitList');box.replaceChildren();const rows=limitUsage(state,b);if(!rows.length)empty(box,'Bu hesabat dövrünə kateqoriya limitləri əlavə et.');for(const l of rows){const row=text('article','','feature-record');row.dataset.gleanId='limit-'+l.id;const ratio=l.used/l.cents;row.append(iconText('strong',l.category,categoryIcons[l.category]),text('p',money(l.used)+' / '+money(l.cents)+' · '+(ratio>=1?(ratio>1?'Limit aşılıb':'Limitə çatdın'):ratio>=.8?'Limitə yaxınlaşırsan':'Limit daxilində'),ratio>=1?'negative':'note'),bar(l.used,l.cents,ratio>=1?'expense':'income'),button('Limiti sil','🗑️',()=>commit(s=>s.limits=s.limits.filter(x=>x.id!==l.id),'Limit silindi')));box.append(row)}}
function renderGoals(){const box=$('goalList');box.replaceChildren();if(!state.goals.length)empty(box,'İlk yığım hədəfini yarat.');for(const g of state.goals){const row=text('article','','feature-record');row.dataset.gleanId='goal-'+g.id;row.append(iconText('strong',g.name,'🎯'),text('p',money(g.saved)+' / '+money(g.target)+(g.saved>=g.target?' · Tamamlandı!':''),'note'),bar(g.saved,g.target,'income'));const input=text('input');input.type='text';input.inputMode='decimal';input.className='money-input';input.placeholder='Artır / azalt məbləği';input.setAttribute('aria-label',g.name+' üçün yığım dəyişikliyi');input.id='goalDelta-'+g.id;const actions=text('div','','entry-actions');const adjust=direction=>{const n=parseAmount(input.value);if(n===null){toast('Düzgün məbləğ yaz.',true);return}const value=g.saved+direction*n;if(value<0||value>MAX_CENTS){toast('Yığım qalığı mənfi və ya həddən böyük ola bilməz.',true);return}commit(s=>{s.goals.find(x=>x.id===g.id).saved=value},direction>0?'Virtual yığım artırıldı':'Virtual yığım azaldıldı')};actions.append(button('Artır','➕',()=>adjust(1)),button('Azalt','➖',()=>adjust(-1)),button('Sil','🗑️',()=>{if(confirm('Bu virtual hədəf silinsin? Faktiki pul köçürməsi baş vermir.'))commit(s=>s.goals=s.goals.filter(x=>x.id!==g.id),'Yığım hədəfi silindi')}));row.append(input,actions);box.append(row)}}
function renderInsights(b,list){const box=$('insightList');box.replaceChildren();const sum=summarize(list),expenseCats=new Map();for(const e of list)if(e.type==='expense')expenseCats.set(e.category,(expenseCats.get(e.category)||0)+e.cents);const top=[...expenseCats].sort((a,b)=>b[1]-a[1])[0];if(!list.length)empty(box,'Qeydlər əlavə etdikcə maliyyə hekayən burada görünəcək.');else{box.append(text('p','Bu dövrdə '+list.length+' qeyd var. Gəlir '+money(sum.income)+', xərc '+money(sum.expense)+', qalıq '+money(sum.income-sum.expense)+'.'));if(top)box.append(text('p','Ən çox xərc: '+top[0]+' · '+money(top[1])+'.'));const prev=periodBounds(shiftMonth(b.month,-1)),now=today();let cutoff=b.end,previousCutoff=prev.end;if(b.start<=now&&now<b.end){const elapsed=daysBetween(b.start,now)+1;cutoff=addDays(now,1);previousCutoff=[addDays(prev.start,elapsed),prev.end].sort()[0]}const a=summarize(list.filter(e=>e.date<cutoff)).expense,previous=periodEntries(state.entries,prev).filter(e=>e.date<previousCutoff);if(previous.length){const diff=a-summarize(previous).expense;box.append(text('p','Əvvəlki dövrün uyğun hissəsinə görə xərc '+(diff>0?money(diff)+' çoxdur.':diff<0?money(-diff)+' azdır.':'eyni səviyyədədir.')))}else box.append(text('p','Əvvəlki uyğun dövrdə müqayisə üçün qeyd yoxdur.','note'))}const small=$('smallList');small.replaceChildren();const groups=smallExpenses(list,state.settings.smallThreshold);if(!groups.length)empty(small,'Bu həddə ən az 3 dəfə təkrarlanan kiçik xərc tapılmadı.');for(const g of groups){const p=text('p',g.label+' · '+g.count+' dəfə · cəmi '+money(g.total));small.append(p)}const badges=$('badgeList');badges.replaceChildren();if(!state.achievements.length)empty(badges,'İlk qeyd və tamamlanan hədəflərlə nailiyyətlər yaranacaq.');for(const a of state.achievements.slice().reverse()){const item=text('p',a.label+' · '+a.date,'badge');item.dataset.gleanId='badge-'+a.key;badges.append(item)}}
function render(animateId=null){if(!validMonth($('month').value))$('month').value=currentAnchor();const b=selectedBounds(),list=periodEntries(state.entries,b),sum=summarize(list),net=sum.income-sum.expense,health=budgetHealth(sum.income,sum.expense,!!list.length);document.body.classList.toggle('privacy-on',state.settings.privacy);$('privacyToggle').setAttribute('aria-label',state.settings.privacy?'Məbləğləri göstər':'Məbləğləri gizlət');$('privacyToggle').setAttribute('aria-pressed',String(state.settings.privacy));$('undo').disabled=!undoStack.length;$('undoInfo').textContent='';$('monthlyHeading').textContent=(state.settings.mode==='salary'?'Maaş dövrü':'Təqvim ayı')+' · '+boundsLabel(b);$('overviewPanel').dataset.budgetKind=health.kind;$('budgetStatus').textContent=health.label;$('budgetStatus').className='budget-status'+(health.kind==='profit'?' is-profit':health.kind==='deficit'?' is-deficit':'');markAmount($('balance'),net);$('income').textContent=money(sum.income);$('expense').textContent=money(sum.expense);$('credit').textContent=money(list.filter(e=>e.type==='expense'&&e.category==='Kredit ödənişi').reduce((n,e)=>n+e.cents,0));$('balanceNote').textContent=!list.length?'Qazancını və xərclərini qeyd et.':net>0?'Gəlir xərclərdən '+money(net)+' çoxdur.':net<0?'Xərclər gəlirdən '+money(-net)+' çoxdur.':'Gəlir və xərc bərabərdir.';
 const salary=list.filter(e=>e.type==='income'&&e.category==='Maaş');$('salary').value=salary.length?moneyInput(salary.reduce((n,e)=>n+e.cents,0)):'';$('salaryDate').value=salary[0]?.date||(b.start<=today()?b.start:today());$('periodMode').value=state.settings.mode;$('payday').value=String(state.settings.payday);$('smallThreshold').value=moneyInput(state.settings.smallThreshold);
 renderEntries(list,animateId);renderEditorEntries(list,animateId);renderCategories(list);renderHistory();renderDaily(b);renderTemplates();renderPlans(b);renderLimits(b);renderGoals();renderInsights(b,list);$('currentPeriodNote').textContent=boundsLabel(b)+' · Limitlər bu dövrə aiddir. Yeni dövrə avtomatik daşınmır.'}
function editEntry(id){const e=state.entries.find(e=>e.id===id);if(!e)return;ensureInlineEditor();editing=id;chooseType(e.type);if(e.category==='Maaş')$('category').append(new Option('Maaş 💼','Maaş'));$('category').value=e.category;$('amount').value=moneyInput(e.cents);$('date').value=e.date;$('note').value=e.note;setSilkSaveLabel('Dəyişikliyi saxla');$('editorTitle').textContent='Əməliyyatı düzəlt';$('cancel').hidden=false;$('amount').scrollIntoView({block:'center'});$('amount').focus()}
function readAmount(id,zero=false){const n=parseAmount($(id).value,zero);if(n===null)throw Error('Düzgün məbləğ daxil et; ən çox 2 qəpik rəqəmi istifadə et.');return n}
function readLabel(id){const value=$(id).value.trim();if(!value||value.length>60)throw Error('1–60 işarəlik ad yaz.');return value}
function attempt(fn){try{fn()}catch(e){toast(e.message||'Düzgün məlumat daxil et.',true)}}

// Entry-button presentation only. The original financial click handler runs exactly once.
let silkSaveBusy=false,silkSaveFeedbackTimer=null;
function setSilkSaveLabel(label){const button=$('save');button.dataset.saveLabel=label;if(!silkSaveBusy)$('saveButtonLabel').textContent=label}
function setSilkSaveState(kind,label){const button=$('save');button.classList.remove('is-saving','is-saved','is-failed');if(kind)button.classList.add('is-'+kind);$('saveButtonLabel').textContent=label;button.setAttribute('aria-busy',String(kind==='saving'))}
function silkPaintFrame(){return new Promise(resolve=>{if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>resolve());else resolve()})}
function installSilkSaveButton(){const button=$('save'),originalHandler=button.onclick;button.onclick=async function(event){
 if(silkSaveBusy||button.disabled)return;
 silkSaveBusy=true;button.disabled=true;clearTimeout(silkSaveFeedbackTimer);silkSaveFeedbackTimer=null;
 setSilkSaveState('saving','Saxlanır…');
 try{
  // Give the pending appearance a paint, without a fake minimum saving delay.
  await silkPaintFrame();await silkPaintFrame();
  const previousQueue=saveQueue;
  originalHandler.call(button,event);
  const thisWrite=saveQueue;
  if(thisWrite===previousQueue){setSilkSaveState('',button.dataset.saveLabel||'Əlavə et');return}
  const written=await thisWrite;
  if(written!==true){setSilkSaveState('failed','Saxlanmadı');toast('Qeyd yaddaşa yazılmadı. Məlumat bu sessiyada qala bilər; yedək endir.',true);return}
  setSilkSaveState('saved','Saxlanıldı');
  silkSaveFeedbackTimer=setTimeout(()=>{if(!silkSaveBusy)setSilkSaveState('',button.dataset.saveLabel||'Əlavə et')},900);
 }catch(error){setSilkSaveState('failed','Saxlanmadı');toast(error?.message||'Qeyd yaddaşa yazılmadı.',true)}
 finally{silkSaveBusy=false;button.disabled=false;button.setAttribute('aria-busy','false')}
};}

function bind(){for(const id of ['planCategory','templateCategory','limitCategory'])populate($(id),cats.expense);$('expenseType').onclick=()=>chooseType('expense');$('incomeType').onclick=()=>chooseType('income');$('cancel').onclick=reset;$('undo').onclick=undo;
 $('save').onclick=()=>attempt(()=>{const amount=readAmount('amount'),date=$('date').value;if(!validDate(date)||date>today())throw Error('Faktiki qeyd üçün bu gün və ya keçmiş tarix seç. Gələcək ödənişi “Planlı ödənişlər”ə əlavə et.');const old=state.entries.find(x=>x.id===editing);const e={id:editing||uid(),type,cents:amount,date,category:$('category').value,note:$('note').value.trim(),...(old?.recId?{recId:old.recId,occurrence:old.occurrence}:{})};const wasNew=!editing;let anchor=date.slice(0,7);if(state.settings.mode==='salary'&&date<monthDay(anchor,state.settings.payday))anchor=shiftMonth(anchor,-1);$('month').value=anchor;const ok=commit(s=>{if(editing)s.entries=s.entries.map(x=>x.id===editing?e:x);else s.entries.push(e)},wasNew?'Qeyd əlavə edildi':'Qeyd yeniləndi',wasNew?e.id:null);if(ok)reset()});
 $('saveSalary').onclick=()=>attempt(()=>{const n=readAmount('salary',true),b=selectedBounds(),date=$('salaryDate').value;if(!validDate(date)||date>today()||date<b.start||date>=b.end)throw Error('Qazanc tarixi seçilmiş dövrdə, bu gün və ya keçmişdə olmalıdır.');if(n===0&&!confirm('Bu dövrün maaş qeydləri silinsin?'))return;const id=uid();commit(s=>{s.entries=s.entries.filter(e=>!(e.type==='income'&&e.category==='Maaş'&&e.date>=b.start&&e.date<b.end));if(n)s.entries.push({id,type:'income',cents:n,date,category:'Maaş',note:'Aylıq qazancım'})},'Dövrün qazancı yeniləndi',n?id:null)});
 $('month').onchange=()=>{if(!validMonth($('month').value))$('month').value=currentAnchor();reset();const b=selectedBounds();$('date').value=b.start<=today()&&today()<b.end?today():b.start;render()};$('currentPeriod').onclick=()=>{$('month').value=currentAnchor();$('month').onchange()};
 for(const [id,cat] of [['quickCredit','Kredit ödənişi'],['quickUtilities','Ev və kommunal'],['quickGroceries','Ərzaq']])$(id).onclick=()=>{reset();$('category').value=cat;$('amount').focus()};
 $('saveSettings').onclick=()=>attempt(()=>{const day=Number($('payday').value),mode=$('periodMode').value;if(!Number.isInteger(day)||day<1||day>31)throw Error('Maaş günü 1–31 olmalıdır.');const settings={...state.settings,mode,payday:day};$('month').value=currentAnchor(settings);commit(s=>s.settings=settings,'Hesabat dövrü dəyişdi')});
 $('privacyToggle').onclick=()=>commit(s=>s.settings.privacy=!s.settings.privacy,'Məxfilik görünüşü dəyişdi');$('simAmount').oninput=renderSimulation;
 $('addTemplate').onclick=()=>attempt(()=>{const t={id:uid(),label:readLabel('templateLabel'),category:$('templateCategory').value,cents:readAmount('templateAmount')};if(commit(s=>s.templates.push(t),'Sürətli xərc şablonu yaradıldı')){$('templateLabel').value='';$('templateAmount').value=''}});
 $('addPlan').onclick=()=>attempt(()=>{const day=Number($('planDay').value),month=$('planStart').value;if(!Number.isInteger(day)||day<1||day>31||!validMonth(month))throw Error('Ödəniş günü 1–31 və başlanğıc ayı düzgün olmalıdır.');const r={id:uid(),label:readLabel('planLabel'),category:$('planCategory').value,cents:readAmount('planAmount'),day,startMonth:month};if(commit(s=>s.recurring.push(r),'Plan yaradıldı; faktiki xərc hələ yazılmayıb')){$('planLabel').value='';$('planAmount').value=''}});
 $('saveLimit').onclick=()=>attempt(()=>{const b=selectedBounds(),category=$('limitCategory').value,n=readAmount('limitAmount');commit(s=>{s.limits=s.limits.filter(l=>!(l.period===b.key&&l.category===category));s.limits.push({id:uid(),period:b.key,category,cents:n})},'Kateqoriya limiti saxlanıldı')});
 $('addGoal').onclick=()=>attempt(()=>{const g={id:uid(),name:readLabel('goalName'),target:readAmount('goalTarget'),saved:readAmount('goalSaved',true)};if(commit(s=>s.goals.push(g),'Virtual yığım hədəfi yaradıldı')){$('goalName').value='';$('goalTarget').value='';$('goalSaved').value='0'}});
 $('saveSmallThreshold').onclick=()=>attempt(()=>{const n=readAmount('smallThreshold');commit(s=>s.settings.smallThreshold=n,'Kiçik xərc həddi saxlanıldı')});
 $('export').onclick=exportEncrypted;$('exportPlain').onclick=()=>{if(confirm('Bu fayl ŞİFRƏLƏNMİR. Bütün gəlir, xərc, plan və hədəflərin açıq mətnlə saxlanacaq. Yalnız təhlükəsiz yerdə saxla. Yenə də endirilsin?')){downloadJSON(clone(state),'my-budget-SIFRESIZ-'+today()+'.json');toast('Şifrəsiz yedəyin endirilməsi başladıldı. Faylı təhlükəsiz saxla.')}};$('import').onclick=()=>$('importFile').click();$('importFile').onchange=importBackup;$('requestPersistence').onclick=requestPersistence;
 for(const el of document.querySelectorAll('input'))if(el.type!=='file')el.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault()});
}
function bytes64(bytes){let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out)}
function unbase64(s,max){if(typeof s!=='string'||s.length>max*1.4+8||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))throw Error('Yedək kodlaşdırması uyğun deyil.');const raw=atob(s);if(raw.length>max)throw Error('Yedək həddən böyükdür.');return Uint8Array.from(raw,c=>c.charCodeAt(0))}
function cryptoReady(){return !!globalThis.crypto?.subtle&&!!globalThis.crypto?.getRandomValues}
async function deriveKey(password,salt,iterations){const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encryptState(data,password){if(!cryptoReady())throw Error('Bu mühitdə təhlükəsiz şifrələmə əlçatan deyil. Təhlükəsiz brauzerdə və ya APK inteqrasiyasında açılmalıdır.');const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),iterations=310000,key=await deriveKey(password,salt,iterations);const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify(data)));return {kind:'budget-encrypted-backup',version:1,kdf:'PBKDF2-SHA-256',cipher:'AES-256-GCM',iterations,salt:bytes64(salt),iv:bytes64(iv),ciphertext:bytes64(new Uint8Array(cipher))}}
async function decryptState(wrapper,password){if(!cryptoReady())throw Error('Bu mühit şifrəli yedəyi aça bilmir.');if(wrapper.version!==1||wrapper.kdf!=='PBKDF2-SHA-256'||wrapper.cipher!=='AES-256-GCM'||!Number.isInteger(wrapper.iterations)||wrapper.iterations<100000||wrapper.iterations>1000000)throw Error('Şifrələmə formatı uyğun deyil.');const salt=unbase64(wrapper.salt,16),iv=unbase64(wrapper.iv,12);if(salt.length!==16||iv.length!==12)throw Error('Yedək açarı uyğun deyil.');const key=await deriveKey(password,salt,wrapper.iterations);try{const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,unbase64(wrapper.ciphertext,20000000));return normalizeData(JSON.parse(new TextDecoder().decode(plain)))}catch(e){throw Error('Şifrə səhvdir və ya yedək faylı dəyişdirilib/zədələnib.')}}
function downloadJSON(data,filename){const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
let backupBusy=false;
async function exportEncrypted(){if(backupBusy)return;backupBusy=true;$('export').disabled=true;try{const password=$('backupPassword').value;if(password.length<10)throw Error('Yedək şifrəsi ən az 10 işarə olmalıdır.');if(password!==$('backupConfirm').value)throw Error('Şifrələr eyni deyil.');const snapshot=clone(state);const encrypted=await encryptState(snapshot,password);downloadJSON(encrypted,'my-budget-sifreli-'+today()+'.json');$('backupPassword').value='';$('backupConfirm').value='';toast('Şifrəli yedəyin endirilməsi başladıldı. Faylın saxlandığını yoxla; şifrə bərpa edilmir.')}catch(e){toast(e.message,true)}finally{backupBusy=false;$('export').disabled=false}}
async function importBackup(event){const file=event.target.files[0];if(!file)return;try{if(file.size>20000000)throw Error('Yedək 20 MB-dan böyük ola bilməz.');const raw=JSON.parse(await file.text());let incoming;if(raw.kind==='budget-encrypted-backup'){const password=$('backupPassword').value;if(!password)throw Error('Əvvəl yedəyin şifrəsini yaz, sonra faylı yenidən seç.');incoming=await decryptState(raw,password)}else incoming=normalizeData(raw);if(!confirm('Yedəkdə '+incoming.entries.length+' qeyd var. Cari məlumatlar (hədəflər və planlar daxil) əvəz olunacaq. Əvvəl indiki yedəyi endirməyin tövsiyə olunur. Davam edilsin?'))return;const before=clone(state);incoming.updatedAt=Math.max(Date.now(),state.updatedAt+1);state=incoming;undoStack.push({state:before,label:'Yedək bərpa edildi'});if(undoStack.length>20)undoStack.shift();$('month').value=currentAnchor();reset();persist();render();$('backupPassword').value='';$('backupConfirm').value='';toast('Yedək bərpa edildi. Yaddaş vəziyyətini yoxla.')}catch(e){toast(e instanceof SyntaxError?'JSON faylı oxunmur.':e.message,true)}finally{event.target.value=''}}
async function requestPersistence(){try{if(!navigator.storage?.persist)throw Error('Bu mühit daimi saxlama icazəsini dəstəkləmir.');const granted=await navigator.storage.persist();toast(granted?'Brauzer yaddaşı avtomatik təmizləmədən qorumağa razılıq verdi. Əl ilə silinməyə qarşı yedək yenə lazımdır.':'Brauzer daimi saxlama icazəsi vermədi; müntəzəm yedək endir.')}catch(e){toast(e.message,true)}}
async function boot(){const candidates=[];let invalid=false;try{const raw=localStorage.getItem(KEY);if(raw)candidates.push(normalizeData(JSON.parse(raw)));const probe=KEY+'-probe';localStorage.setItem(probe,'1');localStorage.removeItem(probe);storageState.local=true}catch(e){storageState.local=false;invalid=true}
 try{db=await openDatabase();db.onversionchange=()=>{db.close();db=null;storageState.idb=false;updateStorageStatus()};const existing=await dbRequest('readonly');if(existing)candidates.push(normalizeData(existing));storageState.idb=true}catch(e){if(db){db.close();db=null}}
 if(candidates.length)state=candidates.sort((a,b)=>b.updatedAt-a.updatedAt)[0];else try{const legacy=localStorage.getItem(LEGACY_KEY);if(legacy){state=normalizeData(JSON.parse(legacy));storageState.warning='Əvvəlki versiyanın qeydləri qorunaraq köçürüldü.'}}catch(e){invalid=true}
 if(invalid)storageState.warning+=' Bəzi yaddaş məlumatları oxunmadı; köhnə yaddaş silinmədi.';
 awardBadges(state);$('month').value=currentAnchor();$('date').value=today();$('paymentDate').value=today();$('planStart').value=today().slice(0,7);$('planDay').value='1';$('goalSaved').value='0';chooseType('expense');ready=true;$('appMain').inert=false;$('bootStatus').hidden=true;render();if(state.entries.length||candidates.length){state.updatedAt=Math.max(Date.now(),state.updatedAt+1);persist()}if(!cryptoReady())$('backupAvailability').textContent='Bu brauzerdə təhlükəsiz şifrələmə əlçatan deyil. Şifrəli yedək üçün Web Crypto dəstəkli təhlükəsiz brauzer konteksti lazımdır.'}
bind();installSilkSaveButton();$('appMain').inert=true;

let lastCalendarDate=today();
function refreshForNewDate(){if(!ready)return;const now=today();if(now===lastCalendarDate)return;lastCalendarDate=now;awardBadges(state);state.updatedAt=Math.max(Date.now(),state.updatedAt+1);persist();render()}
if(document.addEventListener)document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshForNewDate()});
if(typeof setInterval==='function')setInterval(refreshForNewDate,60000);

$('printReport').onclick=()=>window.print();
function prepareChartsForPrint(){document.querySelectorAll('[_echarts_instance_]').forEach(function(el){if(!window.echarts)return;const chart=echarts.getInstanceByDom(el);if(!chart)return;const img=new Image();img.src=chart.getDataURL({type:'png',pixelRatio:2});img.className='print-chart-img';img.style.cssText='width:100%;height:100%;object-fit:contain;position:absolute;top:0;left:0;z-index:10;';el.dataset.prevPosition=el.style.position;el.style.position='relative';el.appendChild(img)})}
function cleanUpAfterPrint(){document.querySelectorAll('[_echarts_instance_]').forEach(function(el){const img=el.querySelector('.print-chart-img');if(!img)return;img.remove();el.style.position=el.dataset.prevPosition||'';delete el.dataset.prevPosition})}
window.addEventListener('beforeprint',prepareChartsForPrint);window.addEventListener('afterprint',cleanUpAfterPrint);

// Decorative currency shapes only; no exchange-rate or financial data is fetched.
const motionMedia=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
const backgroundLayer=$('moneyBackground');
function createCurrencyBackground(){const symbols=['₼','$','€','£','¥','₺','₹','₩','₽','₫','฿','₱','₦','₴','₸','₾','₪','₿'];const directions=['top','left','right'];const particles=[];for(let i=0;i<42;i++){const note=i%4===0;const particle=text('span',symbols[i%symbols.length],'money-particle '+(note?'money-note ':'money-symbol ')+'money-'+directions[i%3]);particle.dataset.face=String([10,20,50,100][i%4]);particle.style.cssText='--money-start:'+((i*37+7)%96)+'%;--money-duration:'+(24+(i*7)%19)+'s;--money-delay:-'+((i*11)%39)+'s;--money-drift:'+(((i*47)%241)-120)+'px;--money-turn:'+(((i*31)%71)-35)+'deg;--money-size:'+(25+(i*3)%15)+'px;';particles.push(particle)}backgroundLayer.replaceChildren(...particles)}
function syncBackgroundMotion(){backgroundLayer.className='money-background'+(motionMedia.matches?' is-off':'');backgroundLayer.classList.toggle('is-paused',document.hidden)}
function pauseCurrencyBackground(){backgroundLayer.classList.toggle('is-paused',document.hidden)}
if(document.addEventListener)document.addEventListener('visibilitychange',pauseCurrencyBackground);
if(motionMedia.addEventListener)motionMedia.addEventListener('change',syncBackgroundMotion);else if(motionMedia.addListener)motionMedia.addListener(syncBackgroundMotion);
createCurrencyBackground();syncBackgroundMotion();pauseCurrencyBackground();

// Overview stays pinned in normal page flow; other reports share the inline workspace.
const sectionDefinitions=[{"id": "salaryPanel", "glean": "monthly-salary", "label": "Qazancım", "icon": "💼", "primary": true}, {"id": "editorPanel", "glean": "entry-editor", "label": "Yeni əməliyyat", "icon": "✍️", "primary": true}, {"id": "dailySection", "glean": "daily-budget", "label": "Gündəlik büdcə", "icon": "👛", "primary": true}, {"id": "planSection", "glean": "recurring-payments", "label": "Ödənişlər", "icon": "🔁", "primary": true}, {"id": "goalSection", "glean": "savings-goals", "label": "Yığım", "icon": "🎯", "primary": true}, {"id": "limitSection", "glean": "category-limits", "label": "Limitlər", "icon": "🚦", "primary": true}, {"id": "insightSection", "glean": "money-story", "label": "Hesabat", "icon": "🔍", "primary": true}, {"id": "dataSection", "glean": "data-controls", "label": "Yedək və məxfilik", "icon": "🔐", "primary": true}, {"id": "entriesPanel", "glean": "transaction-history", "label": "Əməliyyat tarixçəsi", "icon": "📋", "primary": false}, {"id": "categoriesPanel", "glean": "category-breakdown", "label": "Xərclərin bölgüsü", "icon": "📊", "primary": false}, {"id": "simulatorPanel", "glean": "purchase-simulator", "label": "Alış simulyatoru", "icon": "🧪", "primary": false}, {"id": "templateSection", "glean": "quick-templates", "label": "Sürətli xərclər", "icon": "⚡", "primary": false}, {"id": "smallPanel", "glean": "small-expense-detector", "label": "Xırda xərclər", "icon": "🧩", "primary": false}, {"id": "badgesPanel", "glean": "personal-achievements", "label": "Nailiyyətlər", "icon": "🏆", "primary": false}, {"id": "monthHistoryPanel", "glean": "monthly-history", "label": "Aylıq tarixçə", "icon": "🗓️", "primary": false}, {"id": "cycleSection", "glean": "pay-cycle", "label": "Dövr ayarları", "icon": "⚙️", "primary": false}];
const sectionHomes=new Map();
let activeSectionId=null,printSelection=null;
function restoreSectionHome(home){home.el.classList.remove('workspace-section');home.el.classList.remove('under-report');if(home.anchor.parentNode)home.anchor.parentNode.insertBefore(home.el,home.anchor.nextSibling)}
function placeWorkspaceSection(id){const selected=sectionHomes.get(id);if(!selected)return false;for(const home of sectionHomes.values()){restoreSectionHome(home);home.el.hidden=true}activeSectionId=id;const host=$('activeSectionHost'),editorHost=$('inlineEditorHost'),editor=sectionHomes.get('editorPanel').el;selected.el.hidden=false;selected.el.classList.add('workspace-section');host.append(selected.el);if(id!=='editorPanel'){editor.hidden=false;editor.classList.add('workspace-section');editor.classList.add('under-report');editorHost.append(editor)}editorHost.hidden=id==='editorPanel';$('sectionWorkspace').dataset.active=id;$('workspaceHeading').textContent=selected.label;$('workspaceNote').textContent='';$('jumpToEditor').hidden=id==='editorPanel';$('backToReport').hidden=id==='editorPanel';document.querySelectorAll('[data-open-section]').forEach(trigger=>{const active=trigger.dataset.openSection===id;trigger.setAttribute('aria-pressed',String(active));if(active)trigger.setAttribute('aria-current','true');else trigger.removeAttribute('aria-current')});return true}
function openSection(id,trigger=null){if(!ready)return false;if(id==='overviewPanel'){$('pinnedOverviewHeading').focus({preventScroll:true});$('pinnedOverview').scrollIntoView({block:'start',behavior:motionMedia.matches?'auto':'smooth'});return true}if(!placeWorkspaceSection(id))return false;$('workspaceHeading').focus({preventScroll:true});$('sectionWorkspace').scrollIntoView({block:'start',behavior:motionMedia.matches?'auto':'smooth'});return true}
function ensureInlineEditor(){const editor=sectionHomes.get('editorPanel')?.el;if(!editor||editor.hidden)placeWorkspaceSection(activeSectionId||'editorPanel')}
function setupSectionWorkspace(){for(const meta of sectionDefinitions){const el=$(meta.id),anchor=document.createComment('section-home-'+meta.id);el.parentNode.insertBefore(anchor,el);sectionHomes.set(meta.id,{...meta,el,anchor})}document.body.classList.add('workspace-ready');document.querySelectorAll('[data-open-section]').forEach(trigger=>trigger.addEventListener('click',()=>openSection(trigger.dataset.openSection,trigger)));$('jumpToEditor').onclick=()=>{$('editorPanel').scrollIntoView({block:'start',behavior:motionMedia.matches?'auto':'smooth'})};$('backToReport').onclick=()=>{$('sectionWorkspace').scrollIntoView({block:'start',behavior:motionMedia.matches?'auto':'smooth'});$('workspaceHeading').focus({preventScroll:true})};$('backToMenu').onclick=()=>{$('sectionMenu').scrollIntoView({block:'start',behavior:motionMedia.matches?'auto':'smooth'})};placeWorkspaceSection('editorPanel')}
setupSectionWorkspace();
$('bankAllSections').onclick=()=>{$('backToMenu').click()};
window.addEventListener('beforeprint',()=>{printSelection=activeSectionId;for(const home of sectionHomes.values()){restoreSectionHome(home);home.el.hidden=false}$('sectionWorkspace').hidden=true;document.body.classList.add('printing-sections')});
window.addEventListener('afterprint',()=>{document.body.classList.remove('printing-sections');$('sectionWorkspace').hidden=false;placeWorkspaceSection(printSelection||'editorPanel');printSelection=null});

boot().catch(e=>{console.error('Budget initialization failed',e);$('bootStatus').hidden=false;$('bootStatus').textContent='Başlanğıc yükləmə alınmadı. Qeydləri silmə; mövcud yedəyi qoruyub səhifəni yenidən aç.';$('appMain').inert=true});
/* MY_BUDGET_RECORD_PROTECTION_V3 — yalnız bir dəfə əlavə et. */
(function () {
'use strict';

if (window.BudgetUpdates) return;

const oldNormalize = normalizeData;
const oldCommit = commit;
const oldPersist = persist;
const oldRender = render;
const oldOccurrences = occurrences;
const RECOVERY_KEY = KEY + '-recovery-v3';

let editingPlan = null;
let mounted = false;
let backupTimer = null;

function check(ok, message) {
    if (!ok) throw Error(message);
}

/* Köhnə məlumatları qoruyaraq yeni formata uyğunlaşdırır. */
normalizeData = function (raw) {
    check(
        raw && [1, 2, 3].includes(raw.version),
        'Yedək versiyası uyğun deyil.'
    );

    const out = oldNormalize({
        ...raw,
        version: raw.version === 3 ? 2 : raw.version
    });

    out.version = 3;

    const trash = raw.trash === undefined ? [] : raw.trash;

    check(
        Array.isArray(trash) && trash.length <= 20000,
        'Silinmiş qeydlər uyğun deyil.'
    );

    check(
        trash.every(e =>
            validEntry(e) &&
            Number.isSafeInteger(e.deletedAt) &&
            e.deletedAt >= 0
        ) && unique(trash),
        'Silinmiş qeyd etibarsızdır.'
    );

    check(
        !trash.some(e => out.entries.some(x => x.id === e.id)),
        'Qeyd həm tarixçədə, həm silinmişlərdədir.'
    );

    out.trash = trash.map(e => ({ ...e }));

    for (const r of out.recurring) {
        const original = raw.recurring.find(x => x.id === r.id);

        check(
            original.endMonth === undefined ||
            original.endMonth === '' ||
            (
                validMonth(original.endMonth) &&
                original.endMonth >= r.startMonth
            ),
            'Bitmə ayı düzgün deyil.'
        );

        check(
            original.paused === undefined ||
            typeof original.paused === 'boolean',
            'Planın vəziyyəti düzgün deyil.'
        );

        r.endMonth = original.endMonth || '';
        r.paused = original.paused === true;
    }

    return out;
};

/* Bunlar tətbiqdaxili bərpa nüsxələridir, xarici yedək deyil. */
function checkpoint(snapshot) {
    try {
        let rows = JSON.parse(
            localStorage.getItem(RECOVERY_KEY) || '[]'
        );

        if (!Array.isArray(rows)) rows = [];

        const value = JSON.stringify(snapshot);

        if (rows.at(-1)?.value === value) return;

        rows.push({
            time: Date.now(),
            value
        });

        localStorage.setItem(
            RECOVERY_KEY,
            JSON.stringify(rows.slice(-5))
        );
    } catch (error) {
        storageState.warning =
            'Yerli bərpa nüsxəsi yazılmadı. ' +
            'Tətbiqdən kənar şifrəli yedək saxla.';
    }
}

/* Silinən əməliyyatları silinmişlərə keçirir. */
commit = function (mutator, label, animateId = null) {
    const before = clone(state);
    checkpoint(before);

    return oldCommit(function (next) {
        mutator(next);

        next.version = 3;
        next.trash = next.trash || [];

        for (const e of before.entries) {
            const remains = next.entries.some(x => x.id === e.id);
            const alreadyDeleted = next.trash.some(x => x.id === e.id);

            if (!remains && !alreadyDeleted) {
                next.trash.push({
                    ...e,
                    deletedAt: Date.now()
                });
            }
        }

        next.trash = next.trash.filter(
            e => !next.entries.some(x => x.id === e.id)
        );
    }, label, animateId);
};

function nativeBackup() {
    if (!window.BudgetVault) return;

    try {
        window.BudgetVault.save(
            JSON.stringify(normalizeData(state))
        );
    } catch (error) {
        toast(
            'Avtomatik yedək göndərilmədi. ' +
            'Əl ilə şifrəli yedək saxla.',
            true
        );
    }
}

persist = function () {
    checkpoint(clone(state));

    const result = oldPersist();

    if (window.BudgetVault) {
        clearTimeout(backupTimer);
        backupTimer = setTimeout(nativeBackup, 1500);
    }

    return result;
};

/* Bitmə ayını və dayandırılmış planları nəzərə alır. */
occurrences = function (s, bounds) {
    return oldOccurrences(s, bounds).filter(o =>
        o.paid ||
        (
            (!o.endMonth || o.occurrence <= o.endMonth) &&
            !o.paused
        )
    );
};

/* Hər kredit və hər ay üçün ayrıca, təkrarsız əməliyyat. */
function addPayment(id, month, date) {
    const r = state.recurring.find(x => x.id === id);

    check(r, 'Plan tapılmadı.');

    check(
        validMonth(month) &&
        month >= r.startMonth &&
        (!r.endMonth || month <= r.endMonth),
        'Ay kredit müddətinə daxil deyil.'
    );

    check(
        !r.paused,
        'Plan dayandırılıb. Əvvəl planı aktiv et.'
    );

    check(
        validDate(date) && date <= today(),
        'Bugünkü və ya keçmiş düzgün ödəniş tarixi seç.'
    );

    check(
        !state.entries.some(e =>
            e.recId === id && e.occurrence === month
        ),
        'Bu kreditin həmin aylıq ödənişi artıq əlavə edilib.'
    );

    check(
        !(state.trash || []).some(e =>
            e.recId === id && e.occurrence === month
        ),
        'Bu ödəniş silinmişlərdədir. ' +
        'Oradan bərpa et; təkrar əlavə edilmədi.'
    );

    const entry = {
        id: uid(),
        type: 'expense',
        cents: r.cents,
        date,
        category: r.category,
        note: r.label,
        recId: id,
        occurrence: month
    };

    return commit(
        s => s.entries.push(entry),
        'Aylıq ödəniş xərcə əlavə edildi',
        entry.id
    );
}

payOccurrence = function (id, month) {
    attempt(() =>
        addPayment(id, month, $('paymentDate').value)
    );
};

function restoreRecord(id) {
    const entry = (state.trash || []).find(x => x.id === id);

    check(entry, 'Silinmiş qeyd tapılmadı.');

    check(
        !state.entries.some(x =>
            x.id === id ||
            (
                entry.recId &&
                x.recId === entry.recId &&
                x.occurrence === entry.occurrence
            )
        ),
        'Bu ödəniş artıq tarixçədədir.'
    );

    const { deletedAt, ...record } = entry;

    return commit(s => {
        s.trash = s.trash.filter(x => x.id !== id);
        s.entries.push(record);
    }, 'Qeyd bərpa edildi', id);
}

/* Seçilmiş təqvim ayı ilə əvvəlki təqvim ayını müqayisə edir. */
function compareCalendar(s, month) {
    const previousMonth = shiftMonth(month, -1);
    const calendar = { mode: 'calendar', payday: 1 };

    const currentEntries = periodEntries(
        s.entries,
        periodBounds(month, calendar)
    );

    const previousEntries = periodEntries(
        s.entries,
        periodBounds(previousMonth, calendar)
    );

    const now = summarize(currentEntries);
    const previous = summarize(previousEntries);

    const rows = [
        ['Gəlir', now.income, previous.income],
        ['Xərc', now.expense, previous.expense],
        [
            'Dövr qalığı',
            now.income - now.expense,
            previous.income - previous.expense
        ]
    ];

    const categories = cats.expense.map(category => [
        category,
        currentEntries
            .filter(e =>
                e.type === 'expense' &&
                e.category === category
            )
            .reduce((sum, e) => sum + e.cents, 0),
        previousEntries
            .filter(e =>
                e.type === 'expense' &&
                e.category === category
            )
            .reduce((sum, e) => sum + e.cents, 0)
    ]).filter(row => row[1] || row[2]);

    return {
        month,
        previousMonth,
        hasCurrent: currentEntries.length > 0,
        hasPrevious: previousEntries.length > 0,
        rows,
        categories
    };
}

/* Mövcud qeydləri əvəz etmədən yedəyi birləşdirir. */
function mergeBackup(current, incoming) {
    const a = normalizeData(current);
    const b = normalizeData(incoming);
    const out = clone(a);

    let added = 0;
    let conflicts = 0;

    for (const entry of b.entries) {
        const existing = out.entries.find(x =>
            x.id === entry.id ||
            (
                entry.recId &&
                x.recId === entry.recId &&
                x.occurrence === entry.occurrence
            )
        );

        if (existing) {
            if (JSON.stringify(existing) !== JSON.stringify(entry)) {
                conflicts++;
            }
            continue;
        }

        const deleted = out.trash.some(x =>
            x.id === entry.id ||
            (
                entry.recId &&
                x.recId === entry.recId &&
                x.occurrence === entry.occurrence
            )
        );

        if (deleted) continue;

        out.entries.push(clone(entry));
        added++;
    }

    for (const entry of b.trash) {
        if (
            !out.entries.some(x => x.id === entry.id) &&
            !out.trash.some(x => x.id === entry.id)
        ) {
            out.trash.push(clone(entry));
        }
    }

    for (const key of ['recurring', 'goals', 'templates']) {
        for (const item of b[key]) {
            if (!out[key].some(x => x.id === item.id)) {
                out[key].push(clone(item));
            }
        }
    }

    for (const limit of b.limits) {
        const exists = out.limits.some(x =>
            x.id === limit.id ||
            (
                x.period === limit.period &&
                x.category === limit.category
            )
        );

        if (!exists) out.limits.push(clone(limit));
    }

    for (const badge of b.achievements) {
        if (!out.achievements.some(x => x.key === badge.key)) {
            out.achievements.push(clone(badge));
        }
    }

    out.updatedAt = Math.max(
        Date.now(),
        a.updatedAt + 1,
        b.updatedAt + 1
    );

    return {
        data: normalizeData(out),
        added,
        conflicts
    };
}

async function importSafe(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        check(
            file.size <= 20000000,
            'Yedək 20 MB-dan böyükdür.'
        );

        const raw = JSON.parse(await file.text());

        const incoming = raw.kind === 'budget-encrypted-backup'
            ? await decryptState(raw, $('backupPassword').value)
            : normalizeData(raw);

        const merged = mergeBackup(state, incoming);

        if (!confirm(
            'Yedək birləşdirilsin? ' +
            merged.added + ' yeni qeyd. ' +
            merged.conflicts +
            ' fərqli/təkrar qeyd üçün cari məlumat saxlanacaq. ' +
            'Mövcud qeydlər əvəz edilməyəcək.'
        )) return;

        checkpoint(state);

        undoStack.push({
            state: clone(state),
            label: 'Yedək birləşdirildi'
        });

        if (undoStack.length > 20) undoStack.shift();

        state = merged.data;
        reset();

        await persist();
        render();

        $('backupPassword').value = '';
        $('backupConfirm').value = '';

        toast(
            'Yedək birləşdirildi: ' +
            merged.added +
            ' yeni qeyd. Saxlama vəziyyətini yoxla.'
        );
    } catch (error) {
        toast(error.message || 'Yedək oxunmadı.', true);
    } finally {
        event.target.value = '';
    }
}

importBackup = importSafe;

function section(id, title, parent) {
    const box = text('section', '', 'feature-section');
    box.id = id;
    box.dataset.gleanId = id;
    box.append(text('h3', title));
    parent.append(box);
    return box;
}

function field(parent, id, label, kind = 'text') {
    const box = text('div', '', 'field');
    const caption = text('label', label);
    const input = text('input');

    caption.setAttribute('for', id);
    input.id = id;
    input.type = kind;

    if (kind === 'text') input.inputMode = 'decimal';

    box.append(caption, input);
    parent.append(box);

    return input;
}

function amountRow(parent, label, value, previous, hasPrevious, max) {
    const box = text('article', '', 'feature-record');
    box.append(text('strong', label));

    const values = [
        [monthLabel($('month').value), value],
        [monthLabel(shiftMonth($('month').value, -1)), previous]
    ];

    for (const [name, amount] of values) {
        const positive =
            label === 'Gəlir' ||
            (label === 'Dövr qalığı' && amount >= 0);

        const heading = text('div', '', 'bar-label');

        heading.append(
            text('span', name),
            text(
                'span',
                money(amount),
                positive ? 'positive' : 'negative'
            )
        );

        box.append(
            heading,
            bar(
                Math.abs(amount),
                max,
                positive ? 'income' : 'expense'
            )
        );
    }

    const difference = value - previous;

    const percent = previous === 0
        ? null
        : difference / Math.abs(previous) * 100;

    let note;

    if (!hasPrevious) {
        note = 'Keçmiş ay üçün qeyd yoxdur.';
    } else if (state.settings.privacy) {
        note = 'Fərq gizlidir.';
    } else {
        note =
            'Fərq: ' +
            (difference > 0 ? '+' : '') +
            money(difference);

        note += percent === null
            ? ' · Faiz: baza sıfırdır.'
            : ' · ' + new Intl.NumberFormat('az-AZ', {
                maximumFractionDigits: 1,
                signDisplay: 'exceptZero'
            }).format(percent) + '%';
    }

    box.append(text('p', note, 'note'));
    parent.append(box);
}

function renderComparison() {
    const box = $('buCompare');
    if (!box) return;

    box.replaceChildren(text('h3', 'Keçmiş ayla müqayisə'));

    const data = compareCalendar(state, $('month').value);

    box.append(text(
        'p',
        'Tam təqvim ayları: ' +
        monthLabel(data.month) + ' və ' +
        monthLabel(data.previousMonth) +
        '. Maaş dövründən ayrıdır. ' +
        'Cari ay bitməyibsə, indiyədək yazılmış qeydlər göstərilir.',
        'note'
    ));

    if (!data.hasCurrent) {
        box.append(text(
            'p',
            'Seçilən ay üçün qeyd yoxdur.',
            'note'
        ));
    }

    for (const [label, value, previous] of data.rows) {
        amountRow(
            box,
            label,
            value,
            previous,
            data.hasPrevious,
            Math.max(1, Math.abs(value), Math.abs(previous))
        );
    }

    const details = text('details');

    details.append(text(
        'summary',
        'Kateqoriyalar üzrə müqayisə'
    ));

    for (const [label, value, previous] of data.categories) {
        amountRow(
            details,
            label,
            value,
            previous,
            data.hasPrevious,
            Math.max(1, value, previous)
        );
    }

    box.append(details);
}

function renderTrash() {
    const box = $('buTrash');
    if (!box) return;

    box.replaceChildren(text('h3', 'Silinmiş qeydlər'));

    box.append(text(
        'p',
        'Qeydlər burada müddətsiz saxlanır və hesabatlara daxil edilmir. ' +
        'Bərpa etdikdə yenidən hesablanır. ' +
        'Tətbiqi silməkdən qoruyan ayrıca yedək deyil.',
        'note'
    ));

    const rows = (state.trash || []).slice().reverse();

    if (!rows.length) {
        box.append(text('p', 'Silinmiş qeyd yoxdur.', 'note'));
    }

    for (const entry of rows) {
        const row = text('article', '', 'feature-record');
        row.dataset.gleanId = 'trash-' + entry.id;

        row.append(
            text('strong', entry.note || entry.category),
            text('p', entry.date + ' · ' + money(entry.cents)),
            button(
                'Bərpa et',
                '',
                () => attempt(() => restoreRecord(entry.id))
            )
        );

        box.append(row);
    }

    box.append(text('h4', 'Yerli bərpa nüsxələri'));

    try {
        const snapshots = JSON.parse(
            localStorage.getItem(RECOVERY_KEY) || '[]'
        );

        for (const item of snapshots.slice().reverse()) {
            box.append(button(
                new Date(item.time).toLocaleString('az-AZ') +
                ' — çatışmayanları birləşdir',
                '',
                () => attempt(() => {
                    const merged = mergeBackup(
                        state,
                        JSON.parse(item.value)
                    );

                    check(
                        confirm(
                            'Mövcud qeydlər saxlanaraq ' +
                            merged.added + ' qeyd birləşdirilsin?'
                        ),
                        'Bərpa ləğv edildi.'
                    );

                    checkpoint(state);
                    state = merged.data;
                    persist();
                    render();

                    toast('Yerli nüsxə birləşdirildi.');
                })
            ));
        }
    } catch (error) {
        box.append(text(
            'p',
            'Yerli bərpa nüsxələri oxunmadı; ayrıca yedəyini qoru.',
            'note'
        ));
    }
}

function editPlan(id) {
    const plan = state.recurring.find(x => x.id === id);
    if (!plan) return;

    editingPlan = id;

    $('planLabel').value = plan.label;
    $('planAmount').value = moneyInput(plan.cents);
    $('planCategory').value = plan.category;
    $('planDay').value = plan.day;
    $('planStart').value = plan.startMonth;
    $('buPlanEnd').value = plan.endMonth || '';

    $('addPlan').textContent = 'Plan dəyişikliklərini saxla';
    $('buPlanCancel').hidden = false;

    $('planLabel').scrollIntoView({ block: 'center' });
}

function savePlan() {
    attempt(() => {
        const day = Number($('planDay').value);
        const startMonth = $('planStart').value;
        const endMonth = $('buPlanEnd').value;

        check(
            Number.isInteger(day) &&
            day >= 1 && day <= 31 &&
            validMonth(startMonth),
            'Gün və başlanğıc ayını düzgün seç.'
        );

        check(
            !endMonth ||
            (validMonth(endMonth) && endMonth >= startMonth),
            'Bitmə ayı başlanğıcdan əvvəl ola bilməz.'
        );

        const previous = state.recurring.find(
            x => x.id === editingPlan
        );

        const plan = {
            id: previous?.id || uid(),
            label: readLabel('planLabel'),
            category: $('planCategory').value,
            cents: readAmount('planAmount'),
            day,
            startMonth,
            endMonth,
            paused: previous?.paused || false
        };

        const saved = commit(s => {
            const index = s.recurring.findIndex(
                x => x.id === plan.id
            );

            if (index < 0) {
                s.recurring.push(plan);
            } else {
                s.recurring[index] = plan;
            }
        }, 'Plan saxlanıldı; keçmiş faktiki ödənişlər dəyişmədi.');

        if (saved) resetPlan();
    });
}

function resetPlan() {
    editingPlan = null;

    $('planLabel').value = '';
    $('planAmount').value = '';
    $('buPlanEnd').value = '';

    $('addPlan').textContent = 'Aylıq plan əlavə et';
    $('buPlanCancel').hidden = true;
}

renderPlans = function (bounds) {
    const box = $('planList');
    box.replaceChildren();

    const plans = occurrences(state, bounds);

    if (!plans.length) {
        box.append(text(
            'p',
            'Bu dövr üçün aktiv aylıq ödəniş yoxdur.',
            'note'
        ));
    }

    for (const plan of plans) {
        const row = text('article', '', 'feature-record');

        row.dataset.gleanId =
            'plan-' + plan.id + '-' + plan.occurrence;

        row.append(
            text('strong', plan.label),
            text(
                'p',
                money(plan.cents) + ' · ' +
                plan.due + ' · ' +
                (
                    plan.paid
                        ? 'Xərcə əlavə edilib'
                        : 'Hələ əlavə edilməyib'
                )
            )
        );

        const deleted = (state.trash || []).find(e =>
            e.recId === plan.id &&
            e.occurrence === plan.occurrence
        );

        if (!plan.paid) {
            row.append(
                deleted
                    ? button(
                        'Silinmiş ödənişi bərpa et',
                        '',
                        () => attempt(() =>
                            restoreRecord(deleted.id)
                        )
                    )
                    : button(
                        'Bu ay xərcə əlavə et',
                        '',
                        () => payOccurrence(
                            plan.id,
                            plan.occurrence
                        )
                    )
            );
        }

        box.append(row);
    }

    const definitions = $('planDefinitions');
    definitions.replaceChildren();

    for (const plan of state.recurring) {
        const row = text('article', '', 'feature-record');
        row.dataset.gleanId = 'plan-definition-' + plan.id;

        row.append(
            text('strong', plan.label),
            text(
                'p',
                money(plan.cents) +
                ' · hər ayın ' + plan.day + '-i · ' +
                plan.startMonth + ' — ' +
                (plan.endMonth || 'müddətsiz') +
                (plan.paused ? ' · Dayandırılıb' : '')
            ),
            button('Düzəlt', '', () => editPlan(plan.id)),
            button(
                plan.paused ? 'Aktiv et' : 'Dayandır',
                '',
                () => commit(s => {
                    s.recurring.find(
                        x => x.id === plan.id
                    ).paused = !plan.paused;
                }, 'Planın vəziyyəti dəyişdi. Keçmiş ödənişlər qorundu.')
            )
        );

        definitions.append(row);
    }
};

function updateVaultStatus() {
    const box = $('buVaultStatus');
    if (!box) return;

    try {
        box.textContent = window.BudgetVault
            ? window.BudgetVault.status()
            : 'Bu APK-də avtomatik qovluq yedəyi hələ qoşulmayıb. ' +
              'Hazırda “Şifrəli yedək endir” düyməsindən istifadə et.';
    } catch (error) {
        box.textContent = 'Yedəyin vəziyyəti oxunmadı.';
    }
}

function mount() {
    if (mounted) return;

    const report = $('insightSection');
    const data = $('dataSection');

    if (!report || !data) return;

    mounted = true;

    const style = text('style', `
        .bu-update-note {
            overflow-wrap: anywhere;
        }

        .bu-update-note input {
            width: 100%;
            box-sizing: border-box;
        }

        .bu-update-note button {
            min-height: 44px;
            white-space: normal;
        }

        .bu-update-note .feature-record {
            margin-top: 12px;
        }

        @media print {
            .bu-update-note button,
            .bu-update-note input {
                display: none !important;
            }

            @page {
                size: auto !important;
            }
        }
    `);

    document.head.append(style);

    section(
        'buCompare',
        'Keçmiş ayla müqayisə',
        report
    ).classList.add('bu-update-note');

    section(
        'buTrash',
        'Silinmiş qeydlər',
        data
    ).classList.add('bu-update-note');

    field(
        $('planStart').parentElement.parentElement,
        'buPlanEnd',
        'Bitmə ayı (boşdursa müddətsiz)',
        'month'
    );

    const cancel = button(
        'Plan redaktəsini ləğv et',
        '',
        resetPlan
    );

    cancel.id = 'buPlanCancel';
    cancel.hidden = true;

    $('planSection').append(cancel);
    $('addPlan').onclick = savePlan;
    $('importFile').onchange = importSafe;

    const vault = section(
        'buVault',
        'Avtomatik şifrəli yedək',
        data
    );

    vault.classList.add('bu-update-note');

    vault.append(text(
        'p',
        'Qovluğu və yedək şifrəsini seçdikdən sonra tətbiq açıq olarkən ' +
        'dəyişikliklərdən sonra ayrıca tarixli yedək yazılır. ' +
        'Əvvəlki fayllar avtomatik silinmir. ' +
        'Şifrəni unutma: başqa telefonda bərpa üçün lazımdır.',
        'note'
    ));

    const password = field(
        vault,
        'buVaultPass',
        'Yedək şifrəsi (ən azı 10 işarə)',
        'password'
    );

    password.autocomplete = 'new-password';

    const repeat = field(
        vault,
        'buVaultRepeat',
        'Şifrəni təkrar yaz',
        'password'
    );

    repeat.autocomplete = 'new-password';

    const setup = button(
        'Qovluq seç və avtomatik yedəyi aktiv et',
        '',
        () => attempt(() => {
            check(
                password.value.length >= 10,
                'Ən azı 10 işarəli şifrə yaz.'
            );

            check(
                password.value === repeat.value,
                'Şifrələr eyni deyil.'
            );

            window.BudgetVault.configure(password.value);

            password.value = '';
            repeat.value = '';
        })
    );

    setup.disabled = !window.BudgetVault;
    vault.append(setup);

    const stop = button(
        'Avtomatik yedəyi dayandır',
        '',
        () => {
            window.BudgetVault.disable();
            updateVaultStatus();
        }
    );

    stop.disabled = !window.BudgetVault;
    vault.append(stop);

    const status = text('p', '', 'note');
    status.id = 'buVaultStatus';
    status.setAttribute('aria-live', 'polite');

    vault.append(status);
    updateVaultStatus();
}

render = function (...args) {
    mount();

    const result = oldRender(...args);

    renderComparison();
    renderTrash();
    updateVaultStatus();

    return result;
};

window.BudgetUpdates = {
    compareCalendar,
    mergeBackup,
    addPayment,
    restoreRecord,
    normalize: normalizeData,
    render: () => render(),
    refreshBackupStatus: updateVaultStatus,
    backup: nativeBackup
};

if (document.addEventListener) {
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            clearTimeout(backupTimer);
            nativeBackup();
        }
    });
}

if (ready) render();

})();

