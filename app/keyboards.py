from aiogram.types import InlineKeyboardButton,InlineKeyboardMarkup
from app.i18n import LANGUAGES,t
def language_keyboard(): return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=name,callback_data=f'lang:{code}')] for code,name in LANGUAGES.items()])
def home_keyboard(lang): return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=t(lang,'oxide'),callback_data='service:oxide')]])
def subscription_keyboard(channel,lang):
    url=channel if channel.startswith('https://') else f"https://t.me/{channel.lstrip('@')}"
    return InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text=t(lang,'join'),url=url)],[InlineKeyboardButton(text=t(lang,'verify'),callback_data='sub:verify')]])
