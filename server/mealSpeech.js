import {locales} from './languages.js';

export function voiceLanguage(value) {
  return locales.includes(value) ? value : null;
}

export async function hearMeal(wav, language, key) {
  return (await transcribe(wav,language,key)).text;
}

export async function transcribe(wav, language, key) {
  const form = new FormData();
  form.set('audio_file', new Blob([wav], {type:'audio/wav'}), 'meal.wav');
  form.set('language_code', language);
  form.set('model', 'prisma-v3.0');
  const response = await fetch('https://api.vachana.ai/stt/v3', {
    method:'POST', headers:{'X-API-Key-ID':key}, body:form, signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('Speech recognition is unavailable. Check the Gnani project’s speech access or type your question.');
  const data = await response.json();
  return {text:typeof data.transcript === 'string' ? data.transcript.trim() : '',
    detected:voiceLanguage(data.detected_language_code)};
}

export async function speakMeal(meal, language, key) {
  const choices = {
    'te-IN': meal ? meal.name+' చేయవచ్చు. దాదాపు '+meal.minutes+' నిమిషాలు పడుతుంది.' : 'మీ అభ్యర్థనకు సరిపోయే వంట దొరకలేదు.',
    'ta-IN': meal ? meal.name+' செய்யலாம். சுமார் '+meal.minutes+' நிமிடங்கள் ஆகும்.' : 'உங்கள் விருப்பத்திற்கு ஏற்ற உணவு கிடைக்கவில்லை.',
    'kn-IN': meal ? `${meal.name} ಮಾಡಬಹುದು. ತಯಾರಿಗೆ ಸುಮಾರು ${meal.minutes} ನಿಮಿಷ ಬೇಕು.` : 'ನಿಮ್ಮ ಕೋರಿಕೆಗೆ ಹೊಂದುವ ಅಡುಗೆ ಸಿಗಲಿಲ್ಲ.',
    'hi-IN': meal ? `आप ${meal.name} बना सकते हैं। इसे बनाने में करीब ${meal.minutes} मिनट लगेंगे।` : 'आपके अनुरोध से मिलता हुआ व्यंजन नहीं मिला।',
    'en-IN': meal ? `Try ${meal.name}. It takes about ${meal.minutes} minutes to prepare.` : 'I could not find a dish that fits your request.'
  };
  return speakText(choices[language], language, key);
}

export async function speakText(reply, language, key) {
  try {
    const response = await fetch('https://api.vachana.ai/api/v1/tts/inference', {
      method:'POST', headers:{'X-API-Key-ID':key,'Content-Type':'application/json'}, signal:AbortSignal.timeout(7500),
      body:JSON.stringify({text:reply, language, voice:'Shivani', model:'timbre-v3.0', audio_config:{sample_rate:48000,container:'wav'}})
    });
    if (response.ok) {
      const wav = Buffer.from(await response.arrayBuffer());
      if (wav.toString('ascii', 8, 12) === 'WAVE') return {reply, audio:wav.toString('base64')};
    }
  } catch { /* The recommendation is still available as text. */ }
  return {reply, audio:null};
}