(() => {
  const S=PageSchema;
  function render(data,lang) {
    const file=window.GentPreviewPage||(location.pathname.includes("/kolekcja/")?"collection":null)||location.pathname.split('/').pop()||'index.html';
    const page=S.pages.find(p=>p.id!=='shared'&&p.url==='./'+(file.endsWith('.html')?file:file+'.html'));
    if(!page)return;
    const tr=value=>typeof value==='string'?value:(value?.[lang]||value?.pl||value?.en||'');
    if(['terms','privacy'].includes(page.id)) {
      for(const f of page.groups.flatMap(g=>g.fields)) {
        const value=S.get(data,f.path),target=document.querySelectorAll(f.selector)[f.index];
        // Retain original inline links and formatting until this paragraph changes.
        if(value!==undefined&&target&&target.textContent!==value)target.textContent=value;
      }
    }
    let root=document.querySelector('#pageContentBlocks');
    if(!root){root=document.createElement('div');root.id='pageContentBlocks';root.className='cms-extra-root';const footer=document.querySelector('#footer,.legal-footer,.legal-back');if(footer)footer.before(root);else document.querySelector('main').append(root);}
    root.replaceChildren();
    const element=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
    for(const block of data.page_blocks?.[page.id]||[]) {
      const section=element('section');section.className='cms-extra-section';
      if(tr(block.title))section.append(element('h2',tr(block.title)));
      if(block.type==='image'&&block.image&&S.imagePath(block.image)){const img=element('img');img.src=window.GentPreviewImages?.[block.image]||block.image;img.alt=tr(block.alt);img.loading='lazy';section.append(img);}
      else {if(tr(block.body))section.append(element('p',tr(block.body)));if(block.type==='cta'&&block.url&&S.url(block.url)){const a=element('a',tr(block.label));a.className='button';a.href=block.url;section.append(a);}}
      root.append(section);
    }
  }
  window.PageContent={render};
  if(document.querySelector('.legal-page'))fetch('./data/site.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Page content unavailable');return r.json();}).then(data=>render(data,'pl')).catch(e=>console.error(e.message));
})();
