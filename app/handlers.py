from aiogram import F, Router
from aiogram.filters import CommandStart
from aiogram.fsm.state import State, StatesGroup
from aiogram.fsm.context import FSMContext
from aiogram.types import Message, CallbackQuery
from app.i18n import LANGUAGES, t
from app.keyboards import (
    language_keyboard, home_keyboard, subscription_keyboard,
    channel_menu_keyboard, channel_settings_keyboard, confirm_delete_keyboard,
)
from app.services.oxide import build_oxide_post

router = Router()

class ChannelSetup(StatesGroup):
    waiting_channel = State()
    waiting_text = State()
    waiting_image = State()

async def subscribed(bot, user_id, channel):
    try:
        member = await bot.get_chat_member(channel, user_id)
        return member.status in {"member", "administrator", "creator"}
    except Exception:
        return False

async def show_home(message, lang):
    await message.answer(t(lang, "home"), reply_markup=home_keyboard(lang))

@router.message(CommandStart())
async def start(message: Message, db, config, state: FSMContext):
    await state.clear()
    await db.ensure_user(message.from_user.id)
    lang = await db.get_language(message.from_user.id)
    if not lang:
        await message.answer(t("en", "welcome"), reply_markup=language_keyboard())
    elif config.required_channel and not await subscribed(message.bot, message.from_user.id, config.required_channel):
        await message.answer(t(lang, "subscription"), reply_markup=subscription_keyboard(config.required_channel, lang))
    else:
        await show_home(message, lang)

@router.callback_query(F.data.startswith("lang:"))
async def set_language(callback: CallbackQuery, db, config):
    lang = callback.data.split(":", 1)[1]
    if lang not in LANGUAGES:
        await callback.answer("Invalid language", show_alert=True)
        return
    await db.ensure_user(callback.from_user.id)
    await db.set_language(callback.from_user.id, lang)
    if config.required_channel and not await subscribed(callback.bot, callback.from_user.id, config.required_channel):
        await callback.message.edit_text(t(lang, "subscription"), reply_markup=subscription_keyboard(config.required_channel, lang))
    else:
        await callback.message.edit_text(t(lang, "home"), reply_markup=home_keyboard(lang))
    await callback.answer()

@router.callback_query(F.data == "menu:language")
async def change_language(callback: CallbackQuery, db):
    lang = await db.get_language(callback.from_user.id) or "en"
    await callback.message.edit_text(t(lang, "language_prompt"), reply_markup=language_keyboard(back=True))
    await callback.answer()

@router.callback_query(F.data == "sub:verify")
async def verify(callback: CallbackQuery, db, config):
    lang = await db.get_language(callback.from_user.id) or "en"
    if config.required_channel and not await subscribed(callback.bot, callback.from_user.id, config.required_channel):
        await callback.answer(t(lang, "not_joined"), show_alert=True)
        return
    await callback.message.edit_text(t(lang, "verified"))
    await callback.message.answer(t(lang, "home"), reply_markup=home_keyboard(lang))
    await callback.answer()

@router.callback_query(F.data == "menu:home")
async def menu_home(callback: CallbackQuery, db):
    lang = await db.get_language(callback.from_user.id) or "en"
    await callback.message.edit_text(t(lang, "home"), reply_markup=home_keyboard(lang))
    await callback.answer()

@router.callback_query(F.data == "service:oxide")
async def oxide_menu(callback: CallbackQuery, db):
    lang = await db.get_language(callback.from_user.id) or "en"
    channels = await db.list_channels(callback.from_user.id)
    await callback.message.edit_text(
        "⚡ OXIDE — Channel management\\n\\nAdd the bot to your Telegram channel as an administrator with permission to post messages, then add the channel here.",
        reply_markup=channel_menu_keyboard(channels, lang)
    )
    await callback.answer()

@router.callback_query(F.data == "channel:add")
async def add_channel_start(callback: CallbackQuery, state: FSMContext):
    await state.set_state(ChannelSetup.waiting_channel)
    await callback.message.answer(
        "Send the channel @username or numeric chat ID. First add this bot to that channel as an administrator with permission to post messages."
    )
    await callback.answer()

@router.message(ChannelSetup.waiting_channel)
async def add_channel_finish(message: Message, db, state: FSMContext):
    value = (message.text or "").strip()
    if not value:
        await message.answer("Please send a channel @username or numeric chat ID.")
        return
    try:
        chat = await message.bot.get_chat(value)
        me = await message.bot.get_me()
        member = await message.bot.get_chat_member(chat.id, me.id)
        if member.status not in {"administrator", "creator"}:
            await message.answer("❌ The bot is not an administrator in this channel. Promote it and try again.")
            return
        if getattr(member, "can_post_messages", True) is False:
            await message.answer("❌ The bot does not have permission to post messages. Enable 'Post Messages' and try again.")
            return
        await db.add_channel(message.from_user.id, str(chat.id), chat.title or str(chat.id), chat.username)
        await state.clear()
        await message.answer(f"✅ Channel added and permissions checked: {chat.title}")
        lang = await db.get_language(message.from_user.id) or "en"
        await message.answer(t(lang, "home"), reply_markup=home_keyboard(lang))
    except Exception as exc:
        await message.answer(f"❌ I could not access this channel ({type(exc).__name__}). Check its username and make sure the bot is an administrator.")

@router.callback_query(F.data.startswith("channel:open:"))
async def open_channel(callback: CallbackQuery, db):
    channel_id = int(callback.data.rsplit(":", 1)[1])
    channel = await db.get_channel(callback.from_user.id, channel_id)
    if not channel:
        await callback.answer("Channel not found", show_alert=True)
        return
    lang = await db.get_language(callback.from_user.id) or "en"
    await callback.message.edit_text(
        f"📢 {channel[1]}\\nID: {channel[3]}\\n\\nExtra text: {channel[4] or 'Not set'}\\nCustom image: {'Yes' if channel[5] else 'No'}",
        reply_markup=channel_settings_keyboard(channel_id, lang)
    )
    await callback.answer()

@router.callback_query(F.data.startswith("setting:text:"))
async def edit_text_start(callback: CallbackQuery, db, state: FSMContext):
    channel_id = int(callback.data.rsplit(":", 1)[1])
    if not await db.get_channel(callback.from_user.id, channel_id):
        await callback.answer("Channel not found", show_alert=True)
        return
    await state.set_state(ChannelSetup.waiting_text)
    await state.update_data(channel_id=channel_id)
    await callback.message.answer("Send the extra text you want added to OXIDE update posts. Send /cancel to stop.")
    await callback.answer()

@router.callback_query(F.data.startswith("setting:image:"))
async def edit_image_start(callback: CallbackQuery, db, state: FSMContext):
    channel_id = int(callback.data.rsplit(":", 1)[1])
    if not await db.get_channel(callback.from_user.id, channel_id):
        await callback.answer("Channel not found", show_alert=True)
        return
    await state.set_state(ChannelSetup.waiting_image)
    await state.update_data(channel_id=channel_id)
    await callback.message.answer("Send the image you want used in this channel's update posts. Send /cancel to stop.")
    await callback.answer()

@router.message(ChannelSetup.waiting_text)
async def save_extra_text(message: Message, db, state: FSMContext):
    if (message.text or "").strip() == "/cancel":
        await state.clear()
        await message.answer("Cancelled.")
        return
    data = await state.get_data()
    channel_id = data["channel_id"]
    await db.set_extra_text(message.from_user.id, channel_id, message.text or message.caption or "")
    await state.clear()
    lang = await db.get_language(message.from_user.id) or "en"
    await message.answer("✅ Extra text saved for this channel.", reply_markup=channel_settings_keyboard(channel_id, lang))

@router.message(ChannelSetup.waiting_image, F.photo)
async def save_channel_image(message: Message, db, state: FSMContext):
    data = await state.get_data()
    channel_id = data["channel_id"]
    await db.set_image(message.from_user.id, channel_id, message.photo[-1].file_id)
    await state.clear()
    lang = await db.get_language(message.from_user.id) or "en"
    await message.answer("✅ Image saved for this channel.", reply_markup=channel_settings_keyboard(channel_id, lang))

@router.message(ChannelSetup.waiting_image)
async def image_required(message: Message, state: FSMContext):
    if (message.text or "").strip() == "/cancel":
        await state.clear()
        await message.answer("Cancelled.")
        return
    await message.answer("Please send an image, or /cancel to stop.")

@router.callback_query(F.data.startswith("setting:preview:"))
async def preview_post(callback: CallbackQuery, db):
    channel_id = int(callback.data.rsplit(":", 1)[1])
    channel = await db.get_channel(callback.from_user.id, channel_id)
    if not channel:
        await callback.answer("Channel not found", show_alert=True)
        return
    post = build_oxide_post(version="Pending", notes=["Update notes will appear here when a verified source is connected."], extra_text=channel[4] or "")
    if channel[5]:
        await callback.message.answer_photo(channel[5], caption=post[:1024])
        if len(post) > 1024:
            await callback.message.answer(post[1024:])
    else:
        await callback.message.answer(post)
    await callback.answer()

@router.callback_query(F.data.startswith("setting:reset:"))
async def reset_settings(callback: CallbackQuery, db):
    channel_id = int(callback.data.rsplit(":", 1)[1])
    if not await db.get_channel(callback.from_user.id, channel_id):
        await callback.answer("Channel not found", show_alert=True)
        return
    await db.set_extra_text(callback.from_user.id, channel_id, "")
    await db.set_image(callback.from_user.id, channel_id, None)
    lang = await db.get_language(callback.from_user.id) or "en"
    await callback.answer("Default template restored")
    await callback.message.answer("♻️ Channel customization restored to the default template.", reply_markup=channel_settings_keyboard(channel_id, lang))

@router.callback_query(F.data.startswith("channel:delete:confirm:"))
async def delete_channel_confirm(callback: CallbackQuery, db):
    channel_id = int(callback.data.rsplit(":", 1)[1])
    await db.remove_channel(callback.from_user.id, channel_id)
    channels = await db.list_channels(callback.from_user.id)
    lang = await db.get_language(callback.from_user.id) or "en"
    await callback.answer(t(lang, "deleted"))
    await callback.message.edit_text("⚡ OXIDE — Channel management", reply_markup=channel_menu_keyboard(channels, lang))

@router.callback_query(F.data.startswith("channel:delete:"))
async def delete_channel_prompt(callback: CallbackQuery, db):
    channel_id = int(callback.data.rsplit(":", 1)[1])
    channel = await db.get_channel(callback.from_user.id, channel_id)
    if not channel:
        await callback.answer("Channel not found", show_alert=True)
        return
    lang = await db.get_language(callback.from_user.id) or "en"
    await callback.message.edit_text(t(lang, "delete_prompt"), reply_markup=confirm_delete_keyboard(channel_id, lang))
    await callback.answer()

@router.message(F.text == "/cancel")
async def cancel_any(message: Message, state: FSMContext):
    await state.clear()
    await message.answer("Cancelled.")
