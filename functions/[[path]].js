import site from '../data/site.json';
import assets from '../data/seo-assets.json';

const origin = 'https://gentflowers.com';
const pages = ['/', '/shop', '/collection', '/about', '/contacts', '/delivery'];
const key = p => p.product_key || p.name.pl;
const cid = c => c.id?.trim() || new URL(c.url || '', origin).searchParams.get('id');
const live = site.products.filter(p => p.availability !== 'hidden');
const assigned = c => live.filter(p => p.collections?.includes(cid(c)));
const collections = site.collections.filter(c => cid(c) && assigned(c).length);
const esc = str => String(str ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json = value => JSON.stringify(value).replace(/</g,'\\u003c');
const localized = (path,en) => en ? '/en'+path : path;
const absolute = path => new URL(path,origin).href;
const translate = (v,en) => typeof v==='string' ? v : (en && v?.en) || v?.pl || '';
// The CMS key survives a rename. Use a reversible suffix for new keys, including non-Latin names.
function slug(map,id) {
  if (Object.hasOwn(map,id)) return map[id];
  const hint = id.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,32);
  const suffix = btoa(String.fromCharCode(...new TextEncoder().encode(id))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  return (hint || 'item')+'--'+suffix;
}
const products = Object.fromEntries(live.map(p=>[key(p),'/bukiet/'+slug(assets.products,key(p))]));
const groups = Object.fromEntries(collections.map(c=>[cid(c),'/kolekcja/'+slug(assets.collections,cid(c))]));
const links = [...pages,...Object.values(products),...Object.values(groups)];
const headers = {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','Strict-Transport-Security':'max-age=31536000'};
const metadata = {
  '/':['Flower delivery in Wrocław | Gent Flowers','Choose a bouquet, wrapping and a delivery time in Wrocław. Add a gift message and pay the courier on delivery.'],
  '/shop':['Bouquets for delivery in Wrocław | Gent Flowers','Browse roses, tulips and seasonal bouquets. Choose a colour, size and wrapping for delivery in Wrocław.'],
  '/collection':['Flower collections in Wrocław | Gent Flowers','Explore flower collections by occasion and choose a bouquet for delivery in Wrocław.'],
  '/about':['Our Wrocław flower studio | Gent Flowers','Meet the students behind Gent Flowers and discover how we make bouquets in Wrocław.'],
  '/delivery':['Flower delivery and payment in Wrocław | Gent Flowers','Check the next delivery time, how we confirm delivery charges and when you pay the courier.'],
  '/contacts':['Contact our Wrocław florist | Gent Flowers','Call or message Gent Flowers about bouquets, delivery times and orders in Wrocław.']
};
function sitemap(){
  const all=[...links,...links.map(x=>localized(x,true)),'/regulamin','/polityka-prywatnosci'];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+all.map(x=>'<url><loc>'+esc(origin+x)+'</loc></url>').join('\n')+'\n</urlset>';
}
function prices(p) {
  return p.quantity_variants?.length ? p.quantity_variants.map(v=>v.price) : [p.price];
}
function render(html,path,en,p,c) {
  const tr=v=>translate(v,en), say=(pl,english)=>en?english:pl;
  const href=x=>localized(x,en), canonical=origin+href(path);
  const money=n=>Number(n).toLocaleString(en?'en-GB':'pl-PL',{maximumFractionDigits:2})+' zł';
  const price=item=>(new Set(prices(item)).size>1?say('Od ','From '):'')+money(Math.min(...prices(item)));
  const label=p?tr(p.name):c?tr(c.title):'';
  const cover=p||c;
  const photo=cover?.image||(c&&assigned(c)[0]?.image)||site.hero.image;
  const title=cover?label+' – '+say('kwiaty z dostawą, Wrocław','flower delivery in Wrocław')+' | Gent Flowers':en?metadata[path][0]:html.match(/<title>([^<]+)/)[1];
  const description=cover?[label,p?price(p):'',tr(cover.description)||tr(cover.subtitle)].filter(Boolean).join(' · ').slice(0,157):en?metadata[path][1]:html.match(/name="description" content="([^"]*)"/)[1];
  const image=(src,alt,sizes,priority=false)=>{
    const a=assets.images[src];
    return '<img alt="'+esc(alt)+'" '+(priority?'fetchpriority="high"':'loading="lazy"')+(a?' width="'+a.width+'" height="'+a.height+'" srcset="'+esc(a.srcset)+'" sizes="'+sizes+'"':'')+' src="'+esc(a?.src||src)+'">';
  };
  const data={products,groups,collection:c?cid(c):null,product:p?key(p):null,path,images:assets.images};
  const tags=[
    '<title>'+esc(title)+'</title>',
    '<meta name="description" content="'+esc(description)+'">',
    '<link rel="canonical" href="'+esc(canonical)+'">',
    ...['pl','en','x-default'].map(k=>'<link rel="alternate" hreflang="'+k+'" href="'+esc(origin+localized(path,k==='en'))+'">'),
    ...Object.entries({'og:type':p?'product':'website','og:site_name':'Gent Flowers','og:title':title,'og:description':description,'og:url':canonical,'og:locale':en?'en_GB':'pl_PL','og:image':absolute(photo),'og:image:alt':tr(cover?.alt)||label||tr(site.hero.image_alt),'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,'twitter:image':absolute(photo),'twitter:image:alt':tr(cover?.alt)||label||tr(site.hero.image_alt)}).map(([k,v])=>'<meta '+(k.startsWith('og:')?'property':'name')+'="'+k+'" content="'+esc(v)+'">'),
    '<script id="gf-routes" type="application/json">'+json(data)+'</script>'
  ];
  if(assets.images[photo])for (const dim of ['width','height'])tags.push('<meta property="og:image:'+dim+'" content="'+assets.images[photo][dim]+'">');
  const schema=obj=>tags.push('<script type="application/ld+json">'+json({'@context':'https://schema.org',...obj})+'</script>');
  if(cover) {
    const crumbs=[['/',say('Start','Home')],p?['/shop',say('Katalog','Shop')]:['/collection',say('Kolekcje','Collections')],[path,label]];
    schema({'@type':'BreadcrumbList',itemListElement:crumbs.map(([x,name],i)=>({'@type':'ListItem',position:i+1,name,item:origin+href(x)}))});
  }
  if(p){
    const variants=p.quantity_variants?.length?p.quantity_variants:[{price:p.price}];
    schema({'@type':'Product',name:label,url:canonical,sku:key(p),image:absolute(p.image),description:tr(p.description)||tr(p.subtitle)||label,brand:{'@type':'Brand',name:'Gent Flowers'},offers:variants.map(v=>({'@type':'Offer',url:canonical,name:v.count?label+' · '+v.count:label,priceCurrency:'PLN',price:v.price,availability:'https://schema.org/'+(p.availability==='out'?'OutOfStock':'InStock')}))});
  }
  const list=c?assigned(c):path==='/'?live.filter(i=>i.availability!=='out').slice(0,4):path==='/shop'?live:[];
  if(list.length||path==='/collection'){
    const targets=list.length?list.map(i=>products[key(i)]):Object.values(groups);
    schema({'@type':'ItemList',itemListElement:targets.map((x,i)=>({'@type':'ListItem',position:i+1,url:origin+href(x)}))});
  }
  html=html.replace(/<html lang="pl"/,'<html lang="'+say('pl','en')+'"').replace('<head>','<head>\n<base href="/">')
    .replace(/<title>.*?<\/title>|<meta (?:name="(?:description|twitter:[^"]+)"|property="og:[^"]+")[^>]*>|<link rel="canonical"[^>]*>/g,'')
    .replace('</head>',()=>tags.join('\n')+'\n</head>');
  if(c){
    html=html.replace(/<section [^>]*id="collectionOverview"[\s\S]*?<\/section>/,'<div id="collectionOverview" hidden></div>')
      .replace('class="collection-hero stack-panel" hidden','class="collection-hero stack-panel"')
      .replace('<h2 id="collectionTitle">Kolekcja</h2>',()=>'<h1 id="collectionTitle">'+esc(label)+'</h1>')
      .replace('<p id="collectionDescription"></p>',()=>'<p id="collectionDescription">'+esc(tr(c.description)||tr(c.subtitle))+'</p>')
      .replace(/<img id="collectionCover"[^>]*>/,()=>image(photo,tr(c.alt)||label,'(max-width:760px) 90vw, 480px',true).replace('<img ','<img id="collectionCover" '))
      .replace('id="shop" hidden','id="shop"');
  }
  if(p){
    const desc=tr(p.description),subtitle=tr(p.subtitle);
    const variants=(p.quantity_variants||[]).map(v=>'<li>'+v.count+say(' kwiatów',' flowers')+' · '+esc(money(v.price))+'</li>').join('');
    const detail='<article id="bouquet-page" class="section">'+image(p.image,tr(p.alt)||label,'(max-width:760px) 90vw, 520px',true)+
      '<div><a href="'+href('/shop')+'">← '+say('Katalog bukietów','Bouquet catalogue')+'</a><h1>'+esc(label)+'</h1><strong>'+esc(price(p))+'</strong><p>'+esc(subtitle)+'</p><p>'+esc(desc)+'</p>'+
      (variants?'<details><summary>'+say('Liczba kwiatów i ceny','Stem counts and prices')+'</summary><ul>'+variants+'</ul></details>':'')+
      '<button type="button" class="button quick" id="choose-bouquet" '+(p.availability==='out'?'disabled':'')+'>'+ (p.availability==='out'?say('Brak w magazynie','Out of stock'):say('Wybierz opcje','Choose options'))+'</button><p><a href="'+href('/delivery')+'">'+say('Dostawa we Wrocławiu i płatność przy odbiorze','Wrocław delivery and payment on delivery')+'</a></p></div></article>';
    html=html.replace('class="page-shop"','class="page-bouquet"').replace(/<section [^>]*id="shop"[\s\S]*?<\/section>/,()=>detail);
  } else {
    const cards=list.map((i,n)=>{
      const link=href(products[key(i)]), name=esc(tr(i.name));
      const action=i.availability==='out'?say('Brak w magazynie','Out of stock'):say('Wybierz opcje','Choose options');
      const colors=(i.palette||[]).map(color=>'<span class="color-swatch" style="--swatch:'+(/^#[0-9a-f]{6}$/i.test(color.hex)?color.hex:'#ddd')+'" title="'+esc(tr(color.name))+'"></span>').join('');
      return '<article class="product"><div class="product-photo">'+image(i.image,tr(i.alt)||tr(i.name),'(max-width:600px) 46vw, 300px',path==='/shop'&&!n)+
        '</div><div class="product-info"><div><h3 class="product-name"><a href="'+link+'">'+name+'</a></h3><div class="product-sub">'+esc(tr(i.subtitle))+'</div></div><div class="price">'+esc(price(i))+
        '</div><div class="product-description">'+esc(tr(i.description))+'</div><div class="product-options"><div class="palette-head">'+esc(tr(site.texts.palette))+'</div><div class="swatches">'+colors+
        '</div></div><div class="product-quick-actions"><a class="quick" href="'+link+'">'+action+'</a></div></div></article>';
    }).join('');
    html=html.replace(/(<div class="products" id="productGrid">)[\s\S]*?<\/div>(?=\s*(?:<\/section>|<p id="collectionEmpty"))/,(_,start)=>start+cards+'</div>');
  }
  if(!c)html=html.replace('<div class="collections"></div>',()=>'<div class="collections">'+collections.slice(0,path==='/'?3:collections.length).map(i=>'<a class="collection" href="'+href(groups[cid(i)])+'">'+image(i.image||assigned(i)[0].image,tr(i.alt)||tr(i.title),'(max-width:760px) 90vw, 360px')+'<span>'+esc(tr(i.title))+'<small>'+esc(tr(i.subtitle))+'</small></span></a>').join('')+'</div>');
  const text={...site.texts,home:say('Start','Home'),bouquets:say('Katalog','Shop'),collections:say('Kolekcje','Collections'),about:say('O nas','About us'),chooseBouquet:site.hero_button.label,meetGent:tr(site.texts.meetGent)||(path==='/about'?say('Zobacz bukiety →','Browse bouquets →'):say('Poznaj Gent →','About Gent →'))};
  html=html.replace(/<([a-z0-9]+)([^>]* data-i18n="(\w+)"[^>]*)>[\s\S]*?<\/\1>/gi,(all,t,attrs,k)=>tr(text[k])?'<'+t+attrs+'>'+esc(tr(text[k]))+'</'+t+'>':all);
  if(path==='/delivery'||path==='/contacts'){
    const info=site.pages[path.slice(1)];
    html=html.replace(/<h1 data-page-title="(\w+)">.*?<\/h1>/,(_,k)=>'<h1 data-page-title="'+k+'">'+esc(tr(info.title))+'</h1>')
      .replace(/<p data-page-copy="(\w+)">.*?<\/p>/,(_,k)=>'<p data-page-copy="'+k+'">'+esc(tr(info.body).replace(/^PL — /,''))+'</p>');
    if(path==='/delivery') {
      html=html.replace(/(<p data-page-copy="delivery">.*?<\/p>)<p>.*?<\/p>/,(_,first)=>first+'<p>'+esc(tr(info.secondary))+'</p>'+
        '<h2>'+say('Ile kosztuje dostawa kwiatów we Wrocławiu?','How much is flower delivery in Wrocław?')+'</h2><p>'+
        say('Po otrzymaniu zamówienia potwierdzimy termin i ewentualną opłatę za dostawę. Jeśli chcesz poznać koszt przed zamówieniem, zadzwoń do nas','We confirm the time and any delivery charge after receiving your order. To check the cost before ordering, call us')+
        ' <a href="tel:+48501345499">+48 501 345 499</a>.</p>')
        .replace('<span>Zobacz bukiety</span>',()=>'<span>'+esc(tr(info.button_label))+'</span>');
    }
  }
  if(path==='/'||path==='/about'){
    const first=site.story.gallery?.[0] ?? (site.story.gallery ? null : site.story);
    const studio=first?.image?image(first.image,first.alt?.[en?'en':'pl']||say('Gent Flowers we Wrocławiu','Gent Flowers in Wrocław'),'(max-width:760px) 90vw, 600px',path==='/about'):'';
    html=html.replace(/(id="story">\s*)<img[^>]*>/,(_,start)=>start+studio);
  }
  html=html.replaceAll('class="brand-logo"','class="brand-logo" width="560" height="187"');
  if(path==='/') {
    const src=site.hero.image,a=assets.images[src];
    html=html.replace(/<link rel="preload" as="image"[^>]*>/,()=>'<link rel="preload" as="image" fetchpriority="high" href="'+esc(src)+'"'+(a?' imagesrcset="'+esc(a.srcset)+'" imagesizes="(max-width:760px) 300px, (max-width:1200px) 46vw, 600px"':'')+'>')
      .replace(/(<div class="hero-image">\s*)<img[^>]+>/,(_,start)=>start+image(src,tr(site.hero.image_alt),'(max-width:760px) 300px, (max-width:1200px) 46vw, 600px',true));
  }
  html=html.replaceAll('href="#footer"','href="'+href(path)+'#footer"');
  if(en){
    const labels={'Start':'Home','Katalog':'Shop','O nas':'About us','Dostawa i płatność':'Delivery &amp; payment','Kontakt':'Contact','Regulamin sklepu':'Store terms','Polityka prywatności':'Privacy policy','Śledź zamówienie':'Track order','← Wszystkie kolekcje':'← All collections','GENT FLOWERS · KOLEKCJE':'GENT FLOWERS · COLLECTIONS','Bukiety z kolekcji':'Bouquets in this collection','Siatka':'Grid','Lista':'List','Karuzela':'Carousel'};
    html=html.replace(/>\s*([^<>]+?)\s*</g,(all,label)=>Object.hasOwn(labels,label)?'>'+labels[label]+'<':all);
  }
  if(en)html=html.replace(/<([a-z0-9]+)([^>]* data-gf-en="([^"]*)"[^>]*)>[^<]*<\/\1>/gi,(_,t,attrs,v)=>'<'+t+attrs+'>'+v+'</'+t+'>')
    .replace(/href="(?:\.\/|\/)(shop|about|contacts|delivery|collection)?"/g,(_,v)=>'href="/en/'+(v||'')+'"').replace('<base href="/en/">','<base href="/">');
  return html;
}
export async function onRequest({request,env}){
  const url=new URL(request.url);
  const send=(body,status=200,type=headers['Content-Type'])=>new Response(request.method==='HEAD'?null:body,{status,headers:{...headers,'Content-Type':type}});
  const asset=path=>env.ASSETS.fetch(new URL(path,url).href);
  const missing=async()=>send(await (await asset('/404')).text(),404);
  if(!['GET','HEAD'].includes(request.method))return send('',405);
  if(url.pathname==='/sitemap.xml')return send(sitemap(),200,'application/xml; charset=utf-8');
  const redirect=path=>{url.pathname=path;return Response.redirect(url.href,301)};
  if(url.pathname==='/en')return redirect('/en/');
  const en=url.pathname.startsWith('/en/');
  const path=en?url.pathname.slice(3):url.pathname;
  if(path!=='/'&&path.endsWith('/'))return redirect(url.pathname.slice(0,-1));
  if(path==='/collection'&&url.searchParams.has('id')){
    const id=url.searchParams.get('id');
    if(!Object.hasOwn(groups,id))return missing();
    url.searchParams.delete('id');
    return redirect(localized(groups[id],en));
  }
  if(!links.includes(path))return missing();
  const p=live.find(i=>products[key(i)]===path);
  const c=collections.find(i=>groups[cid(i)]===path);
  const template=await asset(p?'/shop':c?'/collection':path);
  if(!template.ok)return send('Template unavailable',503);
  return send(render(await template.text(),path,en,p,c));
}
