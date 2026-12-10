(() => {
  const avatarAsset = new URL('./assistant.webp', document.currentScript.src).href;
  const endpoint = document.currentScript.dataset.endpoint || new URL('/api/chat', document.currentScript.src);
  const host = document.createElement('div');
  const shadow = host.attachShadow({mode:'open'});
  document.body.append(host);
  const icon = (body, view = '0 0 24 24') => `<svg viewBox="${view}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const robot = icon('<path d="M12 6V3m-8 8H2v6h2m16-6h2v6h-2m-11 1h6"/><rect x="4" y="6" width="16" height="14" rx="4"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/>');
  const person = icon('<circle cx="12" cy="8" r="3" fill="currentColor"/><path d="M5 21v-2a7 7 0 0 1 14 0v2z" fill="currentColor"/>');
  shadow.innerHTML = `
<style>
:host{all:initial;--bg:#061521;--bar:#091b29;--ai:#10263a;--user:#06483f;--user-border:#147767;--text:#f4f8fc;--muted:#b0c3d4;--accent:#61ded6;--border:#233d52;color:var(--text);font:15px/1.45 var(--font,system-ui),sans-serif}
:host([hidden]){display:none}
:host([data-theme=mix]){--bg:#14233a;--bar:#192d46;--ai:#19334b;--user:#07554b;--border:#3b5873}
:host([data-theme=light]){--bg:#edf5fa;--bar:#fff;--muted:#415c70;--accent:#087069;--border:#a5bfcc}
*{box-sizing:border-box}button,input{font:inherit}button{cursor:pointer}button:disabled{opacity:.55}button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
svg{width:22px;height:22px}.launch,.panel{position:fixed;left:max(1rem,env(safe-area-inset-left));z-index:50}
.dock{position:fixed;left:0;top:0;z-index:95;width:126px;transform:translate3d(12px,60vh,0);pointer-events:none}
.dock button{pointer-events:auto}
.launch{position:relative;left:auto;bottom:auto;width:126px;height:125px;border:0;border-radius:18px;background:transparent;color:var(--accent);display:grid;place-items:center;padding:0;isolation:isolate}
.portrait{position:absolute;inset:0 0 19px;width:100%;height:calc(100% - 19px);filter:drop-shadow(0 2px 5px #00172380);animation:portrait-drift 5s ease-in-out infinite}
.portrait img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:bottom;pointer-events:none}
.portrait .body{clip-path:polygon(0 0,100% 0,100% 100%,0 100%,0 65%,18% 65%,23% 52%,31% 44%,30% 28%,0 28%)}
.portrait .hand{clip-path:polygon(0 28%,30% 28%,31% 44%,23% 52%,18% 65%,0 65%);transform-origin:18% 62%;animation:wave 18s ease-in-out infinite}
.blink{position:absolute;left:42%;top:20%;width:18%;height:4%;background:#aa775e;border-radius:50%;opacity:0;animation:blink 7s linear infinite}
@keyframes wave{0%,70%,93%,100%{transform:rotate(0)}74%,84%{transform:rotate(-8deg)}79%,89%{transform:rotate(6deg)}}
@keyframes blink{0%,45%,49%,79%,83%,100%{opacity:0;transform:scaleY(.1)}47%,81%{opacity:.88;transform:scaleY(1)}}
@keyframes portrait-drift{0%,100%{transform:translateY(0) rotate(-1deg)}50%{transform:translateY(-4px) rotate(1deg)}}
.launch-label{position:absolute;bottom:0;white-space:nowrap;background:var(--bar);color:var(--accent);border:1px solid var(--border);border-radius:99px;padding:2px 7px;font:600 11px/1.3 system-ui,sans-serif}
.dock-controls{display:flex;justify-content:center;gap:4px;margin-top:4px}
.dock-controls button{min-width:44px;min-height:28px;padding:3px 5px;background:var(--bar);color:var(--accent);border:1px solid var(--border);border-radius:8px;font-size:10px}
.greeting{position:absolute;left:0;bottom:100%;width:max-content;max-width:126px;padding:4px 6px;border-radius:8px;background:var(--bar);color:var(--accent);border:1px solid var(--border);font-size:11px}
.dock[aria-hidden=true]{visibility:hidden}.dock[data-compact]{width:76px}.dock[data-compact] .launch{width:76px;height:46px}.dock[data-compact] .portrait,.dock[data-compact] .greeting{display:none}.dock[data-compact] .launch-label{white-space:normal;bottom:auto}.dock[data-quiz] .dock-controls{display:none}.dock[data-still] :is(.portrait,.hand,.blink){animation-play-state:paused}
.panel{position:fixed;inset:auto;bottom:calc(4.5rem + env(safe-area-inset-bottom));left:max(1rem,env(safe-area-inset-left));margin:0;z-index:2147483646;width:min(440px,calc(100% - 2rem));height:min(680px,calc(100dvh - 5.5rem - env(safe-area-inset-bottom)));background:var(--bg);border:1px solid var(--border);border-radius:22px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 14px 52px #0005}.panel[hidden]{display:none}
@media(prefers-reduced-motion:reduce){:is(.portrait,.hand,.blink){animation:none}}
header{display:flex;align-items:center;gap:10px;padding:11px 12px;background:var(--bar);border-bottom:1px solid var(--border)}
.brand{flex:1;min-width:0;color:var(--text)}:host([data-theme=light]) .brand{color:#0d2638}.brand strong,.brand small{display:block}.brand strong{font-size:17px}.brand small{color:var(--accent);font-size:12px}
.avatar{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;flex:none;border:1px solid #399caa;background:#0c3144;color:#6ce8e1}.avatar svg{width:17px;height:17px}header .avatar{width:38px;height:38px;border:0}header .avatar svg{width:24px;height:24px}
header button,.send{display:grid;place-items:center;width:38px;height:38px;border:1px solid var(--border);border-radius:12px;background:var(--bg);color:var(--accent);flex:none}
.log{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px}.message{display:flex;align-items:flex-start;gap:8px;margin-bottom:12px}.message.user{flex-direction:row-reverse}.message.user .avatar{background:#09382f;color:#e6fffa}
.bubble{max-width:calc(100% - 36px);min-width:0;overflow-wrap:anywhere;border-radius:5px 17px 17px 17px;padding:8px 11px;background:var(--ai);color:var(--text);border:1px solid #29445a}.user .bubble{background:var(--user);border-color:var(--user-border);border-radius:17px 5px 17px 17px}
.content{white-space:pre-wrap}.content p,.content h3,.content ol{margin:0 0 .55em}.content :last-child{margin-bottom:0}.content h3{font-size:1em}.content ol{padding-inline-start:1.5em}.content li::marker,.bubble a{color:#92fff1}.bubble time{display:block;text-align:right;font-size:11px;color:#d1e3ed;margin-top:4px}.sources{font-size:12px;margin-top:.6em}.sources a{display:block}
form{display:flex;gap:8px;align-items:center;margin:0 12px;padding:5px 6px 5px 12px;background:var(--bar);border:1px solid var(--border);border-radius:17px}form input{flex:1;min-width:0;background:transparent;color:var(--text);border:0;padding:5px 0;font-size:16px}form input::placeholder{color:var(--muted)}:host([data-theme=light]) form input{color:#0d2638}.send{background:#60ded6;color:#052633;border:0}
details{margin:8px 12px 11px;color:var(--muted);font-size:11px;text-align:center}summary{list-style:none}summary::-webkit-details-marker{display:none}summary button{border:0;background:none;color:var(--accent);text-decoration:underline;padding:0}details p{margin:5px 0 0}
@media(max-width:480px){.panel{left:max(.5rem,env(safe-area-inset-left));width:calc(100% - 1rem);bottom:calc(4.75rem + env(safe-area-inset-bottom));height:min(680px,calc(100dvh - 5.25rem - env(safe-area-inset-bottom)))}}
</style>
<div class="dock" aria-label="CyberGuru AI virtual assistant">
<div class="greeting" hidden>Hello! Ask CyberGuru AI.</div>
<button class="launch" aria-label="Open CyberGuru AI" aria-expanded="false" aria-controls="cyberguru-panel"><span class="portrait" aria-hidden="true"><img class="body" src="${avatarAsset}" alt="" decoding="async"><img class="hand" src="${avatarAsset}" alt="" decoding="async"><span class="blink"></span></span><span class="launch-label">CyberGuru AI</span></button>
<div class="dock-controls"><button class="pause" type="button" aria-pressed="false">Pause</button><button class="minimize" type="button" aria-pressed="false">Minimize</button></div>
</div>
<section class="panel" id="cyberguru-panel" popover="manual" hidden aria-label="CyberGuru AI chat">
<header><span class="avatar">${robot}</span><span class="brand"><strong>CyberGuru AI</strong><small>Cyber Security Assistant</small></span><button type="button" class="clear" aria-label="New Chat" title="New Chat">${icon('<path d="M12 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M11 13l8-8m-1-3v4m-2-2h4"/>')}</button><button type="button" class="close" aria-label="Close chat">${icon('<path d="m6 6 12 12M18 6 6 18"/>')}</button></header>
<div class="log" role="log" aria-live="polite"></div>
<form><input aria-label="Your question" placeholder="Ask CyberGuru AI..." maxlength="800" required><button class="send" aria-label="Send">${icon('<path d="M12 20V4m-7 7 7-7 7 7"/>')}</button></form>
<details><summary>AI may make mistakes. · <button type="button" aria-expanded="false">Privacy &amp; Safety</button></summary><p>Messages go to Cloudflare AI. Keep OTPs, passwords and personal details out of chat.</p></details>
</section>`;
  const el = s => shadow.querySelector(s);
  const panel=el('.panel'), launch=el('.launch'), log=el('.log'), input=el('input'), send=el('form button');
  const root=document.documentElement;
  const updateTheme=()=>{host.dataset.theme=root.hasAttribute('data-mix')?'mix':root.dataset.theme||'dark';};
  new MutationObserver(updateTheme).observe(root,{attributes:true,attributeFilter:['data-theme','data-mix']});
  updateTheme();
  const syncMenu=()=>{
    const menu=document.querySelector('#menu-toggle, #mb');
    const open=menu?.getAttribute('aria-expanded')==='true';
    host.hidden=Boolean(open);
  };
  const menu=document.querySelector('#menu-toggle, #mb');
  if(menu)new MutationObserver(syncMenu).observe(menu,{attributes:true,attributeFilter:['aria-expanded']});
  syncMenu();
  let history=[], busy=false;
  const dock=el('.dock'), pause=el('.pause'), minimize=el('.minimize'), greeting=el('.greeting');
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const quizRoot=document.querySelector('#quiz-app, #quiz-root, [data-quiz-id]');
  let paused=false, minimized=false, inQuiz=false, route=[], travelled=0, lastFrame=0;
  let hovering=false, focused=false, animation=0, position;
  function layout() {
    const header=document.querySelector('.site-header, .hd');
    const top=Math.max(12,Math.min(innerHeight-170,header?.getBoundingClientRect().bottom??0)+10);
    const left=12, right=Math.max(left,innerWidth-dock.offsetWidth-12);
    const bottom=Math.max(top,innerHeight-dock.offsetHeight-12);
    const rightBottom=Math.max(top,bottom-66);
    route=[[left,bottom],[right,bottom],[right,rightBottom],[right,top],[left,top],[left,bottom]];
  }
  function place(x,y) {
    position=[x,y];
    dock.style.transform='translate3d('+Math.round(x)+'px,'+Math.round(y)+'px,0)';
    const box=dock.getBoundingClientRect();
    const blocked=[...document.querySelectorAll('.theme-switch, .site-header, .hd, #aks-toast, dialog[open], main a[href], main button, main input, main select, main textarea, #quiz-root label')]
      .some(item=>{const r=item.getBoundingClientRect();return r.width>0 && r.height>0 && box.left<r.right && box.right>r.left && box.top<r.bottom && box.bottom>r.top;});
    if (!hovering && !focused && panel.hidden) dock.setAttribute('aria-hidden',String(blocked));
  }
  function frame(now) {
    if (lastFrame && now-lastFrame<30) {animation=requestAnimationFrame(frame);return;}
    const elapsed=lastFrame?Math.min(now-lastFrame,100):0;
    lastFrame=now;
    if (!hovering && !focused && panel.hidden) {
      travelled+=elapsed*0.075;
      let distance=travelled;
      const lengths=route.slice(1).map(([x,y],i)=>Math.hypot(x-route[i][0],y-route[i][1]));
      const total=lengths.reduce((sum,value)=>sum+value,0);
      distance%=total||1;
      for(let i=0;i<lengths.length;i++) {
        if(distance>=lengths[i]){distance-=lengths[i];continue;}
        const ratio=distance/lengths[i];
        place(route[i][0]+(route[i+1][0]-route[i][0])*ratio,route[i][1]+(route[i+1][1]-route[i][1])*ratio);
        break;
      }
      greeting.hidden=!(now%22000>=4000&&now%22000<6700&&dock.getBoundingClientRect().top>120);
    }
    animation=requestAnimationFrame(frame);
  }
  function sync() {
    const still=paused||minimized||inQuiz||preference.matches||!panel.hidden;
    dock.toggleAttribute('data-quiz',inQuiz);
    dock.toggleAttribute('data-compact',minimized||inQuiz);
    dock.toggleAttribute('data-still',still);
    dock.setAttribute('aria-hidden','false');
    layout();
    cancelAnimationFrame(animation);
    lastFrame=0;
    const [left,bottom]=route[0];
    const [right,top]=route[3];
    if(minimized||inQuiz||!position) place(left,bottom);
    else place(Math.max(left,Math.min(right,position[0])),Math.max(top,Math.min(bottom,position[1])));
    if(still) greeting.hidden=true;
    else animation=requestAnimationFrame(frame);
  }
  function quizState(){
    const next=Boolean(document.querySelector('.quiz-progress'));
    if(next!==inQuiz){inQuiz=next;sync();}
  }
  if(quizRoot)new MutationObserver(quizState).observe(quizRoot,{childList:true,subtree:true});
  quizState();
  dock.onpointerenter=()=>{hovering=true;dock.setAttribute('data-still','');};
  dock.onpointerleave=()=>{hovering=false;if(!paused&&!minimized&&!inQuiz&&panel.hidden&&!preference.matches)dock.removeAttribute('data-still');};
  dock.onfocusin=()=>{focused=true;};
  dock.onfocusout=event=>{focused=dock.contains(event.relatedTarget);};
  pause.onclick=event=>{
    paused=!paused;
    pause.textContent=paused?'Resume':'Pause';
    pause.setAttribute('aria-pressed',String(paused));
    if(!paused&&event.detail>0) pause.blur();
    sync();
  };
  minimize.onclick=()=>{minimized=!minimized;minimize.textContent=minimized?'Restore':'Minimize';minimize.setAttribute('aria-pressed',String(minimized));sync();};
  preference.addEventListener('change',sync);
  window.addEventListener('resize',sync,{passive:true});
  const toggle=open=>{
    panel.hidden=!open;
    if (open) panel.showPopover?.(); else if(panel.hidePopover&&panel.matches(':popover-open')) panel.hidePopover();
    launch.setAttribute('aria-expanded',String(open));sync();
    (open?input:launch).focus();if(open)scrollLatest();
  };
  sync();
  launch.onclick=()=>toggle(panel.hidden);
  el('.close').onclick=()=>toggle(false);
  shadow.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)toggle(false);});
  const privacy=el('details'), privacyButton=el('summary button');
  privacyButton.onclick=event=>{event.preventDefault();privacy.open=!privacy.open;};
  privacy.ontoggle=()=>privacyButton.setAttribute('aria-expanded',String(privacy.open));
  const scrollLatest=()=>{log.scrollTop=log.scrollHeight;};
  const clock=new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'});
  function inline(target,text) {
    for (const [index,part] of text.split(/\*\*([^*\n]+)\*\*/).entries()) {
      if (index%2) {const strong=document.createElement('strong');strong.textContent=part;target.append(strong);}
      else target.append(document.createTextNode(part));
    }
  }
  function format(target,text) {
    let list;
    for (const line of text.split('\n')) {
      const numbered=line.match(/^\s*(\d{1,3})[.)]\s+(.+)$/);
      if (numbered) {
        if (!list) {list=document.createElement('ol');list.start=Number(numbered[1]);target.append(list);}
        const item=document.createElement('li');inline(item,numbered[2]);list.append(item);
        continue;
      }
      list=null;
      if (!line.trim()) continue;
      const heading=line.match(/^#{1,6}\s+(.+)$/);
      const block=document.createElement(heading?'h3':'p');
      inline(block,heading?heading[1]:line);target.append(block);
    }
  }
  function bubble(content,kind='') {
    const row=document.createElement('div');row.className='message '+kind;
    const avatar=document.createElement('span');avatar.className='avatar';avatar.innerHTML=kind==='user'?person:robot;
    const item=document.createElement('div');item.className='bubble';
    const body=document.createElement('div');body.className='content';body.textContent=content;
    const time=document.createElement('time');
    function stamp(){const now=new Date();time.dateTime=now.toISOString();time.textContent=clock.format(now);}
    if(kind!=='pending')stamp();
    item.append(body,time);row.append(avatar,item);log.append(row);scrollLatest();
    return {item,body,stamp};
  }
  const welcome = "Hello! नमस्ते 🙏\n\nमैं CyberGuru AI हूँ। मुझे Cyber Security Educator Akshay K. Sharma ने आपकी सहायता के लिए तैयार किया है।\n\nआप मुझसे Cyber Security और Cyber Awareness से संबंधित कोई भी सवाल पूछ सकते हैं।\n\nबताइए, मैं आपकी क्या सहायता कर सकता हूँ?";
  bubble(welcome);
  el('.clear').onclick=()=>{if(!busy){history=[];log.replaceChildren();bubble(welcome);input.focus();}};
  el('form').onsubmit=async event=>{
    event.preventDefault();
    const content=input.value.trim();
    if(!content||busy)return;
    busy=true;send.disabled=el('.clear').disabled=true;
    input.value='';
    bubble(content,'user');
    const pending=bubble('CyberGuru AI is typing…','pending');
    const messages=[...history.slice(-4),{role:'user',content}].map(m=>({...m,content:m.content.slice(0,800)}));
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages}),signal:AbortSignal.timeout(25000)});
      if(!response.ok)throw new Error(response.status===429?'Too many messages. Try again in a minute.':'AI is temporarily unavailable. Please try again later.');
      const {answer,sources}=await response.json();
      pending.body.replaceChildren();format(pending.body,answer);
      history=[...messages,{role:'assistant',content:answer}];
      const links=document.createElement('div');links.className='sources';
      links.textContent='Official resources · ';
      for(const source of (Array.isArray(sources)?sources:[])){
        let url;try{url=new URL(source.url);}catch{continue;}
        if(url.protocol!=='https:'||url.username||url.password)continue;
        const a=document.createElement('a');a.href=url.href;a.textContent=source.name;a.target='_blank';a.rel='noopener noreferrer';links.append(a);
      }
      if (links.querySelector('a')) pending.item.insertBefore(links,pending.item.lastChild);
    }catch(error){pending.body.textContent=error.name==='TimeoutError'?'The AI took too long to respond. Try again.':error.message;}
    finally{pending.stamp();busy=false;send.disabled=el('.clear').disabled=false;scrollLatest();}
  };
})();
