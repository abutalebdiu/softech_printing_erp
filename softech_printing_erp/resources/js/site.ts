/**
 * The only script of the public website: the search over the tool list on the home page. The pages work without it
 * (the search box stays hidden and the list keeps its first tools).
 */
import { localDigits, visibleTools } from './site/toolSearch';

const input = document.querySelector<HTMLInputElement>('[data-tool-search]');

if (input) {
    const box = document.querySelector<HTMLElement>('[data-search-box]')!;
    const rows = [...document.querySelectorAll<HTMLElement>('[data-tool]')];
    const tools = rows.map((row) => ({ name: row.dataset.tool!, featured: row.dataset.featured !== undefined }));
    const none = document.querySelector<HTMLElement>('[data-tool-none]')!;
    const status = document.querySelector<HTMLElement>('[data-tool-status]')!;

    const filter = () => {
        const visible = visibleTools(tools, input.value);
        rows.forEach((row, index) => { row.hidden = !visible[index]; });
        const found = visible.filter(Boolean).length;
        none.hidden = found > 0;
        // Said aloud to a screen reader; on screen the list itself shows the result.
        status.textContent = input.value.trim() === '' ? ''
            : found === 0 ? status.dataset.none!
                : status.dataset.found!.replace(':count', localDigits(found, status.dataset.digits!));
    };

    input.addEventListener('input', filter);
    // Enter opens the first tool found.
    input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing || input.value.trim() === '') return;
        event.preventDefault();
        rows.find((row) => !row.hidden)?.querySelector('a')?.click();
    });

    box.hidden = false;
    // A browser that brings back what was typed (the back button) gets the matching list too.
    window.addEventListener('pageshow', filter);
}
