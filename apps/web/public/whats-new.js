(() => {
  const rows = [...document.querySelectorAll('[data-release]')];
  const months = [...document.querySelectorAll('[data-month]')];

  // The browser links to /whats-new#release-1.2.3. Open that release wherever it is filed.
  const openLinked = () => {
    const row = rows.find(item => item.id === decodeURIComponent(location.hash.slice(1)));
    if (!row) return;
    const month = row.closest('[data-month]');
    if (month) month.open = true;
    row.open = true;
    row.scrollIntoView({ behavior: 'instant' });
  };
  addEventListener('hashchange', openLinked);
  openLinked();

  const input = document.querySelector('[data-release-search]');
  const count = document.querySelector('[data-release-count]');
  if (!input) return;
  input.closest('label').hidden = false;
  const text = rows.map(row => row.textContent.toLowerCase());
  let before;
  input.addEventListener('input', () => {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length && !before) before = months.map(month => month.open);
    let found = 0;
    rows.forEach((row, index) => {
      const match = words.every(word => text[index].includes(word));
      row.hidden = !match;
      if (match) found += 1;
    });
    months.forEach((month, index) => {
      month.hidden = !month.querySelector('[data-release]:not([hidden])');
      month.open = words.length ? true : before ? before[index] : month.open;
    });
    if (!words.length) before = undefined;
    count.textContent = !words.length ? '' : found ? `${found} earlier ${found === 1 ? 'version' : 'versions'} found` : 'No earlier versions match. Try another word.';
  });
})();
