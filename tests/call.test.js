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
