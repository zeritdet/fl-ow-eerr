document.querySelectorAll('.hero-copy, .hero-image').forEach(node => node.classList.add('motion-hero-item', 'is-visible'));
document.documentElement.classList.add('motion-ready');

const homeBanner = document.querySelector('.page-home #home.hero');
if (homeBanner) {
  let inView = false;
  const updateLight = () => homeBanner.classList.toggle('light-active', inView && !document.hidden);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    updateLight();
  }).observe(homeBanner);
  document.addEventListener('visibilitychange', updateLight);
}
