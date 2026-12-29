import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import PlatformLayout from '../layouts/PlatformLayout';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { Notice, StatusBadge, type BadgeTone, IconLabel } from '../layouts/ui';
import { askConfirm } from '../layouts/confirm';

type State = 'active' | 'scheduled' | 'expired' | 'revoked';
type Authorization = {
    state: State; reference: string | null; authority: string | null; election: string | null; scope: string | null;
    valid_from: string | null; valid_to: string | null; retention_days: number | null; reason: string | null;
};
type Entry = { event: string; actor: string | null; at: string; details: Record<string, string | number | null> };
type Props = {
    shop: { slug: string; name_bn: string; name_en: string | null; status: string };
    authorization: Authorization | null;
    insider: boolean;
    history: Entry[];
    batches: { units: number; at: string }[];
    today: string;
    limits: { retention: number };
    recordUrl: string;
    revokeUrl: string;
    backUrl: string;
};

const tones: Record<State, BadgeTone> = { active: 'success', scheduled: 'info', expired: 'muted', revoked: 'danger' };

const copy = {
    bn: {
        title: 'ভোটার স্লিপের অনুমোদন', back: 'দোকানের তথ্য', list: 'ভোটার স্লিপের তালিকা', none: 'এই দোকানের জন্য কোনো অনুমোদন লেখা নেই। অনুমোদন না লেখা পর্যন্ত দোকান এই কাজ দেখতেও পাবে না।',
        notActive: 'দোকানটি এখন চালু নয়, তাই অনুমোদন দেওয়া যাবে না।',
        insider: 'আপনি এই দোকানের সদস্য, তাই এর অনুমোদন লিখতে বা বাতিল করতে পারবেন না।',
        states: { active: 'চালু', scheduled: 'শুরু হয়নি', expired: 'মেয়াদ শেষ', revoked: 'বাতিল' },
        current: 'বর্তমান অনুমোদন', reference: 'অনুমোদনপত্রের নম্বর', authority: 'অনুমোদনদাতা', election: 'নির্বাচন', scope: 'এলাকা বা সীমা',
        from: 'শুরুর দিন', to: 'শেষ দিন', retention: 'তালিকা সর্বোচ্চ কত দিন রাখা যাবে', days: 'দিন', reason: 'বাতিলের কারণ',
        record: 'অনুমোদন লিখুন', recordHelp: 'অনুমোদনের লিখিত কাগজ নিজে দেখে তবেই লিখুন। নতুন করে লিখলে আগেরটির জায়গায় এটি চলবে, আগেরটি ইতিহাসে থাকবে। এখানে কোনো ভোটারের তথ্য লিখবেন না।',
        referenceHint: 'কাগজে যে নম্বর বা স্মারক আছে।', retentionHint: 'অনুমোদন বা আইনি পর্যালোচনায় যত দিন ঠিক হয়েছে। দোকান এর চেয়ে কম রাখতে পারবে, বেশি নয়। সর্বোচ্চ ',
        reviewed: 'আমি অনুমোদনের লিখিত কাগজ দেখে যাচাই করেছি।', save: 'অনুমোদন সেভ করুন', saving: 'সেভ হচ্ছে…',
        end: 'অনুমোদন বাতিল করুন', endHelp: 'বাতিল করলে দোকান আর তালিকা নিতে বা স্লিপ ছাপাতে পারবে না, আর সার্ভারে রাখা ভোটার তালিকা ও মূল PDF সঙ্গে সঙ্গে মুছে যাবে।',
        endReason: 'কারণ লিখুন', endReasonHint: 'কমপক্ষে ৫ এবং সর্বোচ্চ ৫০০ অক্ষর। কারণটি শুধু প্ল্যাটফর্ম পরিচালকরা দেখবেন।', endConfirm: 'অনুমোদন বাতিল করবেন? দোকান সঙ্গে সঙ্গে স্লিপ ছাপানো বন্ধ হবে।', ending: 'বাতিল হচ্ছে…',
        history: 'ইতিহাস', historyEmpty: 'এখনো কিছু ঘটেনি।', batches: 'ছাপার ব্যাচ', batchesEmpty: 'এখনো কোনো স্লিপ ছাপা হয়নি।',
        batchesHelp: 'শুধু কতগুলো স্লিপ বানানো হয়েছে তার সংখ্যা ও সময়। কোন ভোটারের স্লিপ, তা এখানে দেখানো হয় না।',
        slips: 'টি স্লিপ', rows: 'সারি', until: 'রাখার শেষ দিন', wipeReason: 'মোছার কারণ',
        events: {
            'voter_slip.authorization_recorded': 'অনুমোদন লেখা হয়েছে', 'voter_slip.authorization_revoked': 'অনুমোদন বাতিল হয়েছে',
            'voter_slip.dataset_imported': 'ভোটার তালিকা রাখা হয়েছে', 'voter_slip.dataset_wiped': 'ভোটার তালিকা মোছা হয়েছে',
            'voter_slip.dataset_downloaded': 'তালিকা বা ব্যাকআপ নামানো হয়েছে', 'voter_slip.voter_deleted': 'একজন ভোটার মোছা হয়েছে',
            'voter_slip.backup_restored': 'ব্যাকআপ থেকে ফেরত আনা হয়েছে', 'voter_slip.candidate_printed': 'প্রার্থীর স্লিপ ছাপা শুরু',
        },
        wipe: { manual: 'দোকান নিজে মুছেছে', expired: 'রাখার শেষ দিন পার হয়েছে', authorization_ended: 'অনুমোদন শেষ বা বাতিল' },
    },
    en: {
        title: 'Voter slip authorization', back: 'Shop details', list: 'Voter slip list', none: 'No authorization is recorded for this shop. Until one is, the shop cannot even see this work.',
        notActive: 'This shop is not active, so it cannot be authorized.',
        insider: 'You are a member of this shop, so you cannot record or end its authorization.',
        states: { active: 'Running', scheduled: 'Not started', expired: 'Expired', revoked: 'Ended' },
        current: 'Current authorization', reference: 'Authorization reference', authority: 'Issued by', election: 'Election', scope: 'Area or scope',
        from: 'First day', to: 'Last day', retention: 'Most days a list may be kept', days: 'days', reason: 'Reason it ended',
        record: 'Record authorization', recordHelp: 'Record it only after you have seen the written authorization yourself. A new record replaces the current one, which stays in the history. Do not write any voter information here.',
        referenceHint: 'The number or reference written on the document.', retentionHint: 'The number of days settled in the authorization or legal review. The shop can keep a list for fewer days, never more. At most ',
        reviewed: 'I have checked the written authorization document.', save: 'Save authorization', saving: 'Saving…',
        end: 'End authorization', endHelp: 'Once ended, the shop cannot load a list or print slips, and the voter lists and original PDFs kept on the server are deleted at once.',
        endReason: 'Reason', endReasonHint: '5 to 500 characters. Only platform administrators see the reason.', endConfirm: 'End this authorization? The shop stops printing slips at once.', ending: 'Ending…',
        history: 'History', historyEmpty: 'Nothing has happened yet.', batches: 'Print batches', batchesEmpty: 'No slips have been printed yet.',
        batchesHelp: 'Only how many slips were made and when. Whose slips they were is not shown here.',
        slips: 'slips', rows: 'rows', until: 'Keep until', wipeReason: 'Deleted because',
        events: {
            'voter_slip.authorization_recorded': 'Authorization recorded', 'voter_slip.authorization_revoked': 'Authorization ended',
            'voter_slip.dataset_imported': 'A voter list was saved', 'voter_slip.dataset_wiped': 'A voter list was deleted',
            'voter_slip.dataset_downloaded': 'A list or a backup was downloaded', 'voter_slip.voter_deleted': 'One voter was deleted',
            'voter_slip.backup_restored': 'Restored from a backup', 'voter_slip.candidate_printed': 'Candidate slips first printed',
        },
        wipe: { manual: 'The shop deleted it', expired: 'The last day passed', authorization_ended: 'The authorization ended' },
    },
};

export default function PlatformVoterSlip({ shop, authorization, insider, history, batches, today, limits, recordUrl, revokeUrl, backUrl }: Props) {
    const { locale, status, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' }).format(new Date(value + 'T12:00:00+06:00'));
    const form = useForm({ reference: '', authority: '', election: '', scope: '', valid_from: today, valid_to: '', retention_days: '', reviewed: false });
    const end = useForm({ reason: '' });
    const name = locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn;
    const canDecide = shop.status === 'active' && !insider;

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(recordUrl, { onError: focusError, onSuccess: () => form.reset('reference', 'authority', 'election', 'scope', 'valid_to', 'retention_days', 'reviewed') });
    }

    async function stop(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!(await askConfirm(labels.endConfirm, { danger: true }))) return;
        end.post(revokeUrl, { onError: focusError, onSuccess: () => end.reset() });
    }

    const detail = (entry: Entry) => {
        const { details } = entry;
        const parts: string[] = [];
        if (details.candidate) parts.push(String(details.candidate));
        if (details.reference) parts.push(String(details.reference) + (details.valid_from ? ' · ' + day(String(details.valid_from)) + ' – ' + day(String(details.valid_to)) : ''));
        if (details.rows !== undefined) parts.push(number.format(Number(details.rows)) + ' ' + labels.rows);
        if (details.expires_on) parts.push(labels.until + ' ' + day(String(details.expires_on)));
        if (entry.event === 'voter_slip.dataset_wiped' && details.reason) parts.push(labels.wipe[details.reason as keyof typeof labels.wipe] ?? '');
        if (entry.event === 'voter_slip.authorization_revoked' && details.reason) parts.push(String(details.reason));

        return parts.join(' · ');
    };

    return (
        <PlatformLayout title={labels.title} back={backUrl} backLabel={labels.back}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <p className="mb-6 text-lg font-semibold text-slate-900">{name}</p>
            {shop.status !== 'active' && <Notice tone="error" spaced>{labels.notActive}</Notice>}
            {insider && <Notice tone="error" spaced>{labels.insider}</Notice>}

            <section aria-labelledby="current" className="mb-8 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-3">
                    <h2 id="current" className="text-xl font-semibold text-slate-950">{labels.current}</h2>
                    {authorization && <StatusBadge tone={tones[authorization.state]}>{labels.states[authorization.state]}</StatusBadge>}
                </div>
                {authorization === null ? <p className="text-slate-800">{labels.none}</p> : (
                    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[14rem_1fr]">
                        <dt className="font-medium text-slate-700">{labels.reference}</dt><dd dir="ltr" className="text-left">{authorization.reference}</dd>
                        <dt className="font-medium text-slate-700">{labels.authority}</dt><dd>{authorization.authority}</dd>
                        <dt className="font-medium text-slate-700">{labels.election}</dt><dd>{authorization.election}</dd>
                        <dt className="font-medium text-slate-700">{labels.scope}</dt><dd>{authorization.scope}</dd>
                        <dt className="font-medium text-slate-700">{labels.from}</dt><dd>{authorization.valid_from && day(authorization.valid_from)}</dd>
                        <dt className="font-medium text-slate-700">{labels.to}</dt><dd>{authorization.valid_to && day(authorization.valid_to)}</dd>
                        <dt className="font-medium text-slate-700">{labels.retention}</dt><dd>{number.format(authorization.retention_days ?? 0)} {labels.days}</dd>
                        {authorization.reason && <><dt className="font-medium text-slate-700">{labels.reason}</dt><dd>{authorization.reason}</dd></>}
                    </dl>
                )}
            </section>

            {canDecide && (
                <section aria-labelledby="record" className="mb-8 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                    <h2 id="record" className="text-xl font-semibold text-slate-950">{labels.record}</h2>
                    <p className="mt-1 max-w-2xl text-slate-800">{labels.recordHelp}</p>
                    <form onSubmit={save} className="mt-4 max-w-xl space-y-4" noValidate>
                        {(['reference', 'authority', 'election', 'scope'] as const).map((field) => (
                            <ManagementField key={field} id={field} label={labels[field]} error={form.errors[field]}>
                                <input id={field} name={field} autoComplete="off" required maxLength={field === 'reference' ? 100 : field === 'scope' ? 200 : 150} className={fieldControl}
                                    value={form.data[field]} {...fieldError(field, form.errors[field], field === 'reference' ? 'reference-hint' : undefined)}
                                    onChange={(event) => form.setData(field, event.target.value)} />
                                {field === 'reference' && <p id="reference-hint" className="mt-1 text-sm text-slate-600">{labels.referenceHint}</p>}
                            </ManagementField>
                        ))}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <ManagementField id="valid_from" label={labels.from} error={form.errors.valid_from}>
                                <input id="valid_from" name="valid_from" type="date" required className={fieldControl} value={form.data.valid_from} {...fieldError('valid_from', form.errors.valid_from)}
                                    onChange={(event) => form.setData('valid_from', event.target.value)} />
                            </ManagementField>
                            <ManagementField id="valid_to" label={labels.to} error={form.errors.valid_to}>
                                <input id="valid_to" name="valid_to" type="date" required min={today} className={fieldControl} value={form.data.valid_to} {...fieldError('valid_to', form.errors.valid_to)}
                                    onChange={(event) => form.setData('valid_to', event.target.value)} />
                            </ManagementField>
                        </div>
                        <ManagementField id="retention_days" label={labels.retention} error={form.errors.retention_days}>
                            <input id="retention_days" name="retention_days" dir="ltr" inputMode="numeric" required maxLength={3} className={fieldControl + ' max-w-xs'} value={form.data.retention_days}
                                {...fieldError('retention_days', form.errors.retention_days, 'retention-hint')} onChange={(event) => form.setData('retention_days', event.target.value)} />
                            <p id="retention-hint" className="mt-1 text-sm text-slate-600">{labels.retentionHint}{number.format(limits.retention)} {labels.days}।</p>
                        </ManagementField>
                        <div>
                            <label className="flex min-h-11 items-start gap-3 font-medium">
                                <input type="checkbox" id="reviewed" name="reviewed" className="mt-1 size-5 shrink-0" checked={form.data.reviewed} {...fieldError('reviewed', form.errors.reviewed)}
                                    onChange={(event) => form.setData('reviewed', event.target.checked)} />
                                {labels.reviewed}
                            </label>
                            {form.errors.reviewed && <p id="reviewed-error" className="text-sm text-red-700" role="alert">{form.errors.reviewed}</p>}
                        </div>
                        <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? labels.saving : labels.save}</IconLabel></button>
                    </form>
                </section>
            )}

            {canDecide && authorization && authorization.state !== 'revoked' && (
                <section aria-labelledby="end" className="mb-8 rounded-2xl border border-red-200 bg-white p-4 sm:p-5">
                    <h2 id="end" className="text-xl font-semibold text-slate-950">{labels.end}</h2>
                    <p className="mt-1 max-w-2xl text-slate-800">{labels.endHelp}</p>
                    <form onSubmit={stop} className="mt-4 max-w-xl space-y-4" noValidate>
                        <ManagementField id="reason" label={labels.endReason} error={end.errors.reason}>
                            <textarea id="reason" name="reason" rows={3} maxLength={500} required className={fieldControl} value={end.data.reason}
                                {...fieldError('reason', end.errors.reason, 'reason-hint')} onChange={(event) => end.setData('reason', event.target.value)} />
                            <p id="reason-hint" className="mt-1 text-sm text-slate-600">{labels.endReasonHint}</p>
                        </ManagementField>
                        <button type="submit" className="min-h-11 rounded-lg border border-red-700 bg-white px-4 py-2.5 font-semibold text-red-800 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-60" disabled={end.processing}><IconLabel icon="ban">
                            {end.processing ? labels.ending : labels.end}
                        </IconLabel></button>
                    </form>
                </section>
            )}

            <section aria-labelledby="history" className="mb-8 space-y-3">
                <h2 id="history" className="text-xl font-semibold text-slate-950">{labels.history}</h2>
                {history.length === 0 ? <p className="text-slate-800">{labels.historyEmpty}</p> : (
                    <ol className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
                        {history.map((entry, index) => (
                            <li key={index} className="space-y-1 p-3 sm:p-4">
                                <p className="font-semibold text-slate-900">{labels.events[entry.event as keyof typeof labels.events] ?? entry.event}</p>
                                {detail(entry) && <p className="text-slate-800">{detail(entry)}</p>}
                                <p className="text-sm text-slate-600">{platformDate(entry.at, locale)}{entry.actor ? ' · ' + entry.actor : ''}</p>
                            </li>
                        ))}
                    </ol>
                )}
            </section>

            <section aria-labelledby="batches" className="mb-8 space-y-3">
                <h2 id="batches" className="text-xl font-semibold text-slate-950">{labels.batches}</h2>
                <p className="max-w-2xl text-slate-800">{labels.batchesHelp}</p>
                {batches.length === 0 ? <p className="text-slate-800">{labels.batchesEmpty}</p> : (
                    <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
                        {batches.map((batch, index) => (
                            <li key={index} className="flex flex-wrap justify-between gap-2 p-3 sm:p-4">
                                <span className="font-semibold text-slate-900">{number.format(batch.units)} {labels.slips}</span>
                                <span className="text-slate-700">{platformDate(batch.at, locale)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <div className="flex flex-wrap gap-x-6">
                <Link href={links.platformVoterSlips} className={textLink}><IconLabel icon="list">{labels.list}</IconLabel></Link>
            </div>
        </PlatformLayout>
    );
}
