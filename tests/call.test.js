import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {callAgent,detectLanguage} from '../server/callAgent.js';
import {transcribe} from '../server/mealSpeech.js';

const meals = ['Dosa','Curd Rice','Palak Paneer','Masoor Dal','Pasta','Gobi','Pav Bhaji','Vegetable Biryani','Daliya','Egg curry','Paneer Tikka','Phulka','Tomato Rice','Kadhi'].map((name,i)=>({
  id:i+1,name,slot:i===0?'breakfast':i===1?'lunch':'dinner',minutes:12+i,
  ingredients:[name],missing:[],allergens:[]
}));
const previous={breakfast:meals[0],lunch:meals[1],dinner:meals[2]};
const run=(heard,state,extra={})=>callAgent({heard,language:detectLanguage(heard),previous,meals,state,...extra});

test('language follows the latest speech, script or explicit request',()=>{
  assert.equal(detectLanguage('ರಾತ್ರಿ ಊಟಕ್ಕೆ ಏನು ಮಾಡೋಣ?',null,'en-IN'),'kn-IN');
  assert.equal(detectLanguage('give me more ideas',null,'kn-IN'),'en-IN');
  assert.equal(detectLanguage('Kannadadalli heli',null,'en-IN'),'kn-IN');
  assert.equal(detectLanguage('Please switch to Hindi',null,'kn-IN'),'hi-IN');
  assert.equal(detectLanguage('ఇంకా మూడు చెప్పండి',null,'en-IN'),'te-IN');
  assert.equal(detectLanguage('இரவு உணவு',null,'te-IN'),'ta-IN');
  assert.equal(detectLanguage('Roti','hi-IN','kn-IN'),'hi-IN');
});

test('Prisma is given automatic language recognition per turn',async t=>{
  t.mock.method(globalThis,'fetch',async(url,request)=>{
    assert.equal(request.body.get('language_code'),'indic-auto');
    return Response.json({transcript:'ನಮಸ್ಕಾರ',detected_language_code:'kn-IN'});
  });
  assert.deepEqual(await transcribe(new Uint8Array(6000),'indic-auto','example'),{text:'ನಮಸ್ಕಾರ',detected:'kn-IN'});
});

test('exploring is non-destructive, fresh and selectable across language changes',async()=>{
  const a=await run('ರಾತ್ರಿ ಊಟಕ್ಕೆ ಮೂರು ಬೇರೆ ಆಯ್ಕೆಗಳನ್ನು ಹೇಳಿ');
  const b=await run('three more options',a.state);
  const c=await run('I want the second one',b.state);
  assert.equal(a.state.focus,'dinner');
  assert.equal(a.choices.dinner.length,3);
  assert.equal(new Set([...a.state.choices.dinner,...b.state.choices.dinner]).size,6);
  assert.deepEqual(a.selected,{breakfast:1,lunch:2,dinner:3});
  assert.deepEqual(b.selected,a.selected);
  assert.deepEqual(c.selected,{breakfast:1,lunch:2,dinner:b.choices.dinner[1].id});
  const d=await run('ಎರಡನೇದು ಬೇಕು',b.state);
  assert.deepEqual(d.selected,c.selected);
  const e=await run('Why did you suggest that?',b.state);
  assert.equal(e.state.action,'talk');
  assert.deepEqual(e.selected,b.selected);
});
test('exclusions and time limits persist when asking for more',async()=>{
  const a=await run('Give me vegetarian dinner options without paneer in 22 minutes');
  const b=await run('More please',a.state);
  for(const result of [a,b])for(const option of result.choices.dinner){
    assert.ok(option.minutes<=22);
    assert.doesNotMatch(option.name,/paneer|egg/i);
  }
});
test('public worklet ignores low-level playback, detects interruption and ends after a pause',()=>{
  let Processor;
  const events=[];
  class AudioWorkletProcessor {
    port={postMessage:e=>events.push(e)};
  }
  vm.runInNewContext(readFileSync(new URL('../public/call-microphone.js',import.meta.url),'utf8'),{
    AudioWorkletProcessor,registerProcessor:(_,p)=>{Processor=p;},sampleRate:16000,Float32Array
  });
  const mic=new Processor();
  const sound=(n,v)=>{for(let i=0;i<n;i++)mic.process([[new Float32Array(160).fill(v)]]);};
  mic.port.onmessage({data:'speaking'});
  sound(70,0.01);
  assert.equal(events.length,0);
  sound(35,0.15);
  assert.equal(events[0].interrupt,true);
  sound(100,0);
  assert.ok(events[1].recording.length>8000);
  sound(100,0.2);
  assert.equal(events.length,2);
});

test('a recommendation can be accepted by reference without changing the other meals',async()=>{
  const a=await run('suggest dinner options');
  const b=await run('Which is quickest?',a.state);
  assert.equal(b.state.action,'talk');
  assert.deepEqual(a.selected,b.selected);
  assert.equal(b.state.recommended,a.choices.dinner[0].id);
  const c=await run("Let's go with that",b.state);
  assert.deepEqual(c.selected,{breakfast:1,lunch:2,dinner:b.state.recommended});
  const d=await run("I'll pick option 2",a.state);
  assert.equal(d.selected.dinner,a.choices.dinner[1].id);
});
test('a rejected list stays out of rotation and exhaustion never silently recycles it',async()=>{
  const first=await run('Dinner ideas');
  const seen=first.state.choices.dinner.slice();
  let state=first.state;
  for(const request of ["I don't like any of those",'other options','more','more','more']){
    const next=await run(request,state);
    assert.deepEqual(next.selected,first.selected);
    for(const m of next.choices.dinner){
      assert.ok(!seen.includes(m.id));
      seen.push(m.id);
    }
    state=next.state;
  }
  assert.equal(seen.length,meals.length-3);
  assert.deepEqual(state.choices.dinner,[]);
});
test('an echo from the model is suppressed, and a question leaves the plan alone',async t=>{
  const last="Let's have Palak Paneer.";
  const calls=[];
  t.mock.method(globalThis,'fetch',async(_,request)=>{
    calls.push(JSON.parse(request.body).messages);
    return Response.json({choices:[{message:{content:last}}]});
  });
  const reply=await run('How long does dinner take?',undefined,{key:'mock',history:['You · Dinner please','Hearth · '+last]});
  assert.deepEqual(reply.selected,{breakfast:1,lunch:2,dinner:3});
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].map(m=>m.role),['system','user','assistant','user']);
  assert.notEqual(reply.reply,last);
  assert.match(reply.reply,/14 minutes/);
});
test('changing dinner keeps breakfast and lunch and allows rejecting an ingredient',async()=>{
  const a=await run("Keep breakfast and lunch but change dinner");
  assert.equal(a.selected.breakfast,1);
  assert.equal(a.selected.lunch,2);
  assert.notEqual(a.selected.dinner,3);
  const b=await run("I don't like paneer",a.state);
  assert.ok(b.state.avoid.includes('paneer'));
  assert.ok(b.choices.dinner.every(m=>!m.name.includes('Paneer')));
});

test('streamed calls show what was heard, then the draft, then audio',async t=>{
  process.env.NODE_ENV='test';
  process.env.DB_PATH=':memory:';
  delete process.env.GNANI_API_KEY;
  delete process.env.VERCEL;
  const {once}=await import('node:events');
  const {default:app}=await import('../server/index.js');
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const root='http://127.0.0.1:'+server.address().port+'/api/';
  const {token}=await (await fetch(root+'auth/demo',{method:'POST'})).json();
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now()+86400000);
  const post=async accept=>fetch(root+'call/turn',{method:'POST',headers:{Accept:accept,'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({date,language:'en-IN',text:'Dinner options'})});
  const events=(await (await post('application/x-ndjson')).text()).trim().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(events.map(e=>e.type),['heard','reply','audio']);
  assert.equal(events[1].turn.choices.dinner.length,3);
  const json=await (await post('application/json')).json();
  assert.deepEqual(json,{...events[1].turn,audio:null});
});

test('a vague speed preference cannot turn into an invented time limit',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify({
    focus:'dinner',action:'options',maxMinutes:14
  })}}]}));
  const a=await run('I am tired. Can you suggest quick dinner options?',undefined,{key:'mock'});
  assert.equal(a.state.times.dinner,0);
  assert.equal(a.choices.dinner.length,3);
  assert.ok(a.reply.includes('keep it easy'));
  const b=await run('more',a.state);
  assert.equal(b.choices.dinner.length,3);
});
test('no matches blocks invented dishes and the caller can revisit the list',async t=>{
  const a=await run('dinner options',undefined,{meals:meals.slice(0,6)});
  t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:"Chole Bhature, Pizza, Pesto Pasta?"}}]}));
  const b=await run('three more options',a.state,{key:'mock',meals:meals.slice(0,6)});
  assert.doesNotMatch(b.reply,/Pizza/);
  assert.equal(b.state.exhausted,true);
  const c=await run('yes',b.state,{meals:meals.slice(0,6)});
  assert.deepEqual(c.state.choices.dinner,a.state.choices.dinner);
  assert.deepEqual(c.selected,a.selected);
});
