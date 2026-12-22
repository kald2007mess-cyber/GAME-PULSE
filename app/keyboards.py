from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup
from app.i18n import LANGUAGES, t

def language_keyboard(back=False):
    rows = [[InlineKeyboardButton(text=name, callback_data=f"lang:{code}")]
            for code, name in LANGUAGES.items()]
    if back:
        rows.append([InlineKeyboardButton(text="⬅️ Back", callback_data="menu:home")])
    return InlineKeyboardMarkup(inline_keyboard=rows)

def home_keyboard(lang):
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=t(lang, "oxide"), callback_data="service:oxide")],
        [InlineKeyboardButton(text=t(lang, "change_language"), callback_data="menu:language")]
    ])

def subscription_keyboard(channel, lang):
    url = channel if channel.startswith("https://") else f"https://t.me/{channel.lstrip('@')}"
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=t(lang, "join"), url=url)],
        [InlineKeyboardButton(text=t(lang, "verify"), callback_data="sub:verify")]
    ])

def channel_menu_keyboard(channels, lang):
    rows = [[InlineKeyboardButton(text=f"📢 {c[1]}", callback_data=f"channel:open:{c[0]}")] for c in channels]
    rows.append([InlineKeyboardButton(text=t(lang, "add_channel"), callback_data="channel:add")])
    rows.append([InlineKeyboardButton(text="⬅️ Back", callback_data="menu:home")])
    return InlineKeyboardMarkup(inline_keyboard=rows)

def channel_settings_keyboard(channel_id, lang="en"):
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=t(lang, "edit_text"), callback_data=f"setting:text:{channel_id}")],
        [InlineKeyboardButton(text=t(lang, "change_image"), callback_data=f"setting:image:{channel_id}")],
        [InlineKeyboardButton(text=t(lang, "preview"), callback_data=f"setting:preview:{channel_id}")],
        [InlineKeyboardButton(text=t(lang, "restore"), callback_data=f"setting:reset:{channel_id}")],
        [InlineKeyboardButton(text=t(lang, "remove_channel"), callback_data=f"channel:delete:{channel_id}")],
        [InlineKeyboardButton(text="⬅️ Channels", callback_data="service:oxide")]
    ])

def confirm_delete_keyboard(channel_id, lang="en"):
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text=t(lang, "confirm_delete"), callback_data=f"channel:delete:confirm:{channel_id}")],
        [InlineKeyboardButton(text=t(lang, "cancel"), callback_data=f"channel:open:{channel_id}")]
    ])
