const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),copy=structuredClone;
let site=JSON.parse(fs.readFileSync(path.join(root,'data/site.json'),'utf8')),revision=1,writes=0,race=false;
const errors=[],env={GITHUB_TOKEN:'test',ADMIN_SESSION_SECRET:'test-session-secret',DB:{prepare:()=>({all:async()=>({results:[]})})}};
const context=vm.createContext({console,crypto,TextEncoder,TextDecoder,Request,Response,Headers,atob,btoa,structuredClone,URL,Set,Map,Uint8Array,fetch:async(url,options={})=>{
  assert.ok(String(url).startsWith('https://api.github.com/'));
  if(String(url).includes('/contents/media')) {
    if(options.method==='PUT')return Response.json({content:{sha:'photo'}});
    return Response.json([{type:'file',name:'tulip.png'}]);
  }
  if(options.method==='PUT') {
    const body=JSON.parse(options.body);
    if(race){site.products[0].price+=1;revision++;race=false;}
    if(body.sha!==String(revision))return Response.json({error:'Conflict'},{status:409});
    site=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));revision++;writes++;
    return Response.json({content:{sha:String(revision)},commit:{sha:'commit'}});
  }
  return Response.json({encoding:'base64',sha:String(revision),content:Buffer.from(JSON.stringify(site)).toString('base64')});
}});
vm.runInContext(fs.readFileSync(path.join(root,'cloudflare-worker/index.js'),'utf8').replace('export default {','globalThis.worker = {'),context);
(async()=>{
  const cookie='gf_admin_session='+await context.makeSession(env);
  async function api(method,body,auth=true,origin='https://gentflowers.com') {
    return context.worker.fetch(new Request('https://worker.test/api/admin/pages',{method,headers:{Origin:origin,'Content-Type':'application/json',...(auth?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);
  }
  assert.equal((await api('GET',null,false)).status,401);
  assert.equal((await api('PATCH',{},true,'https://bad.test')).status,403);
  const initial=await (await api('GET')).json();
  const bad=copy(initial);bad.content.values['products']=[];
  assert.equal((await api('PATCH',bad)).status,400);
  const unsafe=copy(initial);unsafe.content.values['hero_button.url']='javascript:alert(1)';
  assert.equal((await api('PATCH',unsafe)).status,400);
  const stale=copy(initial);stale.sha='old';assert.equal((await api('PATCH',stale)).status,409);
  console.log('Worker validation passed; launching Chrome');
  const browser=await chromium.launch({headless:true,channel:'chrome'});
  try {
    async function editor() {
      const ctx=await browser.newContext();
      await ctx.addInitScript(()=>{window.turnstile={render:()=>1};window.confirm=()=>true;});
      await ctx.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.pathname.startsWith('/api/')) {
          const headers=new Headers(req.headers());headers.set('Origin','https://gentflowers.com');headers.set('Cookie',cookie);
          const response=await context.worker.fetch(new Request(req.url(),{method:req.method(),headers,...(req.postData()?{body:req.postData()}:{} )}),env);
          if(response.status!==200)console.log('API',url.pathname,response.status);return route.fulfill({status:response.status,body:await response.text(),contentType:'application/json'});
        }
        if(url.hostname==='gentflowers.com') {
          if(url.pathname==='/data/site.json')return route.fulfill({json:site});
          const file=path.join(root,decodeURIComponent(url.pathname));
          if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
        }
        return route.fulfill({body:''});
      });
      const page=await ctx.newPage();page.on('pageerror',e=>(errors.push(e.message),console.log('BROWSER ERROR',e.message)));await page.goto('https://gentflowers.com/admin.html');await page.locator('[data-view="pages"]').click();await page.locator('[data-path="texts.heroTitle"]').waitFor();return page;
    }
    const a=await editor();console.log('Editor loaded');
    await a.locator('[data-path="texts.heroTitle"]').fill('Nowy nagłówek');
    await a.locator('#pagesLanguage').selectOption('en');await a.locator('[data-path="texts.heroTitle"]').fill('New heading');
    await a.reload();await a.locator('[data-view="pages"]').click();assert.equal(await a.locator('[data-path="texts.heroTitle"]').inputValue(),'Nowy nagłówek');
    await a.getByRole('button',{name:'Добавить текст',exact:true}).click();await a.locator('.page-block [data-path="title"]').fill('Nowy blok');await a.locator('.page-block [data-path="body"]').fill('<img src=x onerror=alert(1)>');
    await a.getByRole('button',{name:'Добавить фото',exact:true}).click();
    await a.locator('.page-block').last().getByRole('button',{name:'Медиатека',exact:true}).click();await a.locator('.page-block').last().getByLabel('Выберите фото').selectOption('/media/tulip.png');
    console.log('Testing second editor');const b=await editor();await b.locator('#pagesNavigation').getByRole('button',{name:'О нас',exact:true}).click();await b.locator('[data-path="texts.storyTitle"]').fill('Historia');await b.locator('#publishPages').click();await b.locator('#pagesMessage').filter({hasText:'Страницы сохранены'}).waitFor();
    await a.locator('.page-block').last().locator('input[type="file"]').setInputFiles(path.join(root,'media/flowerforhome.png'));
    await a.waitForFunction(()=>/^\/media\/gf-.*\.webp$/.test(document.querySelector('.page-block:last-of-type [data-path="image"]').value));
    await a.locator('.page-block').last().getByRole('button',{name:'Выше',exact:true}).click();
    assert.equal(await a.locator('.page-block').first().locator('h4').textContent(),'1. Фотография');
    const oldPrice=site.products[0].price;race=true;
    await a.locator('#publishPages').click();await a.locator('#pagesMessage').filter({hasText:'Страницы сохранены'}).waitFor();
    assert.equal(site.texts.heroTitle.pl,'Nowy nagłówek');assert.equal(site.texts.heroTitle.en,'New heading');assert.equal(site.texts.storyTitle.pl,'Historia');assert.equal(site.products[0].price,oldPrice+1);
    const storefront=await a.context().newPage();storefront.on('pageerror',e=>(errors.push(e.message),console.log('BROWSER ERROR',e.message)));await storefront.goto('https://gentflowers.com/index.html');await storefront.locator('#pageContentBlocks h2').first().waitFor();assert.equal(await storefront.locator('.hero h1').textContent(),'Nowy nagłówek');assert.equal(await storefront.locator('#pageContentBlocks img').count(),1);assert.equal(await storefront.locator('#pageContentBlocks p img').count(),0);
    await storefront.locator('[data-lang="en"]').click();assert.equal(await storefront.locator('.hero h1').textContent(),'New heading');
    await storefront.evaluate(()=>localStorage.setItem('gent-language','pl'));await storefront.goto('https://gentflowers.com/about.html');await storefront.locator('#story h2').filter({hasText:'Historia'}).waitFor();assert.equal(await storefront.locator('#pageContentBlocks .cms-extra-section').count(),0);
    // The same field must conflict, preserving the second editor's local draft.
    await b.locator('#pagesNavigation').getByRole('button',{name:'Главная',exact:true}).click();await b.locator('[data-path="texts.heroTitle"]').fill('Conflicting title');await b.locator('#publishPages').click();await b.locator('#pagesMessage').filter({hasText:'уже изменена'}).waitFor();assert.equal(site.texts.heroTitle.pl,'Nowy nagłówek');
    await a.locator('#pagesNavigation').getByRole('button',{name:'Правила магазина',exact:true}).click();await a.locator('[data-path="'+context.PageSchema.pages.find(p=>p.id==='terms').groups[0].fields.find(f=>f.selector==='.legal-page h1').path+'"]').fill('Nowy regulamin');await a.locator('#publishPages').click();await a.locator('#pagesMessage').filter({hasText:'Страницы сохранены'}).waitFor();await storefront.goto('https://gentflowers.com/regulamin.html');await storefront.locator('h1').filter({hasText:'Nowy regulamin'}).waitFor();
    await a.locator('#pagesNavigation').getByRole('button',{name:'Контакты',exact:true}).click();
    await a.locator('[data-path="pages.contacts.body"]').fill('Kontakt PL');
    await a.locator('#pagesLanguage').selectOption('en');await a.locator('[data-path="pages.contacts.body"]').fill('Contact EN');
    await a.locator('[data-path="pages.contacts.telegram"]').fill('https://t.me/example');
    await a.locator('#publishPages').click();await a.locator('#pagesMessage').filter({hasText:'Страницы сохранены'}).waitFor();
    await storefront.goto('https://gentflowers.com/contacts.html');await storefront.locator('[data-page-copy]').filter({hasText:'Kontakt PL'}).waitFor();
    await storefront.locator('[data-lang="en"]').click();assert.equal(await storefront.locator('[data-page-copy]').textContent(),'Contact EN');
    await storefront.locator('[data-lang="pl"]').click();assert.equal(await storefront.locator('[data-page-telegram]').count(),1);
    await a.locator('#pagesLanguage').selectOption('pl');await a.locator('#pagesNavigation').getByRole('button',{name:'Главная',exact:true}).click();
    await a.screenshot({path:path.join(root,'tests/pages-desktop.png'),fullPage:true});await a.setViewportSize({width:390,height:844});assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await a.screenshot({path:path.join(root,'tests/pages-mobile.png'),fullPage:true});
    assert.deepEqual(errors,[]);console.log('PASS: authorization, validation, conflicts, autosave, PL/EN, media library, blocks, publication, catalog preservation, legal text, mobile layout; writes='+writes);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

