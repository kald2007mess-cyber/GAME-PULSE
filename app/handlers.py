from aiogram import F,Router
from aiogram.filters import CommandStart
from aiogram.types import Message,CallbackQuery
from app.i18n import LANGUAGES,t
from app.keyboards import language_keyboard,home_keyboard,subscription_keyboard
router=Router()
async def subscribed(bot,user_id,channel):
    try:
        member=await bot.get_chat_member(channel,user_id)
        return member.status in {'member','administrator','creator'}
    except Exception: return False
@router.message(CommandStart())
async def start(message:Message,db,config):
    await db.ensure_user(message.from_user.id); lang=await db.get_language(message.from_user.id)
    if lang not in LANGUAGES: await message.answer(t('en','welcome'),reply_markup=language_keyboard())
    elif config.required_channel and not await subscribed(message.bot,message.from_user.id,config.required_channel): await message.answer(t(lang,'subscription'),reply_markup=subscription_keyboard(config.required_channel,lang))
    else: await message.answer(t(lang,'home'),reply_markup=home_keyboard(lang))
@router.callback_query(F.data.startswith('lang:'))
async def set_language(callback:CallbackQuery,db,config):
    lang=callback.data.split(':',1)[1]
    if lang not in LANGUAGES: await callback.answer(); return
    await db.ensure_user(callback.from_user.id); await db.set_language(callback.from_user.id,lang)
    if config.required_channel and not await subscribed(callback.bot,callback.from_user.id,config.required_channel): await callback.message.edit_text(t(lang,'subscription'),reply_markup=subscription_keyboard(config.required_channel,lang))
    else: await callback.message.edit_text(t(lang,'home'),reply_markup=home_keyboard(lang))
    await callback.answer()
@router.callback_query(F.data=='sub:verify')
async def verify(callback:CallbackQuery,db,config):
    lang=await db.get_language(callback.from_user.id)
    if config.required_channel and not await subscribed(callback.bot,callback.from_user.id,config.required_channel): await callback.answer(t(lang,'not_joined'),show_alert=True); return
    await callback.message.edit_text(t(lang,'verified')); await callback.message.answer(t(lang,'home'),reply_markup=home_keyboard(lang)); await callback.answer()
@router.callback_query(F.data=='service:oxide')
async def oxide(callback:CallbackQuery,db):
    lang=await db.get_language(callback.from_user.id); await callback.message.answer(t(lang,'soon')); await callback.answer()
