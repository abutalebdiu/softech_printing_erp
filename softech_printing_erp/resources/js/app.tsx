import { createInertiaApp } from '@inertiajs/react';
import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';

const pages = import.meta.glob<ComponentType>('./pages/*.tsx', {
    import: 'default',
});

void createInertiaApp({
    resolve(name) {
        const page = pages[`./pages/${name}.tsx`];
        if (!page) throw new Error('Unknown page: ' + name);
        return page();
    },
    setup({ el, App, props }) {
        createRoot(el).render(<App {...props} />);
    },
});
