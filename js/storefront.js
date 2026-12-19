(() => {
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => [...r.querySelectorAll(s)];
  const KEY = "gent-cart-v1";
  const ORDER_API_URL = "https://gent-flowers-orders.zeritdet.workers.dev/api/orders";
  let cart = [];
  let buyNowBackup = null;
  try { cart = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { cart = []; }
  const lang = () => localStorage.getItem("gent-language") || document.documentElement.lang || "pl";
  const text = (pl, en) => lang() === "en" ? en : pl;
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
  function buyNow(product) {
    if (!product) return;
    if(product.availability && product.availability!=="available"){toast(text("Bukiet niedostępny", "Bouquet unavailable"));return;}
    buyNowBackup = cart.map(item => ({ ...item }));
    const wrap = product.celofan || {id:"transparentny",name:"Transparentny"};
    const color = product.bouquetColor || null;
    cart = [{ id: `${productId(product)}::${wrap.id}::${color?.hex || "default"}`, product: {...product,celofan:wrap,bouquetColor:color}, qty: 1 }];
    if (confirmationPanel) confirmationPanel.hidden = true;
    save(); renderCart(); openCart();
    ga("begin_checkout");
    if (checkoutForm) {
      checkoutForm.hidden = false;
      ensureTurnstile();
      if (checkoutOpen) checkoutOpen.hidden = true;
      if ($("#cartClear")) $("#cartClear").hidden = true;
      checkoutForm.elements.name.focus({preventScroll:true});
    }
  }
  function restoreBuyNowCart() {
    if (!buyNowBackup) return;
    cart = buyNowBackup;
    buyNowBackup = null;
    save(); renderCart();
  }
  window.GentStore = { add, buyNow };

  // Search panel
  const searchButton = $$("button.icon").find(b => /szukaj|search/i.test(b.getAttribute("aria-label") || ""));
  const nav = $(".nav");
  let searchPanel = $("#catalogSearch");
  if (!searchPanel && nav) {
    searchPanel = document.createElement("section");
    searchPanel.id = "catalogSearch"; searchPanel.className = "catalog-search"; searchPanel.hidden = true;
    searchPanel.innerHTML = `<label class="search-label" for="catalogSearchInput">${text("Szukaj bukietu", "Search bouquets")}</label><div class="search-field-wrap"><input id="catalogSearchInput" type="search" autocomplete="off" placeholder="${text("Wpisz nazwę, kwiat lub dowolne słowo z opisu…", "Type a name, flower or any word from the description…")}"><button type="button" class="search-clear" id="catalogSearchClear">${text("Wyczyść", "Clear")}</button></div><p class="search-meta" id="catalogSearchMeta" aria-live="polite"></p>`;
    nav.after(searchPanel);
  }
  const searchInput = $("#catalogSearchInput");
  const searchMeta = $("#catalogSearchMeta");
  const grid = $("#productGrid");
  let favorites = new Set();
  try { const stored = JSON.parse(localStorage.getItem("gent-favorites-v1") || "[]"); if (Array.isArray(stored)) favorites = new Set(stored); } catch {}
  const filters = document.createElement("div"); filters.className = "gf-filters";
  filters.innerHTML = `<label><span data-gf-pl="Budżet" data-gf-en="Budget">Budżet</span><select id="gfMaxPrice"><option value="" data-gf-pl="Dowolny" data-gf-en="Any">Dowolny</option><option value="100">≤ 100 zł</option><option value="150">≤ 150 zł</option><option value="200">≤ 200 zł</option></select></label><label class="gf-check"><input id="gfAvailable" type="checkbox"><span data-gf-pl="Dostępne" data-gf-en="Available">Dostępne</span></label><label class="gf-check"><input id="gfFavorites" type="checkbox"><span data-gf-pl="Ulubione" data-gf-en="Favorites">Ulubione</span></label><span id="gfResults" role="status"></span>`;
  if (grid) grid.before(filters);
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
      const selected=favorites.has(productId(p)); if (!button.firstChild) button.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path class="ui-fill" d="M12 21 4 13C-2 6 7 1 12 8c5-7 14-2 8 5z"/><path stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" d="M12 21 4 13C-2 6 7 1 12 8c5-7 14-2 8 5z"/></svg>'; button.setAttribute("aria-pressed",String(selected)); button.setAttribute("aria-label",selected?text("Usuń z ulubionych","Remove from favorites"):text("Dodaj do ulubionych","Add to favorites"));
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
    if (empty) empty.hidden = shown !== 0;
  }
  searchButton?.addEventListener("click", () => {
    if (!searchPanel) return;
    searchPanel.hidden = !searchPanel.hidden;
    if (!searchPanel.hidden) { $("#catalogSearchInput")?.focus(); searchPanel.scrollIntoView({ block: "nearest" }); }
    else { if (searchInput) searchInput.value = ""; searchProducts(); }
  });
  searchInput?.addEventListener("input", searchProducts);
  let searchTimer; searchInput?.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(searchInput.value.trim())window.GentAnalytics?.event("catalog_search",{});},650);});
  $("#catalogSearchClear")?.addEventListener("click", () => { searchInput.value = ""; searchProducts(); searchInput.focus(); });

  // Cart drawer
  const cartButton = $(".tools .cart");
  let overlay = $("#gentCart");
  if (!overlay) {
    overlay = document.createElement("div"); overlay.id = "gentCart"; overlay.className = "cart-overlay"; overlay.hidden = true;
    overlay.innerHTML = `<div class="cart-backdrop" data-cart-close></div><aside class="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cartTitle" tabindex="-1"><div class="cart-drawer-head"><div><div class="eyebrow">${text("GENT FLOWERS", "GENT FLOWERS")}</div><h2 id="cartTitle">${text("Twój koszyk", "Your basket")}</h2></div><button class="drawer-close" type="button" aria-label="${text("Zamknij", "Close")}" data-cart-close>×</button></div><div class="cart-items" id="cartItems"></div><p class="cart-empty" id="cartEmpty">${text("Twój koszyk jest pusty.", "Your basket is empty.")}</p><div class="cart-footer" id="cartFooter"><div class="cart-total"><span>${text("Razem", "Total")}</span><strong id="cartTotal">0 zł</strong></div><button class="button cart-checkout-open" id="cartCheckoutOpen" type="button">${text("Przejdź do zamówienia", "Proceed to checkout")} <span>→</span></button><form class="checkout-form" id="checkoutForm" hidden><h3>${text("Dane do dostawy", "Delivery details")}</h3><label>${text("Imię i nazwisko", "Full name")}<input name="name" autocomplete="name" required minlength="2" maxlength="100"></label><label>${text("Numer telefonu", "Phone number")}<input name="phone" type="tel" autocomplete="tel" required minlength="6" maxlength="30" placeholder="+48 ..."></label><label>${text("Adres dostawy", "Delivery address")}<input name="address" autocomplete="street-address" required minlength="5" maxlength="200" placeholder="${text("Ulica, numer domu/mieszkania, miasto", "Street, building/apartment number, city")}"></label><label class="delivery-date-field">${text("Data dostawy", "Delivery date")}<div class="delivery-date-picker"><select id="deliveryMonth" aria-label="${text("Miesiąc dostawy", "Delivery month")}" required><option value="">${text("Miesiąc", "Month")}</option></select><select id="deliveryDay" aria-label="${text("Dzień dostawy", "Delivery day")}" required disabled><option value="">${text("Dzień", "Day")}</option></select></div><input name="deliveryDate" type="hidden"></label><label>${text("Preferowana godzina", "Preferred time")}<select name="deliveryTime" required><option value="">${text("Wybierz godzinę", "Choose a time")}</option><option>09:00–12:00</option><option>12:00–15:00</option><option>15:00–18:00</option><option>18:00–21:00</option></select></label><label>${text("Uwagi do zamówienia (opcjonalnie)", "Order notes (optional)")}<textarea name="notes" rows="3" maxlength="500"></textarea></label><div class="cf-turnstile" id="checkoutTurnstile" data-sitekey="0x4AAAAAAGAydmEpIY0_5ffE"></div><p class="checkout-message" id="checkoutMessage" role="status" aria-live="polite"></p><button class="button cart-submit-order" id="cartSubmitOrder" type="submit">${text("Wyślij zamówienie", "Place order")} <span>→</span></button><button class="cart-clear checkout-back" id="checkoutBack" type="button">${text("Wróć do koszyka", "Back to basket")}</button></form><button class="cart-clear" id="cartClear" type="button">${text("Wyczyść koszyk", "Clear basket")}</button><p>${text("Podsumowanie możesz wysłać nam, aby potwierdzić zamówienie.", "Copy the summary and send it to us to confirm your order.")}</p></div></aside>`;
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
    confirmationPanel.innerHTML = `<div class="order-confirmation-icon" aria-hidden="true">✓</div><h3>${text("Dziękujemy za zamówienie!", "Thank you for your order!")}</h3><p>${text("Twoje zamówienie zostało wysłane. Status możesz sprawdzić bez ponownego wpisywania danych.", "Your order has been sent. You can check its status without re-entering your details.")}</p><p class="order-confirmation-number-label">${text("Twój numer zamówienia:", "Your order number:")}</p><p class="order-confirmation-number" id="confirmationOrderNumber"></p><p class="order-confirmation-hint">${text("Na innym urządzeniu użyj numeru zamówienia i telefonu.", "On another device, use your order number and phone.")}</p><button class="order-copy-number" id="copyOrderNumber" type="button">${text("Kopiuj numer", "Copy order number")}</button><a class="button order-track-link" href="./tracking.html?latest=1">${text("Śledź zamówienie", "Track your order")} →</a>`;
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
      if (p.bouquetColor?.name) { const c = document.createElement("div"); c.textContent = `${text("Kolor bukietu", "Bouquet color")}: ${p.bouquetColor.name}`; options.append(c); }
      if (p.flowerCount) { const f = document.createElement("div"); f.textContent = `${text("Liczba kwiatów", "Number of flowers")}: ${p.flowerCount}`; options.append(f); }
      if (p.celofan?.name) { const w = document.createElement("div"); w.textContent = `${text("Celofan", "Wrapping")}: ${p.celofan.name}`; options.append(w); }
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
    ga("view_cart");
    cartTrigger = document.activeElement === $("#gfMobileCart") ? $("#gfMobileCart") : cartButton;
    document.body.classList.add("cart-open");
    overlay.inert = false;
    overlay.hidden = false;
    cartDrawer.focus({preventScroll:true});
  }
  function closeCart() {
    if (buyNowBackup) {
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
  const dateInput = checkoutForm?.elements.deliveryDate;
  const monthSelect = $("#deliveryMonth", checkoutForm);
  const daySelect = $("#deliveryDay", checkoutForm);
  if (dateInput && monthSelect && daySelect) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const locale = lang() === "en" ? "en-US" : "pl-PL";
    const monthFormatter = new Intl.DateTimeFormat(locale, { month: "long" });
    const months = Array.from({ length: 12 }, (_, offset) => {
      const date = new Date(today.getFullYear(), today.getMonth() + offset, 1);
      return { year: date.getFullYear(), month: date.getMonth(), label: monthFormatter.format(date) };
    });
    months.forEach((item, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `${item.label} ${item.year}`;
      monthSelect.append(option);
    });
    const updateDays = () => {
      const selectedMonth = monthSelect.value === "" ? null : months[Number(monthSelect.value)];
      daySelect.replaceChildren(new Option(text("Dzień", "Day"), ""));
      dateInput.value = "";
      if (!selectedMonth) {
        daySelect.disabled = true;
        return;
      }
      const daysInMonth = new Date(selectedMonth.year, selectedMonth.month + 1, 0).getDate();
      const firstDay = selectedMonth.year === today.getFullYear() && selectedMonth.month === today.getMonth()
        ? today.getDate() : 1;
      for (let day = firstDay; day <= daysInMonth; day++) {
        daySelect.add(new Option(String(day), String(day)));
      }
      daySelect.disabled = false;
    };
    monthSelect.addEventListener("change", updateDays);
    daySelect.addEventListener("change", () => {
      const selectedMonth = monthSelect.value === "" ? null : months[Number(monthSelect.value)];
      dateInput.value = selectedMonth && daySelect.value
        ? `${selectedMonth.year}-${String(selectedMonth.month + 1).padStart(2, "0")}-${String(Number(daySelect.value)).padStart(2, "0")}`
        : "";
    });
  }
  checkoutOpen?.addEventListener("click", () => {
    if (!cart.length) return;
    ga("begin_checkout");
    if (confirmationPanel) confirmationPanel.hidden = true;
    if (emptyNode) emptyNode.hidden = true;
    checkoutForm.hidden = false;
    ensureTurnstile();
    checkoutOpen.hidden = true;
    $("#cartClear").hidden = true;
    checkoutForm.elements.name.focus();
  });
  checkoutBack?.addEventListener("click", () => {
    checkoutForm.hidden = true;
    checkoutOpen.hidden = false;
    $("#cartClear").hidden = false;
    if (buyNowBackup) restoreBuyNowCart();
    if (checkoutMessage) checkoutMessage.textContent = "";
  });
  checkoutForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!cart.length || !checkoutForm.reportValidity()) return;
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
        notes: String(formData.get("notes") || "").trim()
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
    submit.disabled = true;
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
      monthSelect?.dispatchEvent(new Event("change"));
      checkoutForm.hidden = true;
      checkoutOpen.hidden = false;
        $("#cartClear").hidden = false;
      if (emptyNode) emptyNode.hidden = true;
      if (confirmationPanel) {
        const number = $("#confirmationOrderNumber", confirmationPanel);
        if (number) number.textContent = String(result.orderId || "");
        confirmationPanel.hidden = false;
      }
      toast(text("Zamówienie wysłane! Dziękujemy.", "Order sent! Thank you."));
    } catch (error) {
      resetCheckoutTurnstile();
      if (checkoutMessage) checkoutMessage.textContent = error.message || text("Błąd połączenia. Spróbuj ponownie.", "Connection error. Please try again.");
    } finally {
      submit.disabled = false;
      submit.innerHTML = `${text("Wyślij zamówienie", "Place order")} <span>→</span>`;
    }
  });

  if (nav && cartButton) {
    const bar=document.createElement("nav"); bar.className="gf-mobile-nav"; bar.setAttribute("aria-label",text("Szybka nawigacja","Quick navigation"));
    const icons={home:'<path d="M3 10 12 3l9 7v10h-6v-7H9v7H3z"/>',shop:'<path d="M4 7h16l-1 14H5zM8 8V6a4 4 0 0 1 8 0v2"/>',heart:'<path d="M12 21 4 13C-2 6 7 1 12 8c5-7 14-2 8 5z"/>',cart:'<path d="M3 5h2l3 11h11l3-9H6M9 20h.01M18 20h.01"/>'};
    const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k]}</svg>`;
    bar.innerHTML=`<a href="./index.html">${icon('home')}<span data-gf-pl="Start" data-gf-en="Home">Start</span></a><a href="./shop.html">${icon('shop')}<span data-gf-pl="Katalog" data-gf-en="Shop">Katalog</span></a><a href="./shop.html?favorites=1#shop">${icon('heart')}<span data-gf-pl="Ulubione" data-gf-en="Favorites">Ulubione</span></a><button type="button" id="gfMobileCart">${icon('cart')}<span data-gf-pl="Koszyk" data-gf-en="Cart">Koszyk</span><small id="mobileCartCount"></small></button>`;
    document.body.append(bar); $("#gfMobileCart").addEventListener("click",openCart); document.body.classList.add("gf-mobile-enabled");
  }
  if(grid) enhanceCards(); else localizeExtras();
  updateCount(); renderCart();
})();
