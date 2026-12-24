(async function () {
  const response = await fetch("./data/site.json", { cache: "no-cache" });
  if (!response.ok) throw new Error("Nie udało się pobrać data/site.json");
  const data = await response.json();
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const routes = JSON.parse(document.getElementById("gf-routes")?.textContent || "null");
  const localPath = path => (lang === "en" ? "/en" : "") + path;
  let lang = routes ? document.documentElement.lang : localStorage.getItem("gent-language") || "pl";
  const tr = value => value && typeof value === "object" ? (value[lang] ?? value.pl ?? value.en ?? "") : (value ?? "");
  const addLabel = () => lang === "en" ? "Add to cart" : "Dodaj do koszyka";
  const addedLabel = () => lang === "en" ? "Added to cart" : "Dodano do koszyka";
  const formatPrice = n => `${Number(n).toLocaleString(lang === "en" ? "en-GB" : "pl-PL", {maximumFractionDigits:2})} zł`;
  const validVariants = item => (Array.isArray(item.quantity_variants) ? item.quantity_variants : []).filter(v => Number.isInteger(Number(v.count)) && Number(v.count)>0 && Number.isFinite(Number(v.price)) && Number(v.price)>0);
  const cardPrice = item => {const variants=validVariants(item); if(!variants.length)return formatPrice(item.price); const prices=variants.map(v=>Number(v.price)); return (Math.min(...prices)!==Math.max(...prices)?(lang==='en'?'From ':'Od '):'')+formatPrice(Math.min(...prices));};
  const safeUrl = value => /^(https?:\/\/|mailto:|tel:|\/|#|\.{1,2}\/)/i.test(String(value||"")) ? String(value).replace(/^(\.?\/)(shop|about|contacts|collection|delivery|tracking|regulamin|polityka-prywatnosci)\.html(?=[?#]|$)/, "$1$2") : "#";

  const getImageUrl = value => {
    if (!value) return "";
    const path = String(value).trim();
    if(window.GentPreviewImages?.[path])return window.GentPreviewImages[path];
    if (/^(https?:|data:|blob:)/i.test(path)) return path;
    return new URL(path.replace(/^\/+/, ""), new URL("./", document.baseURI)).href;
  };

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  };
  const setText = (selector, value) => {
    const node = $(selector);
    if (node) node.textContent = tr(value);
  };
  const preview = path => window.GentPreviewImages?.[path] ? path : window.GentPreviews?.[path] || path;
  const setImage = (node, src, alt) => {
    if (node) {
      node.hidden = !src;
      if (!src) { node.removeAttribute('src'); return; }
      if (window.GentPreviewPage) node.removeAttribute("srcset");
      const asset = routes?.images[src];
      if (node.closest("#story")) {
        node.removeAttribute("srcset");
        node.removeAttribute("width");
        node.removeAttribute("height");
      }
      if (asset && !node.closest(".hero-image")) {
        node.width = asset.width;
        node.height = asset.height;
        node.sizes = node.id === "collectionCover" ? "(max-width:760px) 90vw, 480px" : node.sizes || "(max-width:760px) 90vw, 360px";
        node.srcset = asset.srcset;
      }
      const url = getImageUrl(preview(src));
      if (node.src !== new URL(url, document.baseURI).href) node.src = url;
      node.alt = tr(alt) || (node.closest("#story") ? "Gent Flowers · Wrocław" : "Gent Flowers");
    }
  };


  const logo = data.brand?.logo || "./gent-flowers-logo.png";
  $$(".brand-logo").forEach(img => {
    img.src = getImageUrl(preview(logo));
    img.alt = data.brand?.name || "Gent Flowers";
  });

  const theme = data.theme || {};
  const root = document.documentElement;
  [
    ["--cms-page-bg", "page_background"],
    ["--cms-ink", "ink"],
    ["--cms-muted", "muted"],
    ["--cms-rose", "hero_background"],
    ["--cms-green", "green"],
    ["--cms-accent", "accent"],
    ["--cms-line", "line"]
  ].forEach(([variable, key]) => {
    if (theme[key]) root.style.setProperty(variable, theme[key]);
  });

  setText(".topline [data-i18n='delivery']", data.texts?.delivery);
  setText(".topline [data-i18n='contact']", data.texts?.contact);
  setText(".hero .eyebrow span", data.hero?.eyebrow || data.texts?.studio);
  setText(".hero h1", data.texts?.heroTitle);
  setText(".hero-copy p", data.texts?.heroText);
  setText(".hero-note", data.texts?.heroNote);

  const heroImg = $(".hero-image img");
  setImage(heroImg, data.hero?.image, data.hero?.image_alt);

  const heroBtn = $(".hero-copy .button");
  if (heroBtn) {
    heroBtn.href = safeUrl(data.hero_button?.url);
    const label = $("span:first-child", heroBtn);
    if (label) label.textContent = tr(data.hero_button?.label);
  }

  // Keep the main navigation in one canonical order on every page.
  // Match CMS entries by their meaning, not by array position, so a reordered
  // Pages CMS list cannot silently swap "Katalog" and "Kolekcje".
  const navLinks = $$(".nav .links a");
  const navAliases = {
    home: ["Start", "Home"],
    bouquets: ["Katalog", "Catalog", "Bukiety", "Bouquets"],
    collections: ["Kolekcje", "Collections"],
    about: ["O nas", "About us"]
  };
  const navFallbacks = {
    home: { label: { pl: "Start", en: "Home" }, url: "./" },
    bouquets: { label: { pl: "Katalog", en: "Catalog" }, url: "./shop" },
    collections: { label: { pl: "Kolekcje", en: "Collections" }, url: "./collection" },
    about: { label: { pl: "O nas", en: "About us" }, url: "./about" }
  };
  const navItemsByKey = {};
  Object.entries(navAliases).forEach(([key, aliases], index) => {
    const item = (data.navigation || []).find(entry =>
      aliases.includes(String(entry.label?.pl || "")) ||
      aliases.includes(String(entry.label?.en || ""))
    );
    navItemsByKey[key] = item || (data.navigation || [])[index] || navFallbacks[key];
  });

  const canonicalNavUrls = {
    home: "./",
    bouquets: "./shop",
    collections: "./collection",
    about: "./about"
  };
  navLinks.forEach(a => {
    const item = navItemsByKey[a.dataset.i18n];
    if (!item) return;
    a.textContent = tr(item.label);
    a.href = canonicalNavUrls[a.dataset.i18n] || safeUrl(item.url);
  });

  const isCollectionPage=document.body.classList.contains("page-collection");
  const collectionId=routes?.collection || new URLSearchParams(window.GentPreviewSearch??location.search).get("id");
  const activeCollection=(data.collections||[]).find(c=>GentCollections.key(c)===collectionId);
  const collectionRoot = $(".collections");
  function renderCollections() {
    if (!collectionRoot) return;
    collectionRoot.replaceChildren();
    const occupied = new Set((data.products || []).filter(p => p.availability !== "hidden").flatMap(p => p.collections || []));
    const visible = (data.collections || []).filter(c => occupied.has(GentCollections.key(c)));
    if (!isCollectionPage && $("#collections")) $("#collections").hidden = !visible.length;
    if (isCollectionPage && !visible.length) {
      const link = el("a", "button", lang === "en" ? "Browse bouquets" : "Zobacz bukiety");
      link.href = "./shop";
      collectionRoot.append(link);
    }
    (isCollectionPage ? visible : visible.slice(0,3)).forEach(item => {
      const a = el("a", "collection");
      const path = routes?.groups[GentCollections.key(item)];
      a.href = path ? localPath(path) : GentCollections.url(item);
      const img = el("img");
      const assigned=(data.products||[]).find(p=>p.availability!=="hidden"&&(p.collections||[]).includes(GentCollections.key(item)));
      img.loading = "lazy";
      img.decoding = "async";
      setImage(img, item.image || assigned?.image, item.alt || assigned?.alt);
      a.append(img);
      const title = el("span", "", tr(item.title));
      const small = el("small", "", tr(item.subtitle));
      title.append(small);
      a.append(title);
      collectionRoot.append(a);
    });
  }

  setText("#collections .section-head .eyebrow", data.texts?.findOccasion);
  setText("#collections h2", data.texts?.collectionsTitle);
  setText("#collections .section-head p", data.texts?.collectionIntro);

  const grid = $("#productGrid");

  const controls = $$(".view-button");
  const carouselControls = $("#carouselControls");
  const prev = $("#carouselPrev");
  const next = $("#carouselNext");
  const position = $("#carouselPosition");

  function updateCarousel() {
    if (!grid || !position) return;

    const cards = $$(".product:not([hidden])", grid);
    const first = cards[0];

    if (!first) {
      position.textContent = "0 / 0";
      if (prev) prev.disabled = true;
      if (next) next.disabled = true;
      return;
    }

    const step = first.getBoundingClientRect().width + parseFloat(getComputedStyle(grid).columnGap);
    const index = Math.round(grid.scrollLeft / Math.max(step, 1));

    position.textContent =
      `${Math.min(index + 1, cards.length)} / ${cards.length}`;

    if (prev) prev.disabled = index <= 0;
    if (next) next.disabled = index >= cards.length - 1;
  }

  const cardThumbnails = {
    "/media/gf-5bab947a-f3c0-46dd-8813-5a7bf85af50f.webp": "/assets/preview/small-gf-5bab947a-f3c0-46dd-8813-5a7bf85af50f.webp",
    "/media/gf-6d77fbaf-82fc-4139-9fd3-ee0e92ff25dd.webp": "/assets/preview/small-gf-6d77fbaf-82fc-4139-9fd3-ee0e92ff25dd.webp",
    "/media/gf-09304839-e4f0-4948-bc19-d6349bb1d581.webp": "/assets/preview/small-gf-09304839-e4f0-4948-bc19-d6349bb1d581.webp",
    "/media/gf-c1266284-540c-4adc-a93f-5e10ea1e2df8.webp": "/assets/preview/small-gf-c1266284-540c-4adc-a93f-5e10ea1e2df8.webp",
    "/media/gf-cd563a9a-ad19-4de3-8cc4-0a703b082e4f.webp": "/assets/preview/small-gf-cd563a9a-ad19-4de3-8cc4-0a703b082e4f.webp"
};

  function productCard(item, index) {
    const article = el("article", "product");
    const photo = el("div", "product-photo");
    const img = el("img");
    img.decoding = 'async';
    if (!index && routes?.path === "/shop") img.fetchPriority = "high";
    if (index >= 4) img.loading = 'lazy';
    const small = cardThumbnails[item.image];
    if (routes?.images[item.image]) img.sizes = "(max-width:600px) 46vw, 300px";
    else if (small && !window.GentPreviewImages?.[item.image]) {
      img.sizes = "(max-width: 600px) 46vw, 300px";
      img.srcset = small + " 480w, " + item.image + " 1254w";
    }
    setImage(img, item.image, item.alt);
    photo.append(img);

    if (tr(item.badge) && item.availability!=="out") {
      const badge = el("span", "tag", tr(item.badge));
      photo.append(badge);
    }

    const quickActions = el("div", "product-quick-actions");
    const quick = el("button", "quick", lang === "en" ? "Choose options" : "Wybierz opcje");
    quick.type = "button";
    quick.dataset.price = item.price;
    quick.dataset.label = quick.textContent;
    quick.setAttribute("aria-haspopup", "dialog");
    quick.setAttribute("aria-label", quick.textContent + " · " + tr(item.name));
    if (item.availability === "out") {
      quick.disabled = true;
      quick.textContent = lang === "en" ? "Out of stock" : "Brak w magazynie";
      quick.removeAttribute("aria-label");
    }
    quickActions.append(quick);
    article.append(photo);

    const info = el("div", "product-info");
    const head = el("div");
    const name = el("h3", "product-name", tr(item.name));
    const path = routes?.products[item.product_key || item.name.pl];
    if (path) {
      const link = el("a", "", tr(item.name));
      link.href = localPath(path);
      name.replaceChildren(link);
    }
    const sub = el("div", "product-sub", tr(item.subtitle));
    head.append(name, sub);

    const price = el("div", "price", cardPrice(item));
    const desc = el("div", "product-description", tr(item.description));
    const options = el("div", "product-options");

    const paletteHead = el("div", "palette-head", tr(data.texts?.palette));
    const swatches = el("div", "swatches");

    (item.palette || []).forEach(color => {
      const swatch = el("span", "color-swatch");
      swatch.style.setProperty("--swatch", color.hex || "#ddd");
      swatch.title = tr(color.name);
      swatch.setAttribute("aria-label", tr(color.name));
      swatches.append(swatch);
    });

    options.append(paletteHead, swatches);
    info.append(head, price, desc, options, quickActions);
    article.append(info);

    article._productData = item;
    return article;
  }

  grid?.addEventListener("gf-sort", renderProducts);
  grid?.addEventListener("gf-filter", updateCarousel);
  function renderProducts() {
    if (!grid) return;

    const currentView = grid.classList.contains("view-carousel")
      ? "view-carousel"
      : grid.classList.contains("view-list")
        ? "view-list"
        : "";

    const cards = document.createDocumentFragment();

    const products = (data.products || []).filter(item=>item.availability!=="hidden" && (!isCollectionPage || (activeCollection && (item.collections||[]).includes(collectionId))));
    const direction = Number($("#gfSort")?.value);
    if (direction) {
      const minimum = item => Math.min(...(validVariants(item).length ? validVariants(item).map(v => Number(v.price)) : [Number(item.price)]));
      products.sort((a,b) => direction * (minimum(a) - minimum(b)));
    }
    const home = document.body.classList.contains("page-home");
    const selection = home ? products.filter(p => p.availability !== "out").slice(0,4) : products;
    if (home) {
      $("#shop").hidden = !selection.length;
      let all = $("#allBouquets");
      if (!all) {
        all = el("a", "text-link");
        all.id = "allBouquets";
        all.href = "./shop";
        $("#shop").append(all);
      }
      all.textContent = lang === "en" ? "Browse all bouquets →" : "Wszystkie bukiety →";
    }
    selection.forEach((item, i) => {
      cards.append(productCard(item, i));
    });

    grid.replaceChildren(cards);
    grid.classList.remove("view-list", "view-carousel");
    if (currentView) grid.classList.add(currentView);

    updateCarousel();
    window.GentAnalytics?.catalog();
  }


  function renderCollectionPage(){
    if(!isCollectionPage)return;
    const overview=!collectionId;
    if (!overview && $('#collectionOverview h1')) {
      const title = $('#collectionOverview h1');
      title.removeAttribute('data-i18n');
      title.id = 'collectionTitle';
      $('.collection-hero #collectionTitle').replaceWith(title);
    }
    $('#collectionOverview').hidden=!overview;
    $('.collection-hero').hidden=overview;
    $('#shop').hidden=overview;
    if(overview){if(!routes)document.title=lang==='en'?'Collections — Gent Flowers':'Kolekcje kwiatowe — Gent Flowers Wrocław';return;}
    $('#collectionTitle').textContent=activeCollection?tr(activeCollection.title):(lang==='en'?'Collection not found':'Nie znaleziono kolekcji');
    $('#collectionDescription').textContent=activeCollection?tr(activeCollection.description||activeCollection.subtitle):(lang==='en'?'Choose a collection from the list.':'Wybierz kolekcję z listy.');
    const assigned=(data.products||[]).find(p=>p.availability!=='hidden'&&(p.collections||[]).includes(collectionId));
    setImage($('#collectionCover'),activeCollection?.image||assigned?.image,activeCollection?.alt||assigned?.alt);
    $('.collection-hero').classList.toggle('without-cover',!activeCollection?.image&&!assigned?.image);
    $('.back-collections').textContent=lang==='en'?'← All collections':'← Wszystkie kolekcje';
    $('#shop h2').textContent=lang==='en'?'Bouquets in this collection':'Bukiety z kolekcji';
    const empty = $('#collectionEmpty');
    empty.hidden = grid.children.length > 0;
    if (!empty.hidden) {
      const link = el("a", "button", lang === "en" ? "Browse bouquets" : "Zobacz bukiety");
      link.href = "./shop";
      empty.replaceChildren(lang === "en" ? "No bouquets in this collection right now. " : "Obecnie nie ma bukietów w tej kolekcji. ", link);
    }
    if(!routes && activeCollection)document.title=tr(activeCollection.title)+' — Gent Flowers';
  }

  setText("#shop .section-head .eyebrow", data.texts?.pickedForYou);
  setText("#shop [data-i18n=favoriteBouquets]", data.texts?.favoriteBouquets);
  setText("#shop .section-head p", data.texts?.freshDaily);

  let storyIndex=0;
  function renderStoryGallery() {
    const story=$('#story');if(!story)return;
    const photos=PageSchema.storyPhotos(data);
    let gallery=$('.story-gallery',story);
    if(!gallery){gallery=el('div','story-gallery');$('#story > img')?.remove();story.prepend(gallery);}
    gallery.replaceChildren();gallery.hidden=!photos.length;
    story.classList.toggle('story-text-only',!photos.length);
    if(!photos.length)return;
    gallery.setAttribute('role','region');gallery.setAttribute('aria-roledescription',lang==='en'?'carousel':'karuzela');
    gallery.setAttribute('aria-label',lang==='en'?'Our studio photos':'Zdjęcia naszej pracowni');gallery.tabIndex=0;
    const photo=el('img');photo.loading=routes?.path==='/about'?'eager':'lazy';photo.draggable=false;gallery.append(photo);
    const controls=el('div','story-gallery-controls'),previous=el('button','','‹'),next=el('button','','›'),count=el('span');
    previous.type=next.type='button';previous.setAttribute('aria-label',lang==='en'?'Previous photo':'Poprzednie zdjęcie');next.setAttribute('aria-label',lang==='en'?'Next photo':'Następne zdjęcie');
    count.setAttribute('aria-live','polite');count.setAttribute('aria-atomic','true');controls.append(previous,count,next);controls.hidden=photos.length<2;gallery.append(controls);
    let requestedIndex=storyIndex, requestId=0;
    async function show(index, initial=false){
      requestedIndex=(index+photos.length)%photos.length;
      const target=requestedIndex, id=++requestId, item=photos[target];
      if(!initial){
        const preload=new Image();preload.src=getImageUrl(item.image);
        try{await preload.decode();}catch{return;}
        if(id!==requestId||!photo.isConnected)return;
      }
      gallery.querySelector('.story-gallery-outgoing')?.remove();
      if(!initial&&storyIndex!==target&&document.documentElement.classList.contains('motion-ready')){
        const outgoing=photo.cloneNode();outgoing.className='story-gallery-outgoing';outgoing.alt='';outgoing.setAttribute('aria-hidden','true');gallery.insertBefore(outgoing,controls);
        outgoing.animate([{opacity:1},{opacity:0}],{duration:360,easing:'cubic-bezier(.2,.7,.3,1)'}).finished.then(()=>outgoing.remove(),()=>outgoing.remove());
      }
      storyIndex=target;setImage(photo,item.image,item.alt);count.textContent=`${storyIndex+1} / ${photos.length}`;
    }
    previous.onclick=()=>show(requestedIndex-1);next.onclick=()=>show(requestedIndex+1);
    gallery.onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(requestedIndex+(e.key==='ArrowRight'?1:-1));}};
    let start=null;
    gallery.onpointerdown=e=>{if(e.target.closest('button'))return;start={x:e.clientX,y:e.clientY};};
    gallery.onpointercancel=()=>{start=null;};
    gallery.onpointerup=e=>{if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;start=null;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy))show(storyIndex+(dx<0?1:-1));};
    show(Math.min(storyIndex,photos.length-1),true);
  }

  setText("#story .eyebrow", data.texts?.ourStudio);
  setText("#story [data-i18n=storyTitle]", data.texts?.storyTitle);
  setText("#story p", data.texts?.storyText);

  const about = document.body.classList.contains("page-about");
  const storyLabel = () => tr(data.texts?.meetGent) || (about
    ? (lang === "en" ? "Browse bouquets →" : "Zobacz bukiety →")
    : (lang === "en" ? "About Gent →" : "Poznaj Gent →"));
  const storyLink = $("#story .text-link");
  if (storyLink) {
    storyLink.textContent = storyLabel();
    storyLink.href = safeUrl(data.story?.button_url || (about ? "./shop" : "./about"));
  }

  // Page-specific content is managed from the same Pages CMS document.
  const pageKey = document.body.classList.contains("page-contacts")
    ? "contacts"
    : document.body.classList.contains("page-delivery") ? "delivery" : null;
  const pageData = pageKey ? data.pages?.[pageKey] : null;
  const pageSection = $(".page-extra");
  function renderPageDetails() {
  if (pageData && pageSection) {
    const eyebrow = $(".section-head .eyebrow", pageSection);
    const title = $("[data-page-title]", pageSection);
    const body = $("[data-page-copy]", pageSection);
    if (eyebrow) eyebrow.textContent = tr(pageData.eyebrow);
    if (title) title.textContent = tr(pageData.title);
    if (body) body.textContent = tr(pageData.body).replace(/^PL — /, "");

    if (pageKey === "contacts") {
      const links = $(".page-extra-copy p a", pageSection);
      if (links) {
        links.textContent = tr(pageData.link_label);
        if (pageData.email && !links.textContent.includes(pageData.email)) links.append(" · " + pageData.email);
        links.href = pageData.email ? `mailto:${pageData.email}` : "#";
      }
      const linkWrap = links?.parentElement;
      linkWrap?.querySelectorAll("[data-page-telegram]").forEach(n=>n.remove());
      if (linkWrap && pageData.telegram) {
        const telegram = el("a", "text-link", tr(pageData.telegram_label));
        telegram.dataset.pageTelegram="true";
        telegram.href = safeUrl(pageData.telegram);
        telegram.target = "_blank";
        telegram.rel = "noopener noreferrer";
        linkWrap.append(telegram);
      }
    } else {
      const copy = $(".page-extra-copy", pageSection);
      const paragraphs = copy ? $$("p", copy) : [];
      if (paragraphs[1]) paragraphs[1].textContent = tr(pageData.secondary);
      const button = $("a.button", pageSection);
      if (button) {
        const label = $("span", button);
        if (label) label.textContent = tr(pageData.button_label);
        button.href = safeUrl(pageData.button_url);
      }
    }
  }

  }

  setText(".footer [data-i18n='footerLine']", data.texts?.footerLine);
  setText(".footer [data-i18n='hours']", data.texts?.hours);

  const footerNav = $(".footer-pages");
  function renderFooterNavigation() {
    if (!footerNav || !Array.isArray(data.footer_navigation)) return;
    footerNav.replaceChildren();
    data.footer_navigation.forEach(item => {
      const link = el("a", "", tr(item.label));
      link.href = safeUrl(item.url);
      footerNav.append(link);
    });
  }
  renderFooterNavigation();

  const footer = $("#footer");
  const extraRoot = el("div", "cms-extra-root");

  (data.extra_blocks || []).forEach(block => {
    const section = el("section", "cms-extra-section");

    if (block.type === "text") {
      if (tr(block.title)) section.append(el("h2", "", tr(block.title)));
      if (tr(block.body)) section.append(el("p", "", tr(block.body)));
    } else if (block.type === "image") {
      if (tr(block.title)) section.append(el("h2", "", tr(block.title)));
      const image = el("img");
      setImage(image, block.image, block.alt);
      section.append(image);
    } else if (block.type === "cta") {
      if (tr(block.title)) section.append(el("h2", "", tr(block.title)));
      if (tr(block.body)) section.append(el("p", "", tr(block.body)));

      const button = el("a", "button", tr(block.button?.label));
      button.href = safeUrl(block.button?.url);
      section.append(button);
    }

    extraRoot.append(section);
  });

  if (footer) footer.before(extraRoot);

  const languageButtons = $$("[data-lang]");

  function setLanguage(next) {
    lang = next;
    document.documentElement.lang = lang;

    const fixed = {
      delivery: data.texts?.delivery,
      contact: data.texts?.contact,
      studio: data.texts?.studio,
      heroTitle: data.texts?.heroTitle,
      heroText: data.texts?.heroText,
      heroNote: data.texts?.heroNote,
      chooseBouquet: data.hero_button?.label,
      home: navItemsByKey.home?.label,
      bouquets: navItemsByKey.bouquets?.label,
      collections: navItemsByKey.collections?.label,
      about: navItemsByKey.about?.label,
      findOccasion: data.texts?.findOccasion,
      collections: data.texts?.collectionsTitle,
      collectionIntro: data.texts?.collectionIntro,
      pickedForYou: data.texts?.pickedForYou,
      favoriteBouquets: data.texts?.favoriteBouquets,
      freshDaily: data.texts?.freshDaily,
      tile: data.texts?.tile,
      list: data.texts?.list,
      carousel: data.texts?.carousel,
      ourStudio: data.texts?.ourStudio,
      storyTitle: data.texts?.storyTitle,
      storyText: data.texts?.storyText,
      meetGent: storyLabel(),
      footerLine: data.texts?.footerLine,
      hours: data.texts?.hours,
      palette: data.texts?.palette,
      productDetails: data.texts?.productDetails,
      add: addLabel(),
      buyNow: lang === "en" ? "Buy now" : "Kup teraz"
    };

    $$("[data-i18n]").forEach(node => {
      const key = node.dataset.i18n;
      if (fixed[key] !== undefined) node.textContent = tr(fixed[key]);
    });

    // Translate shared navigation and footer elements that are not CMS-managed.
    const sharedLabels = {
      tracking: lang === "en" ? "Track order" : "Śledź zamówienie",
      footerHome: lang === "en" ? "Home" : "Start",
      footerCatalog: lang === "en" ? "Catalog" : "Katalog",
      footerCollections: lang === "en" ? "Collections" : "Kolekcje",
      footerAbout: lang === "en" ? "About us" : "O nas",
      footerDelivery: lang === "en" ? "Delivery & payment" : "Dostawa i płatność",
      footerContact: lang === "en" ? "Contact" : "Kontakt",
      terms: lang === "en" ? "Store terms" : "Regulamin sklepu",
      privacy: lang === "en" ? "Privacy policy" : "Polityka prywatności",
      grid: lang === "en" ? "Grid" : "Siatka",
      list: lang === "en" ? "List" : "Lista",
      carousel: lang === "en" ? "Carousel" : "Karuzela"
    };
    $$(".tracking-nav-link").forEach(node => {
      node.textContent = sharedLabels.tracking;
      node.setAttribute("aria-label", sharedLabels.tracking);
    });
    $$(".footer-pages").forEach(nav => {
      const links = $$("a", nav);
      const keys={"index.html":"footerHome","shop.html":"footerCatalog","collection.html":"footerCollections","about.html":"footerAbout","delivery.html":"footerDelivery","contacts.html":"footerContact"};
      links.forEach((link, index) => {
        const slug=new URL(link.href).pathname.split("/").pop() || "index";
        const key=keys[slug.replace(/\.html$/, "")+".html"];
        if(sharedLabels[key])link.textContent=sharedLabels[key];
      });
    });
    $$(".footer-legal a").forEach((link, index) => {
      link.textContent = index === 0 ? sharedLabels.terms : sharedLabels.privacy;
    });
    $$("[data-view='grid']").forEach(node => node.textContent = sharedLabels.grid);
    $$("[data-view='list']").forEach(node => node.textContent = sharedLabels.list);
    $$("[data-view='carousel']").forEach(node => node.textContent = sharedLabels.carousel);
    $$(".view-controls").forEach(node => node.setAttribute("aria-label", lang === "en" ? "Product view" : "Widok kompozycji"));

    languageButtons.forEach(button => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.lang === lang)
      );
    });

    const languageSwitch = languageButtons[0]?.closest(".language");
    if (languageSwitch) languageSwitch.classList.toggle("is-en", lang === "en");

    renderProducts();
    const modalEyebrow = $(".modal-copy .eyebrow");
    if (modalEyebrow) modalEyebrow.textContent = lang === "en" ? "Bouquet details" : "Szczegóły bukietu";
    const modalClose = $("#modalClose");
    if (modalClose) modalClose.setAttribute("aria-label", lang === "en" ? "Close" : "Zamknij");
    const modalButton = $("#modalAdd");
    if (modalButton) modalButton.textContent = addLabel();
    const modalBuyNow = $("#modalBuyNow");
    if (modalBuyNow) modalBuyNow.textContent = lang === "en" ? "Buy now" : "Kup teraz";

    renderPageDetails();
    renderCollections();
    renderCollectionPage();
    PageContent.render(data,lang);
    const heroPhoto=$(".hero-image img");if(heroPhoto)heroPhoto.alt=tr(data.hero?.image_alt);
    renderStoryGallery();
    localStorage.setItem("gent-language", lang);
    document.dispatchEvent(new Event("gf-language"));
  }

  languageButtons.forEach(button => {
    button.addEventListener("click", () => {
      const next = button.dataset.lang;
      if (routes) {
        if (next !== lang) location.assign((next === "en" ? "/en" : "") + routes.path + location.search + location.hash);
        return;
      }
      if (window.GentUI) window.GentUI.switchLanguage(next, () => setLanguage(next));
      else setLanguage(next);
    });
  });

  setLanguage(lang);

  controls.forEach(button => {
    button.addEventListener("click", () => {
      if (!grid) return;

      const applyView = () => {
        grid.classList.remove("view-list", "view-carousel");

        if (button.dataset.view === "list") {
          grid.classList.add("view-list");
        }

        if (button.dataset.view === "carousel") {
          grid.classList.add("view-carousel");
        }

        controls.forEach(item => {
          item.setAttribute("aria-pressed", String(item === button));
        });

        if (carouselControls) {
          carouselControls.style.display =
            button.dataset.view === "carousel" ? "flex" : "none";
        }

        grid.scrollTo({ left: 0, behavior: "auto" });
        updateCarousel();
      };
      if (window.GentUI) window.GentUI.switchView(grid, applyView);
      else applyView();
    });
  });

  if (prev) {
    prev.addEventListener("click", () => {
      grid.scrollBy({ left: -grid.clientWidth * 0.58, behavior: "auto" });
    });
  }

  if (next) {
    next.addEventListener("click", () => {
      grid.scrollBy({ left: grid.clientWidth * 0.58, behavior: "auto" });
    });
  }

  if (grid) grid.addEventListener("scroll", updateCarousel);
  window.addEventListener("resize", updateCarousel);

  const modal = $("#productModal");
  const modalPanel = modal?.querySelector(".product-detail");
  const modalImage = $("#modalImage");
  const modalTitle = $("#modalTitle");
  const modalDesc = $("#modalDescription");
  const modalPrice = $("#modalPrice");
  const modalSwatches = $("#modalSwatches");
  const modalAddButton = $("#modalAdd");
  const modalBuyNowButton = $("#modalBuyNow");
  const modalConfig = $("#modalConfig");
  const modalScroll = $(".gf-product-scroll", modal || document);
  const zoom = $("#modalZoom"), zoomView = $("#modalPhotoView"), zoomImage = $("#modalLargeImage"), zoomClose = $("#modalZoomClose");
  let lastFocus = null, priorOverflow = "";
  function closeZoom(restore=true){ if(!zoomView)return; zoomView.hidden=true; if(restore)zoom?.focus(); }
  zoom?.addEventListener("click",()=>{if(!zoomView||!zoomImage)return;zoomImage.src=modalImage.src;zoomImage.alt=modalImage.alt;zoomView.hidden=false;zoomClose?.focus();});
  zoomClose?.addEventListener("click",()=>closeZoom());
  zoomView?.addEventListener("click",e=>{if(e.target===zoomView)closeZoom();});
  function localizeModal(){const en=lang==='en'; const hint=en?'View full photo':'Powiększ zdjęcie'; zoom?.setAttribute('aria-label',hint); if($('#modalZoomLabel'))$('#modalZoomLabel').textContent=hint; zoomClose?.setAttribute('aria-label',en?'Close photo':'Zamknij zdjęcie'); if($('#modalPriceLabel'))$('#modalPriceLabel').textContent=en?'Bouquet price':'Cena bukietu';}

  if (modalAddButton) modalAddButton.textContent = addLabel();
  if (modalBuyNowButton) modalBuyNowButton.textContent = lang === "en" ? "Buy now" : "Kup teraz";
  modalBuyNowButton?.addEventListener("click", () => {
    const item = activeCard?._productData;
    if (!item || (item.availability && item.availability!=="available")) return;
    if (window.GentStore?.buyNow) {
      const selectedProduct = getSelectedProduct();
      closeProduct();
      const card = activeCard;
      window.GentStore.buyNow(selectedProduct, () => openProduct(card, selectedProduct));
    }
  });

  let activeCard = null;
  let selectedQuantityVariant = null;

  function getSelectedProduct() {
    const item = activeCard?._productData;
    if (!item) return null;
    const bouquetColor = window.GentSelectedBouquetColor?.() || null;
    return {
      ...item,
      image: bouquetColor?.image || item.image,
      ...(selectedQuantityVariant ? {
        price: Number(selectedQuantityVariant.price),
        flowerCount: Number(selectedQuantityVariant.count),
        flowerCountLabel: lang === "en"
          ? `${Number(selectedQuantityVariant.count)} flowers`
          : `${Number(selectedQuantityVariant.count)} kwiatów`
      } : {}),
      celofan: window.GentSelectedCelofan?.() || {id:"transparentny",name:"Transparentny"},
      bouquetColor
    };
  }

  function cardBounds(card) {
    const photo = card?.querySelector(".product-photo");
    const thumb = photo?.querySelector("img");
    if (!thumb?.naturalWidth) return null;
    const target = photo.getBoundingClientRect();
    if (!target.width || target.bottom <= 0 || target.top >= innerHeight ||
        target.right <= 0 || target.left >= innerWidth) return null;
    return {thumb, target, hover:thumb.getBoundingClientRect().width / target.width};
  }

  // Read the card before building the dialog so we only lay out its content once.
  function moveProduct(opening, bounds) {
    if (!modal.classList.contains("gf-morph")) {
      if (!bounds) return;
      const {thumb, target, hover} = bounds;
      // Return scrolled content to the photo as the panel contracts.
      const offset = opening ? 0 : modalScroll?.scrollTop;
      if (offset) modalScroll.scrollTop = 0;
      modal.classList.add("gf-morph");
      modal.classList.toggle("gf-expanded", !opening);
      const box = modalPanel.getBoundingClientRect();
      const image = modalImage.getBoundingClientRect();
      if (offset) {
        for (const child of modalScroll.children) {
          child.animate([{translate:`0 -${offset}px`}, {translate:"0 0"}], {duration:320, easing:"ease-out"});
        }
      }
      const scale = Math.max(target.width / image.width, target.height / image.height);
      // The grid crops (cover), while the dialog fits the whole photo (contain).
      const cover = Math.max(target.width / thumb.naturalWidth, target.height / thumb.naturalHeight);
      const fit = Math.min(image.width / thumb.naturalWidth, image.height / thumb.naturalHeight);
      modal.style.setProperty("--card-zoom", cover * hover / (scale * fit));
      modal.classList.toggle("gf-same-photo", thumb.src === modalImage.src);
      const x = image.left - box.left + (image.width - target.width / scale) / 2;
      const y = image.top - box.top + (image.height - target.height / scale) / 2;
      const dx = target.left - box.left - x * scale;
      const dy = target.top - box.top - y * scale;
      const right = box.width - x - target.width / scale;
      const bottom = box.height - y - target.height / scale;
      modal.style.setProperty("--card-transform", `translate(${dx}px,${dy}px) scale(${scale})`);
      modal.style.setProperty("--card-clip", `inset(${y}px ${right}px ${bottom}px ${x}px round ${12 / scale}px)`);
      modal.style.setProperty("--card-photo", `url("${thumb.currentSrc || thumb.src}")`);
      modalPanel.getBoundingClientRect();
      modal.classList.add("gf-moving");
    }
    modal.classList.toggle("gf-expanded", opening);
    const travel = modalPanel.getAnimations().find(a => a.transitionProperty === "transform");
    if (travel) travel.onfinish = finishProductMove;
    else finishProductMove();
  }

  function finishProductMove() {
    modal.classList.remove("gf-morph", "gf-moving", "gf-expanded", "gf-same-photo");
    for (const name of ["--card-transform", "--card-clip", "--card-photo", "--card-zoom"]) modal.style.removeProperty(name);
  }
  function openProduct(card, saved) {
    if (
      !modal ||
      !modalPanel ||
      !modalImage ||
      !modalTitle ||
      !modalDesc ||
      !modalPrice ||
      !modalSwatches
    ) return;

    const bounds = cardBounds(card);
    lastFocus = document.activeElement;
    priorOverflow = document.body.style.overflow;
    if (card !== activeCard && modal.classList.contains("gf-morph")) finishProductMove();
    activeCard = card;
    localizeModal();
    closeZoom(false);
    modalConfig?.replaceChildren();
    const item = card._productData || {};
    window.GentAnalytics?.ecommerce("view_item",[{product:item,qty:1}]);
    const available=!item.availability||item.availability==='available';
    if(modalAddButton){modalAddButton.disabled=!available;modalAddButton.textContent=available?addLabel():(lang==='en'?'Out of stock':'Brak w magazynie');}if(modalBuyNowButton)modalBuyNowButton.disabled=!available;

    modalImage.alt = tr(item.alt);
    modalTitle.textContent = tr(item.name);
    modalDesc.textContent = tr(item.description);
    modalPrice.textContent = formatPrice(item.price);

    const oldQuantityPicker = $("#flowerQuantityPicker");
    if (oldQuantityPicker) oldQuantityPicker.remove();
    selectedQuantityVariant = null;
    const quantityVariants = validVariants(item);
    if (quantityVariants.length) {
      const quantityPicker = el("div", "flower-quantity-picker");
      quantityPicker.id = "flowerQuantityPicker";
      const quantityLabel = el("div", "celofan-label", lang === "en" ? "Choose number of flowers" : "Wybierz liczbę kwiatów");
      const segmented = el("div", "flower-quantity-segmented");
      segmented.setAttribute("role", "group");
      segmented.setAttribute("aria-label", quantityLabel.textContent);
      quantityVariants.forEach((variant, index) => {
        const button = el("button", "flower-quantity-option");
        button.type = "button";
        button.setAttribute("aria-pressed", String(index === 0));
        button.append(el("span", "gf-variant-count", `${Number(variant.count)} ${lang === "en" ? "flowers" : "kwiatów"}`), el("span", "gf-variant-price", formatPrice(variant.price)));
        button.addEventListener("click", () => {
          const previous = selectedQuantityVariant;
          selectedQuantityVariant = variant;
          $$(".flower-quantity-option", segmented).forEach(option => option.setAttribute("aria-pressed", String(option === button)));
          const next = formatPrice(variant.price);
          if (window.GentUI) window.GentUI.changePrice(modalPrice, formatPrice(previous.price), next, Number(variant.count) > Number(previous.count));
          else modalPrice.textContent = next;
        });
        segmented.append(button);
      });
      selectedQuantityVariant = quantityVariants.find(v => Number(v.count) === saved?.flowerCount) || quantityVariants[0];
      modalPrice.textContent = formatPrice(selectedQuantityVariant.price);
      [...segmented.children].forEach((button, i) => button.setAttribute("aria-pressed", String(quantityVariants[i] === selectedQuantityVariant)));
      quantityPicker.append(quantityLabel, segmented);
      modalConfig.append(quantityPicker);
    }

    const wrap = $("#celofanPicker");
    if (wrap) wrap.remove();
    const picker = el("div", "celofan-picker");
    picker.id = "celofanPicker";
    const label = el("div", "celofan-label");
    label.textContent = lang === "en" ? "Choose wrapping" : "Wybierz opakowanie";
    picker.append(label);
    const options = [
      ["transparentny", "Transparentny", "Transparent", "linear-gradient(135deg,#fff8 0 45%,#d8d8d8 46% 52%,#fff8 53%)"],
      ["bialy", "Biały", "White", "#fff"],
      ["czarny", "Czarny", "Black", "#252326"],
      ["rozowy", "Różowy", "Pink", "#d993a2"],
      ["czerwony", "Czerwony", "Red", "#bd3446"],
      ["kremowy", "Kremowy", "Cream", "#e9d8bd"],
      ["jasnorozowy", "Jasnoróżowy", "Light pink", "#f3cbd5"],
      ["bez", "Bez celofanu", "No wrapping", "transparent"]
    ];
    let selectedWrap = options.find(o => o[0] === saved?.celofan?.id) || options[0];
    let selectedBouquetColor = null;
    const updateVariantImage = (initial = false) => {
      // Use the image attached to the selected bouquet color in PageCMS.
      // Fall back to the product's original image when no variant image exists.
      const variantImage = selectedBouquetColor?.image;
      const src = getImageUrl(variantImage || item.image);
      if (window.GentUI) window.GentUI.changePhoto(modalImage, src, initial);
      else modalImage.src = src;
      modalImage.alt = tr(item.alt);
      modalImage.classList.toggle("no-celofan", selectedWrap?.[0] === "bez");
    };
    const choices = el("div", "celofan-options");
    options.forEach(option => {
      const button = el("button", "celofan-option");
      button.type = "button";
      button.dataset.wrap = option[0];
      button.setAttribute("aria-pressed", String(option === selectedWrap));
      button.innerHTML = `<span class="celofan-chip" style="--wrap-color:${option[3]}"></span><span>${lang === "en" ? option[2] : option[1]}</span>`;
      button.addEventListener("click", () => {
        selectedWrap = option;
        $$(".celofan-option", choices).forEach(x => x.setAttribute("aria-pressed", String(x === button)));
        updateVariantImage();
      });
      choices.append(button);
    });
    picker.append(choices);
    modalConfig.append(picker);
    // Bouquet color picker styled consistently with the wrapping selector.
    const oldBouquetPicker = $("#bouquetColorPicker");
    if (oldBouquetPicker) oldBouquetPicker.remove();
    const bouquetPicker = el("div", "celofan-picker bouquet-color-picker");
    bouquetPicker.id = "bouquetColorPicker";
    const bouquetLabel = el("div", "celofan-label");
    bouquetLabel.textContent = lang === "en" ? "Choose bouquet color" : "Wybierz kolor bukietu";
    bouquetPicker.append(bouquetLabel);
    const bouquetOptions = Array.isArray(item.palette) ? item.palette : [];
    selectedBouquetColor = bouquetOptions.find(c => c.hex === saved?.bouquetColor?.hex) || bouquetOptions[0] || null;
    const bouquetChoices = el("div", "celofan-options bouquet-color-options");
    bouquetOptions.forEach((color, i) => {
      const button = el("button", "celofan-option bouquet-color-option");
      button.type = "button";
      button.setAttribute("aria-pressed", String(color === selectedBouquetColor));
      const chip = el("span", "celofan-chip bouquet-color-chip");
      chip.style.setProperty("--wrap-color", color.hex || "#ddd");
      const name = el("span");
      name.textContent = tr(color.name);
      button.append(chip, name);
      button.addEventListener("click", () => {
        selectedBouquetColor = color;
        $$(".bouquet-color-option", bouquetChoices).forEach(x => x.setAttribute("aria-pressed", String(x === button)));
        updateVariantImage();
      });
      bouquetChoices.append(button);
    });
    bouquetPicker.append(bouquetChoices);
    if(bouquetOptions.length)modalConfig.insertBefore(bouquetPicker,picker);
    updateVariantImage(true);
    const terms = el("a", "gf-terms", lang === "en" ? "Wrocław delivery · Pay on delivery · Details ↗" : "Dostawa we Wrocławiu · Płatność przy odbiorze · Szczegóły ↗");
    terms.href = routes ? localPath("/delivery") : "./delivery";
    terms.target = "_blank";
    terms.rel = "noopener";
    modalConfig.append(terms);
    modalSwatches.replaceChildren();
    window.GentSelectedCelofan = () => ({id:selectedWrap[0], name:selectedWrap[1], en:selectedWrap[2]});
    window.GentSelectedBouquetColor = () => selectedBouquetColor ? ({
      name: tr(selectedBouquetColor.name), labels: selectedBouquetColor.name, image: selectedBouquetColor.image,
      hex: selectedBouquetColor.hex || "#ddd"
    }) : null;

    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    if(modalScroll)modalScroll.scrollTop=0;
    moveProduct(true, bounds);
    modalPanel.focus({preventScroll:true});
  }

  function closeProduct() {
    if (!modal?.classList.contains("is-open")) return;
    if (grid && history.state?.gfProduct) history.back();
    moveProduct(false, cardBounds(activeCard));
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    selectedQuantityVariant = null;
    closeZoom(false);
    document.body.style.overflow = priorOverflow;

    if(lastFocus?.isConnected && activeCard?.contains(lastFocus))lastFocus.focus({preventScroll:true});
    else if (activeCard?.isConnected) $(".quick", activeCard)?.focus({preventScroll:true});
  }

  function addToCart() {
    const item = activeCard?._productData;
    if (!item || (item.availability && item.availability!=="available")) return;
    if (window.GentStore?.add) {
      if (window.GentStore.add(getSelectedProduct())) window.GentUI?.added(activeCard);
      closeProduct();
    } else {
      console.error("Gent Flowers cart is not ready: window.GentStore.add is unavailable");
    }
  }

  if (grid) {
    grid.addEventListener("click", event => {
      const target = event.target instanceof Element
        ? event.target
        : event.target?.parentElement;

      const card = target?.closest(".product");
      if (!card) return;
      if(card._productData?.availability && card._productData.availability!=="available" && target.closest("button"))return;

      if(target.closest(".gf-favorite"))return;
      if (!card._productData || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const url = card.querySelector(".product-name a")?.pathname;
      if (url) history.pushState({gfProduct:url}, "", url);
      openProduct(card);
    });
  }

  if (routes && grid) window.addEventListener("popstate", event => {
    if (!event.state?.gfProduct) return closeProduct();
    const card = [...grid.querySelectorAll(".product")].find(el =>
      el.querySelector(".product-name a")?.pathname === event.state.gfProduct);
    if (card) openProduct(card);
  });
  const detail = $("#bouquet-page");
  if (detail && routes?.product) {
    detail._productData = data.products.find(p => (p.product_key || p.name.pl) === routes.product);
    $("#choose-bouquet").addEventListener("click", () => openProduct(detail));
  }
  $("#modalClose")?.addEventListener("click", closeProduct);

  modal?.addEventListener("click", event => {
    if (event.target === modal) closeProduct();
  });

  document.addEventListener("keydown", event => {
    if (!modal?.classList.contains("is-open")) return;
    if(event.key === "Escape"){event.preventDefault();if(zoomView && !zoomView.hidden)closeZoom();else closeProduct();}
    if(event.key === "Tab"){
      const scope=zoomView && !zoomView.hidden?zoomView:modalPanel;
      const focusable=$$("button:not([disabled]), a[href], input:not([disabled]), [tabindex='0']",scope).filter(x=>x.getClientRects().length>0);
      if(!focusable.length)return;
      const first=focusable[0],last=focusable[focusable.length-1];
      if(event.shiftKey && (document.activeElement===first || !focusable.includes(document.activeElement))){event.preventDefault();last.focus();}
      else if(!event.shiftKey && (document.activeElement===last || !focusable.includes(document.activeElement))){event.preventDefault();first.focus();}
    }
  });

  $("#modalAdd")?.addEventListener("click", addToCart);

})().catch(error => console.error("Gent Flowers CMS:", error));
