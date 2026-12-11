import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {voiceLanguage} from '../server/mealSpeech.js';
import {appLanguage} from '../server/languages.js';
import {localPlan} from '../server/kitchenPlanner.js';
import {en} from '../src/i18n/en.ts';
import {hi} from '../src/i18n/hi.ts';
import {kn} from '../src/i18n/kn.ts';
import {te} from '../src/i18n/te.ts';
import {ta} from '../src/i18n/ta.ts';

const languages = {en,hi,kn,te,ta};
const meals = [
  ['breakfast','Masala Dosa'],['lunch','Curd Rice'],['dinner','Roti'],['dinner','Tomato Basil Pasta']
].map(([slot,name],i)=>({id:i+1,name,slot,minutes:20,allergens:[],ingredients:[],missing:[]}));

function strings(obj, prefix=''){
  return Object.entries(obj).flatMap(([key,value])=>{
    if(typeof value==='object') return strings(value,prefix+key+'.');
    assert.ok(value.trim());
    return [prefix+key];
  }).sort();
}

for (const [code, dict] of Object.entries(languages)) {
  test(code+' has complete labels and can change dinner independently',()=>{
    assert.deepEqual(strings(dict),strings(en));
    const locale=code+'-IN';
    assert.equal(voiceLanguage(locale),locale);
    const previous={breakfast:meals[0],lunch:meals[1],dinner:meals[2]};
    const next=localPlan(dict.call.dinner,meals,previous,locale);
    assert.deepEqual(next.plan,{breakfast:1,lunch:2,dinner:4});
    assert.ok(next.reply.includes('Pasta'));
  });
}

test('unsupported language preferences reset to English',()=>{
  assert.equal(appLanguage('es'),'en');
  assert.equal(voiceLanguage('es-ES'),null);
});

test('demo sessions and account language edits persist', async t=>{
  process.env.DB_PATH=':memory:';
  delete process.env.GNANI_API_KEY;
  delete process.env.VERCEL;
  process.env.NODE_ENV='test';
  const {default:app}=await import('../server/index.js');
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  async function api(path,method,body,token) {
    const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/auth/'+path,{
      method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token||'')},
      body:body && JSON.stringify(body)
    });
    return {status:response.status,...await response.json()};
  }
  for (const language of Object.keys(languages)) {
    const demo=await api('demo','POST',{language});
    assert.equal(demo.user.language,language);
    const updated=await api('language','PATCH',{language:'ta'},demo.token);
    assert.equal(updated.user.language,'ta');
    assert.equal((await api('me','GET',null,demo.token)).user.language,'ta');
    assert.equal((await api('language','PATCH',{language:'es'},demo.token)).status,400);
  }
});
