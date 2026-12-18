(() => {
  const S=PageSchema, $=s=>document.querySelector(s), copy=x=>structuredClone(x);
  const storageKey='gent-pages-draft-v1';
  let api, attachPhoto, onPublished, onMembers, content=null, base=null, sha='', selected='home', language='pl', busy=false;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const dirty=()=>content&&!equal(content,base);
  const message=text=>$('#pagesMessage').textContent=text;
  function status() {
    $('#publishPages').disabled=busy||!dirty();
    $('#reloadPages').disabled=busy;
    $('#pagesState').textContent=busy?'Подождите…':dirty()?'Есть неопубликованные изменения':'Все изменения опубликованы';
  }
  function save() {
    try {localStorage.setItem(storageKey,JSON.stringify({content,base,sha}));message('Черновик сохранён в этом браузере. Нажмите «Опубликовать страницы», чтобы обновить сайт.');}
    catch {message('Не удалось сохранить черновик в браузере. Не закрывайте вкладку до публикации.');}
    status();
  }
  function node(tag,text,cls) {const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
  function button(text,action) {const b=node('button',text,'secondary');b.type='button';b.onclick=action;return b;}
  function field(parent, f, value, update) {
    const label=node('label',f.label), input=node(f.type==='pair'||f.selector?'textarea':'input');
    input.dataset.path=f.path||'';
    if(f.type==='pair') {input.rows=['Описание','Текст','Текст о студии','Условия доставки','Условия оплаты'].includes(f.label)?5:2; input.value=typeof value==='string'?value:value?.[language]||'';}
    else {if(input.tagName==='INPUT')input.type=f.type==='email'?'email':'text';else input.rows=4;input.value=value||'';}
    input.maxLength=20000;
    input.oninput=()=>{value=f.type==='pair'?{pl:typeof value==='string'?value:value?.pl||'',en:typeof value==='string'?value:value?.en||'',[language]:input.value}:input.value;update(value);save();};
    label.append(input);parent.append(label);
    if(f.type==='image')attachPhoto(input,{container:$('#pagesEditor'),onChange:()=>input.dispatchEvent(new Event('input',{bubbles:true})),onBusy:value=>{busy=value;$('#pagesNavigation').inert=value;$('#pagesLanguage').disabled=value;status();},message:'Фото загружено. Опубликуйте страницы, чтобы показать его на сайте.'});
    return input;
  }
  function render() {
    const page=S.pages.find(p=>p.id===selected), editor=$('#pagesEditor');editor.replaceChildren();
    $('#pageHeading').textContent=page.title;$('#openPage').href=page.url;
    $('#pagesLanguage').closest('label').hidden=['terms','privacy'].includes(selected);
    $('#pagesNavigation').replaceChildren(...S.pages.map(p=>{const b=button(p.title,()=>{selected=p.id;render();});b.classList.toggle('active',p.id===selected);if(p.id===selected)b.setAttribute('aria-current','page');return b;}));
    if(!content){status();return;}
    for(const [index,g] of page.groups.entries()) {
      const section=node('details',undefined,'page-editor-section');section.open=index===0;section.append(node('summary',g.title));
      for(const f of g.fields.filter(f=>!['story.image','story.alt'].includes(f.path)))field(section,f,content.values[f.path]??f.default,(value)=>content.values[f.path]=value);
      editor.append(section);
    }
    if(selected==='about')renderStoryGallery(editor);
    if(selected==='shop')editor.append(node('p','Букеты, цены и наличие редактируются во вкладке «Каталог».','muted'));
    if(selected==='home')editor.append(button('Управлять коллекциями',()=>{selected='collections';render();}));
    if(selected==='collections')renderCollections(editor);
    if(!['shared','collections'].includes(selected)) {
      const blocks=content.blocks[selected]||[], area=node('details',undefined,'page-editor-section');area.open=true;area.append(node('summary','Дополнительные блоки'),node('p','Появятся внизу выбранной страницы, перед подвалом. Порядок можно изменить.','muted'));
      blocks.forEach((block,i)=>{
        const card=node('article',undefined,'page-block');card.append(node('h4',`${i+1}. ${{text:'Текст',image:'Фотография',cta:'Текст с кнопкой'}[block.type]}`));
        const controls=node('div',undefined,'catalog-tools');
        const move=offset=>{[blocks[i],blocks[i+offset]]=[blocks[i+offset],blocks[i]];save();render();};
        const up=button('Выше',()=>move(-1)), down=button('Ниже',()=>move(1));up.disabled=i===0;down.disabled=i===blocks.length-1;
        controls.append(up,down,button('Удалить блок',()=>{if(confirm('Удалить этот блок из черновика?')){blocks.splice(i,1);save();render();}}));card.append(controls);
        const fields=[{path:'title',label:'Заголовок',type:'pair'}];
        if(block.type!=='image')fields.push({path:'body',label:'Текст',type:'pair'});
        if(block.type==='image')fields.push({path:'image',label:'Фотография',type:'image'},{path:'alt',label:'Описание фотографии',type:'pair'});
        if(block.type==='cta')fields.push({path:'label',label:'Текст кнопки',type:'pair'},{path:'url',label:'Куда ведёт кнопка',type:'url'});
        for(const f of fields)field(card,f,block[f.path],v=>block[f.path]=v);
        area.append(card);
      });
      const tools=node('div',undefined,'catalog-tools');
      for(const [type,label] of [['text','Добавить текст'],['image','Добавить фото'],['cta','Добавить кнопку']]) {
        const add=button(label,()=>{const empty=()=>({pl:'',en:''});(content.blocks[selected]??=[]).push({id:crypto.randomUUID(),type,title:empty(),body:empty(),alt:empty(),label:empty(),image:'',url:''});save();render();$('#pagesEditor .page-block:last-of-type')?.scrollIntoView({block:'nearest'});});add.disabled=blocks.length>=40;tools.append(add);
      }
      area.append(tools);editor.append(area);
    }
    status();
  }
  function renderStoryGallery(editor) {
    const photos=copy(content.values['story.gallery']??S.storyPhotos({story:{image:content.values['story.image'],alt:content.values['story.alt']}}));
    const section=node('details',undefined,'page-editor-section');section.open=true;section.id='storyGalleryEditor';
    section.append(node('summary','Карусель фотографий'),node('p','Фото слева от текста «О нас». Первое фото открывается по умолчанию. Можно добавить до 20 фотографий. Удаление из карусели не удаляет файл из медиатеки.','muted'));
    const commit=()=>{content.values['story.gallery']=copy(photos);save();};
    photos.forEach((photo,index)=>{
      const card=node('article',undefined,'page-block');card.append(node('h4',`Фото ${index+1}`));
      const controls=node('div',undefined,'catalog-tools');
      const move=offset=>{[photos[index],photos[index+offset]]=[photos[index+offset],photos[index]];commit();render();};
      const up=button('Выше',()=>move(-1)),down=button('Ниже',()=>move(1));up.disabled=index===0;down.disabled=index===photos.length-1;
      controls.append(up,down,button('Убрать фото',()=>{photos.splice(index,1);commit();render();}));card.append(controls);
      field(card,{path:`story-photo-${index}`,label:'Фотография',type:'image'},photo.image,value=>{photo.image=value;commit();});
      field(card,{path:`story-alt-${index}`,label:'Описание фотографии',type:'pair'},photo.alt,value=>{photo.alt=value;commit();});
      section.append(card);
    });
    if(!photos.length)section.append(node('p','Фотографий нет. На странице будет показан только текст.','muted'));
    const add=button('Добавить фото в карусель',()=>{photos.push({image:'',alt:{pl:'',en:''}});commit();render();$('#storyGalleryEditor .page-block:last-of-type')?.scrollIntoView({block:'nearest'});});add.disabled=photos.length>=20;section.append(add);editor.append(section);
  }
  function renderCollections(editor) {
    const list=content.values.collections;
    if(!Array.isArray(list)){editor.append(node('p','Обновите Worker и загрузите опубликованную версию, чтобы управлять коллекциями.'));return;}
    const tools=node('div',undefined,'catalog-tools');
    const add=button('Создать коллекцию',()=>{const id='collection-'+crypto.randomUUID();list.push({id,title:{pl:'',en:''},subtitle:{pl:'',en:''},alt:{pl:'',en:''},image:'',url:'./collection.html?id='+id});save();render();$('#pagesEditor details:last-of-type')?.scrollIntoView({block:'nearest'});});add.disabled=list.length>=50;tools.append(add);editor.append(tools);
    editor.append(node('p','Первые три коллекции показываются на главной, все — на странице Kolekcje. Без собственной фотографии используется фото первого букета коллекции. Букеты добавляются через «Каталог → Редактировать → Коллекции». Сохраните изменения кнопкой «Опубликовать страницы».','muted'));
    if(!list.length)editor.append(node('p','Коллекций пока нет. Создайте первую коллекцию.','muted'));
    list.forEach((c,index)=>{
      const card=node('details',undefined,'page-editor-section collection-editor');card.open=!c.title.pl||list.length===1;
      const title=node('summary',c.title[language]||c.title.pl||'Новая коллекция');card.append(title);
      const controls=node('div',undefined,'catalog-tools');
      const move=offset=>{[list[index],list[index+offset]]=[list[index+offset],list[index]];save();render();};
      const up=button('Выше',()=>move(-1)),down=button('Ниже',()=>move(1));up.disabled=index===0;down.disabled=index===list.length-1;
      controls.append(button('Букеты коллекции',()=>onMembers(c.id)),up,down,button('Удалить коллекцию',()=>{if(confirm('Удалить коллекцию «'+(c.title.pl||'Без названия')+'»? После публикации её ссылки перестанут открываться. Букеты останутся в каталоге, фотографии — в медиатеке.')){list.splice(index,1);save();render();}}));card.append(controls);
      for(const f of [{path:'title',label:'Название коллекции',type:'pair'},{path:'subtitle',label:'Подпись на карточке',type:'pair'},{path:'image',label:'Фотография коллекции',type:'image'},{path:'alt',label:'Описание фотографии',type:'pair'},{path:'description',label:'Описание',type:'pair'}])field(card,{...f,path:'collection-'+c.id+'-'+f.path},c[f.path],v=>{c[f.path]=v;if(f.path==='title')title.textContent=v[language]||v.pl||'Новая коллекция';});
      card.append(button('Убрать фотографию',()=>{c.image='';save();render();}));
      const link=node('a','Открыть коллекцию на сайте');link.href=c.url;link.target='_blank';link.rel='noopener';card.append(link);editor.append(card);
    });
  }
  async function load() {
    if(busy)return;
    if(dirty()&&!confirm('Загрузить опубликованную версию и отменить неопубликованные изменения страниц?'))return;
    busy=true;status();message('Загружаем страницы…');
    try {const result=await api('/api/admin/pages');if(!result.sha||!result.content?.values||!result.content?.blocks)throw Error('Сервер не вернул содержимое страниц');content=copy(result.content);base=copy(content);sha=result.sha;localStorage.removeItem(storageKey);render();message('Выберите страницу и язык. Изменения появятся на сайте после публикации.');}
    catch(e){message(e.message);}
    finally{busy=false;status();}
  }
  async function publish() {
    if(busy||!dirty())return;
    try {S.validate(content);}catch(e){message(e.message);return;}
    busy=true;$('#pagesEditor').inert=true;$('#pagesNavigation').inert=true;$('#pagesLanguage').disabled=true;status();message('Сохраняем страницы…');
    try {
      // Merge only the fields this editor changed; preserve unrelated catalog and page edits.
      for(let attempt=0;attempt<3;attempt++) {
        const latest=await api('/api/admin/pages'), merged=copy(latest.content);
        for(const group of ['values','blocks'])for(const key of new Set([...Object.keys(base[group]),...Object.keys(content[group])])) {
          if(equal(base[group][key],content[group][key]))continue;
          if(!equal(base[group][key],latest.content[group][key])&&!equal(content[group][key],latest.content[group][key]))throw Error('Эта часть страницы уже изменена другим редактором. Ваш черновик сохранён. Согласуйте изменения перед загрузкой опубликованной версии.');
          merged[group][key]=copy(content[group][key]);
        }
        try {
          const result=await api('/api/admin/pages',{method:'PATCH',body:JSON.stringify({sha:latest.sha,content:merged})});
          if(!result.success||!result.sha)throw Error('Сохранение не подтверждено. Черновик сохранён; повторите публикацию для проверки.');
          content=merged;base=copy(merged);sha=result.sha;localStorage.removeItem(storageKey);onPublished?.(content.values.collections);render();message('Страницы сохранены в GitHub. На сайте они появятся после завершения развёртывания Cloudflare Pages.');break;
        } catch(e) {if(e.status!==409||attempt===2)throw e;}
      }
    }catch(e){message(e.message);}
    finally{busy=false;$('#pagesEditor').inert=false;$('#pagesNavigation').inert=false;$('#pagesLanguage').disabled=false;status();}
  }
  async function migrateCollectionsDraft(){
    if(Array.isArray(content.values.collections))return;
    const latest=await api('/api/admin/pages');
    if(!Array.isArray(latest.content?.values?.collections))throw Error('Обновите Worker для управления коллекциями. Черновик сохранён.');
    const before=copy(latest.content.values.collections),after=copy(before);
    for(const key of Object.keys(content.values).filter(k=>k.startsWith('collections.'))){
      if(equal(content.values[key],base.values[key]))continue;
      const [,index,field]=key.split('.');
      if(!after[index]||!equal(before[index][field],base.values[key]))throw Error('Коллекции изменились с момента создания старого черновика. Сохраните нужный текст отдельно перед загрузкой опубликованной версии.');
      after[index][field]=copy(content.values[key]);
    }
    for(const state of [base,content])for(const key of Object.keys(state.values))if(key.startsWith('collections.'))delete state.values[key];
    base.values.collections=before;content.values.collections=after;
    localStorage.setItem(storageKey,JSON.stringify({content,base,sha}));
  }
  window.AdminPages={
    preview(site){const result=copy(site);if(!content)return result;for(const [path,value] of Object.entries(content.values))if(!equal(value,base.values[path]))PageSchema.set(result,path,copy(value));result.page_blocks={...(result.page_blocks||{})};for(const [id,blocks] of Object.entries(content.blocks))if(!equal(blocks,base.blocks[id]))result.page_blocks[id]=copy(blocks);return result;},
    init(options){api=options.api;attachPhoto=options.attachPhoto;onPublished=options.onPublished;onMembers=options.onMembers;$('#reloadPages').onclick=load;$('#publishPages').onclick=publish;$('#pagesLanguage').onchange=e=>{language=e.target.value;render();};window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});},
    async open(){if(content)return;try{const saved=JSON.parse(localStorage.getItem(storageKey)||'null');if(saved?.content?.values&&saved?.content?.blocks&&saved?.base?.values&&saved?.base?.blocks&&saved.sha){({content,base,sha}=saved);await migrateCollectionsDraft();render();message('Восстановлен черновик из этого браузера.');return;}}catch(e){message(e.message||'Не удалось прочитать сохранённый черновик.');return;}await load();}
  };
})();
