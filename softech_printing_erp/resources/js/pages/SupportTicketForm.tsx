import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ShopManagementLayout, { ManagementField, fieldControl, fieldError, focusError, type Names } from '../layouts/ShopManagementLayout';
import { supportCopy } from '../support/copy';

export default function SupportTicketForm({ shop, saveUrl, indexUrl }: { shop: Names; saveUrl: string; indexUrl: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = supportCopy[locale];
    const form = useForm({ subject: '', body: '', priority: 'normal' });
    const leave = useDraftConfirmation(form.isDirty && !form.processing, copy.discard);

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(saveUrl, { onError: focusError });
    }

    return (
        <ShopManagementLayout title={copy.formTitle} shop={shop}>
            <form onSubmit={save} className="space-y-4" noValidate>
                <ManagementField id="subject" label={copy.subject} error={form.errors.subject}>
                    <input id="subject" name="subject" className={fieldControl} required maxLength={180} value={form.data.subject}
                        {...fieldError('subject', form.errors.subject, 'subject-hint')} onChange={(event) => form.setData('subject', event.target.value)} />
                    <p className="mt-1 text-sm text-slate-600" id="subject-hint">{copy.subjectHint}</p>
                </ManagementField>
                <ManagementField id="body" label={copy.message} error={form.errors.body}>
                    <textarea id="body" name="body" rows={6} className={fieldControl + ' py-2'} required maxLength={4000} value={form.data.body}
                        {...fieldError('body', form.errors.body)} onChange={(event) => form.setData('body', event.target.value)} />
                </ManagementField>
                <ManagementField id="priority" label={copy.priority} error={form.errors.priority}>
                    <select id="priority" name="priority" className={fieldControl} value={form.data.priority} {...fieldError('priority', form.errors.priority, 'priority-hint')}
                        onChange={(event) => form.setData('priority', event.target.value)}>
                        <option value="normal">{copy.normal}</option>
                        <option value="urgent">{copy.urgent}</option>
                    </select>
                    <p className="mt-1 text-sm text-slate-600" id="priority-hint">{copy.urgentHint}</p>
                </ManagementField>
                <button type="submit" className={primaryButton} disabled={form.processing}>{form.processing ? copy.sending : copy.send}</button>
            </form>
            <Link href={indexUrl} onBefore={leave} className={textLink + ' mt-3'}>{copy.cancel}</Link>
        </ShopManagementLayout>
    );
}
