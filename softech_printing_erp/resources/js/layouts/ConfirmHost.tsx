import { router } from '@inertiajs/react';
import { useRef, useSyncExternalStore, type ReactNode } from 'react';
import { answerQuestion, askConfirm, currentQuestion, subscribeQuestions } from './confirm';
import { Button, Dialog, IconLabel } from './ui';

const words = {
    bn: { title: 'নিশ্চিত করুন', yes: 'হ্যাঁ, নিশ্চিত করুন', no: 'না, ফিরে যান' },
    en: { title: 'Please confirm', yes: 'Yes, continue', no: 'No, go back' },
};

/**
 * Draws the question from `askConfirm` in a dialog: Escape and a click outside answer "no", and the buttons are in
 * the page's language. A question about something hard to undo starts with "no" selected, so pressing Enter by habit
 * does not do it.
 */
export default function ConfirmHost() {
    const question = useSyncExternalStore(subscribeQuestions, currentQuestion, () => null);
    const safe = useRef<HTMLButtonElement>(null);
    const ok = useRef<HTMLButtonElement>(null);
    const copy = words[document.documentElement.lang === 'en' ? 'en' : 'bn'];

    if (question === null) return null;

    return (
        <Dialog key={question.id} role="alertdialog" labelledBy="confirm-title" describedBy="confirm-message"
            initialFocus={question.danger ? safe : ok} onClose={() => answerQuestion(false)}>
            <h2 id="confirm-title" className="mb-2 text-sm font-semibold text-muted">{copy.title}</h2>
            <p id="confirm-message" className="whitespace-pre-line wrap-anywhere text-lg font-medium">{question.message}</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button ref={safe} variant="secondary" onClick={() => answerQuestion(false)}><IconLabel icon="close">{copy.no}</IconLabel></Button>
                <Button ref={ok} variant={question.danger ? 'danger' : 'primary'} onClick={() => answerQuestion(true)}><IconLabel icon="check">{copy.yes}</IconLabel></Button>
            </div>
        </Dialog>
    );
}

/**
 * A button that asks first and then sends the request, for the links that change something on the server
 * (archive, suspend, close, reject). It looks and reads as a button, like the links it replaces.
 */
export function ConfirmPost({ href, message, danger = true, preserveScroll = false, className, label, children }: {
    href: string; message: string; danger?: boolean; preserveScroll?: boolean; className?: string; label?: string; children: ReactNode;
}) {
    return (
        <button type="button" className={className} aria-label={label}
            onClick={() => void askConfirm(message, { danger }).then((yes) => yes && router.post(href, {}, { preserveScroll }))}>
            {children}
        </button>
    );
}
