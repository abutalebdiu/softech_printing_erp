import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent, ReactNode } from 'react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { walletNames, type Wallet } from '../layouts/BillingDetails';
import { ConfirmPost } from '../layouts/ConfirmHost';
import { taka } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import PlatformLayout from '../layouts/PlatformLayout';
import { platformDate, shopStatusCopy, type ShopStatus } from '../layouts/shopStatus';
import type { BusinessType } from '../layouts/ShopApplicationFields';
import { applicationCopy } from '../layouts/ShopApplicationFields';
import { Button, buttonClass, Card, EmptyState, Field, fieldControl, IconLabel, Notice, StatusBadge } from '../layouts/ui';

type Payment = { amount: string; wallet: Wallet; sender: string; reference: string; submitted_at: string; used: boolean };

type Request = {
    slug: string; name_bn: string; name_en: string | null; business_type: BusinessType; status: ShopStatus; registered_at: string;
    branch_bn: string | null; branch_en: string | null;
    owner: { name: string; email: string; verified: boolean; verifyUrl: string | null; address: string } | null;
    trial: { plan_bn: string; plan_en: string } | null;
    payment: (Payment & { plan_bn: string; plan_en: string; coupon: string | null }) | null;
    voter: { amount: string; wallet: Wallet; sender: string; submitted_at: string } | null;
    approveUrl: string; rejectUrl: string; shopUrl: string;
};

type Props = { requests: Page<Request>; autoTrial: boolean; settingsUrl: string; voterFee: string; feeUrl: string; defaultDays: number; maxDays: number };

const copy = {
    bn: {
        title: 'অনুমোদনের আবেদন', autoOn: 'ট্রায়াল অটো অনুমোদন চালু আছে: ট্রায়াল দোকান নিজে থেকেই চালু হয়।', settings: 'সেটিং বদলান',
        none: 'এখন অনুমোদনের অপেক্ষায় কিছু নেই।', newShop: 'নতুন দোকান', owner: 'মালিক', verified: 'ইমেইল যাচাই হয়েছে', unverified: 'ইমেইল যাচাই হয়নি',
        verifyNow: 'ইমেইল ভেরিফাই করে দিন', verifyAsk: 'লিংকে চাপ না দিলেও এই ইমেইল যাচাই করা বলে ধরবেন?\n:email',
        branch: 'শাখা', asked: 'নিবন্ধন', details: 'দোকানের পাতা', trial: 'ফ্রি ট্রায়াল চেয়েছেন', trialNote: 'অনুমোদন দিলে আজ থেকে ট্রায়াল শুরু হবে।',
        payment: 'প্রিমিয়াম পেমেন্ট', voter: 'ভোটার স্লিপের আবেদন', sent: 'পাঠানো হয়েছে', from: 'যে নম্বর থেকে', trx: 'ট্রানজেকশন নম্বর', coupon: 'কুপন',
        used: 'সাবধান: এই ট্রানজেকশন নম্বর আগে ব্যবহার হয়েছে।', method: 'কোন মাধ্যমে', call: 'ফোন করুন',
        include: 'ভোটার স্লিপ চালু করব', days: 'কত দিন চালু থাকবে', daysHint: 'ফোনে কথা বলে, টাকা এসেছে দেখে অনুমোদন দিন।', amount: 'টাকা', total: 'মোট টাকা', received: 'যত টাকা এসেছে লিখুন (৳)', checked: 'প্রেরকের নম্বর, ট্রানজেকশন নম্বর ও টাকার পরিমাণ মিলিয়ে দেখেছি।',
        approve: 'অনুমোদন দিন', turnDown: 'বাতিল করতে চান?', what: 'কী বাতিল করবেন', partShop: 'পুরো আবেদন (দোকান সহ)', partPayment: 'শুধু প্রিমিয়াম পেমেন্ট', partVoter: 'শুধু ভোটার স্লিপ',
        reason: 'বাতিলের কারণ', reject: 'বাতিল করুন', fee: 'ভোটার স্লিপের ফি',
        feeSet: 'নতুন ফি (৳)', save: 'সেভ করুন',
    },
    en: {
        title: 'Requests to approve', autoOn: 'Trials are approved automatically: a trial shop opens without waiting for you.', settings: 'Change the setting',
        none: 'Nothing is waiting for approval.', newShop: 'New shop', owner: 'Owner', verified: 'Email verified', unverified: 'Email not verified',
        verifyNow: 'Mark email verified', verifyAsk: 'Count this address as verified although its link was not opened?\n:email',
        branch: 'Branch', asked: 'Registered', details: 'Shop page', trial: 'Asked for the free trial', trialNote: 'Approving starts the trial today.',
        payment: 'Premium payment', voter: 'Voter slip request', sent: 'Sent', from: 'Sent from', trx: 'Transaction number', coupon: 'Coupon',
        used: 'Careful: this transaction number has been used before.', method: 'Paid by', call: 'Call',
        include: 'Switch voter slips on', days: 'Days it stays on', daysHint: 'Talk to them on the phone and see that the money arrived, then approve.', amount: 'Amount', total: 'Total', received: 'Write the amount that arrived (BDT)', checked: 'I matched the sender number, transaction number and amount.',
        approve: 'Approve', turnDown: 'Turn it down instead?', what: 'What to turn down', partShop: 'The whole request (with the shop)', partPayment: 'Only the premium payment', partVoter: 'Only the voter slip request',
        reason: 'Reason', reject: 'Turn down', fee: 'Voter slip fee',
        feeSet: 'New fee (BDT)', save: 'Save',
    },
};

type Labels = (typeof copy)['bn'];
type Locale = 'bn' | 'en';

const checkbox = 'mt-0.5 size-5 shrink-0 accent-blue-700';
const checkLabel = 'flex min-h-11 cursor-pointer items-start gap-2 py-1';

function Facts({ rows }: { rows: [string, ReactNode][] }) {
    return (
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
            {rows.map(([name, value]) => (
                <div key={name} className="contents">
                    <dt className="text-muted">{name}</dt>
                    <dd className="min-w-0 break-words font-semibold">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="mt-3 border-t-2 border-dashed border-line pt-3">
            <h3 className="mb-1 font-bold">{title}</h3>
            {children}
        </section>
    );
}

function moneyRows(money: Payment, locale: Locale, labels: Labels): [string, ReactNode][] {
    return [
        [labels.amount, taka(money.amount, locale)],
        [walletNames[money.wallet][locale] + ' · ' + labels.from, <bdi dir="ltr" key="sender">{money.sender}</bdi>],
        [labels.trx, <bdi className="break-all" key="trx">{money.reference}</bdi>],
        [labels.sent, platformDate(money.submitted_at, locale)],
    ];
}

/** One field error under its box, linked by id. */
function Problem({ id, message }: { id: string; message?: string }) {
    return message ? <p id={id} className="mt-1 text-sm text-danger" role="alert">{message}</p> : null;
}

function ApproveForm({ request, defaultDays, maxDays, locale, labels }: { request: Request; defaultDays: number; maxDays: number; locale: Locale; labels: Labels }) {
    const form = useForm({ include_voter: request.voter !== null, days: String(defaultDays), confirmed_amount: '', verified: false });
    const errors = form.errors as Partial<Record<string, string>>;
    const voterIncluded = request.voter !== null && form.data.include_voter;
    const id = (name: string) => name + '-' + request.slug;
    // Problems that belong to no box on this card, such as a plan that can no longer start.
    const shown = ['days', 'confirmed_amount', 'verified'];
    const others = Object.entries(errors).filter(([key]) => !shown.includes(key));

    function approve(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(request.approveUrl, {
            preserveScroll: true,
            onError: (problems) => document.getElementById(id(Object.keys(problems)[0]))?.focus(),
        });
    }

    return (
        <form onSubmit={approve} className="mt-3 space-y-3 border-t-2 border-dashed border-line pt-3">
            {others.map(([key, message]) => <Notice tone="error" key={key}>{message}</Notice>)}
            {request.voter && (
                <label htmlFor={id('include_voter')} className={checkLabel + ' font-semibold'}>
                    <input id={id('include_voter')} type="checkbox" className={checkbox} checked={form.data.include_voter} onChange={(event) => form.setData('include_voter', event.target.checked)} />
                    {labels.include}
                </label>
            )}
            {voterIncluded && (
                <Field id={id('days')} label={labels.days} hint={labels.daysHint} error={errors.days}>
                    <input id={id('days')} name="days" inputMode="numeric" dir="ltr" required maxLength={3} className={'block ' + fieldControl + ' max-w-32'} value={form.data.days}
                        aria-invalid={!!errors.days} aria-describedby={errors.days ? id('days') + '-hint ' + id('days') + '-error' : id('days') + '-hint'} title={'1 – ' + maxDays}
                        onChange={(event) => form.setData('days', event.target.value)} />
                </Field>
            )}
            {request.payment && (
                <>
                    <p className="text-lg font-bold">{labels.total} · {taka(request.payment.amount, locale)}</p>
                    <Field id={id('confirmed_amount')} label={labels.received} error={errors.confirmed_amount}>
                        <input id={id('confirmed_amount')} name="confirmed_amount" inputMode="decimal" dir="ltr" required maxLength={19} className={'block ' + fieldControl + ' max-w-xs'} value={form.data.confirmed_amount}
                            aria-invalid={!!errors.confirmed_amount} aria-describedby={errors.confirmed_amount ? id('confirmed_amount') + '-error' : undefined}
                            onChange={(event) => form.setData('confirmed_amount', event.target.value)} />
                    </Field>
                    <label htmlFor={id('verified')} className={checkLabel}>
                        <input id={id('verified')} name="verified" type="checkbox" required className={checkbox} checked={form.data.verified} aria-invalid={!!errors.verified}
                            onChange={(event) => form.setData('verified', event.target.checked)} />
                        {labels.checked}
                    </label>
                    <Problem id={id('verified') + '-error'} message={errors.verified} />
                </>
            )}
            <button type="submit" disabled={form.processing} className={buttonClass('accent') + ' w-full sm:w-auto'}><IconLabel icon="check">{labels.approve}</IconLabel></button>
        </form>
    );
}

function RejectForm({ request, labels }: { request: Request; labels: Labels }) {
    const parts = [
        ...(request.status === 'pending' ? [['shop', labels.partShop]] : []),
        ...(request.payment ? [['payment', labels.partPayment]] : []),
        ...(request.voter ? [['voter', labels.partVoter]] : []),
    ] as [string, string][];
    const form = useForm({ part: parts[0]?.[0] ?? '', reason: '' });
    const errors = form.errors as Partial<Record<string, string>>;
    const id = (name: string) => 'reject-' + name + '-' + request.slug;

    function reject(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.post(request.rejectUrl, { preserveScroll: true, onError: () => document.getElementById(id('reason'))?.focus() });
    }

    return (
        <details className="mt-3 rounded-control border-2 border-dashed border-line px-3 py-1">
            <summary className="min-h-11 cursor-pointer py-2 font-bold text-blue-700"><IconLabel icon="close">{labels.turnDown}</IconLabel></summary>
            <form onSubmit={reject} className="mt-1 space-y-3 pb-3">
                {Object.entries(errors).filter(([key]) => key !== 'reason').map(([key, message]) => <Notice tone="error" key={key}>{message}</Notice>)}
                <fieldset>
                    <legend className="font-medium">{labels.what}</legend>
                    {parts.map(([part, label]) => (
                        <label key={part} htmlFor={id(part)} className={checkLabel}>
                            <input id={id(part)} type="radio" name={id('part')} className={checkbox} checked={form.data.part === part} onChange={() => form.setData('part', part)} />
                            {label}
                        </label>
                    ))}
                </fieldset>
                <Field id={id('reason')} label={labels.reason} error={errors.reason}>
                    <textarea id={id('reason')} name="reason" required minLength={5} maxLength={500} rows={2} className={'block ' + fieldControl} value={form.data.reason}
                        aria-invalid={!!errors.reason} aria-describedby={errors.reason ? id('reason') + '-error' : undefined} onChange={(event) => form.setData('reason', event.target.value)} />
                </Field>
                <Button type="submit" variant="danger" disabled={form.processing}><IconLabel icon="close">{labels.reject}</IconLabel></Button>
            </form>
        </details>
    );
}

/** The fee a shop is asked to send with a voter slip request. */
function FeeForm({ fee, url, locale, labels }: { fee: string; url: string; locale: Locale; labels: Labels }) {
    const form = useForm({ fee });
    const errors = form.errors as Partial<Record<string, string>>;

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(url, { preserveScroll: true });
    }

    return (
        <details open={!!errors.fee || undefined} className="mb-4 rounded-card border border-line bg-white px-4 py-1">
            <summary className="min-h-11 cursor-pointer py-2 font-bold">{labels.fee} · {taka(fee, locale)}</summary>
            <form onSubmit={save} className="space-y-3 pb-3">
                <Field id="fee" label={labels.feeSet} error={errors.fee}>
                    <input id="fee" name="fee" inputMode="decimal" dir="ltr" required maxLength={19} className={'block ' + fieldControl + ' max-w-xs'} value={form.data.fee}
                        aria-invalid={!!errors.fee} aria-describedby={errors.fee ? 'fee-error' : undefined} onChange={(event) => form.setData('fee', event.target.value)} />
                </Field>
                <Button type="submit" disabled={form.processing}><IconLabel icon="save">{labels.save}</IconLabel></Button>
            </form>
        </details>
    );
}

export default function PlatformRequests({ requests, autoTrial, settingsUrl, voterFee, feeUrl, defaultDays, maxDays }: Props) {
    const { locale, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const types = applicationCopy[locale].types;

    return (
        <PlatformLayout title={labels.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {autoTrial && <Notice tone="neutral" spaced>{labels.autoOn} <Link href={settingsUrl} className={textLink}>{labels.settings}</Link></Notice>}
            <FeeForm fee={voterFee} url={feeUrl} locale={locale} labels={labels} />
            {requests.data.length === 0 && <EmptyState message={labels.none} />}
            <div className="grid items-start gap-4 xl:grid-cols-2">
                {requests.data.map((request) => (
                    <Card key={request.slug} className="min-w-0"
                        title={locale === 'bn' ? request.name_bn : request.name_en ?? request.name_bn}
                        actions={<StatusBadge tone={request.status === 'pending' ? 'warning' : 'info'}>{request.status === 'pending' ? labels.newShop : shopStatusCopy[locale][request.status]}</StatusBadge>}>
                        <Facts rows={[
                            ...(request.owner ? [
                                [labels.owner, <span key="owner">{request.owner.name} · <bdi className="break-all">{request.owner.email}</bdi>{' '}
                                    <StatusBadge tone={request.owner.verified ? 'success' : 'warning'}>{request.owner.verified ? labels.verified : labels.unverified}</StatusBadge></span>],
                                [applicationCopy[locale].shop, [types[request.business_type], request.owner.address].filter(Boolean).join(' · ')],
                            ] as [string, ReactNode][] : []),
                            [labels.branch, (locale === 'bn' ? request.branch_bn : request.branch_en ?? request.branch_bn) ?? '—'],
                            [labels.asked, platformDate(request.registered_at, locale)],
                        ]} />
                        <Link href={request.shopUrl} className={textLink}><IconLabel icon="store">{labels.details}</IconLabel></Link>
                        {request.owner?.verifyUrl && (
                            <ConfirmPost href={request.owner.verifyUrl} danger={false} preserveScroll className={textLink + ' ml-3'}
                                message={labels.verifyAsk.replace(':email', request.owner.email)}>
                                <IconLabel icon="mail">{labels.verifyNow}</IconLabel>
                            </ConfirmPost>
                        )}
                        {request.trial && (
                            <Part title={labels.trial}>
                                <p className="text-sm">{locale === 'bn' ? request.trial.plan_bn : request.trial.plan_en} · {labels.trialNote}</p>
                            </Part>
                        )}
                        {request.payment && (
                            <Part title={labels.payment + ' · ' + (locale === 'bn' ? request.payment.plan_bn : request.payment.plan_en)}>
                                <Facts rows={[...moneyRows(request.payment, locale, labels), ...(request.payment.coupon ? [[labels.coupon, request.payment.coupon] as [string, ReactNode]] : [])]} />
                                {request.payment.used && <Notice tone="error" className="mt-2">{labels.used}</Notice>}
                            </Part>
                        )}
                        {request.voter && (
                            <Part title={labels.voter}>
                                <Facts rows={[
                                    [labels.amount, taka(request.voter.amount, locale)],
                                    [labels.method, walletNames[request.voter.wallet][locale]],
                                    [labels.from, <bdi dir="ltr" key="sender">{request.voter.sender}</bdi>],
                                    [labels.sent, platformDate(request.voter.submitted_at, locale)],
                                ]} />
                                <a href={'tel:' + request.voter.sender} className={textLink}><IconLabel icon="phone">{labels.call}</IconLabel></a>
                            </Part>
                        )}
                        <ApproveForm request={request} defaultDays={defaultDays} maxDays={maxDays} locale={locale} labels={labels} />
                        <RejectForm request={request} labels={labels} />
                    </Card>
                ))}
            </div>
            <Pagination page={requests} locale={locale} />
        </PlatformLayout>
    );
}
