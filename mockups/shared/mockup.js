// Behaviour for the mockups only: language switch, menus, tool search and the photo sheet demo.
(function () {
    const root = document.documentElement;
    const query = new URLSearchParams(location.search).get('lang');

    function setLanguage(lang) {
        root.lang = lang;
        root.dataset.l = lang;
        document.querySelectorAll('[data-bn][data-en]').forEach((el) => {
            const value = el.dataset[lang];
            if (el.hasAttribute('placeholder')) el.placeholder = value;
            else if (el.hasAttribute('alt')) el.alt = value;
            else el.setAttribute('aria-label', value);
        });
        try { localStorage.setItem('mockup-lang', lang); } catch (e) { /* private mode */ }
    }

    let saved = null;
    try { saved = localStorage.getItem('mockup-lang'); } catch (e) { /* private mode */ }
    setLanguage(query === 'en' || query === 'bn' ? query : saved === 'en' ? 'en' : 'bn');

    document.querySelectorAll('[data-lang-toggle]').forEach((button) => {
        button.addEventListener('click', () => setLanguage(root.dataset.l === 'bn' ? 'en' : 'bn'));
    });

    // Buttons that open or close something: data-toggle="#id".
    document.querySelectorAll('[data-toggle]').forEach((button) => {
        const target = document.querySelector(button.dataset.toggle);
        button.addEventListener('click', () => {
            const open = target.classList.toggle('is-open');
            button.setAttribute('aria-expanded', String(open));
            // A menu that is not next in the tab order takes the focus when it opens.
            if (open && !target.classList.contains('pop')) target.querySelector('a, button, input, summary')?.focus();
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && target.classList.contains('is-open')) {
                target.classList.remove('is-open');
                button.setAttribute('aria-expanded', 'false');
                button.focus();
            }
        });
    });

    const collapse = document.querySelector('[data-collapse]');
    if (collapse) {
        collapse.addEventListener('click', () => {
            const small = document.body.classList.toggle('rail');
            collapse.setAttribute('aria-pressed', String(small));
        });
    }

    // Tool search: hides what does not match, in either language.
    document.querySelectorAll('[data-filter]').forEach((input) => {
        const items = document.querySelectorAll(input.dataset.filter);
        const empty = document.querySelector(input.dataset.empty);
        input.addEventListener('input', () => {
            const term = input.value.trim().toLowerCase();
            let shown = 0;
            items.forEach((item) => {
                const match = !term || item.dataset.name.toLowerCase().includes(term);
                item.hidden = !match;
                if (match) shown += 1;
            });
            if (empty) empty.hidden = shown > 0;
        });
    });

    // Photo sheet: the same arithmetic as resources/js/photo/geometry.ts (5 mm margin, 3 mm gap).
    const sheet = document.querySelector('[data-sheet]');
    if (sheet) {
        const papers = { '4r': [101.6, 152.4], a4: [210, 297] };
        const sizes = { '35x45': [35, 45], '45x55': [45, 55], '30x40': [30, 40] };
        const digits = (n, lang) => (lang === 'bn' ? String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) : String(n));
        const state = { paper: '4r', size: '35x45' };

        function draw() {
            const [width, height] = papers[state.paper];
            const [w, h] = sizes[state.size];
            const margin = 5;
            const gap = 3;
            const columns = Math.floor((width - 2 * margin + gap) / (w + gap));
            const rows = Math.floor((height - 2 * margin + gap) / (h + gap));
            const count = columns * rows;
            const top = (height - rows * h - (rows - 1) * gap) / 2;
            const left = (width - columns * w - (columns - 1) * gap) / 2;
            let cells = '';
            for (let index = 0; index < count; index += 1) {
                const x = left + (index % columns) * (w + gap);
                const y = top + Math.floor(index / columns) * (h + gap);
                cells += `<use href="#portrait" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
            }
            // Crop marks only outside the block of pictures, one pair for every edge to be cut.
            const right = left + columns * w + (columns - 1) * gap;
            const bottom = top + rows * h + (rows - 1) * gap;
            let marks = '';
            for (let column = 0; column < columns; column += 1) {
                [0, w].forEach((edge) => {
                    const x = left + column * (w + gap) + edge;
                    marks += `M${x} ${top - 4}v3M${x} ${bottom + 1}v3`;
                });
            }
            for (let row = 0; row < rows; row += 1) {
                [0, h].forEach((edge) => {
                    const y = top + row * (h + gap) + edge;
                    marks += `M${left - 4} ${y}h3M${right + 1} ${y}h3`;
                });
            }
            cells += `<path class="cut" d="${marks}"/>`;
            sheet.setAttribute('viewBox', `0 0 ${width} ${height}`);
            sheet.innerHTML = cells;
            document.querySelectorAll('[data-count]').forEach((el) => { el.textContent = digits(count, el.dataset.count); });
        }

        document.querySelectorAll('[data-set]').forEach((button) => {
            button.addEventListener('click', () => {
                const [key, value] = button.dataset.set.split(':');
                state[key] = value;
                document.querySelectorAll(`[data-set^="${key}:"]`).forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
                draw();
            });
        });
        draw();
    }
}());
