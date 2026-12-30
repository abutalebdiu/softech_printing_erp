/*
 * One shop's voter slips on the platform side: where it stands, switching it on or off, and what has happened. The
 * work is on the left; the record of it is on the right.
 */
import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent, ReactNode } from 'react';
import type { SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { toAsciiDigits } from '../layouts/digits';
import PlatformLayout from '../layouts/PlatformLayout';
import { fieldError, focusError } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { Button, buttonClass, Card, chipLink, Field, fieldControl, IconLabel, Notice, StatusBadge, type BadgeTone } from '../layouts/ui';

type State = 'active' | 'scheduled' | 'expired' | 'revoked';
type Authorization = {
    state: State; valid_from: string | null; valid_to: string | null; retention_days: number | null; reason: string | null;
};
type Entry = { event: string; actor: string | null; at: string; details: Record<string, string | number | null> };
type Props = {
    shop: { slug: string; name_bn: string; name_en: string | null; status: string };
    authorization: Authorization | null;
    insider: boolean;
    history: Entry[];
    batches: { units: number; at: string }[];
    printed: number;
    today: string;
    limits: { default: number; max: number };
    recordUrl: string;
    revokeUrl: string;
    backUrl: string;
};

const tones: Record<State, BadgeTone> = { active: 'success', scheduled: 'info', expired: 'muted', revoked: 'danger' };

/** The lengths offered at one press; any other number can be typed. */
const offered = [7, 15, 30, 90];

const copy = {
    bn: {
        title: 'ভোটার স্লিপের অনুমোদন', back: 'দোকানের তথ্য', list: 'সব দোকানের তালিকা', none: 'এই দোকানে ভোটার স্লিপ চালু করা হয়নি। চালু না করা পর্যন্ত দোকান এই কাজ দেখতেও পাবে না।',
        notActive: 'দোকানটি এখন চালু নয়, তাই অনুমোদন দেওয়া যাবে না।',
        insider: 'আপনি এই দোকানের সদস্য, তাই এর অনুমোদন দিতে বা বাতিল করতে পারবেন না।',
        states: { active: 'চালু', scheduled: 'শুরু হয়নি', expired: 'মেয়াদ শেষ', revoked: 'বাতিল' }, off: 'চালু হয়নি',
        left: 'বাকি আছে', lastDay: 'শেষ দিন', period: 'সময়', printed: 'স্লিপ ছাপা হয়েছে', days: 'দিন', reason: 'বাতিলের কারণ',
        keeps: 'ভোটার তালিকা সর্বোচ্চ :count দিন রাখা থাকবে।',
        record: 'ভোটার স্লিপ চালু করুন', again: 'নতুন করে চালু করুন', recordHelp: 'দোকানের সাথে ফোনে কথা বলে চালু করুন।', againHelp: 'এখনকার সময়ের জায়গায় নতুন সময় বসবে।',
        count: 'কত দিন চালু থাকবে', ends: 'আজ থেকে শুরু, শেষ হবে :date।', range: '১ থেকে :max দিনের মধ্যে লিখুন।', save: 'চালু করুন', saving: 'সেভ হচ্ছে…',
        end: 'অনুমোদন বাতিল করুন', endHelp: 'বাতিল করলে দোকান আর তালিকা নিতে বা স্লিপ ছাপাতে পারবে না, আর সার্ভারে রাখা ভোটার তালিকা ও মূল PDF সঙ্গে সঙ্গে মুছে যাবে।',
        endReason: 'কারণ লিখুন', endReasonHint: 'কমপক্ষে ৫ অক্ষর। কারণটি শুধু প্ল্যাটফর্ম পরিচালকরা দেখবেন।', endConfirm: 'অনুমোদন বাতিল করবেন? দোকান সঙ্গে সঙ্গে স্লিপ ছাপানো বন্ধ হবে।', ending: 'বাতিল হচ্ছে…',
        history: 'ইতিহাস', historyEmpty: 'এখনো কিছু ঘটেনি।', batches: 'ছাপার ব্যাচ', batchesEmpty: 'এখনো কোনো স্লিপ ছাপা হয়নি।',
        batchesHelp: 'শুধু সংখ্যা ও সময়। কোন ভোটারের স্লিপ, তা দেখানো হয় না।',
        slips: 'টি', rows: 'সারি', until: 'রাখার শেষ দিন',
        events: {
            'voter_slip.authorization_recorded': 'অনুমোদন দেওয়া হয়েছে', 'voter_slip.authorization_revoked': 'অনুমোদন বাতিল হয়েছে',
            'voter_slip.dataset_imported': 'ভোটার তালিকা রাখা হয়েছে', 'voter_slip.dataset_wiped': 'ভোটার তালিকা মোছা হয়েছে',
            'voter_slip.dataset_downloaded': 'তালিকা বা ব্যাকআপ নামানো হয়েছে', 'voter_slip.voter_deleted': 'একজন ভোটার মোছা হয়েছে',
            'voter_slip.backup_restored': 'ব্যাকআপ থেকে ফেরত আনা হয়েছে', 'voter_slip.candidate_printed': 'প্রার্থীর স্লিপ ছাপা শুরু',
        },
        wipe: { manual: 'দোকান নিজে মুছেছে', expired: 'রাখার শেষ দিন পার হয়েছে', authorization_ended: 'অনুমোদন শেষ বা বাতিল' },
    },
    en: {
        title: 'Voter slip approval', back: 'Shop details', list: 'All shops', none: 'Voter slips are not switched on for this shop. Until they are, the shop cannot even see this work.',
        notActive: 'This shop is not active, so it cannot be approved.',
        insider: 'You are a member of this shop, so you cannot give or end its approval.',
        states: { active: 'Running', scheduled: 'Not started', expired: 'Expired', revoked: 'Ended' }, off: 'Not on',
        left: 'Left', lastDay: 'Last day', period: 'Period', printed: 'Slips printed', days: 'days', reason: 'Reason it ended',
        keeps: 'Voter lists are kept for :count days at most.',
        record: 'Switch voter slips on', again: 'Switch on again', recordHelp: 'Talk to the shop on the phone, then switch it on.', againHelp: 'The new period replaces the one running now.',
        count: 'Days it stays on', ends: 'Starts today, ends on :date.', range: 'Enter 1 to :max days.', save: 'Switch on', saving: 'Saving…',
        end: 'End approval', endHelp: 'Once ended, the shop cannot load a list or print slips, and the voter lists and original PDFs kept on the server are deleted at once.',
        endReason: 'Reason', endReasonHint: 'At least 5 characters. Only platform administrators see the reason.', endConfirm: 'End this approval? The shop stops printing slips at once.', ending: 'Ending…',
        history: 'History', historyEmpty: 'Nothing has happened yet.', batches: 'Print batches', batchesEmpty: 'No slips have been printed yet.',
        batchesHelp: 'Only counts and times. Whose slips they were is not shown.',
        slips: 'slips', rows: 'rows', until: 'Keep until',
        events: {
            'voter_slip.authorization_recorded': 'Approval given', 'voter_slip.authorization_revoked': 'Approval ended',
            'voter_slip.dataset_imported': 'A voter list was saved', 'voter_slip.dataset_wiped': 'A voter list was deleted',
            'voter_slip.dataset_downloaded': 'A list or a backup was downloaded', 'voter_slip.voter_deleted': 'One voter was deleted',
            'voter_slip.backup_restored': 'Restored from a backup', 'voter_slip.candidate_printed': 'Candidate slips first printed',
        },
        wipe: { manual: 'The shop deleted it', expired: 'The last day passed', authorization_ended: 'The approval ended' },
    },
};

/** One figure of the status strip. */
function Figure({ label, value, big = false }: { label: string; value: ReactNode; big?: boolean }) {
    return (
        <div className="min-w-0 py-3 sm:px-4 sm:py-0 sm:first:pl-0 sm:last:pr-0">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className={'mt-1 font-bold break-words tabular-nums ' + (big ? 'text-3xl text-blue-700' : 'text-lg')}>{value}</dd>
        </div>
    );
}

export default function PlatformVoterSlip({ shop, authorization, insider, history, batches, printed, today, limits, recordUrl, revokeUrl, backUrl }: Props) {
    const { locale, status, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    // Calendar days are counted and shown as written, never moved by the reader's time zone.
    const date = (value: string) => new Date(value + 'T00:00:00Z');
    const day = (value: string) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'UTC' }).format(date(value));
    const form = useForm({ days: String(limits.default) });
    const end = useForm({ reason: '' });
    const name = locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn;
    const canDecide = shop.status === 'active' && !insider;
    const running = authorization?.state === 'active';
    const left = running && authorization.valid_to ? Math.round((date(authorization.valid_to).getTime() - date(today).getTime()) / 86400000) + 1 : null;

    const chosen = Number(toAsciiDigits(form.data.days).trim());
    const usable = Number.isInteger(chosen) && chosen >= 1 && chosen <= limits.max;
    const lastDay = usable ? new Date(date(today).getTime() + (chosen - 1) * 86400000).toISOString().slice(0, 10) : null;

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(recordUrl, { preserveScroll: true, onError: focusError, onSuccess: () => form.reset() });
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
        if (details.valid_from) parts.push(day(String(details.valid_from)) + ' – ' + day(String(details.valid_to)));
        if (details.rows !== undefined) parts.push(number.format(Number(details.rows)) + ' ' + labels.rows);
        if (details.expires_on) parts.push(labels.until + ' ' + day(String(details.expires_on)));
        if (entry.event === 'voter_slip.dataset_wiped' && details.reason) parts.push(labels.wipe[details.reason as keyof typeof labels.wipe] ?? '');
        if (entry.event === 'voter_slip.authorization_revoked' && details.reason) parts.push(String(details.reason));

        return parts.join(' · ');
    };

    return (
        <PlatformLayout title={labels.title} back={backUrl} backLabel={labels.back}
            actions={<Link href={links.platformVoterSlips} className={buttonClass('secondary') + ' inline-flex items-center'}><IconLabel icon="list">{labels.list}</IconLabel></Link>}>
            <div className="max-w-6xl">
                {status && <Notice tone="success" spaced>{status}</Notice>}
                {shop.status !== 'active' && <Notice tone="error" spaced>{labels.notActive}</Notice>}
                {insider && <Notice tone="error" spaced>{labels.insider}</Notice>}

                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <div className="space-y-4">
                        <Card title={name} actions={<StatusBadge tone={authorization ? tones[authorization.state] : 'neutral'}>{authorization ? labels.states[authorization.state] : labels.off}</StatusBadge>}>
                            {authorization === null ? <p className="text-muted">{labels.none}</p> : (
                                <>
                                    <dl className={'grid divide-y-2 divide-dashed divide-line sm:divide-x-2 sm:divide-y-0 ' + (left === null ? 'sm:grid-cols-[2fr_1fr]' : 'sm:grid-cols-3')}>
                                        {left !== null && <Figure big label={labels.left} value={number.format(left) + ' ' + labels.days} />}
                                        {/* While it runs, the last day is what matters; afterwards, the whole period. */}
                                        {left !== null
                                            ? <Figure label={labels.lastDay} value={authorization.valid_to && day(authorization.valid_to)} />
                                            : <Figure label={labels.period} value={authorization.valid_from && authorization.valid_to && day(authorization.valid_from) + ' – ' + day(authorization.valid_to)} />}
                                        <Figure label={labels.printed} value={number.format(printed) + ' ' + labels.slips} />
                                    </dl>
                                    {authorization.reason && <p className="mt-3 break-words text-danger">{labels.reason}: {authorization.reason}</p>}
                                    {running && <p className="mt-3 text-sm text-muted">{labels.keeps.replace(':count', number.format(authorization.retention_days ?? 0))}</p>}
                                </>
                            )}
                        </Card>

                        {canDecide && (
                            <Card title={running ? labels.again : labels.record}>
                                <p className="mb-3">{running ? labels.againHelp : labels.recordHelp}</p>
                                <form onSubmit={save} className="space-y-3" noValidate>
                                    <Field id="days" label={labels.count} error={form.errors.days}>
                                        <div className="mt-1 flex flex-wrap items-center gap-2">
                                            {offered.map((count) => (
                                                <button key={count} type="button" className={chipLink} aria-current={form.data.days === String(count) ? 'true' : undefined} onClick={() => form.setData('days', String(count))}>
                                                    {number.format(count)} {labels.days}
                                                </button>
                                            ))}
                                            <input id="days" name="days" dir="ltr" inputMode="numeric" maxLength={3} className={fieldControl + ' !mt-0 !w-24 text-center font-bold'} value={form.data.days}
                                                {...fieldError('days', form.errors.days, 'days-end')} onChange={(event) => form.setData('days', event.target.value)} />
                                        </div>
                                    </Field>
                                    <p id="days-end" className="text-sm font-semibold text-blue-800" aria-live="polite">
                                        {lastDay ? labels.ends.replace(':date', day(lastDay)) : labels.range.replace(':max', number.format(limits.max))}
                                    </p>
                                    <Button type="submit" variant="accent" disabled={form.processing}><IconLabel icon="check">{form.processing ? labels.saving : labels.save}</IconLabel></Button>
                                </form>

                                {authorization && authorization.state !== 'revoked' && (
                                    <details className="mt-4 border-t-2 border-dashed border-line pt-2" open={!!end.errors.reason || undefined}>
                                        <summary className="min-h-11 cursor-pointer py-2 font-bold text-danger"><IconLabel icon="ban">{labels.end}</IconLabel></summary>
                                        <form onSubmit={stop} className="space-y-3 pt-1" noValidate>
                                            <Notice tone="error">{labels.endHelp}</Notice>
                                            <Field id="reason" label={labels.endReason} hint={labels.endReasonHint} error={end.errors.reason}>
                                                <textarea id="reason" name="reason" rows={2} maxLength={500} required className={'block ' + fieldControl} value={end.data.reason}
                                                    {...fieldError('reason', end.errors.reason, 'reason-hint')} onChange={(event) => end.setData('reason', event.target.value)} />
                                            </Field>
                                            <Button type="submit" variant="danger" disabled={end.processing}><IconLabel icon="ban">{end.processing ? labels.ending : labels.end}</IconLabel></Button>
                                        </form>
                                    </details>
                                )}
                            </Card>
                        )}
                    </div>

                    <div className="space-y-4">
                        <Card title={labels.history}>
                            {history.length === 0 ? <p className="text-muted">{labels.historyEmpty}</p> : (
                                <ol className="ml-1.5 space-y-4 border-l-2 border-line pl-4">
                                    {history.map((entry, index) => (
                                        <li key={index} className="relative min-w-0">
                                            <span aria-hidden="true" className="absolute top-1.5 -left-[1.45rem] size-3 rounded-full border-2 border-blue-700 bg-white" />
                                            <p className="font-semibold">{labels.events[entry.event as keyof typeof labels.events] ?? entry.event}</p>
                                            {detail(entry) && <p className="break-words">{detail(entry)}</p>}
                                            <p className="text-sm text-muted">{platformDate(entry.at, locale)}{entry.actor ? ' · ' + entry.actor : ''}</p>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </Card>

                        <Card title={labels.batches}>
                            {batches.length === 0 ? <p className="text-muted">{labels.batchesEmpty}</p> : (
                                <>
                                    <p className="text-sm text-muted">{labels.batchesHelp}</p>
                                    <ul className="mt-2 divide-y divide-line">
                                        {batches.map((batch, index) => (
                                            <li key={index} className="flex flex-wrap justify-between gap-2 py-2">
                                                <span className="font-semibold">{number.format(batch.units)} {labels.slips}</span>
                                                <span className="text-sm text-muted">{platformDate(batch.at, locale)}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            )}
                        </Card>
                    </div>
                </div>
            </div>
        </PlatformLayout>
    );
}
