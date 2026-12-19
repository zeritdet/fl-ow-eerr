(() => {
  const system = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => document.documentElement.classList.toggle('motion-ready', !system.matches);
  document.querySelectorAll('.hero-copy, .hero-image').forEach(node => node.classList.add('motion-hero-item','is-visible'));
  system.addEventListener('change', update);
  update();
})();
