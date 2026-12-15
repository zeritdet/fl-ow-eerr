(() => {
  'use strict';
  const ID = 'G-DDY5G6J46B', KEY = 'gf-analytics-consent-v1';
  let choice = '', started = false, listSent = false;
  try { choice = localStorage.getItem(KEY) || ''; } catch {}
  window.dataLayer = window.dataLayer || [];
  function gtag(){ window.dataLayer.push(arguments); }
  const consent = yes => ({analytics_storage:yes?'granted':'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
  gtag('consent','default',consent(false));
  const safeRef = () => { try { const u=new URL(document.referrer); return u.origin + (u.origin===location.origin?u.pathname:'/'); } catch { return ''; } };
  function start(){
    if(started || choice!=='yes') return;
    started=true; window['ga-disable-'+ID]=false;
    gtag('consent','update',consent(true));
    gtag('js',new Date());
    gtag('config',ID,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:location.origin+location.pathname,page_referrer:safeRef()});
    const script=document.createElement('script'); script.async=true; script.src='https://www.googletagmanager.com/gtag/js?id='+ID; document.head.append(script);
    event('page_view',{}); catalog();
  }
  function event(name,params={}){ if(choice!=='yes'||!started)return; try{gtag('event',name,{...params,page_location:location.origin+location.pathname,page_referrer:safeRef()});}catch{} }
  function item(p,q=1){return {item_id:String(p?.id||p?.name?.pl||p?.name?.en||'bouquet'),item_name:String(p?.name?.pl||p?.name?.en||'Bouquet'),price:Number(p?.price)||0,quantity:q};}
  function ecommerce(name,lines,extra={}){ const items=lines.filter(x=>x.product).map(x=>item(x.product,x.qty)); if(!items.length)return; event(name,{currency:'PLN',value:Math.round(items.reduce((v,x)=>v+x.price*x.quantity,0)*100)/100,items,...extra}); }
  const sent=new Set();
  function purchase(id,lines){ if(choice!=='yes'||!started||!id||sent.has(id))return; const key='gf-ga-order-'+id; try{if(sessionStorage.getItem(key))return;sessionStorage.setItem(key,'1');}catch{} sent.add(id); ecommerce('purchase',lines,{transaction_id:String(id)}); }
  function catalog(){if(listSent||choice!=='yes'||!started)return;const items=[...document.querySelectorAll('#productGrid .product')].map(c=>c._productData).filter(Boolean).slice(0,200).map(p=>item(p));if(items.length){listSent=true;event('view_item_list',{item_list_id:'catalog',items});}}
  window.GentAnalytics={event,ecommerce,purchase,catalog};
  const style=document.createElement('style');style.textContent=`#gf-cookie-panel{position:fixed;bottom:calc(76px + env(safe-area-inset-bottom));left:16px;right:16px;max-width:420px;z-index:2147483000;background:#fffdf9;color:#292620;border:1px solid #ddd2c4;border-radius:14px;padding:18px;box-shadow:0 8px 36px #0002;font:15px/1.45 system-ui,sans-serif}#gf-cookie-panel[hidden]{display:none}#gf-cookie-panel p{margin:8px 0 12px}#gf-cookie-panel button,#gf-cookie-settings{font:inherit;cursor:pointer;border:1px solid #554b40;border-radius:7px;padding:9px 12px;background:white;color:#292620}#gf-cookie-panel button:first-of-type{background:#41372e;color:white}#gf-cookie-panel .gf-cookie-actions{display:flex;gap:8px;flex-wrap:wrap}#gf-cookie-settings{display:block;margin:16px auto;font-size:12px}#gf-cookie-panel a{color:inherit;text-decoration:underline}`;document.head.append(style);
  function init(){
    const panel=document.createElement('section');panel.id='gf-cookie-panel';panel.setAttribute('aria-label','Cookie preferences');panel.hidden=choice==='yes'||choice==='no';
    const settings=document.createElement('button');settings.id='gf-cookie-settings';settings.type='button';
    function locale(){let en=document.documentElement.lang==='en';try{en=localStorage.getItem('gent-language')==='en'||en;}catch{}return en;}
    function render(){const en=locale();settings.textContent=en?'Cookie settings':'Ustawienia cookies';panel.innerHTML=`<strong>${en?'Analytics cookies':'Cookies analityczne'}</strong><p>${en?'With your permission, Google Analytics helps us measure visits and orders. The shop works without analytics.':'Za Twoją zgodą Google Analytics pomaga nam mierzyć wizyty i zamówienia. Sklep działa również bez analityki.'} <a href="./polityka-prywatnosci.html">${en?'Privacy policy':'Polityka prywatności'}</a></p><div class="gf-cookie-actions"><button type="button" data-choice="yes">${en?'Accept analytics':'Akceptuję analitykę'}</button><button type="button" data-choice="no">${en?'Reject analytics':'Odrzucam analitykę'}</button></div>`;}
    panel.addEventListener('click',e=>{const val=e.target.closest('button[data-choice]')?.dataset.choice;if(!val)return;choice=val;try{localStorage.setItem(KEY,val);}catch{}panel.hidden=true;if(val==='yes'){start();window['ga-disable-'+ID]=false;gtag('consent','update',consent(true));}else{if(started){window['ga-disable-'+ID]=true;gtag('consent','update',consent(false));}for(const part of document.cookie.split(';')){const name=part.split('=')[0].trim();if(/^_ga(?:_|$)/.test(name))for(const domain of ['', ';domain='+location.hostname,';domain=.gentflowers.com'])document.cookie=name+'=; Max-Age=0; path=/'+domain;}}});
    settings.addEventListener('click',()=>{render();panel.hidden=false;panel.querySelector('button')?.focus();});
    document.body.append(settings,panel);render();
    document.addEventListener('click',e=>{const b=e.target.closest('[data-lang]');if(b&&['pl','en'].includes(b.dataset.lang)){event('language_change',{language:b.dataset.lang});setTimeout(render,0);}const a=e.target.closest('a[href]');if(a){const h=a.getAttribute('href');let channel=/^tel:/i.test(h)?'phone':/^mailto:/i.test(h)?'email':/instagram\.com/i.test(h)?'instagram':/t\.me\//i.test(h)?'telegram':'';if(channel)event('contact_click',{channel});}});
    start();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
