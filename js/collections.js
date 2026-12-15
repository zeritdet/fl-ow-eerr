globalThis.GentCollections = {
  key(collection) {
    if (typeof collection.id === 'string' && collection.id.trim()) return collection.id.trim();
    return new URL(collection.url || '', 'https://gentflowers.com/').searchParams.get('id') || '';
  },
  url(collection) {
    return './collection.html?id=' + encodeURIComponent(this.key(collection));
  }
};
