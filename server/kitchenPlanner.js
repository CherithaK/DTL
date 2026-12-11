// Small, deterministic fallback when a speech or model subscription is unavailable.
const patterns = {
  breakfast: /breakfast|morning|ತಿಂಡಿ|ಬೆಳಗ್ಗೆ|नाश्त|ఉదయం|అల్పాహార|టిఫిన్|காலை|சிற்றுண்டி/,
  lunch: /lunch|afternoon|ಮಧ್ಯಾಹ್ನ|दोपहर|మధ్యాహ్న|மதிய/,
  dinner: /dinner|supper|evening|night|ರಾತ್ರಿ|रात|రాత్రి|இரவு/
};
const slots = Object.keys(patterns);
const aliases = [
  [/ಮಸಾಲೆ ದೋಸೆ|ದೋಸೆ|डोसा|దోశ|దోసె|దోస|தோசை|dosai|dosae/g,'dosa'], [/ಇಡ್ಲಿ|इडली|ఇడ్లీ|ఇడ్లి|இட்லி|idly/g,'idli'],
  [/ಪನೀರ್|पनीर|పనీర్|பனீர்/g,'paneer'], [/ಅನ್ನ|चावल|అన్నం|சாதம்/g,'rice'], [/ಪಾಸ್ತಾ|पास्ता|పాస్తా|பாஸ்தா/g,'pasta'],
  [/ಖಿಚಡಿ|खिचड़ी|కిచిడి|கிச்சடி/g,'khichdi'], [/ಬಿರಿಯಾನಿ|बिरयानी|బిర్యానీ|பிரியாணி|biriyani/g,'biryani']
];
export function requestedSlots(text) {
  return slots.filter(s=>patterns[s].test(text.toLowerCase()));
}
export function localPlan(input, meals, previous, language, proposed={}) {
  let q = input.toLowerCase();
  for (const [pattern,word] of aliases) q=q.replace(pattern,' '+word+' ');
  const max = q.match(/(\d+)\s*(?:min|ನಿಮಿಷ|मिनट|నిమిష|நிமிட)/);
  const quick = /quick|fast|light|easy|simple|ಬೇಗ|ಬೇಗನೆ|ಹಗುರ|जल्दी|हल्का|త్వరగా|తేలిక|விரைவா|சீக்கிர|எளிய/.test(q);
  const exclude = [...q.matchAll(/(?:without|avoid|no|skip|don't want)\s+([a-z]+)/g)].map(m=>m[1]);
  if (/vegetarian|\bveg\b|ಶಾಕಾಹಾರ|ಸಸ್ಯಾಹಾರ|शाकाहारी|శాకాహార|சைவ/.test(q)) exclude.push('egg','chicken','mutton','fish','meat');
  if (/vegan|dairy.free|no dairy/.test(q)) exclude.push('milk','paneer','curd','butter','ghee','cream','cheese','dairy');
  const words = (q.match(/[a-z]{3,}/g)||[]).filter(w=>!['for','and','with','the','make','change','tomorrow','all','plan','different','veg'].includes(w) && !exclude.includes(w));
  const swap = /swap|change|instead|different|another|replace|ಬದಲ|ಬೇರೆ|बदल|दूसर|మార్చ|వేరే|மாற்ற|வேறு/.test(q);
  const targets = requestedSlots(q.replace(/keep .*?(?:but |and )?(?=change|swap|replace|give me)/,''));
  const specificSwap=q.match(/(?:change|swap|replace|different|another|ಬದಲಿಸಿ|बदल)[^,.]{0,24}?(breakfast|lunch|dinner)/);
  if(specificSwap) targets.splice(0,targets.length,specificSwap[1]);
  const selected = {...previous};
  const complete = slots.every(s=>previous[s]);
  const changed = [];
  for (const slot of slots) {
    if (previous[slot] && targets.length && !targets.includes(slot)) continue;
    const choices = meals.filter(m=>m.slot===slot && (!swap || m.id!==previous[slot]?.id)
      && (!max || (targets.length===1 && !targets.includes(slot)) || m.minutes<=Number(max[1]))
      && !exclude.some(w=>[m.name,...m.ingredients,...m.allergens].join(' ').toLowerCase().includes(w)));
    const score = m => {
      const name = m.name.toLowerCase();
      const hits = words.filter(w=>name.includes(w)).length;
      return hits*150 - m.missing.length*5 - (quick ? m.minutes*4 : m.minutes*0.12)
        + (/south indian/.test(q) && /idli|dosa|sambar|rasam|lemon rice|curd rice|khichdi/.test(name) ? 65 : 0);
    };
    const best = choices.sort((a,b)=>score(b)-score(a))[0];
    const model = choices.find(m=>m.id===Number(proposed[slot]));
    // Use the model's selection within the validated catalogue, but a spoken
    // dish name or a request for the fastest dish takes precedence.
    const named = best && words.some(w=>best.name.toLowerCase().includes(w));
    const pick = named || quick ? best : (model || best);
    if (pick) {
      selected[slot] = pick;
      if(previous[slot]?.id!==pick.id) changed.push(slot);
    } else selected[slot]=null;
  }
  const names = slots.map(s=>selected[s]?.name).filter(Boolean);
  const revision = complete && changed.length===1 && names.length===3;
  const list = names.join(', ');
  const missing = slots.filter(s=>!selected[s]).join(' and ');
  const replies = {
    'en-IN': missing ? 'I couldn’t match '+missing+'. Try a different time or dish.'
      : revision ? 'How about '+selected[changed[0]].name+' for '+changed[0]+'? The other two meals stay the same.'
      : 'How about '+names[0]+' for breakfast, '+names[1]+' for lunch and '+names[2]+' for dinner? You can change any meal or tap Save.',
    'te-IN': missing ? 'మరొక ఎంపిక చెప్పండి.' : revision ? selected[changed[0]].name+' ఎలా ఉంటుంది? మిగతా రెండు అలాగే ఉంచాను.' : 'రేపటికి '+list+'. ఏదైనా మార్చాలా?',
    'ta-IN': missing ? 'வேறு விருப்பம் சொல்லுங்கள்.' : revision ? selected[changed[0]].name+' எப்படி இருக்கும்? மற்ற இரண்டையும் மாற்றவில்லை.' : 'நாளைக்கு '+list+'. ஏதாவது மாற்ற வேண்டுமா?',
    'kn-IN': missing ? 'ಇನ್ನೊಂದು ಆಯ್ಕೆ ಹೇಳಿ.' : 'ನಾಳೆಗೆ '+list+'. ಯಾವುದಾದರೂ ಊಟ ಬದಲಿಸಬೇಕಾ?',
    'hi-IN': missing ? 'कोई और विकल्प बताइए।' : 'कल के लिए '+list+'। क्या आप कुछ बदलना चाहेंगे?'
  };
  return {reply:replies[language].replaceAll(' & ', ', '),plan:Object.fromEntries(slots.map(s=>[s,selected[s]?.id??null]))};
}
