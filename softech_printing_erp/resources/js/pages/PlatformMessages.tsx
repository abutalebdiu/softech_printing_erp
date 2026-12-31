import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { ConfirmPost } from '../layouts/ConfirmHost';
import DataTable, { ListTools, type Column } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import PlatformLayout from '../layouts/PlatformLayout';
import { platformDate } from '../layouts/shopStatus';
import { listHref, tableCopy, type ListQuery } from '../layouts/table';
import { buttonClass, chipLink, EmptyState, IconLabel, Notice, StatusBadge } from '../layouts/ui';

type Channel = 'mail' | 'sms';
type Kind = 'verify' | 'password_reset' | 'staff_invitation' | 'test' | 'password_code' | 'shop_approved' | 'plan_reminder';
type Message = {
    id: number; channel: Channel; kind: Kind; recipient: string; name: string | null; sent: boolean; error: string | null;
    created_at: string; resendUrl: string | null;
};

const copy = {
    bn: {
        title: 'মেইল ও SMS হিস্ট্রি', search: 'নাম, ইমেইল বা মোবাইল নম্বর দিয়ে খুঁজুন', hint: 'যেমন: 01712 বা rahim@', empty: 'এখনও কোনো মেইল বা SMS নেই।',
        note: '“গেছে” মানে মেইল সার্ভার বা SMS গেটওয়ে গ্রহণ করেছে। ইনবক্সে পৌঁছাল কিনা এখান থেকে জানা যায় না। আবার পাঠালে নতুন লিংক বা কোড যায়।',
        settings: 'ইমেইল ও SMS সেটিং', what: 'মাধ্যম', how: 'ফলাফল', all: 'সব', mail: 'মেইল', sms: 'SMS', sent: 'গেছে', failed: 'যায়নি',
        time: 'সময়', to: 'প্রাপক', kind: 'ধরন', result: 'অবস্থা', actions: 'কাজ', resend: 'আবার পাঠান',
        askMail: ':to ঠিকানায় আবার মেইল পাঠাবেন?', askSms: ':to নম্বরে আবার SMS পাঠাবেন? টাকা কাটবে।',
        kinds: {
            verify: 'ইমেইল যাচাই', password_reset: 'পাসওয়ার্ড রিসেট', staff_invitation: 'স্টাফ আমন্ত্রণ', test: 'পরীক্ষা',
            password_code: 'পাসওয়ার্ডের কোড', shop_approved: 'দোকান অনুমোদন', plan_reminder: 'প্ল্যান শেষের আগাম খবর', day_summary: 'দিনশেষের হিসাব',
        },
    },
    en: {
        title: 'Mail and SMS history', search: 'Search by name, email or mobile number', hint: 'e.g. 01712 or rahim@', empty: 'No mail or SMS yet.',
        note: '“Sent” means the mail server or SMS gateway accepted it. Whether it reached the inbox cannot be known here. Sending again makes a new link or code.',
        settings: 'Email and SMS settings', what: 'Channel', how: 'Result', all: 'All', mail: 'Mail', sms: 'SMS', sent: 'Sent', failed: 'Not sent',
        time: 'Time', to: 'To', kind: 'Kind', result: 'State', actions: 'Actions', resend: 'Send again',
        askMail: 'Send the mail to :to again?', askSms: 'Send the SMS to :to again? It costs money.',
        kinds: {
            verify: 'Email verification', password_reset: 'Password reset', staff_invitation: 'Staff invitation', test: 'Test',
            password_code: 'Password code', shop_approved: 'Shop approved', plan_reminder: 'Plan ending soon', day_summary: 'Day’s account',
        },
    },
};

export default function PlatformMessages({ messages, query, filters, settingsUrl }: {
    messages: Page<Message>; query: ListQuery; filters: { channel: Channel | null; result: 'sent' | 'failed' | null }; settingsUrl: string;
}) {
    const { url, props: { locale, status, errors } } = usePage<SharedProps>();
    const labels = copy[locale];

    const columns: Column<Message>[] = [
        {
            id: 'to', header: labels.to, cell: (row) => (
                <span className="wrap-anywhere md:inline-block md:min-w-64"><bdi className="font-semibold">{row.recipient}</bdi>{row.name && <><br />{row.name}</>}</span>
            ),
        },
        { id: 'kind', header: labels.kind, cell: (row) => (row.channel === 'mail' ? labels.mail : labels.sms) + ' · ' + labels.kinds[row.kind] },
        {
            id: 'result', header: labels.result, cell: (row) => (
                <span className="wrap-anywhere">
                    <StatusBadge tone={row.sent ? 'success' : 'danger'}>{row.sent ? labels.sent : labels.failed}</StatusBadge>
                    {row.error && <><br /><span className="text-sm text-danger">{row.error}</span></>}
                </span>
            ),
        },
        { id: 'time', header: labels.time, cell: (row) => platformDate(row.created_at, locale) },
        {
            id: 'actions', header: labels.actions, cell: (row) => (row.resendUrl === null ? '—' : (
                <ConfirmPost href={row.resendUrl} danger={false} preserveScroll className={buttonClass(row.sent ? 'secondary' : 'accent') + ' whitespace-nowrap'}
                    message={(row.channel === 'mail' ? labels.askMail : labels.askSms).replace(':to', row.recipient)}>
                    <IconLabel icon="send">{labels.resend}</IconLabel>
                </ConfirmPost>
            )),
        },
    ];
    const groups = [
        { key: 'channel', name: labels.what, chosen: filters.channel, choices: [[null, labels.all], ['mail', labels.mail], ['sms', labels.sms]] },
        { key: 'result', name: labels.how, chosen: filters.result, choices: [[null, labels.all], ['sent', labels.sent], ['failed', labels.failed]] },
    ] as const;

    return (
        <PlatformLayout title={labels.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {errors?.message && <Notice tone="error" spaced>{errors.message}</Notice>}
            <p className="text-muted">{labels.note}</p>
            <p><Link href={settingsUrl} className={textLink}><IconLabel icon="sliders">{labels.settings}</IconLabel></Link></p>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
                {groups.map((group) => (
                    <nav key={group.key} aria-label={group.name} className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{group.name}</span>
                        {group.choices.map(([value, label]) => (
                            <Link key={value ?? 'all'} href={listHref(url, { [group.key]: value })} aria-current={value === group.chosen ? 'page' : undefined} className={chipLink}>{label}</Link>
                        ))}
                    </nav>
                ))}
            </div>
            <ListTools label={labels.search} hint={labels.hint} query={query} total={messages.total ?? messages.data.length} />
            {messages.data.length === 0
                ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : labels.empty} />
                : <DataTable caption={labels.title} columns={columns} rows={messages.data} rowKey={(row) => row.id} />}
            <Pagination page={messages} locale={locale} />
        </PlatformLayout>
    );
}
