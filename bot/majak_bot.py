"""«Маяк» — прототип бота-модератора школьного чата (python-telegram-bot v21).

Запуск:
  1. Создайте бота у @BotFather, получите токен.
  2. pip install "python-telegram-bot[job-queue]>=21"
  3. MAJAK_TOKEN=<токен> python majak_bot.py
     Первый, кто напишет боту /start в личку, станет классным руководителем (получает сигналы).
  4. Добавьте бота в группу класса и дайте ему права администратора «Удалять сообщения».
     Права админа нужны ещё и затем, чтобы бот видел все сообщения группы (иначе privacy mode скрывает их).

Прототип: словарь вместо ML-модели. Личные переписки бот не читает — только группу, куда его добавили.
"""
import json
import os
import re
from pathlib import Path
from datetime import time

from datetime import datetime, timedelta

from telegram import BotCommand, BotCommandScopeAllGroupChats, BotCommandScopeAllPrivateChats, ChatPermissions, Update
from telegram.ext import Application, ChatMemberHandler, CommandHandler, ContextTypes, MessageHandler, TypeHandler, filters

TOKEN = os.environ["MAJAK_TOKEN"]
# Состояние (классрук и группа) переживает перезапуск
STATE_FILE = Path(__file__).with_name("state.json")
STATE = json.loads(STATE_FILE.read_text()) if STATE_FILE.exists() else {}
TEACHER = {"id": int(os.environ["TEACHER_ID"]) if os.environ.get("TEACHER_ID") else STATE.get("teacher")}


def save_state(**kw):
    STATE.update(kw)
    STATE_FILE.write_text(json.dumps(STATE))

# Оскорбления + корни русского мата (прототип; в продукте — ML-классификатор)
BAD = re.compile(
    r"(дура|тупо|тупая|тупой|лох|урод|чмо|ничтож|заткн|ненавиж|убью|жирн|идиот|дебил|даун|"
    r"ху[йеёияю]|пизд|мудак|мудил|гандон|долбо[её]б|пидор|пидр|шлюх|залуп)"
    # корень «еб» — только с начала слова (с приставками), чтобы не ловить «потребитель», «учебник»
    r"|(?<![а-яё])(?:на|за|вы|у|про|от|по|до|въ|отъ|разъ|съ)?[её]б(?:[аеуиыл]|н)"
    r"|(?<![а-яё])сук[аиу]|(?<![а-яё])бля",
    re.I,
)
# Только мат — для режима «мягко»
MAT = re.compile(
    r"(ху[йеёияю]|пизд|мудак|мудил|гандон|долбо[её]б|пидор|пидр|шлюх|залуп)"
    r"|(?<![а-яё])(?:на|за|вы|у|про|от|по|до|въ|отъ|разъ|съ)?[её]б(?:[аеуиыл]|н)"
    r"|(?<![а-яё])сук[аиу]|(?<![а-яё])бля",
    re.I,
)
SOS = re.compile(r"(мне плохо|помогите|меня травят|меня бьют|не хочу жить|никому не нужен)", re.I)
SPAM = re.compile(r"(https?://|t\.me/|подпишись|заработок|казино|ставки)", re.I)
DEFAULT_RULES = (
    "📜 Правила чата класса:\n"
    "1. Без мата и оскорблений — такие сообщения скрываются.\n"
    "2. Без спама и чужих ссылок.\n"
    "3. Если тебя обижают — ответь на сообщение командой /report, это анонимно.\n"
    "4. Личные переписки бот не читает."
)
WARN = {}  # предупреждения по ученикам
NAMES = {}  # id → имя, для списка предупреждений


def rules() -> str:
    return STATE.get("rules", DEFAULT_RULES)


def banned_hit(text: str) -> bool:
    low = text.lower()
    return any(w in low for w in STATE.get("banned", []))
HOMEWORK = {"text": STATE.get("hw", "Домашка ещё не задана.")}
STATS = {"hidden": 0, "homework": 0, "sos": 0, "spam": 0, "reports": 0}


def is_teacher(update: Update) -> bool:
    return bool(update.effective_user) and update.effective_user.id == TEACHER["id"]


async def start(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if update.effective_chat.type == "private" and TEACHER["id"] is None:
        TEACHER["id"] = update.effective_user.id
        save_state(teacher=TEACHER["id"])
        await update.message.reply_text("Вы назначены классным руководителем. Сигналы о травле будут приходить сюда.")
        return
    await update.message.reply_text("Привет! Я «Маяк». Слежу, чтобы в чате класса было спокойно, и присылаю домашку.")


async def homework(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if ctx.args and is_teacher(update):
        HOMEWORK["text"] = " ".join(ctx.args)
        ctx.bot_data["chat_id"] = update.effective_chat.id
    STATS["homework"] += 1
    await update.effective_chat.send_message("📚 Домашка:\n" + HOMEWORK["text"])


async def announce(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if is_teacher(update) and ctx.args:
        await update.effective_chat.send_message("📌 Объявление от классного руководителя:\n" + " ".join(ctx.args))


async def summary(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if is_teacher(update):
        await ctx.bot.send_message(TEACHER["id"], f"Сводка: скрыто сообщений — {STATS['hidden']}, домашка отправлена — {STATS['homework']}.")


async def moderate(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    msg = update.message
    if not msg or not msg.text:
        return
    if STATE.get("chat") != update.effective_chat.id:
        save_state(chat=update.effective_chat.id, chat_title=update.effective_chat.title)
    user, chat = msg.from_user, update.effective_chat
    # 1) просьба о помощи — бережно ответить и срочно сообщить учителю
    if SOS.search(msg.text):
        STATS["sos"] += 1
        await msg.reply_text("💙 Ты не один. Классный руководитель уже знает и скоро напишет тебе лично.")
        await notify(ctx, f"🚨 Срочно: {user.full_name} пишет в «{chat.title}»: «{msg.text}». Похоже, нужна поддержка.")
        return
    # 2) спам и чужие ссылки
    if SPAM.search(msg.text):
        STATS["spam"] += 1
        await safe_delete(msg)
        return
    # 3) мат / оскорбления (строгость настраивает учитель)
    pattern = MAT if STATE.get("strict") == "soft" else BAD
    if not (pattern.search(msg.text) or banned_hit(msg.text)):
        return
    STATS["hidden"] += 1
    hidden = "Сообщение скрыто." if await safe_delete(msg) else "Скрыть не удалось — дайте боту право «Удалять сообщения»."
    WARN[user.id] = WARN.get(user.id, 0) + 1
    NAMES[user.id] = user.full_name
    extra = ""
    if WARN[user.id] >= 3:
        WARN[user.id] = 0
        try:
            await ctx.bot.restrict_chat_member(chat.id, user.id, ChatPermissions(can_send_messages=False),
                                               until_date=datetime.now() + timedelta(minutes=10))
            await chat.send_message(f"🔇 {user.first_name}, пауза 10 минут. Остынь — потом продолжим.")
            extra = " Третье нарушение — тишина на 10 минут."
        except Exception:
            extra = " (Для паузы дайте боту право «Блокировать пользователей».)"
    else:
        await chat.send_message(f"⚠️ {user.first_name}, так в чате класса нельзя. Предупреждение {WARN[user.id]}/3.")
    await notify(ctx, f"Сигнал из «{chat.title}». {user.full_name}: «{msg.text}».\n{hidden}{extra} Рекомендуем поговорить лично.")


async def safe_delete(msg) -> bool:
    try:
        await msg.delete()
        return True
    except Exception:
        return False


async def notify(ctx, text):
    if TEACHER["id"] is None:
        print("Нет классного руководителя: напишите боту /start в личку", flush=True)
        return
    await ctx.bot.send_message(TEACHER["id"], text)


async def help_cmd(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if update.effective_chat.type == "private":
        await update.message.reply_text(
            "🛠 Команды классного руководителя (пишите мне сюда):\n"
            "• ДЗ <текст> — домашка в группу\n"
            "• Объявление <текст> — объявление в группу\n"
            "• Напомни через 10 мин <текст> — напоминание в группу\n"
            "• Опрос Вопрос? | Вариант 1 | Вариант 2 — голосование\n"
            "• Строгость мягко / строго — только мат или ещё и оскорбления\n"
            "• Правила <текст> — задать правила; «Правила» — показать; «Правила в чат» — опубликовать\n"
            "• Запретить слово <слово> / Разрешить слово <слово>\n"
            "• Расписание <текст> — сохранить расписание\n"
            "• Похвала <кого и за что> — похвала в группе\n"
            "• Закрыть чат / Открыть чат — режим «только чтение» на урок\n"
            "• Настроение — опрос настроения класса\n"
            "• Предупреждения / Сбросить предупреждения\n"
            "• Статистика — сводка по классу")
    else:
        await update.message.reply_text(
            "🤖 Я «Маяк». Команды:\n/hw — домашка\n/rules — правила чата\n"
            "/report — ответьте этой командой на обидное сообщение, учитель узнает анонимно\n"
            "/schedule — расписание\n/thanks — ответьте на сообщение, чтобы поблагодарить\n/mood — опрос настроения")


async def rules_cmd(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(rules())


async def report_cmd(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    """Ученик отвечает /report на обидное сообщение — команда исчезает, учитель получает жалобу."""
    msg = update.message
    await safe_delete(msg)
    target = msg.reply_to_message
    if not target:
        return
    STATS["reports"] += 1
    await notify(ctx, f"📨 Анонимная жалоба в «{update.effective_chat.title}» на {target.from_user.full_name}: «{target.text or '[медиа]'}».")


async def welcome(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    for m in update.message.new_chat_members:
        if not m.is_bot:
            await update.effective_chat.send_message(f"👋 Добро пожаловать, {m.first_name}!\n\n{rules()}")


async def schedule_cmd(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(STATE.get("schedule", "🗓 Расписание ещё не задано. Классный руководитель может прислать его боту: «Расписание …»."))


async def thanks_cmd(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    msg = update.message
    target = msg.reply_to_message
    if not target or target.from_user.id == msg.from_user.id:
        await msg.reply_text("Ответьте командой /thanks на сообщение одноклассника, которого хотите поблагодарить 💛")
        return
    STATS["thanks"] = STATS.get("thanks", 0) + 1
    await update.effective_chat.send_message(f"💛 {msg.from_user.first_name} благодарит {target.from_user.first_name}! Спасибо, что помогаешь классу.")


async def mood_poll(ctx, chat_id):
    await ctx.bot.send_poll(chat_id, "Как настроение в классе сегодня?", ["😄 Отлично", "🙂 Нормально", "😐 Так себе", "😔 Плохо"], is_anonymous=True)


async def mood_cmd(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    await mood_poll(ctx, update.effective_chat.id)


async def remind_job(ctx: ContextTypes.DEFAULT_TYPE):
    await ctx.bot.send_message(STATE.get("chat"), "⏰ Напоминание: " + ctx.job.data)


async def daily_homework(ctx: ContextTypes.DEFAULT_TYPE):
    chat_id = STATE.get("chat")
    if chat_id:
        STATS["homework"] += 1
        await ctx.bot.send_message(chat_id, "📚 Домашка на завтра:\n" + HOMEWORK["text"])


async def log_update(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    chat, user = update.effective_chat, update.effective_user
    text = update.message.text if update.message and update.message.text else ''
    print(f"[update] chat={chat.title if chat else '-'} ({chat.type if chat else '-'}) from={user.full_name if user else '-'}: {text[:60]}", flush=True)


async def on_my_status(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    m = update.my_chat_member
    print(f"[status] в «{m.chat.title}» бот теперь: {m.new_chat_member.status}", flush=True)
    if m.new_chat_member.status in ("member", "administrator"):
        save_state(chat=m.chat.id, chat_title=m.chat.title)


DZ = re.compile(r"^\s*(?:/dz|/дз|дз|домашка)\s*[:\-—]?\s*(.*)$", re.I | re.S)
ANN = re.compile(r"^\s*(?:/ann|объявление)\s*[:\-—]?\s*(.*)$", re.I | re.S)


async def private_text(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    """Классрук пишет боту в личку «ДЗ …» или «Объявление …» — бот публикует в группе класса."""
    if not is_teacher(update):
        await update.message.reply_text("Команды доступны только классному руководителю.")
        return
    text = update.message.text
    chat_id = STATE.get("chat")
    if not chat_id:
        await update.message.reply_text("Я ещё не знаю группу класса: добавьте меня туда и напишите в ней любое сообщение.")
        return
    if (m := DZ.match(text)):
        body = m.group(1).strip()
        if not body:
            await update.message.reply_text("Напишите так: ДЗ алгебра № 214–216")
            return
        HOMEWORK["text"] = body
        save_state(hw=body)
        STATS["homework"] += 1
        await ctx.bot.send_message(chat_id, "📚 Домашнее задание:\n" + body)
        await update.message.reply_text(f"✅ Отправил ДЗ в «{STATE.get('chat_title', 'группу')}».")
    elif (m := ANN.match(text)):
        body = m.group(1).strip()
        await ctx.bot.send_message(chat_id, "📌 Объявление от классного руководителя:\n" + body)
        await update.message.reply_text(f"✅ Объявление отправлено в «{STATE.get('chat_title', 'группу')}».")
    elif (m := re.match(r"^\s*напомни\s+через\s+(\d+)\s*(мин|минут|минуты|ч|час|часа|часов)\w*\s+(.+)$", text, re.I | re.S)):
        n, unit, body = int(m.group(1)), m.group(2).lower(), m.group(3).strip()
        delay = n * 3600 if unit.startswith("ч") else n * 60
        ctx.job_queue.run_once(remind_job, delay, data=body)
        await update.message.reply_text(f"⏰ Напомню в группе через {n} {unit}: «{body}».")
    elif (m := re.match(r"^\s*опрос\s+(.+)$", text, re.I | re.S)):
        parts = [x.strip() for x in m.group(1).split("|") if x.strip()]
        if len(parts) < 3:
            await update.message.reply_text("Формат: Опрос Вопрос? | Вариант 1 | Вариант 2")
            return
        await ctx.bot.send_poll(chat_id, parts[0], parts[1:11], is_anonymous=True)
        await update.message.reply_text("📊 Опрос опубликован в группе.")
    elif (m := re.match(r"^\s*строгость\s+(мягко|строго)", text, re.I)):
        mode = "soft" if m.group(1).lower() == "мягко" else "strict"
        save_state(strict=mode)
        await update.message.reply_text("🎚 Строгость: " + ("мягко — скрываю только мат." if mode == "soft" else "строго — скрываю мат и оскорбления."))
    elif re.match(r"^\s*правила\s+в\s+чат\s*$", text, re.I):
        await ctx.bot.send_message(chat_id, rules())
        await update.message.reply_text("📜 Правила опубликованы в группе.")
    elif (m := re.match(r"^\s*правила\s*[:\-—]?\s*(.*)$", text, re.I | re.S)):
        body = m.group(1).strip()
        if not body:
            await update.message.reply_text("Текущие правила:\n\n" + rules() + "\n\nЧтобы изменить: «Правила <новый текст>». Опубликовать: «Правила в чат».")
        elif body.lower() in ("сброс", "по умолчанию"):
            STATE.pop("rules", None); save_state()
            await update.message.reply_text("📜 Вернул стандартные правила.")
        else:
            save_state(rules="📜 Правила чата класса:\n" + body)
            await update.message.reply_text("✅ Правила обновлены. Опубликовать в группе: «Правила в чат».")
    elif (m := re.match(r"^\s*запрети(?:ть)?\s+слово\s+(.+)$", text, re.I)):
        w = m.group(1).strip().lower()
        save_state(banned=sorted(set(STATE.get("banned", [])) | {w}))
        await update.message.reply_text(f"🚫 Слово «{w}» теперь скрывается. Список: {', '.join(STATE['banned'])}")
    elif (m := re.match(r"^\s*разреши(?:ть)?\s+слово\s+(.+)$", text, re.I)):
        w = m.group(1).strip().lower()
        save_state(banned=[x for x in STATE.get("banned", []) if x != w])
        await update.message.reply_text(f"✅ Слово «{w}» убрано из запретных.")
    elif (m := re.match(r"^\s*расписание\s*[:\-—]?\s*(.+)$", text, re.I | re.S)):
        save_state(schedule="🗓 Расписание:\n" + m.group(1).strip())
        await update.message.reply_text("✅ Расписание сохранено. В группе его покажет команда /schedule.")
    elif (m := re.match(r"^\s*похвала\s+(.+)$", text, re.I | re.S)):
        await ctx.bot.send_message(chat_id, "🌟 Классный руководитель хвалит: " + m.group(1).strip() + "!")
        await update.message.reply_text("🌟 Похвала опубликована в группе.")
    elif re.match(r"^\s*закрыть\s+чат", text, re.I):
        await ctx.bot.set_chat_permissions(chat_id, ChatPermissions(can_send_messages=False))
        await ctx.bot.send_message(chat_id, "🔕 Чат временно в режиме «только чтение». Идёт урок — увидимся на перемене!")
        await update.message.reply_text("🔕 Чат закрыт. Открыть: «Открыть чат».")
    elif re.match(r"^\s*открыть\s+чат", text, re.I):
        await ctx.bot.set_chat_permissions(chat_id, ChatPermissions(can_send_messages=True, can_send_other_messages=True,
                                                                    can_add_web_page_previews=True, can_send_polls=True))
        await ctx.bot.send_message(chat_id, "🔔 Чат снова открыт. Общайтесь бережно 💙")
        await update.message.reply_text("🔔 Чат открыт.")
    elif re.match(r"^\s*настроение", text, re.I):
        await mood_poll(ctx, chat_id)
        await update.message.reply_text("📊 Опрос настроения отправлен в группу.")
    elif re.match(r"^\s*сбросить\s+предупреждения", text, re.I):
        WARN.clear()
        await update.message.reply_text("🧹 Все предупреждения сброшены.")
    elif re.match(r"^\s*предупреждения", text, re.I):
        rows = [f"• {NAMES.get(u, u)} — {n}/3" for u, n in WARN.items() if n]
        await update.message.reply_text("⚠️ Предупреждения:\n" + ("\n".join(rows) if rows else "ни у кого нет 🎉"))
    elif re.match(r"^\s*(статистика|сводка)", text, re.I):
        await update.message.reply_text(
            f"📈 Сводка по «{STATE.get('chat_title', 'классу')}»:\n"
            f"• скрыто мата и оскорблений — {STATS['hidden']}\n"
            f"• спам удалён — {STATS['spam']}\n"
            f"• анонимных жалоб — {STATS['reports']}\n"
            f"• просьб о помощи — {STATS['sos']}\n"
            f"• домашка отправлена — {STATS['homework']} раз\n"
            f"• благодарностей в классе — {STATS.get('thanks', 0)}")
    else:
        await update.message.reply_text("Не понял 🙂 Напишите /help — там все команды.")


async def on_migrate(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    # группа стала супергруппой — у неё новый id
    save_state(chat=update.message.migrate_to_chat_id)


async def set_menu(app):
    # меню команд, которое Telegram показывает по кнопке «/»
    await app.bot.set_my_commands([
        BotCommand("hw", "Домашка"), BotCommand("schedule", "Расписание"), BotCommand("rules", "Правила чата"),
        BotCommand("report", "Анонимно пожаловаться (ответом на сообщение)"), BotCommand("thanks", "Поблагодарить (ответом)"),
        BotCommand("mood", "Опрос настроения"), BotCommand("help", "Все команды"),
    ], scope=BotCommandScopeAllGroupChats())
    await app.bot.set_my_commands([BotCommand("help", "Команды классного руководителя"), BotCommand("start", "Начать")],
                                  scope=BotCommandScopeAllPrivateChats())


def main():
    app = Application.builder().token(TOKEN).post_init(set_menu).build()
    app.add_handler(TypeHandler(Update, log_update), group=-1)
    app.add_handler(ChatMemberHandler(on_my_status, ChatMemberHandler.MY_CHAT_MEMBER))
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("help", help_cmd))
    app.add_handler(CommandHandler("rules", rules_cmd))
    app.add_handler(CommandHandler("schedule", schedule_cmd))
    app.add_handler(CommandHandler("thanks", thanks_cmd, filters.ChatType.GROUPS))
    app.add_handler(CommandHandler("mood", mood_cmd, filters.ChatType.GROUPS))
    app.add_handler(CommandHandler("report", report_cmd, filters.ChatType.GROUPS))
    app.add_handler(MessageHandler(filters.StatusUpdate.NEW_CHAT_MEMBERS, welcome))
    app.add_handler(CommandHandler(["homework", "hw"], homework))
    app.add_handler(MessageHandler(filters.StatusUpdate.MIGRATE, on_migrate))
    app.add_handler(MessageHandler(filters.ChatType.PRIVATE & filters.TEXT & ~filters.Regex(r"^/(start|help)"), private_text))
    app.add_handler(CommandHandler("announce", announce))
    app.add_handler(CommandHandler("summary", summary))
    app.add_handler(MessageHandler(filters.ChatType.GROUPS & filters.TEXT & ~filters.COMMAND, moderate))
    app.job_queue.run_daily(daily_homework, time(hour=13))  # 16:00 МСК = 13:00 UTC
    print("Маяк запущен. Ctrl+C — остановить.")
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
