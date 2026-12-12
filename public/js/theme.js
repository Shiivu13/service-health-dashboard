// Dark / light switch in the header. The choice is saved in localStorage and
// applied before first paint by the inline script in index.html.

const STORAGE_KEY = 'theme';

export function initThemeToggle(button) {
  const root = document.documentElement;
  const label = () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    button.setAttribute('aria-label', `Switch to ${next} theme`);
  };
  label();
  button.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem(STORAGE_KEY, root.dataset.theme); } catch { /* private mode: not saved */ }
    label();
  });
}
