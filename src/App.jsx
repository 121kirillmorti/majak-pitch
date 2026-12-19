import { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { MiniSim } from './ChatSim.jsx';

gsap.registerPlugin(ScrollTrigger);

const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Телефоны и планшеты без мыши: WebGL не грузим, показываем статичную картинку
const LITE = window.matchMedia('(max-width: 820px), (hover: none) and (max-width: 1100px)').matches;
const TITLES = ['Маяк', 'Проблема', 'Решение', 'Путь сигнала', 'Как работает', 'Управление', 'Для кого', 'Пилот', 'clasp', 'clasp: возможности', 'clasp: инструменты'];
const IMG = (f) => `${import.meta.env.BASE_URL}clasp/${f}.webp`;
// TODO: заменить на реальный Telegram команды (без @)
const TG = 'majak_pilot';

const I = {
  eye: <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />,
  hide: <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />,
  bell: <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9Zm4.3 13a2 2 0 0 0 3.4 0" />,
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[name]}</svg>
);

// Карточка-«телефон» из «Орбиты»: вместо друзей — три действия Маяка
const ACTIONS = [
  { icon: 'eye', n: 'Видит', s: 'оскорбления, угрозы, мемы', d: 'травля', t: 'сразу', tone: 'warm' },
  { icon: 'hide', n: 'Скрывает', s: 'без публичного позора', d: 'тихо', t: 'в чате' },
  { icon: 'bell', n: 'Сигналит', s: 'классруку, с контекстом', d: 'приватно', t: 'в личку' },
];

// Liquid Glass из «Орбиты»: SVG-преломление + блик, который следует за курсором
function Glass({ as: Tag = 'div', className = '', children, ...rest }) {
  const ref = useRef(null);
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    ref.current.style.setProperty('--mx', `${e.clientX - r.left}px`);
    ref.current.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  return <Tag ref={ref} onPointerMove={move} className={`glass ${className}`} {...rest}>{children}</Tag>;
}

// Статичная картинка роя для мобильных
function SwarmStill({ calm }) {
  const pts = [[120, 90], [210, 60], [300, 110], [90, 190], [190, 170], [280, 200], [370, 160], [150, 270], [250, 280], [340, 260], [60, 120], [400, 90]];
  const links = [[0, 1], [1, 2], [0, 4], [3, 4], [4, 5], [2, 6], [5, 6], [3, 7], [7, 8], [8, 9], [5, 9], [0, 10], [10, 3], [2, 11], [6, 11], [4, 8]];
  return (
    <svg className="still" viewBox="0 0 460 340" aria-hidden="true">
      {links.map(([a, b], i) => (
        <path key={i} d={`M${pts[a]} Q${(pts[a][0] + pts[b][0]) / 2},${Math.min(pts[a][1], pts[b][1]) - 24} ${pts[b]}`} />
      ))}
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 4 ? 0 : 3.2} />)}
      <circle className={`alert ${calm ? 'calm' : ''}`} cx="190" cy="170" r="9" />
    </svg>
  );
}

export default function App() {
  const root = useRef(null);
  const canvas = useRef(null);
  const scene = useRef(null);
  const activeRef = useRef(0);
  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(false);
  const [contact, setContact] = useState('');
  const [sent, setSent] = useState(false);

  // Lazy-загрузка three.js: отдельный чанк, только на десктопе, после первой отрисовки
  useEffect(() => {
    if (LITE) return;
    let api, dead = false;
    const start = () => import('./scene.js').then(({ mountScene }) => {
      if (dead) return;
      api = mountScene(canvas.current, { animate: !REDUCE });
      scene.current = api; setReady(true);
    });
    const id = window.requestIdleCallback ? requestIdleCallback(start, { timeout: 700 }) : setTimeout(start, 150);
    return () => { dead = true; window.cancelIdleCallback?.(id); api?.dispose(); };
  }, []);

  // Как в «Орбите»: 3D следует за прокруткой всей страницы (GSAP ScrollTrigger → progress 0..1)
  useEffect(() => {
    if (!ready) return;
    const st = ScrollTrigger.create({
      trigger: root.current.querySelector('main'), start: 'top top', end: 'bottom bottom',
      onUpdate: (self) => scene.current?.setProgress(self.progress),
    });
    scene.current.setProgress(st.progress);
    return () => st.kill();
  }, [ready]);

  // Появление секций (.reveal → .in, как в «Орбите») и активная точка — через ScrollTrigger
  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.utils.toArray('.screen').forEach((el, i) => {
        ScrollTrigger.create({
          trigger: el, start: 'top 65%', end: 'bottom 35%',
          toggleClass: { targets: el.querySelectorAll('.reveal'), className: 'in' },
          onToggle: ({ isActive }) => { if (isActive) { activeRef.current = i; setActive(i); } },
        });
      });

      if (REDUCE) return;
      const st = (trigger, start, end, scrub = 0.6) => ({ trigger, start, end, scrub });

      // «Маяк» на первом экране: при прокрутке растёт и растворяется
      gsap.to('.hero h1', { scale: 2.6, letterSpacing: '0.12em', opacity: 0, ease: 'sine.in', scrollTrigger: st('.hero', 'top top', 'bottom top', 1) });

      // 32%: сначала тихо, потом резко разлетается в стороны + счётчик 0 → 32
      const num = document.querySelector('.stat-num');
      if (num) {
        gsap.fromTo(num, { scale: 0.5, letterSpacing: '-0.14em', transformOrigin: '0% 60%' },
          { scale: 1, letterSpacing: '0.05em', ease: 'sine.inOut', scrollTrigger: st('#problem', 'top bottom', 'top 15%', 1.2) });
        const c = { v: 0 };
        gsap.to(c, { v: 32, ease: 'power2.out', scrollTrigger: st('#problem', 'top 85%', 'top 25%', 1), onUpdate: () => { num.textContent = `${Math.round(c.v)}%`; } });
      }

      // Заголовки: буквы сжаты → резко раскрываются
      gsap.utils.toArray('.screen:not(.hero) h2:not(.stat-num)').forEach((h) => {
        gsap.fromTo(h, { letterSpacing: '-0.1em', scale: 0.9, opacity: 0.35, transformOrigin: h.closest('.center') ? '50% 50%' : '0% 50%' },
          { letterSpacing: '-0.02em', scale: 1, opacity: 1, ease: 'power2.out', scrollTrigger: st(h, 'top 100%', 'top 45%', 1.2) });
      });

      // Пункты списков выезжают по очереди
      gsap.utils.toArray('.more p, .facts span, .li, .stat, .node').forEach((el, k) => {
        gsap.fromTo(el, { x: -40, opacity: 0 }, { x: 0, opacity: 1, ease: 'power2.out', scrollTrigger: st(el, 'top 98%', 'top 65%', 1) });
      });

      // clasp: веер скриншотов раскрывается, сетка скриншотов собирается
      const fan = gsap.utils.toArray('.fan img');
      fan.forEach((img, k) => {
        gsap.fromTo(img, { rotate: 0, xPercent: 0, y: 60, opacity: 0.2 },
          { rotate: (k - 1) * 9, xPercent: (k - 1) * 62, y: Math.abs(k - 1) * 26, opacity: 1, ease: 'power2.out', scrollTrigger: st('#clasp-features', 'top 85%', 'top 15%', 1) });
      });
      gsap.utils.toArray('.grid4 img').forEach((img, k) => {
        gsap.fromTo(img, { scale: 0.6, rotate: k % 2 ? 8 : -8, opacity: 0 },
          { scale: 1, rotate: 0, opacity: 1, ease: 'power2.out', scrollTrigger: st('#clasp-tools', 'top 90%', 'top 30%', 1) });
      });
      gsap.fromTo('.clasp-logo', { scale: 0.3, rotate: -90 }, { scale: 1, rotate: 0, ease: 'power2.out', scrollTrigger: st('#clasp', 'top 95%', 'top 30%', 1) });

      // «Спасибо!» вырастает из маленького и резко раскрывается
      gsap.fromTo('.thanks', { scale: 0.25, letterSpacing: '-0.15em' }, { scale: 1, letterSpacing: '0em', ease: 'sine.inOut', scrollTrigger: st('.thanks', 'top 100%', 'top 50%', 1.2) });
    }, root);
    return () => ctx.revert();
  }, []);

  const go = useCallback((i) => {
    const n = Math.max(0, Math.min(TITLES.length - 1, i));
    root.current.querySelectorAll('.screen')[n].scrollIntoView({ behavior: REDUCE ? 'auto' : 'smooth' });
  }, []);

  // Основная навигация — колесо мыши / свайп. Запасная: стрелки, пробел, PgUp/PgDn; F — полный экран
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input')) return;
      const k = e.key;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(k)) { e.preventDefault(); go(activeRef.current + 1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) { e.preventDefault(); go(activeRef.current - 1); }
      else if (/^[fFаА]$/.test(k)) document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const submit = (e) => {
    e.preventDefault();
    const text = `Здравствуйте! Хотим пилот «Маяка» в нашей школе.\nКонтакт: ${contact}`;
    window.open(`https://t.me/${TG}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    setSent(true);
  };

  return (
    <div ref={root}>
      <svg className="svg-defs" aria-hidden="true">
        <filter id="liquid" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="4" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="2.5" result="soft" />
          <feDisplacementMap in="SourceGraphic" in2="soft" scale="46" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      {LITE
        ? <div className="still-wrap"><SwarmStill calm={active >= 2} /></div>
        : <canvas ref={canvas} className={`globe ${ready ? 'ready' : ''}`} aria-hidden="true" />}
      <div className="space" aria-hidden="true"><i /><i /><i /></div>
      <div className="vignette" />
      {!LITE && !ready && <div className="loader"><span />Зажигаем маяк…</div>}

      <main>
        <section id="top" className="screen hero">
          <div className="reveal center">
            <Glass className="pill">Бот-модератор школьных чатов · Telegram</Glass>
            <h1>Маяк</h1>
            <p className="lead">Спокойствие в каждом классе</p>
            <p className="sub">Следит за чатом класса, тихо гасит травлю и помогает учителю — без слежки и публичного позора.</p>
            <div className="row">
              <a href="#join" className="btn btn-black">Запустить пилот</a>
              <a href="#how" className="btn btn-ghost">Как это работает ↓</a>
            </div>
            <div className="facts"><span>Работает 24/7</span><span>Только чат класса</span><span>Без рекламы</span><span>Настройка за 5 минут</span></div>
          </div>
          <div className="scroll-hint">Листай — маяк включится</div>
        </section>
        {/* ЭКРАН 1 (~8 сек)
            Спикер 1: «Мы — команда „Маяка“. Это бот-модератор школьных чатов в Telegram.»
            Спикер 2: «Наша идея простая: спокойствие в каждом классе.» */}

        <section id="problem" className="screen left">
          <div className="reveal col">
            <span className="kicker">01 · Проблема</span>
            <h2 className="stat-num">32%</h2>
            <p className="lead">учеников травили сверстники за последний месяц.</p>
            <p className="punch">А чат класса учитель не видит.</p>
            <p className="sub">Оскорбления, обидные стикеры и травля всем классом происходят там, куда взрослые не заглядывают.</p>
            <div className="more">
              <p>Обидные стикеры и мемы пересылают дальше — травля растёт за минуты.</p>
              <p>Ребёнок часто молчит: стыдно рассказать взрослым.</p>
              <p>Учитель узнаёт последним, когда уже поздно.</p>
            </div>
            <div className="chips"><Glass className="chip">ЮНЕСКО, 2019</Glass><Glass className="chip">Чат класса</Glass><Glass className="chip">Поздно узнают</Glass></div>
          </div>
        </section>
        {/* ЭКРАН 2 (~10 сек). Источник: UNESCO, «Behind the numbers: Ending school violence and bullying», 2019 —
            32% учеников хотя бы раз за последний месяц подвергались травле со стороны сверстников.
            Спикер 1: «По данным ЮНЕСКО, почти каждого третьего ученика травят сверстники — хотя бы раз в месяц.»
            Спикер 2: «И всё чаще это происходит в чате класса, куда учитель не заглядывает.» */}

        <section id="solution" className="screen right">
          <div className="reveal col">
            <span className="kicker">02 · Решение</span>
            <h2>Тихо, без позора</h2>
            <p className="sub">«Маяк» не наказывает публично. Он убирает удар и даёт взрослому шанс вмешаться вовремя.</p>
            <Glass className="phone">
              <div className="phone-top"><b>Чат 7 «Б»</b><span>Маяк включён</span></div>
              {ACTIONS.map((a) => (
                <div className="friend" key={a.n}>
                  <div className={`ava ${a.tone || ''}`}><Icon name={a.icon} /><i /></div>
                  <div className="fi"><b>{a.n}</b><span>{a.s}</span></div>
                  <div className="fd"><b>{a.d}</b><span>{a.t}</span></div>
                </div>
              ))}
            </Glass>
            <p className="note">Никаких публичных разборов: ни ученик, ни класс не узнают, кто попал в сигнал.</p>
          </div>
        </section>
        {/* ЭКРАН 3 (~10 сек) — здесь тревожный оранжевый узел в 3D гаснет
            Спикер 1: «„Маяк“ замечает оскорбления, угрозы, обидные стикеры и травлю одного ученика группой.»
            Спикер 2: «Он тихо скрывает сообщение и пишет классному руководителю — без публичного позора.» */}

        <section id="chat" className="screen left">
          <div className="reveal col">
            <span className="kicker">03 · Путь сигнала</span>
            <h2>От обидного сообщения до учителя — 2 секунды</h2>
            <p className="sub">Пока класс общается как обычно, «Маяк» тихо читает поток. Как только кого-то задевают — сигнал уходит по цепочке.</p>
            <div className="flow" aria-hidden="true">
              <Glass className="node"><b>💬 Сообщение</b><span>«ты тупой 🤡»</span></Glass>
              <div className="wire"><i /></div>
              <Glass className="node hot"><b>🛡 Маяк</b><span>скрывает за секунду</span></Glass>
              <div className="wire"><i /></div>
              <Glass className="node"><b>🔔 Классрук</b><span>сигнал + контекст</span></Glass>
            </div>
            <div className="more">
              <p>Понимает сленг, эмодзи-намёки и травлю группой одного ученика.</p>
              <p>Учитель видит цитату, участников и историю — без скриншотов от детей.</p>
              <p>Класс не видит разборов: никто не опозорен, конфликт не разгорается.</p>
            </div>
            <div className="facts"><span>~2 сек до сигнала</span><span>0 публичных разборов</span><span>Каждый случай в истории</span></div>
          </div>
        </section>
        {/* ЭКРАН 4 — путь сигнала (~7 сек)
            Спикер 1: «Вот путь сигнала: обидное сообщение — „Маяк“ — классный руководитель.»
            Спикер 2: «На всё уходит пара секунд, и никто в классе не опозорен.» */}

        <section id="how" className="screen glow-screen">
          <div className="reveal center">
            <span className="kicker">04 · Как работает</span>
            <h2 className="big">Три тихих шага</h2>
            <div className="stats">
              <Glass className="stat"><b>1 · Читает</b><span>только чат класса</span></Glass>
              <Glass className="stat"><b>2 · Скрывает</b><span>обидное сообщение</span></Glass>
              <Glass className="stat"><b>3 · Пишет</b><span>классруку с контекстом</span></Glass>
            </div>
            <p className="sub">Учитель видит цитату и участников — и сам решает, как поговорить с детьми.</p>
            <div className="facts"><span>Сигнал за секунды</span><span>Цитата и контекст</span><span>Решение за учителем</span><span>История случаев</span></div>
            <p className="note">«Маяк» не ставит оценок и не наказывает — он даёт взрослому вовремя узнать и спокойно помочь.</p>
          </div>
        </section>
        {/* ЭКРАН 5 (~8 сек)
            Спикер 1: «Бот работает только в чате класса и по правилам, которые задаёт школа.»
            Спикер 2: «Учитель получает сигнал с контекстом и сам решает, как поговорить с детьми.» */}

        <section id="admin" className="screen right">
          <div className="reveal col">
            <span className="kicker">05 · Управление</span>
            <h2>Ботом управляет школа</h2>
            <p className="sub">Директор, классный руководитель и админ класса — у каждого свои права в простой панели.</p>
            <div className="list">
              <Glass className="li"><b>Директор</b><span>Правила для всей школы и отчёты по классам.</span></Glass>
              <Glass className="li"><b>Классный руководитель</b><span>Сам рассылает домашку и объявления, добавляет учеников.</span></Glass>
              <Glass className="li"><b>Админ класса</b><span>Включает новые проверки и меняет уровень строгости.</span></Glass>
            </div>
            <div className="chips">
              {['/домашка', '/объявление', '+ ученик', 'Строгость: мягко', 'Новая проверка'].map((c, i) => (
                <Glass key={c} className={`chip ${i === 0 ? 'on' : ''}`}>{c}</Glass>
              ))}
            </div>
            <p className="note">Без программистов: всё настраивается кнопками прямо в Telegram.</p>
          </div>
        </section>
        {/* ЭКРАН 6 — управление (~8 сек)
            Спикер 1: «Ботом управляет сама школа: директор задаёт правила, классный руководитель рассылает домашку и добавляет учеников.»
            Спикер 2: «Админ класса включает новые проверки и выбирает строгость — без программистов.» */}

        <section id="privacy" className="screen left">
          <div className="reveal col">
            <span className="kicker">06 · Для кого и приватность</span>
            <h2>Свои правила у каждого класса</h2>
            <p className="sub">Школа задаёт правила, учитель — строгость. А ещё «Маяк» берёт на себя рутину класса.</p>
            <div className="more">
              <p>Не читает личные переписки — только группу, куда его добавили.</p>
              <p>Не продаёт данные и не показывает рекламу детям.</p>
            </div>
            <div className="list">
              <Glass className="li"><b>Школам</b><span>Строгость и модераторы под класс.</span></Glass>
              <Glass className="li"><b>Приватность</b><span>Только чат класса. Личку не читает.</span></Glass>
              <Glass className="li"><b>Родителям</b><span>Знают о боте заранее.</span></Glass>
              <Glass className="li"><b>Помощник класса</b><span>Сам присылает домашку в чат по расписанию.</span></Glass>
            </div>
            <div className="chips">
              {['Домашка в 16:00', 'Напоминания', 'Объявления учителя', 'Сводка за неделю', 'Тихий час 22:00–07:00'].map((c, i) => (
                <Glass key={c} className={`chip ${i === 0 || i === 4 ? 'on' : ''}`}>{c}</Glass>
              ))}
            </div>
          </div>
        </section>
        {/* ЭКРАН 7 (~8 сек)
            Чип «Тихий час» — идея от команды: ночью бот переводит чат класса в режим тишины.
            Спикер 1: «Каждому классу — свои правила и модераторы. А ещё „Маяк“ — помощник: сам присылает домашку в чат, напоминает и делает сводку за неделю.»
            Спикер 2: «Ночью включается „Тихий час“. Личные переписки бот не читает, а родители знают о нём заранее.» */}

        <section id="join" className="screen join">
          <div className="reveal center">
            <h2 className="big">Пилот в вашей школе</h2>
            <p className="lead">Начнём с одного класса.</p>
            {/* «сводка через месяц» — предложение формата пилота, уточнить с командой */}
            <p className="sub">Настроим правила вместе со школой и через месяц покажем сводку: что изменилось в чате.</p>
            <div className="facts"><span>1 класс на старте</span><span>Правила вместе со школой</span><span>Сводка через месяц</span></div>
            <p className="thanks">Спасибо!</p>
            <p className="sub">Спокойствие в каждом классе — с «Маяком».</p>
            <MiniSim />
            <p className="note">Попробуйте: напишите в чат что-нибудь грубое — «Маяк» удалит это за секунду.</p>
          </div>
          <footer>
            <span>Маяк · спокойствие в каждом классе</span>
            <a href={`https://t.me/${TG}`} target="_blank" rel="noopener">t.me/{TG} ↗</a>
          </footer>
        </section>
        {/* ЭКРАН 8 (~6 сек)
            Спикер 1: «Мы ищем школу для пилота — начнём с одного класса.»
            Спикер 2: «Напишите нам, покажем бота вживую. Спасибо!» */}

        {/* ———————————— ПРОЕКТ 2: clasp ———————————— */}
        <section id="clasp" className="screen clasp-hero">
          <div className="reveal center">
            <img className="clasp-logo" src={IMG('logo')} alt="Логотип clasp" width="140" height="140" />
            <Glass className="pill">Проект 2 · Android · Kotlin + Jetpack Compose</Glass>
            <h2 className="big clasp-title">clasp</h2>
            <p className="lead">Вся школа в одном удобном приложении</p>
            <p className="sub">Неофициальный клиент BilimClass для Android: расписание, оценки, домашка и аналитика — быстро, красиво и офлайн.</p>
            <div className="facts"><span>Material 3 Expressive</span><span>Русский и казахский</span><span>Работает офлайн</span><span>Тёмная тема и AMOLED</span></div>
          </div>
        </section>
        {/* ЭКРАН 9 — clasp (~8 сек)
            Спикер 1: «Второй наш проект — clasp, удобный клиент электронного дневника BilimClass для Android.»
            Спикер 2: «Расписание, оценки и домашка в одном красивом приложении, даже без интернета.» */}

        <section id="clasp-features" className="screen left clasp">
          <div className="reveal col">
            <span className="kicker">clasp · Возможности</span>
            <h2>Всё о школе — в кармане</h2>
            <p className="sub">Шесть вкладок: Главная, Расписание, Предметы, Аналитика, Рост и Ещё.</p>
            <div className="list">
              <Glass className="li"><b>Расписание со звонками</b><span>Текущий урок, обратный отсчёт до звонка и отметки о домашке.</span></Glass>
              <Glass className="li"><b>Оценки в процентах</b><span>Официальная шкала и веса ФО/СОР/СОЧ — видно, чего не хватает до «5».</span></Glass>
              <Glass className="li"><b>Песочница оценок</b><span>Прогноз четверти и планировщик: «сколько пятёрок нужно».</span></Glass>
            </div>
          </div>
          <div className="shots fan reveal" aria-label="Скриншоты clasp">
            <img src={IMG('home')} alt="clasp: главный экран" loading="lazy" />
            <img src={IMG('schedule')} alt="clasp: расписание" loading="lazy" />
            <img src={IMG('subjects')} alt="clasp: предметы" loading="lazy" />
          </div>
        </section>
        {/* ЭКРАН 10 — возможности (~8 сек)
            Спикер 1: «Расписание с отсчётом до звонка, оценки в процентах по официальной шкале.»
            Спикер 2: «А песочница оценок показывает, сколько пятёрок нужно до цели.» */}

        <section id="clasp-tools" className="screen right clasp">
          <div className="shots grid4 reveal" aria-label="Ещё скриншоты clasp">
            <img src={IMG('analytics')} alt="clasp: аналитика" loading="lazy" />
            <img src={IMG('growth')} alt="clasp: зона роста" loading="lazy" />
            <img src={IMG('ocr')} alt="clasp: распознавание учебника" loading="lazy" />
            <img src={IMG('books')} alt="clasp: библиотека" loading="lazy" />
          </div>
          <div className="reveal col">
            <span className="kicker">clasp · Инструменты и рост</span>
            <h2>Учиться проще</h2>
            <div className="more">
              <p>Аналитика: средние по предметам, динамика оценок, тепловая карта.</p>
              <p>Зона роста: цель на четверть, достижения и план домашки на неделю.</p>
              <p>OCR учебника прямо на телефоне — русский и казахский.</p>
              <p>PDF-библиотека и учебники с okulyk.kz внутри приложения.</p>
            </div>
            <div className="chips">
              {['Kotlin', 'Jetpack Compose', 'Clean Architecture', 'Room', 'Ktor', 'Tesseract OCR', 'Виджет'].map((c, i) => (
                <Glass key={c} className={`chip ${i < 2 ? 'on' : ''}`}>{c}</Glass>
              ))}
            </div>
            <p className="note">Безопасность: вход только через официальную страницу, сессия в зашифрованном хранилище, пароли не сохраняются. Проект независимый и неофициальный.</p>
          </div>
        </section>
        {/* ЭКРАН 11 — инструменты (~8 сек)
            Спикер 1: «Есть аналитика, зона роста и распознавание страницы учебника прямо на телефоне.»
            Спикер 2: «Вход только через официальный сайт, данные зашифрованы. Спасибо!» */}
      </main>

      <nav className="dots" aria-label="Экраны">
        {TITLES.map((t, i) => (
          <button key={t} className={i === active ? 'on' : ''} aria-label={`Экран ${i + 1}: ${t}`} aria-current={i === active ? 'step' : undefined} onClick={() => go(i)} />
        ))}
      </nav>
    </div>
  );
}
