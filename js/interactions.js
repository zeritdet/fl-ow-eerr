(() => {
  const root = document.documentElement;
  const motion = () => root.classList.contains('motion-ready');
  const tokens = getComputedStyle(root);
  const ms = key => parseFloat(tokens.getPropertyValue('--' + key));
  const ease = tokens.getPropertyValue('--ease').trim();
  const animate = (node, frames, duration = 'tap') => {
    if (motion() && node?.animate) return node.animate(frames, {duration:ms(duration), easing:ease});
  };

  // Measure the selected button in layout coordinates, independent of the press transform.
  const tracks = '.language,.languages,.view-controls,.celofan-options,.flower-quantity-segmented';
  function position(group) {
    const current = group.querySelector('button[aria-pressed=true]');
    if (!current?.offsetWidth) return;
    const values = {x:current.offsetLeft, y:current.offsetTop, w:current.offsetWidth, h:current.offsetHeight};
    for (const [key,value] of Object.entries(values)) group.style.setProperty('--' + key, value + 'px');
    group.classList.add('ui-track');
  }
  const sizes = new ResizeObserver(entries => {
    for (const {target} of entries) {
      if (target.matches('.nav')) root.style.setProperty('--header', target.offsetHeight + 'px');
      else position(target);
    }
  });
  const nav = document.querySelector('.nav');
  const hero = document.querySelector('.hero-image');
  if (nav) sizes.observe(nav);
  let pending = false;
  function updateScroll() {
    pending = false;
    nav?.classList.toggle('is-scrolled', scrollY > 40);
    if (hero && motion()) hero.style.setProperty('--depth', Math.min(12, Math.max(0, scrollY * .035)) + 'px');
  }
  if (nav || hero) {
    updateScroll();
    addEventListener('scroll', () => {
      if (!pending) requestAnimationFrame(updateScroll);
      pending = true;
    }, {passive:true});
  }

  document.fonts.ready.then(() => document.querySelectorAll(tracks).forEach(position));
  // All content stays visible if a frame or an observer callback is delayed.
  const reveal = new IntersectionObserver(entries => {
    let index = 0;
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      reveal.unobserve(target);
      if (!motion() || target.closest('[hidden]')) continue;
      target.style.setProperty('--delay', (index++ % 4) * ms('step') + 'ms');
      target.classList.add('ui-reveal');
    }
  }, {threshold:0.04});
  const cards = '.product,.collection';
  const targets = tracks + ',' + cards;
  function observe(node) {
    if (node.matches(tracks)) sizes.observe(node);
    else reveal.observe(node);
  }
  function visit(node, action) {
    if (node.nodeType !== 1) return;
    if (node.matches(targets)) action(node);
    node.querySelectorAll(targets).forEach(action);
  }
  visit(document.body, observe);
  document.addEventListener('load', ({target}) => {
    if (target.matches?.('.product-photo img,.collection img,.hero-image img,.cms-extra-section img')) {
      target.classList.add('ui-ready');
    }
  }, true);
  new MutationObserver(records => {
    const changed = new Set();
    for (const record of records) {
      if (record.type === 'attributes') {
        const group = record.target.closest(tracks);
        if (group) changed.add(group);
        continue;
      }
      for (const node of record.removedNodes) visit(node, el => {
        reveal.unobserve(el);
        sizes.unobserve(el);
      });
      for (const node of record.addedNodes) visit(node, observe);
    }
    changed.forEach(position);
  }).observe(document.body, {subtree:true, childList:true, attributeFilter:['aria-pressed']});

  function switchView(grid, apply) {
    if (!motion()) return apply();
    if (document.startViewTransition) {
      document.startViewTransition(apply);
    } else {
      apply();
      animate(grid, [{opacity:.4},{opacity:1}]);
    }
  }
  function added(card) {
    document.querySelector('#storeToast')?.classList.add('ui-added');
    const quick = card.querySelector('.quick');
    if (quick) {
      quick.dataset.added = root.lang.startsWith('en') ? 'Added ✓' : 'Dodano ✓';
      document.querySelector('#modalAdd').dataset.added = quick.dataset.added;
      clearTimeout(quick.uiTimer);
      quick.uiTimer = setTimeout(() => delete quick.dataset.added, ms('success'));
    }
    animate(document.querySelector('#gfMobileCart svg'), [{transform:'none'},{transform:'translateY(-4px)'},{transform:'none'}], 'enter');
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let pendingLanguage;
  function switchLanguage(next, apply) {
    if (pendingLanguage) {
      pendingLanguage = {next, apply};
      return;
    }
    if (next === root.lang) return;
    if (reduced.matches || !motion()) return apply();
    if (document.startViewTransition) {
      pendingLanguage = {next, apply};
      const transition = document.startViewTransition(() => {
        const latest = pendingLanguage;
        pendingLanguage = null;
        if (latest.next !== root.lang) latest.apply();
      });
      // A second switch can interrupt the previous fade.
      transition.ready.catch(error => {
        if (error.name !== 'AbortError') throw error;
      });
    } else {
      apply();
      animate(document.body, [{opacity:.65}, {opacity:1}]);
    }
  }

  function changePrice(price, previous, next, increasing) {
    if (previous === next) return;
    if (reduced.matches || !motion()) {
      price.textContent = next;
      return;
    }
    const reel = document.createElement('span');
    reel.className = 'price-reel';
    const current = document.createElement('span');
    current.textContent = next.slice(0, next.lastIndexOf(' '));
    const old = document.createElement('span');
    old.textContent = previous.slice(0, previous.lastIndexOf(' '));
    old.setAttribute('aria-hidden', 'true');
    reel.append(old, current);
    price.replaceChildren(reel, next.slice(current.textContent.length));
    const shift = increasing ? 100 : -100;
    const move = y => ({transform:'translateY(' + y + '%)'});
    animate(old, [move(0), move(-shift)], 'enter');
    const roll = animate(current, [move(shift), move(0)], 'enter');
    const finish = () => {
      if (price.firstChild === reel) price.textContent = next;
    };
    if (roll) roll.onfinish = finish;
    else finish();
  }

  let photoRequest = 0;
  async function changePhoto(image, src, initial = false) {
    const request = ++photoRequest;
    const frame = image.parentElement;
    if (initial || reduced.matches || !motion() || !image.naturalWidth) {
      frame.querySelector('.photo-outgoing')?.remove();
      image.src = src;
      return;
    }
    if (image.getAttribute('src') === src) return;
    const incoming = new Image();
    incoming.src = src;
    try { await incoming.decode(); }
    catch { return; }
    if (request !== photoRequest) return;
    frame.querySelector('.photo-outgoing')?.remove();
    const old = image.cloneNode(false);
    old.removeAttribute('id');
    old.setAttribute('aria-hidden', 'true');
    old.classList.add('photo-outgoing');
    image.after(old);
    image.src = src;
    const fade = animate(old, [{opacity:1}, {opacity:0}], 'photo');
    if (fade) fade.onfinish = () => old.remove();
    else old.remove();
  }

  // Storefront replaces all rows. Compare stable line IDs before and after rendering.
  function beforeCart(list) {
    const overlay = list.closest('.cart-overlay');
    if (overlay.hidden || !list.offsetWidth) return;
    const total = document.querySelector('#cartTotal');
    const previous = total.textContent;
    const active = document.activeElement;
    const focused = active.closest('.cart-item');
    const index = [...list.children].indexOf(focused);
    const control = focused ? [...focused.querySelectorAll('button')].indexOf(active) : -1;
    const old = new Map([...list.children].map(row => [row.dataset.line, {
      row, rect:row.getBoundingClientRect(), qty:row.querySelector('.cart-quantity-value').textContent
    }]));
    return () => {
      const roll = [{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}];
      if (total.textContent !== previous) animate(total, roll);
      for (const row of list.children) {
        const prior = old.get(row.dataset.line);
        if (!prior) { animate(row, roll); continue; }
        old.delete(row.dataset.line);
        const qty = row.querySelector('.cart-quantity-value');
        if (qty.textContent !== prior.qty) animate(qty, roll);
        const delta = prior.rect.top - row.getBoundingClientRect().top;
        if (delta) animate(row, [{transform:'translateY(' + delta + 'px)'},{transform:'none'}]);
      }
      if (control >= 0) {
        const next = list.children[Math.min(index,list.children.length - 1)];
        (next?.querySelectorAll('button')[control] || overlay.querySelector('.drawer-close'))?.focus({preventScroll:true});
      }
      if (!motion()) return;
      for (const {row,rect} of old.values()) {
        if (rect.bottom < 0 || rect.top > innerHeight) continue;
        row.inert = true;
        row.setAttribute('aria-hidden','true');
        Object.assign(row.style,{position:'fixed',top:rect.top+'px',left:rect.left+'px',width:rect.width+'px',zIndex:901,pointerEvents:'none'});
        document.body.append(row);
        const exit = animate(row,[{opacity:1},{opacity:0,transform:'scaleY(.8)'}],'fast');
        if (exit) exit.finished.finally(() => row.remove());
        else row.remove();
      }
    };
  }
  window.GentUI = {switchView, added, changePhoto, changePrice, switchLanguage, beforeCart};

  const panel = document.querySelector('.gf-product-detail');
  if (panel) {
    const handle = document.createElement('div');
    handle.className = 'ui-handle';
    handle.setAttribute('aria-hidden','true');
    panel.prepend(handle);
    let start = null;
    handle.onpointerdown = e => {
      if (!e.isPrimary || e.button !== 0) return;
      start = e.clientY;
      handle.setPointerCapture(e.pointerId);
      panel.classList.add('ui-dragging');
    };
    handle.onpointermove = e => {
      if (start !== null && e.isPrimary) panel.style.setProperty('--drag', Math.max(0,e.clientY-start)+'px');
    };
    handle.onpointercancel = handle.onpointerup = e => {
      if (start === null || !e.isPrimary) return;
      const close = e.type === 'pointerup' && e.clientY-start > 88;
      start = null;
      panel.classList.remove('ui-dragging');
      panel.style.removeProperty('--drag');
      if (close) document.querySelector('#modalClose').click();
    };
  }
  for (const overlay of document.querySelectorAll('.product-modal,.cart-overlay')) {
    const attribute = overlay.matches('.cart-overlay') ? 'hidden' : 'aria-hidden';
    new MutationObserver(() => {
      const closing = overlay.hidden || overlay.getAttribute('aria-hidden') === 'true';
      if (!closing && overlay.id === 'productModal') document.querySelector('#modalAdd').removeAttribute('data-added');
      overlay.classList.toggle('ui-closing', closing && motion());
    }).observe(overlay, {attributeFilter:[attribute]});
  }
  const cart = document.querySelector('.cart-overlay');
  if (cart) {
    cart.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const stops = [...cart.querySelectorAll('button:enabled,input:enabled,select:enabled,textarea:enabled,a[href],iframe')].filter(el => el.getClientRects().length);
      const first = stops[0], last = stops.at(-1);
      if (e.shiftKey ? [first,cart.querySelector('.cart-drawer')].includes(e.target) : e.target === last) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    });
  }
})();
