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
