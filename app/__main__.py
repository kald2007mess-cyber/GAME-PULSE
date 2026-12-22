import asyncio
from aiogram import Bot,Dispatcher
from app.config import load_config
from app.database import Database
from app.handlers import router
async def main():
    config=load_config(); db=Database(config.database_path); await db.init(); bot=Bot(config.bot_token); dp=Dispatcher(); dp['db']=db; dp['config']=config; dp.include_router(router)
    try: await dp.start_polling(bot)
    finally: await bot.session.close()
if __name__=='__main__': asyncio.run(main())
