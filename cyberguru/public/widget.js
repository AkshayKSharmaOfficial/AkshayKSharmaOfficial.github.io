(() => {
  const endpoint = document.currentScript.dataset.endpoint || new URL('/api/chat', document.currentScript.src);
  const host = document.createElement('div');
  const shadow = host.attachShadow({mode:'open'});
  document.body.append(host);
  shadow.innerHTML = `
<style>
:host{all:initial;--bg:#101d31;--panel:#172940;--text:#f6fbff;--muted:#c4d3e7;--accent:#73edd3;--border:#47647c;color:var(--text);font:15px/1.5 system-ui,sans-serif}
:host([data-theme=light]){--bg:#f7fbff;--panel:#e6f0fa;--text:#11223b;--muted:#344f69;--accent:#006f61;--border:#829cb5}
:host([data-theme=mix]){--bg:#172239;--panel:#233453;--text:#f5f8ff;--muted:#d4def0;--accent:#91e8d2;--border:#687f9d}
*{box-sizing:border-box}button,input{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.launch{position:fixed;left:max(1rem,env(safe-area-inset-left));bottom:calc(1rem + env(safe-area-inset-bottom));z-index:50;width:56px;height:56px;border:1px solid var(--accent);border-radius:18px;background:#10253b;color:#91ffe4;display:grid;place-items:center;box-shadow:0 8px 28px #061b4159}
.launch svg{width:32px;height:32px}
.panel{position:fixed;left:max(1rem,env(safe-area-inset-left));bottom:calc(5rem + env(safe-area-inset-bottom));width:min(390px,calc(100% - 2rem));height:min(550px,calc(100dvh - 10rem));z-index:50;background:var(--bg);border:1px solid var(--border);border-radius:18px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 14px 52px #0005}.panel[hidden]{display:none}
header,form{display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--panel)}header strong{margin-right:auto}header button,.suggest button{border:1px solid var(--border);background:var(--bg);color:var(--text);border-radius:10px;padding:5px 9px}
.log{flex:1;overflow:auto;padding:12px;min-height:45px}.bubble{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 9px;padding:8px 10px;background:var(--panel);border-radius:10px}.user{border-left:3px solid var(--accent)}.log a{color:var(--accent);display:inline-block;margin-right:8px}
.suggest{display:flex;flex-wrap:wrap;gap:5px;padding:5px 10px}.suggest button{font-size:12px}
small{display:block;padding:5px 12px;color:var(--muted);line-height:1.25}form input{min-width:0;flex:1;background:var(--bg);color:var(--text);border:1px solid var(--border);border-radius:8px;padding:8px;font-size:16px}form button{background:var(--accent);color:var(--bg);border:0;border-radius:8px;padding:8px}button:disabled{opacity:.6}
</style>
<button class="launch" aria-label="Open CyberGuru AI" aria-expanded="false" aria-controls="cyberguru-panel"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M16 8V4M13 4h6M6 14H3v8h3m20-8h3v8h-3M12 23h8"/><rect x="6" y="8" width="20" height="19" rx="6"/><circle cx="12" cy="16" r="1.5"/><circle cx="20" cy="16" r="1.5"/></svg></button>
<section class="panel" id="cyberguru-panel" hidden aria-label="CyberGuru AI chat">
<header><strong>CyberGuru AI</strong><button type="button" class="clear">Clear chat</button><button type="button" class="close" aria-label="Close chat">×</button></header>
<div class="log" role="log" aria-live="polite"></div>
<div class="suggest"><button type="button">How can I spot phishing?</button><button type="button">डिजिटल अरेस्ट क्या है?</button><button type="button">UPI fraud ho gaya, kya karun?</button></div>
<small>AI guidance can be wrong. Messages go to Cloudflare AI. Keep OTPs, passwords and personal details out of chat.</small>
<form><input aria-label="Your question" placeholder="Ask in Hindi, English or Hinglish" maxlength="800" required><button>Send</button></form>
</section>`;
  const el = s => shadow.querySelector(s);
  const panel=el('.panel'), launch=el('.launch'), log=el('.log'), input=el('input'), send=el('form button');
  const root=document.documentElement;
  const updateTheme=()=>{host.dataset.theme=root.hasAttribute('data-mix')?'mix':root.dataset.theme||'dark';};
  new MutationObserver(updateTheme).observe(root,{attributes:true,attributeFilter:['data-theme','data-mix']});
  updateTheme();
  const syncMenu=()=>{
    const menu=document.querySelector('#menu-toggle');
    const open=menu?.getAttribute('aria-expanded')==='true';
    host.hidden=Boolean(open);
  };
  const menu=document.querySelector('#menu-toggle');
  if(menu)new MutationObserver(syncMenu).observe(menu,{attributes:true,attributeFilter:['aria-expanded']});
  syncMenu();
  let history=[], busy=false;
  const toggle=open=>{panel.hidden=!open;launch.setAttribute('aria-expanded',String(open));(open?input:launch).focus();};
  launch.onclick=()=>toggle(panel.hidden);
  el('.close').onclick=()=>toggle(false);
  shadow.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)toggle(false);});
  const bubble=(content,kind='')=>{const item=document.createElement('p');item.className='bubble '+kind;item.textContent=content;log.append(item);log.scrollTop=log.scrollHeight;return item;};
  el('.clear').onclick=()=>{if(!busy){history=[];log.replaceChildren();input.focus();}};
  shadow.querySelectorAll('.suggest button').forEach(button=>button.onclick=()=>{input.value=button.textContent;input.focus();});
  el('form').onsubmit=async event=>{
    event.preventDefault();
    const content=input.value.trim();
    if(!content||busy)return;
    busy=true;send.disabled=el('.clear').disabled=true;
    input.value='';
    bubble(content,'user');
    const pending=bubble('CyberGuru AI is typing…');
    const messages=[...history.slice(-4),{role:'user',content}].map(m=>({...m,content:m.content.slice(0,800)}));
    try{
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages}),signal:AbortSignal.timeout(25000)});
      if(!response.ok)throw new Error(response.status===429?'Too many messages. Try again in a minute.':'AI is temporarily unavailable. Please try again later.');
      const {answer,sources}=await response.json();
      pending.textContent=answer;
      history=[...messages,{role:'assistant',content:answer}];
      const links=document.createElement('p');
      links.textContent='Official resources · ';
      for(const source of sources){
        const a=document.createElement('a');a.href=source.url;a.textContent=source.name;a.target='_blank';a.rel='noopener noreferrer';links.append(a);
      }
      log.append(links);
    }catch(error){pending.textContent=error.name==='TimeoutError'?'The AI took too long to respond. Try again.':error.message;}
    finally{busy=false;send.disabled=el('.clear').disabled=false;log.scrollTop=log.scrollHeight;}
  };
})();
