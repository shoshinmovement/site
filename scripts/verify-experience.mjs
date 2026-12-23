import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../', import.meta.url));
const source = await readFile(path.join(root, 'experience.js'), 'utf8');
const contactSettings = JSON.parse(await readFile(path.join(root, 'content/contact.json'), 'utf8'));
const interests = [...JSON.parse(await readFile(path.join(root, 'content/training.json'), 'utf8')), ...contactSettings.additionalInterests]
  .filter(item => !(contactSettings.excludedInterestIds || []).includes(item.id))
  .sort((a,b) => Number(b.id === contactSettings.firstInterestId) - Number(a.id === contactSettings.firstInterestId));

const formats = ['Semi-Private Training', 'Private Training', 'Training Programs', 'Not sure yet'];

// The controller follows DOM order, so check the actual generated steps on both pages.
for (const page of ['index.html', 'about/index.html']) {
  const html = await readFile(path.join(root, page), 'utf8');
  const labels = [...html.matchAll(/<li data-step-indicator>(.*?)<\/li>/gs)]
    .map(([,text]) => text.replace(/<[^>]+>/g, ''));
  const dialogue = html.match(/<dialog class="enquiry-dialog"[\s\S]+?<\/dialog>/)?.[0] || '';
  assert.match(dialogue, /^<dialog class="enquiry-dialog" aria-label="Training enquiry">/);
  assert.match(dialogue, /id="enquiry-title".*?>Your enquiry has been sent<\/h2>/);
  assert.match(dialogue, /<legend tabindex="-1" autofocus>/);
  const panels = [...dialogue.matchAll(/<fieldset data-enquiry-step>\s*<legend[^>]*>(.*?)<\/legend>(.*?)<\/fieldset>/gs)];
  assert.deepEqual(labels, ['01 Your goals', '02 Your coaching', '03 Let’s connect'], page);
  assert.deepEqual(panels.map(([,question]) => question.replace(/<[^>]+>/g, '')),
    ['Step 1 of 3. What would you like to work on?', 'Step 2 of 3. How would you like to train?', 'Step 3 of 3. Let’s get to know you'], page);
  assert.doesNotMatch(dialogue, /enquiry-privacy|web3forms\.com\/privacy/);
  assert.deepEqual([...panels[2][2].matchAll(/<label for="enquiry-([^"]+)"/g)].map(match => match[1]),
    ['name', 'email', 'phone', 'availability', 'message'], page + ' contact field order');
  assert(dialogue.includes('type="submit"'));
  const prefix = page === 'index.html' ? '' : '../';
  assert(html.includes('href="' + prefix + 'assets/enquiry.css"'));
  assert.equal((panels[0][2].match(/data-discipline="/g)||[]).length,6);
  assert.equal((panels[0][2].match(/<img /g)||[]).length,6);
  assert.equal((panels[1][2].match(/class="ratio-map"/g)||[]).length,formats.length);
  assert.deepEqual([...panels[1][2].matchAll(/name="format" value="([^"]+)"/g)].map(m => m[1]), formats);
  assert.match(panels[1][2], /value="Not sure yet" checked/);
  assert.equal((panels[2][2].match(/data-edit=/g)||[]).length,2);
  const phone = panels[2][2].match(/<input\b[^>]*id="enquiry-phone"[^>]*>/)?.[0] || '';
  const availability = panels[2][2].match(/<textarea\b[^>]*id="enquiry-availability"[^>]*>/)?.[0] || '';
  assert(phone.includes('type="tel"') && phone.includes('name="phone"') && /\srequired\b/.test(phone), page + ' requires a phone number');
  assert(availability.includes('name="availability"') && !/\srequired\b/.test(availability), page + ' offers optional availability');
  for (const [i, field] of ['interests', 'format', 'email'].entries()) {
    assert(panels[i][2].includes('name="' + field + '"'), page + ' step ' + (i + 1));
  }
}

class E {
  constructor() {this.events={};this.dataset={};this.attributes=new Map();this.style={};this.disabled=false;this.hidden=false;this.classList={values:new Set(),add(v){this.values.add(v)},remove(v){this.values.delete(v)},toggle(v,on){on?this.values.add(v):this.values.delete(v)}};}
  addEventListener(type,fn){(this.events[type] ||= []).push(fn)}
  async fire(type,detail={}){for(const fn of this.events[type]||[])await fn({target:this,preventDefault(){},...detail})}
  setAttribute(name,value){this.attributes.set(name,value)}
  removeAttribute(name){this.attributes.delete(name)}
  focus(){this.focused=true}
  showModal(){this.open=true}
  close(){this.open=false;return this.fire('close')}
  querySelector(name){return this.parts?.[name]}
  querySelectorAll(name){return this.lists?.[name]||[]}
  getBoundingClientRect(){return{left:10,right:500,top:10,bottom:500}}
}

async function boot({key='test-only-key',valid=true,reply={success:true},ok=true,networkError=false,pending=false}={}){
  const keys=['.site-header','.reading-progress','.enquiry-dialog','#enquiry-title','#enquiry-form','.enquiry-status','#injury-guidance','.enquiry-close','submit'];
  const nodes=Object.fromEntries(keys.map(key=>[key,new E()]));
  nodes['#enquiry-title'].textContent='Your enquiry has been sent';
  const trigger=new E();trigger.dataset={format:'Private Training'};
  const field=(name,value,type='text',extra={})=>Object.assign(new E(),{name,value,type,checked:false},extra);
  const fields=[field('access_key',key,'hidden'),field('subject',contactSettings.subject,'hidden'),field('from_name','Shoshin Movement website','hidden'),field('botcheck','on','checkbox'),
    ...interests.map(i=>field('interests',i.label,'checkbox',{dataset:{interestId:i.id,discipline:Object.keys(contactSettings.disciplineAliases).find(id=>contactSettings.disciplineAliases[id]===i.id)||i.id}})),
    ...formats.map(value=>field('format',value,'radio',{checked:value==='Not sure yet'})),
    field('name','  Test Visitor  '),field('email','visitor@example.test','email'),field('phone','  +61 400 000 000  ','tel',{required:true}),
    field('availability','Monday evenings\nSaturday mornings','textarea'),field('message','A test enquiry; no live submission.','textarea')];
  const form=nodes['#enquiry-form'];form.elements=fields;form.validityCalls=0;form.resets=0;
  form.reportValidity=()=>{form.validityCalls++;return valid && fields.every(f=>!f.required || f.value!=='')};
  form.reset=()=>{form.resets++;for(const f of fields){if(f.type==='radio')f.checked=f.value==='Not sure yet';else if(f.type==='checkbox')f.checked=false;else if(f.type!=='hidden')f.value=''}};
  form.parts={'[type="submit"]':nodes.submit};
  for (const f of fields) form.parts['[name="'+f.name+'"]'] ??= f;
  const steps=Array.from({length:3},()=>{const e=new E();e.parts={legend:new E()};return e});
  const indicators=Array.from({length:3},()=>new E());
  const stepper=new E();stepper.lists={'[data-step-indicator]':indicators};
  const next=field('step-next','','button'),back=field('step-back','','button');
  const unsure=field('','','checkbox'); unsure.parentElement=new E();
  next.firstChild=new E();
  const edit=[0,1].map(i=>Object.assign(new E(),{dataset:{edit:String(i)},parts:{strong:new E()}}));
  fields.push(next,back,unsure,...edit);
  Object.assign(form.parts,{'.enquiry-scroll':new E(),'[data-count]':new E(),'[data-unsure]':unsure});
  Object.assign(form.parts,{'.enquiry-progress':stepper,'[data-step-actions]':new E(),'[data-step-back]':back,'[data-step-next]':next,'.enquiry-submit':new E()});
  form.lists={'[data-enquiry-step]':steps,'[data-edit]':edit};
  nodes.submit.innerHTML='Send enquiry <span>↗</span>';
  nodes['.enquiry-dialog'].parts={'.enquiry-close':nodes['.enquiry-close'],'.enquiry-complete':new E(),'[data-done]':new E()};
  const document={body:new E(),documentElement:{scrollHeight:2000},querySelector:s=>nodes[s],querySelectorAll:s=>s==='[data-enquiry]'?[trigger]:[]};
  let resolveRequest;
  const gate=new Promise(resolve=>{resolveRequest=resolve});
  const requests=[],timers=new Map();let timerID=0;
  const window={scrollY:500,innerHeight:1000,addEventListener(){},requestAnimationFrame:fn=>fn(),setTimeout:fn=>{timers.set(++timerID,fn);return timerID},clearTimeout:id=>timers.delete(id)};
  class Data {constructor(f){this.fields=f.elements}getAll(name){return this.fields.filter(f=>f.name===name&&!f.disabled&&(!['radio','checkbox'].includes(f.type)||f.checked)).map(f=>f.value)}get(name){return this.getAll(name)[0]??null}}
  const fetch=async(endpoint,options)=>{
    requests.push({endpoint,options,payload:JSON.parse(options.body)});
    if(pending)await Promise.race([gate,new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('Timeout')),{once:true}))]);
    if(networkError)throw Error('Offline');
    return {ok,json:async()=>{if(reply==='invalid-json')throw Error('Invalid JSON');return reply}};
  };
  new vm.Script(source).runInContext(vm.createContext({document,window,FormData:Data,fetch,AbortController}));
  return {nodes,trigger,edit,unsure,fields,requests,form,timers,resolveRequest,steps,indicators,next,back,send:()=>{while(form.dataset.step!=='2')next.fire('click');return form.fire('submit')},field:name=>fields.find(f=>f.name===name),interest:id=>fields.find(f=>f.dataset.interestId===id)};
}

for (const format of formats) {
  const flow = await boot();
  flow.trigger.dataset = formats.slice(0, 3).includes(format) ? {format} : {};
  await flow.trigger.fire('click');
  await flow.next.fire('click');
  const options = flow.fields.filter(f => f.name === 'format');
  assert.deepEqual(options.filter(o => o.checked).map(o => o.value), [format]);
  await flow.next.fire('click');
  assert.equal(flow.edit[1].parts.strong.textContent, format === 'Not sure yet' ? 'I’m not sure yet' : format);
  await flow.send();
  assert.equal(flow.requests[0].payload.training_format, format);
  if (format === 'Training Programs') assert.equal(flow.requests[0].payload.session_size, 'Independent training');
}
// Switching categories should not submit an old program enquiry for personal training.
for (const format of formats) {
  const flow = await boot();
  flow.trigger.dataset = {format};
  await flow.trigger.fire('click');
  await flow.nodes['.enquiry-dialog'].fire('close');
  flow.trigger.dataset = {personalTraining: ''};
  await flow.trigger.fire('click');
  const selected = flow.fields.filter(f => f.name === 'format' && f.checked);
  assert.deepEqual(selected.map(f => f.value), [format === 'Training Programs' ? 'Not sure yet' : format]);
}
let b=await boot();
assert.equal(b.form.dataset.step,'0');assert(!b.steps[0].hidden&&b.steps[1].hidden&&b.steps[2].hidden);
b.interest('movement').checked=true;
await b.form.fire('submit');assert.equal(b.form.dataset.step,'1');assert.equal(b.requests.length,0,'Early submit advances without sending');
await b.back.fire('click');assert.equal(b.form.dataset.step,'0');
assert.equal(b.form.dataset.direction,'back');
await b.next.fire('click');assert.equal(b.form.dataset.direction,'forward');assert(b.interest('movement').checked,'Back must retain choices');
await b.next.fire('click');assert.equal(b.form.dataset.step,'2');assert.equal(b.indicators[2].attributes.get('aria-current'),'step');
b=await boot();
// Both entry points preselect editable values. New interests add to a draft.
for (const id of ['strength','gymnastics','handstands','mobility','movement','prehab','return-after-injury']) {
  const flow=await boot();
  flow.trigger.dataset={interest:id};
  await flow.trigger.fire('click');
  const selected=flow.interest(contactSettings.disciplineAliases[id]||id);
  assert(selected.checked, id+' contextual interest');
  assert.equal(flow.fields.filter(f=>f.name==='interests'&&f.checked).length,1);
  flow.unsure.checked=true;
  await flow.form.fire('change',{target:flow.unsure});
  assert(!selected.checked);
  selected.checked=true;
  await flow.form.fire('change',{target:selected});
  assert(!flow.unsure.checked);
}
const review=await boot();
review.trigger.dataset={format:'Semi-Private Training',interest:'strength'};
await review.trigger.fire('click');
await review.next.fire('click');
await review.next.fire('click');
assert.equal(review.edit[0].parts.strong.textContent,'Strength, fitness & wellbeing');
assert.equal(review.edit[1].parts.strong.textContent,'Semi-Private Training');
// Blurring a contact field must leave the summary text node intact for WebKit's pending click.
const summary = review.edit[0].parts.strong;
const originalText = summary.textContent;
Object.defineProperty(summary, 'textContent', {value: originalText, configurable: true, writable: false});
await review.form.fire('change', {target: review.field('message')});
Object.defineProperty(summary, 'textContent', {writable: true});
await review.edit[0].fire('click');
assert.equal(review.form.dataset.step,'0');
review.interest('mobility').checked=true;
await review.next.fire('click');
assert.equal(review.form.dataset.step,'2');
assert(review.edit[0].parts.strong.textContent.includes('Mobility & Flexibility'));
await review.edit[1].fire('click');
assert.equal(review.form.dataset.step,'1');
for (const f of review.fields.filter(f=>f.name==='format')) f.checked=f.value==='Private Training';
await review.next.fire('click');
assert.equal(review.edit[1].parts.strong.textContent,'Private Training');
assert.equal(review.field('availability').value,'Monday evenings\nSaturday mornings');
assert.equal(review.field('message').value,'A test enquiry; no live submission.');
await review.send();
assert.equal(review.requests[0].payload.training_format,'Private Training');
assert(review.form.hidden);
assert(!review.nodes['.enquiry-dialog'].parts['.enquiry-complete'].hidden);
await review.nodes['.enquiry-dialog'].parts['[data-done]'].fire('click');
assert(!review.nodes['.enquiry-dialog'].open && review.trigger.focused);
// Header/progress behavior is checked with the shared app script in verify.mjs.
await b.trigger.fire('click');
assert(b.nodes['.enquiry-dialog'].open&&b.steps[0].parts.legend.focused);
assert(!b.fields.some(field=>field.name==='interests'&&field.checked), 'Opening an enquiry must not choose training interests');
b.interest('handstands').checked=true;
b.interest('general-wellbeing').checked=true;b.interest('return-after-injury').checked=true;await b.form.fire('change', {target: b.interest('return-after-injury')});
assert.equal(b.nodes['#injury-guidance'].hidden,false);
await b.send();
assert.equal(b.requests.length,1);
assert.equal(b.requests[0].endpoint,'https://api.web3forms.com/submit');
assert.equal(b.requests[0].options.method,'POST');
assert.equal(b.requests[0].options.credentials,'omit');
assert.equal(b.requests[0].payload.subject,contactSettings.subject);
assert.equal(b.requests[0].payload.name,'Test Visitor');
assert.equal(b.requests[0].payload.email,'visitor@example.test');
assert.equal(b.requests[0].payload.phone,'+61 400 000 000');
assert.equal(b.requests[0].payload.availability,'Monday evenings\nSaturday mornings');
assert.equal(b.requests[0].payload.message,'A test enquiry; no live submission.');
assert.equal(b.field('availability').value,'');
assert.equal(b.requests[0].payload.training_format,'Private Training');
for(const name of ['Strength, fitness & wellbeing','Handbalancing','Returning to Training After Injury'])assert(b.requests[0].payload.interests.includes(name),'All selected interests must be retained');
assert.equal(b.requests[0].payload.session_size,'One client');
assert.equal(b.form.resets,1);assert.equal(b.nodes['.enquiry-status'].dataset.state,'success');
assert(!b.nodes.submit.disabled&&!b.form.parts['.enquiry-submit'].attributes.has('aria-busy'));assert.equal(b.nodes['#injury-guidance'].hidden,true);
assert.equal(b.nodes['#enquiry-title'].textContent,'Your enquiry has been sent');
await b.nodes['.enquiry-close'].fire('click');assert(b.trigger.focused);assert(!b.nodes['.enquiry-dialog'].open);
await b.trigger.fire('click');
assert(b.nodes['.enquiry-dialog'].parts['.enquiry-complete'].hidden && !b.form.hidden);
assert.equal(b.nodes['.enquiry-status'].dataset.state,'idle');
assert.equal(b.form.dataset.step,'0');

b=await boot();b.trigger.dataset={format:'Semi-Private Training'};await b.trigger.fire('click');
for (const blank of ['', '   ']) {
  b.field('phone').value=blank;
  await b.send();
  assert.equal(b.requests.length,0,'A blank phone number must block submission');
  assert.equal(b.field('availability').value,'Monday evenings\nSaturday mornings');
}
b.field('phone').value='0400 000 000';b.field('availability').value='';await b.send();
assert.equal(b.requests[0].payload.training_format,'Semi-Private Training');assert.equal(b.requests[0].payload.session_size,'Two clients');
assert.equal(b.requests[0].payload.interests,'I’d like some guidance');
assert.equal(b.requests[0].payload.phone,'0400 000 000');
assert.equal(b.requests[0].payload.availability,'','Availability is optional');

for(const failure of [{reply:{success:false}},{ok:false},{networkError:true},{reply:'invalid-json'},{reply:null}]){
 b=await boot(failure);await b.trigger.fire('click');b.interest('general-wellbeing').checked=true;await b.send();
 assert.equal(b.form.resets,0);assert.equal(b.field('email').value,'visitor@example.test');assert(b.interest('general-wellbeing').checked);
 assert.equal(b.field('availability').value,'Monday evenings\nSaturday mornings');
 assert.equal(b.nodes['.enquiry-status'].dataset.state,'error');assert(!b.nodes.submit.disabled);assert.equal(b.timers.size,0);
}
b=await boot({key:''});await b.send();assert.equal(b.requests.length,0);assert.equal(b.nodes['.enquiry-status'].dataset.state,'error');
b=await boot({valid:false});await b.send();assert.equal(b.requests.length,0);assert.equal(b.form.validityCalls,1);
b=await boot();b.field('botcheck').checked=true;await b.send();assert.equal(b.requests.length,0);

b=await boot({pending:true});await b.trigger.fire('click');const first=b.send();await b.send();
assert.equal(b.requests.length,1,'Double-submit must not create another request');assert(b.nodes.submit.disabled);assert(b.field('email').disabled);
assert.equal(b.form.parts['.enquiry-submit'].attributes.get('aria-busy'),'true');
assert(!b.form.attributes.has('aria-busy'), 'Do not suppress status updates during delivery');
assert(b.nodes['.enquiry-status'].focused);
b.resolveRequest();await first;assert(!b.nodes.submit.disabled&&!b.field('email').disabled);
for(const success of [true,false]){
  b=await boot({pending:true,reply:{success}});await b.trigger.fire('click');const pending=b.send();
  await b.nodes['.enquiry-close'].fire('click');b.resolveRequest();await pending;
  await b.trigger.fire('click');
  assert.equal(b.requests.length,1,'Reopening after a pending request must not send it again');
  assert.equal(b.form.hidden,success);
  assert.equal(b.nodes['.enquiry-status'].dataset.state,success?'success':'error');
  assert.equal(b.form.resets,Number(success));
  assert(b.nodes[success?'#enquiry-title':'.enquiry-status'].focused);
}
b=await boot({pending:true});await b.trigger.fire('click');const timed=b.send();[...b.timers.values()][0]();await timed;
assert.equal(b.form.resets,0);assert.equal(b.nodes['.enquiry-status'].dataset.state,'error');assert.equal(b.timers.size,0);assert(!b.nodes.submit.disabled);

for(const interest of interests){b=await boot();await b.trigger.fire('click');b.interest(interest.id).checked=true;await b.send();assert.equal(b.requests[0].payload.interests,interest.label)}
console.log('PASS: Web3Forms payloads, discipline and format presets, review edits, manual interest choices, multi-selection, contact validation, two clients, missing-key/honeypot guards, pending/duplicate states, success reset, failure preservation, timeout and modal focus. No live submissions sent.');
