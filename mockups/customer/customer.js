// Mockup only: shows one screen at a time and swaps Bangla for English. ?lang=en and ?bare=1 are read from the address.
(() => {
    const query = new URLSearchParams(location.search);
    const root = document.documentElement;
    root.classList.toggle('bare', query.has('bare'));

    const panel = document.getElementById('panel');
    const screens = [...document.querySelectorAll('.screen')];
    const names = screens.map((screen) => screen.id);

    const show = () => {
        const wanted = location.hash.slice(1);
        const name = names.includes(wanted) ? wanted : 'home';
        const outside = name === 'track' || name === 'invite';

        panel.hidden = outside;
        screens.forEach((screen) => { screen.hidden = screen.id !== name; });
        document.querySelectorAll('[data-nav], .switcher a').forEach((link) => {
            const target = link.dataset.nav ?? link.hash.slice(1);
            const current = target === name || (link.dataset.nav === 'orders' && name === 'order');
            if (current) link.setAttribute('aria-current', 'page');
            else link.removeAttribute('aria-current');
        });
        scrollTo(0, 0);
    };

    // Bangla is what the page is written in; English sits in data-en attributes beside it.
    const attributes = [['data-en-label', 'aria-label'], ['data-en-data-label', 'data-label']];
    const translate = (language) => {
        root.lang = language;
        document.querySelectorAll('[data-en]').forEach((element) => {
            element.dataset.bn ??= element.textContent;
            element.textContent = language === 'en' ? element.dataset.en : element.dataset.bn;
        });
        attributes.forEach(([source, attribute]) => document.querySelectorAll(`[${source}]`).forEach((element) => {
            const saved = `data-bn-${attribute}`;
            if (!element.hasAttribute(saved)) element.setAttribute(saved, element.getAttribute(attribute));
            element.setAttribute(attribute, element.getAttribute(language === 'en' ? source : saved));
        }));
        document.querySelectorAll('[data-switch-lang]').forEach((button) => {
            button.textContent = language === 'en' ? 'বাংলা' : 'English';
            button.lang = language === 'en' ? 'bn' : 'en';
        });
    };

    document.querySelectorAll('[data-switch-lang]').forEach((button) => button.addEventListener('click', () => {
        translate(root.lang === 'en' ? 'bn' : 'en');
    }));

    document.querySelectorAll('[data-filter]').forEach((button) => button.addEventListener('click', () => {
        const filter = button.dataset.filter;
        document.querySelectorAll('[data-filter]').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
        document.querySelectorAll('[data-state]').forEach((slip) => { slip.hidden = filter !== 'all' && slip.dataset.state !== filter; });
    }));

    addEventListener('hashchange', show);
    translate(query.get('lang') === 'en' ? 'en' : 'bn');
    show();
})();
