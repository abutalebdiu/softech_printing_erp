import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { type SharedProps } from '../layouts/AccountLayout';
import ShopLayout from '../layouts/ShopLayout';
import { fieldError, focusError } from '../layouts/ShopManagementLayout';
import { platformDate } from '../layouts/shopStatus';
import { Button, Card, Field, fieldControl, IconLabel, Notice, StatusBadge } from '../layouts/ui';

const words = {
    bn: {
        title: 'প্ল্যাটফর্ম সেটিং',
        email: 'ইমেইল যাচাই', emailCheck: 'নতুন অ্যাকাউন্টে ইমেইল যাচাই লাগবে',
        emailOn: 'চালু থাকলে: ইমেইলে পাঠানো লিংকে চাপ না দেওয়া পর্যন্ত ভেতরে ঢোকা যায় না।',
        emailOff: 'বন্ধ থাকলে: রেজিস্ট্রেশনের পরই ভেতরে ঢোকা যায়। আগে থেকে আটকে থাকা অ্যাকাউন্টও পরের বার ঢুকলেই খুলে যায়।',
        emailRisk: 'বন্ধ থাকলে ভুল বা অন্যের ইমেইল দিয়েও অ্যাকাউন্ট খোলা যায়। তখন খোলা অ্যাকাউন্টে পরে সুইচ চালু করলেও যাচাই চাইবে না।',
        approval: 'নতুন ইউজার অনুমোদন', approvalCheck: 'নতুন ইউজারের অনুমোদন লাগবে',
        approvalOn: 'চালু থাকলে: আপনি অনুমোদন না দেওয়া পর্যন্ত নতুন অ্যাকাউন্ট ভেতরে ঢুকতে পারে না। দোকান অনুমোদন দিলে তার মালিকও অনুমোদন পান।',
        approvalOff: 'বন্ধ থাকলে: কাউকে আটকে রাখা হয় না। আগে থেকে থাকা অ্যাকাউন্ট আর দোকানের স্টাফের অনুমোদন লাগে না।',
        accounts: 'ইউজার তালিকা',
        trial: 'ট্রায়াল অনুমোদন', auto: 'ট্রায়াল নিজে থেকে অনুমোদন করুন (Auto approve)', on: 'চালু', off: 'বন্ধ',
        autoOn: 'চালু থাকলে: ফ্রি ট্রায়াল বেছে নেওয়া দোকান নিজে থেকেই চালু হয়ে যাবে, আপনাকে অনুমোদন দিতে হবে না। ইমেইল যাচাই চালু থাকলে যাচাই করার পর চালু হবে। ইউজার অনুমোদন চালু থাকলে অনুমোদনের পর চালু হবে।',
        autoOff: 'বন্ধ থাকলে: প্রতিটি দোকান আপনি অনুমোদন দিলে চালু হবে।',
        paid: 'প্রিমিয়াম আবেদন সব সময় টাকা মিলিয়ে অনুমোদন দিতে হয়।', requests: 'আবেদন অনুমোদন পাতা',
        support: 'সাপোর্ট WhatsApp', number: 'WhatsApp নম্বর',
        numberHint: 'ওয়েবসাইট আর দোকানের পাতার WhatsApp আইকনে চাপলে এই নম্বরে চ্যাট খুলবে। খালি রাখলে আইকন দেখাবে না।',
        save: 'সেভ করুন',
        remind: 'প্ল্যান শেষের আগে মনে করানো', remindCheck: 'প্ল্যান শেষ হওয়ার আগে দোকান মালিককে মেইল পাঠান',
        days: 'কত দিন আগে (১ থেকে ১৪)', smsCheck: 'SMS-ও পাঠান (প্রতিটি SMS-এ টাকা কাটবে)', smsOff: 'SMS গেটওয়ে চালু নেই, তাই SMS যাবে না।',
        once: 'প্রতিটি প্ল্যানের জন্য একবারই যায়। না গেলে “মেইল ও SMS হিস্ট্রি” থেকে আবার পাঠাতে পারবেন।',
        lastRun: 'সার্ভার শেষবার দেখেছে:', never: 'এখনও একবারও চলেনি। হোস্টিং-এ cron সেট না করলে কিছুই যাবে না।', saveRemind: 'মনে করানোর সেটিং সেভ করুন',
        summary: 'দিনশেষের হিসাব', summaryCheck: 'রাতে দোকান মালিককে দিনের হিসাব মেইল করুন',
        summaryNote: 'রাত ১০টার পর যায়, শুধু যেদিন দোকানে বিক্রি, টাকা আদায় বা খরচ হয়। দোকান মালিক নিজের দোকানের জন্য বন্ধ করতে পারেন।',
        saveSummary: 'দিনশেষের সেটিং সেভ করুন',
    },
    en: {
        title: 'Platform settings',
        email: 'Email verification', emailCheck: 'New accounts must verify their email',
        emailOn: 'When on: nobody gets in until they open the link sent to their email.',
        emailOff: 'When off: a new account gets in right after sign-up. Accounts already waiting get in on their next visit.',
        emailRisk: 'When off, an account can be opened with a wrong address or someone else’s. Accounts opened then are not asked to verify if you switch it on again.',
        approval: 'Approval of new users', approvalCheck: 'New users must be approved',
        approvalOn: 'When on: a new account cannot get in until you approve it. Approving a shop also approves its owner.',
        approvalOff: 'When off: nobody is held back. Accounts that were already here and shop staff never need approval.',
        accounts: 'User list',
        trial: 'Trial approval', auto: 'Approve free trials automatically', on: 'On', off: 'Off',
        autoOn: 'When on: a shop that chose the free trial opens without your approval. While email verification is on, it opens once the email is verified; while users need approval, once the owner is approved.',
        autoOff: 'When off: each shop opens once you approve it.',
        paid: 'A premium application is always approved by you, after checking the money.', requests: 'Approve requests page',
        support: 'Support WhatsApp', number: 'WhatsApp number',
        numberHint: 'The WhatsApp icon on the website and in the shop opens a chat with this number. Leave it empty to hide the icon.',
        save: 'Save',
        remind: 'Reminder before a plan ends', remindCheck: 'Mail the shop owner before the plan ends',
        days: 'How many days before (1 to 14)', smsCheck: 'Send an SMS too (each one costs money)', smsOff: 'The SMS gateway is not on, so no SMS will go.',
        once: 'Sent once for each plan. If it does not go, send it again from the mail and SMS history.',
        lastRun: 'The server last checked:', never: 'It has never run. Nothing is sent until the cron job is set on the hosting.', saveRemind: 'Save reminder settings',
        summary: 'Account of the day', summaryCheck: 'Mail shop owners the account of the day at night',
        summaryNote: 'Goes after 10pm, only on days with a sale, money received or an expense. An owner can switch it off for their shop.',
        saveSummary: 'Save day account settings',
    },
};

type Reminder = { on: boolean; days: number; sms: boolean; smsReady: boolean; lastRun: string | null; saveUrl: string };
type Summary = { on: boolean; sms: boolean; lastRun: string | null; saveUrl: string };
type Props = { autoTrial: boolean; emailCheck: boolean; userApproval: boolean; number: string; saveUrl: string; requestsUrl: string; reminder: Reminder; summary: Summary };

export default function PlatformSettings({ autoTrial, emailCheck, userApproval, number, saveUrl, requestsUrl, reminder, summary }: Props) {
    const { locale, links, status } = usePage<SharedProps>().props;
    const copy = words[locale];
    const form = useForm({ auto_trial: autoTrial, email_check: emailCheck, user_approval: userApproval, number });

    const remindForm = useForm({ on: reminder.on, days: String(reminder.days), sms: reminder.sms });
    const summaryForm = useForm({ on: summary.on, sms: summary.sms });

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(saveUrl, { preserveScroll: true, onError: focusError });
    }

    function saveReminder(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        remindForm.put(reminder.saveUrl, { preserveScroll: true, onError: focusError });
    }

    function saveSummary(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        summaryForm.put(summary.saveUrl, { preserveScroll: true });
    }

    return (
        <ShopLayout title={copy.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <form onSubmit={save} className="max-w-3xl space-y-4" noValidate>
                <Card title={copy.email} actions={<StatusBadge tone={emailCheck ? 'success' : 'neutral'}>{emailCheck ? copy.on : copy.off}</StatusBadge>}>
                    <label htmlFor="email_check" className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="email_check" type="checkbox" role="switch" checked={form.data.email_check} onChange={(event) => form.setData('email_check', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.emailCheck}
                    </label>
                    <ul className="mt-2 space-y-1 text-muted">
                        <li>{copy.emailOn}</li>
                        <li>{copy.emailOff}</li>
                        <li>{copy.emailRisk}</li>
                    </ul>
                </Card>
                <Card title={copy.approval} actions={<StatusBadge tone={userApproval ? 'success' : 'neutral'}>{userApproval ? copy.on : copy.off}</StatusBadge>}>
                    <label htmlFor="user_approval" className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="user_approval" type="checkbox" role="switch" checked={form.data.user_approval} onChange={(event) => form.setData('user_approval', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.approvalCheck}
                    </label>
                    <ul className="mt-2 space-y-1 text-muted">
                        <li>{copy.approvalOn}</li>
                        <li>{copy.approvalOff}</li>
                    </ul>
                    <p className="mt-2"><Link href={links.platformCustomers} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline"><IconLabel icon="users">{copy.accounts}</IconLabel></Link></p>
                </Card>
                <Card title={copy.trial} actions={<StatusBadge tone={autoTrial ? 'success' : 'neutral'}>{autoTrial ? copy.on : copy.off}</StatusBadge>}>
                    <label htmlFor="auto_trial" className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="auto_trial" type="checkbox" role="switch" checked={form.data.auto_trial} onChange={(event) => form.setData('auto_trial', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.auto}
                    </label>
                    <ul className="mt-2 space-y-1 text-muted">
                        <li>{copy.autoOn}</li>
                        <li>{copy.autoOff}</li>
                        <li>{copy.paid}</li>
                    </ul>
                    <p className="mt-2"><Link href={requestsUrl} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline"><IconLabel icon="check">{copy.requests}</IconLabel></Link></p>
                </Card>
                <Card title={copy.support}>
                    <Field id="number" label={copy.number} hint={copy.numberHint} error={form.errors.number}>
                        <input id="number" name="number" type="tel" inputMode="numeric" autoComplete="off" maxLength={20} placeholder="01XXXXXXXXX" className={'max-w-xs ' + fieldControl} value={form.data.number}
                            {...fieldError('number', form.errors.number, 'number-hint')} onChange={(event) => form.setData('number', event.target.value)} />
                    </Field>
                </Card>
                <Button type="submit" variant="accent" disabled={form.processing}><IconLabel icon="check">{copy.save}</IconLabel></Button>
            </form>
            <form onSubmit={saveReminder} className="mt-6 max-w-3xl space-y-4" noValidate>
                <Card title={copy.remind} actions={<StatusBadge tone={reminder.on ? 'success' : 'neutral'}>{reminder.on ? copy.on : copy.off}</StatusBadge>}>
                    <label htmlFor="remind_on" className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="remind_on" type="checkbox" role="switch" checked={remindForm.data.on} onChange={(event) => remindForm.setData('on', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.remindCheck}
                    </label>
                    <div className="mt-2">
                        <Field id="days" label={copy.days} error={remindForm.errors.days}>
                            <input id="days" name="days" type="number" inputMode="numeric" min={1} max={14} className={'max-w-28 ' + fieldControl} value={remindForm.data.days}
                                {...fieldError('days', remindForm.errors.days)} onChange={(event) => remindForm.setData('days', event.target.value)} />
                        </Field>
                    </div>
                    <label htmlFor="remind_sms" className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="remind_sms" type="checkbox" role="switch" checked={remindForm.data.sms} onChange={(event) => remindForm.setData('sms', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.smsCheck}
                    </label>
                    {remindForm.data.sms && !reminder.smsReady && <p className="text-sm text-danger">{copy.smsOff}</p>}
                    <p className="mt-2 text-muted">{copy.once}</p>
                    <p className="mt-2">{reminder.lastRun === null ? <span className="text-danger">{copy.never}</span> : <>{copy.lastRun} {platformDate(reminder.lastRun, locale)}</>}</p>
                </Card>
                <Button type="submit" variant="accent" disabled={remindForm.processing}><IconLabel icon="check">{copy.saveRemind}</IconLabel></Button>
            </form>
            <form onSubmit={saveSummary} className="mt-6 max-w-3xl space-y-4" noValidate>
                <Card title={copy.summary} actions={<StatusBadge tone={summary.on ? 'success' : 'neutral'}>{summary.on ? copy.on : copy.off}</StatusBadge>}>
                    <label htmlFor="summary_on" className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="summary_on" type="checkbox" role="switch" checked={summaryForm.data.on} onChange={(event) => summaryForm.setData('on', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.summaryCheck}
                    </label>
                    <label htmlFor="summary_sms" className="mt-2 flex min-h-11 cursor-pointer items-center gap-3 font-bold">
                        <input id="summary_sms" type="checkbox" role="switch" checked={summaryForm.data.sms} onChange={(event) => summaryForm.setData('sms', event.target.checked)} className="size-5 shrink-0 accent-blue-700" />
                        {copy.smsCheck}
                    </label>
                    {summaryForm.data.sms && !reminder.smsReady && <p className="text-sm text-danger">{copy.smsOff}</p>}
                    <p className="mt-2 text-muted">{copy.summaryNote}</p>
                    <p className="mt-2">{summary.lastRun === null ? <span className="text-danger">{copy.never}</span> : <>{copy.lastRun} {platformDate(summary.lastRun, locale)}</>}</p>
                </Card>
                <Button type="submit" variant="accent" disabled={summaryForm.processing}><IconLabel icon="check">{copy.saveSummary}</IconLabel></Button>
            </form>
        </ShopLayout>
    );
}
