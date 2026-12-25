import {
  yotoGetMe,
  yotoListBots,
  yotoUploadAndPublish
} from "./yoto.js";

const LANGS = ["en", "ru", "ar", "tr"];
const OXIDE_UPDATE_IMAGE_URL = "https://raw.githubusercontent.com/kald2007mess-cyber/GAME-PULSE/6c91822f32bcb90f8f70718e0ed82a1cca757d47/IMG_20261221_161422_710.jpg";

async function ensureYotoTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS yoto_accounts (user_id INTEGER PRIMARY KEY, encrypted_key TEXT NOT NULL, bot_id TEXT, connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, status TEXT NOT NULL DEFAULT 'active')").run();
  try { await env.DB.prepare("ALTER TABLE yoto_accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'active'").run(); } catch {}
}
async function encryptionKey(env) {
  if (!env.YOTO_ENCRYPTION_KEY) throw new Error("YOTO_ENCRYPTION_KEY is not configured");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.YOTO_ENCRYPTION_KEY));
  return crypto.subtle.importKey("raw", raw, {name:"AES-GCM"}, false, ["encrypt","decrypt"]);
}
function b64(bytes) { let s=""; for (const b of new Uint8Array(bytes)) s+=String.fromCharCode(b); return btoa(s); }
function unb64(value) { return Uint8Array.from(atob(value), c=>c.charCodeAt(0)); }
async function encryptYotoKey(env, value) {
  const key=await encryptionKey(env), iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(value));
  return b64(iv)+"."+b64(encrypted);
}
async function decryptYotoKey(env, value) {
  const [iv,data]=String(value||"").split(".");
  if(!iv||!data) throw new Error("Stored Yoto connection is invalid");
  const key=await encryptionKey(env);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv)},key,unb64(data));
  return new TextDecoder().decode(plain);
}
async function yotoAccount(env,id) {
  await ensureYotoTables(env);
  return env.DB.prepare("SELECT * FROM yoto_accounts WHERE user_id=?").bind(id).first();
}
async function yotoUserMenu(env,chat,id) {
  const row=await yotoAccount(env,id);
  const lang=(await user(env,id)).language||"en";
  const instructions={
    ar:"🔑 ربط حساب Yoto\n\nللحصول على API Key، اتبع الخطوات التالية:\n\n1️⃣ افتح بوت @Yoto_App.\n2️⃣ اضغط على Профиль 👤.\n3️⃣ اختر Пользовательский API.\n4️⃣ انسخ مفتاح API وأرسله هنا.\n\n🆕 إذا لم يكن لديك مفتاح، أنشئ مفتاحًا جديدًا ثم أرسله.\n\n🔐 حافظ على سرية مفتاحك.\n\n📩 أرسل API هنا.",
    en:"🔑 Connect your Yoto account\n\nTo get your API Key:\n\n1️⃣ Open @Yoto_App.\n2️⃣ Tap Профиль 👤.\n3️⃣ Select Пользовательский API.\n4️⃣ Copy your API Key and send it here.\n\n🆕 If you do not have a key, create a new one and send it here.\n\n🔐 Keep your key private.",
    ru:"🔑 Подключение аккаунта Yoto\n\nЧтобы получить API Key:\n\n1️⃣ Откройте @Yoto_App.\n2️⃣ Нажмите Профиль 👤.\n3️⃣ Выберите Пользовательский API.\n4️⃣ Скопируйте API Key и отправьте его сюда.\n\n🆕 Если ключа нет, создайте новый и отправьте его.\n\n🔐 Храните ключ в секрете.",
    tr:"🔑 Yoto hesabını bağла\n\nAPI Key almak için:\n\n1️⃣ @Yoto_App botunu açın.\n2️⃣ Профиль 👤 seçeneğine basın.\n3️⃣ Пользовательский API seçin.\n4️⃣ API Key'i kopyalayıp buraya gönderin.\n\n🆕 Anahtarınız yoksa yenisini oluşturup gönderin.\n\n🔐 Anahtarınızı gizli tutun."
  };
  const rows=[];
  let storageBotsAvailable=false;
  if(row){
    try {
      const key=await decryptYotoKey(env,row.encrypted_key);
      const result=await yotoListBots(env,key);
      const bots=Array.isArray(result.bots)?result.bots:[];
      storageBotsAvailable=bots.length>0;
      for(const bot of bots){
        const selected=String(row.bot_id||"")===String(bot.bot_id);
        const label=bot.username?"@"+bot.username:"Storage bot · "+bot.bot_id;
        rows.push([{text:(selected?"✅ ":"🗃 ")+label,callback_data:selected?"yoto:account_info":"yoto:user_select:"+bot.bot_id,style:"success"}]);
      }
    } catch {}
  }
  if(!storageBotsAvailable){
    rows.push([{text:lang==="ar"?"إنشاء حساب Yoto 🟢":lang==="ru"?"Создать аккаунт Yoto 🟢":lang==="tr"?"Yoto hesabı oluştur 🟢":"Create Yoto account 🟢",url:"https://t.me/YotoFilesBot?start=invite_lmhvfyux"}]);
  }
  rows.push([{text:(TXT[lang]||TXT.en).back,callback_data:"menu:home",style:"primary"}]);
  return send(env,chat,instructions[lang]||instructions.en,inline(rows));
}
async function yotoUserBots(env,chat,id) {
  const row=await yotoAccount(env,id);
  if(!row) return send(env,chat,"Connect your Yoto Files account first.",inline([[{text:"🔑 Connect Yoto",callback_data:"yoto:user_connect"}]]));
  try {
    const key=await decryptYotoKey(env,row.encrypted_key);
    const result=await yotoListBots(env,key);
    const bots=Array.isArray(result.bots)?result.bots:[];
    const rows=bots.map(bot=>[{text:(row.bot_id===String(bot.bot_id)?"✅ ":"")+("@"+(bot.username||"storage"))+" · "+bot.bot_id,callback_data:"yoto:user_select:"+bot.bot_id}]);
    if(!rows.length) return send(env,chat,"No Yoto storage bots found. Create one in your Yoto account first, then return here.",inline([[{text:"🔄 Refresh",callback_data:"yoto:user_bots"}],[{text:"⬅️ Back",callback_data:"yoto:user_home"}]]));
    rows.push([{text:"⬅️ Back",callback_data:"yoto:user_home"}]);
    return send(env,chat,"Choose the storage bot that will receive your OXIDE update:",inline(rows));
  } catch(e) { return send(env,chat,"❌ Could not read Yoto storage bots: "+e.message,inline([[{text:"⬅️ Back",callback_data:"yoto:user_home"}]])); }
}
const TXT = {
  en: {welcome:"Welcome to GAME PULSE. Choose your language:", home:"🎮 GAME PULSE\nChoose a service:", oxide:"⚡ OXIDE channel management", add:"➕ Add channel", channels:"📢 My channels", back:"⬅️ Back", lang:"🌐 Language", sub:"Join the required channel, then verify.", verify:"✅ Verify subscription", notJoined:"You have not joined the required channel yet.", added:"✅ Channel added.", askChannel:"Send the channel @username or numeric chat ID. Add this bot as an administrator with permission to post first.", noChannels:"No channels added yet.", badChannel:"❌ I cannot access that channel. Make sure the bot is an administrator with posting permission.", deleted:"Channel deleted.", askText:"Send the extra text to append to OXIDE posts, or /cancel.", saved:"✅ Saved.", askImage:"Send a photo for this channel, or /cancel.", preview:"Preview", text:"Edit extra text", image:"Change image", reset:"Reset customization", del:"Delete channel", choose:"Choose a channel:"},
  ru: {welcome:"Добро пожаловать в GAME PULSE. Выберите язык:", home:"🎮 GAME PULSE\nВыберите сервис:", oxide:"⚡ Управление каналами OXIDE", add:"➕ Добавить канал", channels:"📢 Мои каналы", back:"⬅️ Назад", lang:"🌐 Язык", sub:"Подпишитесь на обязательный канал, затем подтвердите.", verify:"✅ Проверить подписку", notJoined:"Вы ещё не подписались на обязательный канал.", added:"✅ Канал добавлен.", askChannel:"Отправьте @username или числовой chat ID канала. Сначала добавьте бота администратором с правом публикации.", noChannels:"Каналы ещё не добавлены.", badChannel:"❌ Нет доступа к каналу. Проверьте права администратора и публикации.", deleted:"Канал удалён.", askText:"Отправьте дополнительный текст для публикаций OXIDE или /cancel.", saved:"✅ Сохранено.", askImage:"Отправьте фото для канала или /cancel.", preview:"Предпросмотр", text:"Изменить текст", image:"Изменить фото", reset:"Сбросить настройки", del:"Удалить канал", choose:"Выберите канал:"},
  ar: {welcome:"مرحباً بك في GAME PULSE. اختر اللغة:", home:"🎮 GAME PULSE\nاختر الخدمة:", oxide:"⚡ إدارة قنوات OXIDE", add:"➕ إضافة قناة", channels:"📢 قنواتي", back:"⬅️ رجوع", lang:"🌐 اللغة", sub:"اشترك في القناة المطلوبة ثم تحقق.", verify:"✅ التحقق من الاشتراك", notJoined:"لم تشترك في القناة المطلوبة بعد.", added:"✅ تمت إضافة القناة.", askChannel:"أرسل @username أو Chat ID للقناة. أضف البوت مشرفاً مع صلاحية النشر أولاً.", noChannels:"لم تتم إضافة قنوات بعد.", badChannel:"❌ لا أستطيع الوصول للقناة. تأكد من أن البوت مشرف ولديه صلاحية النشر.", deleted:"تم حذف القناة.", askText:"أرسل النص الإضافي لمنشورات OXIDE أو /cancel.", saved:"✅ تم الحفظ.", askImage:"أرسل صورة للقناة أو /cancel.", preview:"معاينة", text:"تعديل النص", image:"تغيير الصورة", reset:"استعادة الإعدادات", del:"حذف القناة", choose:"اختر قناة:"},
  tr: {welcome:"GAME PULSE'a hoş geldiniz. Dilinizi seçin:", home:"🎮 GAME PULSE\nBir hizmet seçin:", oxide:"⚡ OXIDE kanal yönetimi", add:"➕ Kanal ekle", channels:"📢 Kanallarım", back:"⬅️ Geri", lang:"🌐 Dil", sub:"Gerekli kanala katılın ve doğrulayın.", verify:"✅ Aboneliği doğrula", notJoined:"Henüz gerekli kanala katılmadınız.", added:"✅ Kanal eklendi.", askChannel:"Kanal @username veya sayısal chat ID gönderin. Önce bota yönetici olarak gönderi izni verin.", noChannels:"Henüz kanal eklenmedi.", badChannel:"❌ Kanala erişemiyorum. Botun yönetici ve gönderi izni olduğunu kontrol edin.", deleted:"Kanal silindi.", askText:"OXIDE gönderilerine eklenecek metni gönderin veya /cancel.", saved:"✅ Kaydedildi.", askImage:"Bu kanal için fotoğraf gönderin veya /cancel.", preview:"Önizleme", text:"Ek metni düzenle", image:"Resmi değiştir", reset:"Ayarları sıfırla", del:"Kanalı sil", choose:"Bir kanal seçin:"}
};
TXT.fr={...TXT.en,back:"⬅️ Retour",lang:"🌐 Langue",choose:"Choisissez une chaîne :"};
const api = (token, method, body) => fetch(`https://api.telegram.org/bot${token}/${method}`, {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(body)}).then(r=>r.json());
async function ensureUiSchema(env){
 try{await env.DB.prepare("ALTER TABLE users ADD COLUMN ui_message_id INTEGER").run();}catch{}
 try{await env.DB.prepare("ALTER TABLE channels ADD COLUMN post_template TEXT").run();}catch{}
 try{await env.DB.prepare("ALTER TABLE channels ADD COLUMN platform TEXT DEFAULT 'ANDROID'").run();}catch{}
 try{await env.DB.prepare("ALTER TABLE channels ADD COLUMN publishing_enabled INTEGER NOT NULL DEFAULT 1").run();}catch{}
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS user_notification_settings (user_id INTEGER PRIMARY KEY, publish_success INTEGER NOT NULL DEFAULT 1, new_release INTEGER NOT NULL DEFAULT 1, publish_failure INTEGER NOT NULL DEFAULT 1)").run();
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS user_post_customizations (user_id INTEGER PRIMARY KEY, template TEXT NOT NULL, photo_file_id TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
}
async function userPostCustomization(env,id){
 await ensureUiSchema(env);
 return env.DB.prepare("SELECT * FROM user_post_customizations WHERE user_id=?").bind(id).first();
}
function validatePostTemplate(value){
 const template=String(value||"").trim(),buttons=[...template.matchAll(/\(([^()\n]{1,64})\)/g)];
 return template.length<=3500&&template.includes("{A}")&&template.includes("{B}")&&(template.match(/\{A\}/g)||[]).length===1&&(template.match(/\{B\}/g)||[]).length===1&&buttons.length===1;
}
function renderCustomPost(template,version,notes){
 const match=String(template).match(/\(([^()\n]{1,64})\)/);
 if(!match)throw new Error("Download button label is missing");
 const buttonText=match[1].trim();
 const versionToken="__OXIDE_VERSION_TOKEN__",notesToken="__OXIDE_NOTES_TOKEN__";
 const source=String(template).replace(match[0],"").replace("{A}",versionToken).replace("{B}",notesToken);
 const formattedNotes=String(notes||"No details provided").replace(/\s*(?=(?:🚙|📱|🔔|⚔️))/gu,"\n").trim();
 const body=htmlEscape(source).replace(versionToken,htmlEscape(version)).replace(notesToken,htmlEscape(formattedNotes));
 return {text:body,buttonText};
}
async function notificationSettings(env,id){
 await ensureUiSchema(env);
 await env.DB.prepare("INSERT OR IGNORE INTO user_notification_settings(user_id) VALUES(?)").bind(id).run();
 return env.DB.prepare("SELECT * FROM user_notification_settings WHERE user_id=?").bind(id).first();
}
async function sendUserNotice(env,id,kind,job,channel,reason,downloadUrl){
 const prefs=await notificationSettings(env,id);
 if(kind==="success"&&!prefs.publish_success)return;
 if(kind==="release"&&!prefs.new_release)return;
 if(kind==="failure"&&!prefs.publish_failure)return;
 const lang=(await user(env,id)).language||"en";
 if(kind==="success"){
  const channelName=channel?.username?"@"+channel.username:(channel?.title||"قناتك");
  const body=lang==="ar"?"تم نشر ملف بيتا الإصدار "+job.version+" في قناة "+channelName+" بنجاح ✅":lang==="ru"?"Бета-версия "+job.version+" успешно опубликована в канале "+channelName+" ✅":lang==="tr"?"Beta sürüm "+job.version+" "+channelName+" kanalında başarıyla yayınlandı ✅":"BETA version "+job.version+" was successfully published in "+channelName+" ✅";
  await api(env.BOT_TOKEN,"sendMessage",{chat_id:id,text:body}).catch(()=>null);
  return;
 }
 if(kind==="failure"){
  const body=lang==="ar"?"تم فشل عملية النشر ❌"+(channel?"\nالقناة: "+(channel.username?"@"+channel.username:channel.title||channel.chat_id):"")+(reason?"\nالسبب: "+String(reason).slice(0,700):""):lang==="ru"?"Не удалось выполнить публикацию ❌"+(channel?"\nКанал: "+(channel.username||channel.title||channel.chat_id):"")+(reason?"\nПричина: "+String(reason).slice(0,700):""):lang==="tr"?"Yayın işlemi başarısız oldu ❌"+(channel?"\nKanal: "+(channel.username||channel.title||channel.chat_id):"")+(reason?"\nNeden: "+String(reason).slice(0,700):""):"Publishing failed ❌"+(channel?"\nChannel: "+(channel.username||channel.title||channel.chat_id):"")+(reason?"\nReason: "+String(reason).slice(0,700):"");
  await api(env.BOT_TOKEN,"sendMessage",{chat_id:id,text:body}).catch(()=>null);
  return;
 }
 const notes=String(job.notes||"لا توجد تفاصيل").trim();
 const body=lang==="ar"?"تم إصدار تحديث جديد لبيتا 🧪\nالإصدار: "+job.version+"\nمميزات:\n"+notes:lang==="ru"?"Вышло новое обновление BETA 🧪\nВерсия: "+job.version+"\nИзменения:\n"+notes:lang==="tr"?"Yeni BETA güncellemesi yayınlandı 🧪\nSürüm: "+job.version+"\nYenilikler:\n"+notes:"A new BETA update is available 🧪\nVersion: "+job.version+"\nWhat's new:\n"+notes;
 const url=downloadUrl||await getYotoDownloadLink(job,env,id).catch(()=>null);
 await api(env.BOT_TOKEN,"sendMessage",{chat_id:id,text:body,reply_markup:url?betaDownloadMarkup(job,url):undefined}).catch(()=>null);
}
async function notificationSettingsMenu(env,chat,id,lang,editMessage=null){
 const p=await notificationSettings(env,id),ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
 const labels=[
  ["publish_success",ar?"إشعار نجاح النشر":ru?"Уведомление об успешной публикации":tr?"Başarılı yayın bildirimi":"Publishing success notification",p.publish_success],
  ["new_release",ar?"إشعار تحديث جديد":ru?"Уведомление о новом обновлении":tr?"Yeni güncelleme bildirimi":"New update notification",p.new_release],
  ["publish_failure",ar?"إشعار فشل النشر":ru?"Уведомление об ошибке публикации":tr?"Yayın hatası bildirimi":"Publishing failure notification",p.publish_failure]
 ];
 const rows=labels.map(([key,label,on])=>[{text:(on?"🔔 ":"🔕 ")+label,callback_data:"notifications:toggle:"+key,style:on?"success":"danger"}]);
 rows.push([{text:ar?"⬅️ رجوع":ru?"⬅️ Назад":tr?"⬅️ Geri":"⬅️ Back",callback_data:"settings:open",style:"danger"}]);
 const heading=ar?"🔔 الإشعارات":ru?"🔔 Настройки уведомлений":tr?"🔔 Bildirim ayarları":"🔔 Notification settings";
 const description=ar?"من هنا يمكنك التحكم في الإشعارات التي تصلك من بوت GAME-PULSE، وتفعيل أو إيقاف كل إشعار بشكل مستقل:\n\n🔔 إشعار نجاح النشر: يصلك عند نشر إصدار بيتا في إحدى القنوات بنجاح.\n\n🔔 إشعار تحديث جديد: يصلك عند إصدار تحديث جديد، مع رقم الإصدار والمميزات وزر التنزيل.\n\n🔔 إشعار فشل النشر: يصلك عند فشل عملية النشر لمعرفة أن هناك مشكلة.\n\nيمكنك تغيير حالة كل إشعار في أي وقت، دون التأثير على الإشعارات الأخرى.":"";
 const body=heading+(description?"\n\n"+description:"");
 return editMessage?replaceScreen(env,chat,editMessage,body,inline(rows)):send(env,chat,body,inline(rows));
}
async function send(env, chat_id, text, reply_markup, extra={}) {
 await ensureUiSchema(env);
 const prior=await env.DB.prepare("SELECT ui_message_id FROM users WHERE user_id=?").bind(chat_id).first().catch(()=>null);
 if(prior?.ui_message_id)await api(env.BOT_TOKEN,"deleteMessage",{chat_id,message_id:prior.ui_message_id}).catch(()=>null);
 const result=await api(env.BOT_TOKEN,"sendMessage",{chat_id,text,reply_markup,...extra});
 if(result?.ok&&result.result?.message_id)await env.DB.prepare("UPDATE users SET ui_message_id=? WHERE user_id=?").bind(result.result.message_id,chat_id).run().catch(()=>null);
 return result;
}
async function replaceScreen(env,chat,oldMessage,text,markup,extra={}){\n if(oldMessage?.message_id)await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:oldMessage.message_id}).catch(()=>null);\n return send(env,chat,text,markup,extra);\n}
function inline(rows){return {inline_keyboard:rows};}
function betaDownloadMarkup(job,downloadUrl) {
 const url=String(downloadUrl||"");
 if(!/^https:\/\//i.test(url))throw new Error("A valid Yoto download URL is required for the BETA button");
 return inline([[{text:"🧪 BETA / "+job.version+" 📥",url,style:"success"}]]);
}
function langButtons(){return inline([[{text:"🇺🇸 English",callback_data:"lang:en",style:"primary"}],[{text:"🇷🇺 Русский",callback_data:"lang:ru",style:"primary"}],[{text:"🇩🇿 العربية",callback_data:"lang:ar",style:"primary"}],[{text:"🇹🇷 Türkçe",callback_data:"lang:tr",style:"primary"}]]);}
async function mainMenuButtons(env,lang){
  const latest=await env.DB.prepare("SELECT version FROM oxide_uploads WHERE status='complete' ORDER BY created_at DESC LIMIT 1").first().catch(()=>null);
  const version=latest?.version||"—";
  const labels={
    en:["🔗 Add Yoto account","📢 Add channel","⚙️ Settings","🆘 Support & Help","🌐 Language",`🧪 BETA / ${version}`],
    ru:["🔗 Добавить аккаунт Yoto","📢 Добавить канал","⚙️ Настройки","🆘 Поддержка и помощь","🌐 Язык",`🧪 BETA / ${version}`],
    ar:["🔗 إضافة حساب Yoto","📢 إضافة قناة","⚙️ الإعدادات","🆘 الدعم والمساعدة","🌐 اللغة",`🧪 BETA / ${version}`],
    tr:["🔗 Yoto hesabı ekle","📢 Kanal ekle","⚙️ Ayarlar","🆘 Destek ve yardım","🌐 Dil",`🧪 BETA / ${version}`]
  };
  const b=labels[lang]||labels.en;
  return inline([[{text:b[0],callback_data:"service:oxide",style:"success"}],[{text:b[1],callback_data:"channel:add",style:"success"}],[{text:b[2],callback_data:"settings:open",style:"primary"},{text:b[3],callback_data:"support:home",style:"primary"}],[{text:b[4],callback_data:"menu:language",style:"danger"}],[{text:b[5],callback_data:"beta:current",style:"primary"}]]);
}
function homeText(lang){
  const x={
    en:"⚡ Welcome to GAME PULSE\n\nYour all-in-one platform for managing your Yoto account and Telegram channels!\n\n🚀 Connect your Yoto account, add your channels, and let GAME PULSE manage your file uploads and publishing automatically.\n\n📦 Upload files, organize versions, and share download links with ease.\n\n🌙 Works while you sleep or stay offline!\nOnce configured, GAME PULSE cloud services keep your tasks running automatically around the clock, without requiring you to stay connected.\n\n🔐 Simple • Smart • Secure • Automated\nGAME PULSE — Your distribution never sleeps! ⚡",
    ru:"⚡ Добро пожаловать в GAME PULSE\n\nВаша универсальная платформа для управления аккаунтом Yoto и каналами Telegram!\n\n🚀 Подключите аккаунт Yoto, добавьте каналы и позвольте GAME PULSE автоматически управлять загрузкой и публикацией файлов.\n\n📦 Загружайте файлы, упорядочивайте версии и легко делитесь ссылками.\n\n🌙 Работает, пока вы спите или не в сети!\nПосле настройки облачные сервисы GAME PULSE выполняют задачи автоматически круглосуточно, даже когда вы не подключены.\n\n🔐 Просто • Умно • Безопасно • Автоматизировано\nGAME PULSE — Ваша дистрибуция не спит! ⚡",
    ar:"⚡ مرحبًا بك في GAME PULSE\n\nمنصتك المتكاملة لإدارة حساب Yoto وقنوات Telegram!\n\n🚀 اربط حساب Yoto الخاص بك، وأضف قنواتك، ودع GAME PULSE يتولى إدارة عمليات رفع ملفاتك ونشرها تلقائيًا.\n\n📦 ارفع ملفاتك، نظّم إصداراتك، وشارك روابط التحميل بكل سهولة.\n\n🌙 يعمل حتى وأنت نائم أو غير متصل!\nبمجرد إعداد حسابك وقنواتك، تواصل خدمات GAME PULSE السحابية تنفيذ مهامك تلقائيًا على مدار الساعة، دون الحاجة إلى بقائك متصلًا.\n\n🔐 سهولة • ذكاء • أمان • أتمتة\nGAME PULSE — توزيعك لا ينام! ⚡",
    tr:"⚡ GAME PULSE'a hoş geldiniz\n\nYoto hesabınızı ve Telegram kanallarınızı yönetmek için hepsi bir arada platformunuz!\n\n🚀 Yoto hesabınızı bağlayın, kanallarınızı ekleyin ve dosya yükleme ve yayınlama işlemlerini GAME PULSE'un otomatik yönetmesine izin verin.\n\n📦 Dosyalarınızı yükleyin, sürümlerinizi düzenleyin ve indirme bağlantılarını kolayca paylaşın.\n\n🌙 Siz uyurken veya çevrimdışıyken bile çalışır!\nKurulum tamamlandığında GAME PULSE bulut hizmetleri, bağlı olmanıza gerek kalmadan görevlerinizi günün her saati otomatik olarak yürütür.\n\n🔐 Kolay • Akıllı • Güvenli • Otomatik\nGAME PULSE — Dağıtımınız asla uyumaz! ⚡"
  };
  return x[lang]||x.en;
}
async function user(env,id){let r=await env.DB.prepare("SELECT * FROM users WHERE user_id=?").bind(id).first();if(!r){await env.DB.prepare("INSERT INTO users(user_id,language) VALUES(?,?)").bind(id,"").run();r={user_id:id,language:""};}return r;}
async function home(env,chat,id,lang){
 const welcome={
 en:"Welcome to GAME PULSE! 👋\n\nYour smart place to follow game releases, discover beta versions, and get download links.\n\n🚀 Discover the latest updates.\n🎮 Follow your favorite games.\n🔔 Receive release notifications.\n📦 Get trusted download links.",
 ru:"Добро пожаловать в GAME PULSE! 👋\n\nСледите за обновлениями игр, бета-версиями и ссылками на скачивание.\n\n🚀 Последние обновления.\n🎮 Любимые игры.\n🔔 Уведомления о новых версиях.\n📦 Надёжные ссылки.",
 ar:"أهلاً بك في GAME PULSE! 👋\n\nمنصتك الذكية لمتابعة تحديثات الألعاب وإدارة نشرها تلقائياً.\n\n🚀 اكتشف أحدث إصدارات الألعاب.\n🎮 تابع ألعابك المفضلة.\n🧪 اكتشف النسخ التجريبية الجديدة.\n🔔 استقبل إشعارات التحديثات فور صدورها.\n📦 احصل على روابط تنزيل مباشرة وموثوقة.\n🤖 دع GAME PULSE يتولى مهامك تلقائياً.\n🌙 استمتع بخدماته حتى عندما تكون غير متصل!",
 tr:"GAME PULSE'a hoş geldiniz! 👋\n\nOyun güncellemelerini takip edin, beta sürümlerini keşfedin ve indirme bağlantılarına ulaşın."
 };
 return send(env,chat,welcome[lang]||welcome.en,inline([[{text:"🎮 OXIDE",callback_data:"service:oxide"}],[{text:TXT[lang].lang,callback_data:"menu:language"}]]));
}
async function channelMenu(env,chat,id,lang){
 const row=await yotoAccount(env,id);
 const ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
 const rows=[
  [{text:ar?"🔄 تبديل بوت تخزين":ru?"🔄 Сменить бота хранения":tr?"🔄 Depolama botunu değiştir":"🔄 Change storage bot",callback_data:"yoto:replace"}],
  [{text:ar?"📢 قناتي":ru?"📢 Мой канал":tr?"📢 Kanalım":"📢 My channel",callback_data:"channel:mine"}],
  [{text:ar?"🔌 إلغاء ربط API":ru?"🔌 Отключить API":tr?"🔌 API bağlantısını kes":"🔌 Unlink API",callback_data:"yoto:unlink"}],
  [{text:ar?"↩️ العودة":ru?"↩️ Назад":tr?"↩️ Geri":"↩️ Back",callback_data:"menu:home"}]
 ];
 const heading=ar?"🗃 إدارة التخزين والقنوات":ru?"🗃 Хранилище и каналы":tr?"🗃 Depolama ve kanallar":"🗃 Storage & channels";
 const storage=row?.bot_id?"🤖 "+row.bot_id:(ar?"⚠️ لم يتم اختيار بوت تخزين":ru?"⚠️ Бот хранения не выбран":tr?"⚠️ Depolama botu seçilmedi":"⚠️ No storage bot selected");
 return send(env,chat,heading+"\n"+storage,inline(rows));
}
async function channelUserMenu(env,chat,id,lang,editMessage=null){
 const q=await env.DB.prepare("SELECT id,title,username,publishing_enabled FROM channels WHERE user_id=? ORDER BY id DESC").bind(id).all();
 const ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
 const body=ar?"📢 إضافة قناة Telegram\n\nلربط قناتك مع GAME PULSE:\n\n1️⃣ أضف @GAMEPULSE_VIPBOT إلى قناتك كمشرف.\n2️⃣ امنحه صلاحية نشر الرسائل.\n3️⃣ أرسل رابط القناة أو اسم المستخدم هنا.\n\n🔒 سيتم التحقق من صلاحيات البوت قبل ربط القناة.":ru?"📢 Добавить канал Telegram\n\nЧтобы подключить канал к GAME PULSE:\n\n1️⃣ Добавьте @GAMEPULSE_VIPBOT в канал как администратора.\n2️⃣ Разрешите ему публиковать сообщения.\n3️⃣ Отправьте сюда ссылку или @username канала.\n\n🔒 Перед подключением бот проверит права.":tr?"📢 Telegram kanalı ekle\n\nKanalınızı GAME PULSE'a bağlamak için:\n\n1️⃣ @GAMEPULSE_VIPBOT botunu kanalınıza yönetici olarak ekleyin.\n2️⃣ Mesaj gönderme izni verin.\n3️⃣ Kanal bağlantısını veya @username bilgisini buraya gönderin.\n\n🔒 Bağlantıdan önce bot izinleri doğrulanır.":"📢 Add a Telegram channel\n\nTo connect your channel to GAME PULSE:\n\n1️⃣ Add @GAMEPULSE_VIPBOT to your channel as an administrator.\n2️⃣ Grant permission to post messages.\n3️⃣ Send the channel link or @username here.\n\n🔒 Bot permissions will be verified before connecting.";
 const rows=[];
 for(const ch of q.results||[]){
  const title=ch.title||(ch.username?"@"+ch.username:"Telegram channel");
  rows.push([{text:"📢 "+title,callback_data:"channel:info:"+ch.id,style:"success"}]);
 }
 rows.push([{text:ar?"➕ ربط قناة جديدة":ru?"➕ Добавить канал":tr?"➕ Yeni kanal ekle":"➕ Connect a new channel",callback_data:"channel:add_new",style:"success"}]);
 rows.push([{text:(TXT[lang]||TXT.en).back,callback_data:"menu:home"}]);
 const markup=inline(rows);
 return editMessage?replaceScreen(env,chat,editMessage,body,markup):send(env,chat,body,markup);
}
async function myChannelsMenu(env,chat,id,lang){
 const q=await env.DB.prepare("SELECT id,chat_id,title,username,publishing_enabled FROM channels WHERE user_id=? ORDER BY id DESC").bind(id).all();
 const ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
 const rows=[];
 for(const c of q.results||[]){
  let title="";
  try{
   const current=await api(env.BOT_TOKEN,"getChat",{chat_id:c.chat_id});
   if(current?.ok&&current.result?.title)title=String(current.result.title).trim();
   if(title&&title!==c.title)await env.DB.prepare("UPDATE channels SET title=?,username=? WHERE id=? AND user_id=?").bind(title,current.result.username||c.username||null,c.id,id).run();
  }catch{}
  title=title||((c.username?"@"+c.username:"") )||((c.title&&c.title!=="❌"&&c.title!=="❌ قناة")?c.title:"");
  if(!title)title=ar?"قناة Telegram":ru?"Канал Telegram":tr?"Telegram kanalı":"Telegram channel";
  rows.push([{text:(c.publishing_enabled===0?"⏸ ":"📢 ")+title,callback_data:"channel:open:"+c.id}]);
 }
 rows.push([{text:ar?"➕ إضافة قناة":ru?"➕ Добавить канал":tr?"➕ Kanal ekle":"➕ Add channel",callback_data:"channel:add"}]);
 rows.push([{text:ar?"✏️ تعديل المنشور":ru?"✏️ Изменить публикацию":tr?"✏️ Gönderiyi düzenle":"✏️ Edit post",callback_data:"channel:edit_choose"}]);
 rows.push([{text:ar?"↩️ العودة":ru?"↩️ Назад":tr?"↩️ Geri":"↩️ Back",callback_data:"service:oxide"}]);
 const heading=ar?"📢 قناتي":ru?"📢 Мой канал":tr?"📢 Kanalım":"📢 My channels";
 const empty=ar?"لا توجد قناة مضافة بعد. أضف قناتك للبدء.":ru?"Канал ещё не добавлен. Добавьте канал, чтобы начать.":tr?"Henüz kanal eklenmedi. Başlamak için kanal ekleyin.":"No channel has been added yet. Add a channel to get started.";
 return send(env,chat,heading+"\n"+((q.results||[]).length?"":empty),inline(rows));
}
async function channelSettings(env,chat,id,channelId,lang){
 const c=await env.DB.prepare("SELECT * FROM channels WHERE id=? AND user_id=?").bind(channelId,id).first();
 if(!c)return send(env,chat,"Channel not found.");
 const ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
 const heading=ar?"📢 إدارة قناة النشر":ru?"📢 Управление каналом":tr?"📢 Kanal yönetimi":"📢 Channel publishing";
 const status=c.publishing_enabled===0?(ar?"⏸ النشر متوقف":ru?"⏸ Публикация остановлена":tr?"⏸ Yayın duraklatıldı":"⏸ Publishing paused"):(ar?"🟢 النشر مفعّل":ru?"🟢 Публикация включена":tr?"🟢 Yayın etkin":"🟢 Publishing enabled");
 const post=c.post_template||(ar?"⚡ تحديث جديد للعبة OXIDE: Survival Island!\n\n⚙️ الإصدار: /إصدار\n\n✨ /مميزات\n\n📦 رابط التنزيل: /رابط":"⚡ New OXIDE: Survival Island update!\n\n⚙️ VERSION | /إصدار\n\n✨ /مميزات\n\n📦 Download | /رابط");
 const body=heading+"\n"+c.title+"\n"+status+"\n\n📝 "+(ar?"معاينة المنشور":ru?"Предпросмотр публикации":tr?"Gönderi önizlemesi":"Post preview")+"\n"+post.slice(0,3000);
 const toggle=c.publishing_enabled===0?(ar?"▶️ تشغيل النشر":ru?"▶️ Включить публикацию":tr?"▶️ Yayını başlat":"▶️ Enable publishing"):(ar?"⏸ إيقاف النشر":ru?"⏸ Остановить публикацию":tr?"⏸ Yayını durdur":"⏸ Pause publishing");
 const rows=[
  [{text:ar?"✏️ تعديل منشور":ru?"✏️ Изменить публикацию":tr?"✏️ Gönderiyi düzenle":"✏️ Edit post",callback_data:"setting:text:"+c.id}],
  [{text:ar?"🖼️ تغيير الصورة":ru?"🖼️ Изменить фото":tr?"🖼️ Fotoğrafı değiştir":"🖼️ Change image",callback_data:"setting:image:"+c.id}],
  [{text:toggle,callback_data:"channel:toggle:"+c.id}],
  [{text:ar?"↩️ العودة":ru?"↩️ Назад":tr?"↩️ Geri":"↩️ Back",callback_data:"service:oxide"}]
 ];
 if(c.image_file_id){
  const prior=await env.DB.prepare("SELECT ui_message_id FROM users WHERE user_id=?").bind(chat).first().catch(()=>null);
  if(prior?.ui_message_id)await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:prior.ui_message_id}).catch(()=>null);
  const result=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo:c.image_file_id,caption:body.slice(0,1024),reply_markup:inline(rows)});
  if(result?.ok&&result.result?.message_id)await env.DB.prepare("UPDATE users SET ui_message_id=? WHERE user_id=?").bind(result.result.message_id,chat).run().catch(()=>null);
  return result;
 }
 return send(env,chat,body,inline(rows));
}
async function settingsMenu(env,chat,id,lang,editMessage=null){
 const ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
 const title=ar?"⚙️ إعدادات GAME PULSE":ru?"⚙️ Настройки GAME PULSE":tr?"⚙️ GAME PULSE Ayarları":"⚙️ GAME PULSE Settings";
 const description=ar
  ?"تحكّم في تجربة النشر وإدارة قنواتك بسهولة.\n\nاختر القسم الذي تريد العمل عليه:"
  :ru
   ?"Управляйте публикациями и своими каналами в одном месте.\n\nВыберите нужный раздел:"
   :tr
    ?"Yayınlarınızı ve kanallarınızı tek yerden yönetin.\n\nİşlem yapmak istediğiniz bölümü seçin:"
    :"Manage your publishing experience and channels in one place.\n\nChoose a section to continue:";
 const edit=ar?"✏️ تعديل منشور":ru?"✏️ Изменить публикацию":tr?"✏️ Gönderiyi düzenle":"✏️ Edit post";
 const auto=ar?"⚡ النشر التلقائي":ru?"⚡ Автоматическая публикация":tr?"⚡ Otomatik yayın":"⚡ Automatic publishing";
 const notices=ar?"🔔 الإشعارات":ru?"🔔 Уведомления":tr?"🔔 Bildirimler":"🔔 Notifications";
 const back=ar?"⬅️ رجوع":ru?"⬅️ Назад":tr?"⬅️ Geri":"⬅️ Back";
 const body=title+"\n\n"+description;
 const markup=inline([
  [{text:edit,callback_data:"settings:edit:pending",style:"primary"}],
  [{text:auto,callback_data:"settings:auto:pending",style:"primary"}],
  [{text:notices,callback_data:"settings:notifications",style:"primary"}],
  [{text:back,callback_data:"menu:home",style:"danger"}]
 ]);
 return editMessage?replaceScreen(env,chat,editMessage,body,markup):send(env,chat,body,markup);
}
async function editPostSettings(env,chat,id,lang,editMessage=null){
 await ensureIngestTables(env);
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE status='complete' ORDER BY created_at DESC LIMIT 1").first();
 if(!job){
  const body=lang==="ar"?"⚠️ لا يوجد منشور BETA متاح حالياً.":lang==="ru"?"⚠️ Сейчас нет доступной публикации BETA.":"⚠️ No BETA post is currently available.";
  return editMessage?replaceScreen(env,chat,editMessage,body,inline([[{text:lang==="ar"?"⬅️ رجوع":"⬅️ Back",callback_data:"settings:open",style:"danger"}]])):send(env,chat,body);
 }
 const account=await yotoAccount(env,id);
 let storageUserId=id;
 if(account){
  if(!account.encrypted_key||!account.bot_id||account.status==="paused")throw new Error("Your Yoto account is not ready for preview.");
 }else{
  if(!env.ADMIN_ID)throw new Error("ADMIN_ID is not configured.");
  storageUserId=Number(env.ADMIN_ID);
 }
 const link=await getYotoDownloadLink(job,env,storageUserId);
 const customization=await userPostCustomization(env,id);
 const post=customization?renderCustomPost(customization.template,job.version,job.notes).text:buildOxidePost(job.version,job.notes,link,null,null);
 const image=customization?.photo_file_id||OXIDE_UPDATE_IMAGE_URL;
 const rows=[
  [{text:lang==="ar"?"✏️ تعديل":lang==="ru"?"✏️ Изменить":"✏️ Edit",callback_data:"postedit:edit",style:"success"}],
  [{text:lang==="ar"?"♻️ الافتراضية":lang==="ru"?"♻️ По умолчанию":"♻️ Default",callback_data:"postedit:default",style:"primary"}],
  [{text:lang==="ar"?"👁️ معاينة":lang==="ru"?"👁️ Предпросмотр":"👁️ Preview",callback_data:"postedit:preview",style:"primary"}],
  [{text:lang==="ar"?"⬅️ رجوع":lang==="ru"?"⬅️ Назад":"⬅️ Back",callback_data:"settings:open",style:"danger"}]
 ];
 const previousUi=await env.DB.prepare("SELECT ui_message_id FROM users WHERE user_id=?").bind(id).first().catch(()=>null);
 const previousMessageId=editMessage?.message_id||previousUi?.ui_message_id;
 if(previousMessageId)await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:previousMessageId}).catch(()=>null);
 const result=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo:image,caption:post.slice(0,1024),parse_mode:"HTML",reply_markup:inline(rows)});
 if(result?.ok&&result.result?.message_id)await env.DB.prepare("UPDATE users SET ui_message_id=? WHERE user_id=?").bind(result.result.message_id,id).run().catch(()=>null);
 return result;
}
async function automaticPublishingSettings(env,chat,id,lang,editMessage=null){
 const ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
 const q=await env.DB.prepare("SELECT id,title,username,publishing_enabled FROM channels WHERE user_id=? ORDER BY id DESC").bind(id).all();
 const back=ar?"⬅️ رجوع":ru?"⬅️ Назад":tr?"⬅️ Geri":"⬅️ Back";
 const body=ar?"⚡ النشر التلقائي\n\nمن هنا يمكنك تفعيل أو إيقاف النشر التلقائي لكل قناة على حدة.\n\n⏸️ مفعّل: يتم نشر التحديثات تلقائياً.\n▶️ متوقف: لن يتم نشر التحديثات تلقائياً.\n\nتحكّم بسهولة في نشر تحديثات BETA على قنواتك.":ru?"⚡ Настройки автоматической публикации\n\nВыберите каналы для автоматической публикации:":tr?"⚡ Otomatik yayın ayarları\n\nOtomatik yayın yapacak kanalları seçin:":"⚡ Automatic publishing settings\n\nChoose which channels can publish automatically:";
 const rows=[];
 for(const c of q.results||[]){
  const title=c.title||(c.username?"@"+c.username:(ar?"قناة Telegram":"Telegram channel"));
  const active=c.publishing_enabled!==0;
  rows.push([{text:(active?"⏸️ ":"▶️ ")+title,callback_data:"auto:toggle:"+c.id,style:active?"success":"danger"}]);
 }
 if(!(q.results||[]).length)rows.push([{text:ar?"لا توجد قنوات مضافة":ru?"Нет добавленных каналов":tr?"Eklenmiş kanal yok":"No channels added",callback_data:"settings:auto",style:"danger"}]);
 rows.push([{text:back,callback_data:"settings:open",style:"danger"}]);
 const markup=inline(rows);
 return editMessage?replaceScreen(env,chat,editMessage,body,markup):send(env,chat,body,markup);
}
async function ensureSupportTables(env) {
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS support_messages (admin_message_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, user_chat_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
}
function adminKeyboard() {
 return inline([
  [{text:"📢 نشر OXIDE 1.25.12131b",callback_data:"admin:publish_latest",style:"success"}],
  [{text:"⬅️ تحديث لوحة المدير",callback_data:"admin:home"}]
 ]);
}
async function adminPanel(env, chat) {
 const users = await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first();
 const channels = await env.DB.prepare("SELECT COUNT(*) AS total FROM channels").first();
 const body = [
  "🛠 GAME PULSE — لوحة المدير",
  "",
  "👥 المستخدمون: " + (users?.total ?? 0),
  "📢 القنوات المسجلة: " + (channels?.total ?? 0),
  "",
  "📦 الإصدار 1.25.12131b جاهز للنشر في قناتك المسجلة فقط.",
  "لن تتم إعادة رفع الملف إلى Yoto."
 ].join("\n");
 return send(env, chat, body, adminKeyboard());
}
async function publishLatestOxideForAdmin(env, adminId, chat) {
 const version = "1.25.12131b";
 await ensureIngestTables(env);
 const job = await env.DB.prepare("SELECT * FROM oxide_uploads WHERE version=? AND status='complete' ORDER BY created_at DESC LIMIT 1").bind(version).first();
 if (!job) return send(env, chat, "❌ لم يتم العثور على إصدار مكتمل: " + version);
 const saved = await env.DB.prepare("SELECT url FROM oxide_user_yoto_links WHERE upload_id=? AND user_id=?").bind(job.upload_id, adminId).first().catch(()=>null);
 const central = saved?.url ? saved : await env.DB.prepare("SELECT url FROM oxide_yoto_links WHERE upload_id=?").bind(job.upload_id).first().catch(()=>null);
 if (!central?.url || !/^https:\/\//i.test(central.url)) return send(env, chat, "❌ رابط Yoto المحفوظ غير موجود. لم يتم رفع أي ملف.");
 const channels = await env.DB.prepare("SELECT * FROM channels WHERE user_id=? AND publishing_enabled!=0 ORDER BY id").bind(adminId).all();
 const targets = channels.results || [];
 if (!targets.length) return send(env, chat, "⚠️ لا توجد قناة نشطة مسجلة في حسابك.");
 let published = 0, skipped = 0;
 for (const channel of targets) {
  await env.DB.prepare("INSERT OR IGNORE INTO oxide_channel_deliveries(upload_id,user_id,channel_id,status) VALUES(?,?,?,'pending')").bind(job.upload_id,adminId,channel.id).run();
  const prior = await env.DB.prepare("SELECT status FROM oxide_channel_deliveries WHERE upload_id=? AND user_id=? AND channel_id=?").bind(job.upload_id,adminId,channel.id).first();
  if (prior?.status === "published") { skipped++; continue; }
  const post = buildOxidePost(job.version,job.notes,central.url,channel.extra_text,channel.post_template);
  let result;
  if (post.length <= 1024) {
   result = await api(env.BOT_TOKEN,"sendPhoto",{chat_id:channel.chat_id,photo:OXIDE_UPDATE_IMAGE_URL,caption:post,parse_mode:"HTML",reply_markup:betaDownloadMarkup(job,central.url)});
  } else {
   const photoResult = await api(env.BOT_TOKEN,"sendPhoto",{chat_id:channel.chat_id,photo:OXIDE_UPDATE_IMAGE_URL});
   if (!photoResult?.ok) throw new Error(photoResult?.description || "Telegram image publish failed");
   result = await api(env.BOT_TOKEN,"sendMessage",{chat_id:channel.chat_id,text:post,parse_mode:"HTML",disable_web_page_preview:false,reply_markup:betaDownloadMarkup(job,central.url)});
  }
  if (!result?.ok) throw new Error(result?.description || "Telegram publish failed");
  await env.DB.prepare("UPDATE oxide_channel_deliveries SET status='published' WHERE upload_id=? AND user_id=? AND channel_id=?").bind(job.upload_id,adminId,channel.id).run();
  published++;
 }
 return send(env,chat,"✅ اكتمل النشر.\n📦 الإصدار: "+version+"\n📢 القنوات التي نُشر فيها: "+published+"\n⏭️ تم تجاوز المنشورات السابقة: "+skipped+"\n☁️ لم تتم إعادة رفع الملف إلى Yoto.");
}
async function previewCurrentBeta(env,chat,id,lang){
 await ensureIngestTables(env);
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE status='complete' ORDER BY created_at DESC LIMIT 1").first();
 if(!job)return send(env,chat,lang==="ar"?"⚠️ لا يوجد إصدار BETA مكتمل ومتاح حالياً.":lang==="ru"?"⚠️ Нет доступной завершённой BETA-версии.":"⚠️ No completed BETA version is currently available.");
 const channels=await env.DB.prepare("SELECT * FROM channels WHERE user_id=? AND (publishing_enabled IS NULL OR publishing_enabled<>0) ORDER BY id").bind(id).all();
 const targets=channels.results||[];
 if(!targets.length)return send(env,chat,lang==="ar"?"⚠️ أضف قناة وفعّل ذلك مجدداً.":lang==="ru"?"⚠️ Добавьте канал и снова включите публикацию.":"⚠️ Add a channel and enable publishing again.",inline([[{text:lang==="ar"?"رجوع":lang==="ru"?"Назад":"Back",callback_data:"menu:home",style:"primary"}]]));
 for(const c of targets){
  await env.DB.prepare("INSERT OR IGNORE INTO oxide_channel_deliveries(upload_id,user_id,channel_id,status) VALUES(?,?,?,'pending')").bind(job.upload_id,id,c.id).run();
 }
 const account=await yotoAccount(env,id);
 let storageUserId=id;
 if(account){
  if(!account.encrypted_key||!account.bot_id)throw new Error("Your Yoto account is incomplete. Reconnect Yoto before publishing.");
  if(account.status==="paused")throw new Error("Your Yoto account is paused. Resume it before publishing.");
 }else{
  if(!env.ADMIN_ID)throw new Error("ADMIN_ID is not configured for users without their own Yoto account.");
  storageUserId=Number(env.ADMIN_ID);
 }
 const link=await getYotoDownloadLink(job,env,storageUserId);
 const previewChannel=targets[0]||null;
 const post=buildOxidePost(job.version,job.notes,link,previewChannel?.extra_text,previewChannel?.post_template);
 const body=post;
 const prior=await env.DB.prepare("SELECT ui_message_id FROM users WHERE user_id=?").bind(chat).first().catch(()=>null);
 if(prior?.ui_message_id)await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:prior.ui_message_id}).catch(()=>null);
 const rows=[[{text:lang==="ar"?"إرسال إلى قناة 📢":lang==="ru"?"Отправить в канал 📢":lang==="tr"?"Kanala gönder 📢":"Send to channel 📢",callback_data:"beta:channel:"+job.upload_id,style:"primary"}],[{text:lang==="ar"?"إرسال هنا ⬇️":lang==="ru"?"Отправить сюда ⬇️":lang==="tr"?"Buraya gönder ⬇️":"Send here ⬇️",callback_data:"beta:here:"+job.upload_id,style:"primary"}],[{text:lang==="ar"?"رجوع":lang==="ru"?"Назад":lang==="tr"?"Geri":"Back",callback_data:"beta:cancel",style:"danger"}]];
 let result;
 if(body.length<=1024){
  result=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo:OXIDE_UPDATE_IMAGE_URL,caption:body,parse_mode:"HTML",reply_markup:inline(rows)});
  if(result?.ok&&result.result?.message_id)await env.DB.prepare("UPDATE users SET ui_message_id=? WHERE user_id=?").bind(result.result.message_id,chat).run().catch(()=>null);
  return result;
 }
 const photo=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo:OXIDE_UPDATE_IMAGE_URL,caption:lang==="ar"?"🧪 معاينة إصدار BETA الحالي":"🧪 Current BETA version preview"});
 if(!photo?.ok)throw new Error(photo?.description||"Could not send BETA preview image");
 result=await api(env.BOT_TOKEN,"sendMessage",{chat_id:chat,text:body,parse_mode:"HTML",reply_markup:inline(rows)});
 if(result?.ok&&result.result?.message_id)await env.DB.prepare("UPDATE users SET ui_message_id=? WHERE user_id=?").bind(result.result.message_id,chat).run().catch(()=>null);
 return result;
}
async function confirmCurrentBetaChannel(env,chat,id,uploadId,message,lang){
 await ensureIngestTables(env);
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=? AND status='complete'").bind(uploadId).first();
 if(!job)return send(env,chat,"❌ This BETA version is no longer available.");
 const result=await env.DB.prepare("SELECT title,username FROM channels WHERE user_id=? AND (publishing_enabled IS NULL OR publishing_enabled<>0) ORDER BY id").bind(id).all();
 const targets=result.results||[];
 if(!targets.length)return send(env,chat,lang==="ar"?"⚠️ لا توجد قنوات نشطة للنشر.":"⚠️ No active channels to publish to.");
 const names=targets.map(c=>c.username?"@"+c.username:(c.title||"Telegram")).join("، ");
 const question=lang==="ar"?"هل أنت متأكد من نشر المنشور في قناة "+names+"؟":lang==="ru"?"Вы уверены, что хотите опубликовать этот пост в канале "+names+"?":lang==="tr"?"Bu gönderiyi şu kanallarda yayınlamak istediğinizden emin misiniz: "+names+"?":"Are you sure you want to publish this post to: "+names+"?";
 await api(env.BOT_TOKEN,"editMessageReplyMarkup",{chat_id:chat,message_id:message.message_id,reply_markup:inline([])}).catch(()=>null);
 const prompt=await api(env.BOT_TOKEN,"sendMessage",{chat_id:chat,text:question,reply_markup:inline([
  [{text:lang==="ar"?"نعم ✅":lang==="ru"?"Да ✅":lang==="tr"?"Evet ✅":"Yes ✅",callback_data:"beta:confirm:"+uploadId,style:"success"}],
  [{text:lang==="ar"?"إلغاء ❌":lang==="ru"?"Отмена ❌":lang==="tr"?"İptal ❌":"Cancel ❌",callback_data:"beta:cancel",style:"danger"}]
 ])});
 if(prompt?.ok&&prompt.result?.message_id)await env.DB.prepare("UPDATE users SET ui_message_id=? WHERE user_id=?").bind(prompt.result.message_id,chat).run().catch(()=>null);
 return prompt;
}
async function sendCurrentBetaHere(env,chat,id,uploadId,lang,message){
 await ensureIngestTables(env);
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=? AND status='complete'").bind(uploadId).first();
 if(!job)return send(env,chat,"❌ This BETA version is no longer available.");
 const account=await yotoAccount(env,id);
 let storageUserId=id;
 if(account){
  if(!account.encrypted_key||!account.bot_id)throw new Error("Your Yoto account is incomplete. Reconnect Yoto before publishing.");
  if(account.status==="paused")throw new Error("Your Yoto account is paused. Resume it before publishing.");
 }else{
  if(!env.ADMIN_ID)throw new Error("ADMIN_ID is not configured.");
  storageUserId=Number(env.ADMIN_ID);
 }
 const link=await getYotoDownloadLink(job,env,storageUserId);
 const post=buildOxidePost(job.version,job.notes,link,null,null);
 await api(env.BOT_TOKEN,"editMessageReplyMarkup",{chat_id:chat,message_id:message.message_id,reply_markup:inline([])}).catch(()=>null);
 let sent;
 if(post.length<=1024)sent=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo,caption:post,parse_mode:"HTML",reply_markup:markup});
 else{
  const photo=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo:OXIDE_UPDATE_IMAGE_URL});
  if(!photo?.ok)throw new Error(photo?.description||"Could not send BETA image to this chat");
  sent=await api(env.BOT_TOKEN,"sendMessage",{chat_id:chat,text:post,parse_mode:"HTML",disable_web_page_preview:false,reply_markup:betaDownloadMarkup(job,link)});
 }
 if(!sent?.ok)throw new Error(sent?.description||"Could not send BETA post to this chat");
 return replaceScreen(env,chat,message,homeText(lang),await mainMenuButtons(env,lang));
}
async function publishCurrentBetaForUser(env,chat,id,uploadId,lang){
 await ensureIngestTables(env);
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=? AND status='complete'").bind(uploadId).first();
 if(!job)return send(env,chat,"❌ This BETA version is no longer available.");
 const channels=await env.DB.prepare("SELECT * FROM channels WHERE user_id=? AND (publishing_enabled IS NULL OR publishing_enabled<>0) ORDER BY id").bind(id).all();
 const targets=channels.results||[];
 if(!targets.length)return send(env,chat,lang==="ar"?"⚠️ لا توجد قنوات نشطة للنشر.":"⚠️ No active channels to publish to.");
 const account=await yotoAccount(env,id);
 let storageUserId=id;
 if(account){
  if(!account.encrypted_key||!account.bot_id)throw new Error("Your Yoto account is incomplete. Reconnect Yoto before publishing.");
  if(account.status==="paused")throw new Error("Your Yoto account is paused. Resume it before publishing.");
 }else{
  if(!env.ADMIN_ID)throw new Error("ADMIN_ID is not configured.");
  storageUserId=Number(env.ADMIN_ID);
 }
 let link;
 try{link=await getYotoDownloadLink(job,env,storageUserId);}
 catch(error){await sendUserNotice(env,id,"failure",null,null,error?.message||"تعذر تجهيز رابط التنزيل");throw error;}
 let published=0;
 for(const channel of targets){
  try{
   await env.DB.prepare("INSERT OR IGNORE INTO oxide_channel_deliveries(upload_id,user_id,channel_id,status) VALUES(?,?,?,'pending')").bind(uploadId,id,channel.id).run();
   const customization=await userPostCustomization(env,id);
   const rendered=customization?renderCustomPost(customization.template,job.version,job.notes):null;
   const post=rendered?rendered.text:buildOxidePost(job.version,job.notes,link,channel.extra_text,channel.post_template);
   const photo=customization?.photo_file_id||OXIDE_UPDATE_IMAGE_URL;
   const markup=rendered?inline([[{text:rendered.buttonText,url:link,style:"success"}]]):betaDownloadMarkup(job,link);
   let result;
   if(post.length<=1024)result=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:channel.chat_id,photo:OXIDE_UPDATE_IMAGE_URL,caption:post,parse_mode:"HTML",reply_markup:betaDownloadMarkup(job,link)});
   else{
    const photoResult=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:channel.chat_id,photo});
    if(!photoResult?.ok)throw new Error(photoResult?.description||"Telegram image publish failed");
    result=await api(env.BOT_TOKEN,"sendMessage",{chat_id:channel.chat_id,text:post,parse_mode:"HTML",reply_markup:markup});
   }
   if(!result?.ok)throw new Error(result?.description||"Telegram publish failed");
   await env.DB.prepare("UPDATE oxide_channel_deliveries SET status='published' WHERE upload_id=? AND user_id=? AND channel_id=?").bind(uploadId,id,channel.id).run();
   published++;
   await sendUserNotice(env,id,"success",job,channel);
  }catch(error){
   await sendUserNotice(env,id,"failure",null,channel,error?.message||"تعذر نشر المنشور");
   throw error;
  }
 }
 return send(env,chat,lang==="ar"?"✅ اكتمل النشر من جديد.\n📦 الإصدار: "+job.version+"\n📢 تم إرسال المنشور إلى: "+published+" قناة":"✅ Published again.\nVersion: "+job.version+"\nSent to: "+published+" channels");
}
async function processUpdate(update,env){
 const msg=update.message,cb=update.callback_query;
 const FLOW={
  en:{add:"📢 Add channel",choose:"🌍 Choose your language:",oxide:"🎮 OXIDE\nChoose your platform:",yoto:"☁️ Send your Yoto Files API Key. It will be verified and stored encrypted. Send /cancel to stop.",keybad:"❌ The Yoto API Key could not be verified. Please try again.",nobots:"No storage bots found. Create one in Yoto Files and try again.",bots:"✅ Yoto connected. Choose your storage bot:",botok:"✅ Yoto connected successfully!\n\nAdd @GAMEPULSE_VIPBOT to your Telegram channel as an administrator with permission to post, then send the channel @username or ID.",badchannel:"❌ I cannot access that channel. Check that I am an administrator with posting permission, then send its @username or ID again.",template:"✅ Channel connected!\n\n✏️ Send your post text. Use:\n/إصدار — game version\n/مميزات — update notes\n/رابط — clickable Android download link\n\nSend the complete post text now.",photo:"🖼️ Send a photo for your update posts, or press Skip.",skip:"⏭️ Skip",done:"🎉 Setup completed!\n\nYour Yoto account, channel, and post template have been saved. GAME PULSE is ready.",notready:"This platform is not available yet. Please choose ANDROID for now.",saved:"✅ Saved successfully.",settings:"⚙️ Publishing settings",edit:"✏️ Edit post text",image:"🖼️ Change post photo",another:"📢 Add another channel",cancel:"Cancelled."},
  ru:{add:"📢 Добавить канал",choose:"🌍 Выберите язык:",oxide:"🎮 OXIDE\nВыберите платформу:",yoto:"☁️ Отправьте API Key Yoto Files. Он будет проверен и сохранён в зашифрованном виде. /cancel — отмена.",keybad:"❌ Не удалось проверить API Key Yoto. Попробуйте ещё раз.",nobots:"Боты хранения не найдены. Создайте бота в Yoto Files.",bots:"✅ Yoto подключён. Выберите бота хранения:",botok:"✅ Yoto подключён!\n\nДобавьте @GAMEPULSE_VIPBOT в канал администратором с правом публикации, затем отправьте @username или ID канала.",badchannel:"❌ Нет доступа к каналу. Проверьте права администратора и отправьте @username или ID ещё раз.",template:"✅ Канал подключён!\n\n✏️ Отправьте текст публикации. Команды:\n/إصدار — версия\n/مميزات — описание обновления\n/رابط — ссылка Android\n\nОтправьте полный текст.",photo:"🖼️ Отправьте фото для публикаций или нажмите «Пропустить».",skip:"⏭️ Пропустить",done:"🎉 Настройка завершена! Аккаунт Yoto, канал и шаблон сохранены.",notready:"Эта платформа пока недоступна. Выберите ANDROID.",saved:"✅ Сохранено.",settings:"⚙️ Настройки публикации",edit:"✏️ Изменить текст",image:"🖼️ Изменить фото",another:"📢 Добавить канал",cancel:"Отменено."},
  ar:{add:"📢 إضافة قناة للنشر",choose:"🌍 اختر لغتك:",oxide:"🎮 OXIDE\nاختر المنصة:",yoto:"☁️ أرسل API Key الخاص بك من Yoto Files. سيتم التحقق منه وحفظه بشكل مشفّر. أرسل /cancel للإلغاء.",keybad:"❌ لم نتمكن من التحقق من مفتاح Yoto. تأكد منه وأرسله مجدداً.",nobots:"لم نعثر على بوت تخزين في حسابك. أنشئ بوتاً في Yoto Files ثم حاول مجدداً.",bots:"✅ تم ربط حساب Yoto. اختر بوت التخزين:",botok:"✅ تم ربط Yoto بنجاح!\n\nأضف @GAMEPULSE_VIPBOT إلى قناتك كمشرف مع صلاحية النشر، ثم أرسل @username القناة أو معرّفها الرقمي.",badchannel:"❌ لم أتمكن من الوصول إلى القناة. تأكد من صلاحية المشرف والنشر ثم أرسل @username أو المعرّف مجدداً.",template:"✅ تم ربط القناة!\n\n✏️ أرسل نص المنشور. استخدم الأوامر:\n/إصدار — رقم الإصدار\n/مميزات — مميزات التحديث\n/رابط — رابط تنزيل Android قابل للضغط\n\nأرسل نص المنشور كاملاً الآن.",photo:"🖼️ أرسل صورة لتظهر مع منشورات التحديث، أو اضغط تخطي للمتابعة دون صورة.",skip:"⏭️ تخطي",done:"🎉 اكتمل الإعداد! تم حفظ حساب Yoto والقناة وقالب المنشور. GAME PULSE جاهز.",notready:"هذه المنصة غير متاحة حالياً. اختر ANDROID الآن.",saved:"✅ تم الحفظ بنجاح.",settings:"⚙️ إعدادات النشر",edit:"✏️ تعديل نص المنشور",image:"🖼️ تغيير صورة المنشور",another:"📢 إضافة قناة أخرى",cancel:"تم الإلغاء."},
  tr:{add:"📢 Kanal ekle",choose:"🌍 Dilinizi seçin:",oxide:"🎮 OXIDE\nPlatformunuzu seçin:",yoto:"☁️ Yoto Files API Key'inizi gönderin. Doğrulanıp şifreli saklanacaktır. İptal için /cancel.",keybad:"❌ Yoto API Key doğrulanamadı. Tekrar deneyin.",nobots:"Depolama botu bulunamadı. Yoto Files'ta bir bot oluşturun.",bots:"✅ Yoto bağlandı. Depolama botunuzu seçin:",botok:"✅ Yoto bağlandı!\n\n@GAMEPULSE_VIPBOT botunu kanalınıza gönderi izni olan yönetici olarak ekleyin ve kanal @username veya ID gönderin.",badchannel:"❌ Kanala erişemiyorum. Yönetici ve gönderi iznini kontrol edip @username veya ID'yi tekrar gönderin.",template:"✅ Kanal bağlandı!\n\n✏️ Gönderi metninizi gönderin. Komutlar:\n/إصدار — sürüm\n/مميزات — yenilikler\n/رابط — tıklanabilir Android bağlantısı\n\nTam metni gönderin.",photo:"🖼️ Gönderiler için fotoğraf gönderin veya Atla'ya basın.",skip:"⏭️ Atla",done:"🎉 Kurulum tamamlandı! Yoto hesabı, kanal ve şablon kaydedildi.",notready:"Bu platform henüz hazır değil. Şimdilik ANDROID seçin.",saved:"✅ Kaydedildi.",settings:"⚙️ Yayın ayarları",edit:"✏️ Metni düzenle",image:"🖼️ Fotoğrafı değiştir",another:"📢 Başka kanal ekle",cancel:"İptal edildi."}
 };
 FLOW.fr={...FLOW.en,choose:"🌍 Choisissez votre langue :",oxide:"🎮 OXIDE\nChoisissez votre plateforme :",yoto:"☁️ Envoyez votre clé API Yoto Files. Elle sera vérifiée et stockée de manière chiffrée. /cancel pour annuler.",keybad:"❌ La clé API Yoto n’a pas pu être vérifiée. Réessayez.",nobots:"Aucun bot de stockage trouvé. Créez-en un dans Yoto Files.",bots:"✅ Yoto connecté. Choisissez votre bot de stockage :",botok:"✅ Yoto connecté !\n\nAjoutez le bot à votre chaîne comme administrateur avec le droit de publier, puis envoyez le @username ou l’identifiant de la chaîne.",badchannel:"❌ Impossible d’accéder à cette chaîne. Vérifiez les droits administrateur et publication.",template:"✅ Chaîne connectée ! Envoyez le texte de votre publication.",photo:"🖼️ Envoyez une photo pour vos publications ou appuyez sur Ignorer.",skip:"⏭️ Ignorer",done:"🎉 Configuration terminée !",notready:"Cette plateforme n’est pas encore disponible. Choisissez ANDROID.",saved:"✅ Enregistré.",settings:"⚙️ Paramètres de publication",edit:"✏️ Modifier le texte",image:"🖼️ Changer la photo",another:"📢 Ajouter une autre chaîne",cancel:"Annulé."};
 if(cb){
  const data=cb.data||"",id=cb.from.id,chat=cb.message.chat.id,u=await user(env,id),lang=u.language||"en",t=FLOW[lang]||FLOW.en;
  await api(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:cb.id});
  if(data.startsWith("lang:")){
   const l=data.split(":")[1];if(!LANGS.includes(l))return;
   await env.DB.prepare("UPDATE users SET language=?,state=NULL,state_data=NULL WHERE user_id=?").bind(l,id).run();
   return replaceScreen(env,chat,cb.message,homeText(l),await mainMenuButtons(env,l));
  }
  if(data==="menu:home")return replaceScreen(env,chat,cb.message,homeText(lang),await mainMenuButtons(env,lang));
  if(data==="beta:current")return previewCurrentBeta(env,chat,id,lang);
  if(data==="beta:cancel")return replaceScreen(env,chat,cb.message,homeText(lang),await mainMenuButtons(env,lang));
  if(data.startsWith("beta:channel:"))return confirmCurrentBetaChannel(env,chat,id,data.slice("beta:channel:".length),cb.message,lang);
  if(data.startsWith("beta:here:"))return sendCurrentBetaHere(env,chat,id,data.slice("beta:here:".length),lang,cb.message);
  if(data.startsWith("beta:confirm:"))return publishCurrentBetaForUser(env,chat,id,data.slice("beta:confirm:".length),lang);
  if(data==="settings:home"||data==="settings:open")return settingsMenu(env,chat,id,lang,cb.message);
  if(data==="settings:notifications")return notificationSettingsMenu(env,chat,id,lang,cb.message);
  if(data==="settings:edit:pending")return editPostSettings(env,chat,id,lang,cb.message);
  if(data==="postedit:preview"){
   await ensureIngestTables(env);
   const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE status='complete' ORDER BY created_at DESC LIMIT 1").first();
   if(!job)return editPostSettings(env,chat,id,lang,cb.message);
   const account=await yotoAccount(env,id);
   let storageUserId=id;
   if(account){
    if(!account.encrypted_key||!account.bot_id||account.status==="paused")throw new Error("Your Yoto account is not ready for preview.");
   }else{
    if(!env.ADMIN_ID)throw new Error("ADMIN_ID is not configured.");
    storageUserId=Number(env.ADMIN_ID);
   }
   const link=await getYotoDownloadLink(job,env,storageUserId);
   const customization=await userPostCustomization(env,id);
   const rendered=customization?renderCustomPost(customization.template,job.version,job.notes):null;
   const post=rendered?rendered.text:buildOxidePost(job.version,job.notes,link,null,null);
   const image=customization?.photo_file_id||OXIDE_UPDATE_IMAGE_URL;
   const markup=inline([
    [{text:rendered?rendered.buttonText:"🧪 BETA / "+job.version+" 📥",callback_data:"postedit:preview:beta:noaction",style:"success"}],
    [{text:lang==="ar"?"⬅️ خروج من المعاينة":lang==="ru"?"⬅️ Выйти из предпросмотра":"⬅️ Exit preview",callback_data:"postedit:exit",style:"danger"}]
   ]);
   await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:cb.message.message_id}).catch(()=>null);
    const result=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo:image,caption:post.slice(0,1024),parse_mode:"HTML",reply_markup:markup});
   if(result?.ok&&result.result?.message_id)await env.DB.prepare("UPDATE users SET ui_message_id=? WHERE user_id=?").bind(result.result.message_id,id).run().catch(()=>null);
   return result;
  }
  if(data==="postedit:preview:beta:noaction")return;
  if(data==="postedit:exit")return editPostSettings(env,chat,id,lang,cb.message);
  if(data==="postedit:default"){await env.DB.prepare("DELETE FROM user_post_customizations WHERE user_id=?").bind(id).run();return editPostSettings(env,chat,id,lang,cb.message);}
  if(data==="postedit:edit"){
   const body=lang==="ar"
    ?"✏️ <b>إنشاء منشور مخصص</b>\n\n🧩 <b>الرموز المتاحة:</b>\n{A} — رقم الإصدار تلقائياً\n{B} — مميزات التحديث تلقائياً\n\n🔗 <b>زر التنزيل:</b> ضع العبارة بين قوسين عاديين ( ) لتتحول إلى زر يفتح رابط التحميل.\n\n💡 <b>مثال على شكل المنشور:</b>\n<blockquote>🚀 تحديث جديد للعبة OXIDE!\n\n🧪 الإصدار: {A}\n\n✨ ما الجديد؟\n{B}\n\n📥 التنزيل من هنا: (اضغط هنا)</blockquote>\n\n👇 اضغط على أزرار الرموز لنسخها مباشرة."
    :lang==="ru"
    ?"✏️ <b>Создание публикации</b>\n\n🧩 <b>Доступные обозначения:</b>\n{A} — номер версии\n{B} — список изменений\n\n🔗 Текст в круглых скобках ( ) станет кнопкой скачивания.\n\n💡 <b>Пример:</b>\n<blockquote>🚀 Новое обновление OXIDE!\n\n🧪 Версия: {A}\n\n✨ Что нового?\n{B}\n\n📥 Скачать: (Нажмите здесь)</blockquote>\n\n👇 Нажмите кнопки ниже, чтобы скопировать обозначения."
    :"✏️ <b>Create a custom post</b>\n\n🧩 <b>Available symbols:</b>\n{A} — version number\n{B} — update features\n\n🔗 Text inside parentheses ( ) becomes the download button.\n\n💡 <b>Example:</b>\n<blockquote>🚀 New OXIDE update!\n\n🧪 Version: {A}\n\n✨ What’s new?\n{B}\n\n📥 Download here: (Click here)</blockquote>\n\n👇 Tap the buttons below to copy the symbols.";
   const copyRows=[
    [{text:"📋 نسخ {A}",copy_text:{text:"{A}"},style:"primary"},{text:"📋 نسخ {B}",copy_text:{text:"{B}"},style:"primary"}],
    [{text:"🔗 نسخ مثال زر التنزيل",copy_text:{text:"(اضغط هنا)"},style:"primary"}],
    [{text:lang==="ar"?"⬅️ رجوع":lang==="ru"?"⬅️ Назад":"⬅️ Back",callback_data:"settings:edit:pending",style:"danger"}]
   ];
   await env.DB.prepare("UPDATE users SET state='post_custom_text',state_data=NULL WHERE user_id=?").bind(id).run();
   return replaceScreen(env,chat,cb.message,body+"\n\n📩 أرسل الآن نص المنشور الذي تريد استخدامه.",inline(copyRows),{parse_mode:"HTML"});
  }
  if(data.startsWith("postedit:"))return editPostSettings(env,chat,id,lang,cb.message);
  if(data==="settings:auto"||data==="settings:auto:pending")return automaticPublishingSettings(env,chat,id,lang,cb.message);
  if(data.startsWith("auto:toggle:")){
   const channelId=Number(data.split(":")[2]);
   const channel=await env.DB.prepare("SELECT id FROM channels WHERE id=? AND user_id=?").bind(channelId,id).first();
   if(!channel)return automaticPublishingSettings(env,chat,id,lang,cb.message);
   await env.DB.prepare("UPDATE channels SET publishing_enabled=CASE WHEN publishing_enabled=0 THEN 1 ELSE 0 END WHERE id=? AND user_id=?").bind(channelId,id).run();
   return automaticPublishingSettings(env,chat,id,lang,cb.message);
  }
  if(data.startsWith("notifications:toggle:")){
   const key=data.split(":")[2],allowed=["publish_success","new_release","publish_failure"];
   if(!allowed.includes(key))return notificationSettingsMenu(env,chat,id,lang,cb.message);
   const current=await notificationSettings(env,id),next=current[key]?0:1;
   await env.DB.prepare("UPDATE user_notification_settings SET "+key+"=? WHERE user_id=?").bind(next,id).run();
   return notificationSettingsMenu(env,chat,id,lang,cb.message);
  }
  if(data==="support:home"){
   await env.DB.prepare("UPDATE users SET state='support_wait',state_data=NULL WHERE user_id=?").bind(id).run();
   const body={
    ar:"🆘 مركز دعم GAME PULSE\n\n💜 نحن هنا لمساعدتك!\n\n💬 اشرح مشكلتك أو اطرح سؤالك، وستصل رسالتك مباشرة إلى فريق الدعم.\n\n📎 يمكنك إرسال نص أو صورة أو ملف.\n⏳ انتظر ردّ المسؤول.\n\n⚡ GAME PULSE — نحن دائمًا بجانبك!",
    en:"🆘 GAME PULSE Support Center\n\n💜 We’re here to help!\n\n💬 Describe your issue or ask a question. Your message will be sent directly to our support team.\n\n📎 You can send text, photos, or files.\n⏳ Please wait for an administrator’s reply.\n\n⚡ GAME PULSE — We’re always here for you!",
    ru:"🆘 Центр поддержки GAME PULSE\n\n💜 Мы всегда готовы помочь!\n\n💬 Опишите проблему или задайте вопрос — ваше сообщение будет доставлено прямо в службу поддержки.\n\n📎 Можно отправить текст, фото или файл.\n⏳ Дождитесь ответа администратора.\n\n⚡ GAME PULSE — Мы всегда рядом!",
    tr:"🆘 GAME PULSE Destek Merkezi\n\n💜 Size yardımcı olmak için buradayız!\n\n💬 Sorununuzu açıklayın veya sorunuzu yazın. Mesajınız doğrudan destek ekibimize iletilecektir.\n\n📎 Metin, fotoğraf veya dosya gönderebilirsiniz.\n⏳ Yönetici yanıtını bekleyin.\n\n⚡ GAME PULSE — Her zaman yanınızdayız!",
    fr:"🆘 Centre d’assistance GAME PULSE\n\n💜 Nous sommes là pour vous aider !\n\n💬 Décrivez votre problème ou posez votre question. Votre message sera transmis directement à notre équipe d’assistance.\n\n📎 Vous pouvez envoyer un texte, une photo ou un fichier.\n⏳ Veuillez attendre la réponse d’un administrateur.\n\n⚡ GAME PULSE — Toujours à vos côtés !"
   }[lang]||"🆘 GAME PULSE Support Center\n\n💬 Send your message to our support team.";
   return replaceScreen(env,chat,cb.message,body,inline([[{text:(TXT[lang]||TXT.en).back,callback_data:"menu:home",style:"primary"}]]));
  }
  if(data==="menu:language")return replaceScreen(env,chat,cb.message,t.choose,langButtons());
  if(data==="service:oxide")return yotoUserMenu(env,chat,id);
  if(data.startsWith("platform:")){
   if(data.split(":")[1]!=="ANDROID")return replaceScreen(env,chat,cb.message,t.notready,inline([[{text:"🤖 ANDROID",callback_data:"platform:ANDROID"}]]));
   await env.DB.prepare("UPDATE users SET state='yoto_key',state_data='ANDROID' WHERE user_id=?").bind(id).run();
   return replaceScreen(env,chat,cb.message,t.yoto);
  }
  if(data.startsWith("yoto:select:")){
   const botId=data.split(":")[2],row=await yotoAccount(env,id);if(!row)return replaceScreen(env,chat,cb.message,t.yoto);
   try{
    const key=await decryptYotoKey(env,row.encrypted_key),list=await yotoListBots(env,key);
    const selected=(list.bots||[]).find(x=>String(x.bot_id)===String(botId));if(!selected)throw new Error("Storage bot not found");
    await env.DB.prepare("UPDATE yoto_accounts SET bot_id=? WHERE user_id=?").bind(String(botId),id).run();
    await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
    return channelMenu(env,chat,id,lang);
   }catch(e){return replaceScreen(env,chat,cb.message,"❌ "+e.message);}
  }
  if(data.startsWith("yoto:user_select:")){
   const botId=data.split(":")[2],row=await yotoAccount(env,id);
   if(!row)return yotoUserMenu(env,chat,id);
   try{
    const key=await decryptYotoKey(env,row.encrypted_key),result=await yotoListBots(env,key);
    const selected=(result.bots||[]).find(x=>String(x.bot_id)===String(botId));
    if(!selected)throw new Error("Storage bot not found");
    await env.DB.prepare("UPDATE yoto_accounts SET bot_id=? WHERE user_id=?").bind(String(botId),id).run();
    return yotoUserMenu(env,chat,id);
   }catch(e){return replaceScreen(env,chat,cb.message,"❌ "+e.message,inline([[{text:(TXT[lang]||TXT.en).back,callback_data:"service:oxide",style:"primary"}]]));}
  }
  if(data==="yoto:account_info"){
   const row=await yotoAccount(env,id);
   if(!row)return yotoUserMenu(env,chat,id);
   let botLabel="Storage bot · "+row.bot_id;
   try{
    const key=await decryptYotoKey(env,row.encrypted_key),result=await yotoListBots(env,key);
    const bot=(result.bots||[]).find(x=>String(x.bot_id)===String(row.bot_id));
    if(bot)botLabel=bot.username?"@"+bot.username:"Storage bot · "+row.bot_id;
   }catch{}
   const paused=row.status==="paused";
   const body=lang==="ar"?"☁️ معلومات حساب Yoto\n\n🤖 بوت التخزين: "+botLabel+"\n"+(paused?"⏸ الحالة: متوقف":"🟢 الحالة: متصل")+"\n🔑 API Key: محفوظ ومشفّر":lang==="ru"?"☁️ Информация об аккаунте Yoto\n\n🤖 Бот хранения: "+botLabel+"\n"+(paused?"⏸ Статус: приостановлен":"🟢 Статус: подключён")+"\n🔑 API Key: сохранён и зашифрован":lang==="tr"?"☁️ Yoto hesap bilgileri\n\n🤖 Depolama botu: "+botLabel+"\n"+(paused?"⏸ Durum: duraklatıldı":"🟢 Durum: bağlı")+"\n🔑 API Key: kayıtlı ve şifreli":"☁️ Yoto account information\n\n🤖 Storage bot: "+botLabel+"\n"+(paused?"⏸ Status: paused":"🟢 Status: connected")+"\n🔑 API Key: saved and encrypted";
   const pauseLabel=paused?(lang==="ar"?"🟢 استئناف":lang==="ru"?"🟢 Возобновить":lang==="tr"?"🟢 Devam et":"🟢 Resume"):(lang==="ar"?"🟢 توقيف":lang==="ru"?"🟢 Приостановить":lang==="tr"?"🟢 Duraklat":"🟢 Pause");
   const deleteLabel=lang==="ar"?"🔴 حذف":lang==="ru"?"🔴 Удалить":lang==="tr"?"🔴 Sil":"🔴 Delete";
   const backLabel=(TXT[lang]||TXT.en).back;
   return replaceScreen(env,chat,cb.message,body,inline([[{text:pauseLabel,callback_data:paused?"yoto:resume":"yoto:pause",style:"success"}],[{text:deleteLabel,callback_data:"yoto:delete",style:"danger"}],[{text:backLabel,callback_data:"service:oxide"}]]));
  }
  if(data==="yoto:pause"||data==="yoto:resume"){
   const paused=data==="yoto:pause";
   await env.DB.prepare("UPDATE yoto_accounts SET status=? WHERE user_id=?").bind(paused?"paused":"active",id).run();
   const notice=paused?(lang==="ar"?"⏸ تم توقيف حساب Yoto مؤقتًا. يمكنك استئنافه في أي وقت.":lang==="ru"?"⏸ Аккаунт Yoto приостановлен. Вы можете возобновить его в любое время.":"⏸ Yoto account paused. You can resume it at any time."):(lang==="ar"?"🟢 تم استئناف حساب Yoto.":lang==="ru"?"🟢 Аккаунт Yoto возобновлён.":"🟢 Yoto account resumed.");
   return replaceScreen(env,chat,cb.message,notice,inline([[{text:lang==="ar"?"📋 معلومات الحساب":lang==="ru"?"📋 Информация об аккаунте":"📋 Account information",callback_data:"yoto:account_info"}],[{text:(TXT[lang]||TXT.en).back,callback_data:"service:oxide"}]]));
  }
  if(data==="yoto:delete"){
   const prompt=lang==="ar"?"⚠️ هل تريد حذف حساب Yoto ومفتاح API المحفوظ؟":lang==="ru"?"⚠️ Удалить аккаунт Yoto и сохранённый API Key?":lang==="tr"?"⚠️ Yoto hesabı ve kayıtlı API Key silinsin mi?":"⚠️ Delete your Yoto account and saved API Key?";
   return replaceScreen(env,chat,cb.message,prompt,inline([[{text:lang==="ar"?"🔴 نعم، احذف الحساب":lang==="ru"?"🔴 Да, удалить":lang==="tr"?"🔴 Evet, sil":"🔴 Yes, delete",callback_data:"yoto:delete_confirm",style:"danger"}],[{text:(TXT[lang]||TXT.en).back,callback_data:"yoto:account_info"}]]));
  }
  if(data==="yoto:delete_confirm"){
   await env.DB.prepare("DELETE FROM yoto_accounts WHERE user_id=?").bind(id).run();
   await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
   return replaceScreen(env,chat,cb.message,lang==="ar"?"✅ تم حذف حساب Yoto ومفتاح API المحفوظ.":lang==="ru"?"✅ Аккаунт Yoto и сохранённый API Key удалены.":lang==="tr"?"✅ Yoto hesabı ve сохранённый API Key silindi.":"✅ Yoto account and saved API Key deleted.",inline([[{text:lang==="ar"?"🔑 ربط حساب Yoto":lang==="ru"?"🔑 Подключить Yoto":lang==="tr"?"🔑 Yoto hesabını bağla":"🔑 Connect Yoto",callback_data:"service:oxide",style:"success"}],[{text:(TXT[lang]||TXT.en).back,callback_data:"menu:home"}]]));
  }
  if(data==="yoto:unlink"){
   const prompt=lang==="ar"?"⚠️ هل تريد إلغاء ربط حساب Yoto API؟\n\nسيتم حذف مفتاح API وبوت التخزين المختار من GAME PULSE. لن تُحذف قنواتك أو إعدادات منشوراتك.":lang==="ru"?"⚠️ Отключить аккаунт Yoto API?\n\nКлюч API и выбранный бот хранения будут удалены из GAME PULSE. Ваши каналы и настройки публикаций останутся.":lang==="tr"?"⚠️ Yoto API bağlantısı kesilsin mi?\n\nAPI anahtarı ve seçili depolama botu GAME PULSE'tan silinir. Kanallarınız ve gönderi ayarlarınız korunur.":"⚠️ Unlink your Yoto API account?\n\nYour API key and selected storage bot will be removed from GAME PULSE. Your channels and post settings will remain.";
   const rows=[[{text:lang==="ar"?"✅ نعم، إلغاء الربط":lang==="ru"?"✅ Да, отключить":lang==="tr"?"✅ Evet, bağlantıyı kes":"✅ Yes, unlink",callback_data:"yoto:unlink_confirm"}],[{text:TXT[lang].back,callback_data:"service:oxide"}]];
   return replaceScreen(env,chat,cb.message,prompt,inline(rows));
  }
  if(data==="yoto:unlink_confirm"){
   await env.DB.prepare("DELETE FROM yoto_accounts WHERE user_id=?").bind(id).run();
   await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
   const done=lang==="ar"?"✅ تم إلغاء ربط Yoto API وحذف المفتاح المحفوظ. قنواتك وإعداداتها لم تتغير.":lang==="ru"?"✅ Yoto API отключён, сохранённый ключ удалён. Каналы и настройки не изменены.":lang==="tr"?"✅ Yoto API bağlantısı kesildi ve kayıtlı anahtar silindi. Kanallarınız ve ayarlarınız korundu.":"✅ Yoto API has been unlinked and the stored key deleted. Your channels and settings are unchanged.";
   return replaceScreen(env,chat,cb.message,done,inline([[{text:lang==="ar"?"🔗 ربط API من جديد":lang==="ru"?"🔗 Подключить API снова":lang==="tr"?"🔗 API'yi yeniden bağla":"🔗 Connect API again",callback_data:"service:oxide"}],[{text:TXT[lang].back,callback_data:"menu:home"}]]));
  }
  if(data==="yoto:replace"){
   const row=await yotoAccount(env,id);if(!row)return replaceScreen(env,chat,cb.message,t.yoto);
   try{
    const key=await decryptYotoKey(env,row.encrypted_key),result=await yotoListBots(env,key),bots=Array.isArray(result.bots)?result.bots:[];
    if(!bots.length)return replaceScreen(env,chat,cb.message,t.nobots);
    const rows=bots.map(b=>[{text:(String(row.bot_id)===String(b.bot_id)?"✅ ":"🤖 ")+(b.username?"@"+b.username:"Yoto storage")+" · "+b.bot_id,callback_data:"yoto:replace_select:"+b.bot_id}]);
    rows.push([{text:TXT[lang].back,callback_data:"service:oxide"}]);
    return replaceScreen(env,chat,cb.message,lang==="ar"?"اختر بوت التخزين الجديد:":lang==="ru"?"Выберите нового бота хранения:":lang==="tr"?"Yeni depolama botunu seçin:":"Choose your new storage bot:",inline(rows));
   }catch(e){return replaceScreen(env,chat,cb.message,t.keybad);}
  }
  if(data.startsWith("yoto:replace_select:")){
   const botId=data.split(":")[2],row=await yotoAccount(env,id);if(!row)return replaceScreen(env,chat,cb.message,t.yoto);
   try{
    const key=await decryptYotoKey(env,row.encrypted_key),result=await yotoListBots(env,key),selected=(result.bots||[]).find(b=>String(b.bot_id)===String(botId));if(!selected)throw new Error("Storage bot not found");
    await env.DB.prepare("UPDATE yoto_accounts SET bot_id=? WHERE user_id=?").bind(String(botId),id).run();
    return channelMenu(env,chat,id,lang);
   }catch(e){return replaceScreen(env,chat,cb.message,"❌ "+e.message);}
  }
  if(data==="channel:mine")return myChannelsMenu(env,chat,id,lang);
  if(data==="channel:edit_choose"){
   const q=await env.DB.prepare("SELECT id,title FROM channels WHERE user_id=? ORDER BY id DESC").bind(id).all();
   if(!q.results?.length)return replaceScreen(env,chat,cb.message,lang==="ar"?"أضف قناة أولاً حتى تتمكن من تعديل منشورها.":lang==="ru"?"Сначала добавьте канал, чтобы редактировать публикацию.":lang==="tr"?"Gönderiyi düzenlemek için önce kanal ekleyin.":"Add a channel first to edit its post.",inline([[{text:lang==="ar"?"➕ إضافة قناة":lang==="ru"?"➕ Добавить канал":lang==="tr"?"➕ Kanal ekle":"➕ Add channel",callback_data:"channel:add"}],[{text:lang==="ar"?"↩️ العودة":lang==="ru"?"↩️ Назад":lang==="tr"?"↩️ Geri":"↩️ Back",callback_data:"channel:mine"}]]));
   if(q.results.length===1){const c=q.results[0];await env.DB.prepare("UPDATE users SET state='edit_template',state_data=? WHERE user_id=?").bind(String(c.id),id).run();return replaceScreen(env,chat,cb.message,t.template);}
   const rows=q.results.map(c=>[{text:"📢 "+c.title,callback_data:"setting:text:"+c.id}]);
   rows.push([{text:lang==="ar"?"↩️ العودة":lang==="ru"?"↩️ Назад":lang==="tr"?"↩️ Geri":"↩️ Back",callback_data:"channel:mine"}]);
   return replaceScreen(env,chat,cb.message,lang==="ar"?"اختر القناة التي تريد تعديل منشورها:":lang==="ru"?"Выберите канал для редактирования публикации:":lang==="tr"?"Gönderisini düzenlemek istediğiniz kanalı seçin:":"Choose the channel whose post you want to edit:",inline(rows));
  }
  if(data.startsWith("channel:info:")){
   const channelId=Number(data.split(":")[2]);
   const ch=await env.DB.prepare("SELECT * FROM channels WHERE id=? AND user_id=?").bind(channelId,id).first();
   if(!ch)return channelUserMenu(env,chat,id,lang,cb.message);
   const ar=lang==="ar",ru=lang==="ru",tr=lang==="tr";
   const status=ch.publishing_enabled===0?(ar?"⏸ متوقفة":ru?"⏸ Приостановлена":tr?"⏸ Duraklatıldı":"⏸ Paused"):(ar?"🟢 نشطة":ru?"🟢 Активен":tr?"🟢 Etkin":"🟢 Active");
   const body=(ar?"📢 معلومات القناة":ru?"📢 Информация о канале":tr?"📢 Kanal bilgileri":"📢 Channel information")+"\n\n🏷 "+(ch.title||"Telegram channel")+"\n🔗 "+(ch.username?"@"+ch.username:ch.chat_id)+"\n📡 "+(ar?"حالة النشر: ":ru?"Публикация: ":tr?"Yayın durumu: ":"Publishing: ")+status;
   const toggle=ch.publishing_enabled===0?(ar?"🟢 استئناف النشر":ru?"🟢 Возобновить":tr?"🟢 Yayını sürdür":"🟢 Resume publishing"):(ar?"🟢 توقيف النشر":ru?"🟢 Приостановить":tr?"🟢 Yayını duraklat":"🟢 Pause publishing");
   const del=ar?"🔴 حذف القناة":ru?"🔴 Удалить канал":tr?"🔴 Kanalı sil":"🔴 Delete channel";
   return replaceScreen(env,chat,cb.message,body,inline([[{text:toggle,callback_data:"channel:toggle:"+channelId,style:"success"}],[{text:del,callback_data:"channel:delete:"+channelId,style:"danger"}],[{text:ar?"↩️ العودة":ru?"↩️ Назад":tr?"↩️ Geri":"↩️ Back",callback_data:"channel:add"}]]));
  }
  if(data.startsWith("channel:delete:")){
   const channelId=Number(data.split(":")[2]);
   const ch=await env.DB.prepare("SELECT id,title FROM channels WHERE id=? AND user_id=?").bind(channelId,id).first();
   if(!ch)return channelUserMenu(env,chat,id,lang,cb.message);
   const prompt=lang==="ar"?"⚠️ هل تريد حذف القناة "+ch.title+" من GAME PULSE؟":lang==="ru"?"⚠️ Удалить канал "+ch.title+" из GAME PULSE?":lang==="tr"?"⚠️ "+ch.title+" kanalını GAME PULSE'tan silmek istiyor musunuz?":"⚠️ Delete "+ch.title+" from GAME PULSE?";
   return replaceScreen(env,chat,cb.message,prompt,inline([[{text:lang==="ar"?"🔴 نعم، احذف القناة":lang==="ru"?"🔴 Да, удалить":lang==="tr"?"🔴 Evet, sil":"🔴 Yes, delete",callback_data:"channel:delete_confirm:"+channelId,style:"danger"}],[{text:(TXT[lang]||TXT.en).back,callback_data:"channel:info:"+channelId}]]));
  }
  if(data.startsWith("channel:delete_confirm:")){
   const channelId=Number(data.split(":")[2]);
   await env.DB.prepare("DELETE FROM channels WHERE id=? AND user_id=?").bind(channelId,id).run();
   return channelUserMenu(env,chat,id,lang,cb.message);
  }
  if(data.startsWith("channel:open:"))return channelSettings(env,chat,id,Number(data.split(":")[2]),lang);
  if(data.startsWith("channel:toggle:")){
   const channelId=Number(data.split(":")[2]);
   await env.DB.prepare("UPDATE channels SET publishing_enabled=CASE WHEN publishing_enabled=0 THEN 1 ELSE 0 END WHERE id=? AND user_id=?").bind(channelId,id).run();
   return channelSettings(env,chat,id,channelId,lang);
  }
  if(data==="channel:add")return channelUserMenu(env,chat,id,lang,cb.message);
  if(data==="channel:add_new"||data==="settings:add_channel"){
   await env.DB.prepare("UPDATE users SET state='add_channel',state_data='ANDROID' WHERE user_id=?").bind(id).run();
   const prompt=lang==="ar"?"📢 ربط قناة Telegram\n\nأضف @GAMEPULSE_VIPBOT مشرفًا في قناتك، ثم أرسل رابط القناة هنا.":lang==="ru"?"📢 Подключение канала\n\n1️⃣ Добавьте @GAMEPULSE_VIPBOT в канал как администратора.\n2️⃣ Разрешите публикацию сообщений.\n3️⃣ Отправьте ссылку или @username канала.\n\nПример: @MyGamingChannel или https://t.me/MyGamingChannel\n\n🔒 Канал будет добавлен только после проверки прав.":lang==="tr"?"📢 Kanal bağlama\n\n1️⃣ @GAMEPULSE_VIPBOT botunu kanalınıza yönetici olarak ekleyin.\n2️⃣ Mesaj gönderme izni verin.\n3️⃣ Kanal bağlantısını veya @username gönderin.\n\nÖrnek: @MyGamingChannel veya https://t.me/MyGamingChannel\n\n🔒 Kanal yalnızca izinler doğrulandıktan sonra eklenir.":"📢 Connect a publishing channel\n\n1️⃣ Add @GAMEPULSE_VIPBOT to your channel as an administrator.\n2️⃣ Grant permission to post messages.\n3️⃣ Send the channel link or @username.\n\nExample: @MyGamingChannel or https://t.me/MyGamingChannel\n\n🔒 The channel is added only after permissions are verified.";
   return replaceScreen(env,chat,cb.message,prompt,inline([[{text:(TXT[lang]||TXT.en).back,callback_data:"channel:add",style:"primary"}]]));
  }
  if(data==="setup:image_skip"){
   const channelId=Number(u.state_data)||null;
   await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
   return channelId?channelSettings(env,chat,id,channelId,lang):channelMenu(env,chat,id,lang);
  }
  if(data.startsWith("setting:text:")||data==="settings:template"){const channelId=data.startsWith("setting:text:")?Number(data.split(":")[2]):null;await env.DB.prepare("UPDATE users SET state='edit_template',state_data=? WHERE user_id=?").bind(channelId?String(channelId):null,id).run();return replaceScreen(env,chat,cb.message,t.template);}
  if(data.startsWith("setting:image:")||data==="settings:image"){const channelId=data.startsWith("setting:image:")?Number(data.split(":")[2]):null;await env.DB.prepare("UPDATE users SET state='edit_image',state_data=? WHERE user_id=?").bind(channelId?String(channelId):null,id).run();return replaceScreen(env,chat,cb.message,t.photo,inline([[{text:t.skip,callback_data:"setup:image_skip"}]]));}
  if(data==="settings:add_channel"){await env.DB.prepare("UPDATE users SET state='add_channel',state_data='ANDROID' WHERE user_id=?").bind(id).run();return replaceScreen(env,chat,cb.message,t.botok);}
  if(data==="admin:publish_latest"){
   if(!env.ADMIN_ID||String(id)!==String(env.ADMIN_ID))return replaceScreen(env,chat,cb.message,"⛔ Not authorized.");
   return publishLatestOxideForAdmin(env,id,chat);
  }
  if(data==="admin:home"||data==="yoto:me"||data==="yoto:balance"||data==="yoto:bots"||data==="yoto:create"){
   if(!env.ADMIN_ID||String(id)!==String(env.ADMIN_ID))return replaceScreen(env,chat,cb.message,"⛔ Not authorized.");
   return adminPanel(env,chat);
  }
  return;
 }
 if(!msg||!msg.from)return;
 const id=msg.from.id,chat=msg.chat.id,u=await user(env,id),lang=u.language||"en",t=FLOW[lang]||FLOW.en,text=msg.text||"";
 // Admin replies to a forwarded support message. The mapping keeps the reply private to the original user.
 if(env.ADMIN_ID&&String(id)===String(env.ADMIN_ID)&&msg.reply_to_message){
  await ensureSupportTables(env);
  const target=await env.DB.prepare("SELECT user_id FROM support_messages WHERE admin_message_id=?").bind(msg.reply_to_message.message_id).first();
  if(target){
   const sent=await api(env.BOT_TOKEN,"copyMessage",{chat_id:target.user_id,from_chat_id:chat,message_id:msg.message_id});
   if(sent?.ok)return send(env,chat,"✅ تم إرسال ردك إلى المستخدم.");
   return send(env,chat,"❌ تعذر إرسال الرد: "+(sent?.description||"Telegram error"));
  }
 }
 // Forward every message sent while the user is in support mode to the configured administrator.
 if(u.state==="support_wait"&&String(id)!==String(env.ADMIN_ID||"")){
  if(msg.chat.type!=="private")return send(env,chat,lang==="ar"?"يرجى مراسلة الدعم في الخاص.":"Please contact support in a private chat.");
  if(!env.ADMIN_ID)return send(env,chat,lang==="ar"?"الدعم غير متاح حالياً. حاول لاحقاً.":"Support is temporarily unavailable.");
  await ensureSupportTables(env);
  const forwarded=await api(env.BOT_TOKEN,"forwardMessage",{chat_id:Number(env.ADMIN_ID),from_chat_id:chat,message_id:msg.message_id});
  if(!forwarded?.ok)return send(env,chat,lang==="ar"?"❌ تعذر إيصال رسالتك. حاول مرة أخرى.":"❌ Your message could not be delivered. Please try again.");
  await env.DB.prepare("INSERT OR REPLACE INTO support_messages(admin_message_id,user_id,user_chat_id) VALUES(?,?,?)").bind(forwarded.result.message_id,id,chat).run();
  const who=[msg.from.first_name,msg.from.last_name].filter(Boolean).join(" ")||"User";
  const tag=msg.from.username?"@"+msg.from.username:"No username";
  await api(env.BOT_TOKEN,"sendMessage",{chat_id:Number(env.ADMIN_ID),text:"🆘 Support message\n👤 "+who+" ("+tag+")\n🆔 User ID: "+id+"\n↩️ Reply directly to the forwarded message to answer."});
  return send(env,chat,lang==="ar"?"✅ تم إرسال رسالتك إلى الدعم. يرجى انتظار الرد هنا.":"✅ Your message has been sent to support. Please wait for a reply here.");
 }
 if(text==="/admin"){if(!env.ADMIN_ID||String(id)!==String(env.ADMIN_ID))return send(env,chat,"⛔ Not authorized.");return adminPanel(env,chat);}
 if(text.startsWith("/start")){
  await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
  if(!u.language)return send(env,chat,FLOW.en.choose,langButtons());
  return send(env,chat,homeText(lang),await mainMenuButtons(env,lang));
 }
 if(text==="/language"){await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);return send(env,chat,t.choose,langButtons());}
 if(text==="/cancel"){
  await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  return send(env,chat,t.cancel);
 }
 if(u.state==="yoto_key"){
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  if(msg.chat.type!=="private")return send(env,chat,"Send your Yoto API Key in a private chat for security.");
  try{
   if(!text.startsWith("yfa_")||!env.YOTO_ENCRYPTION_KEY)throw new Error("Invalid key or encryption is not configured");
   await yotoGetMe(env,text);
   const encrypted=await encryptYotoKey(env,text);await ensureYotoTables(env);
   await env.DB.prepare("INSERT INTO yoto_accounts(user_id,encrypted_key,bot_id) VALUES(?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET encrypted_key=excluded.encrypted_key,bot_id=NULL,connected_at=CURRENT_TIMESTAMP").bind(id,encrypted).run();
   await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
   const connected={
    ar:"تم ربط حسابك Yoto بنجاح ✅",
    en:"Your Yoto account has been connected successfully ✅",
    ru:"Ваш аккаунт Yoto успешно подключён ✅",
    tr:"Yoto hesabınız başarıyla bağlandı ✅"
   };
   return send(env,chat,connected[lang]||connected.en,inline([[{text:TXT[lang]?.back||TXT.en.back,callback_data:"service:oxide",style:"primary"}]]));
  }catch(e){return send(env,chat,t.keybad);}
 }
 if(u.state==="add_channel"&&text){
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  try{
   const raw=text.trim().replace(/^https?:\/\/(www\.)?t\.me\//i,"").replace(/^\//,"");
   const chatRef=raw.startsWith("@")||/^-?\d+$/.test(raw)?raw:"@"+raw;
   const g=await api(env.BOT_TOKEN,"getChat",{chat_id:chatRef});if(!g.ok)throw new Error("channel unavailable");
   const me=await api(env.BOT_TOKEN,"getMe",{}),m=await api(env.BOT_TOKEN,"getChatMember",{chat_id:g.result.id,user_id:me.result.id});
   if(!m.ok||!["administrator","creator"].includes(m.result.status)||(m.result.status==="administrator"&&m.result.can_post_messages===false))throw new Error("missing posting rights");
   const prior=await env.DB.prepare("SELECT id FROM channels WHERE user_id=? AND chat_id=?").bind(id,String(g.result.id)).first();
   if(prior)await env.DB.prepare("UPDATE channels SET title=?,username=? WHERE id=? AND user_id=?").bind(g.result.title||String(g.result.id),g.result.username||null,prior.id,id).run();
   else await env.DB.prepare("INSERT INTO channels(user_id,chat_id,title,username,platform) VALUES(?,?,?,?,?)").bind(id,String(g.result.id),g.result.title||String(g.result.id),g.result.username||null,"ANDROID").run();
   await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
   const channelName=g.result.username?"@"+g.result.username:(g.result.title||"Telegram");
   const success=lang==="ar"?"✅ تمت إضافة قناتك ("+channelName+") بنجاح!":lang==="ru"?"✅ Ваш канал ("+channelName+") успешно добавлен!":lang==="tr"?"✅ "+channelName+" kanalınız başarıyla eklendi!":"✅ Your channel ("+channelName+") was added successfully!";
   const backLabel=lang==="ar"?"⬅️ رجوع":lang==="ru"?"⬅️ Назад":lang==="tr"?"⬅️ Geri":"⬅️ Back";
   return send(env,chat,success,inline([[{text:backLabel,callback_data:"channel:add",style:"primary"}]]));
  }catch(e){return send(env,chat,t.badchannel);}
 }
 if(u.state==="post_custom_text"&&text){
  if(!validatePostTemplate(text))return send(env,chat,lang==="ar"?"❌ النص غير صحيح. يجب أن يحتوي على {A} و{B} وزر تنزيل واحد بين قوسين ( ). أعد إرسال النص.":"❌ Invalid template. Include {A}, {B}, and exactly one download-button label in parentheses ( ). Please send it again.");
  await env.DB.prepare("UPDATE users SET state='post_custom_photo',state_data=? WHERE user_id=?").bind(text.trim(),id).run();
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  return send(env,chat,lang==="ar"?"✅ النص صحيح!\n\n📸 أرسل الآن صورة المنشور.":"✅ Template accepted!\n\n📸 Now send the post image.");
 }
 if(u.state==="post_custom_photo"&&msg.photo?.length){
  const template=String(u.state_data||"");
  if(!validatePostTemplate(template)){await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();return send(env,chat,"❌ انتهت جلسة التعديل. ابدأ من جديد من إعدادات المنشور.");}
  const photoId=msg.photo[msg.photo.length-1].file_id;
  await env.DB.prepare("INSERT INTO user_post_customizations(user_id,template,photo_file_id) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET template=excluded.template,photo_file_id=excluded.photo_file_id,updated_at=CURRENT_TIMESTAMP").bind(id,template,photoId).run();
  await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  return editPostSettings(env,chat,id,lang);
 }
 if(u.state==="post_custom_photo"&&!msg.photo?.length)return send(env,chat,lang==="ar"?"📸 أرسل صورة كصورة في تيليغرام، وليس كنص أو ملف.":"📸 Please send a Telegram photo.");
 if(u.state==="edit_template"&&text){
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  const channelId=Number(u.state_data)||null;
  const c=channelId?await env.DB.prepare("SELECT id FROM channels WHERE id=? AND user_id=?").bind(channelId,id).first():await env.DB.prepare("SELECT id FROM channels WHERE user_id=? ORDER BY id DESC LIMIT 1").bind(id).first();
  if(c)await env.DB.prepare("UPDATE channels SET post_template=? WHERE id=? AND user_id=?").bind(text.slice(0,3500),c.id,id).run();
  await env.DB.prepare("UPDATE users SET state='edit_image',state_data=? WHERE user_id=?").bind(c?String(c.id):null,id).run();
  return send(env,chat,t.photo,inline([[{text:t.skip,callback_data:"setup:image_skip"}]]));
 }
 if(u.state==="edit_image"&&msg.photo?.length){
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  const channelId=Number(u.state_data)||null;
  const c=channelId?await env.DB.prepare("SELECT id FROM channels WHERE id=? AND user_id=?").bind(channelId,id).first():await env.DB.prepare("SELECT id FROM channels WHERE user_id=? ORDER BY id DESC LIMIT 1").bind(id).first();
  if(c)await env.DB.prepare("UPDATE channels SET image_file_id=? WHERE id=? AND user_id=?").bind(msg.photo[msg.photo.length-1].file_id,c.id,id).run();
  await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
  return c?channelSettings(env,chat,id,c.id,lang):send(env,chat,t.done);
 }
}
const INGEST_PART_BYTES = 8 * 1024 * 1024;
async function ensureIngestTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS oxide_uploads (upload_id TEXT PRIMARY KEY, filename TEXT NOT NULL, file_size INTEGER NOT NULL, version TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', part_size INTEGER NOT NULL, parts INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'receiving', download_token TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  try { await env.DB.prepare("ALTER TABLE oxide_uploads ADD COLUMN download_token TEXT").run(); } catch {}
  try { await env.DB.prepare("ALTER TABLE oxide_uploads ADD COLUMN last_error TEXT").run(); } catch {}
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS oxide_channel_deliveries (upload_id TEXT NOT NULL, user_id INTEGER NOT NULL, channel_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', PRIMARY KEY(upload_id,user_id,channel_id))").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS oxide_yoto_links (upload_id TEXT PRIMARY KEY, url TEXT NOT NULL, yoto_upload_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
}
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8"}});}
function validIngest(request,env){const supplied=request.headers.get("X-OXIDE-INGEST-KEY")||"";return !!env.OXIDE_INGEST_SECRET&&supplied.length===env.OXIDE_INGEST_SECRET.length&&supplied===env.OXIDE_INGEST_SECRET;}
async function secretFingerprint(value){
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(value||"")));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("").slice(0,12);
}
async function handleIngest(request,env,url){
 if(!validIngest(request,env)){
  const supplied=request.headers.get("X-OXIDE-INGEST-KEY")||"";
  console.warn("OXIDE_INGEST_AUTH_MISMATCH",{
   expectedLength:String(env.OXIDE_INGEST_SECRET||"").length,
   suppliedLength:supplied.length,
   expectedFingerprint:await secretFingerprint(env.OXIDE_INGEST_SECRET),
   suppliedFingerprint:await secretFingerprint(supplied)
  });
  return json({ok:false,error:"unauthorized"},401);
 }
 if(!env.OXIDE_FILES||!env.OXIDE_UPLOAD_QUEUE)return json({ok:false,error:"R2 or upload queue binding is missing"},503);
 await ensureIngestTables(env);
 if(request.method==="POST"&&url.pathname==="/ingest/start"){
  let body;try{body=await request.json();}catch{return json({ok:false,error:"invalid_json"},400);}
  const filename=String(body.filename||"");
  const size=Number(body.size);
  const version=String(body.version||"").slice(0,40);
  const notes=String(body.notes||"").slice(0,3000);
  if(!filename||filename.length>180||!Number.isSafeInteger(size)||size<1||size>2_000_000_000||!version)return json({ok:false,error:"invalid_file_metadata"},400);
  const parts=Math.ceil(size/INGEST_PART_BYTES);
  if(parts>4000)return json({ok:false,error:"too_many_parts"},413);
  const uploadId=crypto.randomUUID();
  const downloadToken=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
  await env.DB.prepare("INSERT INTO oxide_uploads(upload_id,filename,file_size,version,notes,part_size,parts,download_token) VALUES(?,?,?,?,?,?,?,?)").bind(uploadId,filename,size,version,notes,INGEST_PART_BYTES,parts,downloadToken).run();
  return json({ok:true,upload_id:uploadId,part_size:INGEST_PART_BYTES,parts});
 }
 const partMatch=url.pathname.match(/^\/ingest\/([0-9a-f-]{36})\/(\d+)$/);
 if(request.method==="PUT"&&partMatch){
  const [,uploadId,partText]=partMatch,part=Number(partText);
  const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=?").bind(uploadId).first();
  if(!job||job.status!=="receiving")return json({ok:false,error:"upload_not_receiving"},404);
  if(!Number.isInteger(part)||part<0||part>=job.parts)return json({ok:false,error:"invalid_part"},400);
  const expected=Math.min(job.part_size,job.file_size-part*job.part_size);
  const bytes=await request.arrayBuffer();
  if(bytes.byteLength!==expected)return json({ok:false,error:"wrong_part_size",expected,received:bytes.byteLength},400);
  await env.OXIDE_FILES.put("oxide/"+uploadId+"/"+part,bytes,{httpMetadata:{contentType:"application/octet-stream"}});
  return json({ok:true,part,bytes:bytes.byteLength});
 }
 const completeMatch=url.pathname.match(/^\/ingest\/([0-9a-f-]{36})\/complete$/);
 if(request.method==="POST"&&completeMatch){
  const uploadId=completeMatch[1];
  const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=?").bind(uploadId).first();
  if(!job)return json({ok:false,error:"upload_not_found"},404);
  if(job.status==="complete"||job.status==="queued")return json({ok:true,status:job.status});
  for(let i=0;i<job.parts;i++){if(!await env.OXIDE_FILES.head("oxide/"+uploadId+"/"+i))return json({ok:false,error:"missing_part",part:i},409);}
  await env.DB.prepare("UPDATE oxide_uploads SET status='queued' WHERE upload_id=?").bind(uploadId).run();
  try { await env.OXIDE_UPLOAD_QUEUE.send({uploadId,origin:url.origin}); }
  catch(error) { await env.DB.prepare("UPDATE oxide_uploads SET status='receiving' WHERE upload_id=?").bind(uploadId).run(); throw error; }
  return json({ok:true,status:"queued"});
 }
 const retryMatch=url.pathname.match(/^\/ingest\/([0-9a-f-]{36})\/retry$/);
 if(request.method==="POST"&&retryMatch){
  const uploadId=retryMatch[1];
  const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=?").bind(uploadId).first();
  if(!job)return json({ok:false,error:"upload_not_found"},404);
  if(!["queued","failed","processing"].includes(job.status))return json({ok:false,error:"upload_not_retryable",status:job.status},409);
  for(let i=0;i<job.parts;i++){if(!await env.OXIDE_FILES.head("oxide/"+uploadId+"/"+i))return json({ok:false,error:"missing_part",part:i},409);}
  await env.DB.prepare("UPDATE oxide_uploads SET status='queued',last_error=NULL WHERE upload_id=?").bind(uploadId).run();
  await env.OXIDE_UPLOAD_QUEUE.send({uploadId,origin:url.origin});
  return json({ok:true,status:"queued",upload_id:uploadId});
 }
 return json({ok:false,error:"not_found"},404);
}
async function handleDownload(request,env,url){
 if(!env.OXIDE_FILES)return new Response("Storage unavailable",{status:503});
 await ensureIngestTables(env);
 const token=url.pathname.slice("/download/".length);
 if(!/^[a-f0-9]{64}$/.test(token))return new Response("Not found",{status:404});
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE download_token=? AND status IN ('queued','complete')").bind(token).first();
 if(!job)return new Response("Not found",{status:404});
 let part=0,reader=null,closed=false;
 const body=new ReadableStream({
  async pull(controller){
   try{
    while(true){
     if(reader){
      const next=await reader.read();
      if(!next.done){controller.enqueue(next.value);return;}
      reader=null;
     }
     if(part>=job.parts){if(!closed){closed=true;controller.close();}return;}
     const object=await env.OXIDE_FILES.get("oxide/"+job.upload_id+"/"+part++);
     if(!object)throw new Error("A stored package part is missing");
     reader=object.body.getReader();
    }
   }catch(error){controller.error(error);}
  },
  async cancel(){if(reader)await reader.cancel();}
 });
 const filename=String(job.filename||("OXIDE-"+job.version+".zip")).replace(/[\r\n"]/g,"_");
 return new Response(body,{headers:{
  "Content-Type":"application/zip",
  "Content-Length":String(job.file_size),
  "Content-Disposition":'attachment; filename="'+filename+'"',
  "Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff"
 }});
}
function htmlEscape(value){
 return String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

async function readOxideRange(env, uploadId, offset, length) {
 const output=new Uint8Array(length);
 let written=0;
 while(written<length){
  const absolute=offset+written, part=Math.floor(absolute/INGEST_PART_BYTES), inside=absolute%INGEST_PART_BYTES;
  const object=await env.OXIDE_FILES.get("oxide/"+uploadId+"/"+part);
  if(!object)throw new Error("Missing staged OXIDE file part "+part);
  const bytes=new Uint8Array(await object.arrayBuffer());
  const count=Math.min(length-written,bytes.length-inside);
  if(count<=0)throw new Error("Invalid staged OXIDE part range");
  output.set(bytes.subarray(inside,inside+count),written); written+=count;
 }
 return output;
}
async function getYotoDownloadLink(job,env,userId) {
 await ensureYotoTables(env);
 await env.DB.prepare("CREATE TABLE IF NOT EXISTS oxide_user_yoto_links (upload_id TEXT NOT NULL, user_id INTEGER NOT NULL, url TEXT NOT NULL, yoto_upload_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(upload_id,user_id))").run();
 const account=await yotoAccount(env,userId);
 if(!account?.encrypted_key||!account.bot_id)throw new Error("This channel owner has not completed Yoto setup");
 if(account.status==="paused")throw new Error("The Yoto account is paused by its owner");
 const saved=await env.DB.prepare("SELECT url FROM oxide_user_yoto_links WHERE upload_id=? AND user_id=?").bind(job.upload_id,userId).first();
 if(saved?.url)return saved.url;
 const apiKey=await decryptYotoKey(env,account.encrypted_key);
 const botId=String(account.bot_id);
 const source={readPart:(_part,offset,length)=>readOxideRange(env,job.upload_id,offset,length)};
 const material=await yotoUploadAndPublish(env,{botId,filename:job.filename,size:job.file_size,source,type:"document",name:"OXIDE "+job.version,caption:"OXIDE Survival Island "+job.version,apiKey});
 if(!material?.url||!/^https:\/\//i.test(material.url))throw new Error("Yoto did not return a valid download URL");
 await env.DB.prepare("INSERT OR REPLACE INTO oxide_user_yoto_links(upload_id,user_id,url,yoto_upload_id) VALUES(?,?,?,?)").bind(job.upload_id,userId,material.url,material.upload_id||null).run();
 return material.url;
}
function buildOxidePost(version,notes,link,extraText,template){
 const safeVersion=htmlEscape(version);
 const formattedNotes=(notes||"No details provided").replace(/\s*(?=(?:🚙|📱|🔔|⚔️))/gu,"\n").trim();
 const safeNotes=htmlEscape(formattedNotes);
 const safeLink=htmlEscape(link);
 const android='<a href="'+safeLink+'">ANDROID</a>';
 const body=[
  "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "⚡ New Beta for Oxide: Survival Island!",
  "",
  "⚙️ VERSION | "+safeVersion,
  "",
  "",
  "✨What's new.",
  "",
  "<blockquote>"+safeNotes+"</blockquote>",
  "━━━━━━━━━━━━━━━",
  android,
  "━━━━━━━━━━━━━━━",
  "",
  "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
  "",
  "📥 النتيجة"
 ].join("\n");
 return body.slice(0,3900);
}
async function processOxideUpload(uploadId,env,origin){
 await ensureIngestTables(env);
 await ensureYotoTables(env);
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=?").bind(uploadId).first();
 if(!job)throw new Error("Upload job not found");
 if(job.status==="complete")return;
 await env.DB.prepare("UPDATE oxide_uploads SET status='processing',last_error=NULL WHERE upload_id=?").bind(uploadId).run();
 const channels=await env.DB.prepare("SELECT * FROM channels WHERE publishing_enabled IS NULL OR publishing_enabled<>0 ORDER BY user_id,id").all();
 const activeChannels=channels.results||[];
 if(!activeChannels.length){
  await env.DB.prepare("UPDATE oxide_uploads SET status='complete' WHERE upload_id=?").bind(uploadId).run();
  console.log("OXIDE upload staged; no enabled user channels",uploadId); return;
 }
 let centralYotoUserId=null;
 const ownerLinks=new Map();
 let published=0;
 for(const channel of activeChannels){
  const ownerId=Number(channel.user_id);
  if(!Number.isSafeInteger(ownerId)||ownerId<=0)throw new Error("Invalid channel owner for channel "+channel.id);
  await env.DB.prepare("INSERT OR IGNORE INTO oxide_channel_deliveries(upload_id,user_id,channel_id,status) VALUES(?,?,?,'pending')").bind(uploadId,ownerId,channel.id).run();
  const prior=await env.DB.prepare("SELECT status FROM oxide_channel_deliveries WHERE upload_id=? AND user_id=? AND channel_id=?").bind(uploadId,ownerId,channel.id).first();
  if(prior?.status==="published")continue;

  let delivery=ownerLinks.get(ownerId);
  if(!delivery){
   const account=await yotoAccount(env,ownerId);
   if(account){
    if(!account.encrypted_key||!account.bot_id)throw new Error("Yoto account for user "+ownerId+" is incomplete; reconnect Yoto before publishing");
    if(account.status==="paused")throw new Error("Yoto account for user "+ownerId+" is paused by its owner");
    delivery={url:await getYotoDownloadLink(job,env,ownerId),source:"owner"};
   }else{
    if(!env.ADMIN_ID)throw new Error("ADMIN_ID is required because user "+ownerId+" has no Yoto account");
    if(centralYotoUserId===null){
     centralYotoUserId=Number(env.ADMIN_ID);
     if(!Number.isSafeInteger(centralYotoUserId)||centralYotoUserId<=0)throw new Error("ADMIN_ID is invalid");
    }
    delivery={url:await getYotoDownloadLink(job,env,centralYotoUserId),source:"admin"};
   }
   ownerLinks.set(ownerId,delivery);
  }

  const customization=await userPostCustomization(env,ownerId);
  const rendered=customization?renderCustomPost(customization.template,job.version,job.notes):null;
  const post=rendered?rendered.text:buildOxidePost(job.version,job.notes,delivery.url,channel.extra_text,channel.post_template);
  const image=customization?.photo_file_id||OXIDE_UPDATE_IMAGE_URL;
  const markup=rendered?inline([[{text:rendered.buttonText,url:delivery.url,style:"success"}]]):betaDownloadMarkup(job,delivery.url);
  let result;
  if(post.length<=1024)result=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:channel.chat_id,photo:image,caption:post,parse_mode:"HTML",reply_markup:markup});
  else{
   const photoResult=await api(env.BOT_TOKEN,"sendPhoto",{chat_id:channel.chat_id,photo:image});
   if(!photoResult?.ok)throw new Error(photoResult?.description||"Telegram image publish failed");
   result=await api(env.BOT_TOKEN,"sendMessage",{chat_id:channel.chat_id,text:post,parse_mode:"HTML",disable_web_page_preview:false,reply_markup:markup});
  }
  if(!result?.ok)throw new Error(result?.description||"Telegram channel publish failed");
  await env.DB.prepare("UPDATE oxide_channel_deliveries SET status='published' WHERE upload_id=? AND user_id=? AND channel_id=?").bind(uploadId,ownerId,channel.id).run();
  published++;
  await sendUserNotice(env,ownerId,"success",job,channel);
 }
 await env.DB.prepare("UPDATE oxide_uploads SET status='complete' WHERE upload_id=?").bind(uploadId).run();
 for(const [ownerId,delivery] of ownerLinks.entries())await sendUserNotice(env,ownerId,"release",job,null,null,delivery.url);
 console.log("OXIDE per-user distribution finished",uploadId,{published,owners:ownerLinks.size,adminFallbackOwners:Array.from(ownerLinks.entries()).filter(([,v])=>v.source==="admin").map(([id])=>id)});
}

export default {async fetch(request,env){
 const url=new URL(request.url);
 if(request.method==="GET"&&url.pathname==="/health")return json({ok:true,mode:"central-r2",r2_bound:!!env.OXIDE_FILES,queue_bound:!!env.OXIDE_UPLOAD_QUEUE,d1_bound:!!env.DB});
 if(request.method==="GET"&&url.pathname==="/beta"){
  await ensureIngestTables(env);
  const latest=await env.DB.prepare("SELECT download_token FROM oxide_uploads WHERE status='complete' ORDER BY created_at DESC LIMIT 1").first();
  if(!latest?.download_token)return new Response("No current BETA release is available",{status:404});
  return Response.redirect(url.origin+"/download/"+latest.download_token,302);
 }
 if(request.method==="GET"&&url.pathname.startsWith("/download/"))return handleDownload(request,env,url);
 if(url.pathname.startsWith("/ingest/"))return handleIngest(request,env,url);
 if(request.method==="GET"&&url.pathname==="/setup"){
  if(!env.WEBHOOK_SECRET||url.searchParams.get("key")!==env.WEBHOOK_SECRET)return new Response("Unauthorized",{status:401});
  const result=await api(env.BOT_TOKEN,"setWebhook",{url:url.origin,secret_token:env.WEBHOOK_SECRET,allowed_updates:["message","callback_query"]});
  return Response.json(result);
 }
 if(request.method!=="POST")return new Response("GAME PULSE Worker is running",{status:200});
 if(env.WEBHOOK_SECRET&&request.headers.get("X-Telegram-Bot-Api-Secret-Token")!==env.WEBHOOK_SECRET)return new Response("Unauthorized",{status:401});
 let update;try{update=await request.json();}catch{return new Response("Bad request",{status:400});}
 try{await processUpdate(update,env);}catch(e){console.error("update failed",e);}
 return new Response("OK");
},
async queue(batch,env){
 for(const message of batch.messages){
  const {uploadId}=message.body||{};
  try{
   if(!uploadId)throw new Error("Queue message has no uploadId");
   await processOxideUpload(uploadId,env,message.body?.origin||"https://game-pulse.kald2007mess.workers.dev");
  }catch(error){
   const detail=String(error?.stack||error?.message||error).slice(0,3000);
   console.error("central OXIDE distribution failed",uploadId,detail);
   if(uploadId){
    try{await ensureIngestTables(env);await env.DB.prepare("UPDATE oxide_uploads SET last_error=? WHERE upload_id=?").bind(detail,uploadId).run();}
    catch(dbError){console.error("Could not save OXIDE processing error",String(dbError?.message||dbError));}
   }
   const attempts=Number(message.attempts||1);
   if(attempts>=5){
    if(uploadId){
     try{
      await env.DB.prepare("UPDATE oxide_uploads SET status='failed' WHERE upload_id=?").bind(uploadId).run();
      const owners=await env.DB.prepare("SELECT DISTINCT user_id FROM oxide_channel_deliveries WHERE upload_id=?").bind(uploadId).all();
      for(const row of owners.results||[])await sendUserNotice(env,row.user_id,"failure",null,null,error?.message||"تعذر إكمال عملية النشر");
     }catch(noticeError){console.error("Could not send failure notices",String(noticeError?.message||noticeError));}
    }
    console.error("OXIDE job exhausted queue retries",uploadId,"attempts",attempts);
   }else{
    if(uploadId){try{await env.DB.prepare("UPDATE oxide_uploads SET status='queued' WHERE upload_id=?").bind(uploadId).run();}catch{}}
    message.retry();
   }
  }
 }
}};