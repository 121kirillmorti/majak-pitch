import { useEffect, useRef, useState } from 'react';

// Симулятор группы Telegram «7 Б» с ботом «Маяк» (для живого показа на питче).
// Логика повторяет bot/majak_bot.py: фильтр травли + команды учителя.
const BAD = /(дура|тупо|тупая|тупой|лох|урод|чмо|ничтож|заткн|ненавиж|убью|жирн|🤡)/i;
const HW = 'Домашка на завтра:\n• алгебра — № 214–216\n• литература — стр. 48, вопросы 1–3';
const SOS = /(мне плохо|помогите|не хочу жить|меня травят|меня бьют)/i;
const ASK_HW = /(что задали|что по домашке|какая домашка|домашка\?)/i;
const SPAM = /(https?:\/\/|t\.me\/|подпишись|заработок|казино)/i;
const now = () => new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

const SCRIPT = [
  { who: 'Маяк', bot: true, text: HW },
  { who: 'Даня', text: 'Кто решил 215? 🙏' },
  { who: 'Аня', text: 'Я, скину после школы' },
  { who: 'Петя', text: 'Даня, ты тупой, даже 215 не можешь 🤡' },
  { who: 'Мария Петровна', teacher: true, text: '/объявление Завтра экскурсия, сбор в 8:30 у входа' },
  { who: 'Ваня', text: 'Подпишись на мой канал t.me/free_money 💸' },
  { who: 'Лиза', text: 'Что задали по литературе?' },
  { who: 'Мария Петровна', teacher: true, text: '/сводка' },
];

export default function ChatSim() {
  const [msgs, setMsgs] = useState([{ who: 'Маяк', bot: true, text: 'Привет, 7 «Б»! Я слежу, чтобы в чате было спокойно, и присылаю домашку. Личные переписки не читаю.', t: '08:00' }]);
  const [dms, setDms] = useState([]);
  const [text, setText] = useState('');
  const stats = useRef({ hidden: 0, hw: 0 });
  const timers = useRef([]);
  const box = useRef(null);

  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' }); }, [msgs]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const handle = (m) => {
    const t = now();
    const out = [];
    if (m.bot) { stats.current.hw += m.text === HW ? 1 : 0; setMsgs((x) => [...x, { ...m, t }]); return; }
    const cmd = m.text.trim();
    if (cmd.startsWith('/домашка')) {
      out.push({ ...m, t }, { who: 'Маяк', bot: true, text: HW, t });
      stats.current.hw += 1;
    } else if (cmd.startsWith('/объявление')) {
      out.push({ who: 'Маяк', bot: true, text: '📌 Объявление от классного руководителя:\n' + (cmd.replace('/объявление', '').trim() || 'текст объявления'), t });
    } else if (cmd.startsWith('/сводка')) {
      const { hidden, hw } = stats.current;
      setDms((d) => [...d, { t, text: `Сводка за неделю, 7 «Б»: скрыто сообщений — ${hidden}, домашка отправлена — ${hw} раз(а), объявлений — 1.` }]);
      return;
    } else if (cmd.startsWith('/опрос')) {
      out.push({ ...m, t }, { who: 'Маяк', bot: true, text: '📊 Опрос: ' + (cmd.replace('/опрос', '').trim() || 'Во сколько собираемся?') + '\n▫️ Вариант А   ▫️ Вариант Б   (голосуйте реакцией)', t });
    } else if (SOS.test(cmd)) {
      out.push({ ...m, t }, { who: 'Маяк', bot: true, text: '💙 Ты не один. Классный руководитель уже знает и скоро напишет тебе лично.', t });
      setDms((d) => [...d, { t, text: `🚨 Срочно: ${m.who} пишет в 7 «Б»: «${cmd}». Похоже, нужна поддержка — свяжитесь сегодня.` }]);
    } else if (SPAM.test(cmd)) {
      out.push({ who: m.who, hidden: true, text: 'Спам или подозрительная ссылка скрыты «Маяком».', t });
    } else if (ASK_HW.test(cmd)) {
      stats.current.hw += 1;
      out.push({ ...m, t }, { who: 'Маяк', bot: true, text: HW, t });
    } else if (BAD.test(cmd)) {
      out.push({ who: m.who, hidden: true, text: 'Сообщение скрыто «Маяком»: оно может кого-то обидеть.', t });
      stats.current.hidden += 1;
      setDms((d) => [...d, { t, text: `Сигнал в 7 «Б». ${m.who}: «${cmd}». Сообщение скрыто, ученик не опозорен. Рекомендуем поговорить лично.` }]);
    } else {
      out.push({ ...m, t });
    }
    setMsgs((x) => [...x, ...out]);
  };

  const send = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    handle({ who: 'Вы', text });
    setText('');
  };

  const demo = () => {
    timers.current.forEach(clearTimeout);
    timers.current = SCRIPT.map((m, i) => setTimeout(() => handle(m), 900 + i * 1500));
  };

  return (
    <div className="sim">
      <div className="sim-chat glass">
        <div className="phone-top"><b>7 «Б» · группа</b><button type="button" className="sim-demo" onClick={demo}>▶ Демо</button></div>
        <div className="sim-msgs" ref={box}>
          {msgs.map((m, i) => (
            <div key={i} className={`bubble ${m.bot ? 'bot' : ''} ${m.hidden ? 'hidden' : ''} ${m.who === 'Вы' ? 'me' : ''}`}>
              <b>{m.bot ? 'Маяк 🤖' : m.who} · {m.t}</b>{m.text}
            </div>
          ))}
        </div>
        <form className="sim-input" onSubmit={send}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Напишите… /домашка, /опрос, /объявление, /сводка" aria-label="Сообщение в чат" />
          <button className="btn btn-black sm" type="submit">↑</button>
        </form>
      </div>
      <div className="sim-dm glass">
        <div className="phone-top"><b>Личка классрука</b><span>от Маяка</span></div>
        {dms.length === 0 && <p className="sim-empty">Пока тихо. Сигналы появятся здесь.</p>}
        {dms.map((d, i) => <div key={i} className="bubble dm"><b>Маяк · {d.t}</b>{d.text}</div>)}
      </div>
    </div>
  );
}
