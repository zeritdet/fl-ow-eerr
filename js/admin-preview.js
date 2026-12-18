globalThis.AdminPreview=(()=>{
  let adapter,snapshot,revision=0,loading=0;
  const $=s=>document.querySelector(s);
  const pages=new Map([['index.html','Главная'],['shop.html','Каталог'],['collection.html','Коллекции'],['about.html','О нас'],['delivery.html','Доставка'],['contacts.html','Контакты'],['regulamin.html','Правила магазина'],['polityka-prywatnosci.html','Конфиденциальность']]);
  // Executed only inside an opaque, sandboxed preview frame.
  function bootstrap(data){
    window.GentPreviewPage=data.page;window.GentPreviewSearch=data.search;window.GentPreviewImages=data.images;
    const storage=()=>{const values=new Map();return {getItem:k=>values.get(String(k))??null,setItem:(k,v)=>values.set(String(k),String(v)),removeItem:k=>values.delete(String(k)),clear:()=>values.clear(),key:i=>[...values.keys()][i]??null,get length(){return values.size;}};};
    Object.defineProperty(window,'localStorage',{value:storage()});Object.defineProperty(window,'sessionStorage',{value:storage()});
    window.fetch=async(input,options={})=>{const url=new URL(typeof input==='string'?input:input.url,document.baseURI);if((options.method||input.method||'GET')==='GET'&&url.pathname.endsWith('/data/site.json'))return new Response(JSON.stringify(data.site),{headers:{'Content-Type':'application/json'}});throw Error('В предпросмотре отправка данных отключена.');};
    window.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();},true);
    window.addEventListener('click',e=>{const link=e.target.closest('a');if(!link)return;const url=new URL(link.getAttribute('href')||'',document.baseURI);if(url.hash&&url.pathname===new URL(document.baseURI).pathname)return;e.preventDefault();e.stopImmediatePropagation();parent.postMessage({type:'gent-preview-link',url:url.href},'*');},true);
  }
  async function render(){
    if(!snapshot)return;
    const current=++revision;$('#previewStatus').textContent='Загрузка предпросмотра…';
    try{
      const file=$('#previewPage').value;if(!pages.has(file))throw Error('Страница недоступна для предпросмотра.');
      const response=await fetch('./'+file,{cache:'no-store'});if(!response.ok)throw Error('Не удалось загрузить шаблон страницы.');
      const doc=new DOMParser().parseFromString(await response.text(),'text/html');
      // Keep only the project's own static scripts. Analytics and external integrations stay disabled.
      await Promise.all([...doc.querySelectorAll('script')].map(async script=>{
        const src=script.getAttribute('src');if(!src||new URL(src,location.href).origin!==location.origin||/analytics/i.test(src)){script.remove();return;}
        const url=new URL(src,location.href);url.searchParams.set('preview','convenience1');const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw Error('Не удалось загрузить скрипт предпросмотра.');
        script.removeAttribute('src');script.removeAttribute('defer');script.textContent=(await response.text()).replace(/<\/script/gi,'<\\/script');
      }));
      doc.querySelectorAll('base,meta[http-equiv="Content-Security-Policy"]').forEach(n=>n.remove());
      const base=doc.createElement('base');base.href=new URL('./'+file,location.href).href;
      const policy=doc.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; script-src "+location.origin+" 'unsafe-inline'; style-src https: 'unsafe-inline'; img-src https: data: blob:; font-src https: data:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'";
      const script=doc.createElement('script'),search=file==='collection.html'?'?id='+encodeURIComponent($('#previewCollection').value):'';
      script.textContent='('+bootstrap.toString()+')('+JSON.stringify({...snapshot,page:file,search}).replace(/</g,'\\u003c')+');';
      doc.head.prepend(policy,base,script);
      if(current!==revision||!$('#previewDialog').open)return;
      const previous=$('#previewFrame'),frame=previous.cloneNode(false);frame.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;previous.replaceWith(frame);
      $('#previewStatus').textContent='Черновик. Заказы и отправка данных отключены. Скрытые букеты не показываются, как на сайте.';
    }catch(e){if(current===revision)$('#previewStatus').textContent=e.message;}
  }
  async function open(){
    const request=++loading,dialog=$('#previewDialog');revision++;snapshot=null;$('#previewFrame').srcdoc='';if(!dialog.open)dialog.showModal();$('#previewStatus').textContent='Подготовка черновика…';
    const controls=[$('#previewPage'),$('#previewCollection'),$('#previewRefresh')];controls.forEach(n=>n.disabled=true);
    try{const result=await adapter.snapshot();if(request!==loading||!dialog.open)return;snapshot=result;const select=$('#previewCollection'),old=select.value;select.replaceChildren(new Option('Все коллекции',''),...(snapshot.site.collections||[]).map(c=>new Option(c.title?.pl||c.title?.en,GentCollections.key(c))));if([...select.options].some(o=>o.value===old))select.value=old;await render();}catch(e){if(request===loading)$('#previewStatus').textContent=e.message;}
    finally{if(request===loading)controls.forEach(n=>n.disabled=false);}
  }
  function init(options){
    adapter=options;
    const dialog=document.createElement('dialog');dialog.id='previewDialog';dialog.className='preview-dialog';dialog.innerHTML='<div class="editor-head"><h2>Предпросмотр черновика</h2><button id="previewClose" type="button" class="secondary">Закрыть</button></div><div class="catalog-tools"><label>Страница<select id="previewPage"></select></label><label id="previewCollectionLabel" hidden>Коллекция<select id="previewCollection"></select></label><label>Экран<select id="previewWidth"><option value="desktop">Компьютер</option><option value="mobile">Телефон · 390 px</option></select></label><button type="button" id="previewRefresh" class="secondary">Обновить черновик</button></div><p id="previewStatus" role="status"></p><div class="preview-stage"><iframe id="previewFrame" title="Предпросмотр сайта" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe></div>';document.body.append(dialog);
    pages.forEach((title,file)=>$('#previewPage').add(new Option(title,file)));
    for(const id of ['publishCatalog','publishPages']){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Предпросмотр';b.onclick=open;$('#'+id).after(b);}
    $('#previewClose').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{if(dialog.open)return;loading++;revision++;$('#previewFrame').srcdoc='';});
    $('#previewRefresh').onclick=open;$('#previewPage').onchange=()=>{$('#previewCollectionLabel').hidden=$('#previewPage').value!=='collection.html';render();};$('#previewCollection').onchange=render;
    $('#previewWidth').onchange=e=>$('#previewFrame').classList.toggle('mobile',e.target.value==='mobile');
    window.addEventListener('message',e=>{if(e.source!==$('#previewFrame').contentWindow||e.data?.type!=='gent-preview-link')return;const url=new URL(e.data.url);if(url.origin!==location.origin)return;const file=url.pathname.split('/').pop()||'index.html';if(!pages.has(file))return;$('#previewPage').value=file;$('#previewCollectionLabel').hidden=file!=='collection.html';if(file==='collection.html')$('#previewCollection').value=url.searchParams.get('id')||'';render();});
  }
  return {init};
})();
