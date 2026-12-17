(() => {
  const home = document.querySelector('.home');
  if (!home) return;
  home.classList.add('is-live');

  // Toggle buttons that crossfade the pictures in their section.
  home.querySelectorAll('[data-switch]').forEach(section => section.addEventListener('click', event => {
    const choice = event.target.closest('[data-choice]');
    if (!choice) return;
    section.querySelectorAll('[data-choice]').forEach(item => item.setAttribute('aria-pressed', String(item === choice)));
    section.querySelectorAll('[data-panel]').forEach(panel => panel.toggleAttribute('data-active', panel.dataset.panel === choice.dataset.choice));
  }));

  // Phones show the whole window small; this opens it large enough to read and pan.
  const viewer = home.querySelector('[data-viewer]');
  const picture = viewer.querySelector('[data-viewer-image]');
  home.addEventListener('click', event => {
    const figure = event.target.closest('.home-window');
    const button = figure?.querySelector('.home-enlarge');
    if (!button || getComputedStyle(button).display === 'none') return;
    picture.src = button.dataset.enlarge;
    picture.alt = figure.querySelector('img').alt;
    viewer.showModal();
  });
  viewer.addEventListener('close', () => picture.removeAttribute('src'));

  // Reveal once. Anything already above the viewport is shown straight away.
  const seen = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
    entry.target.classList.add('is-seen');
    seen.unobserve(entry.target);
  }), { rootMargin: '0px 0px -8% 0px' });
  home.querySelectorAll('[data-reveal]').forEach(item => seen.observe(item));

  const hero = home.querySelector('[data-hero-window]');
  const build = home.querySelector('[data-build]');
  const steps = [...build.querySelectorAll('[data-step]')];
  const pinned = matchMedia('(prefers-reduced-motion: no-preference) and (min-width: 900px) and (min-height: 620px)');
  const clamp = value => Math.min(1, Math.max(0, value));
  let frame = 0;
  let current = -1;
  const update = () => {
    frame = 0;
    hero.style.setProperty('--arrive', clamp(scrollY / (innerHeight * .4)).toFixed(3));
    const progress = clamp((scrollY - build.offsetTop) / (build.offsetHeight - innerHeight));
    const next = pinned.matches ? Math.min(steps.length - 1, Math.floor(progress * steps.length)) : 0;
    if (next === current) return;
    current = next;
    steps.forEach((step, index) => { step.toggleAttribute('data-shown', index <= next); step.toggleAttribute('data-current', index === next); });
  };
  const schedule = () => { frame ||= requestAnimationFrame(update); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  update();

  steps.forEach((step, index) => step.querySelector('.home-step-copy').addEventListener('click', () => {
    if (!pinned.matches) return;
    scrollTo({ top: build.offsetTop + (build.offsetHeight - innerHeight) * (index + .5) / steps.length, behavior: 'smooth' });
  }));
})();
