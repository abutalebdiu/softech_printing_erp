import { Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { taka } from '../layouts/jobs';
import PlatformLayout from '../layouts/PlatformLayout';
import { platformDate, shopEventCopy, shopStatusCopy, type ShopEvent, type ShopStatus } from '../layouts/shopStatus';

type Props = {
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
    },
    en: {
        title: 'Dashboard', shops: 'Shops', recent: 'Registered in the last 30 days', plans: 'Plans and subscriptions', activePlans: 'Published plans',
        onTrial: 'Shops on trial', paid: 'Shops on a paid plan', endingSoon: 'Ending within 7 days', billing: 'Payments', support: 'Support', waiting: 'Requests waiting for an answer', urgent: 'Of these, urgent', answered: 'Answered, waiting for the shop',
        pending: 'Payments to review', collected: 'Collected this month', events: 'Recent shop activity', none: 'No activity yet.',
    },
};

function Stat({ label, value, href, data }: { label: string; value: ReactNode; href?: string; data?: Record<string, string> }) {
    const body = (
        <>
            <span className="block text-sm text-slate-700">{label}</span>
            <span className="wrap-anywhere mt-1 block text-2xl font-bold text-slate-950">{value}</span>
        </>
    );
    const style = 'block rounded-xl border border-slate-200 bg-white p-4';

    return href ? <Link href={href} data={data} className={style + ' hover:border-blue-700'}>{body}</Link> : <div className={style}>{body}</div>;
}

export default function PlatformDashboard({ shops, support, events, subscriptions, billing }: Props) {
    const { locale, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    return (
        <PlatformLayout title={labels.title}>
            {shops && (
                <section className="mb-6">
                    <h2 className="mb-2 font-semibold text-slate-950">{labels.shops}</h2>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                        {(Object.keys(shops.statuses) as ShopStatus[]).map((status) => (
                            <Stat key={status} label={shopStatusCopy[locale][status]} value={number.format(shops.statuses[status])} href={links.platformShops} data={{ status }} />
                        ))}
                        <Stat label={labels.recent} value={number.format(shops.registeredRecently)} />
                    </div>
                </section>
            )}
            {subscriptions && (
                <section className="mb-6">
                    <h2 className="mb-2 font-semibold text-slate-950">{labels.plans}</h2>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <Stat label={labels.activePlans} value={number.format(subscriptions.activePlans)} href={links.platformPlans} />
                        <Stat label={labels.onTrial} value={number.format(subscriptions.onTrial)} />
                        <Stat label={labels.paid} value={number.format(subscriptions.paid)} />
                        <Stat label={labels.endingSoon} value={number.format(subscriptions.endingSoon)} />
                    </div>
                </section>
            )}
            {billing && (
                <section className="mb-6">
                    <h2 className="mb-2 font-semibold text-slate-950">{labels.billing}</h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Stat label={labels.pending} value={number.format(billing.pending)} href={links.platformBilling} />
                        <Stat label={labels.collected} value={<bdi>{taka(billing.collectedThisMonth, locale)}</bdi>} />
                    </div>
                </section>
            )}
            {support && (
                <section className="mb-6">
                    <h2 className="mb-2 font-semibold text-slate-950">{labels.support}</h2>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        <Stat label={labels.waiting} value={number.format(support.waiting)} href={links.platformSupport} data={{ state: 'open' }} />
                        <Stat label={labels.urgent} value={number.format(support.urgent)} />
                        <Stat label={labels.answered} value={number.format(support.answered)} href={links.platformSupport} data={{ state: 'answered' }} />
                    </div>
                </section>
            )}
            {events && (
                <section className="rounded-xl border border-slate-200 bg-white px-5 py-4">
                    <h2 className="font-semibold text-slate-950">{labels.events}</h2>
                    {events.length === 0 ? <p className="mt-2 text-slate-700">{labels.none}</p> : (
                        <ul className="mt-2 divide-y divide-slate-200">
                            {events.map((entry) => (
                                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                                    <Link href={links.platformShops + '/' + entry.slug} className={textLink + ' wrap-anywhere'}>
                                        {locale === 'en' ? entry.name_en ?? entry.name_bn : entry.name_bn}
                                    </Link>
                                    <span className="text-sm text-slate-700">{shopEventCopy[locale][entry.event]} · {platformDate(entry.at, locale)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}
        </PlatformLayout>
    );
}
