import { router } from '@inertiajs/react';
import { formCopy, validityMessage, type Locale } from './formAids';

/*
 * Three things that every form gets without each page having to remember them:
 *  1. The browser's "fill in this field" bubbles are worded in the page's language.
 *  2. A star after the label of every required field, and a note above the form that says what the star means.
 *  3. After the server refuses a form, the cursor goes to the first field with a problem.
 * Everything is attached once to the whole document, so a form added later is covered too.
 */

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const pageLocale = (): Locale => document.documentElement.lang === 'en' ? 'en' : 'bn';
const isControl = (target: EventTarget | null): target is Control =>
    target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement;

function speakInPageLanguage(event: Event) {
    const control = event.target;
    if (!isControl(control)) return;
    const text = control as HTMLInputElement;
    const message = validityMessage({
        type: control.type, tagName: control.tagName, validity: control.validity,
        minLength: text.minLength ?? -1, maxLength: text.maxLength ?? -1, min: text.min ?? '', max: text.max ?? '', title: text.title ?? '',
    }, pageLocale());
    if (message === null) return;
    // The browser reads the message right after this handler, in the same task. Taking it away straight after keeps
    // a changed value from being held back by a message that no longer applies.
    control.setCustomValidity(message);
    setTimeout(() => control.setCustomValidity(''), 0);
}

function markRequiredFields() {
    for (const marked of document.querySelectorAll('[data-required], [data-required-note]')) {
        marked.removeAttribute('data-required');
        marked.removeAttribute('data-required-note');
    }
    const note = formCopy[pageLocale()].note;
    for (const control of document.querySelectorAll<Control>('input[required], select[required], textarea[required]')) {
        if (control.closest('[role="search"]') !== null || control.type === 'hidden') continue;
        const label = (control.id === '' ? null : document.querySelector(`label[for="${CSS.escape(control.id)}"]`)) ?? control.closest('label');
        if (label === null) continue;
        // A label that holds its field gets the star in front, so it does not end up below the field.
        label.setAttribute('data-required', label.contains(control) ? 'before' : 'after');
        control.closest('form')?.setAttribute('data-required-note', note);
    }
}

function focusFirstProblem(keys: string[]) {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.getAttribute('aria-invalid') === 'true') return;
    let target: Control | null = null;
    for (const key of keys) {
        const found = document.getElementById(key) ?? document.querySelector(`[name="${CSS.escape(key)}"]`);
        if (isControl(found) && !found.disabled && found.type !== 'hidden') {
            target = found;
            break;
        }
    }
    target ??= document.querySelector<Control>('[aria-invalid="true"]:not(:disabled)');
    if (target !== null) target.focus();
    else document.querySelector('[role="alert"]')?.scrollIntoView({ block: 'center' });
}

export default function installFormAids() {
    document.addEventListener('invalid', speakInPageLanguage, true);

    let waiting = false;
    const schedule = () => {
        if (waiting) return;
        waiting = true;
        queueMicrotask(() => {
            waiting = false;
            markRequiredFields();
        });
    };
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['required'] });
    new MutationObserver(schedule).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    schedule();

    // The page has been drawn with its errors a moment after this event, so look for the field then.
    router.on('error', (event) => {
        const keys = Object.keys(event.detail.errors);
        setTimeout(() => focusFirstProblem(keys), 60);
    });
}
