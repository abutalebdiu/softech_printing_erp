/*
 * Voter slips on the owner's dashboard: the fee, how it was paid and where things stand. Nothing is filled in beyond
 * the wallet and the number the money came from; the platform calls that number and switches the work on.
 */
import { Link, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { walletNames, type Wallet } from './BillingDetails';
import { taka } from './jobs';
import PaymentInstructions, { type Instructions } from './PaymentInstructions';
import { buttonClass, Field, fieldControl, IconLabel, StatusBadge } from './ui';

export type VoterSlip = {
    /** Null while the work is on. */
    fee: string | null;
    /** The last day while the work is on, otherwise null. */
    runningUntil: string | null;
    latest: { state: 'pending' | 'approved' | 'rejected'; amount: string; wallet: Wallet; sender: string; note: string | null } | null;
    instructions: Instructions | null;
    submitUrl: string;
    openUrl: string;
};

const copy = {
    bn: {
        title: 'ভোটার স্লিপ', running: 'চালু', until: 'পর্যন্ত', make: 'স্লিপ তৈরি করুন',
        pending: 'অনুমোদনের অপেক্ষায়', waiting: 'আমরা ফোন করে কথা বলে চালু করে দেব।', from: 'যে নম্বর থেকে',
        rejected: 'আগের আবেদন বাতিল হয়েছে', start: 'চালু করতে চাই', wallet: 'কোন মাধ্যমে টাকা দিলেন',
        number: 'যে নম্বর থেকে পাঠিয়েছেন', numberHint: 'টাকা পাঠিয়ে নিচের বোতাম চাপুন। আমরা এই নম্বরে ফোন করব।', send: 'টাকা পাঠিয়েছি',
    },
    en: {
        title: 'Voter slips', running: 'On', until: 'until', make: 'Make slips',
        pending: 'Waiting for approval', waiting: 'We will call you and switch it on.', from: 'Sent from',
        rejected: 'Your last request was turned down', start: 'I want this', wallet: 'How you paid',
        number: 'Number you sent from', numberHint: 'Send the money, then press the button. We will call this number.', send: 'I have sent the money',
    },
};

const wallets = Object.keys(walletNames) as Wallet[];
const walletChoice = 'flex min-h-11 cursor-pointer items-center gap-2 rounded-control border-2 border-line bg-white px-3 font-semibold has-checked:border-blue-700 has-checked:bg-blue-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-700';

export default function VoterSlipCard({ card, locale }: { card: VoterSlip; locale: 'bn' | 'en' }) {
    const labels = copy[locale];
    const { latest, runningUntil } = card;
    const form = useForm({ wallet: '', sender_number: '' });
    const errors = form.errors as Partial<Record<string, string>>;
    const refused = errors.voter_slip ?? errors.expected_amount;
    const pending = latest?.state === 'pending';
    // A calendar day, shown as it was recorded.
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.transform((data) => ({ ...data, expected_amount: card.fee }));
        form.post(card.submitUrl, { preserveScroll: true, onSuccess: () => form.reset() });
    }

    return (
        <section aria-labelledby="voter-slip-heading" className="rounded-card border border-line bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <h2 id="voter-slip-heading" className="text-xl font-bold"><IconLabel icon="ballot">{labels.title}</IconLabel></h2>
                {runningUntil !== null
                    ? <StatusBadge tone="success">{labels.running}</StatusBadge>
                    : <p className="font-heading text-3xl font-bold tabular-nums">{taka(pending ? latest.amount : card.fee ?? '0', locale)}</p>}
            </div>
            {runningUntil !== null && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p>{day(runningUntil)} {labels.until}</p>
                    <Link href={card.openUrl} className={buttonClass('primary') + ' inline-flex items-center'}><IconLabel icon="printer">{labels.make}</IconLabel></Link>
                </div>
            )}
            {pending && (
                <div className="mt-2 space-y-1">
                    <p><StatusBadge tone="warning">{labels.pending}</StatusBadge></p>
                    <p className="font-semibold">{walletNames[latest.wallet][locale]} · {labels.from} <bdi dir="ltr">{latest.sender}</bdi></p>
                    <p className="text-sm text-muted">{labels.waiting}</p>
                </div>
            )}
            {runningUntil === null && !pending && (
                <>
                    {latest?.state === 'rejected' && <p className="mt-2 break-words text-danger">{labels.rejected}{latest.note ? ': ' + latest.note : ''}</p>}
                    <details open={latest?.state === 'rejected' || !!refused || undefined} className="mt-2">
                        <summary className="min-h-11 cursor-pointer py-2 font-bold text-blue-700">{labels.start}</summary>
                        <form onSubmit={submit} className="max-w-xl space-y-4 pt-1">
                            <PaymentInstructions instructions={card.instructions} locale={locale} />
                            <fieldset aria-describedby={errors.wallet ? 'voter-wallet-error' : undefined}>
                                {/* One star for the group: a required mark on each choice would read as four fields. */}
                                <legend className="font-medium">{labels.wallet}<span aria-hidden="true" className="font-bold text-danger"> *</span></legend>
                                <div className="mt-1 flex flex-wrap gap-2">
                                    {wallets.map((key) => (
                                        <label key={key} className={walletChoice}>
                                            <input type="radio" name="wallet" value={key} checked={form.data.wallet === key} onChange={() => form.setData('wallet', key)} className="size-5 shrink-0 accent-blue-700" />
                                            {walletNames[key][locale]}
                                        </label>
                                    ))}
                                </div>
                                {errors.wallet && <p id="voter-wallet-error" className="mt-1 text-sm text-danger" role="alert">{errors.wallet}</p>}
                            </fieldset>
                            <Field id="sender_number" label={labels.number} hint={labels.numberHint} error={errors.sender_number}>
                                <input id="sender_number" name="sender_number" type="tel" dir="ltr" inputMode="numeric" autoComplete="tel" required maxLength={20} className={'block ' + fieldControl + ' max-w-xs'}
                                    value={form.data.sender_number} onChange={(event) => form.setData('sender_number', event.target.value)} aria-invalid={!!errors.sender_number}
                                    aria-describedby={errors.sender_number ? 'sender_number-hint sender_number-error' : 'sender_number-hint'} />
                            </Field>
                            {refused && <p className="text-sm text-danger" role="alert">{refused}</p>}
                            <button type="submit" disabled={form.processing} className={buttonClass('accent') + ' w-full sm:w-auto'}><IconLabel icon="send">{labels.send}</IconLabel></button>
                        </form>
                    </details>
                </>
            )}
        </section>
    );
}
