(() => {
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
.launch{bottom:calc(1rem + env(safe-area-inset-bottom));width:56px;height:56px;border:1px solid #61ded6;border-radius:18px;background:#10253b;color:#91ffe4;display:grid;place-items:center;box-shadow:0 8px 28px #061b4159}.launch svg{width:30px;height:30px}
.panel{bottom:calc(5rem + env(safe-area-inset-bottom));width:min(440px,calc(100% - 2rem));height:min(680px,calc(100dvh - 6rem - env(safe-area-inset-bottom)));background:var(--bg);border:1px solid var(--border);border-radius:22px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 14px 52px #0005}.panel[hidden]{display:none}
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
<button class="launch" aria-label="Open CyberGuru AI" aria-expanded="false" aria-controls="cyberguru-panel">${robot}</button>
<section class="panel" id="cyberguru-panel" hidden aria-label="CyberGuru AI chat">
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
  const toggle=open=>{panel.hidden=!open;launch.setAttribute('aria-expanded',String(open));(open?input:launch).focus();if(open)scrollLatest();};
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
