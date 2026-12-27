import { router } from '@inertiajs/react';
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { answerQuestion, askConfirm, currentQuestion, subscribeQuestions } from './confirm';

const words = {
    bn: { title: 'নিশ্চিত করুন', yes: 'হ্যাঁ, নিশ্চিত করুন', no: 'না, ফিরে যান' },
    en: { title: 'Please confirm', yes: 'Yes, continue', no: 'No, go back' },
};

const button = 'min-h-11 rounded-lg px-4 py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

/**
 * Draws the question from `askConfirm` in a native dialog: the page behind it cannot be used, Escape and a click
 * outside answer "no", and the buttons are in the page's language. A question about something hard to undo starts
 * with "no" selected, so pressing Enter by habit does not do it.
 */
export default function ConfirmHost() {
    const question = useSyncExternalStore(subscribeQuestions, currentQuestion, () => null);
    const dialog = useRef<HTMLDialogElement>(null);
    const safe = useRef<HTMLButtonElement>(null);
    const ok = useRef<HTMLButtonElement>(null);
    const copy = words[document.documentElement.lang === 'en' ? 'en' : 'bn'];

    useEffect(() => {
        const element = dialog.current;
        if (question === null || element === null) return;
        const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        if (!element.open) element.showModal();
        (question.danger ? safe : ok).current?.focus();

        return () => {
            if (element.open) element.close();
            before?.focus();
        };
    }, [question]);

    if (question === null) return null;

    return (
        <dialog ref={dialog} aria-labelledby="confirm-title" aria-describedby="confirm-message" role="alertdialog" key={question.id}
            className="m-auto w-[min(92vw,26rem)] rounded-xl border border-slate-300 bg-white p-5 text-slate-950 shadow-xl backdrop:bg-slate-900/50"
            onCancel={(event) => {
                event.preventDefault();
                answerQuestion(false);
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) answerQuestion(false);
            }}>
            <h2 id="confirm-title" className="mb-2 text-sm font-semibold text-slate-600">{copy.title}</h2>
            <p id="confirm-message" className="whitespace-pre-line wrap-anywhere text-lg font-medium">{question.message}</p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button ref={safe} type="button" className={button + ' border border-slate-300 bg-white hover:bg-slate-50'} onClick={() => answerQuestion(false)}>{copy.no}</button>
                <button ref={ok} type="button" className={button + (question.danger ? ' bg-red-700 text-white hover:bg-red-800' : ' bg-blue-700 text-white hover:bg-blue-800')}
                    onClick={() => answerQuestion(true)}>{copy.yes}</button>
            </div>
        </dialog>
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
