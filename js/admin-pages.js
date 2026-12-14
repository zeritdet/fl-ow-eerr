(() => {
  const S=PageSchema, $=s=>document.querySelector(s), copy=x=>structuredClone(x);
  const storageKey='gent-pages-draft-v1';
  let api, attachPhoto, content=null, base=null, sha='', selected='home', language='pl', busy=false;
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
    if(selected==='home')renderCollections(editor);
    if(selected!=='shared') {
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
    // Collection links remain part of the existing catalog structure.
    const section=node('details',undefined,'page-editor-section');section.append(node('summary','Карточки коллекций'),node('p','Фотографии, названия и ссылки трёх коллекций на главной.','muted'));
    for(const f of S.fields.filter(f=>f.path.startsWith('collections.')))field(section,f,content.values[f.path],v=>content.values[f.path]=v);
    editor.append(section);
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
          content=merged;base=copy(merged);sha=result.sha;localStorage.removeItem(storageKey);render();message('Страницы сохранены в GitHub. На сайте они появятся после завершения развёртывания Cloudflare Pages.');break;
        } catch(e) {if(e.status!==409||attempt===2)throw e;}
      }
    }catch(e){message(e.message);}
    finally{busy=false;$('#pagesEditor').inert=false;$('#pagesNavigation').inert=false;$('#pagesLanguage').disabled=false;status();}
  }
  window.AdminPages={
    init(options){api=options.api;attachPhoto=options.attachPhoto;$('#reloadPages').onclick=load;$('#publishPages').onclick=publish;$('#pagesLanguage').onchange=e=>{language=e.target.value;render();};window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});},
    async open(){if(content)return;try{const saved=JSON.parse(localStorage.getItem(storageKey)||'null');if(saved?.content?.values&&saved?.content?.blocks&&saved?.base?.values&&saved?.base?.blocks&&saved.sha){({content,base,sha}=saved);render();message('Восстановлен черновик из этого браузера.');return;}}catch{message('Не удалось прочитать сохранённый черновик.');}await load();}
  };
})();
