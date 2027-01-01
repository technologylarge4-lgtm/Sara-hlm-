"use strict";



const $=id=>document.getElementById(id);
let currentPage="home",liveActive=false,muted=false;
let imageSize="Square",imageStyle="Realistic",autoSpeak=false;

function callNative(method,...args){
  const hosts=[window.SARA,window.Android];
  for(const host of hosts){
    try{
      if(host&&typeof host[method]==="function")return host[method](...args);
    }catch(e){console.log("SARA bridge:",method,e);return null;}
  }
  return null;
}
function hasNative(method){
  return [window.SARA,window.Android].some(host=>{
    try{return !!host&&typeof host[method]==="function";}catch(e){return false;}
  });
}
function toast(message){
  const el=$("toast");el.textContent=String(message);el.classList.remove("hidden");
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.add("hidden"),2600);
}
function showPage(page){
  const target=$(page);if(!target)return;
  document.querySelectorAll(".screen").forEach(s=>s.classList.remove("active"));
  target.classList.add("active");currentPage=page;
  document.querySelectorAll(".nav-item").forEach(n=>n.classList.toggle("active",n.dataset.target===page));
  if(page==="settings")refreshSettings();
}
function setOrbState(state,label){
  ["thinking","listening","speaking"].forEach(s=>{
    $("homeOrb").classList.remove(s);$("liveOrb").classList.remove(s);
  });
  if(state){$("homeOrb").classList.add(state);$("liveOrb").classList.add(state);}
  $("homeOrbLabel").textContent=label||"SARA IS READY";
}
function ask(text){
  showPage("chat");$("chatWelcome").classList.add("hidden");
  $("chatInput").value=text;$("chatInput").focus();
}
function addMessage(text,type){
  const box=document.createElement("div");box.className="message "+type;
  const label=document.createElement("div");label.className="message-label";
  label.textContent=type==="user"?"YOU":"SARA AI";
  const body=document.createElement("div");body.textContent=String(text);
  box.append(label,body);$("messages").appendChild(box);
  $("messages").scrollTop=$("messages").scrollHeight;
}
function sendHome(){
  const text=$("homeInput").value.trim();if(!text)return;
  $("homeInput").value="";ask(text);sendMessage(text);
}
function sendChat(){
  const text=$("chatInput").value.trim();if(!text)return;
  $("chatInput").value="";$("chatWelcome").classList.add("hidden");sendMessage(text);
}
function sendMessage(text){
  addMessage(text,"user");setOrbState("thinking","SARA IS THINKING");
  if(!hasNative("sendMessage")){
    addMessage("SARA's Android message bridge is not connected yet. Connect MainActivity to enable replies.","sara");
    setOrbState("","SARA IS READY");return;
  }
  const result=callNative("sendMessage",text);
  if(result===null){$("chatStatus").textContent="Waiting for Android response";}
}
function onSaraResponse(raw){
  let data=raw;
  try{if(typeof raw==="string")data=JSON.parse(raw);}catch(e){}
  const answer=data&&data.message!==undefined?data.message:String(raw||"");
  if(answer)addMessage(answer,"sara");
  setOrbState("speaking","SARA IS RESPONDING");
  if(autoSpeak)callNative("speakText",String(answer));
  setTimeout(()=>setOrbState("","SARA IS READY"),1600);
}
function clearChat(){
  $("messages").innerHTML="";$("chatWelcome").classList.remove("hidden");
  callNative("clearChat");
  toast("Chat cleared.");
}
function pickAttachment(){
  if(hasNative("pickAttachment"))callNative("pickAttachment");
  else if(hasNative("selectFile"))callNative("selectFile");
  else toast("File picker is not connected to Android yet.");
}
function voiceTyping(){
  if(hasNative("startVoiceTyping"))callNative("startVoiceTyping");
  else toast("Voice typing is not connected yet.");
}
function toggleLive(){
  if(liveActive){stopLive();return;}
  if(!hasNative("startBackgroundVoiceService")){
    toast("Connect the Android Voice Agent before using Live Mode.");return;
  }
  liveActive=true;$("liveButton").textContent="Ⅱ";
  $("liveStatus").textContent="Starting voice service...";
  $("liveTranscript").textContent="Waiting for Android service confirmation.";
  $("liveOrb").classList.add("listening");
  callNative("startBackgroundVoiceService");
}
function stopLive(){
  liveActive=false;$("liveButton").textContent="🎙";
  $("liveOrb").classList.remove("listening","speaking");
  $("liveStatus").textContent="Conversation stopped";
  callNative("stopBackgroundVoiceService");callNative("stopSpeaking");
}
function toggleMute(){
  muted=!muted;
  callNative("setLiveMuted",muted);
  toast(muted?"Mute requested":"Unmute requested");
}
function onVoiceServiceStatus(raw){
  let data=raw;try{if(typeof raw==="string")data=JSON.parse(raw);}catch(e){}
  const status=String(data.status||raw||"");
  $("liveStatus").textContent=status;
  if(status==="listening"||status==="running"){
    $("liveOrb").classList.add("listening");
    $("liveTranscript").textContent="SARA is listening...";
  }else if(status==="stopped"||status==="error"){
    liveActive=false;$("liveButton").textContent="🎙";
    $("liveOrb").classList.remove("listening","speaking");
  }
}
function onLiveTranscript(text){$("liveTranscript").textContent=String(text||"");}
function onLiveSpeaking(active){
  $("liveOrb").classList.toggle("speaking",!!active);
  $("liveOrb").classList.toggle("listening",!active&&liveActive);
}

/* IMAGE STUDIO */
function chooseOption(button,group){
  document.querySelectorAll("#"+group+" .option").forEach(b=>b.classList.remove("active"));
  button.classList.add("active");
  if(group==="sizes")imageSize=button.textContent.trim();
  if(group==="styles")imageStyle=button.textContent.trim();
}
function generateImage(){
  const prompt=$("imagePrompt").value.trim();
  if(!prompt){toast("Write an image prompt first.");return;}
  const payload=JSON.stringify({prompt,size:imageSize,style:imageStyle});
  if(hasNative("generateImage")){
    const result=callNative("generateImage",payload);
    $("imageResult").textContent=result===null?"Image request sent; waiting for backend confirmation.":String(result);
  }else{
    $("imageResult").textContent="Image generation backend is not connected yet.";
  }
}

/* SETTINGS */
function selectModel(){
  if(hasNative("selectModel"))callNative("selectModel");
  else toast("Connect SaraModelManager and the Android file picker first.");
}
function refreshSettings(){
  if(!$("modelStatus"))return showProviderStatus();
  const status=callNative("getModelStatus");
  const name=callNative("getSelectedModelName");
  $("modelStatus").textContent=name?"Selected: "+name:
    (status===null?"No model status from Android.":String(status));
  $("providerStatus").textContent=hasNative("getProviderStatus")?
    String(callNative("getProviderStatus")):"Provider status bridge unavailable.";
}
function saveProvider(){
  const provider=$("provider").value,key=$("providerKey").value.trim();
  if(!key){toast("Enter an API key.");return;}
  if(!hasNative("saveProviderKey")){
    toast("Secure provider-key storage is not connected. Key not saved.");return;
  }
  const result=callNative("saveProviderKey",provider,key);
  if(result===true){$("providerKey").value="";toast("Provider key save confirmed.");}
  else toast("Android did not confirm that the key was saved.");
}
function saveVoiceSettings(){
  const key=$("elevenKey").value.trim(),voice=$("voiceId").value.trim();
  if(!key&&!voice){toast("Enter an API key or Voice ID.");return;}
  if(key&&hasNative("saveElevenLabsKey"))callNative("saveElevenLabsKey",key);
  else if(key){toast("ElevenLabs key storage is not connected.");return;}
  if(voice&&hasNative("selectVoice"))callNative("selectVoice",voice);
  $("voiceStatus").textContent="Settings submitted to the available Android bridge. Verify service status.";
  $("elevenKey").value="";toast("Voice settings submitted.");
}
function savePreference(name,value){
  try{localStorage.setItem("sara_"+name,String(value));}catch(e){}
  if(name==="autoSpeak")autoSpeak=!!value;
  const result=callNative("setPreference",name,!!value);
  $("preferenceStatus").textContent=result===true?"Preference saved by Android.":
    "Preference saved locally in this WebView.";
}
function loadPreferences(){
  try{
    autoSpeak=localStorage.getItem("sara_autoSpeak")==="true";
    $("autoSpeak").checked=autoSpeak;
    $("researchMode").checked=localStorage.getItem("sara_researchMode")==="true";
    $("hindiMode").checked=localStorage.getItem("sara_hindiMode")==="true";
  }catch(e){}
}

/* KEYBOARD */
$("homeInput").addEventListener("keydown",e=>{
  if(e.key==="Enter"){e.preventDefault();sendHome();}
});
$("chatInput").addEventListener("keydown",e=>{
  if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendChat();}
});
window.addEventListener("error",e=>console.log("SARA UI error:",e.message));
document.addEventListener("DOMContentLoaded",()=>{
  loadPreferences();refreshSettings();
});



const LOGO='<svg viewBox="0 0 108 108"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#55d9ff"/><stop offset=".5" stop-color="#8f5cff"/><stop offset="1" stop-color="#ff4fa3"/></linearGradient></defs><path d="M54 6 96 30v48L54 102 12 78V30Z" fill="#10132a" stroke="url(#lg)" stroke-width="5"/><path d="M70 38C66 30 40 28 40 42c0 14 30 10 30 25 0 15-28 13-33 4" fill="none" stroke="url(#lg)" stroke-width="10" stroke-linecap="round"/><circle cx="75" cy="28" r="5" fill="#fff"/></svg>';
const PROVIDERS={
  gemini:{base:"https://generativelanguage.googleapis.com/v1beta"},
  groq:{base:"https://api.groq.com/openai/v1"},
  openrouter:{base:"https://openrouter.ai/api/v1"},
  openai:{base:"https://api.openai.com/v1"},
  deepseek:{base:"https://api.deepseek.com"},
  claude:{base:"https://api.anthropic.com/v1"}
};
const SYSTEM="You are SARA HLM, an AI assistant made by Large Technology (founder: Ansh Shiva). "+
 "Reply in the user's language (Hindi, Hinglish or English). Put code in fenced blocks. "+
 "For any website, app, software, game or tool request, build it right here: give one complete, mobile friendly, self-contained HTML file in an html block. The app shows a live preview of it. You cannot compile an APK, so never say you did.";
let mode="chat",history=[],busy=false,session=0;
const store={get:k=>{try{return localStorage.getItem("sara_"+k)||"";}catch(e){return "";}},
  set:(k,v)=>{try{localStorage.setItem("sara_"+k,v);return true;}catch(e){return false;}}};
let provider=()=>store.get("provider")||"gemini";
let keyFor=p=>store.get("key_"+p);

function headers(p){
  const k=keyFor(p);
  if(p==="gemini")return {"Content-Type":"application/json","x-goog-api-key":k};
  if(p==="claude")return {"Content-Type":"application/json","x-api-key":k,"anthropic-version":"2023-06-01",
    "anthropic-dangerous-direct-browser-access":"true"};
  return {"Content-Type":"application/json","Authorization":"Bearer "+k};
}
async function api(p,path,body){
  let r;
  try{r=await fetch(PROVIDERS[p].base+path,{method:body?"POST":"GET",headers:headers(p),body:body?JSON.stringify(body):undefined});}
  catch(e){throw new Error("Internet ya provider se connection nahi hua. ("+e.message+")");}
  const data=await r.json().catch(()=>({}));
  if(!r.ok){
    const m=(data.error&&(data.error.message||data.error))||r.statusText;
    throw new Error("Provider error "+r.status+": "+String(m).slice(0,300));
  }
  return data;
}
/* Model names change often, so they are read from the provider instead of being fixed here. */
async function geminiModels(method){
  const d=await api("gemini","/models?pageSize=200");
  return (d.models||[]).filter(m=>(m.supportedGenerationMethods||[]).includes(method)).map(m=>m.name.replace("models/",""));
}
const newest=list=>list.sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}))[0];
async function chatModel(p){
  const own=store.get("model_"+p);if(own)return own;
  if(p==="openrouter")return "openrouter/free";
  let m;
  if(p==="gemini"){
    const all=await geminiModels("generateContent");
    const flash=all.filter(n=>/^gemini.*flash/.test(n)&&!/image|tts|live|audio|video|omni|lite|embed/.test(n));
    m=all.includes("gemini-flash-latest")?"gemini-flash-latest":newest(flash);
  }else{
    const ids=((await api(p,"/models")).data||[]).map(x=>x.id);
    if(p==="claude")m=ids[0];
    else if(p==="openai")m=newest(ids.filter(n=>/^gpt-\d/.test(n)&&!/audio|realtime|image|tts|transcribe|search|instruct|codex|pro/.test(n)));
    else m=ids.find(n=>/llama.*(versatile|instruct)|gpt-oss|deepseek-chat|qwen/.test(n)&&!/guard/.test(n))||ids[0];
  }
  if(!m)throw new Error("Koi chat model nahi mila. Settings me model ka naam likhiye.");
  return m;
}
async function askModel(){
  const p=provider(),model=await chatModel(p);
  const turns=history.slice(-20);
  while(turns.length&&turns[0].role!=="user")turns.shift();
  if(p==="gemini"){
    const d=await api(p,"/models/"+model+":generateContent",{system_instruction:{parts:[{text:SYSTEM}]},
      contents:turns.map(t=>({role:t.role==="user"?"user":"model",parts:[{text:t.text}]}))});
    return ((((d.candidates||[])[0]||{}).content||{}).parts||[]).filter(x=>!x.thought).map(x=>x.text||"").join("");
  }
  const messages=turns.map(t=>({role:t.role,content:t.text}));
  if(p==="claude"){
    const d=await api(p,"/messages",{model,max_tokens:8000,system:SYSTEM,messages});
    return (d.content||[]).map(x=>x.text||"").join("");
  }
  const d=await api(p,"/chat/completions",{model,messages:[{role:"system",content:SYSTEM}].concat(messages)});
  return d.choices[0].message.content||"";
}

/* Rendering: all model text is escaped before any formatting is added. */
const esc=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function button(label,fn){const b=document.createElement("button");b.className="tool-btn";b.textContent=label;b.onclick=fn;return b;}
function copyText(t){
  const a=document.createElement("textarea");a.value=t;document.body.appendChild(a);a.select();
  const ok=document.execCommand("copy");a.remove();toast(ok?"Copied":"Copy nahi ho paya");
}
function render(body,text){
  text.split("```").forEach((part,i)=>{
    if(i%2){
      const nl=part.indexOf("\n"),lang=part.slice(0,nl<0?0:nl).trim().toLowerCase(),code=part.slice(nl+1);
      const pre=document.createElement("pre");pre.textContent=code;body.append(pre,button("Copy code",()=>copyText(code)));
      if(lang==="html"||/<!doctype html|<html/i.test(code)){
        let frame=null;
        body.append(button("▶ Preview",()=>{
          if(frame){frame.remove();frame=null;return;}
          frame=document.createElement("iframe");frame.setAttribute("sandbox","allow-scripts");
          frame.srcdoc=code;body.append(frame);
        }));
      }
    }else if(part.trim()){
      const d=document.createElement("div");
      d.innerHTML=esc(part.trim()).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/`([^`\n]+)`/g,"<code>$1</code>")
        .replace(/^#{1,4} (.+)$/gm,"<b>$1</b>").replace(/\n/g,"<br>");
      body.append(d);
    }
  });
}
function scrollChat(){const c=$("chat");c.scrollTop=c.scrollHeight;}
function bubble(type){
  const box=document.createElement("div");box.className="message "+type;
  const label=document.createElement("div");label.className="message-label";label.textContent=type==="user"?"YOU":"SARA HLM";
  const body=document.createElement("div");box.append(label,body);$("messages").appendChild(box);return body;
}
addMessage=function(text,type){
  const body=bubble(type);
  if(type==="user")body.textContent=String(text);else render(body,String(text));
  scrollChat();return body;
};
function needKey(p){
  if(keyFor(p))return false;
  addMessage("Chat chalane ke liye ek baar API key daaliye: **Settings → AI Provider**. Gemini ki key Google AI Studio (aistudio.google.com) se banti hai.","sara");
  $("messages").lastChild.lastChild.append(button("Open Settings",()=>showPage("settings")));
  scrollChat();return true;
}
function setBusy(on){
  busy=on;setOrbState(on?"thinking":"",on?"SARA IS THINKING":"SARA IS READY");
  $("chatStatus").textContent=on?"Thinking...":"Your assistant";
}

/* One entry point for chat, code, image and video. */
sendMessage=async function(text){
  showPage("chat");$("chatWelcome").classList.add("hidden");
  if(busy){toast("Pichla jawab aa raha hai, thoda rukiye.");$("chatInput").value=text;return;}
  let kind=mode;
  const cmd=text.match(/^\/(image|video|code)\s+/i);
  if(cmd){kind=cmd[1].toLowerCase();text=text.slice(cmd[0].length);}
  else if(kind==="chat"&&/(video|वीडियो).*(bana|generate|बना)/i.test(text))kind="video";
  else if(kind==="chat"&&/(image|photo|picture|फोटो|इमेज).*(bana|generate|बना)/i.test(text))kind="image";
  addMessage(text,"user");
  if(kind==="image")return makeImage(text);
  if(kind==="video")return makeVideo(text);
  if(needKey(provider()))return;
  const mine=session;
  history.push({role:"user",text:kind==="code"?"Write complete working code for this: "+text:text});
  setBusy(true);
  try{
    const answer=await askModel();
    if(mine!==session)return;
    if(!answer)throw new Error("Khali jawab mila. Dobara poochiye.");
    history.push({role:"assistant",text:answer});addMessage(answer,"sara");
    if(autoSpeak)callNative("speakText",answer);
  }catch(e){if(mine===session){history.pop();addMessage(e.message,"sara");}}
  finally{setBusy(false);}
};
sendHome=function(){
  const t=$("homeInput").value.trim();if(!t)return;$("homeInput").value="";$("chatInput").value="";sendMessage(t);
};
clearChat=function(){
  session++;history=[];$("messages").innerHTML="";$("chatWelcome").classList.remove("hidden");
  callNative("clearChat");toast("Chat cleared.");
};
function geminiReady(body){
  if(keyFor("gemini"))return true;
  body.textContent="Image aur video ke liye Gemini API key chahiye. Settings → AI Provider me Google Gemini chunkar key save kijiye.";
  return false;
}
async function makeImage(prompt){
  const body=bubble("sara");scrollChat();
  if(!geminiReady(body))return;
  setBusy(true);body.textContent="Image ban rahi hai...";
  try{
    const models=(await geminiModels("generateContent")).filter(n=>/image|banana/.test(n));
    const model=store.get("model_image")||(models.filter(n=>/flash|banana/.test(n)).length?newest(models.filter(n=>/flash|banana/.test(n))):newest(models));
    if(!model)throw new Error("Aapki key par koi image model nahi mila.");
    const d=await api("gemini","/models/"+model+":generateContent",{contents:[{parts:[{text:prompt}]}],
      generationConfig:{responseModalities:["TEXT","IMAGE"]}});
    const part=((((d.candidates||[])[0]||{}).content||{}).parts||[]).find(x=>x.inlineData);
    if(!part)throw new Error("Image nahi mili. Prompt badal kar dekhiye.");
    const img=new Image();img.src="data:"+part.inlineData.mimeType+";base64,"+part.inlineData.data;
    img.onload=scrollChat;body.textContent="";body.append(img);
  }catch(e){body.textContent=e.message;}
  finally{setBusy(false);scrollChat();}
}
async function makeVideo(prompt){
  const body=bubble("sara");scrollChat();
  if(!geminiReady(body))return;
  if(!confirm("Video generation Google ki PAID service hai. Har video ka paisa aapke Google account se katega. Banayein?")){
    body.textContent="Video cancel kar diya.";return;
  }
  setBusy(true);body.textContent="Video ban raha hai, kuch minute lag sakte hain. App band mat kijiye.";
  try{
    const models=await geminiModels("predictLongRunning");
    const veo=models.filter(n=>/veo/.test(n));
    const model=store.get("model_video")||veo.find(n=>/lite/.test(n))||veo.find(n=>/fast/.test(n))||veo[0];
    if(!model)throw new Error("Aapki key par video model nahi mila. Google AI Studio me billing chalu karni hogi.");
    let op=await api("gemini","/models/"+model+":predictLongRunning",{instances:[{prompt}]});
    for(let i=0;!op.done&&i<90;i++){await new Promise(r=>setTimeout(r,8000));op=await api("gemini","/"+op.name);}
    if(op.error)throw new Error(op.error.message);
    if(!op.done)throw new Error("Video banne me bahut der ho gayi.");
    const s=(((op.response||{}).generateVideoResponse||{}).generatedSamples||[])[0];
    if(!s)throw new Error("Video nahi bana (shayad prompt safety filter me ruk gaya).");
    const video=document.createElement("video");video.controls=true;video.playsInline=true;
    try{
      const r=await fetch(s.video.uri,{headers:{"x-goog-api-key":keyFor("gemini")}});
      if(!r.ok)throw new Error();video.src=URL.createObjectURL(await r.blob());
    }catch(e){video.src=s.video.uri+(s.video.uri.includes("?")?"&":"?")+"key="+encodeURIComponent(keyFor("gemini"));}
    body.textContent="";body.append(video);
  }catch(e){body.textContent=e.message;}
  finally{setBusy(false);scrollChat();}
}
generateImage=function(){
  const prompt=$("imagePrompt").value.trim();if(!prompt){toast("Write an image prompt first.");return;}
  if(busy){toast("Pichla kaam chal raha hai.");return;}
  showPage("chat");$("chatWelcome").classList.add("hidden");addMessage(prompt,"user");
  makeImage(prompt+". Style: "+imageStyle+". Aspect: "+imageSize+".");
};
saveProvider=function(){
  const p=$("provider").value,k=$("providerKey").value.trim(),m=$("modelName").value.trim();
  if(!k&&!keyFor(p)){toast("Enter an API key.");return;}
  store.set("provider",p);store.set("model_"+p,m);
  if(k&&!store.set("key_"+p,k)){toast("Key save nahi ho payi.");return;}
  $("providerKey").value="";showProvider();toast("Saved.");
};
function showProvider(){
  const p=$("provider").value;
  $("providerStatus").textContent=keyFor(p)?"Key saved on this phone (not encrypted).":"No key saved for this provider.";
  $("modelName").value=store.get("model_"+p);
}
const oldRefresh=refreshSettings;
refreshSettings=function(){oldRefresh();showProvider();};

/* Add the new pieces to the existing screens. */
(function(){
  document.title="SARA HLM | Large Technology";
  document.querySelector(".brand-mark").innerHTML=LOGO;
  document.querySelector(".brand div:last-child").firstChild.textContent=" SARA HLM ";
  const splash=document.createElement("div");splash.id="splash";splash.innerHTML=LOGO+"<div>SARA HLM</div>";$("app").appendChild(splash);
  setTimeout(()=>splash.remove(),2300);
  document.querySelector(".mini-orb").outerHTML='<div style="width:96px;margin:0 auto 14px;filter:drop-shadow(0 0 18px #9b4dff)">'+LOGO+'</div>';
  $("providerKey").insertAdjacentHTML("afterend",'<div class="field-label">MODEL (khali chhodein = automatic)</div><input class="field" id="modelName" autocomplete="off">');
  const card=$("provider").closest(".card");card.querySelector("p").textContent="Choose a provider and save your own API key to enable chat.";
  $("settings").insertBefore(card,$("settings").querySelector(".card"));
  $("provider").value=provider();$("provider").addEventListener("change",showProvider);
})();



/* SARA Cloud: the Supabase "sara-ai" function. Only the public (publishable) key is in the app. */
const SB="https://dphuohhqvjfpldvjpxsi.supabase.co", SB_KEY="sb_publishable_3QhB3NNBgj5x_qJ_oLg9_g_HyCKXOdC";
const session_={read:()=>{try{return JSON.parse(store.get("session")||"null");}catch(e){return null;}},
  write:d=>store.set("session",d?JSON.stringify({a:d.access_token,r:d.refresh_token,x:Date.now()+(d.expires_in-60)*1000,e:d.user&&d.user.email}):"")};
async function saraCall(body){
  const token=await sbToken();
  let r;
  try{r=await fetch(SB+"/functions/v1/sara-ai",{method:"POST",
    headers:{apikey:SB_KEY,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body)});}
  catch(e){throw new Error("SARA Cloud se connection nahi hua.");}
  if(!r.ok){
    const d=await r.json().catch(()=>({}));
    throw new Error("SARA Cloud: "+((d.error&&d.error.message)||d.message||r.status));
  }
  return r;
}
const oldKeyFor=keyFor, oldAsk=askModel;
keyFor=p=>p==="sara"?(session_.read()?"session":""):oldKeyFor(p);
const chosen=()=>store.get("provider")||"sara";
askModel=async function(){
  if(chosen()!=="sara")return oldAsk();
  /* Limits set by the function: 30 messages, 8000 characters each, 30000 in total. */
  const messages=[{role:"system",content:SYSTEM}].concat(history.slice(-20).map(t=>({role:t.role,content:t.text.slice(0,8000)})));
  while(messages.length>2&&JSON.stringify(messages).length>29000)messages.splice(1,1);
  const d=await (await saraCall({task:"chat",model:"gemini-flash-latest",max_tokens:8192,messages})).json();
  return d.answer||"";
};
provider=chosen;
needKey=function(p){
  if(keyFor(p))return false;
  addMessage(p==="sara"?"Chat ke liye **Settings → SARA Cloud** me login kijiye.":"Settings → AI Provider me API key daaliye.","sara");
  $("messages").lastChild.lastChild.append(button("Open Settings",()=>showPage("settings")));
  scrollChat();return true;
};

/* Voice: ElevenLabs through SARA Cloud. */
async function speak(text,holder,btn){
  const clean=text.replace(/```[\s\S]*?```/g," ").replace(/[*#`]/g,"").trim().slice(0,1500);
  if(!clean){toast("Bolne layak text nahi hai.");return;}
  btn.disabled=true;btn.textContent="Voice aa rahi hai...";
  try{
    const body={task:"tts",text:clean},voice=store.get("voice");
    if(voice)body.voice_id=voice;
    const audio=document.createElement("audio");
    audio.controls=true;audio.style.width="100%";
    audio.src=URL.createObjectURL(await (await saraCall(body)).blob());
    audio.onplay=()=>setOrbState("speaking","SARA IS SPEAKING");
    audio.onpause=audio.onended=()=>setOrbState("","SARA IS READY");
    holder.append(audio);btn.remove();scrollChat();
    audio.play().catch(()=>{});
  }catch(e){btn.disabled=false;btn.textContent="🔊 Sunein";toast(e.message);}
}
const oldAdd=addMessage;
addMessage=function(text,type){
  const body=oldAdd(text,type);
  if(type==="sara"&&session_.read()){
    const b=button("🔊 Sunein",()=>speak(String(text),body,b));body.append(b);
    if(autoSpeak&&busy)speak(String(text),body,b);
  }
  return body;
};
const oldCallNative=callNative;
callNative=function(m,...a){return m==="speakText"?null:oldCallNative(m,...a);};

saveVoiceSettings=function(){
  store.set("voice",$("voiceId").value.trim());
  $("voiceStatus").textContent="Saved. Khali chhodne par Supabase wali voice ID chalegi.";toast("Saved.");
};
(function(){
  const opt=new Option("SARA Cloud (recommended)","sara");$("provider").prepend(opt);$("provider").value=chosen();
  $("provider").addEventListener("change",()=>{if($("provider").value==="sara")store.set("provider","sara");});
  const k=$("elevenKey");k.previousElementSibling.remove();k.classList.add("hidden");
  k.closest(".card").querySelector("p").textContent="ElevenLabs key Supabase secrets me rahti hai. Voice ID yahan optional hai.";
  $("voiceId").value=store.get("voice");
})();



/* Image and video through SARA Cloud when it is the chosen provider. */
const localImage=makeImage, localVideo=makeVideo;
makeImage=async function(prompt){
  if(chosen()!=="sara")return localImage(prompt);
  const body=bubble("sara");setBusy(true);body.textContent="Image ban rahi hai...";scrollChat();
  try{
    const d=await (await saraCall({task:"image",prompt})).json();
    const img=new Image();img.src="data:"+d.mime+";base64,"+d.data;img.onload=scrollChat;body.textContent="";body.append(img);
  }catch(e){body.textContent=e.message;}
  finally{setBusy(false);scrollChat();}
};
makeVideo=async function(prompt){
  if(chosen()!=="sara")return localVideo(prompt);
  const body=bubble("sara");scrollChat();
  if(!confirm("Video generation paid service hai, har video ka paisa lagta hai. Banayein?")){body.textContent="Video cancel kar diya.";return;}
  setBusy(true);body.textContent="Video ban raha hai, kuch minute lag sakte hain. App band mat kijiye.";
  try{
    const job=await (await saraCall({task:"video",prompt})).json();
    const ask_={operation:job.operation,slot:job.slot};
    let done=false;
    for(let i=0;!done&&i<90;i++){
      await new Promise(r=>setTimeout(r,i?8000:3000));
      done=(await (await saraCall({task:"video_status",...ask_})).json()).done;
    }
    if(!done)throw new Error("Video banne me bahut der ho gayi.");
    const video=document.createElement("video");video.controls=true;video.playsInline=true;
    video.src=URL.createObjectURL(await (await saraCall({task:"video_fetch",...ask_})).blob());
    body.textContent="";body.append(video);
  }catch(e){body.textContent=e.message;}
  finally{setBusy(false);scrollChat();}
};

function showProviderStatus(){}
