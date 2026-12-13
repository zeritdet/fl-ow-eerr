/* Shared catalog operations. No network or browser state. */
globalThis.CatalogEditing = (() => {
  const key = p => String(p.product_key || p.name?.pl || '').trim().slice(0, 120);
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
  const equal = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  function index(products) {
    const map = new Map();
    for (const p of products) {
      const id = key(p);
      if (!id || map.has(id)) throw Error('Каталог содержит пустой или повторяющийся ключ букета.');
      map.set(id, p);
    }
    return map;
  }
  function merge(base, local, remote) {
    const before = index(base), mine = index(local), latest = index(remote);
    const result = new Map(latest);
    for (const id of new Set([...before.keys(), ...mine.keys()])) {
      const a = before.get(id), b = mine.get(id), c = latest.get(id);
      if (equal(a, b)) continue;
      if (!equal(a, c) && !equal(b, c)) {
        throw Error(`Букет «${b?.name?.pl || a?.name?.pl || id}» изменён другим редактором. Ваш черновик сохранён. Согласуйте изменения перед публикацией.`);
      }
      if (b) result.set(id, b); else result.delete(id);
    }
    return [...result.values()];
  }
  const pair = (v, max, required = false) => v && ['pl', 'en'].every(k => typeof v[k] === 'string' && v[k].length <= max && (!required || v[k].trim()));
  const price = v => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100000 && Math.abs(v * 100 - Math.round(v * 100)) < .00001;
  const image = v => typeof v === 'string' && /^\/(media|assets\/images)\/[^?#\\]+\.(png|jpe?g|webp|avif|gif)$/i.test(v) && !v.split('/').some(x => x === '..' || x === '.') && !/%|[\u0000-\u001f]/.test(v);
  function issue(p) {
    if (!pair(p.name, 120, true)) return 'заполните названия PL и EN';
    if (!price(p.price)) return 'укажите цену больше нуля, до 100000 zł, с точностью до гроша';
    if (!image(p.image)) return 'выберите фото из медиатеки';
    if (!pair(p.subtitle, 500) || !pair(p.description, 5000) || !pair(p.alt, 1000)) return 'проверьте длину текстов PL и EN';
    if (p.currency !== 'zł' || !['available', 'out', 'hidden'].includes(p.availability || 'available')) return 'проверьте валюту и наличие';
    if (p.badge && !pair(p.badge, 120)) return 'проверьте метку';
    if (p.quantity_variants !== undefined) {
      const counts = new Set();
      if (!Array.isArray(p.quantity_variants) || p.quantity_variants.length > 50) return 'проверьте варианты';
      for (const v of p.quantity_variants) {
        if (!Number.isInteger(v.count) || v.count < 1 || v.count > 10000 || !price(v.price) || counts.has(v.count)) return 'проверьте количество и цены вариантов';
        counts.add(v.count);
      }
    }
    if (p.palette !== undefined && (!Array.isArray(p.palette) || p.palette.length > 50 || p.palette.some(c => !pair(c.name, 60, true) || !/^#[0-9a-f]{6}$/i.test(c.hex) || (c.image && !image(c.image))))) return 'проверьте названия, HEX и фото цветов';
    return '';
  }
  function ready(base, local) {
    const previous = index(base), pending = [];
    const products = local.flatMap(p => {
      if (equal(previous.get(key(p)), p) || !issue(p)) return [p];
      pending.push(p);
      return previous.has(key(p)) ? [previous.get(key(p))] : [];
    });
    return { products, pending };
  }
  function validate(products) {
    index(products);
    if (products.length > 200) throw Error('В каталоге допускается до 200 букетов.');
    const names = new Set();
    for (const p of products) {
      const error = issue(p);
      if (error) throw Error(`«${p.name?.pl || 'Без названия'}»: ${error}.`);
      for (const name of new Set([p.name.pl.trim(), p.name.en.trim()])) {
        if (names.has(name)) throw Error(`Название «${name}» уже используется другим букетом.`);
        names.add(name);
      }
    }
  }
  return { key, equal, merge, issue, ready, validate };
})();
