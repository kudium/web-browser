const launchFilm = document.querySelector('[data-launch-film]');
if (launchFilm) {
  const button = launchFilm.querySelector('.launch-film-play');
  const video = launchFilm.querySelector('video');
  const error = launchFilm.querySelector('[role="status"]');
  const poster = button.querySelector('img');
  const duration = launchFilm.querySelector('[data-film-duration]');
  const choices = [...launchFilm.querySelectorAll('[data-film-src]')];
  video.addEventListener('error', () => { if (video.hasAttribute('src')) error.hidden = false; });
  choices.forEach(choice => choice.addEventListener('click', () => {
    if (choice.getAttribute('aria-pressed') === 'true') return;
    video.pause();
    // Cancel any previous playback or media request when changing the selection.
    video.removeAttribute('src');
    video.load();
    video.dataset.src = choice.dataset.filmSrc;
    video.setAttribute('aria-label', choice.dataset.filmLabel);
    video.hidden = true;
    button.hidden = false;
    poster.src = choice.dataset.filmPoster;
    duration.textContent = choice.dataset.filmDuration;
    button.setAttribute('aria-label', `Play ${choice.dataset.filmLabel} (${choice.dataset.filmDuration})`);
    error.hidden = true;
    error.querySelector('a').href = choice.dataset.filmSrc;
    video.querySelector('a').href = choice.dataset.filmSrc;
    choices.forEach(item => item.setAttribute('aria-pressed', String(item === choice)));
  }));
  button.addEventListener('click', () => {
    // No video source, metadata probe or media download before this interaction.
    video.src = video.dataset.src;
    video.hidden = false;
    button.hidden = true;
    video.focus();
    // Native controls remain available when autoplay policies reject play().
    video.play().catch(() => {});
  });
}
