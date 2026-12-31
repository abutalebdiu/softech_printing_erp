import { createInertiaApp } from '@inertiajs/react';
import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import ConfirmHost from './layouts/ConfirmHost';
import { watchInstall } from './layouts/install';
import installFormAids from './layouts/installFormAids';

const pages = import.meta.glob<ComponentType>('./pages/*.tsx', {
    import: 'default',
});

installFormAids();
watchInstall();

// Built files only: while developing, a worker would sit between the browser and the dev server.
const worker = document.querySelector<HTMLMetaElement>('meta[name="service-worker"]')?.content;
if (import.meta.env.PROD && worker && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => void navigator.serviceWorker.register(worker).catch(() => {}));
}

void createInertiaApp({
    resolve(name) {
        const page = pages[`./pages/${name}.tsx`];
        if (!page) throw new Error('Unknown page: ' + name);
        return page();
    },
    setup({ el, App, props }) {
        createRoot(el).render(<><App {...props} /><ConfirmHost /></>);
    },
});
