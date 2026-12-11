import {voiceKey} from '../voiceAccess.js';
import {callAgent,detectLanguage} from '../callAgent.js';
import express from 'express';
import { db } from '../db.js';
import { requireAuth, requireHousehold, requireCookOrAdmin } from '../auth.js';
import { getHouseholdMembersWithAllergies } from './mealRoutes.js';
import { hydrateMeals, evaluateFeasibility, evaluateAllergySafety } from '../intelligence.js';
import { transcribe, speakText, voiceLanguage } from '../mealSpeech.js';

const router = express.Router();
router.use(requireAuth, requireHousehold);
const slots = ['breakfast','lunch','dinner'];
function tomorrow() {
  const next = new Date(Date.now() + 86400000);
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(next);
}
function catalog(household) {
  const members = getHouseholdMembersWithAllergies(household);
  const pantry = db.prepare('SELECT * FROM pantry_items WHERE household_id=?').all(household);
  const rows = db.prepare('SELECT * FROM meals WHERE household_id IS NULL OR household_id=? ORDER BY is_seeded, id LIMIT 180').all(household);
  return hydrateMeals(rows).filter(m => {
    const check = evaluateAllergySafety(m,members);
    return check.isSafeForAll && !check.safeWithOptionFor.length;
  }).map(m => ({id:m.id, name:m.name.slice(0,100), slot:m.category, minutes:m.prepTimeMins, allergens:m.allergens,
    ingredients:m.ingredients.slice(0,25).map(i=>i.name.slice(0,60)),
    missing:evaluateFeasibility(m,pantry).missingIngredients.slice(0,25).map(i=>i.name.slice(0,60))}));
}
function resolvePlan(input, meals) {
  return Object.fromEntries(slots.map(slot=>{
    const m = meals.find(m=>m.slot===slot && m.id===input?.[slot]);
    if(input?.[slot] != null && !m) throw Error('Unavailable dish');
    return [slot,m ? {id:m.id,name:m.name,minutes:m.minutes,missing:m.missing} : null];
  }));
}
const active = new Set();
router.post('/turn', async (req,res)=>{
  const {language, date, history, clip, text, plan} = req.body ?? {};
  if (date !== tomorrow() || !voiceLanguage(language)) return res.status(400).json({error:'Start a new call for tomorrow.'});
  const key = voiceKey(req);
  if (!key && clip) return res.status(503).json({error:'Use browser speech or type your request.'});
  const user = req.user.id;
  if(active.has(user)) return res.status(429).json({error:'Your previous turn is still processing.'});
  active.add(user);
  // Send the transcript and text as soon as each is ready, before synthesis.
  // Older clients still receive the original JSON response.
  const streaming=req.get('Accept')==='application/x-ndjson';
  function emit(data){
    if(!res.headersSent)res.set({'Content-Type':'application/x-ndjson','Cache-Control':'no-store, no-transform'});
    res.write(JSON.stringify(data)+'\n');
  }
  try {
    let detected;
    let heard = String(text ?? '').trim();
    if (clip) {
      if(typeof clip !== 'string' || clip.length > 1066730) return res.status(400).json({error:'Recording is too long.'});
      const wav = Buffer.from(clip,'base64');
      if(wav.length < 3244 || wav.toString('ascii',8,12)!=='WAVE') return res.status(400).json({error:'Please speak again.'});
      const transcript=await transcribe(wav,'indic-auto',key);
      heard=transcript.text;
      detected=transcript.detected;
    }
    if(!heard || heard.length>600) return res.status(422).json({error:'I missed that. Please repeat your request.'});
    const meals = catalog(req.user.householdId);
    const previous = resolvePlan(plan, meals);
    const locale=req.body.selection || req.body.optionsFor ? language : detectLanguage(heard, detected, language);
    if(streaming)emit({type:'heard',heard,language:locale});
    const pantry=db.prepare('SELECT name,quantity,unit FROM pantry_items WHERE household_id=? AND quantity>0 LIMIT 80').all(req.user.householdId);
    const {selected,choices,state,reply,engine}=await callAgent({
      heard,language:locale,previous,meals,history,state:req.body.state,key,pantry,selection:req.body.selection,optionsFor:req.body.optionsFor
    });
    const result = resolvePlan(selected, meals);
    const turn={heard,language:locale,plan:result,reply,choices,state,engine};
    if(streaming)emit({type:'reply',turn});
    const {audio}=key ? await speakText(reply,locale,key) : {audio:null};
    if(streaming){emit({type:'audio',audio});return res.end();}
    return res.json({...turn,audio});
  } catch {
    if(res.headersSent){emit({type:'error'});return res.end();}
    return res.status(502).json({error:'Speech recognition was unavailable. Try browser speech or type your request.'});
  } finally {active.delete(user);}
});
router.post('/save',(req,res)=>{
  const {date,plan}=req.body ?? {};
  if(date!==tomorrow()) return res.status(400).json({error:'Start a new plan for tomorrow.'});
  const h=req.user.householdId, u=req.user.id;
  db.exec('BEGIN IMMEDIATE');
  try {
    const valid=resolvePlan(plan,catalog(h));
    for(const slot of slots){
      if(!valid[slot]) throw Error('Choose all three meals before saving.');
      const existing=db.prepare('SELECT status FROM daily_meal_plans WHERE household_id=? AND plan_date=? AND slot=?').get(h,date,slot);
      if(['meal_finalised','meal_prepared'].includes(existing?.status)) throw Error('A meal is already locked for tomorrow.');
      db.prepare('DELETE FROM meal_preferences WHERE household_id=? AND plan_date=? AND slot=? AND user_id=?').run(h,date,slot,u);
      db.prepare('INSERT INTO meal_preferences(household_id,plan_date,slot,user_id,meal_id) VALUES(?,?,?,?,?)').run(h,date,slot,u,valid[slot].id);
      db.prepare("INSERT INTO daily_meal_plans(household_id,plan_date,slot,status) VALUES(?,?,?,'preferences_submitted') ON CONFLICT(household_id,plan_date,slot) DO UPDATE SET status='preferences_submitted'").run(h,date,slot);
    }
    db.exec('COMMIT');return res.json({ok:true});
  } catch(error){db.exec('ROLLBACK');return res.status(409).json({error:error.message});}
});
// A separate, explicit action keeps preferences independent of family purchases.
router.post('/groceries', requireCookOrAdmin, (req,res)=>{
  const h=req.user.householdId;
  if(req.body?.date!==tomorrow()) return res.status(400).json({error:'Refresh your plan.'});
  db.exec('BEGIN IMMEDIATE');
  try {
    const dishes=resolvePlan(req.body.plan,catalog(h));
    const totals=new Map();
    for(const dish of Object.values(dishes)){
      if(!dish) throw Error('Choose three meals first.');
      const items=db.prepare('SELECT ingredient_name AS name, quantity, unit FROM meal_ingredients WHERE meal_id=? AND is_optional=0').all(dish.id);
      for(const item of items){
        const key=item.name.toLowerCase()+'|'+item.unit;
        item.quantity+=totals.get(key)?.quantity ?? 0;
        totals.set(key,item);
      }
    }
    if(streaming)emit({type:'heard',heard,language:locale});
    const pantry=db.prepare('SELECT * FROM pantry_items WHERE household_id=?').all(h);
    const missing=evaluateFeasibility({ingredients:[...totals.values()]},pantry).missingIngredients;
    let added=0;
    for(const item of missing){
      const pending=db.prepare('SELECT id FROM shopping_list_items WHERE household_id=? AND lower(ingredient_name)=lower(?) AND is_checked=0').get(h,item.name);
      if(pending)continue;
      db.prepare('INSERT INTO shopping_list_items(household_id,ingredient_name,quantity,unit,added_by) VALUES (?,?,?,?,?)').run(h,item.name,item.shortfallQty,item.unit,req.user.id);
      added++;
    }
    db.exec('COMMIT');
    res.json({added});
  } catch(error){db.exec('ROLLBACK');res.status(409).json({error:'Recheck your meals before adding groceries.'});}
});
export default router;