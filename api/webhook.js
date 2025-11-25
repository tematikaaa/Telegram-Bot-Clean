// CommonJS вариант
const fetch = require('node-fetch');
require('dotenv').config();

module.exports = async (req, res) => {
  // Проверка метода
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const update = req.body;

  // Если нет сообщения, просто ответить
  if (!update.message) return res.status(200).send('ok');

  const chatId = update.message.chat.id;
  const text = update.message.text || '';

  try {
    // Отправка сообщения обратно пользователю
    await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: `Ты написал: ${text}` })
    });
    res.status(200).send('ok');
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal Server Error');
  }
};
