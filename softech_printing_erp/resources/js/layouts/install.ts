import { useSyncExternalStore } from 'react';

/*
 * Putting the site on the home screen like an app. Chrome hands the offer over once, soon after the first page loads and
 * often before the shop's menu is drawn, so it is kept here. An iPhone has no such offer: it is done from Safari's share
 * menu, and the person is told how.
 */

type Offer = Event & { prompt: () => Promise<unknown> };

let offer: Offer | null = null;
const watchers = new Set<() => void>();

function keep(next: Offer | null) {
    offer = next;
    watchers.forEach((watcher) => watcher());
}

export function watchInstall() {
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        keep(event as Offer);
    });
    window.addEventListener('appinstalled', () => keep(null));
}

export type InstallWay = 'offer' | 'ios' | null;

/** How it can be installed here, or null when it cannot or already runs as an app. */
function way(): InstallWay {
    if (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) return null;
    if (offer) return 'offer';

    return /iphone|ipad|ipod/i.test(navigator.userAgent) ? 'ios' : null;
}

function watch(watcher: () => void) {
    watchers.add(watcher);

    return () => {
        watchers.delete(watcher);
    };
}

export function useInstall(): { way: InstallWay; install: () => Promise<void> } {
    async function install() {
        const kept = offer;
        if (!kept) return;
        // The browser lets each offer be used once.
        keep(null);
        await kept.prompt();
    }

    return { way: useSyncExternalStore(watch, way, () => null), install };
}
