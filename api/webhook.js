import { createClient } from "@supabase/supabase-js";
import fetch from "node-fetch";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);

// Простая функция для парсинга тренировки "жим - 12"
function parseWorkout(text) {
  const normalized = text.toLowerCase().replace(/–|—|—/g, "-").replace(":", "-");
  const m = normalized.match(/([а-яa-z \-]+)[\-:\s]+(\d{1,3})/i);
  if (!m) return null;
  return { exercise: m[1].trim(), reps: parseInt(m[2], 10) };
}

// Логика расчета следующего подхода
function recommendNextReps(pastSets) {
  if (!pastSets || pastSets.length === 0) return 5;
  const last3 = pastSets.slice(0, 3).map(s => s.reps).filter(Boolean);
  const avg = last3.reduce((a, b) => a + b, 0) / last3.length;
  if (avg >= 10) return Math.round(avg) + 1;
  if (avg >= 6) return Math.round(avg);
  return Math.round(avg);
}

async function sendTelegram(chatId, text) {
  const url = `https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN}/sendMessage`;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text })
  });
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).send("Method Not Allowed");

  const update = req.body;
  if (!update.message) return res.status(200).send("No message");

  const msg = update.message;
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const username = msg.from.username || null;
  const first_name = msg.from.first_name || null;
  const last_name = msg.from.last_name || null;
  const text = (msg.text || "").trim();

  // Вставляем пользователя при первом запуске
  await supabase.from("users").upsert({ id: userId, username, first_name, last_name });

  // Обработка команды /start
  if (text.startsWith("/start")) {
    await sendTelegram(chatId, "Привет! Отправь упражнение и количество повторов, например: 'присед - 8'");
    return res.status(200).send("OK");
  }

  // Попробуем распарсить тренировку
  const parsed = parseWorkout(text);
  if (!parsed) {
    await sendTelegram(chatId, "Не понял формат. Пример: 'жим лёжа - 12' или '/progress' для статистики.");
    return res.status(200).send("OK");
  }

  const { exercise, reps } = parsed;

  // Сохраняем в Supabase
  await supabase.from("workouts").insert([{ user_id: userId, exercise, reps }]);

  // Получаем последние подходы
  const { data: lastSets } = await supabase
    .from("workouts")
    .select("*")
    .eq("user_id", userId)
    .ilike("exercise", exercise)
    .order("date", { ascending: false })
    .limit(5);

  const recommended = recommendNextReps(lastSets);

  let reply = `Записал: ${exercise} — ${reps} повторов.\n`;
  reply += `Рекомендуем на следующий подход: ${recommended} повторов.`;

  await sendTelegram(chatId, reply);

  res.status(200).send("OK");
}
