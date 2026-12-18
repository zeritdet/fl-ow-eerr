globalThis.AdminCatalogTools = (() => {
  let adapter, selected=new Set(), query='';
  const $=s=>document.querySelector(s);
  const element=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  function button(text,action){const b=element('button',text,'secondary');b.type='button';b.onclick=action;return b;}
  const key=p=>CatalogEditing.key(p);
  function visible(p){return !query||[p.name?.pl,p.name?.en].some(n=>(n||'').toLocaleLowerCase().includes(query));}
  function selectionStatus(){const products=adapter.get().products||[];selected=new Set([...selected].filter(id=>products.some(p=>key(p)===id)));$('#catalogSelected').textContent='Выбрано: '+selected.size;$('#catalogBulkApply').disabled=adapter.get().busy||!selected.size;}
  function duplicate(p){
    if(adapter.get().busy)return;
    const products=structuredClone(adapter.get().products);
    if(products.length>=200){adapter.message('В каталоге допускается до 200 букетов.');return;}
    const copy=structuredClone(p);copy.product_key=crypto.randomUUID();copy.availability='hidden';
    const names=new Set(products.flatMap(p=>[p.name?.pl,p.name?.en]));
    for(const lang of ['pl','en']){const original=copy.name?.[lang]||'';let n=1,value;do{const suffix=lang==='pl'?` — kopia ${n++}`:` — copy ${n++}`;value=original.slice(0,120-suffix.length)+suffix;}while(names.has(value));copy.name={...copy.name,[lang]:value};names.add(value);}
    products.push(copy);adapter.change(products);adapter.open(products.length-1);adapter.message('Копия создана как скрытый черновик. Измените название, фото и цену; выберите наличие перед публикацией.');
  }
  function decorate(card,p){
    const label=element('label',undefined,'catalog-select');const checkbox=element('input');checkbox.type='checkbox';checkbox.checked=selected.has(key(p));checkbox.disabled=adapter.get().busy;checkbox.setAttribute('aria-label','Выбрать '+(p.name?.pl||'букет'));checkbox.onchange=()=>{if(checkbox.checked)selected.add(key(p));else selected.delete(key(p));selectionStatus();};label.append(checkbox);card.prepend(label);
    const duplicateButton=button('Дублировать',()=>duplicate(p));duplicateButton.disabled=adapter.get().busy;card.append(duplicateButton);card.hidden=!visible(p);
  }
  function refresh(){
    selectionStatus();
    const select=$('#catalogBulkCollection'),old=select.value;select.replaceChildren(new Option('Выберите коллекцию…',''));
    (adapter.get().collections||[]).forEach(c=>select.add(new Option(c.title?.pl||c.title?.en,GentCollections.key(c))));select.value=old;
    $('#catalogTools').querySelectorAll('input,select,button').forEach(n=>{if(n.id!=='catalogBulkApply')n.disabled=adapter.get().busy;});
  }
  function applyBulk(){
    const state=adapter.get();if(state.busy||!selected.size)return;
    const action=$('#catalogBulkAction').value,collection=$('#catalogBulkCollection').value;
    if(action==='collection'&&!collection){adapter.message('Выберите коллекцию для добавления букетов.');return;}
    const products=structuredClone(state.products);
    for(const p of products)if(selected.has(key(p))){if(action==='collection')p.collections=[...new Set([...(p.collections||[]),collection])];else p.availability=action;}
    adapter.change(products);adapter.message('Изменено букетов: '+selected.size+'. Изменения сохранены в черновик. Нажмите «Опубликовать», чтобы обновить сайт.');
  }
  function drawMembers(){
    const state=adapter.get(),id=$('#membershipCollection').value,q=$('#membershipSearch').value.trim().toLocaleLowerCase(),only=$('#membershipOnly').checked;
    const list=$('#membershipList');list.replaceChildren();
    const count=(state.products||[]).filter(p=>(p.collections||[]).includes(id)).length;
    $('#membershipCount').textContent=`В коллекции: ${count}. Изменения сохраняются в черновик каталога.`;
    const products=(state.products||[]).filter(p=>(!only||(p.collections||[]).includes(id))&&(!q||[p.name?.pl,p.name?.en].some(n=>(n||'').toLocaleLowerCase().includes(q))));
    for(const p of products){
      const label=element('label',undefined,'membership-row'),box=element('input'),img=element('img'),text=element('span',p.name?.pl||p.name?.en||'Без названия');
      box.type='checkbox';box.checked=(p.collections||[]).includes(id);box.disabled=!id||state.busy;img.alt='';img.src=adapter.image(p.image)||p.image||'';
      const detail=element('small',(p.price||'—')+' zł · '+({available:'В наличии',out:'Нет в наличии',hidden:'Скрыт'}[p.availability||'available']));text.append(detail);
      box.onchange=()=>{if(adapter.get().busy)return;const next=structuredClone(adapter.get().products),product=next.find(item=>key(item)===key(p));product.collections=box.checked?[...new Set([...(product.collections||[]),id])]:(product.collections||[]).filter(c=>c!==id);adapter.change(next);drawMembers();};
      label.append(box,img,text);list.append(label);
    }
    if(!products.length)list.append(element('p','По этому запросу букетов нет.','muted'));
  }
  async function openMembers(id){
    await adapter.ensure();const state=adapter.get();if(!state.products)return;
    const select=$('#membershipCollection');select.replaceChildren(new Option('Выберите коллекцию…',''));
    (state.collections||[]).forEach(c=>select.add(new Option(c.title?.pl||c.title?.en,GentCollections.key(c))));
    if(id&&!Array.from(select.options).some(o=>o.value===id)){adapter.message('Сначала опубликуйте новую коллекцию в разделе «Страницы».');return;}
    select.value=id||select.options[1]?.value||'';$('#membershipSearch').value='';$('#membershipOnly').checked=false;drawMembers();$('#membershipDialog').showModal();
  }
  function init(options){
    adapter=options;
    const tools=element('div',undefined,'catalog-tools-panel');tools.id='catalogTools';
    tools.innerHTML='<div class="catalog-search-row"><label>Поиск букетов<input id="catalogSearch" type="search" placeholder="Название на польском или английском"></label><button type="button" id="manageMembership" class="secondary">Состав коллекции</button></div><section class="catalog-bulk" aria-labelledby="bulkHeading"><div class="catalog-selection-row"><h3 id="bulkHeading">Массовое редактирование</h3><strong id="catalogSelected" role="status">Выбрано: 0</strong><div class="selection-actions"><button type="button" id="catalogSelectAll" class="secondary">Выбрать показанные</button><button type="button" id="catalogSelectNone" class="secondary">Снять выделение</button></div></div><div class="catalog-bulk-fields"><label>Действие для выбранных<select id="catalogBulkAction"><option value="available">В наличии</option><option value="out">Нет в наличии</option><option value="hidden">Скрыть с сайта</option><option value="collection">Добавить в коллекцию</option></select></label><label id="catalogBulkCollectionLabel" hidden>Коллекция<select id="catalogBulkCollection"></select></label><button type="button" id="catalogBulkApply" disabled>Применить к выбранным</button></div></section>';
    $('#adminProducts').before(tools);
    const dialog=element('dialog');dialog.id='membershipDialog';dialog.className='admin-wide-dialog';dialog.innerHTML='<div class="editor-head"><h2>Букеты коллекции</h2><button type="button" class="secondary" id="closeMembership">Закрыть</button></div><div class="editor-grid"><label>Коллекция<select id="membershipCollection"></select></label><label>Поиск по названию<input id="membershipSearch" type="search"></label></div><label class="inline-check"><input id="membershipOnly" type="checkbox"> Только добавленные в коллекцию</label><p id="membershipCount" role="status"></p><div id="membershipList"></div><p class="muted">После закрытия нажмите «Опубликовать» в каталоге.</p>';document.body.append(dialog);
    $('#catalogSearch').oninput=e=>{query=e.target.value.trim().toLocaleLowerCase();adapter.redraw();};
    $('#catalogSelectAll').onclick=()=>{(adapter.get().products||[]).filter(visible).forEach(p=>selected.add(key(p)));adapter.redraw();};$('#catalogSelectNone').onclick=()=>{selected.clear();adapter.redraw();};
    $('#catalogBulkAction').onchange=e=>$('#catalogBulkCollectionLabel').hidden=e.target.value!=='collection';$('#catalogBulkApply').onclick=applyBulk;
    $('#manageMembership').onclick=()=>openMembers();$('#closeMembership').onclick=()=>dialog.close();$('#membershipCollection').onchange=drawMembers;$('#membershipSearch').oninput=drawMembers;$('#membershipOnly').onchange=drawMembers;
    return {decorate,refresh,openMembers};
  }
  return {init};
})();
