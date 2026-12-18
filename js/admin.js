(() => {
  const API = "https://gent-flowers-orders.zeritdet.workers.dev";
  const $ = s => document.querySelector(s);
  let view = "overview", deliveryDay = "today";
  let orders = [], filter = "ALL", catalogProducts = [], adminTurnstileId = null;
  let catalogCollections=null;
  function renderAdminTurnstile() {
    const node = $("#adminTurnstile");
    if (!node || !window.turnstile || adminTurnstileId !== null) return;
    adminTurnstileId = window.turnstile.render(node, {
      sitekey: "0x4AAAAAAGAydmEpIY0_5ffE",
      theme: "auto"
    });
  }
  const turnstileReady = () => {
    if (window.turnstile) renderAdminTurnstile();
    else setTimeout(turnstileReady, 250);
  };
  turnstileReady();
  const labels = { NEW:"Новый", CONFIRMED:"Подтверждён", PREPARING:"Готовится", DELIVERING:"В доставке", COMPLETED:"Выполнен", CANCELLED:"Отменён" };
  async function api(path, options = {}) {
    if(options.method==='PATCH'&&['/api/admin/catalog','/api/admin/pages'].includes(path))options={...options,body:JSON.stringify({...JSON.parse(options.body),editorName:AdminHistory.name()})};
    const response = await fetch(API + path, { ...options, credentials:"include", headers:{ "Content-Type":"application/json", ...(options.headers||{}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.error || "Błąd połączenia z serwerem."); error.status = response.status; throw error; }
    return data;
  }
  function esc(value) { return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  function showLogin() { $("#login").hidden = false; $("#dashboard").hidden = true; }
  function showDashboard() { $("#login").hidden = true; $("#dashboard").hidden = false; }
  function warsawDay(offset = 0) {
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/Warsaw",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const v = Object.fromEntries(parts.map(p=>[p.type,p.value]));
    const d = new Date(Date.UTC(+v.year,+v.month-1,+v.day+offset));
    return d.toISOString().slice(0,10);
  }
  function setView(next) {
    if (!['overview','orders','delivery','catalog','pages','clients','analytics','finance','backup','history'].includes(next)) return;
    view = next;
    const titles = {overview:'Обзор',orders:'Заказы',delivery:'Доставка',catalog:'Каталог',pages:'Страницы',clients:'Клиенты',analytics:'Аналитика продаж',finance:'Финансы',backup:'Резервные копии',history:'История изменений'};
    $('#viewTitle').textContent = titles[next];
    for (const key of Object.keys(titles)) $('#'+key+'Panel').hidden = key !== next;
    document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===next;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
    render();
    if(next==='catalog'&&!draft&&!busy) reloadDraft();
    if(next==='pages') AdminPages.open();
    if(next==='history') AdminHistory.load();
    if(next==='clients'||next==='analytics') loadReports();
    if(next==='finance') loadFinance();
  }
  function renderDelivery() {
    const date = deliveryDay==='date' ? $('#scheduleDate').value : warsawDay(deliveryDay==='tomorrow'?1:0);
    const list = orders.filter(o=>!o.archived_at && !['CANCELLED','COMPLETED'].includes(o.status) && (deliveryDay==='all'?o.delivery_date>=date:o.delivery_date===date)).sort((a,b)=>(a.delivery_date+' '+a.delivery_time).localeCompare(b.delivery_date+' '+b.delivery_time));
    $('#deliveryList').innerHTML = list.length?list.map(o=>`<article class="panel delivery-card"><div><strong>${esc(o.delivery_date)} · ${esc(o.delivery_time)}</strong><p class="muted">${esc(o.id)} · ${esc(labels[o.status]||o.status)}</p></div><div><strong>${esc(o.customer_name)}</strong><p>${esc(o.customer_address)}</p><a href="tel:${esc(String(o.customer_phone||'').replace(/[^+0-9]/g,''))}">${esc(o.customer_phone)}</a></div><button type="button" class="secondary" data-open-order="${esc(o.id)}">Открыть заказ →</button></article>`).join(''):'<div class="panel empty">Нет активных доставок на этот период.</div>';
  }
  function renderStats() {
    const active = orders.filter(o => o.status !== "CANCELLED");
    const revenue = active.reduce((sum, o) => sum + Number(o.total || 0), 0);
    const today = warsawDay();
    const todayOrders = orders.filter(o => { return !o.archived_at && o.delivery_date === today && !["COMPLETED","CANCELLED"].includes(o.status); }).length;
    const newOrders = orders.filter(o => !o.archived_at && o.status === "NEW").length;
    const completed = orders.filter(o => o.status === "COMPLETED").length;
    const stats = [
      ["Всего заказов", orders.length], ["Новые заказы", newOrders],
      ["Доставки сегодня", todayOrders], ["Доставлено", completed],
      ["Сумма неотменённых заказов", `${revenue.toLocaleString("pl-PL", {minimumFractionDigits:2, maximumFractionDigits:2})} zł`]
    ];
    const node = $("#statsGrid");
    if (node) node.innerHTML = stats.map(([label,value]) => `<article class="stat-card"><span>${esc(label)}</span><strong>${esc(value)}</strong></article>`).join("");
  }
  function renderProducts() {
    const node = $("#adminProducts");
    if (!node) return;
    if (draft) { drawDraft(); return; }
    node.innerHTML = catalogProducts.length ? catalogProducts.map(p => `<article class="admin-product"><img src="${esc(p.image || "")}" alt=""><div><strong>${esc(p.name?.pl || p.name?.en || "Товар")}</strong><span>${esc(p.name?.en || "")}</span></div><b>${Number(p.price || 0).toLocaleString("pl-PL")} zł</b></article>`).join("") : '<p class="muted">Не удалось загрузить товары. Открой Pages CMS для редактирования каталога.</p>';
  }
  async function loadCatalog() {
    try { const response = await fetch("./data/site.json", {cache:"no-store"}); if (!response.ok) throw new Error("catalog"); const data = await response.json(); catalogCollections = Array.isArray(data.collections) ? data.collections : []; if(pd.open)renderProductCollections(); catalogProducts = Array.isArray(data.products) ? data.products : []; renderProducts(); }
    catch { catalogProducts = []; renderProducts(); }
  }
  function render() {
    renderStats();
    renderDelivery();
    const q = $('#orderSearch').value.trim().toLowerCase(), date = $('#deliveryDate').value;
    const digits = q.replace(/\D/g,'');
    const visible = orders.filter(o => (filter === "ARCHIVE" ? !!o.archived_at : !o.archived_at && (filter === "ALL" || (filter === "IN_PROGRESS" ? ["CONFIRMED","PREPARING","DELIVERING"].includes(o.status) : o.status === filter))) && (!date || o.delivery_date===date) && (!q || [o.id,o.customer_name,o.customer_phone].some(v=>String(v||'').toLowerCase().includes(q)) || (digits.length>=3 && /^[+\d\s()-]+$/.test(q) && String(o.customer_phone||'').replace(/\D/g,'').includes(digits))));
    $("#count").textContent = view === "history" ? "Опубликованные изменения товаров и страниц" : view === "pages" ? "Тексты, фотографии и блоки страниц" : view === "finance" ? "Себестоимость и расходы" : view === "clients" ? "История покупателей" : view === "analytics" ? "Показатели по заказам" : view === "backup" ? "Защита данных магазина" : view === "orders" ? `Всего заказов: ${orders.length} · Показано: ${visible.length}` : view === "catalog" ? "Управление ассортиментом и публикацией" : view === "delivery" ? "Активные доставки · время Варшавы" : `Всего заказов: ${orders.length}`;
    $("#orders").innerHTML = visible.length ? visible.map(o => `<article class="order" data-status="${esc(o.status)}"><div class="order-top"><div><h2>${esc(o.id)}</h2><div class="muted">${esc(o.ordered_at || o.created_at || "")}</div></div><div class="order-summary"><span class="status-chip">${esc(labels[o.status]||o.status)}</span><strong>${Number(o.total).toFixed(2)} zł</strong></div></div><div class="order-grid"><p><b>Клиент:</b> ${esc(o.customer_name)}<br><b>Телефон:</b> <a href="tel:${esc(o.customer_phone)}">${esc(o.customer_phone)}</a></p><p><b>Адрес:</b> ${esc(o.customer_address)}<br><b>Доставка:</b> ${esc(o.delivery_date)} · ${esc(o.delivery_time)}</p></div><p class="muted">Источник: ${esc(sourceNames[o.source]||o.source||"Сайт")}</p><b>Товары:</b><ul>${(o.items || []).map(i => `<li>${esc(i.name)} — ${Number(i.quantity)} × ${Number(i.price).toFixed(2)} zł</li>`).join("")}</ul>${o.notes ? `<p><b>Комментарий:</b> ${esc(o.notes)}</p>` : ""}<div class="order-bottom"><label class="status-label">Статус<select class="status" ${o.archived_at?"disabled":""} data-id="${esc(o.id)}">${Object.entries(labels).map(([v,l]) => `<option value="${v}" ${o.status === v ? "selected" : ""}>${l}</option>`).join("")}</select></label><div class="order-actions"><button class="secondary history-toggle" data-id="${esc(o.id)}">История статусов</button>${o.archived_at?"":`<button class="secondary edit-order" data-id="${esc(o.id)}">Редактировать</button>`}<button class="secondary archive-order" data-id="${esc(o.id)}" type="button">${o.archived_at?"Восстановить":"В архив"}</button><button class="danger delete-order" data-id="${esc(o.id)}" type="button">Удалить заказ</button></div></div><div class="history" id="history-${esc(o.id)}" hidden></div></article>`).join("") : '<div class="panel">Заказов в этой категории пока нет.</div>';
  }
  async function load() { $("#notice").textContent = "Загружаем заказы…"; const data = await api("/api/admin/orders"); orders = data.orders || []; render(); $("#notice").textContent = ""; await loadCatalog(); if(view==='clients'||view==='analytics') await loadReports(); if(view==='finance') await loadFinance(); }
  document.querySelectorAll('[data-view],[data-jump]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view||b.dataset.jump)));
  $('#orderSearch').addEventListener('input',render);
  $('#deliveryDate').addEventListener('change',render);
  function resetFilters(){filter='ALL';$('#orderSearch').value='';$('#deliveryDate').value='';document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter==='ALL'));}
  $('#clearFilters').addEventListener('click',()=>{resetFilters();render();});
  document.querySelectorAll('[data-day]').forEach(b=>b.addEventListener('click',()=>{deliveryDay=b.dataset.day;document.querySelectorAll('[data-day]').forEach(x=>x.classList.toggle('active',x===b));renderDelivery();}));
  $('#scheduleDate').addEventListener('change',()=>{if(!$('#scheduleDate').value)return;deliveryDay='date';document.querySelectorAll('[data-day]').forEach(x=>x.classList.remove('active'));renderDelivery();});
  $('#deliveryList').addEventListener('click',e=>{const b=e.target.closest('[data-open-order]');if(!b)return;resetFilters();$('#orderSearch').value=b.dataset.openOrder;setView('orders');});
  $("#login-form").addEventListener("submit", async event => { event.preventDefault(); $("#login-error").textContent = ""; const form = new FormData(event.currentTarget); try { const token = form.get("cf-turnstile-response");
      if (!token) throw new Error("Пройдите проверку безопасности.");
      await api("/api/admin/login", { method:"POST", body:JSON.stringify({ username:form.get("username"), password:form.get("password"), turnstileToken:token }) });
      if (window.turnstile && adminTurnstileId !== null) window.turnstile.reset(adminTurnstileId);
      showDashboard(); await load(); } catch (error) { $("#login-error").textContent = error.message; if (window.turnstile && adminTurnstileId !== null) window.turnstile.reset(adminTurnstileId); } });
  $("#logout").addEventListener("click", async () => { try { await api("/api/admin/logout", {method:"POST"}); } finally { reportGeneration++; reportRows=[]; $("#clientRows").replaceChildren(); $("#clientHistory").replaceChildren(); draft=null; dirty=false; catalogSha=null; $("#adminProducts").replaceChildren(); draftState(); showLogin(); } });
  $("#refresh").addEventListener("click", () => load().catch(e => $("#notice").textContent = e.message));
  document.querySelectorAll("[data-filter]").forEach(button => button.addEventListener("click", () => { filter = button.dataset.filter; document.querySelectorAll("[data-filter]").forEach(b => b.classList.toggle("active", b === button)); render(); }));
  $("#orders").addEventListener("change", async event => { if (!event.target.matches("select[data-id]")) return; const select = event.target; select.disabled = true; try { await api(`/api/admin/orders/${encodeURIComponent(select.dataset.id)}/status`, {method:"PATCH", body:JSON.stringify({status:select.value})}); const order = orders.find(o => o.id === select.dataset.id); if (order) order.status = select.value; $("#notice").textContent = "Статус заказа обновлён."; render(); } catch (error) { $("#notice").textContent = error.message; await load(); } });
  $("#orders").addEventListener("click", async event => {
    const del=event.target.closest(".delete-order"); if(del){
      const o=orders.find(x=>x.id===del.dataset.id);
      if(!o||!confirm(`Удалить заказ ${o.id} навсегда? Он исчезнет из базы, истории статусов, CRM и аналитики. Для сохранения истории используйте архив.`))return;
      del.disabled=true;
      try{await api(`/api/admin/orders/${encodeURIComponent(o.id)}`,{method:"DELETE"});}
      catch(e){$("#notice").textContent=e.message;del.disabled=false;return;}
      orders=orders.filter(x=>x.id!==o.id);reportGeneration++;reportRows=reportRows.filter(x=>x.id!==o.id);$('#clientHistory').replaceChildren();render();
      try{await load();$("#notice").textContent="Заказ удалён.";}
      catch(e){$("#notice").textContent="Заказ удалён, но не удалось обновить список: "+e.message;}return;
    }
    const edit=event.target.closest(".edit-order"); if(edit){openEditor(orders.find(o=>o.id===edit.dataset.id));return;}
    const archive=event.target.closest(".archive-order"); if(archive){
      const o=orders.find(x=>x.id===archive.dataset.id); if(!o||!confirm(o.archived_at?"Восстановить заказ?":"Перенести заказ в архив?"))return;
      archive.disabled=true;try{await api(`/api/admin/orders/${encodeURIComponent(o.id)}/archive`,{method:"PATCH",body:JSON.stringify({archived:!o.archived_at})});await load();}catch(e){$("#notice").textContent=e.message;archive.disabled=false;}return;
    }
    const button = event.target.closest(".history-toggle"); if (!button) return; const target = document.getElementById(`history-${button.dataset.id}`); if (!target.hidden) { target.hidden = true; return; } target.hidden = false; target.textContent = "Загружаем историю…"; try { const data = await api(`/api/admin/orders/${encodeURIComponent(button.dataset.id)}/history`); target.innerHTML = data.history.length ? `<ul>${data.history.map(h => `<li>${esc(labels[h.new_status] || h.new_status)} <span class="muted">${esc(h.changed_at)}</span></li>`).join("")}</ul>` : "История пока пуста."; } catch (error) { target.textContent = error.message; } });

  const sourceNames={website:"Сайт",instagram:"Instagram",telegram:"Telegram",phone:"Телефон",other:"Другой"};
  let editing=null;
  const form=$('#orderForm'), editor=$('#orderEditor');
  function updateTotal(){let total=0;$('#editorItems').querySelectorAll('.editor-item').forEach(r=>{total+=Number(r.querySelector('[data-field=quantity]').value)*Number(r.querySelector('[data-field=price]').value);});$('#editorTotal').textContent='Итого: '+total.toFixed(2)+' zł';}
  function addItem(i={}){
    const row=document.createElement('div');row.className='editor-item';
    row.innerHTML=`<label class="wide">Букет<input data-field="name" list="productNames" required maxlength="120" value="${esc(i.name||'')}"></label><label>Количество<input data-field="quantity" type="number" min="1" max="50" required value="${esc(i.quantity||1)}"></label><label>Цена за букет, zł<input data-field="price" type="number" min="0.01" max="100000" step="0.01" required value="${esc(i.price??'')}"></label><label>Количество цветов<input data-field="flowerCount" type="number" min="0" max="10000" value="${esc(i.flowerCount||0)}"></label><label>Цвет<input data-field="bouquetColor" maxlength="60" value="${esc(i.bouquetColor||'')}"></label><label>Упаковка<input data-field="celofan" maxlength="40" value="${esc(i.celofan||'Transparentny')}"></label><button type="button" class="secondary remove-item">Убрать</button>`;
    row.querySelector('[data-field=name]').addEventListener('change',e=>{const p=catalogProducts.find(p=>p.name?.pl===e.target.value||p.name?.en===e.target.value);if(p){row.querySelector('[data-field=price]').value=p.price;updateTotal();}});
    row.querySelector('.remove-item').addEventListener('click',()=>{row.remove();updateTotal();});row.addEventListener('input',updateTotal);$('#editorItems').append(row);updateTotal();
  }
  function openEditor(o=null){editing=o;form.reset();$('#editorError').textContent='';$('#editorTitle').textContent=o?'Редактировать '+o.id:'Создать заказ';$('#editorItems').replaceChildren();$('#productNames').innerHTML=catalogProducts.map(p=>`<option value="${esc(p.name?.pl||p.name?.en||'')}"></option>`).join('');
    const values=o?{name:o.customer_name,phone:o.customer_phone,address:o.customer_address,date:o.delivery_date,time:o.delivery_time,source:o.source||'website',language:o.language||'pl',notes:o.notes||''}:{date:warsawDay(),source:'instagram'};
    Object.entries(values).forEach(([k,v])=>form.elements.namedItem(k).value=v);(o?.items?.length?o.items:[{}]).forEach(addItem);editor.showModal();
  }
  $('#createOrder').addEventListener('click',()=>openEditor());$('#closeEditor').addEventListener('click',()=>editor.close());$('#addItem').addEventListener('click',()=>{if($('#editorItems').children.length<30)addItem();});
  form.addEventListener('submit',async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(form)),items=[...$('#editorItems').children].map(r=>Object.fromEntries([...r.querySelectorAll('[data-field]')].map(x=>[x.dataset.field,x.value])));if(!items.length){$('#editorError').textContent='Добавьте букет.';return;}const button=$('#saveOrder');button.disabled=true;$('#editorError').textContent='';try{const result=await api(editing?`/api/admin/orders/${encodeURIComponent(editing.id)}`:'/api/admin/orders',{method:editing?'PATCH':'POST',body:JSON.stringify({customer:{name:v.name,phone:v.phone,address:v.address,deliveryDate:v.date,deliveryTime:v.time,notes:v.notes},source:v.source,language:v.language,items,expectedUpdatedAt:editing?.updated_at})});editor.close();try{await load();resetFilters();setView('orders');$('#notice').textContent='Заказ сохранён.'+(result.notificationPending?' Telegram не подтвердил отправку.':'');}catch{ $('#notice').textContent='Заказ сохранён, но список не обновился. Нажмите Обновить.'; }}catch(err){$('#editorError').textContent=err.message;}finally{button.disabled=false;}});

  let draft=null, catalogSha=null, catalogBase=null, dirty=false, busy=false;
  const catalogEditing=CatalogEditing;
  const draftPrefix='gent-flowers-draft-v1:';
  let draftId=sessionStorage.getItem(draftPrefix);
  if(!draftId){draftId=crypto.randomUUID();sessionStorage.setItem(draftPrefix,draftId);}
  function persistDraft(){
    try {
      localStorage.setItem(draftPrefix+draftId,JSON.stringify({base:catalogBase,products:draft,sha:catalogSha,updated:new Date().toISOString()}));
      return true;
    } catch { catalogMsg('Не удалось сохранить черновик в браузере. Скачайте черновик перед закрытием страницы.'); return false; }
  }
  function restoreDraft(id){
    const raw=localStorage.getItem(draftPrefix+id);if(!raw)return false;
    const saved=JSON.parse(raw);
    if(!Array.isArray(saved.base)||!Array.isArray(saved.products)||!saved.sha)throw Error('Повреждён локальный черновик.');
    catalogBase=saved.base;draft=saved.products;catalogSha=saved.sha;dirty=!catalogEditing.equal(catalogBase,draft);
    persistDraft();return true;
  }
  function refreshSavedDrafts(){
    const select=$('#savedDrafts');select.replaceChildren(new Option('Восстановить черновик…',''));
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);if(!key.startsWith(draftPrefix))continue;
      try{const saved=JSON.parse(localStorage.getItem(key));if(!catalogEditing.equal(saved.base,saved.products))select.add(new Option(new Date(saved.updated).toLocaleString('ru-RU')+' · '+saved.products.length+' карточек',key.slice(draftPrefix.length)));}catch{catalogMsg('Один из локальных черновиков не удалось прочитать.');}
    }
  }
  $('#savedDrafts').onchange=()=>{const id=$('#savedDrafts').value;if(!id||busy)return;if(dirty&&!confirm('Заменить текущий черновик выбранным?'))return;try{restoreDraft(id);drawDraft();catalogMsg('Черновик восстановлен в этой вкладке.');}catch(e){catalogMsg(e.message);}};
  const photoPreviews=new Map(); let uploading=false;
  const catalogMsg = msg => $('#catalogMessage').textContent=msg;
  const clone = x => JSON.parse(JSON.stringify(x));
  function draftState(){ $('#publishCatalog').disabled=busy||!dirty||!draft; $('#newProduct').disabled=busy||!draft; $('#reloadCatalog').disabled=busy; $('#savedDrafts').disabled=busy; }
  function drawDraft(){
    const node=$('#adminProducts');node.replaceChildren();
    if(!draft)return;
    draft.forEach((p,i)=>{const card=document.createElement('article');card.className='admin-product catalog-card';
      const img=document.createElement('img'); if(/^\/(media|assets\/images)\//.test(p.image||'')&&!p.image.startsWith('//'))img.src=photoPreviews.get(p.image)||p.image;img.alt='';card.append(img);
      const info=document.createElement('div'); const title=document.createElement('strong');title.textContent=p.name?.pl||'Без названия';const sub=document.createElement('span');sub.textContent=(catalogEditing.issue(p)?'Черновик: '+catalogEditing.issue(p)+' · ':'')+(p.name?.en||'')+' · '+p.price+' zł · '+({available:'В наличии',out:'Нет в наличии',hidden:'Скрыт'}[p.availability||'available']||'Неизвестно');info.append(title,sub);card.append(info);
      const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Редактировать';edit.disabled=busy;edit.onclick=()=>openProduct(i);card.append(edit);catalogTools.decorate(card,p);
      if(!catalogEditing.equal(p,catalogBase?.find(old=>catalogEditing.key(old)===catalogEditing.key(p)))){
        const reset=document.createElement('button');reset.type='button';reset.className='secondary';reset.style.gridColumn='2 / -1';reset.textContent='Отменить мои изменения';reset.disabled=busy;reset.onclick=()=>resetProduct(p);card.append(reset);
      }
      node.append(card);
    });if(!draft.length)node.textContent='Каталог пуст.';draftState();catalogTools.refresh();
  }
  async function resetProduct(product){
    if(busy||!confirm('Отменить ваши изменения только этого букета и взять опубликованную версию?'))return;
    busy=true;draftState();drawDraft();
    try{
      const latest=await api('/api/admin/catalog');if(!Array.isArray(latest.products)||!latest.sha)throw Error('Некорректный ответ каталога');
      const id=catalogEditing.key(product), current=latest.products.find(p=>catalogEditing.key(p)===id);
      for(const list of [draft,catalogBase]){const i=list.findIndex(p=>catalogEditing.key(p)===id);if(i>=0){if(current)list[i]=clone(current);else list.splice(i,1);}else if(current)list.push(clone(current));}
      dirty=!catalogEditing.equal(draft,catalogBase);
      if(persistDraft())catalogMsg('Изменения этого букета отменены. Остальные черновики сохранены.');
    }catch(e){catalogMsg(e.message);}finally{busy=false;drawDraft();}
  }
  async function reloadDraft(){
    if(busy)return;
    if(!draft){try{if(restoreDraft(draftId)&&dirty){drawDraft();refreshSavedDrafts();catalogMsg('Восстановлен черновик из этого браузера.');return;}}catch(e){catalogMsg(e.message);return;}}
    busy=true;draftState();catalogMsg('Загрузка актуального каталога из GitHub…');
    try{
      const d=await api('/api/admin/catalog');if(Array.isArray(d.collections))catalogCollections=d.collections;if(!Array.isArray(d.products)||!d.sha)throw Error('Некорректный ответ');
      const next=dirty?catalogEditing.merge(catalogBase,draft,d.products):clone(d.products);
      draft=next;catalogBase=clone(d.products);catalogSha=d.sha;dirty=!catalogEditing.equal(draft,catalogBase);
      if(persistDraft())catalogMsg('Каталог обновлён. Черновики автоматически сохраняются в этом браузере.');
      refreshSavedDrafts();
    }catch(e){catalogMsg(e.message);}finally{busy=false;drawDraft();draftState();}
  }
  let productIndex=-1, productBase=null;
  const pf=$('#productForm'), pd=$('#productEditor');
  function renderProductCollections(){
    const box=$('#productCollections');box.replaceChildren();
    if(!catalogCollections){box.textContent='Не удалось загрузить коллекции. Нажмите «Обновить» вверху админки и снова откройте букет. Текущие привязки сохраняются.';return;}
    const selected=productBase?.collections||[];
    const choices=new Map(catalogCollections.map(c=>[GentCollections.key(c),c.title?.pl||c.title?.en||GentCollections.key(c)]).filter(([id])=>id));
    selected.forEach(id=>{if(!choices.has(id))choices.set(id,'Недоступная коллекция: '+id);});
    for(const [id,title] of choices){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=id;input.checked=selected.includes(id);input.name='collections';label.append(input,document.createTextNode(title));box.append(label);}
    if(!choices.size)box.textContent='На сайте пока нет коллекций.';
  }
  function addVariant(v={}){const row=document.createElement('div');row.className='catalog-option';row.innerHTML=`<label>Цветов<input type="number" min="1" max="10000" required data-count value="${esc(v.count??'')}"></label><label>Цена, zł<input type="number" min="0.01" max="100000" step="0.01" required data-price value="${esc(v.price??'')}"></label><button type="button" class="secondary">Убрать</button>`;row.querySelector('button').onclick=()=>{row.remove();saveProduct();};$('#productVariants').append(row);}
  function addColor(v={}){const row=document.createElement('div');row.className='catalog-option color-option';row.innerHTML=`<label>Цвет PL<input required maxlength="60" data-pl value="${esc(v.name?.pl||'')}"></label><label>Цвет EN<input required maxlength="60" data-en value="${esc(v.name?.en||'')}"></label><label>HEX<input type="color" data-hex value="${esc(/^#[0-9a-f]{6}$/i.test(v.hex||'')?v.hex:'#e9d8bd')}"></label><label>Путь фото (необязательно)<input data-image value="${esc(v.image||'')}"></label><button type="button" class="secondary">Убрать</button>`;row.querySelector('button').onclick=()=>{row.remove();saveProduct();};$('#productColors').append(row);attachPhoto(row.querySelector('[data-image]'));}
  function openProduct(i){if(busy||!draft)return;productIndex=i;productBase=i<0?{currency:'zł',product_key:crypto.randomUUID()}:clone(draft[i]);pf.reset();$('#productError').textContent='';$('#productTitle').textContent=i<0?'Новый букет':'Редактирование букета';$('#removeProduct').hidden=i<0;
    for(const key of ['name','subtitle','description','alt','badge'])for(const lang of ['pl','en'])pf.elements.namedItem(key+'_'+lang).value=productBase[key]?.[lang]||'';
    pf.elements.namedItem('availability').value=productBase.availability||'available';pf.elements.namedItem('price').value=productBase.price??'';pf.elements.namedItem('image').value=productBase.image||'';$('#productVariants').replaceChildren();$('#productColors').replaceChildren();(productBase.quantity_variants||[]).forEach(addVariant);(productBase.palette||[]).forEach(addColor);renderProductCollections();pd.showModal();pf.elements.namedItem('image').dispatchEvent(new Event('input'));}
  $('#addVariant').onclick=()=>{addVariant();saveProduct();};$('#addColor').onclick=()=>{addColor();saveProduct();};$('#closeProduct').onclick=()=>pd.close();$('#newProduct').onclick=()=>openProduct(-1);$('#reloadCatalog').onclick=reloadDraft;
  $('#removeProduct').onclick=()=>{if(productIndex>=0&&confirm('Убрать букет из каталога? Старые заказы сохранятся. Изменение вступит в силу после публикации.')){draft.splice(productIndex,1);dirty=true;persistDraft();pd.close();drawDraft();catalogMsg('Букет удалён из черновика.');}};
  function saveProduct(){
    if(uploading||!pd.open)return false;
    const p=clone(productBase);const f=new FormData(pf);p.product_key=p.product_key||p.name?.pl?.trim().slice(0,120)||crypto.randomUUID();p.availability=f.get('availability');for(const key of ['name','subtitle','description','alt','badge'])p[key]={...(p[key]||{}),pl:f.get(key+'_pl').trim(),en:f.get(key+'_en').trim()};if(!p.badge.pl&&!p.badge.en)delete p.badge;p.price=f.get('price')===''?'':Number(f.get('price'));p.currency='zł';p.image=f.get('image').trim();p.quantity_variants=[...$('#productVariants').children].map(r=>({count:r.querySelector('[data-count]').value===''?'':Number(r.querySelector('[data-count]').value),price:r.querySelector('[data-price]').value===''?'':Number(r.querySelector('[data-price]').value)}));p.palette=[...$('#productColors').children].map(r=>({name:{pl:r.querySelector('[data-pl]').value.trim(),en:r.querySelector('[data-en]').value.trim()},hex:r.querySelector('[data-hex]').value,...(r.querySelector('[data-image]').value.trim()?{image:r.querySelector('[data-image]').value.trim()}:{})}));if(!p.quantity_variants.length)delete p.quantity_variants;if(!p.palette.length)delete p.palette;
    if(catalogCollections)p.collections=[...document.querySelectorAll('#productCollections input:checked')].map(input=>input.value);
    if(productIndex<0){productIndex=draft.length;draft.push(p);}else draft[productIndex]=p;
    productBase=p;dirty=!catalogEditing.equal(draft,catalogBase);$('#removeProduct').hidden=false;
    const saved=persistDraft();drawDraft();
    $('#productError').textContent=saved?'Черновик сохранён в браузере.'+(catalogEditing.issue(p)?' Для публикации: '+catalogEditing.issue(p)+'.':''):'Не удалось сохранить в браузере. Скачайте черновик перед закрытием.';
    return saved;
  }
  pf.addEventListener('input',()=>saveProduct());
  pf.addEventListener('change',()=>saveProduct());
  pf.addEventListener('submit',e=>{e.preventDefault();if(saveProduct()){pd.close();catalogMsg('Черновик сохранён в браузере. Готовые карточки можно опубликовать.');}});
  $('#publishCatalog').onclick=async()=>{
    if(busy||!dirty||!draft||!confirm('Опубликовать готовые изменения? Незавершённые карточки останутся в черновиках.'))return;
    busy=true;draftState();drawDraft();
    try{
      const {products,pending}=catalogEditing.ready(catalogBase,draft);
      if(catalogEditing.equal(products,catalogBase))throw Error('Нет готовых изменений. '+pending.map(p=>(p.name?.pl||'Без названия')+': '+catalogEditing.issue(p)).join('; '));
      for(let attempt=0;attempt<3;attempt++){
        const latest=await api('/api/admin/catalog');
        if(!Array.isArray(latest.products)||!latest.sha)throw Error('Некорректный ответ каталога');
        const merged=catalogEditing.merge(catalogBase,products,latest.products);catalogEditing.validate(merged);
        try{
          const d=catalogEditing.equal(merged,latest.products)?{success:true,sha:latest.sha}:await api('/api/admin/catalog',{method:'PATCH',body:JSON.stringify({sha:latest.sha,products:merged})});
          if(!d.success||!d.sha)throw Error('Сохранение не подтверждено. Черновик сохранён; повторите публикацию для проверки.');
          catalogSha=d.sha;
          // Retain the old base for incomplete edits, so a colleague's edit still conflicts later.
          const oldBase=new Map(catalogBase.map(p=>[catalogEditing.key(p),p]));
          const pendingKeys=new Set(pending.map(catalogEditing.key));
          catalogBase=merged.filter(p=>!pendingKeys.has(catalogEditing.key(p)));
          for(const p of pending){const old=oldBase.get(catalogEditing.key(p));if(old)catalogBase.push(old);}
          draft=[...merged.filter(p=>!pendingKeys.has(catalogEditing.key(p))),...pending];
          dirty=!catalogEditing.equal(catalogBase,draft);
          if(persistDraft())catalogMsg('Готовые изменения сохранены в GitHub. Дождитесь публикации Cloudflare Pages.'+(pending.length?' Незавершённых черновиков: '+pending.length+'.':''));
          refreshSavedDrafts();break;
        }catch(e){if(e.status!==409||attempt===2)throw e;}
      }
    }catch(e){catalogMsg(e.message);}finally{busy=false;drawDraft();}
  };


  function attachPhoto(input, options={}){
    const box=document.createElement('div');box.className='photo-box';
    const preview=document.createElement('img');preview.alt='Предпросмотр фото';preview.hidden=true;
    const file=document.createElement('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.hidden=true;
    const choose=document.createElement('button');choose.type='button';choose.textContent='Загрузить фото';
    const library=document.createElement('button');library.type='button';library.className='secondary';library.textContent='Медиатека';
    const select=document.createElement('select');select.hidden=true;select.setAttribute('aria-label','Выберите фото');
    const msg=document.createElement('p');msg.className='muted';msg.setAttribute('role','status');msg.textContent='JPG, PNG, WebP · можно перетащить сюда';
    box.append(preview,choose,library,file,select,msg);input.closest('label').after(box);
    function show(){const path=input.value.trim();preview.hidden=!/^\/(media|assets\/images)\//.test(path);if(!preview.hidden)preview.src=photoPreviews.get(path)||path;else preview.removeAttribute('src');}
    input.addEventListener('input',show);show();
    choose.onclick=()=>{if(!uploading)file.click();};
    library.onclick=async()=>{if(uploading)return;library.disabled=true;try{const d=await api('/api/admin/media');select.replaceChildren(new Option('Выберите фотографию…',''));for(const f of d.files||[])select.add(new Option(f.path.split('/').pop(),f.path));select.hidden=false;}catch(e){msg.textContent=e.message;}finally{library.disabled=false;}};
    select.onchange=()=>{if(select.value&&!uploading){input.value=select.value;show();input.dispatchEvent(new Event('input',{bubbles:true}));}};
    async function upload(f){
      if(!f||uploading)return;if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>20000000){msg.textContent='Выберите JPG, PNG или WebP до 20 МБ.';return;}
      if(!confirm('Загрузить фотографию в медиатеку? Фото сохранится сразу; на сайте оно появится после публикации изменений.'))return;
      uploading=true;options.onBusy?.(true);const controls=[...(options.container||pf).querySelectorAll('button,input,select,textarea')].filter(e=>!e.disabled);controls.forEach(e=>e.disabled=true);msg.textContent='Оптимизация и загрузка…';let bitmap;
      try{bitmap=await createImageBitmap(f);const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.85));if(!blob||blob.type!=='image/webp'||blob.size>2000000)throw Error('Не удалось оптимизировать фото до 2 МБ');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});const result=await api('/api/admin/media',{method:'POST',body:JSON.stringify({content:data.split(',')[1]})});if(!result.success||!/^\/media\/gf-[a-f0-9-]+\.webp$/.test(result.path))throw Error('Загрузка не подтверждена');photoPreviews.set(result.path,data);input.value=result.path;show();msg.textContent=options.message||'Фото загружено. Сохраните черновик, затем опубликуйте каталог.';}catch(e){msg.textContent=e.message||'Ошибка загрузки';}finally{bitmap?.close();controls.forEach(e=>e.disabled=false);uploading=false;file.value='';options.onBusy?.(false);if(options.onChange)options.onChange();else saveProduct();}
    }
    file.onchange=()=>upload(file.files[0]);box.ondragover=e=>{e.preventDefault();box.classList.add('dragging');};box.ondragleave=()=>box.classList.remove('dragging');box.ondrop=e=>{e.preventDefault();box.classList.remove('dragging');upload(e.dataTransfer.files[0]);};
  }
  attachPhoto(pf.elements.namedItem('image'));
  AdminHistory.init(api);
  const catalogTools=AdminCatalogTools.init({get:()=>({products:draft,collections:catalogCollections,busy:busy||uploading}),message:catalogMsg,image:path=>photoPreviews.get(path),open:openProduct,redraw:drawDraft,ensure:async()=>{if(!draft)await reloadDraft();},change:products=>{draft=products;dirty=!catalogEditing.equal(draft,catalogBase);persistDraft();drawDraft();}});
  AdminPages.init({api,attachPhoto,onMembers:id=>{if(!(catalogCollections||[]).some(c=>GentCollections.key(c)===id)){$('#pagesMessage').textContent='Сначала опубликуйте новую коллекцию, затем добавьте в неё букеты.';$('#pagesMessage').scrollIntoView({block:'center'});return;}catalogTools.openMembers(id);},onPublished:collections=>{catalogCollections=collections;}});
  AdminPreview.init({api,snapshot:async()=>{if(!draft)await reloadDraft();await AdminPages.open();const latest=await api('/api/admin/site');let site=latest.site;if(draft){const merged=catalogEditing.merge(catalogBase,draft,site.products);site.products=merged;}site=AdminPages.preview(site);return {site,images:Object.fromEntries(photoPreviews)};}});
  pd.addEventListener('cancel',e=>{if(uploading)e.preventDefault();});

  $('#exportDraft').onclick=()=>{if(!draft)return;const u=URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='catalog-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
  window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});


  let reportRows=[], reportGeneration=0;
  const money=n=>Number(n).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' zł';
  const phoneKey=o=>String(o.customer_phone||'').replace(/\D/g,'')||'id:'+o.id;
  function orderDay(o){const raw=String(o.created_at||'');const d=new Date(raw.includes('T')?raw:raw.replace(' ','T')+'Z');if(!Number.isFinite(d.getTime()))return '';return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);}
  async function loadReports(){const generation=++reportGeneration;reportFinance=null;reportRows=[];renderClients();renderAnalytics();$('#clientSummary').textContent='Загрузка…';$('#analyticsMessage').textContent='Загрузка…';try{const data=await api('/api/admin/reports');if(generation!==reportGeneration)return;if(!Array.isArray(data.orders))throw Error('Некорректный ответ');reportRows=data.orders;renderClients();renderAnalytics();if(view==='analytics')await fetchFinanceReport(generation);}catch(e){if(generation!==reportGeneration)return;$('#clientSummary').textContent=e.message;$('#analyticsMessage').textContent=e.message;}}
  function clients(){const groups=new Map();for(const o of reportRows){const key=phoneKey(o);if(!groups.has(key))groups.set(key,{key,rows:[]});groups.get(key).rows.push(o);}return [...groups.values()].map(g=>{g.rows.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));g.latest=g.rows[0];g.done=g.rows.filter(o=>o.status==='COMPLETED');g.total=g.done.reduce((v,o)=>v+Number(o.total||0),0);return g;}).sort((a,b)=>String(b.latest.created_at).localeCompare(String(a.latest.created_at)));}
  function renderClients(){const all=clients(), q=$('#clientSearch').value.trim().toLowerCase(), digits=q.replace(/\D/g,'');const list=all.filter(g=>!q||g.rows.some(o=>String(o.customer_name||'').toLowerCase().includes(q)||String(o.customer_phone||'').toLowerCase().includes(q))||(digits.length>0&&/^[+\d\s()-]+$/.test(q)&&g.key.includes(digits)));$('#clientSummary').textContent=`Клиентов: ${all.length} · Повторные: ${all.filter(g=>g.rows.filter(o=>o.status!=='CANCELLED').length>1).length} · Показано: ${list.length}`;$('#clientRows').innerHTML=list.map(g=>`<tr><td><button type="button" class="secondary client-open" data-client="${esc(g.key)}">${esc(g.latest.customer_name)}</button></td><td>${esc(g.latest.customer_phone)}</td><td>${g.rows.length}</td><td>${g.done.length}</td><td>${money(g.total)}</td><td>${esc(g.latest.ordered_at||orderDay(g.latest))}</td></tr>`).join('')||'<tr><td colspan="6">Нет данных</td></tr>';$('#clientHistory').replaceChildren();}
  $('#clientRows').addEventListener('click',e=>{const b=e.target.closest('[data-client]');if(!b)return;const g=clients().find(x=>x.key===b.dataset.client);if(!g)return;$('#clientHistory').innerHTML=`<h3>История: ${esc(g.latest.customer_name)}</h3><div class="report-scroll"><table class="report-table"><thead><tr><th>Заказ</th><th>Дата</th><th>Статус</th><th>Сумма</th></tr></thead><tbody>${g.rows.map(o=>`<tr><td>${esc(o.id)}${o.archived_at?' · архив':''}</td><td>${esc(o.ordered_at||orderDay(o))}</td><td>${esc(labels[o.status]||o.status)}</td><td>${money(o.total||0)}</td></tr>`).join('')}</tbody></table></div>`;});
  function period(){const mode=$('#reportPeriod').value,today=warsawDay();let from='',to=today;if(mode==='today')from=today;else if(mode==='month')from=today.slice(0,7)+'-01';else if(mode==='7'||mode==='30')from=warsawDay(1-Number(mode));else if(mode==='all')to='';else {from=$('#reportFrom').value;to=$('#reportTo').value;}if(mode!=='custom'){$('#reportFrom').value=from;$('#reportTo').value=to;}return [from,to];}
  function bars(node,entries,format=x=>String(x)){const max=Math.max(1,...entries.map(x=>x[1]));node.innerHTML=entries.length?entries.map(([name,value])=>`<div class="report-bar"><div><span>${esc(name)}</span><strong>${esc(format(value))}</strong></div><div class="report-track"><i style="width:${Math.max(0,Math.min(100,value/max*100))}%"></i></div></div>`).join(''):'<p class="muted">Нет данных за период.</p>';}
  $('#analyticsFinanceLink').addEventListener('click',()=>document.querySelector('[data-view=finance]').click());
  function trendChart(node, entries, from, to){
    if(!entries.length){node.innerHTML='<p class="analytics-empty">Нет выполненных заказов за период.</p>';return;}
    const first=from||entries[0][0],last=to||entries[entries.length-1][0];
    const days=Math.round((Date.parse(last)-Date.parse(first))/86400000)+1;
    const weekly=days>31, monthly=days>180, yearly=days>1100;
    const grouped=new Map();
    for(const [day,value] of entries){let key=day;if(yearly)key=day.slice(0,4);else if(monthly)key=day.slice(0,7);else if(weekly){const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);key=d.toISOString().slice(0,10);}grouped.set(key,(grouped.get(key)||0)+value);}
    if(!weekly&&!monthly&&!yearly&&days>0&&days<=31){for(let i=0;i<days;i++){const key=new Date(Date.parse(first)+i*86400000).toISOString().slice(0,10);if(!grouped.has(key))grouped.set(key,0);}}
    const values=[...grouped].sort((a,b)=>a[0].localeCompare(b[0])),max=Math.max(1,...values.map(x=>x[1]));
    node.innerHTML=`<div class="analytics-chart-caption"><span>${weekly?(yearly?'По годам':monthly?'По месяцам':'По неделям (начало недели)'):'По дням'}</span><strong>${esc(money(max))}</strong></div><div class="analytics-chart-scroll"><div class="analytics-columns" style="--columns:${values.length}">${values.map(([day,value],i)=>`<div class="analytics-column" title="${esc(day)}: ${esc(money(value))}" aria-label="${esc(day)}: ${esc(money(value))}"><div class="analytics-column-track"><i style="height:${value/max*100}%"></i></div><span>${values.length<=12||i===0||i===values.length-1||i%Math.ceil(values.length/8)===0?esc(yearly?day:monthly?day.slice(0,7):day.slice(5).split('-').reverse().join('.')):''}</span></div>`).join('')}</div></div><details class="analytics-detail"><summary>Значения по периодам</summary>${values.map(([d,v])=>`<div><span>${esc(d)}</span><strong>${esc(money(v))}</strong></div>`).join('')}</details>`;
  }
  function renderAnalytics(){const [from,to]=period(),invalid=from&&to&&from>to;renderProfit(from,to,invalid);const list=invalid?[]:reportRows.filter(o=>{const d=orderDay(o);return d&&(!from||d>=from)&&(!to||d<=to);});const done=list.filter(o=>o.status==='COMPLETED'),sum=done.reduce((v,o)=>v+Number(o.total||0),0),active=list.filter(o=>o.status!=='CANCELLED'),cancel=list.length-active.length;$('#analyticsMessage').textContent=invalid?'Начальная дата позже конечной.':`Заказов за период: ${list.length} · Архив включён. Данные без подтверждённой оплаты.`;$('#analyticsStats').innerHTML=[['Сумма выполненных',money(sum)],['Средний выполненный заказ',money(done.length?sum/done.length:0)],['Выполнено',done.length+' / '+list.length],['Всего заказов',list.length],['Сумма неотменённых',money(active.reduce((v,o)=>v+Number(o.total||0),0))],['Отменено',cancel]].map(([k,v])=>`<article class="stat-card"><span>${esc(k)}</span><strong>${esc(v)}</strong></article>`).join('');const group=(arr,key,val)=>{const m=new Map();for(const o of arr){const k=key(o);m.set(k,(m.get(k)||0)+val(o));}return [...m];};const trend=group(done,o=>orderDay(o),o=>Number(o.total||0)).sort((a,b)=>a[0].localeCompare(b[0]));trendChart($('#salesTrend'),trend,from,to);bars($('#salesSources'),group(list,o=>sourceNames[o.source]||o.source||'Сайт',()=>1).sort((a,b)=>b[1]-a[1]));bars($('#salesStatuses'),group(list,o=>labels[o.status]||o.status,()=>1).sort((a,b)=>b[1]-a[1]));const items=done.flatMap(o=>o.items||[]);bars($('#salesProducts'),group(items,i=>i.name||'Без названия',i=>Number(i.quantity||0)).sort((a,b)=>b[1]-a[1]).slice(0,10));}
  $('#clientSearch').addEventListener('input',renderClients);$('#reloadClients').onclick=loadReports;$('#reloadAnalytics').onclick=loadReports;$('#reportPeriod').onchange=renderAnalytics;for(const id of ['reportFrom','reportTo'])$('#'+id).onchange=()=>{$('#reportPeriod').value='custom';renderAnalytics();};
  $('#downloadBackup').onclick=async()=>{const b=$('#downloadBackup'),m=$('#backupMessage');if(!confirm('Скачать файл с персональными данными клиентов на это устройство?'))return;b.disabled=true;m.textContent='Подготовка копии…';try{const d=await api('/api/admin/backup');if(!d.success||!Array.isArray(d.orders)||!Array.isArray(d.order_status_history))throw Error('Копия не подтверждена');const u=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='gent-flowers-orders-'+d.exported_at.slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);m.textContent=`Копия сформирована: ${d.orders.length} заказов, ${d.order_status_history.length} записей истории. Проверьте скачанный файл.`;}catch(e){m.textContent=e.message;}finally{b.disabled=false;}};


  const expenseLabels={flowers:'Закупка цветов',packaging:'Упаковка',materials:'Материалы',delivery:'Доставка',advertising:'Реклама',rent:'Аренда',salary:'Зарплата',website:'Сайт',other:'Прочее'};
  const procurement=new Set(['flowers','packaging','materials']);
  let financeData=null, financeProducts=[], financeOrders=[], expenseEdit=null;
  const keyFor=p=>String(p.product_key||p.name?.pl||'').trim().slice(0,120);
  const cents=v=>Math.round(Number(v)*100);
  const costForm=$('#costForm'), expenseForm=$('#expenseForm'), historyForm=$('#historyCostForm');
  for(const [k,v] of Object.entries(expenseLabels)){ $('#expenseCategory').add(new Option(v,k)); $('#expenseFilter').add(new Option(v,k)); }
  const expenseDialog=$('#expenseDialog');
  function setFinanceTab(tab){document.querySelectorAll('[data-fin-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.finTab===tab)));document.querySelectorAll('[data-fin-pane]').forEach(p=>p.hidden=p.dataset.finPane!==tab);}
  document.querySelectorAll('[data-fin-tab]').forEach(b=>b.onclick=()=>setFinanceTab(b.dataset.finTab));
  function openExpense(){ $('#expenseDialogMessage').textContent=''; $('#expenseTitle').textContent=expenseEdit?'Редактировать расход':'Новый расход'; if(!expenseDialog.open)expenseDialog.showModal(); }
  $('#newExpense').onclick=()=>{resetExpense();openExpense();};
  $('#closeExpense').onclick=()=>expenseDialog.close();
  $('#expenseSearch').oninput=renderExpenses; $('#expenseFilter').onchange=renderExpenses;
  function costSelection(){return financeProducts.find(p=>keyFor(p)===$('#costProduct').value);}
  function costFields(){const p=costSelection(), count=Number($('#costVariant').value);const r=financeData?.costs.find(r=>r.product_key===keyFor(p||{})&&r.flower_count===count);for(const [field,k] of [['flowers','flowers_cost'],['packaging','packaging_cost'],['materials','materials_cost']])costForm.elements[field].value=r?(r[k]/100).toFixed(2):'';$('#costMessage').textContent=r?'Себестоимость сохранена ранее.':'Не задана — заполните все три поля (0 допустим).';updateCostTotal();}
  function updateCostTotal(){$('#costTotal').textContent='Итого: '+money(['flowers','packaging','materials'].reduce((t,k)=>t+Number(costForm.elements[k].value||0),0));}
  function costVariants(){const p=costSelection();$('#costVariant').replaceChildren(new Option('Базовый (без выбора количества)','0'));for(const v of p?.quantity_variants||[])$('#costVariant').add(new Option(v.count+' цветов',v.count));costFields();}
  $('#costProduct').onchange=costVariants;$('#costVariant').onchange=costFields;costForm.oninput=updateCostTotal;
  async function loadFinance(){const msg=$('#financeMessage');msg.textContent='Загрузка…';try{const [d,r,c]=await Promise.all([api('/api/admin/finance'),api('/api/admin/reports'),api('/api/admin/catalog')]);financeData=d;financeOrders=r.orders;financeProducts=c.products;const previous=$('#costProduct').value;$('#costProduct').replaceChildren(...financeProducts.map(p=>new Option(p.name?.pl||p.name?.en,keyFor(p))));if(financeProducts.some(p=>keyFor(p)===previous))$('#costProduct').value=previous;costVariants();const previousOrder=$('#historyOrder').value;$('#historyOrder').replaceChildren(...financeOrders.map(o=>new Option(o.id+' · '+money(o.total)+(d.orderCosts.some(x=>x.order_id===o.id)?' · задана':' · не задана'),o.id)));if(financeOrders.some(o=>o.id===previousOrder))$('#historyOrder').value=previousOrder;historyFields();renderExpenses();msg.textContent='Данные обновлены.';}catch(e){financeData=null;msg.textContent=e.message;}}
  costForm.onsubmit=async e=>{e.preventDefault();const p=costSelection();if(!p||!financeData)return;const button=costForm.querySelector('button');button.disabled=true;try{await api('/api/admin/finance/cost',{method:'POST',body:JSON.stringify({product_key:keyFor(p),flower_count:Number($('#costVariant').value),flowers_cost:cents(costForm.elements.flowers.value),packaging_cost:cents(costForm.elements.packaging.value),materials_cost:cents(costForm.elements.materials.value)})});financeData=await api('/api/admin/finance');costFields();$('#costMessage').textContent='Сохранено. Новые заказы будут использовать эту стоимость.';}catch(err){$('#costMessage').textContent=err.message;}finally{button.disabled=false;}};
  function resetExpense(){expenseEdit=null;expenseForm.reset();expenseForm.elements.date.value=warsawDay();$('#saveExpense').textContent='Добавить расход';}resetExpense();$('#cancelExpense').onclick=()=>{resetExpense();expenseDialog.close();};
  function renderExpenses(){const all=financeData?.expenses||[], sum=rows=>rows.reduce((a,r)=>a+Number(r.amount),0)/100;$('#finAll').textContent=money(sum(all));$('#finPurchases').textContent=money(sum(all.filter(r=>procurement.has(r.category))));$('#finOperating').textContent=money(sum(all.filter(r=>!procurement.has(r.category))));const q=$('#expenseSearch').value.trim().toLowerCase(),cat=$('#expenseFilter').value;const visible=all.filter(r=>(!cat||r.category===cat)&&(!q||[expenseLabels[r.category],r.description,r.expense_date].join(' ').toLowerCase().includes(q)));$('#expenseCount').textContent=`Показано ${visible.length} из ${all.length} записей · за всё время`;$('#expenseRows').innerHTML=visible.map(r=>`<tr><td>${esc(r.expense_date)}</td><td>${esc(expenseLabels[r.category]||r.category)}</td><td>${money(r.amount/100)}</td><td>${esc(r.description)}</td><td><button type="button" class="secondary" data-exp-edit="${r.id}">Изменить</button> <button type="button" class="danger" data-exp-delete="${r.id}">Удалить</button></td></tr>`).join('')||'<tr><td colspan="5">Нет расходов</td></tr>';}
  expenseForm.onsubmit=async e=>{e.preventDefault();if(!financeData)return;const f=new FormData(expenseForm),b=$('#saveExpense');b.disabled=true;try{await api('/api/admin/finance/expenses'+(expenseEdit?'/'+expenseEdit:''),{method:expenseEdit?'PATCH':'POST',body:JSON.stringify({category:f.get('category'),amount:cents(f.get('amount')),expense_date:f.get('date'),description:f.get('description')})});resetExpense();expenseDialog.close();financeData=await api('/api/admin/finance');renderExpenses();$('#financeMessage').textContent='Расход сохранён.';}catch(err){$('#financeMessage').textContent=err.message;$('#expenseDialogMessage').textContent=err.message;}finally{b.disabled=false;}};
  $('#expenseRows').onclick=async e=>{const edit=e.target.closest('[data-exp-edit]'),del=e.target.closest('[data-exp-delete]');if(edit){const r=financeData?.expenses.find(r=>r.id===Number(edit.dataset.expEdit));if(!r)return;expenseEdit=r.id;expenseForm.elements.date.value=r.expense_date;expenseForm.elements.category.value=r.category;expenseForm.elements.amount.value=(r.amount/100).toFixed(2);expenseForm.elements.description.value=r.description;$('#saveExpense').textContent='Сохранить изменения';openExpense();}if(del&&confirm('Удалить этот расход?')){del.disabled=true;try{await api('/api/admin/finance/expenses/'+del.dataset.expDelete,{method:'DELETE'});if(expenseEdit===Number(del.dataset.expDelete))resetExpense();financeData=await api('/api/admin/finance');renderExpenses();$('#financeMessage').textContent='Расход удалён.';}catch(err){$('#financeMessage').textContent=err.message;}finally{del.disabled=false;}}};
  function historyFields(){const r=financeData?.orderCosts.find(r=>r.order_id===$('#historyOrder').value);historyForm.elements.amount.value=r?(r.total_cost/100).toFixed(2):'';$('#historyCostMessage').textContent=r?'Себестоимость задана.':'Себестоимость не задана.';}
  $('#historyOrder').onchange=historyFields;
  historyForm.onsubmit=async e=>{e.preventDefault();if(!financeData||!$('#historyOrder').value||!confirm('Сохранить фактическую себестоимость этого заказа?'))return;const b=historyForm.querySelector('button');b.disabled=true;try{await api('/api/admin/finance/order-cost',{method:'POST',body:JSON.stringify({order_id:$('#historyOrder').value,total_cost:cents(historyForm.elements.amount.value)})});await loadFinance();$('#historyCostMessage').textContent='Себестоимость заказа сохранена.';}catch(err){$('#historyCostMessage').textContent=err.message;}finally{b.disabled=false;}};
  let reportFinance=null;
  async function fetchFinanceReport(generation){try{const d=await api('/api/admin/finance');if(generation!==reportGeneration)return;reportFinance=d;renderProfit(...period(),false);}catch(e){if(generation===reportGeneration){reportFinance=null;$('#profitMessage').textContent=e.message;$('#profitStats').replaceChildren();}}}
  function renderProfit(from,to,invalid){const n=$('#profitStats'),msg=$('#profitMessage');if(!reportFinance||invalid||(from&&to&&from>to)){n.replaceChildren();msg.textContent='Финансовые данные ещё не загружены или период некорректен.';return;}const inPeriod=d=>d&&(!from||d>=from)&&(!to||d<=to),done=reportRows.filter(o=>o.status==='COMPLETED'&&inPeriod(orderDay(o))),map=new Map(reportFinance.orderCosts.map(r=>[r.order_id,r.total_cost]));const missing=done.filter(o=>!map.has(o.id)).length,revenue=done.reduce((a,o)=>a+cents(o.total),0),cost=done.reduce((a,o)=>a+(map.get(o.id)||0),0),expenses=reportFinance.expenses.filter(r=>inPeriod(r.expense_date)),operating=expenses.filter(r=>!procurement.has(r.category)).reduce((a,r)=>a+r.amount,0),purchases=expenses.filter(r=>procurement.has(r.category)).reduce((a,r)=>a+r.amount,0);const values=[['Сумма выполненных',money(revenue/100)],['Себестоимость (известная)',money(cost/100)],['Валовая прибыль',missing?'Нет данных':money((revenue-cost)/100)],['Операционные расходы',money(operating/100)],['Закупки (отдельно)',money(purchases/100)],['Расчётная прибыль',missing?'Нет данных':money((revenue-cost-operating)/100)]];msg.textContent=(missing?`Без себестоимости: ${missing} из ${done.length}. Заполните в разделе Финансы. `:'Себестоимость всех выполненных заказов задана. ')+'По дате оформления заказа и дате расхода. Закупки не вычитаются повторно; налоги и фактические оплаты не учитываются.';n.innerHTML=values.map(([k,v])=>`<article class="stat-card"><span>${esc(k)}</span><strong>${esc(v)}</strong></article>`).join('');}

  api("/api/admin/me").then(() => { showDashboard(); return load(); }).catch(showLogin);
})();
