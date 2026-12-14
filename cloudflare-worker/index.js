const getAllowedOrigins = env => {
  const configured = [env.ALLOWED_ORIGIN || "", env.ALLOWED_ORIGINS || ""];
  const defaults = ["https://zeritdet.github.io", "https://fl-ow-eerr.pages.dev", "https://gentflowers.com", "https://www.gentflowers.com"];
  return new Set([...configured, ...defaults].flatMap(v => v.split(",")).map(v => v.trim().replace(/\/$/, "")).filter(Boolean));
};
const corsHeaders = (request, env) => {
  const origin = request.headers.get("Origin");
  const h = { Vary: "Origin", "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Credentials": "true" };
  if (origin && getAllowedOrigins(env).has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
};
const json = (data, status = 200, request, env, extra = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(request, env), ...extra } });
const clean = (v, max = 500) => String(v ?? "").trim().slice(0, max);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const STATUSES = new Set(["NEW", "CONFIRMED", "PREPARING", "DELIVERING", "COMPLETED", "CANCELLED"]);
const COOKIE = "gf_admin_session";
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")), c => c.charCodeAt(0));
async function sign(value, secret) { const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]); return b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))); }
async function makeSession(env) { const payload = b64(new TextEncoder().encode(JSON.stringify({ exp: Date.now() + 8*60*60*1000, nonce: crypto.randomUUID() }))); return `${payload}.${await sign(payload, env.ADMIN_SESSION_SECRET)}`; }
async function validSession(request, env) { try { const raw = (request.headers.get("Cookie") || "").split(";").map(x=>x.trim()).find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1); if(!raw || !env.ADMIN_SESSION_SECRET) return false; const [p,s] = raw.split("."); if(!p || !s || !(await sign(p,env.ADMIN_SESSION_SECRET) === s)) return false; const data=JSON.parse(new TextDecoder().decode(unb64(p))); return data.exp > Date.now(); } catch { return false; } }
const cookie = value => `${COOKIE}=${value}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=28800`;
const clearCookie = `${COOKIE}=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0`;
async function verifyTurnstile(token, request, env) {
  if (!env.TURNSTILE_SECRET_KEY || !token) return false;
  try {
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET_KEY);
    form.append("response", token);
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) form.append("remoteip", ip);
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method:"POST", body:form });
    const result = await response.json();
    return result.success === true && (!result.hostname || ["gentflowers.com","www.gentflowers.com"].includes(result.hostname));
  } catch { return false; }
}
function authError(req,env){ return json({success:false,error:"Необходима авторизация."},401,req,env); }

const SOURCES = new Set(["website","instagram","telegram","phone","other"]);
function manualFields(body) {
  const c=body.customer||{}, name=clean(c.name,100), phone=clean(c.phone,30), address=clean(c.address,200), date=clean(c.deliveryDate,10), time=clean(c.deliveryTime,30), notes=clean(c.notes,500), source=clean(body.source,30), language=body.language==="en"?"en":"pl";
  if(name.length<2||phone.replace(/\D/g,"").length<6||address.length<5||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!["09:00–12:00","12:00–15:00","15:00–18:00","18:00–21:00"].includes(time)||!SOURCES.has(source)) throw new Error("Проверьте данные клиента, дату, время и источник.");
  if(!Array.isArray(body.items)||!body.items.length||body.items.length>30) throw new Error("Добавьте от 1 до 30 позиций.");
  const items=body.items.map(i=>{
    const name=clean(i.name,120), quantity=Number(i.quantity), price=Number(i.price), flowerCount=Number(i.flowerCount||0), celofan=clean(i.celofan,40), bouquetColor=clean(i.bouquetColor,60);
    if(!name||!Number.isInteger(quantity)||quantity<1||quantity>50||!Number.isFinite(price)||price<=0||price>100000||!Number.isInteger(flowerCount)||flowerCount<0||flowerCount>10000) throw new Error("Проверьте название, количество и цену каждой позиции.");
    return {name,quantity,price:Math.round(price*100)/100,flowerCount,celofan,bouquetColor};
  });
  const total=Math.round(items.reduce((s,i)=>s+i.price*i.quantity,0)*100)/100;
  if(total<=0) throw new Error("Сумма должна быть больше нуля.");
  return {name,phone,address,date,time,notes,source,language,items,total};
}
async function notifyManual(env,id,v) {
  try {
    const text=["🌸 NOWE ZAMÓWIENIE — GENT FLOWERS",id,"Źródło: "+v.source,...v.items.map(i=>`${i.name} — ${i.quantity} × ${i.price} zł; kwiaty: ${i.flowerCount||"standard"}; kolor: ${i.bouquetColor}; celofan: ${i.celofan}`),`RAZEM: ${v.total} zł`,v.name,v.phone,v.address,`${v.date} ${v.time}`,v.notes].join("\n").slice(0,4000);
    const r=await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text})});
    return r.ok && (await r.json()).ok===true;
  } catch { return false; }
}

const GH_CATALOG = 'https://api.github.com/repos/zeritdet/fl-ow-eerr/contents/data/site.json';
async function catalogGit(env, method='GET', body) {
  return fetch(GH_CATALOG+(method==='GET'?'?ref=main':''), {method, headers:{Authorization:`Bearer ${env.GITHUB_TOKEN}`,Accept:'application/vnd.github+json','User-Agent':'GentFlowers-CMS','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'}, ...(body?{body:JSON.stringify(body)}:{})});
}
function catalogValidate(products) {
  if(!Array.isArray(products)||products.length>200) throw Error('Некорректный список товаров');
  const names=new Set(), keys=new Set();
  const text=(v,max)=>typeof v==='string'&&v.length<=max;
  const pair=(v,max,required=false)=>v&&['pl','en'].every(k=>text(v[k],max)&&(!required||v[k].trim()));
  const image=v=>typeof v==='string'&&/^\/(media|assets\/images)\/[^?#\\]+\.(png|jpe?g|webp|avif|gif)$/i.test(v)&&!v.split('/').some(x=>x==='..'||x==='.')&&!/%|[\u0000-\u001f]/.test(v);
  const price=v=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=100000&&Math.abs(v*100-Math.round(v*100))<0.00001;
  for(const p of products){
    if(!p||!pair(p.name,120,true)||!pair(p.subtitle,500)||!pair(p.description,5000)||!pair(p.alt,1000)||!price(p.price)||!image(p.image)||p.currency!=='zł') throw Error('Проверьте название, цену, тексты и путь фото');
    for(const n of new Set([p.name.pl.trim(),p.name.en.trim()])){if(names.has(n))throw Error('Названия разных букетов должны быть уникальными'); names.add(n);}
    if(!['available','out','hidden'].includes(availability(p))||typeof productKey(p)!=='string'||!productKey(p)||keys.has(productKey(p)))throw Error('Некорректный статус наличия или ключ товара');keys.add(productKey(p));
    if(p.badge&&!pair(p.badge,120))throw Error('Некорректная метка');
    if(p.quantity_variants!==undefined){if(!Array.isArray(p.quantity_variants)||p.quantity_variants.length>50)throw Error('Некорректные варианты');const counts=new Set();for(const v of p.quantity_variants){if(!v||!Number.isInteger(v.count)||v.count<1||v.count>10000||!price(v.price)||counts.has(v.count))throw Error('Проверьте количество цветов и цены вариантов');counts.add(v.count);}}
    if(p.palette!==undefined){if(!Array.isArray(p.palette)||p.palette.length>50)throw Error('Некорректная палитра');for(const c of p.palette){if(!c||!pair(c.name,60,true)||!/^#[0-9a-f]{6}$/i.test(c.hex)||(c.image&&!image(c.image)))throw Error('Проверьте названия, HEX и фото цветов');}}
  }
}
async function catalogRoute(request,env){
  const reply=(d,s=200)=>json(d,s,request,env);
  if(!env.GITHUB_TOKEN)return reply({error:'GITHUB_TOKEN не настроен'},503);
  if(!['GET','PATCH'].includes(request.method))return reply({error:'Method not allowed'},405);
  if(request.method==='PATCH'&&!['https://gentflowers.com','https://www.gentflowers.com'].includes(request.headers.get('Origin')))return reply({error:'Origin not allowed'},403);
  const upstream=await catalogGit(env);
  if(!upstream.ok)return reply({error:`GitHub: HTTP ${upstream.status}. Проверьте токен и доступ к репозиторию.`},502);
  const file=await upstream.json();
  if(file.encoding!=='base64'||!file.sha||!file.content)return reply({error:'GitHub вернул неподдерживаемый файл'},502);
  const site=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));
  if(!Array.isArray(site.products))return reply({error:'В файле отсутствует каталог'},502);
  if(request.method==='GET')return reply({products:site.products,sha:file.sha});
  if(!(request.headers.get('Content-Type')||'').startsWith('application/json'))return reply({error:'Invalid content type'},415);
  const raw=await request.text(); if(raw.length>500000)return reply({error:'Слишком большой каталог'},413);
  let body;try{body=JSON.parse(raw);catalogValidate(body.products);}catch(e){return reply({error:e.message},400);}
  if(body.sha!==file.sha)return reply({error:'Каталог изменён в GitHub или Pages CMS. Скопируйте черновик и загрузите свежую версию.'},409);
  const bytes=new TextEncoder().encode(JSON.stringify({...site,products:body.products},null,2)+'\n');
  let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const saved=await catalogGit(env,'PUT',{message:'Update Gent Flowers catalog from admin',content:btoa(binary),sha:file.sha,branch:'main'});
  if(!saved.ok)return reply({error:`GitHub не подтвердил сохранение (HTTP ${saved.status}). Проверьте актуальную версию перед повтором.`},saved.status===409?409:502);
  const result=await saved.json();return reply({success:true,sha:result.content?.sha,commit:result.commit?.sha});
}


async function mediaRoute(request,env){
  const reply=(d,s=200)=>json(d,s,request,env);
  if(!env.GITHUB_TOKEN)return reply({error:'GITHUB_TOKEN не настроен'},503);
  const base='https://api.github.com/repos/zeritdet/fl-ow-eerr/contents/media';
  const headers={Authorization:`Bearer ${env.GITHUB_TOKEN}`,Accept:'application/vnd.github+json','User-Agent':'GentFlowers-CMS','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'};
  if(request.method==='GET'){
    const r=await fetch(base+'?ref=main',{headers});
    if(!r.ok)return reply({error:`Медиатека: GitHub HTTP ${r.status}`},502);
    const list=await r.json();
    if(!Array.isArray(list))return reply({error:'Некорректная медиатека'},502);
    return reply({files:list.filter(f=>f.type==='file'&&/\.(png|jpe?g|webp|avif|gif)$/i.test(f.name)).map(f=>({path:'/media/'+f.name}))});
  }
  if(request.method!=='POST')return reply({error:'Method not allowed'},405);
  if(!['https://gentflowers.com','https://www.gentflowers.com'].includes(request.headers.get('Origin')))return reply({error:'Origin not allowed'},403);
  if(!(request.headers.get('Content-Type')||'').startsWith('application/json'))return reply({error:'Invalid content type'},415);
  const reader=request.body?.getReader(); if(!reader)return reply({error:'Нет файла'},400);
  let size=0;const chunks=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2800000){await reader.cancel();return reply({error:'Файл слишком большой'},413);}chunks.push(value);}
  const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
  let content,b;try{content=JSON.parse(new TextDecoder().decode(bytes)).content;if(typeof content!=='string'||content.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(content))throw Error();b=atob(content);}catch{return reply({error:'Некорректное фото'},400);}
  if(b.length>2000000||b.length<16||b.slice(0,4)!=='RIFF'||b.slice(8,12)!=='WEBP'||!['VP8 ','VP8L','VP8X'].includes(b.slice(12,16)))return reply({error:'Требуется WebP до 2 МБ'},400);
  const riff=(b.charCodeAt(4)+b.charCodeAt(5)*256+b.charCodeAt(6)*65536+b.charCodeAt(7)*16777216);if(riff+8!==b.length)return reply({error:'Повреждённое фото'},400);
  const name='gf-'+crypto.randomUUID()+'.webp';
  const r=await fetch(base+'/'+name,{method:'PUT',headers,body:JSON.stringify({message:'Add Gent Flowers product photo',content,branch:'main'})});
  if(!r.ok)return reply({error:`Загрузка фото: GitHub HTTP ${r.status}`},502);
  return reply({success:true,path:'/media/'+name});
}


const expenseCategories=new Set(['flowers','packaging','materials','delivery','advertising','rent','salary','website','other']);
const directExpense=new Set(['flowers','packaging','materials']);
const productKey=p=>clean(p.product_key||p.name?.pl,120);
const availability=p=>p.availability||'available';
function findProduct(products,item){return products.find(p=>[clean(p.name?.pl,120),clean(p.name?.en,120)].includes(clean(item.name,120)));}
async function publishedProducts(env){const r=await fetch(env.SITE_JSON_URL,{cf:{cacheTtl:0,cacheEverything:false}});if(!r.ok)throw Error('Catalog unavailable');const d=await r.json();if(!Array.isArray(d.products))throw Error('Invalid catalog');return d.products;}
async function snapshotCost(env,items,products){const {results=[]}=await env.DB.prepare('SELECT * FROM product_costs').all();const map=new Map(results.map(r=>[JSON.stringify([r.product_key,r.flower_count]),r]));let total=0;for(const i of items){const p=findProduct(products,i);if(!p)return null;const r=map.get(JSON.stringify([productKey(p),Number(i.flowerCount||0)]));if(!r)return null;total+=(r.flowers_cost+r.packaging_cost+r.materials_cost)*i.quantity;}return Number.isSafeInteger(total)&&total>=0?total:null;}
const itemSignature=items=>JSON.stringify(items.map(i=>[i.name,Number(i.flowerCount||0),Number(i.quantity),i.celofan||'',i.bouquetColor||'']).map(JSON.stringify).sort());
const validCents=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000000;
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
async function financeRoute(request,env,url){
 const reply=(d,s=200)=>json(d,s,request,env), path=url.pathname;
 if(request.method==='GET'&&path==='/api/admin/finance'){
  const [c,e,o]=await env.DB.batch([env.DB.prepare('SELECT * FROM product_costs LIMIT 10001'),env.DB.prepare('SELECT * FROM expenses ORDER BY expense_date DESC,id DESC LIMIT 10001'),env.DB.prepare('SELECT * FROM order_costs LIMIT 5001')]);
  if(c.results.length>10000||e.results.length>10000||o.results.length>5000)return reply({error:'Превышен лимит финансового отчёта'},413);
  return reply({costs:c.results,expenses:e.results,orderCosts:o.results});
 }
 if(request.method==='GET')return reply({error:'Not found'},404);
 if(!(request.headers.get('Content-Type')||'').startsWith('application/json')&&request.method!=='DELETE')return reply({error:'Invalid content type'},415);
 const b=request.method==='DELETE'?{}:await request.json().catch(()=>({}));
 if(path==='/api/admin/finance/cost'&&request.method==='POST'){
  const key=clean(b.product_key,120),count=b.flower_count;
  if(!key||!Number.isInteger(count)||count<0||count>10000||![b.flowers_cost,b.packaging_cost,b.materials_cost].every(validCents))return reply({error:'Проверьте себестоимость'},400);
  await env.DB.prepare('INSERT INTO product_costs(product_key,flower_count,flowers_cost,packaging_cost,materials_cost) VALUES(?,?,?,?,?) ON CONFLICT(product_key,flower_count) DO UPDATE SET flowers_cost=excluded.flowers_cost,packaging_cost=excluded.packaging_cost,materials_cost=excluded.materials_cost,updated_at=CURRENT_TIMESTAMP').bind(key,count,b.flowers_cost,b.packaging_cost,b.materials_cost).run();return reply({success:true});
 }
 if(path==='/api/admin/finance/order-cost'&&request.method==='POST'){
  const id=clean(b.order_id,40);if(!validCents(b.total_cost))return reply({error:'Некорректная сумма'},400);
  const r=await env.DB.prepare('INSERT INTO order_costs(order_id,total_cost) SELECT id,? FROM orders WHERE id=? ON CONFLICT(order_id) DO UPDATE SET total_cost=excluded.total_cost,calculated_at=CURRENT_TIMESTAMP').bind(b.total_cost,id).run();return r.meta.changes?reply({success:true}):reply({error:'Заказ не найден'},404);
 }
 const m=path.match(/^\/api\/admin\/finance\/expenses(?:\/(\d+))?$/);
 if(m){const id=m[1]?Number(m[1]):null;
  if(request.method==='DELETE'&&id){const r=await env.DB.prepare('DELETE FROM expenses WHERE id=?').bind(id).run();return r.meta.changes?reply({success:true}):reply({error:'Расход не найден'},404);}
  if((request.method==='POST'&&!id)||(request.method==='PATCH'&&id)){
   if(!expenseCategories.has(b.category)||!validCents(b.amount)||b.amount===0||!validDay(b.expense_date))return reply({error:'Проверьте категорию, сумму и дату'},400);
   const args=[b.category,b.amount,b.expense_date,clean(b.description,500)];
   const r=id?await env.DB.prepare('UPDATE expenses SET category=?,amount=?,expense_date=?,description=? WHERE id=?').bind(...args,id).run():await env.DB.prepare('INSERT INTO expenses(category,amount,expense_date,description) VALUES(?,?,?,?)').bind(...args).run();return r.meta.changes?reply({success:true}):reply({error:'Расход не найден'},404);
  }
 }
 return reply({error:'Not found'},404);
}

async function adminRoute(request, env, url) {
  if (request.method === "POST" && url.pathname === "/api/admin/login") {
    if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || !env.ADMIN_SESSION_SECRET) return json({error:"Авторизация не настроена."},503,request,env);
    const body=await request.json().catch(()=>({}));
    if (!(await verifyTurnstile(body.turnstileToken, request, env))) return json({error:"Проверка безопасности не пройдена. Обновите проверку и попробуйте снова."},403,request,env);
    if (clean(body.username,100)!==env.ADMIN_USERNAME || clean(body.password,500)!==env.ADMIN_PASSWORD) return json({error:"Неверный логин или пароль."},401,request,env);
    return json({success:true},200,request,env,{"Set-Cookie":cookie(await makeSession(env))});
  }
  if (request.method === "POST" && url.pathname === "/api/admin/logout") return json({success:true},200,request,env,{"Set-Cookie":clearCookie});
  if (!(await validSession(request,env))) return authError(request,env);
  if (["POST","PATCH","DELETE"].includes(request.method) && (!request.headers.get("Origin") || !getAllowedOrigins(env).has(request.headers.get("Origin")))) return json({error:"Origin not allowed"},403,request,env);
  if (url.pathname.startsWith("/api/admin/finance")) return financeRoute(request,env,url);
  if (url.pathname === "/api/admin/media") return mediaRoute(request,env);
  if (url.pathname === "/api/admin/pages") return pagesRoute(request,env);
  if (url.pathname === "/api/admin/catalog") return catalogRoute(request,env);
  if (request.method === "GET" && url.pathname === "/api/admin/me") return json({success:true},200,request,env);
  if (request.method === "GET" && url.pathname === "/api/admin/reports") {
    const {results=[]}=await env.DB.prepare("SELECT id,customer_name,customer_phone,status,total,source,archived_at,created_at,ordered_at,items_json FROM orders ORDER BY created_at DESC,id DESC LIMIT 5001").all();
    if(results.length>5000) return json({error:"Отчёт превышает 5000 заказов. Требуется расширение отчётного API."},413,request,env);
    return json({orders:results.map(({items_json,...o})=>({...o,items:JSON.parse(items_json||"[]")}))},200,request,env);
  }
  if (request.method === "GET" && url.pathname === "/api/admin/backup") {
    const [ordersResult,historyResult,costResult,expenseResult,orderCostResult]=await env.DB.batch([
      env.DB.prepare("SELECT * FROM orders ORDER BY id LIMIT 5001"),
      env.DB.prepare("SELECT * FROM order_status_history ORDER BY id LIMIT 20001"),env.DB.prepare("SELECT * FROM product_costs LIMIT 10001"),env.DB.prepare("SELECT * FROM expenses LIMIT 10001"),env.DB.prepare("SELECT * FROM order_costs LIMIT 5001")
    ]);
    const orders=ordersResult.results||[], history=historyResult.results||[];
    if(orders.length>5000||history.length>20000||costResult.results.length>10000||expenseResult.results.length>10000||orderCostResult.results.length>5000) return json({error:"Копия превышает лимит экспорта. Используйте полный SQL-экспорт Cloudflare D1."},413,request,env);
    return json({success:true,format:"gent-flowers-orders-v2",product_costs:costResult.results,expenses:expenseResult.results,order_costs:orderCostResult.results,exported_at:new Date().toISOString(),orders,order_status_history:history},200,request,env);
  }
  if (request.method === "GET" && url.pathname === "/api/admin/orders") {
    const {results=[]}=await env.DB.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 500").all();
    return json({orders:results.map(o=>({...o,items:JSON.parse(o.items_json||"[]")}))},200,request,env);
  }
  const orderMatch=url.pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
  const archiveMatch=url.pathname.match(/^\/api\/admin\/orders\/([^/]+)\/archive$/);
  if(request.method==="PATCH" && archiveMatch){
    const id=decodeURIComponent(archiveMatch[1]), body=await request.json().catch(()=>({}));
    if(typeof body.archived!=="boolean") return json({error:"Недопустимое действие."},400,request,env);
    const r=await env.DB.prepare("UPDATE orders SET archived_at=CASE WHEN ?=1 THEN COALESCE(archived_at,CURRENT_TIMESTAMP) ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(body.archived?1:0,id).run();
    return r.meta.changes?json({success:true},200,request,env):json({error:"Заказ не найден."},404,request,env);
  }
  if(request.method==="DELETE" && orderMatch){
    const id=decodeURIComponent(orderMatch[1]);
    const result=await env.DB.batch([
      env.DB.prepare("DELETE FROM order_costs WHERE order_id=?").bind(id),
      env.DB.prepare("DELETE FROM order_status_history WHERE order_id=?").bind(id),
      env.DB.prepare("DELETE FROM orders WHERE id=?").bind(id)
    ]);
    return result[2].meta.changes ? json({success:true,deletedId:id},200,request,env) : json({error:"Заказ не найден."},404,request,env);
  }
  if((request.method==="POST" && url.pathname==="/api/admin/orders")||(request.method==="PATCH" && orderMatch)){
    const body=await request.json().catch(()=>({})); let v;
    try { v=manualFields(body); } catch(e){return json({error:e.message},400,request,env);}
    const fields=[v.name,v.phone,v.address,v.date,v.time,v.notes,v.language,JSON.stringify(v.items),v.total,v.source];
    if(orderMatch){
      const id=decodeURIComponent(orderMatch[1]);
      const previous=await env.DB.prepare("SELECT items_json,updated_at FROM orders WHERE id=? AND archived_at IS NULL").bind(id).first();
      if(!previous||previous.updated_at!==clean(body.expectedUpdatedAt,60))return json({error:"Заказ изменён. Обновите список."},409,request,env);
      const changed=itemSignature(JSON.parse(previous.items_json||'[]'))!==itemSignature(v.items);
      const update=env.DB.prepare("UPDATE orders SET customer_name=?,customer_phone=?,customer_address=?,delivery_date=?,delivery_time=?,notes=?,language=?,items_json=?,total=?,source=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND updated_at=? AND archived_at IS NULL").bind(...fields,id,clean(body.expectedUpdatedAt,60));
      const results=await env.DB.batch([...(changed?[env.DB.prepare('DELETE FROM order_costs WHERE order_id=? AND EXISTS(SELECT 1 FROM orders WHERE id=? AND updated_at=? AND archived_at IS NULL)').bind(id,id,previous.updated_at)]:[]),update]);const r=results[results.length-1];
      return r.meta.changes?json({success:true,id},200,request,env):json({error:"Заказ изменён, архивирован или не найден. Обновите список."},409,request,env);
    }
    const id="GF-"+crypto.randomUUID().replace(/-/g,"").slice(0,16).toUpperCase();
    const orderedAt=new Intl.DateTimeFormat("pl-PL",{timeZone:"Europe/Warsaw",dateStyle:"short",timeStyle:"short"}).format(new Date());
    let cost=null;try{cost=await snapshotCost(env,v.items,await publishedProducts(env));}catch(e){console.error('Manual cost snapshot unavailable',e.message);}
    await env.DB.batch([env.DB.prepare("INSERT INTO orders (customer_name,customer_phone,customer_address,delivery_date,delivery_time,notes,language,items_json,total,source,id,status,ordered_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...fields,id,"NEW",orderedAt),env.DB.prepare("INSERT INTO order_status_history(order_id,old_status,new_status) VALUES(?,?,?)").bind(id,null,"NEW"),...(cost===null?[]:[env.DB.prepare('INSERT INTO order_costs(order_id,total_cost) VALUES(?,?)').bind(id,cost)])]);
    const notified=await notifyManual(env,id,v);
    return json({success:true,id,notificationPending:!notified},200,request,env);
  }
  const match=url.pathname.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
  if (request.method === "PATCH" && match) {
    const id=decodeURIComponent(match[1]); const body=await request.json().catch(()=>({})); const status=clean(body.status,30);
    if(!STATUSES.has(status)) return json({error:"Недопустимый статус."},400,request,env);
    const order=await env.DB.prepare("SELECT status FROM orders WHERE id=?").bind(id).first();
    if(!order) return json({error:"Заказ не найден."},404,request,env);
    if(order.status!==status){ await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,id),
      env.DB.prepare("INSERT INTO order_status_history(order_id,old_status,new_status) VALUES(?,?,?)").bind(id,order.status,status)
    ]); }
    return json({success:true,status},200,request,env);
  }
  const history=url.pathname.match(/^\/api\/admin\/orders\/([^/]+)\/history$/);
  if(request.method === "GET" && history){ const id=decodeURIComponent(history[1]); const {results=[]}=await env.DB.prepare("SELECT old_status,new_status,changed_at FROM order_status_history WHERE order_id=? ORDER BY changed_at DESC,id DESC").bind(id).all(); return json({history:results},200,request,env); }
  return json({error:"Not found"},404,request,env);
}
// CRM API: separate server-to-server authorization.
async function crmRoute(request, env, url) {
  const secret = env.CRM_SYNC_SECRET;
  if (!secret || secret.length < 32) return json({success:false,error:"CRM not configured"},503,request,env);
  const auth = request.headers.get("Authorization") || "";
  const enc = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(auth)));
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(`Bearer ${secret}`)));
  let diff = 0; for(let i=0;i<a.length;i++) diff |= a[i]^b[i];
  if(diff) return json({success:false,error:"Unauthorized"},401,request,env);
  if(request.method === "GET" && url.pathname === "/api/crm/orders") {
    const cursor = url.searchParams.get("cursor") || "";
    const {results=[]} = await env.DB.prepare("SELECT * FROM orders WHERE id > ? ORDER BY id LIMIT 100").bind(cursor).all();
    return json({success:true,orders:results.map(o=>({...o,items:JSON.parse(o.items_json||"[]")})),nextCursor:results.length===100?results[99].id:null},200,request,env);
  }
  const match = url.pathname.match(/^\/api\/crm\/orders\/([^/]+)\/status$/);
  if(request.method === "PATCH" && match) {
    const id = decodeURIComponent(match[1]);
    const body = await request.json().catch(()=>({}));
    const status = clean(body.status,30), expected = clean(body.expectedStatus,30);
    if(!STATUSES.has(status)||!STATUSES.has(expected)) return json({success:false,error:"Invalid status"},400,request,env);
    const order = await env.DB.prepare("SELECT status FROM orders WHERE id=?").bind(id).first();
    if(!order) return json({success:false,error:"Order not found"},404,request,env);
    if(order.status===status) return json({success:true,id,status},200,request,env);
    if(order.status!==expected) return json({success:false,error:"Status conflict"},409,request,env);
    const result = await env.DB.batch([
      env.DB.prepare("INSERT INTO order_status_history(order_id,old_status,new_status) SELECT id,status,? FROM orders WHERE id=? AND status=?").bind(status,id,expected),
      env.DB.prepare("UPDATE orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status=?").bind(status,id,expected)
    ]);
    if(!result[1].meta.changes) return json({success:false,error:"Status conflict"},409,request,env);
    return json({success:true,id,status},200,request,env);
  }
  return json({success:false,error:"Not found"},404,request,env);
}

export default {
 async fetch(request,env){
  const url=new URL(request.url);
   if(url.pathname.startsWith("/api/crm/")) {
     try { return await crmRoute(request,env,url); }
     catch(error) { console.error("CRM API failed",error?.message); return json({success:false,error:"CRM API error"},500,request,env); }
   }
  if(request.method==="OPTIONS"){const origin=request.headers.get("Origin"); if(origin&&!getAllowedOrigins(env).has(origin)) return new Response(null,{status:403,headers:corsHeaders(request,env)}); return new Response(null,{status:204,headers:corsHeaders(request,env)});}
  const origin=request.headers.get("Origin"); if(origin&&!getAllowedOrigins(env).has(origin)) return json({success:false,error:"Origin not allowed"},403,request,env);
  if (request.method === "GET" && url.pathname === "/api/track") {
    try {
      const orderId = clean(url.searchParams.get("orderId"), 40).toUpperCase();
      const phone = clean(url.searchParams.get("phone"), 30).replace(/[^0-9]/g, "");
      if (!/^GF-[A-Z0-9]+$/.test(orderId) || phone.length < 6) {
        return json({ success:false, error:"Podaj poprawny numer zamówienia i telefon." },400,request,env);
      }
      const order = await env.DB.prepare(
        "SELECT id, customer_phone, status, ordered_at, delivery_date, delivery_time FROM orders WHERE id=?"
      ).bind(orderId).first();
      const storedPhone = String(order?.customer_phone || "").replace(/[^0-9]/g, "");
      if (!order || storedPhone !== phone) {
        return json({ success:false, error:"Nie znaleziono zamówienia. Sprawdź numer i telefon." },404,request,env);
      }
      const { results=[] } = await env.DB.prepare(
        "SELECT new_status, changed_at FROM order_status_history WHERE order_id=? ORDER BY changed_at ASC, id ASC"
      ).bind(orderId).all();
      return json({ success:true, order:{
        id:order.id, status:order.status, orderedAt:order.ordered_at,
        deliveryDate:order.delivery_date, deliveryTime:order.delivery_time,
        history:results
      }},200,request,env);
    } catch(error) {
      console.error("Order tracking failed:",error?.message||error);
      return json({success:false,error:"Nie udało się pobrać statusu zamówienia."},500,request,env);
    }
  }
  if(url.pathname.startsWith("/api/admin/")) { try{return await adminRoute(request,env,url);}catch(e){console.error("Admin API failed",e?.message||e);return json({error:"Ошибка административного API."},500,request,env);} }
  if(url.pathname!=="/api/orders"||request.method!=="POST") return json({success:false,error:"Not found"},404,request,env);
  if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID||!env.SITE_JSON_URL||!env.DB) return json({success:false,error:"Order service is not configured."},503,request,env);
  try{
   const body=await request.json();
   if (!(await verifyTurnstile(body.turnstileToken, request, env))) return json({success:false,error:"Проверка безопасности не пройдена. Обновите проверку и попробуйте снова."},403,request,env);
   const c=body.customer||{};
   const name=clean(c.name,100),phone=clean(c.phone,30),address=clean(c.address,200),deliveryDate=clean(c.deliveryDate,10),deliveryTime=clean(c.deliveryTime,30),notes=clean(c.notes,500);
   if(name.length<2||phone.length<6||address.length<5||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(deliveryDate)||!["09:00–12:00","12:00–15:00","15:00–18:00","18:00–21:00"].includes(deliveryTime)) return json({success:false,error:"Please complete all required delivery fields."},400,request,env);
   if(!Array.isArray(body.items)||body.items.length<1||body.items.length>30) return json({success:false,error:"The basket is empty or invalid."},400,request,env);
   const catalog={products:await publishedProducts(env)}; const language=body.language==="en"?"en":"pl"; const verifiedItems=[];
   for(const item of body.items){const submittedName=clean(item.name,120),quantity=Number(item.quantity);const product=(catalog.products||[]).find(p=>clean(p.name?.pl,120)===submittedName||clean(p.name?.en,120)===submittedName);if(!product||!Number.isInteger(quantity)||quantity<1||quantity>50)return json({success:false,error:"One or more basket items could not be verified."},400,request,env);if(availability(product)!=="available")return json({success:false,error:body.language==="en"?"A bouquet is no longer available. Please remove it from your cart.":"Bukiet jest niedostępny. Usuń go z koszyka."},409,request,env);const requestedFlowerCount=Number(item.flowerCount||0);let price=Number(product.price);let flowerCount=0;if(requestedFlowerCount){const variants=Array.isArray(product.quantity_variants)?product.quantity_variants:[];const selected=variants.find(v=>Number(v.count)===requestedFlowerCount);if(!selected)return json({success:false,error:"Invalid flower quantity option."},400,request,env);price=Number(selected.price);flowerCount=requestedFlowerCount;}if(!Number.isFinite(price)||price<=0)throw new Error("Invalid catalog price");const wrapNames = new Set(["Transparentny","Biały","Czarny","Różowy","Czerwony","Kremowy","Jasnoróżowy","Bez celofanu"]);
     const celofan = clean(item.celofan || "Transparentny",40);
     if (!wrapNames.has(celofan)) return json({success:false,error:"Invalid wrapping option."},400,request,env);
     const submittedColor = clean(item.bouquetColor || "", 60);
     const submittedHex = clean(item.bouquetColorHex || "", 10);
     let bouquetColor = "";
     if (submittedColor) {
       const palette = Array.isArray(product.palette) ? product.palette : [];
       const match = palette.find(c => clean(c.name?.[language] || c.name?.pl || c.name?.en, 60) === submittedColor && clean(c.hex || "", 10).toLowerCase() === submittedHex.toLowerCase());
       if (!match) return json({success:false,error:"Invalid bouquet color."},400,request,env);
       bouquetColor = clean(match.name?.[language] || match.name?.pl || match.name?.en,60);
     }
     verifiedItems.push({name:clean(product.name?.[language]||product.name?.pl||product.name?.en,120),quantity,price,flowerCount,celofan,bouquetColor});}
   const total=verifiedItems.reduce((s,i)=>s+i.price*i.quantity,0); if(!Number.isFinite(total)||total<=0)throw new Error("Invalid order total");
   const orderId=`GF-${Date.now().toString(36).toUpperCase()}`; const now=new Date(); const orderedAt=new Intl.DateTimeFormat("pl-PL",{timeZone:"Europe/Warsaw",dateStyle:"short",timeStyle:"short"}).format(now);
   // Persist before notification: a Telegram outage must not erase a customer's order.
    let cost=null;try{cost=await snapshotCost(env,verifiedItems,catalog.products);}catch(e){console.error('Cost snapshot unavailable',e.message);}
    await env.DB.batch([env.DB.prepare("INSERT INTO orders (id,customer_name,customer_phone,customer_address,delivery_date,delivery_time,notes,language,items_json,total,status,ordered_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(orderId,name,phone,address,deliveryDate,deliveryTime,notes,language,JSON.stringify(verifiedItems),total,"NEW",orderedAt),env.DB.prepare("INSERT INTO order_status_history(order_id,old_status,new_status) VALUES(?,?,?)").bind(orderId,null,"NEW"),...(cost===null?[]:[env.DB.prepare('INSERT INTO order_costs(order_id,total_cost) VALUES(?,?)').bind(orderId,cost)])]);
   const itemLines=verifiedItems.map(i=>`• ${esc(i.name)} — ${i.quantity} × ${i.price} zł = ${i.quantity*i.price} zł\n  <b>Liczba kwiatów:</b> ${i.flowerCount || "Domyślna"}\ <b>Kolor bukietu:</b> ${esc(i.bouquetColor || "Domyślny")}\n  <b>Celofan:</b> ${esc(i.celofan)}`).join("\n");
   const message=["🌸 <b>NOWE ZAMÓWIENIE — GENT FLOWERS</b>",`<b>Numer:</b> ${esc(orderId)}`,`<b>Data i godzina zamówienia:</b> ${esc(orderedAt)}`,"","<b>BUKIETY:</b>",itemLines,"",`<b>RAZEM: ${total} zł</b>`,"","<b>DOSTAWA:</b>",`<b>Imię i nazwisko:</b> ${esc(name)}`,`<b>Telefon:</b> ${esc(phone)}`,`<b>Adres:</b> ${esc(address)}`,`<b>Data:</b> ${esc(deliveryDate)}`,`<b>Godzina:</b> ${esc(deliveryTime)}`,notes?`<b>Uwagi:</b> ${esc(notes)}`:""].filter(Boolean).join("\n");
   const tg=await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:env.TELEGRAM_CHAT_ID,text:message,parse_mode:"HTML"})}); const result=await tg.json();
   if(!tg.ok||!result.ok){console.error("Telegram notification failed for saved order",orderId);return json({success:true,orderId,notificationPending:true},200,request,env);}
   return json({success:true,orderId},200,request,env);
  }catch(error){console.error("Order processing failed:",error?.message||error);return json({success:false,error:"The order could not be sent. Please try again."},502,request,env);}
 }
};

// BEGIN PAGE EDITOR BUNDLE
/* Shared by the page editor, storefront and Worker. Paths are deliberately explicit. */
(() => {
  const field = (path, label, type = 'text') => ({path, label, type});
  const pair = (path, label) => field(path, label, 'pair');
  const image = (path, label = 'Фотография') => field(path, label, 'image');
  const group = (title, fields) => ({title, fields});
  const pages = [
    {id:'home', title:'Главная', url:'./index.html', groups:[
      group('Первый экран', [pair('texts.heroTitle','Заголовок'), pair('texts.heroText','Описание'), pair('texts.heroNote','Подпись под фотографией'), field('hero.eyebrow','Надпись над заголовком'), image('hero.image'), pair('hero.image_alt','Описание фотографии'), pair('hero_button.label','Текст кнопки'), field('hero_button.url','Куда ведёт кнопка','url')]),
      group('Коллекции', [pair('texts.findOccasion','Надпись над заголовком'), pair('texts.collectionsTitle','Заголовок'), pair('texts.collectionIntro','Описание')])
    ]},
    {id:'shop', title:'Каталог', url:'./shop.html', groups:[group('Заголовок каталога', [pair('texts.pickedForYou','Надпись над заголовком'), pair('texts.favoriteBouquets','Заголовок'), pair('texts.freshDaily','Подпись')])]},
    {id:'about', title:'О нас', url:'./about.html', groups:[group('История студии', [pair('texts.ourStudio','Надпись над заголовком'), pair('texts.storyTitle','Заголовок'), pair('texts.storyText','Текст о студии'), image('story.image'), pair('story.alt','Описание фотографии'), pair('texts.meetGent','Текст ссылки'), field('story.button_url','Куда ведёт ссылка','url')])]},
    {id:'delivery', title:'Доставка и оплата', url:'./delivery.html', groups:[group('Условия доставки', [pair('pages.delivery.eyebrow','Надпись над заголовком'), pair('pages.delivery.title','Заголовок'), pair('pages.delivery.body','Условия доставки'), pair('pages.delivery.secondary','Условия оплаты'), pair('pages.delivery.button_label','Текст кнопки'), field('pages.delivery.button_url','Куда ведёт кнопка','url')])]},
    {id:'contacts', title:'Контакты', url:'./contacts.html', groups:[group('Связаться с нами', [pair('pages.contacts.eyebrow','Надпись над заголовком'), pair('pages.contacts.title','Заголовок'), pair('pages.contacts.body','Описание'), field('pages.contacts.email','Электронная почта','email'), pair('pages.contacts.link_label','Текст ссылки на почту'), field('pages.contacts.telegram','Ссылка Telegram','url'), pair('pages.contacts.telegram_label','Текст ссылки Telegram')])]},
    {id:'shared', title:'Общие элементы', url:'./index.html', groups:[group('На всех страницах магазина', [pair('texts.delivery','Сообщение в верхней полосе'), pair('texts.contact','Текст ссылки для связи'), pair('texts.footerLine','Подпись внизу сайта'), pair('texts.hours','Время работы')])]}
  ];
  pages.push(...[{"id": "terms", "title": "Правила магазина", "url": "./regulamin.html", "groups": [{"title": "Содержимое документа (польский)", "fields": [{"path": "pages.terms.copy0", "label": "Текст 1: Gent Flowers · Wrocław", "type": "text", "default": "Gent Flowers · Wrocław", "selector": ".legal-page p", "index": 0}, {"path": "pages.terms.copy1", "label": "Заголовок 2: Regulamin sklepu internetowego", "type": "text", "default": "Regulamin sklepu internetowego", "selector": ".legal-page h1", "index": 0}, {"path": "pages.terms.copy2", "label": "Текст 3: Data obowiązywania: 7 grudnia 2026 r.", "type": "text", "default": "Data obowiązywania: 7 grudnia 2026 r.", "selector": ".legal-page p", "index": 1}, {"path": "pages.terms.copy3", "label": "Заголовок 4: 01 Postanowienia ogólne", "type": "text", "default": "01 Postanowienia ogólne", "selector": ".legal-page h2", "index": 0}, {"path": "pages.terms.copy4", "label": "Текст 5: Regulamin określa zasady korzystania ze sklepu internetowego Gent", "type": "text", "default": "Regulamin określa zasady korzystania ze sklepu internetowego Gent Flowers, składania i realizacji zamówień, płatności, dostawy oraz składania reklamacji. Sklep oferuje bukiety, kwiaty cięte i kompozycje florystyczne.", "selector": ".legal-page p", "index": 2}, {"path": "pages.terms.copy5", "label": "Текст 6: Sprzedawcą jest Vladyslav Turchyn, prowadzący działalność niereje", "type": "text", "default": "Sprzedawcą jest Vladyslav Turchyn, prowadzący działalność nierejestrowaną zgodnie z art. 5 ustawy z dnia 6 marca 2018 r. – Prawo przedsiębiorców. Sprzedawca nie posiada wpisu do CEIDG w zakresie tej działalności.", "selector": ".legal-page p", "index": 3}, {"path": "pages.terms.copy6", "label": "Текст 7: Ceny podawane są w złotych polskich (PLN). Regulamin udostępniany", "type": "text", "default": "Ceny podawane są w złotych polskich (PLN). Regulamin udostępniany jest na stronie w sposób umożliwiający jego zapisanie i odtworzenie.", "selector": ".legal-page p", "index": 4}, {"path": "pages.terms.copy7", "label": "Заголовок 8: 02 Produkty i ich charakterystyka", "type": "text", "default": "02 Produkty i ich charakterystyka", "selector": ".legal-page h2", "index": 1}, {"path": "pages.terms.copy8", "label": "Текст 9: Gent Flowers oferuje świeże kwiaty cięte, bukiety i ręcznie przyg", "type": "text", "default": "Gent Flowers oferuje świeże kwiaty cięte, bukiety i ręcznie przygotowywane kompozycje. Produkty przygotowujemy zgodnie z opisem i specyfikacją zamieszczoną w sklepie. Ze względu na naturalny charakter kwiatów poszczególne egzemplarze mogą różnić się odcieniem, stopniem rozwinięcia i ułożeniem. Istotne zmiany składu, kolorystyki lub liczby kwiatów uzgadniamy wcześniej z Klientem. Opis produktu i potwierdzona specyfikacja zamówienia określają jego uzgodnione cechy.", "selector": ".legal-page p", "index": 5}, {"path": "pages.terms.copy9", "label": "Заголовок 10: 03 Składanie zamówień", "type": "text", "default": "03 Składanie zamówień", "selector": ".legal-page h2", "index": 2}, {"path": "pages.terms.copy10", "label": "Текст 11: Zamówienie można złożyć, wybierając produkty w sklepie, dodając j", "type": "text", "default": "Zamówienie można złożyć, wybierając produkty w sklepie, dodając je do koszyka i wypełniając formularz zamówienia. Formularz wymaga podania danych potrzebnych do dostawy, w tym imienia i nazwiska, numeru telefonu, adresu, preferowanej daty i przedziału godzinowego. Zamówienie wysyła się przyciskiem „Wyślij zamówienie”.", "selector": ".legal-page p", "index": 6}, {"path": "pages.terms.copy11", "label": "Текст 12: Po wysłaniu formularza zamówienie trafia do Sprzedawcy. Potwierdz", "type": "text", "default": "Po wysłaniu formularza zamówienie trafia do Sprzedawcy. Potwierdzenie przyjęcia i realizacji przekazujemy Klientowi po weryfikacji zamówienia. Dostawa następnego dnia jest standardowo dostępna dla zamówień złożonych do godziny 21:00 dnia poprzedniego, z zastrzeżeniem dostępności produktów i terminów. Późniejsze zamówienia mogą wymagać uzgodnienia innego terminu. W razie braku dostępności kwiatów kontaktujemy się z Klientem; zmiana zamówienia wymaga jego akceptacji.", "selector": ".legal-page p", "index": 7}, {"path": "pages.terms.copy12", "label": "Заголовок 13: 04 Ceny i metody płatności", "type": "text", "default": "04 Ceny i metody płatności", "selector": ".legal-page h2", "index": 3}, {"path": "pages.terms.copy13", "label": "Текст 14: Ceny podane są w złotych polskich. Jedyną akceptowaną formą płatn", "type": "text", "default": "Ceny podane są w złotych polskich. Jedyną akceptowaną formą płatności jest gotówka (PLN), płatna przy dostawie. Sklep nie obsługuje płatności BLIK, kartą, przelewem ani płatności internetowych. Klient nie dokonuje przedpłaty. Ewentualny koszt dostawy podajemy przed ostatecznym złożeniem zamówienia. Dowód zakupu udostępniamy zgodnie z obowiązującymi przepisami.", "selector": ".legal-page p", "index": 8}, {"path": "pages.terms.copy14", "label": "Заголовок 15: 05 Dostawa i odbiór zamówienia", "type": "text", "default": "05 Dostawa i odbiór zamówienia", "selector": ".legal-page h2", "index": 4}, {"path": "pages.terms.copy15", "label": "Текст 16: Dostawy realizujemy na terenie Wrocławia, w obszarze wskazanym w ", "type": "text", "default": "Dostawy realizujemy na terenie Wrocławia, w obszarze wskazanym w sklepie. Termin i przedział godzinowy wybiera Klient podczas składania zamówienia, a ich dostępność potwierdzamy przy realizacji. Sklep nie oferuje odbioru osobistego. Prosimy o podanie prawidłowych danych kontaktowych i adresowych. W przypadku utrudnień skontaktujemy się z Klientem, aby ustalić dalszy sposób realizacji. Po zawarciu umowy koszt dostawy nie zostanie zwiększony bez zgody Klienta.", "selector": ".legal-page p", "index": 9}, {"path": "pages.terms.copy16", "label": "Заголовок 17: 06 Anulowanie zamówień", "type": "text", "default": "06 Anulowanie zamówień", "selector": ".legal-page h2", "index": 5}, {"path": "pages.terms.copy17", "label": "Текст 18: Prośbę o anulowanie zamówienia można zgłosić e-mailem lub telefon", "type": "text", "default": "Prośbę o anulowanie zamówienia można zgłosić e-mailem lub telefonicznie. Jeżeli przygotowanie bukietu jeszcze się nie rozpoczęło, co do zasady umożliwiamy bezpłatne anulowanie. Po rozpoczęciu przygotowania możliwość anulowania ustalamy indywidualnie, z uwzględnieniem charakteru produktu i praw Klienta. Zasady te nie ograniczają bezwzględnie obowiązujących praw Konsumenta.", "selector": ".legal-page p", "index": 10}, {"path": "pages.terms.copy18", "label": "Заголовок 19: 07 Prawo odstąpienia od umowy", "type": "text", "default": "07 Prawo odstąpienia od umowy", "selector": ".legal-page h2", "index": 6}, {"path": "pages.terms.copy19", "label": "Текст 20: Konsument zawierający umowę na odległość ma zasadniczo prawo odst", "type": "text", "default": "Konsument zawierający umowę na odległość ma zasadniczo prawo odstąpić od niej w terminie 14 dni, z wyjątkami określonymi w przepisach prawa. Zgodnie z art. 38 ust. 1 pkt 4 ustawy o prawach konsumenta prawo odstąpienia nie przysługuje w przypadku towarów szybko psujących się lub mających krótki termin przydatności do użycia. Wyjątek ten może dotyczyć świeżych kwiatów ciętych, bukietów i kompozycji. Dla produktów przygotowanych według indywidualnej specyfikacji może mieć zastosowanie także wyjątek dotyczący towarów wykonanych według specyfikacji Konsumenta. Wyłączenie prawa odstąpienia nie pozbawia Konsumenta prawa do reklamacji produktu niezgodnego z umową.", "selector": ".legal-page p", "index": 11}, {"path": "pages.terms.copy20", "label": "Заголовок 21: 08 Reklamacje", "type": "text", "default": "08 Reklamacje", "selector": ".legal-page h2", "index": 7}, {"path": "pages.terms.copy21", "label": "Текст 22: Sprzedawca odpowiada wobec Konsumenta za zgodność produktu z umow", "type": "text", "default": "Sprzedawca odpowiada wobec Konsumenta za zgodność produktu z umową na zasadach określonych w obowiązujących przepisach. Reklamację można złożyć na adres gentflowerss@gmail.com lub telefonicznie pod numerem +48 501 345 499.", "selector": ".legal-page p", "index": 12}, {"path": "pages.terms.copy22", "label": "Текст 23: W zgłoszeniu warto podać numer zamówienia, opisać problem, datę o", "type": "text", "default": "W zgłoszeniu warto podać numer zamówienia, opisać problem, datę otrzymania produktu i dane kontaktowe. Zdjęcia mogą ułatwić rozpatrzenie reklamacji, ale ich brak sam w sobie nie stanowi podstawy do odmowy jej przyjęcia. Przy kwiatach ciętych zalecamy zgłosić zauważony problem niezwłocznie. Na reklamację Konsumenta odpowiadamy w terminie 14 dni od jej otrzymania. W przypadku niezgodności Konsumentowi przysługują uprawnienia przewidziane prawem, w tym wymiana, obniżenie ceny lub odstąpienie od umowy na warunkach określonych przepisami.", "selector": ".legal-page p", "index": 13}, {"path": "pages.terms.copy23", "label": "Заголовок 24: 09 Zasady korzystania ze sklepu", "type": "text", "default": "09 Zasady korzystania ze sklepu", "selector": ".legal-page h2", "index": 8}, {"path": "pages.terms.copy24", "label": "Текст 25: Korzystanie ze sklepu wymaga urządzenia z dostępem do Internetu i", "type": "text", "default": "Korzystanie ze sklepu wymaga urządzenia z dostępem do Internetu i aktualnej przeglądarki. Klient powinien podawać prawdziwe dane potrzebne do realizacji zamówienia. Zabronione jest przekazywanie przez stronę treści bezprawnych. Sprzedawca nieodpłatnie udostępnia zawartość strony i formularz zamówienia. Problemy z działaniem strony można zgłaszać na adres e-mail Sprzedawcy. Korzystanie ze strony można zakończyć w dowolnym momencie, z zastrzeżeniem obowiązków wynikających z zawartych umów.", "selector": ".legal-page p", "index": 14}, {"path": "pages.terms.copy25", "label": "Заголовок 26: 10 Ochrona danych osobowych", "type": "text", "default": "10 Ochrona danych osobowych", "selector": ".legal-page h2", "index": 9}, {"path": "pages.terms.copy26", "label": "Текст 27: Administratorem danych osobowych Klientów jest Vladyslav Turchyn,", "type": "text", "default": "Administratorem danych osobowych Klientów jest Vladyslav Turchyn, prowadzący sprzedaż pod marką Gent Flowers. Dane przetwarzane są w celu przyjęcia i realizacji zamówienia, kontaktu z Klientem, obsługi reklamacji oraz wykonania obowiązków prawnych. Podstawą przetwarzania są przesłanki określone w art. 6 ust. 1 RODO, w szczególności niezbędność wykonania umowy i realizacji obowiązków prawnych. Dane mogą być przekazywane podmiotom wspierającym obsługę sklepu w zakresie niezbędnym do realizacji tych celów i zgodnie z prawem. Szczegółowe informacje o danych, prawach osób i plikach cookies znajdują się w Polityce prywatności. Dane nie będą wykorzystywane do komunikacji marketingowej wymagającej zgody bez uzyskania odpowiedniej zgody.", "selector": ".legal-page p", "index": 15}, {"path": "pages.terms.copy27", "label": "Заголовок 28: 11 Postanowienia końcowe", "type": "text", "default": "11 Postanowienia końcowe", "selector": ".legal-page h2", "index": 10}, {"path": "pages.terms.copy28", "label": "Текст 29: Regulamin obowiązuje od dnia wskazanego na początku dokumentu. Do", "type": "text", "default": "Regulamin obowiązuje od dnia wskazanego na początku dokumentu. Do umów zawieranych za pośrednictwem sklepu stosuje się prawo polskie, z poszanowaniem bezwzględnie obowiązujących przepisów chroniących Konsumenta. Zmiany Regulaminu z ważnych przyczyn prawnych, technicznych lub organizacyjnych nie naruszają praw Klientów wynikających z umów zawartych przed ich wejściem w życie.", "selector": ".legal-page p", "index": 16}, {"path": "pages.terms.copy29", "label": "Текст 30: W sprawach nieuregulowanych stosuje się właściwe przepisy prawa p", "type": "text", "default": "W sprawach nieuregulowanych stosuje się właściwe przepisy prawa polskiego, w szczególności Kodeksu cywilnego, ustawy o prawach konsumenta i ustawy o świadczeniu usług drogą elektroniczną. Konsument może skorzystać z pozasądowych sposobów rozwiązywania sporów, w tym z pomocy miejskiego lub powiatowego rzecznika konsumentów.", "selector": ".legal-page p", "index": 17}]}]}, {"id": "privacy", "title": "Политика конфиденциальности", "url": "./polityka-prywatnosci.html", "groups": [{"title": "Содержимое документа (польский)", "fields": [{"path": "pages.privacy.copy0", "label": "Текст 1: Gent Flowers / Polityka prywatności", "type": "text", "default": "Gent Flowers / Polityka prywatności", "selector": ".legal-page p", "index": 0}, {"path": "pages.privacy.copy1", "label": "Заголовок 2: POLITYKA PRYWATNOŚCI — GENT FLOWERS", "type": "text", "default": "POLITYKA PRYWATNOŚCI — GENT FLOWERS", "selector": ".legal-page h1", "index": 0}, {"path": "pages.privacy.copy2", "label": "Текст 3: Data ostatniej aktualizacji: 14.11.2026 r.", "type": "text", "default": "Data ostatniej aktualizacji: 14.11.2026 r.", "selector": ".legal-page p", "index": 1}, {"path": "pages.privacy.copy3", "label": "Заголовок 4: §1. Informacje ogólne", "type": "text", "default": "§1. Informacje ogólne", "selector": ".legal-page h2", "index": 0}, {"path": "pages.privacy.copy4", "label": "Текст 5: Niniejsza Polityka Prywatności określa zasady przetwarzania danyc", "type": "text", "default": "Niniejsza Polityka Prywatności określa zasady przetwarzania danych osobowych użytkowników strony internetowej Gent Flowers, prowadzącej sprzedaż kwiatów i bukietów z dostawą na terenie Wrocławia.", "selector": ".legal-page p", "index": 2}, {"path": "pages.privacy.copy5", "label": "Текст 6: Szanujemy prywatność naszych klientów i dokładamy starań, aby ich", "type": "text", "default": "Szanujemy prywatność naszych klientów i dokładamy starań, aby ich dane osobowe były przetwarzane w sposób bezpieczny, przejrzysty i zgodny z obowiązującymi przepisami prawa, w szczególności z Rozporządzeniem Parlamentu Europejskiego i Rady (UE) 2016/679 (RODO).", "selector": ".legal-page p", "index": 3}, {"path": "pages.privacy.copy6", "label": "Текст 7: Korzystanie ze strony oraz składanie zamówień może wiązać się z p", "type": "text", "default": "Korzystanie ze strony oraz składanie zamówień może wiązać się z przetwarzaniem danych osobowych niezbędnych do realizacji zamówienia i kontaktu z klientem.", "selector": ".legal-page p", "index": 4}, {"path": "pages.privacy.copy7", "label": "Заголовок 8: §2. Administrator danych osobowych", "type": "text", "default": "§2. Administrator danych osobowych", "selector": ".legal-page h2", "index": 1}, {"path": "pages.privacy.copy8", "label": "Текст 9: Administratorem danych osobowych jest:", "type": "text", "default": "Administratorem danych osobowych jest:", "selector": ".legal-page p", "index": 5}, {"path": "pages.privacy.copy9", "label": "Текст 10: Vladyslav Turchyn", "type": "text", "default": "Vladyslav Turchyn", "selector": ".legal-page p", "index": 6}, {"path": "pages.privacy.copy10", "label": "Текст 11: Adres do kontaktu: gentflowerss@gmail.com", "type": "text", "default": "Adres do kontaktu: gentflowerss@gmail.com", "selector": ".legal-page p", "index": 7}, {"path": "pages.privacy.copy11", "label": "Текст 12: Adres e-mail: gentflowerss@gmail.com", "type": "text", "default": "Adres e-mail: gentflowerss@gmail.com", "selector": ".legal-page p", "index": 8}, {"path": "pages.privacy.copy12", "label": "Текст 13: W sprawach dotyczących ochrony danych osobowych, ich przetwarzani", "type": "text", "default": "W sprawach dotyczących ochrony danych osobowych, ich przetwarzania oraz realizacji praw wynikających z RODO można kontaktować się pod wskazanym adresem e-mail.", "selector": ".legal-page p", "index": 9}, {"path": "pages.privacy.copy13", "label": "Заголовок 14: §3. Jakie dane zbieramy?", "type": "text", "default": "§3. Jakie dane zbieramy?", "selector": ".legal-page h2", "index": 2}, {"path": "pages.privacy.copy14", "label": "Текст 15: W zależności od sposobu korzystania ze strony możemy przetwarzać ", "type": "text", "default": "W zależności od sposobu korzystania ze strony możemy przetwarzać następujące dane:", "selector": ".legal-page p", "index": 10}, {"path": "pages.privacy.copy15", "label": "Текст 16: imię i nazwisko klienta;", "type": "text", "default": "imię i nazwisko klienta;", "selector": ".legal-page li", "index": 0}, {"path": "pages.privacy.copy16", "label": "Текст 17: numer telefonu;", "type": "text", "default": "numer telefonu;", "selector": ".legal-page li", "index": 1}, {"path": "pages.privacy.copy17", "label": "Текст 18: adres e-mail;", "type": "text", "default": "adres e-mail;", "selector": ".legal-page li", "index": 2}, {"path": "pages.privacy.copy18", "label": "Текст 19: adres dostawy zamówienia;", "type": "text", "default": "adres dostawy zamówienia;", "selector": ".legal-page li", "index": 3}, {"path": "pages.privacy.copy19", "label": "Текст 20: informacje dotyczące zamówionych produktów;", "type": "text", "default": "informacje dotyczące zamówionych produktów;", "selector": ".legal-page li", "index": 4}, {"path": "pages.privacy.copy20", "label": "Текст 21: informacje dotyczące płatności i statusu zamówienia;", "type": "text", "default": "informacje dotyczące płatności i statusu zamówienia;", "selector": ".legal-page li", "index": 5}, {"path": "pages.privacy.copy21", "label": "Текст 22: treść wiadomości przesyłanych za pośrednictwem formularza kontakt", "type": "text", "default": "treść wiadomości przesyłanych za pośrednictwem formularza kontaktowego lub innych dostępnych kanałów komunikacji;", "selector": ".legal-page li", "index": 6}, {"path": "pages.privacy.copy22", "label": "Текст 23: dane techniczne związane z korzystaniem ze strony, jeśli są przet", "type": "text", "default": "dane techniczne związane z korzystaniem ze strony, jeśli są przetwarzane przez wykorzystywane narzędzia.", "selector": ".legal-page li", "index": 7}, {"path": "pages.privacy.copy23", "label": "Текст 24: Nie wymagamy podawania danych, które nie są potrzebne do realizac", "type": "text", "default": "Nie wymagamy podawania danych, które nie są potrzebne do realizacji zamówienia lub obsługi zapytania.", "selector": ".legal-page p", "index": 11}, {"path": "pages.privacy.copy24", "label": "Заголовок 25: §4. Cele i podstawy prawne przetwarzania danych", "type": "text", "default": "§4. Cele i podstawy prawne przetwarzania danych", "selector": ".legal-page h2", "index": 3}, {"path": "pages.privacy.copy25", "label": "Текст 26: Dane osobowe mogą być przetwarzane w następujących celach:", "type": "text", "default": "Dane osobowe mogą być przetwarzane w następujących celach:", "selector": ".legal-page p", "index": 12}, {"path": "pages.privacy.copy26", "label": "Текст 27: Przyjmowanie zamówień, przygotowanie bukietów, kontakt z klientem", "type": "text", "default": "Przyjmowanie zamówień, przygotowanie bukietów, kontakt z klientem oraz organizacja dostawy.", "selector": ".legal-page p", "index": 13}, {"path": "pages.privacy.copy27", "label": "Текст 28: Podstawa prawna: art. 6 ust. 1 lit. b RODO — wykonanie umowy lub ", "type": "text", "default": "Podstawa prawna: art. 6 ust. 1 lit. b RODO — wykonanie umowy lub podjęcie działań przed jej zawarciem.", "selector": ".legal-page p", "index": 14}, {"path": "pages.privacy.copy28", "label": "Текст 29: Potwierdzanie płatności, rozliczanie zamówień oraz dokumentowanie", "type": "text", "default": "Potwierdzanie płatności, rozliczanie zamówień oraz dokumentowanie transakcji.", "selector": ".legal-page p", "index": 15}, {"path": "pages.privacy.copy29", "label": "Текст 30: Podstawa prawna: art. 6 ust. 1 lit. b i c RODO, odpowiednio do ce", "type": "text", "default": "Podstawa prawna: art. 6 ust. 1 lit. b i c RODO, odpowiednio do celu przetwarzania.", "selector": ".legal-page p", "index": 16}, {"path": "pages.privacy.copy30", "label": "Текст 31: Udzielanie odpowiedzi na pytania, obsługa zapytań i korespondencj", "type": "text", "default": "Udzielanie odpowiedzi na pytania, obsługa zapytań i korespondencji niezwiązanej bezpośrednio z realizacją zamówienia.", "selector": ".legal-page p", "index": 17}, {"path": "pages.privacy.copy31", "label": "Текст 32: Podstawa prawna: art. 6 ust. 1 lit. f RODO — prawnie uzasadniony ", "type": "text", "default": "Podstawa prawna: art. 6 ust. 1 lit. f RODO — prawnie uzasadniony interes administratora.", "selector": ".legal-page p", "index": 18}, {"path": "pages.privacy.copy32", "label": "Текст 33: Prowadzenie wymaganej dokumentacji oraz realizacja obowiązków wyn", "type": "text", "default": "Prowadzenie wymaganej dokumentacji oraz realizacja obowiązków wynikających z obowiązujących przepisów.", "selector": ".legal-page p", "index": 19}, {"path": "pages.privacy.copy33", "label": "Текст 34: Podstawa prawna: art. 6 ust. 1 lit. c RODO.", "type": "text", "default": "Podstawa prawna: art. 6 ust. 1 lit. c RODO.", "selector": ".legal-page p", "index": 20}, {"path": "pages.privacy.copy34", "label": "Текст 35: Rozpatrywanie zgłoszeń dotyczących zamówień oraz ustalanie, docho", "type": "text", "default": "Rozpatrywanie zgłoszeń dotyczących zamówień oraz ustalanie, dochodzenie lub obrona przed roszczeniami.", "selector": ".legal-page p", "index": 21}, {"path": "pages.privacy.copy35", "label": "Текст 36: Podstawa prawna: art. 6 ust. 1 lit. b lub f RODO, zależnie od oko", "type": "text", "default": "Podstawa prawna: art. 6 ust. 1 lit. b lub f RODO, zależnie od okoliczności.", "selector": ".legal-page p", "index": 22}, {"path": "pages.privacy.copy36", "label": "Текст 37: Wysyłanie informacji promocyjnych wyłącznie wtedy, gdy istnieje o", "type": "text", "default": "Wysyłanie informacji promocyjnych wyłącznie wtedy, gdy istnieje odpowiednia podstawa prawna, w tym wymagana zgoda na komunikację marketingową.", "selector": ".legal-page p", "index": 23}, {"path": "pages.privacy.copy37", "label": "Заголовок 38: §5. Komu przekazujemy dane?", "type": "text", "default": "§5. Komu przekazujemy dane?", "selector": ".legal-page h2", "index": 4}, {"path": "pages.privacy.copy38", "label": "Текст 39: Dane osobowe mogą być udostępniane wyłącznie w zakresie niezbędny", "type": "text", "default": "Dane osobowe mogą być udostępniane wyłącznie w zakresie niezbędnym do realizacji określonych celów.", "selector": ".legal-page p", "index": 24}, {"path": "pages.privacy.copy39", "label": "Текст 40: Odbiorcami danych mogą być w szczególności:", "type": "text", "default": "Odbiorcami danych mogą być w szczególności:", "selector": ".legal-page p", "index": 25}, {"path": "pages.privacy.copy40", "label": "Текст 41: osoby przygotowujące i dostarczające zamówienia;", "type": "text", "default": "osoby przygotowujące i dostarczające zamówienia;", "selector": ".legal-page li", "index": 8}, {"path": "pages.privacy.copy41", "label": "Текст 42: dostawcy hostingu i usług technicznych;", "type": "text", "default": "dostawcy hostingu i usług technicznych;", "selector": ".legal-page li", "index": 9}, {"path": "pages.privacy.copy42", "label": "Текст 43: dostawcy usług płatniczych, jeśli są wykorzystywani;", "type": "text", "default": "dostawcy usług płatniczych, jeśli są wykorzystywani;", "selector": ".legal-page li", "index": 10}, {"path": "pages.privacy.copy43", "label": "Текст 44: dostawcy narzędzi komunikacyjnych;", "type": "text", "default": "dostawcy narzędzi komunikacyjnych;", "selector": ".legal-page li", "index": 11}, {"path": "pages.privacy.copy44", "label": "Текст 45: podmioty świadczące obsługę księgową lub prawną, jeśli korzystamy", "type": "text", "default": "podmioty świadczące obsługę księgową lub prawną, jeśli korzystamy z takich usług;", "selector": ".legal-page li", "index": 12}, {"path": "pages.privacy.copy45", "label": "Текст 46: uprawnione organy publiczne, gdy wymagają tego przepisy prawa.", "type": "text", "default": "uprawnione organy publiczne, gdy wymagają tego przepisy prawa.", "selector": ".legal-page li", "index": 13}, {"path": "pages.privacy.copy46", "label": "Текст 47: Dane przekazujemy jedynie w zakresie niezbędnym do wykonania powi", "type": "text", "default": "Dane przekazujemy jedynie w zakresie niezbędnym do wykonania powierzonych zadań oraz zgodnie z obowiązującymi przepisami.", "selector": ".legal-page p", "index": 26}, {"path": "pages.privacy.copy47", "label": "Текст 48: Nie sprzedajemy danych osobowych naszych klientów.", "type": "text", "default": "Nie sprzedajemy danych osobowych naszych klientów.", "selector": ".legal-page p", "index": 27}, {"path": "pages.privacy.copy48", "label": "Заголовок 49: §6. Jak długo przechowujemy dane?", "type": "text", "default": "§6. Jak długo przechowujemy dane?", "selector": ".legal-page h2", "index": 5}, {"path": "pages.privacy.copy49", "label": "Текст 50: Dane związane z realizacją zamówień przechowujemy przez czas niez", "type": "text", "default": "Dane związane z realizacją zamówień przechowujemy przez czas niezbędny do wykonania umowy, a następnie przez okres wymagany przepisami prawa lub uzasadniony możliwością dochodzenia roszczeń.", "selector": ".legal-page p", "index": 28}, {"path": "pages.privacy.copy50", "label": "Текст 51: Dane zawarte w dokumentacji podatkowej i księgowej przechowujemy ", "type": "text", "default": "Dane zawarte w dokumentacji podatkowej i księgowej przechowujemy przez okres wynikający z właściwych przepisów.", "selector": ".legal-page p", "index": 29}, {"path": "pages.privacy.copy51", "label": "Текст 52: Dane związane z korespondencją przechowujemy przez czas potrzebny", "type": "text", "default": "Dane związane z korespondencją przechowujemy przez czas potrzebny do obsługi sprawy oraz ewentualnej ochrony przed roszczeniami.", "selector": ".legal-page p", "index": 30}, {"path": "pages.privacy.copy52", "label": "Текст 53: Dane przetwarzane na podstawie zgody przechowujemy do czasu jej w", "type": "text", "default": "Dane przetwarzane na podstawie zgody przechowujemy do czasu jej wycofania lub ustania celu przetwarzania, chyba że istnieje inna podstawa prawna ich dalszego przechowywania.", "selector": ".legal-page p", "index": 31}, {"path": "pages.privacy.copy53", "label": "Заголовок 54: §7. Prawa użytkowników", "type": "text", "default": "§7. Prawa użytkowników", "selector": ".legal-page h2", "index": 6}, {"path": "pages.privacy.copy54", "label": "Текст 55: Każda osoba, której dane są przetwarzane, ma — w przypadkach prze", "type": "text", "default": "Każda osoba, której dane są przetwarzane, ma — w przypadkach przewidzianych przez RODO — prawo do:", "selector": ".legal-page p", "index": 32}, {"path": "pages.privacy.copy55", "label": "Текст 56: dostępu do swoich danych osobowych;", "type": "text", "default": "dostępu do swoich danych osobowych;", "selector": ".legal-page li", "index": 14}, {"path": "pages.privacy.copy56", "label": "Текст 57: sprostowania nieprawidłowych danych;", "type": "text", "default": "sprostowania nieprawidłowych danych;", "selector": ".legal-page li", "index": 15}, {"path": "pages.privacy.copy57", "label": "Текст 58: usunięcia danych;", "type": "text", "default": "usunięcia danych;", "selector": ".legal-page li", "index": 16}, {"path": "pages.privacy.copy58", "label": "Текст 59: ograniczenia przetwarzania;", "type": "text", "default": "ograniczenia przetwarzania;", "selector": ".legal-page li", "index": 17}, {"path": "pages.privacy.copy59", "label": "Текст 60: przenoszenia danych;", "type": "text", "default": "przenoszenia danych;", "selector": ".legal-page li", "index": 18}, {"path": "pages.privacy.copy60", "label": "Текст 61: wniesienia sprzeciwu wobec przetwarzania;", "type": "text", "default": "wniesienia sprzeciwu wobec przetwarzania;", "selector": ".legal-page li", "index": 19}, {"path": "pages.privacy.copy61", "label": "Текст 62: wycofania zgody, jeżeli przetwarzanie odbywa się na jej podstawie", "type": "text", "default": "wycofania zgody, jeżeli przetwarzanie odbywa się na jej podstawie.", "selector": ".legal-page li", "index": 20}, {"path": "pages.privacy.copy62", "label": "Текст 63: Wycofanie zgody nie wpływa na zgodność z prawem przetwarzania dok", "type": "text", "default": "Wycofanie zgody nie wpływa na zgodność z prawem przetwarzania dokonanego przed jej wycofaniem.", "selector": ".legal-page p", "index": 33}, {"path": "pages.privacy.copy63", "label": "Текст 64: W celu skorzystania ze swoich praw można skontaktować się z admin", "type": "text", "default": "W celu skorzystania ze swoich praw można skontaktować się z administratorem danych.", "selector": ".legal-page p", "index": 34}, {"path": "pages.privacy.copy64", "label": "Текст 65: Każda osoba ma również prawo wniesienia skargi do Prezesa Urzędu ", "type": "text", "default": "Każda osoba ma również prawo wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (UODO).", "selector": ".legal-page p", "index": 35}, {"path": "pages.privacy.copy65", "label": "Заголовок 66: §8. Pliki cookies", "type": "text", "default": "§8. Pliki cookies", "selector": ".legal-page h2", "index": 7}, {"path": "pages.privacy.copy66", "label": "Текст 67: Strona internetowa Gent Flowers może wykorzystywać pliki cookies ", "type": "text", "default": "Strona internetowa Gent Flowers może wykorzystywać pliki cookies oraz podobne technologie, w zależności od zastosowanych rozwiązań technicznych.", "selector": ".legal-page p", "index": 36}, {"path": "pages.privacy.copy67", "label": "Текст 68: Cookies mogą służyć do zapewnienia prawidłowego działania strony,", "type": "text", "default": "Cookies mogą służyć do zapewnienia prawidłowego działania strony, zapamiętywania ustawień użytkownika oraz — jeśli zostaną wdrożone odpowiednie narzędzia — prowadzenia statystyk lub działań marketingowych.", "selector": ".legal-page p", "index": 37}, {"path": "pages.privacy.copy68", "label": "Текст 69: Stosowanie cookies innych niż niezbędne odbywa się zgodnie z obow", "type": "text", "default": "Stosowanie cookies innych niż niezbędne odbywa się zgodnie z obowiązującymi zasadami uzyskiwania zgody użytkownika.", "selector": ".legal-page p", "index": 38}, {"path": "pages.privacy.copy69", "label": "Текст 70: Użytkownik może zarządzać plikami cookies za pomocą ustawień prze", "type": "text", "default": "Użytkownik może zarządzać plikami cookies za pomocą ustawień przeglądarki oraz mechanizmu zarządzania zgodami, jeśli jest dostępny na stronie.", "selector": ".legal-page p", "index": 39}, {"path": "pages.privacy.copy70", "label": "Текст 71: Szczegółowe informacje o wykorzystywanych cookies i ich dostawcac", "type": "text", "default": "Szczegółowe informacje o wykorzystywanych cookies i ich dostawcach powinny odpowiadać narzędziom faktycznie używanym przez stronę.", "selector": ".legal-page p", "index": 40}, {"path": "pages.privacy.copy71", "label": "Заголовок 72: §9. Bezpieczeństwo danych", "type": "text", "default": "§9. Bezpieczeństwo danych", "selector": ".legal-page h2", "index": 8}, {"path": "pages.privacy.copy72", "label": "Текст 73: Dokładamy starań, aby dane osobowe naszych klientów były odpowied", "type": "text", "default": "Dokładamy starań, aby dane osobowe naszych klientów były odpowiednio zabezpieczone.", "selector": ".legal-page p", "index": 41}, {"path": "pages.privacy.copy73", "label": "Текст 74: Stosujemy środki techniczne i organizacyjne dostosowane do charak", "type": "text", "default": "Stosujemy środki techniczne i organizacyjne dostosowane do charakteru przetwarzanych danych i związanych z tym zagrożeń.", "selector": ".legal-page p", "index": 42}, {"path": "pages.privacy.copy74", "label": "Текст 75: Dostęp do danych mają wyłącznie osoby, które potrzebują go do wyk", "type": "text", "default": "Dostęp do danych mają wyłącznie osoby, które potrzebują go do wykonywania powierzonych im zadań.", "selector": ".legal-page p", "index": 43}, {"path": "pages.privacy.copy75", "label": "Заголовок 76: §10. Przekazywanie danych poza Europejski Obszar Gospodarczy", "type": "text", "default": "§10. Przekazywanie danych poza Europejski Obszar Gospodarczy", "selector": ".legal-page h2", "index": 9}, {"path": "pages.privacy.copy76", "label": "Текст 77: W zależności od dostawców usług technicznych i komunikacyjnych mo", "type": "text", "default": "W zależności od dostawców usług technicznych i komunikacyjnych może dochodzić do przekazywania danych poza Europejski Obszar Gospodarczy.", "selector": ".legal-page p", "index": 44}, {"path": "pages.privacy.copy77", "label": "Текст 78: Jeżeli takie przekazywanie występuje, odbywa się zgodnie z wymaga", "type": "text", "default": "Jeżeli takie przekazywanie występuje, odbywa się zgodnie z wymaganiami RODO, z zastosowaniem odpowiedniej podstawy prawnej i wymaganych zabezpieczeń.", "selector": ".legal-page p", "index": 45}, {"path": "pages.privacy.copy78", "label": "Текст 79: Informacje o konkretnych dostawcach oraz stosowanych mechanizmach", "type": "text", "default": "Informacje o konkretnych dostawcach oraz stosowanych mechanizmach przekazywania danych należy uzupełnić stosownie do rzeczywiście wykorzystywanych usług.", "selector": ".legal-page p", "index": 46}, {"path": "pages.privacy.copy79", "label": "Заголовок 80: §11. Zmiany Polityki Prywatności", "type": "text", "default": "§11. Zmiany Polityki Prywatności", "selector": ".legal-page h2", "index": 10}, {"path": "pages.privacy.copy80", "label": "Текст 81: Polityka Prywatności może być aktualizowana w przypadku zmian prz", "type": "text", "default": "Polityka Prywatności może być aktualizowana w przypadku zmian przepisów prawa, sposobu działania strony lub zakresu przetwarzanych danych.", "selector": ".legal-page p", "index": 47}, {"path": "pages.privacy.copy81", "label": "Текст 82: Aktualna wersja dokumentu będzie dostępna na stronie internetowej", "type": "text", "default": "Aktualna wersja dokumentu będzie dostępna na stronie internetowej Gent Flowers.", "selector": ".legal-page p", "index": 48}, {"path": "pages.privacy.copy82", "label": "Текст 83: Data ostatniej aktualizacji dokumentu znajduje się na jego począt", "type": "text", "default": "Data ostatniej aktualizacji dokumentu znajduje się na jego początku.", "selector": ".legal-page p", "index": 49}, {"path": "pages.privacy.copy83", "label": "Заголовок 84: §12. Kontakt", "type": "text", "default": "§12. Kontakt", "selector": ".legal-page h2", "index": 11}, {"path": "pages.privacy.copy84", "label": "Текст 85: W przypadku pytań dotyczących Polityki Prywatności lub przetwarza", "type": "text", "default": "W przypadku pytań dotyczących Polityki Prywatności lub przetwarzania danych osobowych prosimy o kontakt:", "selector": ".legal-page p", "index": 50}, {"path": "pages.privacy.copy85", "label": "Текст 86: Gent Flowers", "type": "text", "default": "Gent Flowers", "selector": ".legal-page p", "index": 51}, {"path": "pages.privacy.copy86", "label": "Текст 87: Vladyslav Turchyn", "type": "text", "default": "Vladyslav Turchyn", "selector": ".legal-page p", "index": 52}, {"path": "pages.privacy.copy87", "label": "Текст 88: E-mail: gentflowerss@gmail.com", "type": "text", "default": "E-mail: gentflowerss@gmail.com", "selector": ".legal-page p", "index": 53}, {"path": "pages.privacy.copy88", "label": "Текст 89: Adres do kontaktu: gentflowerss@gmail.com", "type": "text", "default": "Adres do kontaktu: gentflowerss@gmail.com", "selector": ".legal-page p", "index": 54}]}]}]);
  const collectionFields=[0,1,2].flatMap(i=>[pair(`collections.${i}.title`, `Коллекция ${i+1}: название`),pair(`collections.${i}.subtitle`, `Коллекция ${i+1}: подпись`),image(`collections.${i}.image`, `Коллекция ${i+1}: фото`),pair(`collections.${i}.alt`, `Коллекция ${i+1}: описание фото`),field(`collections.${i}.url`, `Коллекция ${i+1}: ссылка`, 'url')]);
  const fields = pages.flatMap(p => p.groups.flatMap(g => g.fields)).concat(collectionFields);
  const defaults={"pages.delivery.eyebrow": {"pl": "Gent Flowers", "en": "Gent Flowers"}, "pages.delivery.title": {"pl": "Dostawa i płatność", "en": "Delivery & payment"}, "pages.delivery.body": {"pl": "Tworzymy i dostarczamy wyjątkowe bukiety na terenie Wrocławia, prosto pod wskazany przez Ciebie adres. Niezależnie od okazji, zadbamy o to, aby kwiaty dotarły świeże i pięknie przygotowane. Nie prowadzimy odbioru osobistego – realizujemy wyłącznie dostawy na terenie miasta. Wystarczy wybrać wymarzony bukiet, dodać go do koszyka i wypełnić formularz zamówienia, podając adres oraz preferowaną datę i godzinę dostawy.", "en": "We create and deliver unique bouquets throughout Wrocław, directly to your chosen address. Whatever the occasion, we make sure your flowers arrive fresh and beautifully arranged. We offer delivery only; personal collection is not available. Choose a bouquet, add it to your basket and complete the order form with your address and preferred delivery date and time."}, "pages.delivery.secondary": {"pl": "Dbamy o wygodę i bezpieczeństwo każdego zamówienia, dlatego płatność odbywa się wyłącznie przy dostawie – bezpośrednio u kuriera, po otrzymaniu bukietu. Nie musisz dokonywać żadnych przedpłat ani płacić online. Informacje dotyczące dostępności wybranego terminu oraz ewentualnego kosztu dostawy potwierdzimy podczas kontaktu w sprawie zamówienia. Z nami zamawianie kwiatów jest proste, wygodne i bez zbędnych formalności.", "en": "Payment is made only upon delivery, directly to the courier after you receive your bouquet. No advance or online payment is required. We will confirm availability of your preferred delivery time and any delivery charge when we contact you about the order."}, "pages.delivery.button_label": {"pl": "Zobacz bukiety", "en": "View bouquets"}, "pages.delivery.button_url": "./shop.html", "pages.contacts.eyebrow": {"pl": "Gent Flowers", "en": "Gent Flowers"}, "pages.contacts.title": {"pl": "Kontakt", "en": "Contact"}, "pages.contacts.body": {"pl": "Masz pytania dotyczące bukietu lub dostawy? Napisz do nas — chętnie pomożemy wybrać kompozycję i ustalić szczegóły zamówienia.", "en": "Have a question about a bouquet or delivery? Write to us — we will help you choose an arrangement and confirm your order details."}, "pages.contacts.email": "hello@gentflowers.pl", "pages.contacts.link_label": {"pl": "Napisz do nas →", "en": "Contact us →"}, "pages.contacts.telegram": "", "pages.contacts.telegram_label": {"pl": "Telegram", "en": "Telegram"}};
  for(const f of fields)if(f.path in defaults)f.default=defaults[f.path];
  fields.push(field('story.gallery','Фотографии карусели','gallery'));
  const storyPhotos = site => site.story?.gallery ?? (site.story?.image ? [{image:site.story.image,alt:{pl:site.story.alt?.pl||'',en:site.story.alt?.en||''}}] : []);
  const get = (data, path) => path.split('.').reduce((value,key) => value?.[key], data);
  const set = (data, path, value) => {
    const keys=path.split('.'); let node=data;
    for(const key of keys.slice(0,-1)) node=node[key]??=( {} );
    node[keys.at(-1)]=value;
  };
  const imagePath = value => typeof value==='string' && (value==='' || (/^\/(media|assets\/images)\/[^?#\\]+\.(png|jpe?g|webp|avif|gif)$/i.test(value) && !value.split('/').some(p=>p==='.'||p==='..') && !/[%\u0000-\u001f]/.test(value)));
  const url = value => typeof value==='string' && (value==='' || /^(https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d -]+|\/(?!\/)[^\s]*|\.{1,2}\/[^\s]*|#[^\s]*)$/i.test(value));
  const text = value => typeof value==='string' && value.length<=20000;
  const isPair = value => value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).every(k=>['pl','en'].includes(k)) && ['pl','en'].every(k=>text(value[k]));
  function validate(content) {
    if(!content || !content.values || typeof content.values!=='object' || Array.isArray(content.values) || !content.blocks || typeof content.blocks!=='object' || Array.isArray(content.blocks) || Object.keys(content).some(k=>!['values','blocks'].includes(k))) throw Error('Некорректное содержимое страниц');
    for(const [path,value] of Object.entries(content.values)) {
      const f=fields.find(f=>f.path===path);
      if(f?.type==='gallery') {
        if(!Array.isArray(value)||value.length>20||value.some(photo=>!photo||!photo.image||!imagePath(photo.image)||!isPair(photo.alt)||Object.keys(photo).some(k=>!['image','alt'].includes(k))))throw Error('Карусель: выберите фото для каждой карточки (максимум 20) и проверьте описания.');
        continue;
      }
      if(!f || !(f.type==='pair'?isPair(value):f.type==='image'?imagePath(value):f.type==='url'?url(value):text(value))) throw Error('Проверьте поле: '+(f?.label||path));
      if(f.type==='email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw Error('Проверьте электронную почту');
    }
    for(const [id,blocks] of Object.entries(content.blocks)) {
      if(!pages.some(p=>p.id===id&&id!=='shared') || !Array.isArray(blocks) || blocks.length>40) throw Error('Некорректные разделы страницы');
      const ids=new Set();
      for(const b of blocks) {
        if(!b || typeof b.id!=='string' || !/^[a-zA-Z0-9-]{1,80}$/.test(b.id) || ids.has(b.id) || !['text','image','cta'].includes(b.type) || !isPair(b.title) || !isPair(b.body) || !isPair(b.alt) || !isPair(b.label) || !imagePath(b.image) || !url(b.url) || Object.keys(b).some(k=>!['id','type','title','body','alt','label','image','url'].includes(k))) throw Error('Проверьте текст, фотографию и ссылку добавленного блока');
        if(b.type==='image'&&!b.image)throw Error('Добавьте фотографию в блок «Фото»');
        if(b.type==='cta'&&(!b.url||!b.label.pl.trim()||!b.label.en.trim()))throw Error('Укажите адрес и текст кнопки на двух языках');
        ids.add(b.id);
      }
    }
  }
  const extract = site => ({values:{...Object.fromEntries(fields.filter(f=>get(site,f.path)!==undefined||f.default!==undefined).map(f=>[f.path,get(site,f.path)??f.default])), 'story.gallery':storyPhotos(site)},blocks:site.page_blocks||{}});
  function apply(site, content) {
    validate(content);
    const next=structuredClone(site);
    for(const [path,value] of Object.entries(content.values)) set(next,path,value);
    next.page_blocks=content.blocks;
    return next;
  }
  globalThis.PageSchema={pages,fields,get,set,imagePath,url,validate,extract,apply,storyPhotos};
})();

// Included in the standalone Worker by scripts/build-pages-worker.cjs.
async function pagesRoute(request, env) {
  const reply=(data,status=200)=>json(data,status,request,env);
  if(!env.GITHUB_TOKEN)return reply({error:'GITHUB_TOKEN не настроен'},503);
  if(!['GET','PATCH'].includes(request.method))return reply({error:'Method not allowed'},405);
  let body;
  if(request.method==='PATCH') {
    if(!['https://gentflowers.com','https://www.gentflowers.com'].includes(request.headers.get('Origin')))return reply({error:'Origin not allowed'},403);
    if(!(request.headers.get('Content-Type')||'').startsWith('application/json'))return reply({error:'Invalid content type'},415);
    const reader=request.body?.getReader();if(!reader)return reply({error:'Нет содержимого страниц'},400);
    let size=0;const chunks=[];
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1000000){await reader.cancel();return reply({error:'Содержимое страниц превышает 1 МБ'},413);}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    try{body=JSON.parse(new TextDecoder().decode(bytes));PageSchema.validate(body.content);if(typeof body.sha!=='string'||!body.sha)throw Error('Не указана версия страниц');}
    catch(e){return reply({error:e.message},400);}
  }
  const upstream=await catalogGit(env);
  if(!upstream.ok)return reply({error:`GitHub: HTTP ${upstream.status}. Проверьте доступ к репозиторию.`},502);
  const file=await upstream.json();
  if(file.encoding!=='base64'||!file.sha||!file.content)return reply({error:'GitHub вернул неподдерживаемый файл'},502);
  const site=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));
  if(request.method==='GET')return reply({content:PageSchema.extract(site),sha:file.sha});
  if(body.sha!==file.sha)return reply({error:'Страницы изменились. Повторите публикацию: редактор проверит свежую версию.'},409);
  const next=PageSchema.apply(site,body.content),bytes=new TextEncoder().encode(JSON.stringify(next,null,2)+'\n');
  let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  const saved=await catalogGit(env,'PUT',{message:'Update Gent Flowers pages from admin',content:btoa(binary),sha:file.sha,branch:'main'});
  if(!saved.ok)return reply({error:`GitHub не подтвердил сохранение (HTTP ${saved.status}). Черновик остаётся в браузере.`},[409,422].includes(saved.status)?409:502);
  const result=await saved.json();return reply({success:true,sha:result.content?.sha,commit:result.commit?.sha});
}

