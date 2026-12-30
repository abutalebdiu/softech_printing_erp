import { Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { taka } from '../layouts/jobs';
import PlatformLayout from '../layouts/PlatformLayout';
import { buttonClass, StatusBadge, IconLabel } from '../layouts/ui';
import { platformDate, shopEventCopy, shopStatusCopy, type ShopEvent, type ShopStatus } from '../layouts/shopStatus';

type Props = {
    requests: number | null;
    shops: { statuses: Record<ShopStatus, number>; registeredRecently: number } | null;
    support: { waiting: number; urgent: number; answered: number } | null;
    events: { id: number; event: ShopEvent; at: string; slug: string; name_bn: string; name_en: string | null }[] | null;
    subscriptions: { activePlans: number; onTrial: number; paid: number; endingSoon: number } | null;
    billing: { pending: number; collectedThisMonth: string } | null;
};

const copy = {
    bn: {
        title: 'ড্যাশবোর্ড', shops: 'দোকান', recent: 'গত ৩০ দিনে নিবন্ধন', plans: 'প্ল্যান ও সাবস্ক্রিপশন', activePlans: 'চালু প্ল্যান',
        onTrial: 'ট্রায়ালে থাকা দোকান', paid: 'পেইড প্ল্যানের দোকান', endingSoon: '৭ দিনের মধ্যে মেয়াদ শেষ', billing: 'পেমেন্ট', support: 'সহায়তা', waiting: 'উত্তরের অপেক্ষায় অনুরোধ', urgent: 'তার মধ্যে জরুরি', answered: 'উত্তর দেওয়া, শোনার অপেক্ষায়',
        pending: 'যাচাই বাকি পেমেন্ট', collected: 'এই মাসে আদায়', events: 'দোকানের সাম্প্রতিক ঘটনা', none: 'এখনো কোনো ঘটনা নেই।',
        today: 'আজ কী করতে হবে', asked: 'অনুমোদনের অপেক্ষায় আবেদন', newShops: 'যাচাইয়ের অপেক্ষায় দোকান', review: 'যাচাই করুন', openList: 'দোকান দেখুন', answer: 'উত্তর দিন', done: 'বাকি নেই', urgentNote: 'এর মধ্যে জরুরি',
    },
    en: {
        title: 'Dashboard', shops: 'Shops', recent: 'Registered in the last 30 days', plans: 'Plans and subscriptions', activePlans: 'Published plans',
        onTrial: 'Shops on trial', paid: 'Shops on a paid plan', endingSoon: 'Ending within 7 days', billing: 'Payments', support: 'Support', waiting: 'Requests waiting for an answer', urgent: 'Of these, urgent', answered: 'Answered, waiting for the shop',
        pending: 'Payments to review', collected: 'Collected this month', events: 'Recent shop activity', none: 'No activity yet.',
        today: "Today's work", asked: 'Requests waiting for approval', newShops: 'Shops waiting for verification', review: 'Review', openList: 'See shops', answer: 'Answer', done: 'Nothing waiting', urgentNote: 'Of these, urgent',
    },
};

type Task = { key: string; count: number; label: string; note?: string; action?: { label: string; href: string; data?: Record<string, string> } };

/** A ruled table of names and figures. A name that leads somewhere is the link. */
function Ledger({ title, rows }: { title: string; rows: { label: string; value: ReactNode; href?: string; data?: Record<string, string> }[] }) {
    return (
        <section className="rounded-card border border-line bg-white">
            <h2 className="border-b-2 border-dashed border-line px-4 py-2.5 font-bold">{title}</h2>
            <table className="w-full text-left">
                <tbody className="divide-y divide-line">
                    {rows.map((row) => (
                        <tr key={row.label}>
                            <th scope="row" className="px-4 py-1 font-normal">
                                {row.href ? <Link href={row.href} data={row.data} className={textLink}>{row.label}</Link>
                                    : <span className="inline-flex min-h-11 items-center">{row.label}</span>}
                            </th>
                            <td className="px-4 py-1 text-right text-lg font-bold tabular-nums">{row.value}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    );
}

export default function PlatformDashboard({ requests, shops, support, events, subscriptions, billing }: Props) {
    const { locale, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    // Only the work this person may do is listed; the figures are the ones the page already carries.
    const tasks: Task[] = [
        ...(requests !== null ? [{ key: 'requests', count: requests, label: labels.asked, action: { label: labels.review, href: links.platformRequests } }] : []),
        ...(billing ? [{ key: 'billing', count: billing.pending, label: labels.pending, action: { label: labels.review, href: links.platformBilling } }] : []),
        ...(shops ? [{ key: 'shops', count: shops.statuses.pending, label: labels.newShops, action: { label: labels.openList, href: links.platformShops, data: { status: 'pending' } } }] : []),
        ...(support ? [{
            key: 'support', count: support.waiting, label: labels.waiting, note: support.urgent > 0 ? labels.urgentNote + ' ' + number.format(support.urgent) : undefined,
            action: { label: labels.answer, href: links.platformSupport, data: { state: 'open' } },
        }] : []),
        ...(subscriptions ? [{ key: 'ending', count: subscriptions.endingSoon, label: labels.endingSoon }] : []),
    ];
    const first = tasks.find((task) => task.count > 0 && task.action)?.key;

    return (
        <PlatformLayout title={labels.title}>
            {tasks.length > 0 && (
                <section aria-labelledby="today" className="mb-6 overflow-hidden rounded-card border border-line bg-white shadow-lift">
                    <h2 id="today" className="border-b-2 border-dashed border-line px-4 py-3 text-xl font-bold sm:px-5">{labels.today}</h2>
                    <ul className="divide-y divide-line">
                        {tasks.map((task) => (
                            <li key={task.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                                <span className={'w-14 text-3xl font-bold tabular-nums ' + (task.count > 0 ? 'text-warning' : 'text-muted')}>{number.format(task.count)}</span>
                                <span className={'min-w-0 flex-1 basis-40 ' + (task.count > 0 ? 'font-semibold' : 'text-muted')}>
                                    {task.label}
                                    {task.note && <span className="block text-sm font-semibold text-danger">{task.note}</span>}
                                </span>
                                {task.count === 0 ? <StatusBadge tone="success">{labels.done}</StatusBadge>
                                    : task.action && <Link href={task.action.href} data={task.action.data}
                                        className={'inline-flex items-center justify-center ' + buttonClass(task.key === first ? 'accent' : 'secondary')}><IconLabel icon="forward">{task.action.label}</IconLabel></Link>}
                            </li>
                        ))}
                    </ul>
                </section>
            )}
            <div className="mb-6 grid items-start gap-4 md:grid-cols-2">
                {shops && <Ledger title={labels.shops} rows={[
                    ...(Object.keys(shops.statuses) as ShopStatus[]).map((status) => ({ label: shopStatusCopy[locale][status], value: number.format(shops.statuses[status]), href: links.platformShops, data: { status } })),
                    { label: labels.recent, value: number.format(shops.registeredRecently) },
                ]} />}
                <div className="grid gap-4">
                    {subscriptions && <Ledger title={labels.plans} rows={[
                        { label: labels.activePlans, value: number.format(subscriptions.activePlans), href: links.platformPlans },
                        { label: labels.onTrial, value: number.format(subscriptions.onTrial) },
                        { label: labels.paid, value: number.format(subscriptions.paid) },
                    ]} />}
                    {billing && <Ledger title={labels.billing} rows={[{ label: labels.collected, value: <bdi>{taka(billing.collectedThisMonth, locale)}</bdi> }]} />}
                    {support && <Ledger title={labels.support} rows={[{ label: labels.answered, value: number.format(support.answered), href: links.platformSupport, data: { state: 'answered' } }]} />}
                </div>
            </div>
            {events && (
                <section className="rounded-card border border-line bg-white">
                    <h2 className="border-b-2 border-dashed border-line px-4 py-2.5 font-bold">{labels.events}</h2>
                    {events.length === 0 ? <p className="px-4 py-3 text-muted">{labels.none}</p> : (
                        <ul className="divide-y divide-line">
                            {events.map((entry) => (
                                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-1">
                                    <Link href={links.platformShops + '/' + entry.slug} className={textLink + ' wrap-anywhere'}>
                                        {locale === 'en' ? entry.name_en ?? entry.name_bn : entry.name_bn}
                                    </Link>
                                    <span className="text-sm text-muted">{shopEventCopy[locale][entry.event]} · {platformDate(entry.at, locale)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}
        </PlatformLayout>
    );
}
