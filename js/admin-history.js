globalThis.AdminHistory=(()=>{
  let api,page=1,nextPage=null,loading=false;
  const $=s=>document.querySelector(s),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  function name(){const value=$('#editorIdentity').value.trim();if(!value)throw Error('Укажите имя редактора в поле над рабочей областью. Оно будет записано в историю публикации.');return value;}
  async function load(reset=true){
    if(loading)return;loading=true;$('#historyMore').disabled=true;$('#historyReload').disabled=true;
    if(reset){page=1;$('#historyEntries').replaceChildren();}
    $('#historyMessage').textContent='Загрузка истории…';
    try{
      const result=await api('/api/admin/history?page='+page);if(!Array.isArray(result.entries))throw Error('Сервер не вернул историю изменений.');
      for(const entry of result.entries){
        const section=node('details');section.className='history-entry panel';
        const date=entry.date?new Date(entry.date).toLocaleString('ru-RU',{timeZone:'Europe/Warsaw'}):'Дата неизвестна';
        section.append(node('summary',date+' · '+entry.actor+' · '+({catalog:'Каталог',pages:'Страницы',external:'GitHub / Pages CMS'}[entry.scope]||'Изменения')));
        const description=node('p',entry.selfReported?'Имя указано редактором самостоятельно; вход выполнен через общую учётную запись.':'Автор записи GitHub. Подробная история внутри админки доступна для новых публикаций.');description.className='muted';section.append(description);
        for(const change of entry.changes){const item=node('article');item.className='history-change';item.append(node('strong',change.entity+' — '+change.field));const row=node('div');row.className='history-values';const before=node('div'),after=node('div');before.append(node('small','Было'),node('pre',change.before));after.append(node('small','Стало'),node('pre',change.after));row.append(before,after);item.append(row);section.append(item);}
        if(entry.total>entry.changes.length)section.append(node('p',`Изменений: ${entry.total}. Здесь показаны первые ${entry.changes.length}; полный состав доступен в записи GitHub.`));
        if(/^[a-f0-9]{40}$/.test(entry.sha)){const link=node('a','Открыть полные изменения в GitHub');link.href='https://github.com/zeritdet/fl-ow-eerr/commit/'+entry.sha;link.target='_blank';link.rel='noopener';section.append(link);}
        $('#historyEntries').append(section);
      }
      nextPage=result.nextPage;$('#historyMore').hidden=!nextPage;
      $('#historyMessage').textContent=$('#historyEntries').children.length?'Время указано по Варшаве. История содержит опубликованные изменения, а не локальные черновики.':'История публикаций пока пуста.';
    }catch(e){$('#historyMessage').textContent=e.message;}
    finally{loading=false;$('#historyMore').disabled=false;$('#historyReload').disabled=false;}
  }
  function init(request){
    api=request;const label=node('label','Имя редактора (указывается самостоятельно)');label.className='editor-identity';const input=node('input');input.id='editorIdentity';input.maxLength=80;input.placeholder='Например, Владислав';try{input.value=localStorage.getItem('gent-editor-name')||'';}catch{}input.oninput=()=>{try{localStorage.setItem('gent-editor-name',input.value.trim());}catch{}};label.append(input);$('.workspace .toolbar').after(label);
    $('#historyReload').onclick=()=>load(true);$('#historyMore').onclick=()=>{if(nextPage){page=nextPage;load(false);}};
  }
  return {init,name,load};
})();
