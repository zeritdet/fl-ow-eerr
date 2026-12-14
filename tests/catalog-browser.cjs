const { chromium }=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
require('../js/catalog-editing.js');
const root=process.env.CATALOG_BASELINE || path.resolve(__dirname,'..');
const copy=x=>JSON.parse(JSON.stringify(x));
let products=copy(require('../data/site.json').products), revision=1, race=false, writes=0;
const errors=[];
(async()=>{
  const browser=await chromium.launch({headless:true,channel:'chrome'});
  try{
    async function editor(){
      const context=await browser.newContext();
      await context.addInitScript(()=>{window.turnstile={render:()=>1};window.confirm=()=>true;});
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.pathname.startsWith('/api/')){
          let data={},status=200;
          if(url.pathname==='/api/admin/catalog'){
            if(req.method()==='PATCH'){
              const body=req.postDataJSON();
              if(race){products[2].price=777;revision++;race=false;}
              if(body.sha!==String(revision)){status=409;data={error:'Каталог изменён'};}
              else {CatalogEditing.validate(body.products);products=copy(body.products);revision++;writes++;data={success:true,sha:String(revision)};}
            }else data={products:copy(products),sha:String(revision)};
          }else if(url.pathname.endsWith('/orders'))data={orders:[]};
          else data={success:true};
          return route.fulfill({status,json:data});
        }
        const file=path.join(root,url.pathname==='/'?'admin.html':decodeURIComponent(url.pathname));
        if(url.hostname==='gentflowers.test'&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
        return route.fulfill({status:200,body:''});
      });
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
      await page.goto('https://gentflowers.test/admin.html');
      await page.locator('[data-view="catalog"]').click();
      await page.locator('#newProduct').waitFor({state:'visible'});
      await page.waitForFunction(()=>!document.querySelector('#newProduct').disabled);
      return page;
    }
    const a=await editor(),b=await editor();
    if(process.env.CATALOG_BASELINE){
      await a.locator('#newProduct').click();await a.locator('#productForm button:not([type])').click();
      assert.equal(await a.locator('#productEditor').evaluate(e=>e.open),true);
      await a.locator('#closeProduct').click();
      await price(a,0,111);await price(b,1,222);await publish(a);await publish(b);
      assert.match(await b.locator('#catalogMessage').innerText(),/Каталог изменён/);
      await b.locator('#reloadCatalog').click();await b.waitForFunction(()=>!document.querySelector('#reloadCatalog').disabled);
      await b.locator('#adminProducts article').nth(1).getByRole('button',{name:'Редактировать',exact:true}).click();
      assert.notEqual(await b.locator('#productForm [name="price"]').inputValue(),'222');
      console.log('REPRODUCED original: blank draft blocked; colleague save returns 409; reload discards local bouquet edit');
      return;
    }
    // A completely blank form now saves; native required validation used to prevent this.
    await a.locator('#newProduct').click();await a.locator('#productForm button:not([type])').click();
    assert.equal(await a.locator('#productEditor').evaluate(e=>e.open),false);
    await a.reload();await a.locator('[data-view="catalog"]').click();
    await a.waitForFunction(()=>document.querySelectorAll('#adminProducts article').length===9);
    // Autosave unfinished text without pressing Save; restore after reload.
    await a.locator('#adminProducts article').last().getByRole('button',{name:'Редактировать',exact:true}).click();
    await a.locator('[name="description_pl"]').fill('Незавершённый текст');
    await a.reload();await a.locator('[data-view="catalog"]').click();
    await a.locator('#adminProducts article').last().getByRole('button',{name:'Редактировать',exact:true}).click();
    assert.equal(await a.locator('[name="description_pl"]').inputValue(),'Незавершённый текст');
    assert.equal(await a.locator('#productForm [name="price"]').inputValue(),'');
    await a.locator('#closeProduct').click();
    async function price(page,index,value){await page.locator('#adminProducts article').nth(index).getByRole('button',{name:'Редактировать',exact:true}).click();await page.locator('#productForm [name="price"]').fill(String(value));await page.locator('#productForm button:not([type])').click();}
    async function publish(page){await page.locator('#publishCatalog').click();await page.waitForFunction(()=>!document.querySelector('#reloadCatalog').disabled);}
    await price(a,0,111);await price(b,1,222);
    await publish(a);assert.equal(products.length,8);assert.equal(products[0].price,111);
    race=true;await publish(b);assert.equal(products[0].price,111);assert.equal(products[1].price,222);assert.equal(products[2].price,777);
    assert.equal(await a.locator('#adminProducts article').count(),9);
    // A same-product conflict leaves local edits intact.
    await price(a,1,333);await publish(a);
    assert.match(await a.locator('#catalogMessage').innerText(),/изменён другим редактором/);
    assert.equal(products[1].price,222);
    await a.reload();await a.locator('[data-view="catalog"]').click();
    await a.locator('#adminProducts article').nth(1).getByRole('button',{name:'Редактировать',exact:true}).click();
    assert.equal(await a.locator('#productForm [name="price"]').inputValue(),'333');
    await a.locator('#closeProduct').click();
    await a.locator('#adminProducts article').nth(1).getByRole('button',{name:'Отменить мои изменения'}).click();
    await a.waitForFunction(()=>!document.querySelector('#reloadCatalog').disabled);
    await a.locator('#adminProducts article').nth(1).getByRole('button',{name:'Редактировать',exact:true}).click();
    assert.equal(await a.locator('#productForm [name="price"]').inputValue(),'222');
    await a.locator('#closeProduct').click();
    assert.equal(await a.locator('#adminProducts article').count(),9);
    assert.equal(writes,2);assert.deepEqual(errors,[]);
    console.log('PASS: blank draft, input autosave, reload recovery, ready-only publishing, two editors, SHA race retry, conflict preservation, no page errors');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
