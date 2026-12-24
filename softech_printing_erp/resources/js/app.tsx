import { createInertiaApp } from '@inertiajs/react';
import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import ConfirmHost from './layouts/ConfirmHost';
import installFormAids from './layouts/installFormAids';

const pages = import.meta.glob<ComponentType>('./pages/*.tsx', {
    import: 'default',
});

installFormAids();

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
