'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {webcrypto,randomUUID}=require('node:crypto');
const root=path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(root,'assets/js/app.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

// Small DOM double: tests application behavior, not browser layout or rendering.
class Element {
  constructor(tag='div'){
    this.tagName=tag;this.children=[];this.dataset={};this.style={};this.attrs={};this.value='';this._text='';this.disabled=false;this.type='';this.classes=new Set();
    this.classList={add:(...xs)=>xs.forEach(x=>this.classes.add(x)),remove:(...xs)=>xs.forEach(x=>this.classes.delete(x)),contains:x=>this.classes.has(x),toggle:(x,on)=>{if(on===undefined)on=!this.classes.has(x);on?this.classes.add(x):this.classes.delete(x)}};
  }
  set textContent(value){this._text=String(value);this.children=[]}
  get textContent(){return this._text+this.children.map(x=>typeof x==='string'?x:x.textContent).join('')}
  append(...xs){for(const x of xs){if(typeof x==='object')x.parentElement=this;this.children.push(x)}}
  appendChild(x){this.append(x)}
  replaceChildren(...xs){this.children=[];this._text='';this.append(...xs);if(this.tagName==='select')this.value=xs[0]?.value||''}
  setAttribute(k,v){this.attrs[k]=String(v)}
  getAttribute(k){return this.attrs[k]}
  addEventListener(){}
  scrollIntoView(){}
  focus(){}
  click(){return this.onclick?.()}
}
function harness(){
  const nodes=new Map();
  for(const match of html.matchAll(/<([a-z][\w:-]*)\b([^<>]*)>/gi)){
    const attrs=Object.fromEntries([...match[2].matchAll(/([\w:-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
    if(attrs.id){const el=new Element(match[1]);Object.assign(el,{id:attrs.id,type:attrs.type||'',value:attrs.value||'',attrs});nodes.set(attrs.id,el)}
  }
  const group=new Element();nodes.get('expenseType').parentElement=group;nodes.get('incomeType').parentElement=group;
  const timers=new Map(),storage=new Map();let timer=0,printed=0;
  class FixedDate extends Date {constructor(...xs){super(...(xs.length?xs:['2026-12-14T08:00:00Z']))}static now(){return Date.parse('2026-12-14T08:00:00Z')}}
  const ctx=vm.createContext({console,Date:FixedDate,Intl,JSON,Number,String,Math,Map,Set,Promise,Error,Uint8Array,TextEncoder,TextDecoder,
    crypto:{subtle:webcrypto.subtle,getRandomValues:webcrypto.getRandomValues.bind(webcrypto),randomUUID},
    btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary'),
    localStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k)},
    setTimeout:fn=>{const id=++timer;timers.set(id,fn);return id},clearTimeout:id=>timers.delete(id),requestAnimationFrame:fn=>fn(),
    navigator:{},document:{body:new Element(),createElement:t=>new Element(t),getElementById:id=>nodes.get(id)||null,querySelectorAll:()=>[]},
    window:{print:()=>printed++},Option:function(label,value){const el=new Element('option');el.textContent=label;el.value=value;return el},confirm:()=>true});
  const marker='bind();installSilkSaveButton();';assert(app.includes(marker));
  vm.runInContext(app.slice(0,app.indexOf(marker)),ctx);
  const run=code=>vm.runInContext(code,ctx);
  return {nodes,run,storage,printed:()=>printed};
}

test('money input, normalization, running balance and calendar/salary boundaries',()=>{
  const {run}=harness();
  assert.equal(run("parseAmount('12,34')"),1234);
  assert.equal(run("parseAmount('12.34')"),1234);
  for(const s of ['','0','-5','1.234','NaN','1000000000'])assert.equal(run(`parseAmount(${JSON.stringify(s)})`),null);
  assert.equal(run("parseAmount('0',true)"),0);
  assert.equal(run("JSON.stringify(summarize([{type:'income',cents:10000},{type:'expense',cents:2500}]))"),JSON.stringify({income:10000,expense:2500}));
  assert.equal(run("JSON.stringify(withRunningBalance([{type:'income',cents:10000},{type:'expense',cents:2500}]).map(e=>e.balance))"),'[10000,7500]');
  assert.equal(run("periodBounds('2026-12',{mode:'salary',payday:20}).start"),'2026-12-20');
  assert.equal(run("periodBounds('2026-12',{mode:'salary',payday:20}).end"),'2027-01-20');
  assert.equal(run("monthDay('2027-02',31)"),'2027-02-28');
  assert.equal(run("currentAnchor({mode:'salary',payday:20},'2026-12-14')"),'2026-11');
  assert.throws(()=>run("normalizeData({version:2,entries:[{id:'bad'}]})"));
});

test('real save pipeline refreshes inline records without duplicating entries',async()=>{
  const {run,nodes,storage}=harness();
  run("$('month').value='2026-12';$('date').value='2026-12-14';bind();installSilkSaveButton();chooseType('expense');render()");
  const list=()=>nodes.get('editorRecordsList').children.filter(n=>n.attrs.role==='listitem');
  const total=()=>run('summarize(periodEntries(state.entries,selectedBounds())).expense');
  async function add(kind,category,amount,date='2026-12-14',note=''){
    run(`chooseType(${JSON.stringify(kind)});$('category').value=${JSON.stringify(category)};$('amount').value=${JSON.stringify(amount)};$('date').value=${JSON.stringify(date)};$('note').value=${JSON.stringify(note)}`);
    await nodes.get('save').onclick({});await run('saveQueue');
  }
  assert.equal(list().length,0);
  await add('expense','Kredit ödənişi','20,50','2026-12-14','Kredit');
  assert.equal(list().length,1);assert.equal(total(),2050);assert.equal(nodes.get('saveButtonLabel').textContent,'Saxlanıldı');
  await add('expense','Ərzaq','7,25','2026-12-14','Market');
  assert.equal(list().length,2);assert.equal(total(),2775);assert(list()[0].textContent.includes('Market'));
  assert.equal(nodes.get('expense').textContent,run('money(2775)'));
  await add('income','Əlavə gəlir','100,20');run("chooseType('income')");
  assert.equal(list().length,1);assert.equal(nodes.get('editorRecordsHeading').textContent,'Bu dövrün gəlirləri');
  run("chooseType('expense');commit(s=>s.entries[0].cents=4000,'Test edit')");await run('saveQueue');
  assert.equal(total(),4725);
  const removed=run('state.entries[1].id');run(`commit(s=>s.entries=s.entries.filter(e=>e.id!==${JSON.stringify(removed)}),'Test delete')`);await run('saveQueue');assert.equal(list().length,1);
  run('undo()');await run('saveQueue');assert.equal(list().length,2);assert.equal(total(),4725);
  await add('expense','Ərzaq','3,00','2026-11-15','Keçən ay');assert.equal(list().length,1);assert.equal(total(),300);
  run("$('month').value='2026-12';render()");assert.equal(list().length,2);
  const snapshot=run('JSON.stringify(state)');run("chooseType('income');chooseType('expense');renderEditorEntries();renderEditorEntries()");assert.equal(run('JSON.stringify(state)'),snapshot);assert.equal(run('state.entries.length'),4);
  run('state.settings.privacy=true;render()');assert(list().every(n=>n.children[1].textContent==='•••• ₼'));run('state.settings.privacy=false;render()');
  run("state.settings.mode='salary';state.settings.payday=20;$('month').value='2026-11';render()");assert.equal(list().length,2);assert.equal(total(),4725);
  run("$('month').value='2026-12';render()");assert.equal(list().length,0);
  await add('expense','Ərzaq','0,00');assert.equal(run('state.entries.length'),4);
  run("localStorage.setItem=()=>{throw Error('Blocked')};state.settings.mode='calendar';$('month').value='2026-12'");await add('expense','Ərzaq','1,10');
  assert.equal(list().length,3);assert.equal(total(),4835);assert.equal(nodes.get('saveButtonLabel').textContent,'Saxlanmadı');assert.equal(run('state.entries.length'),5);assert(storage.size>0);
});

test('encrypted backup round-trip and wrong-password rejection',async()=>{
  const {run}=harness();
  run("state.entries.push({id:'backup-check',type:'expense',cents:1250,date:'2026-12-14',category:'Ərzaq',note:'Test'});state.updatedAt=100;globalThis.originalSnapshot=JSON.stringify(normalizeData(state))");
  await run("encryptState(state,'long-test-password').then(value=>globalThis.testEnvelope=value)");
  await run("decryptState(testEnvelope,'long-test-password').then(value=>globalThis.restoredSnapshot=JSON.stringify(value))");
  assert.equal(run('restoredSnapshot'),run('originalSnapshot'));
  await assert.rejects(run("decryptState(testEnvelope,'wrong-test-password')"));
});

test('standalone PDF control calls browser print without a host bridge',()=>{
  const {run,nodes,printed}=harness();
  assert(!app.includes('GleanBridge'));
  run("$('printReport').onclick=()=>window.print();");nodes.get('printReport').onclick();assert.equal(printed(),1);
});
