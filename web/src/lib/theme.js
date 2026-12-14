// Светлая/тёмная тема по гайдбуку: следует системе, пока пользователь не переключит вручную
import { useSyncExternalStore } from 'react';

const listeners = new Set();
const read = () => document.documentElement.dataset.theme || 'light';
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('7level-theme', t); } catch {}
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#061329' : '#091B36');
  listeners.forEach(l => l());
}
export function useTheme() {
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, read);
}
