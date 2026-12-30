import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import AccountLayout, { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import type { Instructions } from '../layouts/PaymentInstructions';
import {
    applicationCopy, emptyPayment, emptyShop, FormSection, PaymentFields, PlanChoice, ShopFields, startingPlan,
    type ApplicationData, type BusinessType, type Offer,
} from '../layouts/ShopApplicationFields';
import { shopStatusCopy, shopStatusStyle, type ShopStatus } from '../layouts/shopStatus';
import { buttonClass, IconLabel, StatusBadge } from '../layouts/ui';

type ShopName = { name_bn: string; name_en: string | null };

type Registration = ShopName & {
    status: ShopStatus;
    branch_bn: string | null;
    branch_en: string | null;
};

type Answer = 'pending' | 'paid' | 'approved' | 'rejected';

type Asked = { plan: (ShopName & { kind: 'trial' | 'paid'; state: Answer }) | null };

type PageProps =
    | { shop: Registration; asked?: Asked }
    | { shop: null; businessTypes: BusinessType[]; pendingShops: (ShopName & { url: string })[]; offers: Offer[]; instructions: Instructions | null; plan: string | null };

const copy = {
    bn: {
        title: 'দোকান নিবন্ধন', submit: 'নিবন্ধন জমা দিন', back: 'কাজের পাতায় ফিরুন', recent: 'সাম্প্রতিক অপেক্ষমাণ আবেদন',
        next: 'যাচাই শেষ হলে কাজের পাতায় এই দোকানের শাখা দেখা যাবে।', blocked: 'এই দোকানে এখন কাজ করা যাবে না। প্ল্যাটফর্ম কর্তৃপক্ষের সাথে যোগাযোগ করুন।',
        asked: 'আপনি যা চেয়েছেন', trial: 'ফ্রি ট্রায়াল',
        answers: { pending: 'অনুমোদনের অপেক্ষায়', paid: 'অনুমোদিত', approved: 'অনুমোদিত', rejected: 'বাতিল' },
    },
    en: {
        title: 'Shop registration', submit: 'Submit registration', back: 'Back to workspace', recent: 'Recent pending registrations',
        next: 'Your branch will appear in the workspace once the shop is verified.', blocked: 'You cannot work in this shop now. Contact the platform team.',
        asked: 'What you asked for', trial: 'Free trial',
        answers: { pending: 'Waiting for approval', paid: 'Approved', approved: 'Approved', rejected: 'Turned down' },
    },
};

const tone = { pending: 'warning', paid: 'success', approved: 'success', rejected: 'danger' } as const;

export default function ShopRegistration(props: PageProps) {
    const { locale, links } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const offers = props.shop ? [] : props.offers;
    const form = useForm<ApplicationData>({
        ...emptyShop, ...emptyPayment, plan_code: startingPlan(offers, props.shop ? null : props.plan),
    });
    const errors = form.errors as Partial<Record<string, string>>;

    function shopName(shop: ShopName) {
        return locale === 'en' ? shop.name_en ?? shop.name_bn : shop.name_bn;
    }

    function change(values: Partial<ApplicationData>) {
        form.setData((data) => ({ ...data, ...values }));
    }

    if (props.shop) {
        const { shop, asked } = props;
        const branch = locale === 'en' ? shop.branch_en ?? shop.branch_bn : shop.branch_bn;

        return (
            <AccountLayout title={shopName(shop)}>
                <p role="status" className={'inline-block rounded-lg px-3 py-2 font-semibold ' + shopStatusStyle[shop.status]}>
                    {shopStatusCopy[locale][shop.status]}
                </p>
                {branch && <p className="mt-4 font-medium text-slate-800">{branch}</p>}
                {asked?.plan && (
                    <section className="mt-4">
                        <h2 className="font-bold">{labels.asked}</h2>
                        <p className="mt-2 flex flex-wrap items-center justify-between gap-2 border-y border-line py-2">
                            <span>{asked.plan.kind === 'trial' ? labels.trial : shopName(asked.plan)}</span>
                            <StatusBadge tone={tone[asked.plan.state]}>{labels.answers[asked.plan.state]}</StatusBadge>
                        </p>
                    </section>
                )}
                {shop.status === 'pending' && <p className="mt-3 text-slate-700">{labels.next}</p>}
                {(shop.status === 'suspended' || shop.status === 'archived') && <p className="mt-3 text-slate-700">{labels.blocked}</p>}
                <Link href={links.dashboard} className={`${primaryButton} mt-6 inline-flex items-center`}><IconLabel icon="back">{labels.back}</IconLabel></Link>
            </AccountLayout>
        );
    }

    const { businessTypes, pendingShops, instructions } = props;
    const words = applicationCopy[locale];
    const chosen = offers.find((offer) => offer.code === form.data.plan_code);
    const total = chosen?.kind === 'paid' ? chosen.price : '';

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.transform((data) => ({ ...data, expected_amount: total }));
        form.post(links.shopRegistration, { preserveScroll: 'errors' });
    }

    return (
        <AccountLayout title={labels.title} size="medium">
            <form onSubmit={submit} className="space-y-5">
                <FormSection title={words.shop}>
                    <ShopFields locale={locale} data={form.data} errors={errors} types={businessTypes} change={change} />
                </FormSection>
                {offers.length > 0 && (
                    <FormSection title={words.plan}>
                        <PlanChoice locale={locale} offers={offers} chosen={form.data.plan_code} error={errors.plan_code} change={(plan_code) => change({ plan_code })} />
                    </FormSection>
                )}
                {chosen?.kind === 'paid' && (
                    <FormSection title={words.payment}>
                        <PaymentFields locale={locale} data={form.data} errors={errors} total={total} instructions={instructions} change={change} />
                    </FormSection>
                )}
                <button type="submit" disabled={form.processing} className={`${buttonClass('accent')} w-full`}><IconLabel icon="send">{labels.submit}</IconLabel></button>
            </form>
            {pendingShops.length > 0 && (
                <section className="mt-6 border-t border-slate-200 pt-4">
                    <h2 className="font-semibold">{labels.recent}</h2>
                    <ul>
                        {pendingShops.map((shop) => (
                            <li key={shop.url}>
                                <Link href={shop.url} className="inline-flex min-h-11 items-center text-blue-800 hover:underline"><IconLabel icon="store">{shopName(shop)}</IconLabel></Link>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </AccountLayout>
    );
}
