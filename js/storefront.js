(() => {
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => [...r.querySelectorAll(s)];
  const KEY = "gent-cart-v1";
  const ORDER_API_URL = "https://gent-flowers-orders.zeritdet.workers.dev/api/orders";
  let cart = [];
  let buyNowBackup = null;
  let editSelection = null;
  try { cart = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { cart = []; }
  const routed = !!document.getElementById("gf-routes");
  const lang = () => routed ? document.documentElement.lang : localStorage.getItem("gent-language") || document.documentElement.lang || "pl";
  const text = (pl, en) => lang() === "en" ? en : pl;
  const label = (pl,en) => `<span data-gf-pl="${pl}" data-gf-en="${en}">${text(pl,en)}</span>`;
  const money = n => `${Number(n || 0).toLocaleString(lang() === "pl" ? "pl-PL" : "en-GB")} zł`;
  const normalize = s => String(s || "").toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/ß/g, "ss");
  const getData = card => card?._productData || null;
  const productId = p => String(p?.name?.pl || p?.name?.en || p?.image || "");
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(buyNowBackup || cart)); } catch {} updateCount(); };
  const countNode = $("#count");
  function updateCount() {
    const count = cart.reduce((n, item) => n + item.qty, 0);
    if (countNode) {
      countNode.textContent = count;
      countNode.hidden = count === 0;
    }
    const mobileCount = $("#mobileCartCount");
    if (mobileCount) { mobileCount.textContent = count ? `${count} · ${money(cart.reduce((n,x)=>n+x.qty*x.product.price,0))}` : ""; }
    const cartButton = $(".tools .cart");
    if (cartButton) cartButton.setAttribute("aria-label", `${text("Koszyk", "Cart")}: ${count}`);
  }
  function popCartCount() {
    if (!countNode || !document.documentElement.classList.contains('motion-ready')) return;
    countNode.classList.remove("pop");
    // Force a style flush so repeated additions restart the short animation.
    void countNode.offsetWidth;
    countNode.classList.add("pop");
    countNode.addEventListener("animationend", () => countNode.classList.remove("pop"), { once: true });
  }
  function toast(message) {
    let node = $("#storeToast");
    if (!node) { node = document.createElement("div"); node.id = "storeToast"; node.className = "store-toast"; node.setAttribute("role", "status"); document.body.append(node); }
    node.classList.remove("ui-added"); node.textContent = message; node.classList.add("is-visible");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove("is-visible"), 1900);
  }
  const ga = (name, lines=cart) => window.GentAnalytics?.ecommerce(name, lines);
  function add(product) {
    if (!product) return;
    if(product.availability && product.availability!=="available"){toast(text("Bukiet niedostępny", "Bouquet unavailable"));return;}
    if (confirmationPanel) confirmationPanel.hidden = true;
    const id = productId(product);
    const wrap = product.celofan || {id:"transparentny",name:"Transparentny"};
    const color = product.bouquetColor || null;
    const lineId = `${id}::${wrap.id}::${color?.hex || "default"}::${product.flowerCount || "base"}`;
    const existing = cart.find(x => x.id === lineId);
    if (existing && existing.qty >= 50) { toast(text("Maksymalnie 50 sztuk", "Maximum 50 items")); return; }
    if (existing) existing.qty += 1;
    else cart.push({ id: lineId, product: {...product, celofan:wrap, bouquetColor:color}, qty: 1 });
    save(); popCartCount(); renderCart();
    ga("add_to_cart", [{product, qty:1}]);
    toast(text("Dodano do koszyka", "Added to cart"));
    return true;
  }
  function buyNow(product, edit) {
    if (!product) return;
    if(product.availability && product.availability!=="available"){toast(text("Bukiet niedostępny", "Bouquet unavailable"));return;}
    buyNowBackup = cart;
    editSelection = edit;
    const wrap = product.celofan || {id:"transparentny",name:"Transparentny"};
    const color = product.bouquetColor || null;
    cart = [{ id: `${productId(product)}::${wrap.id}::${color?.hex || "default"}`, product: {...product,celofan:wrap,bouquetColor:color}, qty: 1 }];
    if (confirmationPanel) confirmationPanel.hidden = true;
    save(); renderCart(); openCart();
    beginCheckout();
  }
  function restoreBuyNowCart() {
    if (!buyNowBackup) return;
    editSelection = null;
    cart = buyNowBackup;
    buyNowBackup = null;
    save(); renderCart();
  }
  window.GentStore = { add, buyNow };

  // Search panel
  const searchButton = $$("button.icon").find(b => /szukaj|search/i.test(b.getAttribute("aria-label") || ""));
  const nav = $(".nav");
  const links = $(".nav .links");
  if (links) {
    for (const [url,pl,en] of [["delivery","Dostawa i płatność","Delivery and payment"],["contacts","Kontakt","Contact"]]) {
      const link = document.createElement("a");
      link.href = "./" + url;
      link.className = "gf-menu-extra";
      link.dataset.gfPl = pl;
      link.dataset.gfEn = en;
      links.append(link);
    }
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "gf-menu";
    toggle.setAttribute("aria-label","Menu");
    toggle.setAttribute("aria-expanded","false");
    links.id = "gfLinks";
    toggle.setAttribute("aria-controls",links.id);
    toggle.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" stroke-width="1.7"/></svg>';
    links.before(toggle);
    const setMenu = open => {
      toggle.setAttribute("aria-expanded",String(open));
      nav.classList.toggle("gf-open",open);
    };
    toggle.onclick = () => setMenu(!nav.classList.contains("gf-open"));
    document.addEventListener("click", e => { if (!toggle.contains(e.target)) setMenu(false); });
    nav.addEventListener("keydown", e => {
      if (e.key === "Escape" && nav.classList.contains("gf-open")) { setMenu(false); toggle.focus(); }
    });
  }
  let searchPanel = $("#catalogSearch");
  if (!searchPanel && nav) {
    searchPanel = document.createElement("section");
    searchPanel.id = "catalogSearch"; searchPanel.className = "catalog-search"; searchPanel.hidden = true;
    searchPanel.innerHTML = `<label class="search-label" for="catalogSearchInput">${label("Szukaj bukietu", "Search bouquets")}</label><div class="search-field-wrap"><input id="catalogSearchInput" type="search" autocomplete="off" placeholder="${text("Wpisz nazwę, kwiat lub dowolne słowo z opisu…", "Type a name, flower or any word from the description…")}"><button type="button" class="search-clear" id="catalogSearchClear">${label("Wyczyść", "Clear")}</button></div><p class="search-meta" id="catalogSearchMeta" aria-live="polite"></p>`;
    nav.after(searchPanel);
  }
  const searchInput = $("#catalogSearchInput");
  const searchMeta = $("#catalogSearchMeta");
  const grid = $("#productGrid");
  let favorites = new Set();
  try { const stored = JSON.parse(localStorage.getItem("gent-favorites-v1") || "[]"); if (Array.isArray(stored)) favorites = new Set(stored); } catch {}
  const filters = document.createElement("div"); filters.className = "gf-filters";
  filters.innerHTML = `<label><span data-gf-pl="Budżet" data-gf-en="Budget">Budżet</span><select id="gfMaxPrice"><option value="" data-gf-pl="Dowolny" data-gf-en="Any">Dowolny</option><option value="100">≤ 100 zł</option><option value="150">≤ 150 zł</option><option value="200">≤ 200 zł</option></select></label><label class="gf-check"><input id="gfAvailable" type="checkbox"><span data-gf-pl="Dostępne" data-gf-en="Available">Dostępne</span></label><label class="gf-check"><input id="gfFavorites" type="checkbox"><span data-gf-pl="Ulubione" data-gf-en="Favorites">Ulubione</span></label><span id="gfResults" role="status"></span>`;
  const tools = document.createElement("details");
  tools.className = "gf-tools";
  tools.innerHTML = `<summary><span data-gf-pl="Filtry i widok" data-gf-en="Filters and view"></span><span class="gf-result-count"></span></summary>`;
  filters.insertAdjacentHTML("beforeend", `<label class="gf-sort"><span data-gf-pl="Sortuj" data-gf-en="Sort"></span>
    <select id="gfSort"><option value="0" data-gf-pl="Domyślnie" data-gf-en="Default"></option>
    <option value="1" data-gf-pl="Cena rosnąco" data-gf-en="Lowest price"></option>
    <option value="-1" data-gf-pl="Cena malejąco" data-gf-en="Highest price"></option></select></label>`);
  if (grid) {
    grid.before(tools);
    tools.append(filters);
    const views = $("#shop .view-controls");
    if (views) tools.append(views);
    $(".gf-result-count", tools).append($("#gfResults", filters));
    $("#gfSort", tools).addEventListener("change", () => grid.dispatchEvent(new Event("gf-sort")));
    const empty = document.createElement("div");
    empty.id = "catalogEmpty";
    empty.hidden = true;
    empty.innerHTML = '<p role="status"></p><button type="button" class="button"></button>';
    grid.after(empty);
    $("button",empty).onclick = () => {
      onlyFavorites.checked = onlyAvailable.checked = false;
      const url = new URL(location.href);
      url.searchParams.delete("favorites");
      history.replaceState(null, "", url);
      maxPrice.value = "";
      searchInput.value = "";
      searchProducts();
      $(".product .quick:enabled",grid)?.focus({preventScroll:true});
      tools.scrollIntoView({block:"center"});
    };
  }
  const maxPrice = $("#gfMaxPrice"), onlyAvailable = $("#gfAvailable"), onlyFavorites = $("#gfFavorites");
  if (onlyFavorites && new URLSearchParams(location.search).has("favorites")) onlyFavorites.checked = true;
  function localizeExtras() { $$('[data-gf-pl]').forEach(n=>n.textContent=lang()==="en"?n.dataset.gfEn:n.dataset.gfPl); }
  function enhanceCards() {
    localizeExtras();
    $$(".product", grid).forEach(card=>{
      const p=getData(card); if(!p) return;
      let button=$(".gf-favorite",card);
      if(!button){ button=document.createElement("button"); button.type="button"; button.className="gf-favorite"; $(".product-photo",card)?.append(button);
        button.addEventListener("click", e=>{e.stopPropagation(); const id=productId(p); if(favorites.has(id)) favorites.delete(id); else favorites.add(id); try{localStorage.setItem("gent-favorites-v1",JSON.stringify([...favorites]));}catch{} enhanceCards();});
        button.addEventListener("keydown",e=>e.stopPropagation());
      }
      const selected=favorites.has(productId(p)); if (!button.firstChild) button.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path class="ui-fill" d="M12 21 4 13C-2 6 7 1 12 8c5-7 14-2 8 5z"/><path stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" d="M12 21 4 13C-2 6 7 1 12 8c5-7 14-2 8 5z"/></svg>'; button.setAttribute("aria-pressed",String(selected)); button.setAttribute("aria-label",(selected?text("Usuń z ulubionych","Remove from favorites"):text("Dodaj do ulubionych","Add to favorites")) + " · " + (p.name?.[lang()] || p.name?.pl));
    });
    searchProducts();
  }
  if(grid){ new MutationObserver(enhanceCards).observe(grid,{childList:true}); filters.addEventListener("change",searchProducts); }

  function searchProducts() {
    const query = normalize(searchInput?.value).trim();
    const words = query.split(/\s+/).filter(Boolean);
    if (!grid) return;
    const cards = $$(".product", grid);
    let shown = 0;
    cards.forEach(card => {
      const p = getData(card);
      const corpus = normalize([
        p?.name?.pl, p?.name?.en, p?.subtitle?.pl, p?.subtitle?.en,
        p?.description?.pl, p?.description?.en, p?.alt?.pl, p?.alt?.en
      ].join(" "));
      const variantPrices = (Array.isArray(p?.quantity_variants)?p.quantity_variants:[]).filter(v=>Number.isInteger(Number(v.count))&&Number(v.count)>0&&Number.isFinite(Number(v.price))&&Number(v.price)>0).map(v=>Number(v.price));
      const minPrice=variantPrices.length?Math.min(...variantPrices):Number(p?.price);
      const match = words.every(word => corpus.includes(word)) && (!maxPrice?.value || minPrice <= Number(maxPrice.value)) && (!onlyAvailable?.checked || !p?.availability || p.availability === "available") && (!onlyFavorites?.checked || favorites.has(productId(p)));
      card.hidden = !match;
      if (match) shown++;
    });
    if (searchMeta) searchMeta.textContent = query
      ? (shown ? text(`Znaleziono: ${shown}`, `Found: ${shown}`) : text("Nie znaleziono bukietów. Spróbuj innego słowa.", "No bouquets found. Try another word."))
      : text("Wyszukiwanie obejmuje nazwy, skład i opisy bukietów.", "Search includes bouquet names, flowers and descriptions.");
    const results = $("#gfResults"); if(results) results.textContent = text(`Bukiety: ${shown}`, `Bouquets: ${shown}`);
    const empty = $("#catalogEmpty");
    tools.hidden = !cards.length;
    if (empty) {
      empty.hidden = shown !== 0 || !cards.length;
      $("p",empty).textContent = onlyFavorites.checked && !favorites.size
        ? text("Nie masz jeszcze ulubionych bukietów. Dotknij serca na zdjęciu, aby zapisać bukiet.", "Tap the heart on a bouquet to save your first favorite.")
        : text("Brak bukietów spełniających te kryteria.", "No bouquets match these filters.");
      $("button",empty).textContent = text("Pokaż wszystkie bukiety", "Show all bouquets");
    }
    grid.dispatchEvent(new Event("gf-filter"));
  }
  searchButton?.addEventListener("click", () => {
    if (!searchPanel) return;
    if (!document.body.classList.contains("page-shop") && !(document.body.classList.contains("page-collection") && grid?.getClientRects().length && grid.children.length)) {
      location.href = routed && lang()==="en" ? "/en/shop?search=1" : "./shop?search=1";
      return;
    }
    searchPanel.hidden = !searchPanel.hidden;
    if (!searchPanel.hidden) { $("#catalogSearchInput")?.focus(); searchPanel.scrollIntoView({ block: "nearest" }); }
    else { if (searchInput) searchInput.value = ""; searchProducts(); }
  });
  searchInput?.addEventListener("input", searchProducts);
  let searchTimer; searchInput?.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(searchInput.value.trim())window.GentAnalytics?.event("catalog_search",{});},650);});
  $("#catalogSearchClear")?.addEventListener("click", () => { searchInput.value = ""; searchProducts(); searchInput.focus(); });

  if (new URLSearchParams(location.search).has("search") && document.body.classList.contains("page-shop")) {
    searchPanel.hidden = false;
    requestAnimationFrame(() => { searchPanel.scrollIntoView({block:"center"}); searchInput.focus(); });
  }

  // Cart drawer
  const cartButton = $(".tools .cart");
  let overlay = $("#gentCart");
  if (!overlay) {
    overlay = document.createElement("div"); overlay.id = "gentCart"; overlay.className = "cart-overlay"; overlay.hidden = true;
    overlay.innerHTML = `<div class="cart-backdrop" data-cart-close></div><aside class="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cartTitle" tabindex="-1"><div class="cart-drawer-head"><div><div class="eyebrow">${label("GENT FLOWERS", "GENT FLOWERS")}</div><h2 id="cartTitle">${label("Twój koszyk", "Your basket")}</h2></div><button class="drawer-close" type="button" aria-label="${text("Zamknij", "Close")}" data-cart-close>×</button></div><div class="cart-items" id="cartItems"></div><p class="cart-empty" id="cartEmpty">${label("Twój koszyk jest pusty.", "Your basket is empty.")}</p><div class="cart-footer" id="cartFooter"><div class="cart-total"><span>${label("Wartość bukietów", "Bouquet subtotal")}</span><strong id="cartTotal">0 zł</strong></div><button class="button cart-checkout-open" id="cartCheckoutOpen" type="button">${label("Przejdź do zamówienia", "Proceed to checkout")} <span>→</span></button><form class="checkout-form" id="checkoutForm" hidden><h3>${label("Dane zamawiającego", "Your details")}</h3><label>${label("Imię i nazwisko", "Full name")}<input name="name" autocomplete="name" required minlength="2" maxlength="100"></label><label>${label("Numer telefonu", "Phone number")}<input name="phone" type="tel" autocomplete="tel" required minlength="6" maxlength="30" placeholder="+48 ..."></label><label class="gf-toggle"><input type="checkbox" name="gift">${label("Zamawiam dla innej osoby", "Send to someone else")}</label>
    <fieldset id="gfRecipient" hidden disabled>
      <label>${label("Imię i nazwisko odbiorcy", "Recipient’s full name")}<input name="recipient" autocomplete="off" required maxlength="80" pattern=".*\\S.*"></label>
      <label>${label("Telefon odbiorcy", "Recipient’s phone")}<input name="recipientPhone" type="tel" autocomplete="off" required minlength="6" maxlength="30"></label>
    </fieldset>
    <h3>${label("Dostawa we Wrocławiu", "Delivery in Wrocław")}</h3>
    <label>${label("Adres dostawy", "Delivery address")}<input name="address" autocomplete="street-address" required minlength="5" maxlength="200" placeholder="${text("Ulica, numer domu/mieszkania, miasto", "Street, building/apartment number, city")}"></label><label>${label("Data dostawy", "Delivery date")}<input name="deliveryDate" type="date" required></label>
    <small id="firstDelivery"></small><label>${label("Preferowana godzina", "Preferred time")}<select name="deliveryTime" required><option value="" data-gf-pl="Wybierz godzinę" data-gf-en="Choose a time">${text("Wybierz godzinę", "Choose a time")}</option><option>09:00–12:00</option><option>12:00–15:00</option><option>15:00–18:00</option><option>18:00–21:00</option></select></label><label class="gf-toggle"><input type="checkbox" name="card">${label("Dołącz bilecik", "Include a gift card")}</label>
    <label id="gfCard" hidden>${label("Tekst na bileciku", "Gift message")}<textarea name="greeting" rows="2" maxlength="200" required disabled></textarea></label>
    <label>${label("Uwagi do zamówienia (opcjonalnie)", "Order notes (optional)")}<textarea name="notes" rows="3" maxlength="500"></textarea></label><p class="gf-checkout-terms">${label("Płatność przy odbiorze. Termin i ewentualny koszt dostawy potwierdzimy po otrzymaniu zamówienia.", "Pay on delivery. We will confirm the time and any delivery fee after receiving your order.")}</p><div class="cf-turnstile" id="checkoutTurnstile" data-sitekey="0x4AAAAAAGAydmEpIY0_5ffE"></div><p class="checkout-message" id="checkoutMessage" role="status" aria-live="polite"></p><button class="button cart-submit-order" id="cartSubmitOrder" type="submit">${label("Złóż zamówienie", "Place order")} <span>→</span></button><button class="cart-clear checkout-back" id="checkoutBack" type="button">${label("Wróć do koszyka", "Back to basket")}</button></form><button class="cart-clear" id="cartClear" type="button">${label("Wyczyść koszyk", "Clear basket")}</button><p>${label("Dostawa we Wrocławiu. Termin i ewentualny koszt dostawy potwierdzimy po otrzymaniu zamówienia. Płatność przy odbiorze.", "Delivery in Wrocław. We will confirm the time and any delivery fee after receiving your order. Pay on delivery.")}</p></div></aside>`;
    document.body.append(overlay);
  }
  const itemsNode = $("#cartItems"), emptyNode = $("#cartEmpty"), footerNode = $("#cartFooter");
  const cartDrawer = $(".cart-drawer", overlay);
  let confirmationPanel = $("#orderConfirmation", overlay);
  if (!confirmationPanel && cartDrawer) {
    confirmationPanel = document.createElement("section");
    confirmationPanel.id = "orderConfirmation";
    confirmationPanel.className = "order-confirmation";
    confirmationPanel.hidden = true;
    confirmationPanel.setAttribute("role", "status");
    confirmationPanel.setAttribute("aria-live", "polite");
    confirmationPanel.innerHTML = `<div class="order-confirmation-icon" aria-hidden="true">✓</div><h3>${label("Dziękujemy za zamówienie!", "Thank you for your order!")}</h3><p>${label("Twoje zamówienie zostało wysłane. Status możesz sprawdzić bez ponownego wpisywania danych.", "Your order has been sent. You can check its status without re-entering your details.")}</p><p class="order-confirmation-number-label">${label("Twój numer zamówienia:", "Your order number:")}</p><p class="order-confirmation-number" id="confirmationOrderNumber"></p><p class="order-confirmation-hint">${label("Na innym urządzeniu użyj numeru zamówienia i telefonu.", "On another device, use your order number and phone.")}</p><button class="order-copy-number" id="copyOrderNumber" type="button">${label("Kopiuj numer", "Copy order number")}</button><a class="button order-track-link" href="./tracking?latest=1">${label("Śledź zamówienie", "Track your order")} →</a>`;
    cartDrawer.append(confirmationPanel);
  }
  confirmationPanel?.addEventListener("click", async event => {
    const copyButton = event.target.closest("#copyOrderNumber");
    if (!copyButton) return;
    const orderNumber = $("#confirmationOrderNumber", confirmationPanel)?.textContent?.trim();
    if (!orderNumber) return;
    try {
      await navigator.clipboard.writeText(orderNumber);
      copyButton.textContent = text("Skopiowano!", "Copied!");
    } catch {
      const helper = document.createElement("textarea");
      helper.value = orderNumber; helper.setAttribute("readonly", "");
      helper.style.position = "absolute"; helper.style.left = "-9999px";
      document.body.append(helper); helper.select();
      const copied = document.execCommand("copy"); helper.remove();
      copyButton.textContent = copied ? text("Skopiowano!", "Copied!") : text("Skopiuj ręcznie", "Copy manually");
    }
  });
  function renderCart() {
    if (!itemsNode) return;
    const finish = window.GentUI?.beforeCart(itemsNode);
    itemsNode.replaceChildren();
    cart.forEach(({product:p, qty, id}) => {
      const row = document.createElement("article"); row.className = "cart-item"; row.dataset.line = id;
      const img = document.createElement("img"); img.className = "cart-item-image"; const photo = window.GentPreviews?.[p.image] || p.image; img.src = photo?.startsWith("/") ? "." + photo : photo; img.alt = p.alt?.[lang()] || p.alt?.pl || "";
      const body = document.createElement("div"); body.className = "cart-item-body";
      const name = document.createElement("div"); name.className = "cart-item-name"; name.textContent = p.name?.[lang()] || p.name?.pl || "";
      const sub = document.createElement("div"); sub.className = "cart-item-sub"; sub.textContent = p.subtitle?.[lang()] || p.subtitle?.pl || "";
      const price = document.createElement("div"); price.className = "cart-item-price"; price.textContent = `${money(p.price)} × ${qty} = ${money(p.price * qty)}`;
      const controls = document.createElement("div"); controls.className = "cart-quantity";
      const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.setAttribute("aria-label", text("Zmniejsz ilość", "Decrease quantity")); minus.addEventListener("click", () => changeQty(id, -1));
      const value = document.createElement("span"); value.className = "cart-quantity-value"; value.textContent = qty;
      const plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+"; plus.setAttribute("aria-label", text("Zwiększ ilość", "Increase quantity")); plus.addEventListener("click", () => changeQty(id, 1));
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "cart-remove"; remove.textContent = text("Usuń", "Remove"); remove.addEventListener("click", () => { ga("remove_from_cart", [{product:p, qty}]); cart = cart.filter(x => x.id !== id); save(); renderCart(); });
      const options = document.createElement("div"); options.className = "cart-item-options";
      if (p.bouquetColor?.name) { const c = document.createElement("div"); c.textContent = `${text("Kolor bukietu", "Bouquet color")}: ${p.bouquetColor.labels?.[lang()] || p.bouquetColor.name}`; options.append(c); }
      if (p.flowerCount) { sub.hidden = true; const f = document.createElement("div"); f.textContent = `${text("Liczba kwiatów", "Number of flowers")}: ${p.flowerCount}`; options.append(f); }
      if (p.celofan?.name) { const w = document.createElement("div"); w.textContent = `${text("Opakowanie", "Wrapping")}: ${lang()==="en" && p.celofan.en || p.celofan.name}`; options.append(w); }
      controls.append(minus, value, plus, remove); body.append(name, sub, options, price, controls); row.append(img, body); itemsNode.append(row);
    });
    const totalQty = cart.reduce((n,x) => n+x.qty,0), total = cart.reduce((n,x) => n+x.qty*x.product.price,0);
    if (emptyNode) emptyNode.hidden = totalQty > 0;
    if (footerNode) footerNode.hidden = totalQty === 0;
    $("#cartTotal").textContent = money(total);
    finish?.();
  }
  function changeQty(id, delta) {
    const item = cart.find(x => x.id === id); if (!item) return;
    if (delta > 0 && item.qty >= 50) return;
    ga(delta>0?"add_to_cart":"remove_from_cart", [{product:item.product,qty:Math.abs(delta)}]);
    item.qty += delta; if (item.qty <= 0) cart = cart.filter(x => x.id !== id);
    save(); renderCart();
  }
  let cartTrigger;
  function openCart() {
    confirmationPanel.hidden = true;
    emptyNode.hidden = cart.length > 0;
    $("#cartTitle").textContent = text("Twój koszyk", "Your basket");
    ga("view_cart");
    cartTrigger = document.activeElement === $("#gfMobileCart") ? $("#gfMobileCart") : cartButton;
    document.body.classList.add("cart-open");
    overlay.inert = false;
    overlay.hidden = false;
    cartDrawer.scrollTop = footerNode.scrollTop = 0;
    cartDrawer.focus({preventScroll:true});
  }
  function closeCart() {
    if ($("#cartSubmitOrder").disabled) return;
    if (!checkoutForm.hidden) {
      restoreBuyNowCart();
      checkoutForm.hidden = true;
      if (checkoutOpen) checkoutOpen.hidden = false;
      if ($("#cartClear")) $("#cartClear").hidden = false;
    }
    overlay.inert = true; overlay.hidden = true; document.body.classList.remove("cart-open"); cartTrigger?.focus({preventScroll:true});
  }
  cartButton?.addEventListener("click", openCart);
  overlay.addEventListener("click", e => { if (e.target.closest("[data-cart-close]")) closeCart(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !overlay.hidden) closeCart(); });
  $("#cartClear")?.addEventListener("click", () => { ga("remove_from_cart"); cart = []; save(); renderCart(); });
  const checkoutForm = $("#checkoutForm");
  const checkoutOpen = $("#cartCheckoutOpen");
  const checkoutMessage = $("#checkoutMessage");
  const checkoutBack = $("#checkoutBack");
  let checkoutTurnstileId = null;
  function ensureTurnstile() {
    if (window.turnstile) { renderCheckoutTurnstile(); return; }
    if (document.querySelector('script[data-gf-turnstile]')) return;
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true; script.defer = true; script.dataset.gfTurnstile = "1";
    script.onload = renderCheckoutTurnstile;
    document.head.append(script);
  }
  function renderCheckoutTurnstile() {
    const node = $("#checkoutTurnstile");
    if (!node || !window.turnstile) return;
    if (checkoutTurnstileId === null) checkoutTurnstileId = window.turnstile.render(node, {
      sitekey: "0x4AAAAAAGAydmEpIY0_5ffE",
      theme: "auto",
      callback: token => { node.dataset.token = token; },
      "expired-callback": () => { node.dataset.token = ""; },
      "error-callback": () => { node.dataset.token = ""; }
    });
  }
  function resetCheckoutTurnstile() {
    const node = $("#checkoutTurnstile");
    if (node) node.dataset.token = "";
    if (window.turnstile && checkoutTurnstileId !== null) window.turnstile.reset(checkoutTurnstileId);
  }
  const fields = checkoutForm.elements;
  const phonePattern = "(?:[^0-9]*[0-9]){6,}[^0-9]*";
  fields.phone.pattern = fields.recipientPhone.pattern = phonePattern;
  const dateInput = fields.deliveryDate;
  const times = fields.deliveryTime;
  function deliveryWindow(now) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone:"Europe/Warsaw", year:"numeric", month:"numeric", day:"numeric", hour:"numeric", hourCycle:"h23"
    }).formatToParts(now);
    const get = key => Number(parts.find(p => p.type === key).value);
    const tomorrow = new Date(Date.UTC(get("year"), get("month")-1, get("day")+1));
    return { date: tomorrow.toISOString().slice(0,10), hour: get("hour") < 21 ? 9 : 12 };
  }
  function updateTimes() {
    const first = deliveryWindow(new Date());
    dateInput.min = first.date;
    const limit = new Date(first.date);
    limit.setUTCFullYear(limit.getUTCFullYear()+1, limit.getUTCMonth(), 0);
    dateInput.max = limit.toISOString().slice(0,10);
    $("#firstDelivery").textContent = text("Najwcześniej jutro od ", "Earliest delivery tomorrow from ") + (first.hour === 9 ? "09:00" : "12:00");
    times.options[1].disabled = dateInput.value === first.date && first.hour === 12;
    if (times.selectedOptions[0]?.disabled) {
      times.value = "";
      checkoutMessage.textContent = text("Wybierz nową godzinę dostawy.", "Choose another delivery time.");
    }
    times.options[1].hidden = times.options[1].disabled;
  }
  dateInput.addEventListener("change", updateTimes);
  times.addEventListener("focus", updateTimes);
  function giftOptions() {
    const recipient = $("#gfRecipient");
    recipient.disabled = recipient.hidden = !fields.gift.checked;
    $("#gfCard").hidden = fields.greeting.disabled = !fields.card.checked;
  }
  fields.gift.onchange = fields.card.onchange = giftOptions;
  function orderNotes() {
    const lines = [];
    if (fields.gift.checked) lines.push("Odbiorca: " + fields.recipient.value.trim() + ", tel. " + fields.recipientPhone.value.trim());
    if (fields.card.checked) lines.push("Bilecik: " + fields.greeting.value.trim());
    if (fields.notes.value.trim()) lines.push((lines.length ? "Uwagi: " : "") + fields.notes.value.trim());
    return lines.join("\n");
  }
  function beginCheckout() {
    if (!cart.length) return;
    ga("begin_checkout");
    confirmationPanel.hidden = emptyNode.hidden = checkoutOpen.hidden = $("#cartClear").hidden = true;
    checkoutMessage.textContent = "";
    checkoutForm.hidden = false;
    $("#cartTitle").textContent = text("Twoje zamówienie", "Your order");
    checkoutForm.prepend(checkoutBack);
    checkoutBack.textContent = editSelection ? text("Edytuj bukiet", "Edit bouquet") : text("Wróć do koszyka", "Back to basket");
    giftOptions();
    updateTimes();
    if (dateInput.value < dateInput.min) { dateInput.value = dateInput.min; times.value = ""; updateTimes(); }
    ensureTurnstile();
    cartDrawer.scrollTop = footerNode.scrollTop = 0;
    cartDrawer.focus({preventScroll:true});
  }
  checkoutOpen.addEventListener("click", beginCheckout);
  checkoutBack.addEventListener("click", () => {
    if ($("#cartSubmitOrder").disabled) return;
    checkoutMessage.textContent = "";
    if (editSelection) {
      const edit = editSelection;
      closeCart();
      edit();
      return;
    }
    checkoutForm.hidden = true;
    $("#cartTitle").textContent = text("Twój koszyk", "Your basket");
    checkoutOpen.hidden = $("#cartClear").hidden = false;
    checkoutOpen.focus();
  });
  checkoutForm?.addEventListener("submit", async event => {
    event.preventDefault();
    updateTimes();
    if (!cart.length || !checkoutForm.reportValidity()) return;
    if (fields.card.checked && !fields.greeting.value.trim()) {
      checkoutMessage.textContent = text("Wpisz tekst na bileciku.", "Enter a gift message.");
      fields.greeting.focus();
      return;
    }
    const notes = orderNotes();
    if (notes.length > 500) {
      checkoutMessage.textContent = text("Skróć uwagi lub tekst na bileciku o ", "Shorten your notes or gift message by ") + (notes.length - 500) + text(" znaków.", " characters.");
      fields.notes.focus();
      return;
    }
    if (!dateInput?.value) { monthSelect?.focus(); return; }
    const submit = $("#cartSubmitOrder");
    const formData = new FormData(checkoutForm);
    const analyticsCart = cart.map(x=>({product:x.product,qty:x.qty}));
    const payload = {
      customer: {
        name: String(formData.get("name") || "").trim(),
        phone: String(formData.get("phone") || "").trim(),
        address: String(formData.get("address") || "").trim(),
        deliveryDate: String(formData.get("deliveryDate") || ""),
        deliveryTime: String(formData.get("deliveryTime") || ""),
        notes
      },
      language: lang(),
      turnstileToken: $("#checkoutTurnstile")?.dataset.token || "",
      items: cart.map(({product, qty}) => ({
        name: product.name?.[lang()] || product.name?.pl || product.name?.en || "",
        quantity: qty,
        price: Number(product.price),
        celofan: product.celofan?.name || "Transparentny",
        celofanId: product.celofan?.id || "transparentny",
        bouquetColor: product.bouquetColor?.name || "",
        bouquetColorHex: product.bouquetColor?.hex || "",
        flowerCount: Number(product.flowerCount || 0),
        flowerCountLabel: product.flowerCountLabel || ""
      }))
    };
    if (submit.disabled) return;
    submit.disabled = true;
    checkoutBack.disabled = $(".drawer-close",overlay).disabled = true;
    submit.textContent = text("Wysyłanie…", "Sending…");
    if (checkoutMessage) checkoutMessage.textContent = "";
    try {
      const response = await fetch(ORDER_API_URL, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || text("Nie udało się wysłać zamówienia. Spróbuj ponownie.", "Could not submit the order. Please try again."));
      window.GentAnalytics?.purchase(result.orderId, analyticsCart);
      // Keep only the latest order in this browser tab for immediate tracking.
      // Persistent storage is optional and managed on the tracking page.
      try {
        const id = String(result.orderId || "").trim().toUpperCase();
        const phone = payload.customer.phone.replace(/[^0-9]/g, "");
        if (/^GF-[A-Z0-9]{1,37}$/.test(id) && phone.length >= 6 && phone.length <= 30) {
          sessionStorage.setItem("gf-track-latest-v1", JSON.stringify({id, phone, savedAt: Date.now()}));
        } else sessionStorage.removeItem("gf-track-latest-v1");
      } catch {}
      resetCheckoutTurnstile();
      cart = buyNowBackup ? buyNowBackup : [];
      buyNowBackup = null;
      save(); renderCart();
      checkoutForm.reset();
      checkoutMessage.textContent = "";
      cartDrawer.scrollTop = 0;
      editSelection = null;
      giftOptions();
      checkoutForm.hidden = true;
      checkoutOpen.hidden = false;
        $("#cartClear").hidden = false;
      if (emptyNode) emptyNode.hidden = true;
      if (confirmationPanel) {
        const number = $("#confirmationOrderNumber", confirmationPanel);
        if (number) number.textContent = String(result.orderId || "");
        confirmationPanel.hidden = false;
      }
      cartDrawer.focus({preventScroll:true});
    } catch (error) {
      resetCheckoutTurnstile();
      if (checkoutMessage) checkoutMessage.textContent = error instanceof TypeError ? text("Sprawdź połączenie i spróbuj ponownie.", "Check your connection and try again.") : error.message || text("Błąd połączenia. Spróbuj ponownie.", "Connection error. Please try again.");
    } finally {
      checkoutBack.disabled = $(".drawer-close",overlay).disabled = false;
      submit.disabled = false;
      submit.innerHTML = `${text("Złóż zamówienie", "Place order")} <span>→</span>`;
    }
  });

  if (nav && cartButton) {
    const bar=document.createElement("nav"); bar.className="gf-mobile-nav"; bar.setAttribute("aria-label",text("Szybka nawigacja","Quick navigation"));
    const icons={home:'<path d="M3 10 12 3l9 7v10h-6v-7H9v7H3z"/>',shop:'<path d="M4 7h16l-1 14H5zM8 8V6a4 4 0 0 1 8 0v2"/>',heart:'<path d="M12 21 4 13C-2 6 7 1 12 8c5-7 14-2 8 5z"/>',cart:'<path d="M3 5h2l3 11h11l3-9H6M9 20h.01M18 20h.01"/>'};
    const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]}</svg>`;
    bar.innerHTML=`<a href="./">${icon('home')}<span data-gf-pl="Start" data-gf-en="Home">Start</span></a><a href="./shop">${icon('shop')}<span data-gf-pl="Katalog" data-gf-en="Shop">Katalog</span></a><a href="./shop?favorites=1#shop">${icon('heart')}<span data-gf-pl="Ulubione" data-gf-en="Favorites">Ulubione</span></a><button type="button" id="gfMobileCart">${icon('cart')}<span data-gf-pl="Koszyk" data-gf-en="Cart">Koszyk</span><small id="mobileCartCount"></small></button>`;
    document.body.append(bar); $("#gfMobileCart").addEventListener("click",openCart); document.body.classList.add("gf-mobile-enabled");
  }
  function localizeLinks() {
    if (!routed) return;
    for (const a of document.querySelectorAll("a[href]")) {
      if (a.origin !== location.origin) continue;
      if (a.getAttribute("href").startsWith("#")) a.href = location.pathname + location.search + a.hash;
      else if (lang() === "en" && ["/","/shop","/about","/contacts","/collection","/delivery"].includes(a.pathname)) a.pathname = "/en" + a.pathname;
    }
  }
  localizeLinks();
  document.addEventListener("gf-language", () => {
    localizeLinks();
    localizeExtras();
    searchInput.placeholder = text("Szukaj według nazwy lub opisu", "Search by name or description");
    fields.address.placeholder = text("Ulica, numer domu/mieszkania, miasto", "Street, building/apartment number, city");
    $(".drawer-close",overlay).setAttribute("aria-label",text("Zamknij","Close"));
    $("#cartSubmitOrder").textContent = text("Złóż zamówienie →","Place order →");
    $("#cartCheckoutOpen").textContent = text("Przejdź do zamówienia →","Proceed to checkout →");
    updateCount();
    renderCart();
  });
  if(grid) enhanceCards(); else localizeExtras();
  updateCount(); renderCart();
})();
