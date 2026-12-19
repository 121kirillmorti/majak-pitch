"""«Маяк» — прототип бота-модератора школьного чата (python-telegram-bot v21).

Запуск:
  1. Создайте бота у @BotFather, получите токен.
  2. pip install "python-telegram-bot[job-queue]>=21"
  3. MAJAK_TOKEN=<токен> TEACHER_ID=<ваш Telegram id> python majak_bot.py
  4. Добавьте бота в группу класса и дайте ему права администратора «Удалять сообщения».
     Учитель должен один раз написать боту /start в личку, иначе бот не сможет прислать сигнал.

Прототип: словарь вместо ML-модели. Личные переписки бот не читает — только группу, куда его добавили.
"""
import os
import re
from datetime import time

from telegram import Update
from telegram.ext import Application, CommandHandler, ContextTypes, MessageHandler, filters

TOKEN = os.environ["MAJAK_TOKEN"]
TEACHER_ID = int(os.environ["TEACHER_ID"])
BAD = re.compile(r"(дура|тупо|тупая|тупой|лох|урод|чмо|ничтож|заткн|ненавиж|убью|жирн)", re.I)
HOMEWORK = {"text": "Домашка ещё не задана. Учитель: /домашка <текст>"}
STATS = {"hidden": 0, "homework": 0}


def is_teacher(update: Update) -> bool:
    return update.effective_user and update.effective_user.id == TEACHER_ID


async def start(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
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
        await ctx.bot.send_message(TEACHER_ID, f"Сводка: скрыто сообщений — {STATS['hidden']}, домашка отправлена — {STATS['homework']}.")


async def moderate(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    msg = update.message
    if not msg or not msg.text or not BAD.search(msg.text):
        return
    STATS["hidden"] += 1
    await msg.delete()  # тихо, без публичного разбора
    await ctx.bot.send_message(
        TEACHER_ID,
        f"Сигнал из «{update.effective_chat.title}». {msg.from_user.full_name}: «{msg.text}».\n"
        "Сообщение скрыто. Рекомендуем поговорить лично.",
    )


async def daily_homework(ctx: ContextTypes.DEFAULT_TYPE):
    chat_id = ctx.bot_data.get("chat_id")
    if chat_id:
        STATS["homework"] += 1
        await ctx.bot.send_message(chat_id, "📚 Домашка на завтра:\n" + HOMEWORK["text"])


def main():
    app = Application.builder().token(TOKEN).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler(["homework", "hw"], homework))
    app.add_handler(CommandHandler("announce", announce))
    app.add_handler(CommandHandler("summary", summary))
    app.add_handler(MessageHandler(filters.ChatType.GROUPS & filters.TEXT & ~filters.COMMAND, moderate))
    app.job_queue.run_daily(daily_homework, time(hour=13))  # 16:00 МСК = 13:00 UTC
    app.run_polling()


if __name__ == "__main__":
    main()
