import {
  yotoGetMe,
  yotoListBots,
  yotoUploadAndPublish
} from "./yoto.js";

const LANGS = ["en", "ru", "ar", "tr"];

async function ensureYotoTables(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS yoto_accounts (user_id INTEGER PRIMARY KEY, encrypted_key TEXT NOT NULL, bot_id TEXT, connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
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
  await ensureIngestTables(env);
  const failed=await env.DB.prepare("SELECT d.upload_id,o.version FROM oxide_deliveries d JOIN oxide_uploads o ON o.upload_id=d.upload_id WHERE d.user_id=? AND d.status='failed' ORDER BY o.created_at DESC LIMIT 1").bind(id).first();
  const label=row?.bot_id ? "🗃 Storage selected: "+row.bot_id : "🗃 Select storage bot";
  const rows=[
    [{text:row?"✅ Yoto connected":"🔑 Connect Yoto account",callback_data:"yoto:user_connect"}],
    [{text:label,callback_data:"yoto:user_bots"}]
  ];
  if(failed&&row?.bot_id)rows.push([{text:"🔁 Retry OXIDE "+failed.version,callback_data:"yoto:user_retry:"+failed.upload_id}]);
  rows.push([{text:"⬅️ Back",callback_data:"menu:home"}]);
  return send(env,chat,"🔗 Connect your own Yoto Files account. Your API key is encrypted before it is saved.",inline(rows));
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
const api = (token, method, body) => fetch(`https://api.telegram.org/bot${token}/${method}`, {method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(body)}).then(r=>r.json());
async function send(env, chat_id, text, reply_markup, extra={}) { return api(env.BOT_TOKEN,"sendMessage",{chat_id,text,reply_markup,...extra}); }
function inline(rows){return {inline_keyboard:rows};}
function langButtons(){return inline([[{text:"English",callback_data:"lang:en"},{text:"Русский",callback_data:"lang:ru"}],[{text:"العربية",callback_data:"lang:ar"},{text:"Türkçe",callback_data:"lang:tr"}]]);}
async function user(env,id){let r=await env.DB.prepare("SELECT * FROM users WHERE user_id=?").bind(id).first();if(!r){await env.DB.prepare("INSERT INTO users(user_id,language) VALUES(?,?)").bind(id,"").run();r={user_id:id,language:""};}return r;}
async function home(env,chat,id,lang){const rows=[[{text:"⚡ OXIDE",callback_data:"service:oxide"}],[{text:"🔗 Yoto Files account",callback_data:"yoto:user_home"}],[{text:TXT[lang].lang,callback_data:"menu:language"}]];return send(env,chat,TXT[lang].home,inline(rows));}
async function channelMenu(env,chat,id,lang){const rows=[[{text:TXT[lang].add,callback_data:"channel:add"}]];const q=await env.DB.prepare("SELECT id,title FROM channels WHERE user_id=? ORDER BY id DESC").bind(id).all();for(const c of q.results||[])rows.push([{text:"📢 "+c.title,callback_data:"channel:open:"+c.id}]);rows.push([{text:TXT[lang].back,callback_data:"menu:home"}]);return send(env,chat,(q.results||[]).length?TXT[lang].oxide:TXT[lang].noChannels,inline(rows));}
async function channelSettings(env,chat,id,channelId,lang){const c=await env.DB.prepare("SELECT * FROM channels WHERE id=? AND user_id=?").bind(channelId,id).first();if(!c)return send(env,chat,"Channel not found.");return send(env,chat,"📢 "+c.title+"\nID: "+c.chat_id+"\n\n"+(c.extra_text||"No extra text") ,inline([[{text:TXT[lang].preview,callback_data:"setting:preview:"+c.id}],[{text:TXT[lang].text,callback_data:"setting:text:"+c.id},{text:TXT[lang].image,callback_data:"setting:image:"+c.id}],[{text:TXT[lang].reset,callback_data:"setting:reset:"+c.id},{text:TXT[lang].del,callback_data:"channel:delete:"+c.id}],[{text:TXT[lang].back,callback_data:"service:oxide"}]]));}
function adminKeyboard() {
 return inline([[{text:"⬅️ تحديث لوحة المدير",callback_data:"admin:home"}]]);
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
  "Each user connects their own Yoto account from the bot home menu."
 ].join("\n");
 return send(env, chat, body, adminKeyboard());
}
async function processUpdate(update,env){
 const msg=update.message, cb=update.callback_query;
 if(cb){const data=cb.data||"",id=cb.from.id,chat=cb.message.chat.id;const u=await user(env,id),lang=u.language||"en";await api(env.BOT_TOKEN,"answerCallbackQuery",{callback_query_id:cb.id});
 if(data==="admin:home"||data==="yoto:me"||data==="yoto:balance"||data==="yoto:bots"||data==="yoto:create"){
  if(!env.ADMIN_ID || String(id)!==String(env.ADMIN_ID))return send(env,chat,"⛔ غير مصرح لك.");
  return adminPanel(env,chat);
 }
 if(data==="yoto:user_home")return yotoUserMenu(env,chat,id);
 if(data==="yoto:user_connect"){
  if(String(chat)!==String(id))return send(env,chat,"Open a private chat with @GAMEPULSE_VIPBOT, then connect Yoto there.");
  await env.DB.prepare("UPDATE users SET state='yoto_key',state_data=NULL WHERE user_id=?").bind(id).run();
  return send(env,chat,"Send your Yoto User API key (starts with yfa_). It will be validated and stored encrypted. Send /cancel to stop.");
 }
 if(data==="yoto:user_bots")return yotoUserBots(env,chat,id);
 if(data.startsWith("yoto:user_retry:")){
  const uploadId=data.split(":")[2],account=await yotoAccount(env,id);
  if(!account?.bot_id)return send(env,chat,"Connect Yoto and select a storage bot before retrying.");
  const delivery=await env.DB.prepare("SELECT status FROM oxide_deliveries WHERE upload_id=? AND user_id=?").bind(uploadId,id).first();
  if(!delivery||delivery.status==="published")return send(env,chat,"There is no failed delivery to retry.");
  const job=await env.DB.prepare("SELECT status FROM oxide_uploads WHERE upload_id=?").bind(uploadId).first();
  if(!job||!env.OXIDE_FILES||!env.OXIDE_UPLOAD_QUEUE)return send(env,chat,"The staged update is no longer available for retry.");
  await env.DB.prepare("UPDATE oxide_deliveries SET status='pending',error=NULL WHERE upload_id=? AND user_id=?").bind(uploadId,id).run();
  await env.OXIDE_UPLOAD_QUEUE.send({uploadId,userId:id});
  return send(env,chat,"🔁 OXIDE delivery retry queued. I will notify you when it finishes.");
 }
 if(data.startsWith("yoto:user_select:")){
  const botId=data.split(":")[2];
  const row=await yotoAccount(env,id);
  if(!row)return send(env,chat,"Connect Yoto first.");
  try{
   const key=await decryptYotoKey(env,row.encrypted_key);
   const result=await yotoListBots(env,key);
   const selected=(result.bots||[]).find(b=>String(b.bot_id)===String(botId));
   if(!selected)return send(env,chat,"That storage bot is not part of your connected Yoto account.");
   await env.DB.prepare("UPDATE yoto_accounts SET bot_id=? WHERE user_id=?").bind(String(botId),id).run();
   const openBot=selected.username?"https://t.me/"+selected.username:null;
   const rows=[];
   if(openBot)rows.push([{text:"▶️ Open storage bot",url:openBot}]);
   rows.push([{text:"🔗 Yoto settings",callback_data:"yoto:user_home"}],[{text:"⬅️ Home",callback_data:"menu:home"}]);
   return send(env,chat,"✅ Yoto storage selected. Before the first upload, open your storage bot and press Start once. Future OXIDE uploads will use this storage.",inline(rows));
  }catch(e){return send(env,chat,"❌ "+e.message);}
 }
 if(data.startsWith("lang:")){const l=data.split(":")[1];if(LANGS.includes(l)){await env.DB.prepare("UPDATE users SET language=? WHERE user_id=?").bind(l,id).run();await home(env,chat,id,l);}return;}
 if(data==="menu:language")return send(env,chat,TXT[lang].welcome,langButtons());
 if(data==="sub:verify"){if(!env.REQUIRED_CHANNEL)return home(env,chat,id,lang);const m=await api(env.BOT_TOKEN,"getChatMember",{chat_id:env.REQUIRED_CHANNEL,user_id:id});if(!m.ok||!["member","administrator","creator"].includes(m.result.status))return send(env,chat,TXT[lang].notJoined,inline([[{text:TXT[lang].verify,callback_data:"sub:verify"}]]));return home(env,chat,id,lang);}
 if(data==="menu:home")return home(env,chat,id,lang);
 if(data==="service:oxide")return channelMenu(env,chat,id,lang);
 if(data==="channel:add"){await env.DB.prepare("UPDATE users SET state='add_channel' WHERE user_id=?").bind(id).run();return send(env,chat,TXT[lang].askChannel);}
 if(data.startsWith("channel:open:"))return channelSettings(env,chat,id,Number(data.split(":")[2]),lang);
 if(data.startsWith("setting:text:")||data.startsWith("setting:image:")){const [kind,cid]=data.split(":").slice(1);await env.DB.prepare("UPDATE users SET state=?,state_data=? WHERE user_id=?").bind(kind==="text"?"edit_text":"edit_image",cid,id).run();return send(env,chat,kind==="text"?TXT[lang].askText:TXT[lang].askImage);}
 if(data.startsWith("setting:reset:")){const cid=Number(data.split(":")[2]);await env.DB.prepare("UPDATE channels SET extra_text='',image_file_id=NULL WHERE id=? AND user_id=?").bind(cid,id).run();return channelSettings(env,chat,id,cid,lang);}
 if(data.startsWith("channel:delete:")){const cid=Number(data.split(":")[2]);await env.DB.prepare("DELETE FROM channels WHERE id=? AND user_id=?").bind(cid,id).run();return channelMenu(env,chat,id,lang);}
 if(data.startsWith("setting:preview:")){const cid=Number(data.split(":")[2]);const c=await env.DB.prepare("SELECT * FROM channels WHERE id=? AND user_id=?").bind(cid,id).first();if(c){const text="━━━━━━━━━━━━━━━━━━━━\n⚡ New Beta for Oxide: Survival Island!\n\n⚙️ VERSION | Pending\n\n✨ What's new.\nUpdate notes will appear when a verified source is connected.\n━━━━━━━━━━━━━━━━━━━━\nANDROID"+(c.extra_text?"\n\n"+c.extra_text:"");if(c.image_file_id)await api(env.BOT_TOKEN,"sendPhoto",{chat_id:chat,photo:c.image_file_id,caption:text.slice(0,1024)});else await send(env,chat,text);}return;}
 }
 if(!msg||!msg.from)return;const id=msg.from.id,chat=msg.chat.id,u=await user(env,id),lang=u.language||"en",text=msg.text||"";
 if(text==="/admin"){
  if(!env.ADMIN_ID || String(id)!==String(env.ADMIN_ID))return send(env,chat,"⛔ غير مصرح لك باستخدام لوحة المدير.");
  return adminPanel(env,chat);
 }
 if(text.startsWith("/start")){if(!u.language)return send(env,chat,TXT.en.welcome,langButtons());if(env.REQUIRED_CHANNEL){const m=await api(env.BOT_TOKEN,"getChatMember",{chat_id:env.REQUIRED_CHANNEL,user_id:id});if(!m.ok||!["member","administrator","creator"].includes(m.result.status))return send(env,chat,TXT[lang].sub,inline([[{text:TXT[lang].verify,callback_data:"sub:verify"}]]));}return home(env,chat,id,lang);}
 if(text==="/cancel"){await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();return send(env,chat,"Cancelled.");}
 if(u.state==="yoto_key"){
  if(msg.chat.type!=="private"){await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);return send(env,chat,"For security, connect Yoto only in a private chat with this bot. The submitted message was removed if Telegram allowed it.");}
  await api(env.BOT_TOKEN,"deleteMessage",{chat_id:chat,message_id:msg.message_id}).catch(()=>null);
  if(!text.startsWith("yfa_"))return send(env,chat,"❌ This does not look like a Yoto User API key. The submitted message was removed when Telegram allowed it. Send a valid key again or /cancel.");
  try{
   if(!env.YOTO_ENCRYPTION_KEY)throw new Error("The bot administrator has not configured encrypted credential storage yet.");
   await yotoGetMe(env,text);
   const encrypted=await encryptYotoKey(env,text);
   await ensureYotoTables(env);
   await env.DB.prepare("INSERT INTO yoto_accounts(user_id,encrypted_key,bot_id) VALUES(?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET encrypted_key=excluded.encrypted_key,bot_id=NULL,connected_at=CURRENT_TIMESTAMP").bind(id,encrypted).run();
   await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();
   return send(env,chat,"✅ Yoto account connected securely. Now choose your storage bot.",inline([[{text:"🗃 Choose storage bot",callback_data:"yoto:user_bots"}]]));
  }catch(e){return send(env,chat,"❌ Yoto connection failed: "+e.message+"\nYour key was not saved.");}
 }
 if(u.state==="add_channel"&&text){try{const g=await api(env.BOT_TOKEN,"getChat",{chat_id:text});if(!g.ok)throw 0;const me=await api(env.BOT_TOKEN,"getMe",{});const m=await api(env.BOT_TOKEN,"getChatMember",{chat_id:g.result.id,user_id:me.result.id});if(!m.ok||!["administrator","creator"].includes(m.result.status)||m.result.can_post_messages===false)throw 0;await env.DB.prepare("INSERT OR IGNORE INTO channels(user_id,chat_id,title,username) VALUES(?,?,?,?)").bind(id,String(g.result.id),g.result.title||String(g.result.id),g.result.username||null).run();await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();return send(env,chat,TXT[lang].added);}catch{return send(env,chat,TXT[lang].badChannel);}}
 if(u.state==="edit_text"){await env.DB.prepare("UPDATE channels SET extra_text=? WHERE id=? AND user_id=?").bind(text,u.state_data,id).run();await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();return send(env,chat,TXT[lang].saved);}
 if(u.state==="edit_image"&&msg.photo){await env.DB.prepare("UPDATE channels SET image_file_id=? WHERE id=? AND user_id=?").bind(msg.photo[msg.photo.length-1].file_id,u.state_data,id).run();await env.DB.prepare("UPDATE users SET state=NULL,state_data=NULL WHERE user_id=?").bind(id).run();return send(env,chat,TXT[lang].saved);}
}

const INGEST_PART_BYTES = 8 * 1024 * 1024;
async function ensureIngestTables(env) {
  await ensureYotoTables(env);
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS oxide_uploads (upload_id TEXT PRIMARY KEY, filename TEXT NOT NULL, file_size INTEGER NOT NULL, version TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', part_size INTEGER NOT NULL, parts INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'receiving', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS oxide_deliveries (upload_id TEXT NOT NULL, user_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', material_url TEXT, error TEXT, PRIMARY KEY(upload_id,user_id))").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS oxide_channel_deliveries (upload_id TEXT NOT NULL, user_id INTEGER NOT NULL, channel_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', PRIMARY KEY(upload_id,user_id,channel_id))").run();
}
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8"}});}
function validIngest(request,env){const supplied=request.headers.get("X-OXIDE-INGEST-KEY")||"";return !!env.OXIDE_INGEST_SECRET&&supplied.length===env.OXIDE_INGEST_SECRET.length&&supplied===env.OXIDE_INGEST_SECRET;}
async function handleIngest(request,env,url){
 if(!validIngest(request,env))return json({ok:false,error:"unauthorized"},401);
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
  await env.DB.prepare("INSERT INTO oxide_uploads(upload_id,filename,file_size,version,notes,part_size,parts) VALUES(?,?,?,?,?,?,?)").bind(uploadId,filename,size,version,notes,INGEST_PART_BYTES,parts).run();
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
  await env.OXIDE_UPLOAD_QUEUE.send({uploadId});
  await env.DB.prepare("UPDATE oxide_uploads SET status='queued' WHERE upload_id=?").bind(uploadId).run();
  return json({ok:true,status:"queued"});
 }
 return json({ok:false,error:"not_found"},404);
}
function buildOxidePost(version,notes,link,extra){
 const header=[
 "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
 "⚡ New Beta for Oxide: Survival Island!",
 "",
 "⚙️ VERSION | "+version,
 "",
 "✨What's new."
 ].join("\n");
 const footer=[
 "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
 "ANDROID",
 link,
 "━━━━━━━━━━━━━━━",
 "BETA PC",
 "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
 ].join("\n");
 const suffix=extra?"\n\n"+String(extra).slice(0,500):"";
 const available=Math.max(0,4096-header.length-footer.length-suffix.length-2);
 return header+"\n"+String(notes||"New update available.").slice(0,available)+"\n"+footer+suffix;
}
async function processOxideUpload(uploadId,env,targetUserId){
 await ensureIngestTables(env);
 const job=await env.DB.prepare("SELECT * FROM oxide_uploads WHERE upload_id=?").bind(uploadId).first();
 if(!job)throw new Error("Upload job not found");
 const source={
  async readPart(_partNumber,offset,length){
   const output=new Uint8Array(length);let copied=0;
   while(copied<length){
    const absolute=offset+copied,stagePart=Math.floor(absolute/job.part_size),local=absolute%job.part_size;
    const take=Math.min(length-copied,job.part_size-local);
    const object=await env.OXIDE_FILES.get("oxide/"+uploadId+"/"+stagePart,{range:{offset:local,length:take}});
    if(!object)throw new Error("Staged file part is missing: "+stagePart);
    const bytes=new Uint8Array(await object.arrayBuffer());
    if(bytes.byteLength!==take)throw new Error("Staged range returned an unexpected byte count");
    output.set(bytes,copied);copied+=take;
   }
   return output;
  }
 };
 const accounts=targetUserId
  ? await env.DB.prepare("SELECT user_id,encrypted_key,bot_id FROM yoto_accounts WHERE bot_id IS NOT NULL AND user_id=?").bind(targetUserId).all()
  : await env.DB.prepare("SELECT user_id,encrypted_key,bot_id FROM yoto_accounts WHERE bot_id IS NOT NULL AND EXISTS (SELECT 1 FROM channels WHERE channels.user_id=yoto_accounts.user_id)").all();
 if(targetUserId&&!(accounts.results||[]).length){
  await env.DB.prepare("UPDATE oxide_deliveries SET status='failed',error='Yoto storage bot is not selected' WHERE upload_id=? AND user_id=?").bind(uploadId,targetUserId).run();
 }
 for(const account of accounts.results||[]){
  await env.DB.prepare("INSERT OR IGNORE INTO oxide_deliveries(upload_id,user_id,status) VALUES(?,?,'pending')").bind(uploadId,account.user_id).run();
  let delivery=await env.DB.prepare("SELECT * FROM oxide_deliveries WHERE upload_id=? AND user_id=?").bind(uploadId,account.user_id).first();
  if(delivery.status==="published")continue;
  try{
   let materialUrl=delivery.material_url;
   if(!materialUrl){
    const key=await decryptYotoKey(env,account.encrypted_key);
    const material=await yotoUploadAndPublish(env,{botId:account.bot_id,filename:job.filename,size:job.file_size,source,type:"document",name:("OXIDE "+job.version).slice(0,64),caption:job.notes.slice(0,1024),apiKey:key});
    if(!material?.url)throw new Error("Yoto did not return a download URL");
    materialUrl=material.url;
    await env.DB.prepare("UPDATE oxide_deliveries SET status='uploaded',material_url=?,error=NULL WHERE upload_id=? AND user_id=?").bind(materialUrl,uploadId,account.user_id).run();
   }
   const channels=await env.DB.prepare("SELECT * FROM channels WHERE user_id=?").bind(account.user_id).all();
   if(!(channels.results||[]).length)throw new Error("No Telegram channels are registered for this user");
   for(const channel of channels.results||[]){
    await env.DB.prepare("INSERT OR IGNORE INTO oxide_channel_deliveries(upload_id,user_id,channel_id,status) VALUES(?,?,?,'pending')").bind(uploadId,account.user_id,channel.id).run();
    const sent=await env.DB.prepare("SELECT status FROM oxide_channel_deliveries WHERE upload_id=? AND user_id=? AND channel_id=?").bind(uploadId,account.user_id,channel.id).first();
    if(sent?.status==="published")continue;
    const post=buildOxidePost(job.version,job.notes,materialUrl,channel.extra_text);
    const result=await api(env.BOT_TOKEN,"sendMessage",{chat_id:channel.chat_id,text:post,disable_web_page_preview:false});
    if(!result?.ok)throw new Error("Telegram channel publish failed: "+(result?.description||"unknown error"));
    await env.DB.prepare("UPDATE oxide_channel_deliveries SET status='published' WHERE upload_id=? AND user_id=? AND channel_id=?").bind(uploadId,account.user_id,channel.id).run();
   }
   await env.DB.prepare("UPDATE oxide_deliveries SET status='published',error=NULL WHERE upload_id=? AND user_id=?").bind(uploadId,account.user_id).run();
   await api(env.BOT_TOKEN,"sendMessage",{chat_id:account.user_id,text:"✅ OXIDE "+job.version+" was published to your registered channels."});
  }catch(error){
   await env.DB.prepare("UPDATE oxide_deliveries SET status='failed',error=? WHERE upload_id=? AND user_id=?").bind(String(error.message||error).slice(0,500),uploadId,account.user_id).run();
   await api(env.BOT_TOKEN,"sendMessage",{chat_id:account.user_id,text:"❌ OXIDE "+job.version+" could not be delivered: "+String(error.message||error).slice(0,700)}).catch(()=>null);
  }
 }
 const unfinished=await env.DB.prepare("SELECT COUNT(*) AS total FROM oxide_deliveries WHERE upload_id=? AND status NOT IN ('published','failed')").bind(uploadId).first();
 if(!unfinished?.total){
  await env.DB.prepare("UPDATE oxide_uploads SET status='complete' WHERE upload_id=?").bind(uploadId).run();
  const failed=await env.DB.prepare("SELECT COUNT(*) AS total FROM oxide_deliveries WHERE upload_id=? AND status='failed'").bind(uploadId).first();
  if(!failed?.total){
   const keys=Array.from({length:job.parts},(_,part)=>"oxide/"+uploadId+"/"+part);
   await env.OXIDE_FILES.delete(keys);
  }
 }
}

export default {async fetch(request,env){
 const url=new URL(request.url);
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
  try{
   const {uploadId,userId}=message.body||{};
   if(!uploadId)throw new Error("Queue message has no uploadId");
   if(userId){
    await processOxideUpload(uploadId,env,userId);
   }else{
    await ensureIngestTables(env);
    const accounts=await env.DB.prepare("SELECT user_id FROM yoto_accounts WHERE bot_id IS NOT NULL AND EXISTS (SELECT 1 FROM channels WHERE channels.user_id=yoto_accounts.user_id)").all();
    const targets=(accounts.results||[]).map(row=>({body:{uploadId,userId:row.user_id}}));
    for(const row of accounts.results||[])await env.DB.prepare("INSERT OR IGNORE INTO oxide_deliveries(upload_id,user_id,status) VALUES(?,?,'pending')").bind(uploadId,row.user_id).run();
    for(let i=0;i<targets.length;i+=100)await env.OXIDE_UPLOAD_QUEUE.sendBatch(targets.slice(i,i+100));
    const unconfigured=await env.DB.prepare("SELECT user_id FROM users WHERE EXISTS (SELECT 1 FROM channels WHERE channels.user_id=users.user_id) AND NOT EXISTS (SELECT 1 FROM yoto_accounts WHERE yoto_accounts.user_id=users.user_id AND yoto_accounts.bot_id IS NOT NULL)").all();
   for(const row of unconfigured.results||[]){
    await env.DB.prepare("INSERT OR IGNORE INTO oxide_deliveries(upload_id,user_id,status,error) VALUES(?,?,'failed','Yoto account or storage bot is not connected')").bind(uploadId,row.user_id).run();
    await api(env.BOT_TOKEN,"sendMessage",{chat_id:row.user_id,text:"⚠️ A new OXIDE update is available, but your Yoto account or storage bot is not connected. Open GAME PULSE → Yoto Files account to connect it; you can retry this update later."});
   }
   if(!targets.length)await env.DB.prepare("UPDATE oxide_uploads SET status='complete' WHERE upload_id=?").bind(uploadId).run();
   }
  }catch(error){console.error("oxide upload job failed",error);message.retry();}
 }
}};
