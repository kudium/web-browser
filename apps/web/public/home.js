(() => {
  const home = document.querySelector('.home');
  if (!home) return;
  home.classList.add('is-live');

  // Crossfading groups: appearances are toggle buttons, developer tools are tabs.
  const show = (root, id) => root.querySelectorAll('[data-panel]').forEach(panel => panel.toggleAttribute('data-active', panel.dataset.panel === id));
  const looks = home.querySelector('[data-looks]');
  looks?.addEventListener('click', event => {
    const button = event.target.closest('[data-appearance]');
    if (!button) return;
    looks.querySelectorAll('[data-appearance]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    looks.dataset.look = button.dataset.appearance;
    show(looks, button.dataset.appearance);
  });

  const tools = home.querySelector('[data-tools]');
  const tabs = [...(tools?.querySelectorAll('[data-tool]') || [])];
  const choose = tab => {
    tabs.forEach(item => { item.setAttribute('aria-selected', String(item === tab)); item.tabIndex = item === tab ? 0 : -1; });
    show(tools, tab.dataset.tool);
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => choose(tab));
    tab.addEventListener('keydown', event => {
      const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      const target = tabs[(next + tabs.length) % tabs.length];
      choose(target);
      target.focus();
    });
  });

  // Reveal once. Anything already above the viewport is shown straight away.
  const seen = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
    entry.target.classList.add('is-seen');
    seen.unobserve(entry.target);
  }), { rootMargin: '0px 0px -12% 0px' });
  home.querySelectorAll('[data-reveal]').forEach(item => seen.observe(item));

  const hero = home.querySelector('[data-hero-window]');
  const build = home.querySelector('[data-build]');
  const steps = [...build.querySelectorAll('[data-step]')];
  const pinned = matchMedia('(prefers-reduced-motion: no-preference) and (min-width: 1000px) and (min-height: 620px)');
  const clamp = value => Math.min(1, Math.max(0, value));
  let frame = 0;
  let current = -1;
  const update = () => {
    frame = 0;
    hero.style.setProperty('--tilt', (1 - clamp(scrollY / (innerHeight * .42))).toFixed(3));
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
