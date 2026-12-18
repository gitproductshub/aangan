import { useSyncExternalStore } from 'react';

/** The browser's own "install this app" offer, kept until the person taps our Install button (Common p4, owner OK 17 Dec). */
interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Starts listening (called once, from the app-wide updater). */
export function watchInstall(): () => void {
  const onOffer = (event: Event) => {
    event.preventDefault();
    offer = event as InstallEvent;
    emit();
  };
  const onInstalled = () => {
    offer = null;
    emit();
  };
  window.addEventListener('beforeinstallprompt', onOffer);
  window.addEventListener('appinstalled', onInstalled);
  return () => {
    window.removeEventListener('beforeinstallprompt', onOffer);
    window.removeEventListener('appinstalled', onInstalled);
  };
}

/** The app is already open as an installed app (full screen, from the home screen). */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** True only when the browser can install Aangan now (not already installed, not an unsupported browser). */
export function useCanInstall(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => offer !== null && !isInstalledApp(),
    () => false,
  );
}

export async function installApp(): Promise<void> {
  const current = offer;
  if (!current) return;
  offer = null;
  emit();
  await current.prompt();
  await current.userChoice;
}
