(() => {
  'use strict';
  const API_URL = 'https://gent-flowers-orders.zeritdet.workers.dev/api/track';
  const KEY = 'gf-track-saved-v1', LATEST = 'gf-track-latest-v1';
  const DAY = 86400000, FLOW = ['NEW','CONFIRMED','PREPARING','DELIVERING','COMPLETED'];
  const $ = id => document.getElementById(id);
  const form = $('trackingForm'), result = $('trackingResult'), message = $('trackingMessage'), button = $('trackButton');
  const fields = form.elements;
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const strings = {
    pl:{eyebrow:'PANEL KLIENTA',title:'Twoje zamówienia',intro:'Wpisz numer z potwierdzenia zamówienia oraz telefon osoby zamawiającej.',savedTitle:'Twoje zamówienia na tym urządzeniu',forgetAll:'Usuń wszystkie',savedHint:'Wybierz zamówienie, aby sprawdzić aktualny status.',searchTitle:'Znajdź zamówienie',orderLabel:'Numer zamówienia',phoneLabel:'Numer telefonu',remember:'Zapamiętaj zamówienie na tym urządzeniu',privacy:'Na 30 dni. Tylko na prywatnym urządzeniu — zapisuje numer telefonu i zamówienia.',check:'Sprawdź status →',back:'← Wróć na stronę główną',temporary:'W tej karcie',saved:'Zapisane',forget:'Usuń z urządzenia',loading:'Sprawdzanie…',invalid:'Wpisz poprawny numer zamówienia i numer telefonu użyty przy zakupie.',notFound:'Nie znaleziono zamówienia. Sprawdź numer i telefon.',failed:'Nie udało się pobrać statusu. Spróbuj ponownie.',storage:'Nie udało się zapisać danych w tej przeglądarce.',savedOk:'Zamówienie zapamiętane na 30 dni.',delivery:'Planowana dostawa',refresh:'Odśwież status',save:'Zapamiętaj na 30 dni',history:'Historia zmian statusu',emptyHistory:'Brak wcześniejszych zmian statusu.',unknown:'Status zamówienia',NEW:'Zamówienie przyjęte',CONFIRMED:'Zamówienie potwierdzone',PREPARING:'Bukiet jest przygotowywany',DELIVERING:'Przekazano kurierowi',COMPLETED:'Dostarczono',CANCELLED:'Zamówienie anulowane'},
    en:{eyebrow:'CUSTOMER AREA',title:'Your orders',intro:'Use the order number from your confirmation and the phone number of the person who placed the order.',savedTitle:'Your orders on this device',forgetAll:'Remove all',savedHint:'Choose an order to check its current status.',searchTitle:'Find an order',orderLabel:'Order number',phoneLabel:'Phone number',remember:'Remember this order on this device',privacy:'For 30 days. Private devices only — stores the phone and order number.',check:'Check status →',back:'← Back to home',temporary:'In this tab',saved:'Saved',forget:'Remove from device',loading:'Checking…',invalid:'Enter a valid order number and the phone used at checkout.',notFound:'Order not found. Check the order number and phone.',failed:'Unable to check the status. Please try again.',storage:'Could not save data in this browser.',savedOk:'Order remembered for 30 days.',delivery:'Scheduled delivery',refresh:'Refresh status',save:'Remember for 30 days',history:'Status history',emptyHistory:'No previous status changes.',unknown:'Order status',NEW:'Order received',CONFIRMED:'Order confirmed',PREPARING:'Bouquet in preparation',DELIVERING:'With the courier',COMPLETED:'Delivered',CANCELLED:'Order cancelled'}
  };
  let language='pl', busy=false, current=null, currentOrder=null, notice='';
  try { if(localStorage.getItem('gent-language')==='en') language='en'; } catch {}
  const t=k=>strings[language][k]||k;
  const idOf=v=>String(v??'').trim().toUpperCase().replace(/^.*?\b(GF-[A-Z0-9]+)\s*$/,'$1');
  const phoneOf=v=>String(v??'').replace(/[^0-9]/g,'');
  const valid=(r,ttl)=>r&&typeof r.id==='string'&&/^GF-[A-Z0-9]{1,37}$/.test(r.id)&&typeof r.phone==='string'&&/^\d{6,30}$/.test(r.phone)&&Number.isFinite(r.savedAt)&&r.savedAt<=Date.now()&&Date.now()-r.savedAt<ttl;
  function saved(){
    try { const raw=JSON.parse(localStorage.getItem(KEY)||'[]');const rows=(Array.isArray(raw)?raw:[]).filter(r=>valid(r,30*DAY)).slice(0,10); if(JSON.stringify(raw)!==JSON.stringify(rows)){if(rows.length)localStorage.setItem(KEY,JSON.stringify(rows));else localStorage.removeItem(KEY);} return rows; }catch{return [];}
  }
  function latest(){try{const r=JSON.parse(sessionStorage.getItem(LATEST)||'null');if(valid(r,DAY))return r;sessionStorage.removeItem(LATEST);}catch{}return null;}
  function same(a,b){return a&&b&&a.id===b.id&&a.phone===b.phone;}
  function store(r){try{localStorage.setItem(KEY,JSON.stringify([{id:r.id,phone:r.phone,savedAt:Date.now()},...saved().filter(x=>x.id!==r.id)].slice(0,10)));return true;}catch{return false;}}
  function setNotice(key){notice=key;message.textContent=key?t(key):'';}
  function isSaved(r){return saved().some(x=>same(x,r));}
  function renderSaved(){
    const rows=saved().map(r=>({...r,persistent:true}));const temp=latest();if(temp&&!rows.some(r=>same(r,temp)))rows.unshift({...temp,persistent:false});
    const list=$('savedList');list.replaceChildren();$('savedSection').hidden=!rows.length;
    for(const r of rows){
      const row=document.createElement('div');row.className='saved-row';
      const open=document.createElement('button');open.type='button';open.className='saved-open';open.disabled=busy;open.innerHTML=`<span><strong>${esc(r.id)}</strong><small>${esc(t(r.persistent?'saved':'temporary'))} · ••• ${esc(r.phone.slice(-3))}</small></span><span class="arrow" aria-hidden="true">›</span>`;
      open.addEventListener('click',()=>{fields.orderId.value=r.id;fields.phone.value=r.phone;fields.remember.checked=false;lookup(r);});
      const forget=document.createElement('button');forget.type='button';forget.className='forget-one';forget.disabled=busy;forget.textContent='×';forget.setAttribute('aria-label',`${t('forget')} ${r.id}`);forget.title=t('forget');forget.addEventListener('click',()=>remove(r));
      row.append(open,forget);list.append(row);
    }
    $('forgetAll').disabled=busy;
  }
  function remove(r){
    try{const rows=saved().filter(x=>r&&!same(x,r));if(rows.length)localStorage.setItem(KEY,JSON.stringify(rows));else localStorage.removeItem(KEY);}catch{}
    try{if(!r||same(latest(),r))sessionStorage.removeItem(LATEST);}catch{}
    if(!r||same(current,r)){current=null;currentOrder=null;result.hidden=true;result.replaceChildren();}
    if(!r||same({id:idOf(fields.orderId.value),phone:phoneOf(fields.phone.value)},r)){form.reset();}
    setNotice('');renderSaved();
  }
  function date(value){if(!value)return '';const raw=String(value);const d=new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(raw)?raw.replace(' ','T')+'Z':raw);return Number.isNaN(d.getTime())?raw:new Intl.DateTimeFormat(language==='en'?'en-GB':'pl-PL',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Warsaw'}).format(d);}
  function render(order){
    const status=String(order.status||'').toUpperCase(),index=FLOW.indexOf(status),history=Array.isArray(order.history)?order.history:[];
    const steps=status==='CANCELLED'?[...FLOW.slice(0,Math.max(1,...history.map(h=>FLOW.indexOf(h.new_status)+1))), 'CANCELLED']:FLOW;
    const timeline=steps.map((code,i)=>{const event=[...history].reverse().find(h=>h.new_status===code);const done=status==='CANCELLED'||(index>=0&&i<=index);return `<li class="${done?'done':''} ${code===status?'current':''}" ${code===status?'aria-current="step"':''}><strong>${esc(t(code))}</strong>${event?.changed_at?`<time>${esc(date(event.changed_at))}</time>`:''}</li>`;}).join('');
    const historyItems=history.length?[...history].reverse().map(h=>`<li><strong>${esc(t(h.new_status))}</strong><time>${esc(date(h.changed_at))}</time></li>`).join(''):`<li>${esc(t('emptyHistory'))}</li>`;
    result.innerHTML=`<div class="result-head"><div><h2>${esc(order.id)}</h2><span class="status-pill ${status==='COMPLETED'?'completed':''}">${esc(strings[language][status]||t('unknown'))}</span></div><button class="secondary" id="refreshStatus" type="button">${esc(t('refresh'))}</button></div><p class="result-meta">${esc(t('delivery'))}: <strong>${esc(order.deliveryDate||'—')}</strong> · ${esc(order.deliveryTime||'')}</p><ol class="timeline">${timeline}</ol><details class="tracking-history"><summary>${esc(t('history'))}</summary><ol class="timeline history-timeline">${historyItems}</ol></details>${isSaved(current)?'':`<div class="result-actions"><button class="secondary" id="rememberResult" type="button">${esc(t('save'))}</button></div><p class="muted">${esc(t('privacy'))}</p>`}`;
    $('refreshStatus').addEventListener('click',()=>lookup(current));$('refreshStatus').disabled=busy;
    $('rememberResult')?.addEventListener('click',()=>{if(busy||!current)return;const ok=store(current);setNotice(ok?'savedOk':'storage');renderSaved();render(currentOrder);});
    if($('rememberResult'))$('rememberResult').disabled=busy;
    result.hidden=false;
  }
  function setBusy(value){busy=value;button.disabled=value;fields.orderId.disabled=value;fields.phone.disabled=value;fields.remember.disabled=value;button.textContent=t(value?'loading':'check');renderSaved();if($('refreshStatus'))$('refreshStatus').disabled=value;if($('rememberResult'))$('rememberResult').disabled=value;}
  async function lookup(r,remember=false){
    if(busy)return;const id=idOf(r?.id),phone=phoneOf(r?.phone);if(!/^GF-[A-Z0-9]{1,37}$/.test(id)||!/^\d{6,30}$/.test(phone)){setNotice('invalid');return;}
    fields.orderId.value=id;fields.phone.value=phone;current=null;currentOrder=null;result.hidden=true;result.replaceChildren();setNotice('loading');setBusy(true);
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),15000);
    try{
      const url=new URL(API_URL);url.searchParams.set('orderId',id);url.searchParams.set('phone',phone);
      const response=await fetch(url,{headers:{Accept:'application/json'},cache:'no-store',referrerPolicy:'no-referrer',signal:abort.signal});const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.success||!data.order){setNotice(response.status===404||response.status===400?'notFound':'failed');return;}
      window.GentAnalytics?.event("track_order",{});
      current={id,phone};currentOrder=data.order;setNotice(remember?(store(current)?'savedOk':'storage'):'');fields.remember.checked=false;render(currentOrder);
    }catch{setNotice('failed');}finally{clearTimeout(timer);setBusy(false);}
  }
  form.addEventListener('submit',e=>{e.preventDefault();lookup({id:fields.orderId.value,phone:fields.phone.value},fields.remember.checked);});
  $('forgetAll').addEventListener('click',()=>remove(null));
  function localize(){document.documentElement.lang=language;document.title=t('title')+' — Gent Flowers';document.querySelectorAll('[data-t]').forEach(el=>el.textContent=t(el.dataset.t));document.querySelectorAll('[data-lang]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.lang===language)));button.textContent=t(busy?'loading':'check');setNotice(notice);renderSaved();if(currentOrder)render(currentOrder);}
  document.querySelectorAll('[data-lang]').forEach(el=>el.addEventListener('click',()=>{
    const apply=()=>{
      language=el.dataset.lang;
      try{localStorage.setItem('gent-language',language);}catch{}
      localize();
    };
    if(window.GentUI) window.GentUI.switchLanguage(el.dataset.lang,apply);
    else apply();
  }));
  localize();
  if(new URLSearchParams(location.search).get('latest')==='1'){
    const r=latest();try{const url=new URL(location.href);url.searchParams.delete('latest');history.replaceState(null,'',url);}catch{}
    if(r)lookup(r);
  }
})();
