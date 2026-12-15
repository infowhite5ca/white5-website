/* Keep the familiar top WhatsApp action without duplicating it when the header is on screen. */
(() => {
  const button = document.querySelector('.subpage-whatsapp');
  if (!button || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(entries => {
    document.body.classList.toggle('header-whatsapp-visible', entries[0].isIntersecting);
  }, {threshold:0.5}).observe(button);
})();