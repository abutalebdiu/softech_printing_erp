import { Link, useForm, usePage } from '@inertiajs/react';
import AccountLayout, { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import { PlanTerms, type ModuleNames, type Terms } from '../layouts/PlanTerms';
import { buttonClass, IconLabel, Notice } from '../layouts/ui';

type Subscription = { state: 'trial' | 'active' | 'grace' | 'expired'; ends_at: string; days_left: number; terms: Terms };
type Props = {
    shop: { name_bn: string; name_en: string | null };
    trialUrl: string;
    billingUrl: string;
    dataUrl: string;
    trialAvailable: boolean;
    subscription: Subscription | null;
    scheduled: { starts_at: string; ends_at: string; terms: Terms } | null;
    plans: Page<Terms>;
    moduleNames: ModuleNames;
};

const copy = {
    bn: {
        title: 'দোকানের প্ল্যান', trial: 'ট্রায়াল চলছে', active: 'প্ল্যান চালু আছে', grace: 'প্ল্যানের বাড়তি সময়', expired: 'প্ল্যানের মেয়াদ শেষ',
        ends: 'শেষ হবে', ended: 'শেষ হয়েছে', offers: 'বিনামূল্যের ট্রায়াল', start: 'ট্রায়াল শুরু করুন', days: 'দিন বিনামূল্যে',
        noPlans: 'এখন ট্রায়ালের জন্য কোনো প্ল্যান পাওয়া যাচ্ছে না।', next: 'এরপর চালু হবে', from: 'শুরু', until: 'শেষ', back: 'কাজের পাতায় ফিরুন', billing: 'প্ল্যান কিনুন বা নবায়ন করুন', data: 'দোকানের সব তথ্য Excel-এ ডাউনলোড',
        left: 'দিন বাকি', lapsed: 'মেয়াদ শেষ হওয়ায় কাজের অংশগুলো বন্ধ আছে। প্রিমিয়াম কিনলে আবার চালু হবে।',
    },
    en: {
        title: 'Shop plans', trial: 'Trial active', active: 'Plan active', grace: 'Plan in grace period', expired: 'Plan expired',
        ends: 'Ends', ended: 'Ended', offers: 'Free trials', start: 'Start free trial', days: 'days free',
        noPlans: 'There are no plans available for a trial.', next: 'Starts next', from: 'Starts', until: 'Ends', back: 'Back to workspace', billing: 'Buy or renew a plan', data: 'Download all shop data as Excel',
        left: 'days left', lapsed: 'The term has ended, so the working pages are closed. Buying premium opens them again.',
    },
};

export default function ShopSubscription({ shop, trialUrl, billingUrl, dataUrl, trialAvailable, subscription, scheduled, plans, moduleNames }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const form = useForm({ plan_code: '' });
    const formatter = new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' });
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    // Database timestamps are UTC without a zone marker.
    const date = (value: string) => formatter.format(new Date(value.replace(' ', 'T') + 'Z'));

    function start(code: string) {
        form.transform(() => ({ plan_code: code }));
        form.post(trialUrl);
    }

    return (
        <AccountLayout title={labels.title}>
            <p className="mb-4 font-medium text-slate-800">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>
            {subscription && (
                <section className="mb-5 rounded-lg border border-slate-200 p-4" aria-label={labels[subscription.state]}>
                    <p className="mb-2 font-semibold text-blue-950" role="status">{labels[subscription.state]}</p>
                    <PlanTerms plan={subscription.terms} locale={locale} moduleNames={moduleNames} />
                    <p className="mt-3 text-sm text-slate-700">{subscription.state === 'expired' ? labels.ended : labels.ends} {date(subscription.ends_at)}</p>
                    {subscription.state === 'expired'
                        ? <Notice tone="error" className="mt-3">{labels.lapsed}</Notice>
                        : <p className="mt-2 text-2xl font-bold">{numbers.format(subscription.days_left)} <span className="text-base font-semibold text-muted">{labels.left}</span></p>}
                </section>
            )}
            {scheduled && (
                <section className="mb-5 rounded-lg border-2 border-blue-300 p-4" aria-label={labels.next}>
                    <p className="mb-2 font-semibold text-blue-950">{labels.next}</p>
                    <PlanTerms plan={scheduled.terms} locale={locale} moduleNames={moduleNames} />
                    <p className="mt-3 text-sm text-slate-800">{labels.from} {date(scheduled.starts_at)} · {labels.until} {date(scheduled.ends_at)}</p>
                </section>
            )}
            <Link href={billingUrl} className={'mb-5 inline-flex items-center ' + buttonClass('accent')}><IconLabel icon="wallet">{labels.billing}</IconLabel></Link>
            {/* A plain link: the browser saves the file, also when the plan has run out. */}
            <p className="mb-5"><a href={dataUrl} className="inline-flex min-h-11 items-center font-semibold text-blue-800 hover:underline"><IconLabel icon="download">{labels.data}</IconLabel></a></p>
            {form.errors.plan_code && <p role="alert" className="mb-3 text-sm text-red-700">{form.errors.plan_code}</p>}
            {trialAvailable && (
                <section className="space-y-3" aria-label={labels.offers}>
                    {plans.data.length === 0 && <p className="text-slate-700">{labels.noPlans}</p>}
                    {plans.data.map((plan) => (
                        <article className="rounded-lg border border-slate-200 p-4" key={plan.code}>
                            <p className="mb-2 text-sm font-semibold text-blue-900">{numbers.format(plan.trial_days)} {labels.days}</p>
                            <PlanTerms plan={plan} locale={locale} moduleNames={moduleNames} />
                            <button type="button" disabled={form.processing} className={primaryButton + ' mt-4'} onClick={() => start(plan.code)}><IconLabel icon="play">{labels.start}</IconLabel></button>
                        </article>
                    ))}
                    <Pagination page={plans} locale={locale} />
                </section>
            )}
        </AccountLayout>
    );
}
