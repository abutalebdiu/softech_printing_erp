import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, useDraftConfirmation } from '../layouts/AccountLayout';
import { fieldControl, fieldError, focusError } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { supportCopy, type TicketMessage } from './copy';
import { IconLabel } from '../layouts/ui';

type Props = {
    locale: 'bn' | 'en';
    messages: TicketMessage[];
    /** Where the reply goes. Null when the request is closed. */
    replyUrl: string | null;
    /** Who wrote a message from the platform team. The shop owner only ever sees "Support team". */
    platformView?: boolean;
    discard: string;
};

/** The conversation and the reply box. Messages are plain text, shown with their line breaks and never as HTML. */
export default function Thread({ locale, messages, replyUrl, platformView = false, discard }: Props) {
    const copy = supportCopy[locale];
    const form = useForm({ body: '' });
    useDraftConfirmation(form.isDirty && !form.processing, discard);

    function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (replyUrl) {
            form.post(replyUrl, { preserveScroll: true, onSuccess: () => form.reset(), onError: focusError });
        }
    }

    return (
        <>
            <ol className="space-y-3" aria-label={copy.title}>
                {messages.map((message) => {
                    const own = platformView ? message.from_platform : !message.from_platform;
                    const who = message.from_platform ? (platformView ? message.author ?? copy.team : copy.team) : (platformView ? message.author : copy.you);

                    return (
                        <li key={message.id} className={'max-w-full rounded-xl border p-3 sm:max-w-[85%] ' + (own ? 'ml-auto border-blue-200 bg-blue-50' : 'border-slate-200 bg-white')}>
                            <p className="text-sm font-semibold text-slate-800">{who} <span className="font-normal text-slate-600">· {platformDate(message.created_at, locale)}</span></p>
                            <p className="mt-1 whitespace-pre-wrap break-words text-slate-950">{message.body}</p>
                        </li>
                    );
                })}
            </ol>
            {replyUrl ? (
                <form onSubmit={send} className="mt-5 space-y-3" noValidate>
                    <label htmlFor="body" className="block font-medium">{copy.replyLabel}</label>
                    <textarea id="body" name="body" rows={4} maxLength={4000} required className={fieldControl + ' py-2'} value={form.data.body}
                        {...fieldError('body', form.errors.body)} onChange={(event) => form.setData('body', event.target.value)} />
                    {form.errors.body && <p id="body-error" className="text-sm text-red-700" role="alert">{form.errors.body}</p>}
                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="send">{form.processing ? copy.sending : copy.send}</IconLabel></button>
                </form>
            ) : <p className="mt-5 rounded-lg bg-slate-100 p-3 text-slate-800">{copy.closedNote}</p>}
        </>
    );
}
