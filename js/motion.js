(() => {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const heroItems = [...document.querySelectorAll('.hero-copy, .hero-image')];
  heroItems.forEach((node, index) => {
    node.classList.add('motion-hero-item');
    node.style.setProperty('--hero-delay', `${index * 120}ms`);
  });

  if (!reduceMotion.matches) root.classList.add('motion-ready');
  requestAnimationFrame(() => heroItems.forEach(node => node.classList.add('is-visible')));
})();
