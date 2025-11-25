// index.js — Telegram Progress Bot + Supabase + Hugging Face
const express = require('express');
const bodyParser = require('body-parser');
const fetch = require('node-fetch');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const HF_KEY = process.env.HF_KEY;
const PORT = process.env.PORT || 3000;

if (!TELEGRAM_TOKEN || !SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Не заданы необходимые переменные окружения. Проверь .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
const app = express();
app.use(bodyParser.json());

// Отправка сообщения в Telegram
async function sendTelegram(chatId, text) {
  const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown' })
  });
}

// Парсер текста тренировки
function parseWorkout(text) {
  const normalized = text.toLowerCase().replace(/–|—|—/g, '-').replace(':', '-');
  const m = normalized.match(/([а-яa-z \-]+)[\-:\s]+(\d{1,3})/i);
  if (!m) return null;
  const exercise = m[1].trim();
  const reps = parseInt(m[2], 10);
  return { exercise, reps };
}

// Получение последних подходов
async function getLastSets(userId, exercise, limit = 5) {
  const { data, error } = await supabase
    .from('workouts')
    .select('*')
    .eq('user_id', userId)
    .ilike('exercise', exercise)
    .order('date', { ascending: false })
    .limit(limit);
  if (error) { console.error('Supabase getLastSets error', error); return []; }
  return data;
}

// Логика прогрессии
function recommendNextReps(pastSets) {
  if (!pastSets || pastSets.length === 0) return 5;
  const last3 = pastSets.slice(0, 3).map(s => s.reps).filter(Boolean);
  const avg = last3.reduce((a,b)=>a+b,0)/last3.length;
  if (avg >=10) return Math.round(avg)+1;
  if (avg >=6) return Math.round(avg)+0;
  return Math.round(avg);
}

// Hugging Face ИИ (бесплатный)
async function askHF(prompt) {
  if (!HF_KEY) return null;
  try {
    const res = await fetch("https://api-inference.huggingface.co/models/eachadea/fastchat-7b-v1.0", {
      method: "POST",
      headers: { "Authorization": `Bearer ${HF_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ inputs: prompt })
    });
    const data = await res.json();
    return data[0]?.generated_text || null;
  } catch(e){ console.error('Hugging Face error',e); return null; }
}

// Webhook Telegram
app.post('/webhook', async (req,res)=>{
  try {
    const update=req.body;
    if(!update.message) return res.sendStatus(200);

    const msg = update.message;
    const chatId = msg.chat.id;
    const userId = msg.from.id;
    const username = msg.from.username||null;
    const first_name = msg.from.first_name||null;
    const last_name = msg.from.last_name||null;
    const text = (msg.text||'').trim();

    await supabase.from('users').upsert({ id:userId, username, first_name, last_name });

    if(text.startsWith('/start')) {
      await sendTelegram(chatId,'Привет! Отправь упражнение и количество повторов, например: "присед - 8"');
      return res.sendStatus(200);
    }

    const parsed = parseWorkout(text);
    if(!parsed){
      await sendTelegram(chatId,'Не понял формат. Пример: "жим лёжа - 12" или "/progress" для статистики.');
      return res.sendStatus(200);
    }

    const {exercise,reps}=parsed;
    const insertRes = await supabase.from('workouts').insert([{ user_id:userId, exercise, reps }]);
    if(insertRes.error) console.error('Insert error', insertRes.error);

    const lastSets = await getLastSets(userId,exercise,5);
    const recommended = recommendNextReps(lastSets);
    const hfAdvice = await askHF(`User ${userId} did recent sets for "${exercise}": ${lastSets.map(s=>s.reps).join(', ')}. Give a short 1-2 sentence recommendation about progression.`);

    let reply=`Записал: *${exercise}* — ${reps} повторов.\n`;
    reply+=`Рекомендуем на следующий подход: *${recommended}* повторов.\n`;
    if(hfAdvice) reply+=`Совет ИИ: ${hfAdvice}`;

    await sendTelegram(chatId,reply);
    return res.sendStatus(200);

  } catch(e){ console.error('Webhook error',e); return res.sendStatus(500); }
});

app.get('/', (req,res)=>res.send('Telegram Progress Bot is running.'));
app.listen(PORT,()=>console.log(`Server running on port ${PORT}`));
