import { useForm, usePage } from '@inertiajs/react';
import { useRef, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { transferCopy } from '../layouts/TransferCopy';
import TransferLayout, { type TransferShop } from '../layouts/TransferLayout';

type Props = { shop: TransferShop | null; action: string | null; remaining: number; maxMiB: number; received: boolean; available: boolean };

function batchId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export default function TransferUpload({ shop, action, remaining, maxMiB, received, available }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const form = useForm<{ upload_pin: string; documents: File[]; batch: string }>({ upload_pin: '', documents: [], batch: '' });
    const picker = useRef<HTMLInputElement>(null);
    const errors = Object.values(form.errors).flat();
    const overLimit = form.data.documents.length > remaining;

    function send(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!action || !available || overLimit || form.processing) return;
        form.post(action, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                if (picker.current) picker.current.value = '';
            },
        });
    }

    return (
        <TransferLayout shop={shop} languageAction={action ?? undefined}>
            {received && <p role="status" className="rounded-lg bg-green-50 p-3 font-medium text-green-900">{copy.success}</p>}
            {!action ? <p role="status" className="rounded-lg bg-slate-100 p-3">{copy.unavailable}</p>
                : !remaining ? <p role="status" className="rounded-lg bg-slate-100 p-3">{copy.full}</p>
                : !available ? <p role="status" className="rounded-lg bg-slate-100 p-3">{copy.scanUnavailable}</p>
                : <form onSubmit={send} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                    <p className="text-slate-700">{copy.privacy}</p>
                    <div className="space-y-1">
                        <label htmlFor="upload-pin" className="block font-semibold">{copy.pin}</label>
                        <input id="upload-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} required
                            className="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                            value={form.data.upload_pin} onChange={(event) => form.setData('upload_pin', event.currentTarget.value)} />
                    </div>
                    <div className="space-y-1">
                        <label htmlFor="upload-files" className="block font-semibold">{copy.files}</label>
                        <input ref={picker} id="upload-files" type="file" multiple required aria-describedby="transfer-limits"
                            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                            className="block min-h-11 max-w-full text-sm file:me-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-3 file:font-semibold file:text-blue-800"
                            onChange={(event) => {
                                const documents = Array.from(event.currentTarget.files ?? []);
                                form.setData((current) => ({ ...current, documents, batch: batchId() }));
                                form.clearErrors();
                            }} />
                        <p id="transfer-limits" className="text-sm text-slate-600">
                            {copy.formatHint} {numbers.format(maxMiB)} MB. {copy.remaining} {numbers.format(remaining)}.
                        </p>
                        {overLimit && <p role="alert" className="text-sm text-red-800">{copy.remaining} {numbers.format(remaining)}.</p>}
                    </div>
                    {errors.length > 0 && <ul role="alert" className="list-disc space-y-1 ps-5 text-sm text-red-800">
                        {errors.map((error, index) => <li key={index}>{error}</li>)}
                    </ul>}
                    <button type="submit" disabled={form.processing || overLimit} className={primaryButton}>
                        {form.processing ? copy.sending : copy.send}
                    </button>
                </form>}
        </TransferLayout>
    );
}
