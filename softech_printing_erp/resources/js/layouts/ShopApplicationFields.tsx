/*
 * The parts of the form a person fills to open a shop: the shop, the package and the payment. The registration page
 * and the page for another shop are both built from these.
 */
import { useState, type ReactNode } from 'react';
import { linkName } from './linkName';
import { walletNames, type Wallet } from './BillingDetails';
import { taka } from './jobs';
import PaymentInstructions, { type Instructions } from './PaymentInstructions';
import { Field, fieldControl } from './ui';

type Locale = 'bn' | 'en';

export type Offer = { code: string; name_bn: string; name_en: string; price: string; term_days: number; trial_days: number; kind: 'trial' | 'paid'; full: boolean };

export type BusinessType = 'studio' | 'computer_shop' | 'photocopy_shop' | 'printing_press';

export type ShopData = { name_bn: string; name_en: string; slug: string; business_type: string; branch_name_bn: string; branch_name_en: string };
export type PaymentData = { wallet: string; sender_number: string; transaction_ref: string };
export type ApplicationData = ShopData & PaymentData & { plan_code: string };

type Errors = Partial<Record<string, string>>;

export const emptyShop: ShopData = { name_bn: '', name_en: '', slug: '', business_type: '', branch_name_bn: 'প্রধান শাখা', branch_name_en: '' };
export const emptyPayment: PaymentData = { wallet: '', sender_number: '', transaction_ref: '' };

/** The package a form starts on: the one the pricing page's button asked for, or else the free trial. */
export function startingPlan(offers: Offer[], asked: string | null): string {
    return (offers.find((offer) => offer.code === asked) ?? offers.find((offer) => offer.kind === 'trial') ?? offers[0])?.code ?? '';
}

export const applicationCopy = {
    bn: {
        shop: 'দোকানের তথ্য', name: 'দোকানের বাংলা নাম', nameEn: 'দোকানের ইংরেজি নাম (ঐচ্ছিক)',
        slug: 'দোকানের লিংকের নাম', slugHelp: 'ইংরেজি নাম লিখলে নিজে থেকে বসবে। বদলাতে চাইলে ইংরেজি অক্ষর ও সংখ্যা দিন, যেমন studio-01',
        type: 'দোকানের ধরন', chooseType: 'দোকানের ধরন বাছুন', branch: 'প্রথম শাখার বাংলা নাম', branchEn: 'শাখার ইংরেজি নাম (ঐচ্ছিক)',
        types: { studio: 'ডিজিটাল স্টুডিও', computer_shop: 'কম্পিউটারের দোকান', photocopy_shop: 'ফটোকপির দোকান', printing_press: 'প্রিন্টিং প্রেস' },
        plan: 'প্যাকেজ বাছুন', free: 'ফ্রি', days: 'দিন', allFeatures: 'সব সুবিধা আছে', trialNote: 'দিন পর নিজে থেকে বন্ধ হয়ে যাবে। দোকান চালু হওয়ার দিন থেকে গোনা শুরু।',
        paidNote: 'টাকা মিলিয়ে অনুমোদন দিলে চালু হবে।',
        payment: 'পেমেন্ট', total: 'মোট পাঠাতে হবে', wallet: 'কোন অ্যাপে পাঠিয়েছেন', chooseWallet: 'অ্যাপ বাছুন', sender: 'যে নম্বর থেকে পাঠিয়েছেন', senderHint: 'যেমন 01XXXXXXXXX',
        trx: 'ট্রানজেকশন নম্বর (TrxID)', trxHint: 'টাকা পাঠানোর পর অ্যাপে বা SMS-এ যে TrxID পেয়েছেন সেটি লিখুন।',
    },
    en: {
        shop: 'Your shop', name: 'Shop name in Bangla', nameEn: 'Shop name in English (optional)',
        slug: 'Shop link name', slugHelp: 'Filled in from the English name. To change it, use English letters and numbers, for example studio-01.',
        type: 'Business type', chooseType: 'Choose a business type', branch: 'First branch name in Bangla', branchEn: 'Branch name in English (optional)',
        types: { studio: 'Digital studio', computer_shop: 'Computer shop', photocopy_shop: 'Photocopy shop', printing_press: 'Printing press' },
        plan: 'Choose a package', free: 'Free', days: 'days', allFeatures: 'Everything is included', trialNote: 'days, then it switches off by itself. Counted from the day the shop opens.',
        paidNote: 'Starts once the money is checked and approved.',
        payment: 'Payment', total: 'Total to send', wallet: 'App you paid with', chooseWallet: 'Choose an app', sender: 'Number you sent from', senderHint: 'For example 01XXXXXXXXX',
        trx: 'Transaction number (TrxID)', trxHint: 'After sending the money, enter the TrxID shown in the app or the SMS.',
    },
};

/** A titled part of a long form. */
export function FormSection({ title, children }: { title: string; children: ReactNode }) {
    return (
        <fieldset className="min-w-0 space-y-4 border-t-2 border-dashed border-line pt-4">
            <legend className="float-left mb-1 w-full font-heading text-xl font-bold text-ink">{title}</legend>
            <div className="clear-left space-y-4">{children}</div>
        </fieldset>
    );
}

function TextField({ id, label, hint, error, value, onChange, required = true, maxLength }: {
    id: string; label: string; hint?: string; error?: string; value: string; onChange: (value: string) => void; required?: boolean; maxLength: number;
}) {
    return (
        <Field id={id} label={label} hint={hint} error={error}>
            <input id={id} name={id} className={'block ' + fieldControl} required={required} maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)}
                aria-invalid={!!error} aria-describedby={[hint ? id + '-hint' : null, error ? id + '-error' : null].filter(Boolean).join(' ') || undefined} />
        </Field>
    );
}

const pair = 'grid items-start gap-4 sm:grid-cols-2';

export function ShopFields({ locale, data, errors, types, change }: {
    locale: Locale; data: ShopData; errors: Errors; types: BusinessType[]; change: (values: Partial<ShopData>) => void;
}) {
    const labels = applicationCopy[locale];
    // The link name follows the English name until the person writes one of their own.
    const [ownLink, setOwnLink] = useState(false);

    return (
        <>
            <div className={pair}>
                <TextField id="name_bn" label={labels.name} error={errors.name_bn} maxLength={160} value={data.name_bn} onChange={(name_bn) => change({ name_bn })} />
                <TextField id="name_en" label={labels.nameEn} error={errors.name_en} maxLength={160} required={false} value={data.name_en}
                    onChange={(name_en) => change(ownLink ? { name_en } : { name_en, slug: linkName(name_en) })} />
            </div>
            <TextField id="slug" label={labels.slug} hint={labels.slugHelp} error={errors.slug} maxLength={100} value={data.slug}
                onChange={(slug) => { setOwnLink(slug !== ''); change({ slug }); }} />
            <Field id="business_type" label={labels.type} error={errors.business_type}>
                <select id="business_type" name="business_type" required value={data.business_type} className={'block ' + fieldControl}
                    onChange={(event) => change({ business_type: event.target.value })} aria-invalid={!!errors.business_type} aria-describedby={errors.business_type ? 'business_type-error' : undefined}>
                    <option value="" disabled>{labels.chooseType}</option>
                    {types.map((type) => <option value={type} key={type}>{labels.types[type]}</option>)}
                </select>
            </Field>
            <div className={pair}>
                <TextField id="branch_name_bn" label={labels.branch} error={errors.branch_name_bn} maxLength={120} value={data.branch_name_bn} onChange={(branch_name_bn) => change({ branch_name_bn })} />
                <TextField id="branch_name_en" label={labels.branchEn} error={errors.branch_name_en} maxLength={120} required={false} value={data.branch_name_en} onChange={(branch_name_en) => change({ branch_name_en })} />
            </div>
        </>
    );
}

const choiceCard = 'flex cursor-pointer items-start gap-3 rounded-card border-2 p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-700 ';

/** The packages as cards, one of which is always chosen. */
export function PlanChoice({ locale, offers, chosen, error, change }: { locale: Locale; offers: Offer[]; chosen: string; error?: string; change: (code: string) => void }) {
    const labels = applicationCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    return (
        <div role="radiogroup" aria-label={labels.plan}>
            <div className={pair}>
                {offers.map((offer) => (
                    <label key={offer.code} className={choiceCard + (offer.code === chosen ? 'border-blue-700 bg-blue-50' : 'border-line bg-white hover:border-blue-700')}>
                        <input type="radio" name="plan_code" value={offer.code} checked={offer.code === chosen} onChange={() => change(offer.code)} className="mt-1.5 size-5 shrink-0 accent-blue-700" />
                        <span className="min-w-0">
                            <span className="block font-heading text-lg font-bold break-words">{locale === 'bn' ? offer.name_bn : offer.name_en}</span>
                            <span className="block"><span className="font-heading text-3xl font-bold">{offer.kind === 'trial' ? labels.free : taka(offer.price, locale)}</span>
                                <span className="text-muted"> / {numbers.format(offer.kind === 'trial' ? offer.trial_days : offer.term_days)} {labels.days}</span></span>
                            {offer.full && <span className="mt-1 block font-semibold text-success">{labels.allFeatures}</span>}
                            <span className="block text-sm text-muted">{offer.kind === 'trial' ? numbers.format(offer.trial_days) + ' ' + labels.trialNote : labels.paidNote}</span>
                        </span>
                    </label>
                ))}
            </div>
            {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
        </div>
    );
}

/** The one payment: how much, where to send it, and what proves it was sent. */
export function PaymentFields({ locale, data, errors, total, instructions, change }: {
    locale: Locale; data: PaymentData; errors: Errors; total: string; instructions: Instructions | null; change: (values: Partial<PaymentData>) => void;
}) {
    const labels = applicationCopy[locale];

    return (
        <>
            <p className="rounded-card border-2 border-blue-700 bg-white p-4" aria-live="polite">
                <span className="block text-muted">{labels.total}</span>
                <span className="font-heading text-3xl font-bold tabular-nums">{total === '' ? '—' : taka(total, locale)}</span>
            </p>
            {errors.expected_amount && <p className="text-sm text-danger" role="alert">{errors.expected_amount}</p>}
            <PaymentInstructions instructions={instructions} locale={locale} />
            <div className={pair}>
                <Field id="wallet" label={labels.wallet} error={errors.wallet}>
                    <select id="wallet" name="wallet" required value={data.wallet} className={'block ' + fieldControl} onChange={(event) => change({ wallet: event.target.value })}
                        aria-invalid={!!errors.wallet} aria-describedby={errors.wallet ? 'wallet-error' : undefined}>
                        <option value="" disabled>{labels.chooseWallet}</option>
                        {(Object.keys(walletNames) as Wallet[]).map((key) => <option key={key} value={key}>{walletNames[key][locale]}</option>)}
                    </select>
                </Field>
                <Field id="sender_number" label={labels.sender} hint={labels.senderHint} error={errors.sender_number}>
                    <input id="sender_number" name="sender_number" type="tel" dir="ltr" inputMode="numeric" autoComplete="tel" required maxLength={20} value={data.sender_number} className={'block ' + fieldControl}
                        onChange={(event) => change({ sender_number: event.target.value })} aria-invalid={!!errors.sender_number}
                        aria-describedby={errors.sender_number ? 'sender_number-hint sender_number-error' : 'sender_number-hint'} />
                </Field>
            </div>
            <TextField id="transaction_ref" label={labels.trx} hint={labels.trxHint} error={errors.transaction_ref} maxLength={120} value={data.transaction_ref} onChange={(transaction_ref) => change({ transaction_ref })} />
        </>
    );
}
