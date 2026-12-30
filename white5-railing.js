(() => {
  const link = document.getElementById('railing-estimate-link');
  const service = document.getElementById('quote-service');
  if (!link || !service) return;
  link.addEventListener('click', () => { service.value = 'Wooden Railing Installation'; });
})();
