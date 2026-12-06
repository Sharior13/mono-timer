// Runs before first paint so the window never flashes the wrong theme.
try {
  const saved = JSON.parse(localStorage.getItem('mono-timer:v1'));
  if (saved && saved.theme === 'light') document.documentElement.dataset.theme = 'light';
} catch {}
