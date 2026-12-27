import { useSyncExternalStore } from 'react';
import { isAppleApp } from './file-view.js';

type InstallPrompt = Event & { prompt: () => Promise<unknown> };
let offered: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const announce = () => listeners.forEach((listener) => listener());

// The browser offers the installation once, soon after loading.
window.addEventListener('beforeinstallprompt', (event) => {
  offered = event as InstallPrompt;
  announce();
});
window.addEventListener('appinstalled', () => {
  offered = null;
  announce();
});
export const isInstalled = () =>
  isAppleApp() ||
  Boolean(window.matchMedia?.('(display-mode: standalone)').matches);

export function useInstallPrompt() {
  const prompt = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => offered,
  );
  return prompt
    ? () => {
        // One offer answers once; a new one arrives with its own event.
        offered = null;
        announce();
        void prompt.prompt().catch(() => {});
      }
    : null;
}
