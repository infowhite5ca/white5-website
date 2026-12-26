/* Swipe photos without adding visible controls or changing the card design. */
(() => {
  const galleries = [
    ['images/optimized/window-cleaning-3-jpg.webp', 'images/window-cleaning-11.jpg'],
    ['images/optimized/gutters-cleaning-3-jpg.webp', 'images/optimized/gutters-cleaning-6-jpg.webp'],
    ['images/power-washing-1.jpg', 'images/optimized/IMG-20260707-WA0003-jpg.webp'],
    ['images/white5-deck-restoration-calgary-detail.webp', 'images/white5-fence-restoration-calgary-wide.webp'],
    ['/images/flooring/vinyl-installation-in-progress.webp', '/images/flooring/office-carpet-tile-installation.webp']
  ];
  document.querySelectorAll('.service-card .service-cover').forEach((cover, cardIndex) => {
    const extras = galleries[cardIndex];
    if (!extras) return;
    const gallery = document.createElement('div');
    gallery.className = 'service-carousel';
    const track = document.createElement('div');
    track.className = 'service-carousel__track';
    track.tabIndex = 0;
    track.setAttribute('aria-label', cover.alt + '. Swipe or use arrow keys to browse photos.');
    cover.replaceWith(gallery);
    track.append(cover);
    extras.forEach((src, i) => {
      const photo = document.createElement('img');
      photo.src = src;
      photo.alt = cover.alt + ' — project photo ' + (i + 2);
      photo.loading = 'lazy';
      photo.decoding = 'async';
      track.append(photo);
    });
    track.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const current = Math.round(track.scrollLeft / (track.clientWidth || 1));
      const index = Math.max(0, Math.min(track.children.length - 1, current + (event.key === 'ArrowRight' ? 1 : -1)));
      track.scrollTo({left: index * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    });
    const previous = document.createElement('button');
    const next = document.createElement('button');
    const updateArrows = () => {
      previous.disabled = track.scrollLeft < 1;
      next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 1;
    };
    [previous, next].forEach((button, i) => {
      button.type = 'button';
      button.className = 'service-carousel__arrow ' + (i ? 'service-carousel__next' : 'service-carousel__previous');
      button.setAttribute('aria-label', i ? 'Next photo' : 'Previous photo');
      button.textContent = i ? '›' : '‹';
      button.addEventListener('click', () => {
        const current = Math.round(track.scrollLeft / (track.clientWidth || 1));
        const index = Math.max(0, Math.min(track.children.length - 1, current + (i ? 1 : -1)));
        track.scrollTo({left: index * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
      });
    });
    track.addEventListener('scroll', updateArrows, {passive: true});
    gallery.append(track, previous, next);
    requestAnimationFrame(updateArrows);
  });
})();
