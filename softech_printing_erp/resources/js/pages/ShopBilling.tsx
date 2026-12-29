import { Link, router, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import AccountLayout, { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { billingAmount, billingCopy, billingDate, billingInput, CouponLine, SenderLine, TermPeriod, walletNames, type Payment, type PaymentState, type TermDates, type Wallet } from '../layouts/BillingDetails';
import Pagination, { type Page } from '../layouts/Pagination';
import { PlanTerms, type ModuleNames, type Terms } from '../layouts/PlanTerms';
import { Notice, IconLabel } from '../layouts/ui';

type CouponCheck = { code: string; error: string | null; quotes: Record<string, { discount: string; payable: string } | null> };
type Instructions = { title: string; lang: string; blocks: { type: string; text: string }[] };

type Props = {
    shop: { name_bn: string; name_en: string | null };
    submitUrl: string;
    plansUrl: string;
    requestKey: string;
    pending: boolean;
    scheduled: (TermDates & { terms: Terms }) | null;
    plans: Page<Terms>;
    moduleNames: ModuleNames;
    history: Page<Payment & { state: PaymentState }>;
    coupon: CouponCheck | null;
    instructions: Instructions | null;
};

function PaymentInstructions({ instructions, locale, supportUrl }: { instructions: Instructions | null; locale: 'bn' | 'en'; supportUrl: string | null | undefined }) {
    const bn = locale === 'bn';

    return (
        <section aria-labelledby="pay-heading" className="mb-5 rounded-lg border border-blue-200 bg-blue-50 p-4">
            <h2 id="pay-heading" className="font-semibold text-blue-950">{instructions?.title ?? (bn ? 'টাকা কোথায় পাঠাবেন' : 'Where to send the money')}</h2>
            {instructions ? (
                <div lang={instructions.lang} className="mt-2 space-y-2">
                    {instructions.blocks.map((block, index) => block.type === 'heading'
                        ? <h3 key={index} className="font-semibold">{block.text}</h3>
                        : <p key={index} className="whitespace-pre-line break-words">{block.text}</p>)}
                </div>
            ) : (
                <div className="mt-2">
                    <p>{bn ? 'পেমেন্টের তথ্য এখনো প্রকাশ করা হয়নি। টাকা পাঠানোর আগে সহায়তায় জিজ্ঞেস করুন।' : 'The payment details are not published yet. Ask support before you send money.'}</p>
                    {supportUrl && <Link href={supportUrl} className={textLink}><IconLabel icon="help">{bn ? 'সহায়তা' : 'Support'}</IconLabel></Link>}
                </div>
            )}
        </section>
    );
}

const couponButton = 'min-h-11 rounded-lg border border-blue-700 px-4 py-2.5 font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60';

export default function ShopBilling({ shop, submitUrl, plansUrl, requestKey, pending, scheduled, plans, moduleNames, history, coupon, instructions }: Props) {
    const { locale, status, shopMenu } = usePage<SharedProps>().props;
    const copy = billingCopy[locale];
    const form = useForm({ plan_code: '', wallet: '', sender_number: '', reference: '', expected_amount: '', idempotency_key: requestKey, coupon_code: '' });
    const [couponText, setCouponText] = useState(coupon?.code ?? '');
    const [checking, setChecking] = useState(false);
    const plan = plans.data.find((candidate) => candidate.code === form.data.plan_code);
    const planError = form.errors.plan_code ?? form.errors.expected_amount;
    const referenceError = form.errors.reference ?? form.errors.idempotency_key;
    const typedCoupon = couponText.trim().toUpperCase();
    const applied = coupon && !coupon.error && coupon.code === typedCoupon ? coupon : null;
    const quote = applied && plan ? applied.quotes[plan.code] ?? null : null;
    const couponPending = typedCoupon !== '' && !applied && !coupon?.error;
    const couponError = form.errors.coupon_code ?? (coupon && coupon.code === typedCoupon ? coupon.error : null) ?? (applied && plan && !quote ? copy.notForPlan : null);
    useDraftConfirmation(form.isDirty && !form.processing, locale === 'bn' ? 'সেভ না করে বের হবেন?' : 'Leave without saving?');

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!plan) return;

        form.transform((values) => ({ ...values, expected_amount: quote ? quote.payable : plan.price, coupon_code: quote && applied ? applied.code : '' }));
        form.post(submitUrl, {
            preserveState: 'errors',
            onError: (errors) => document.getElementById(errors.plan_code || errors.expected_amount ? 'plan_code'
                : errors.wallet ? 'wallet' : errors.sender_number ? 'sender_number' : 'reference')?.focus(),
        });
    }

    function checkCoupon(code: string) {
        const address = new URL(window.location.href);
        if (code) address.searchParams.set('coupon', code);
        else address.searchParams.delete('coupon');
        router.get(address.pathname + address.search, {}, {
            only: ['coupon'], preserveState: true, preserveScroll: true, replace: true,
            onStart: () => setChecking(true), onFinish: () => setChecking(false),
        });
    }

    return (
        <AccountLayout title={copy.title} back={plansUrl} backLabel={copy.back}>
            <p className="mb-4 font-medium text-slate-800">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {pending && <p className="mb-4 rounded-lg bg-blue-50 p-3 text-blue-950">{copy.pendingNote}</p>}
            {scheduled && <section className="mb-5 rounded-lg border border-slate-200 p-4">
                <p className="mb-2 font-semibold text-blue-950">{copy.next}</p>
                <PlanTerms plan={scheduled.terms} locale={locale} moduleNames={moduleNames} />
                <TermPeriod dates={scheduled} locale={locale} />
            </section>}
            {!pending && !scheduled && (plans.data.length === 0 ? <p className="text-slate-700">{copy.noPlans}</p> : (
                <>
                    <PaymentInstructions instructions={instructions} locale={locale} supportUrl={shopMenu?.urls.support} />
                    <form onSubmit={submit} className="space-y-4">
                        <div>
                            <label className="block font-medium" htmlFor="plan_code">{copy.plan}</label>
                            <select id="plan_code" name="plan_code" className={billingInput} required value={form.data.plan_code}
                                aria-invalid={!!planError} aria-describedby={planError ? 'plan-error' : undefined}
                                onChange={(event) => form.setData('plan_code', event.target.value)}>
                                <option value="" disabled>{copy.choose}</option>
                                {plans.data.map((item) => <option key={item.code} value={item.code}>
                                    {locale === 'bn' ? item.name_bn : item.name_en} · {billingAmount(item.price, locale)}
                                </option>)}
                            </select>
                            {planError && <p id="plan-error" className="mt-1 text-sm text-red-700" role="alert">{planError}</p>}
                        </div>
                        {plan && <div className="rounded-lg border border-slate-200 p-3"><PlanTerms plan={plan} locale={locale} moduleNames={moduleNames} /></div>}
                        <div>
                            <label className="block font-medium" htmlFor="coupon_code">{copy.coupon}</label>
                            <div className="flex flex-wrap items-start gap-3">
                                <input id="coupon_code" name="coupon_code" dir="ltr" autoComplete="off" className={billingInput + ' w-full uppercase sm:w-64'} maxLength={40} value={couponText}
                                    aria-invalid={!!couponError} aria-describedby={couponError ? 'coupon-hint coupon-error' : 'coupon-hint'}
                                    onChange={(event) => setCouponText(event.target.value)}
                                    onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (typedCoupon) checkCoupon(typedCoupon); } }} />
                                <button type="button" className={couponButton} disabled={!typedCoupon || checking} onClick={() => checkCoupon(typedCoupon)}><IconLabel icon="check">{checking ? copy.applying : copy.apply}</IconLabel></button>
                                {(coupon || couponText) && <button type="button" className={textLink} onClick={() => { setCouponText(''); if (coupon) checkCoupon(''); }}><IconLabel icon="close">{copy.clearCoupon}</IconLabel></button>}
                            </div>
                            <p id="coupon-hint" className="mt-1 text-sm text-slate-600">{copy.couponHint}</p>
                            {couponError && <p id="coupon-error" className="mt-1 text-sm text-red-700" role="alert">{couponError}</p>}
                            {couponPending && <p className="mt-1 text-sm text-slate-700">{copy.applyFirst}</p>}
                            {quote && plan && <dl className="mt-2 space-y-1 rounded-lg bg-green-50 p-3 text-green-950" aria-live="polite">
                                <dt className="font-semibold">{copy.couponApplied} · {applied?.code}</dt>
                                <dd className="text-sm">{copy.listPrice} · {billingAmount(plan.price, locale)}</dd>
                                <dd className="text-sm">{copy.discount} · −{billingAmount(quote.discount, locale)}</dd>
                                <dd className="font-semibold">{copy.youPay} · {billingAmount(quote.payable, locale)}</dd>
                            </dl>}
                        </div>
                        <div>
                            <label className="block font-medium" htmlFor="wallet">{copy.wallet}</label>
                            <select id="wallet" name="wallet" className={billingInput} required value={form.data.wallet}
                                aria-invalid={!!form.errors.wallet} aria-describedby={form.errors.wallet ? 'wallet-error' : undefined}
                                onChange={(event) => form.setData('wallet', event.target.value)}>
                                <option value="" disabled>{copy.chooseWallet}</option>
                                {(Object.keys(walletNames) as Wallet[]).map((key) => <option key={key} value={key}>{walletNames[key][locale]}</option>)}
                            </select>
                            {form.errors.wallet && <p id="wallet-error" className="mt-1 text-sm text-red-700" role="alert">{form.errors.wallet}</p>}
                        </div>
                        <div>
                            <label className="block font-medium" htmlFor="sender_number">{copy.sender}</label>
                            <input id="sender_number" name="sender_number" type="tel" dir="ltr" inputMode="numeric" autoComplete="tel" className={billingInput} required maxLength={20} value={form.data.sender_number}
                                aria-invalid={!!form.errors.sender_number} aria-describedby={form.errors.sender_number ? 'sender-hint sender-error' : 'sender-hint'}
                                onChange={(event) => form.setData('sender_number', event.target.value)} />
                            <p id="sender-hint" className="mt-1 text-sm text-slate-600">{copy.senderHint}</p>
                            {form.errors.sender_number && <p id="sender-error" className="mt-1 text-sm text-red-700" role="alert">{form.errors.sender_number}</p>}
                        </div>
                        <div>
                            <label className="block font-medium" htmlFor="reference">{copy.reference}</label>
                            <input id="reference" name="reference" className={billingInput} required maxLength={120} value={form.data.reference}
                                aria-invalid={!!referenceError} aria-describedby={referenceError ? 'reference-hint reference-error' : 'reference-hint'}
                                onChange={(event) => form.setData('reference', event.target.value)} />
                            <p id="reference-hint" className="mt-1 text-sm text-slate-600">{copy.instruction}</p>
                            {referenceError && <p id="reference-error" className="mt-1 text-sm text-red-700" role="alert">{referenceError}</p>}
                        </div>
                        <button type="submit" className={primaryButton} disabled={!plan || form.processing || couponPending || (!!applied && !quote)}><IconLabel icon="send">{copy.submit}</IconLabel></button>
                    </form>
                    <Pagination page={plans} locale={locale} />
                </>
            ))}
            {history.data.length > 0 && <section className="mt-6">
                <h2 className="mb-2 text-lg font-semibold text-slate-950">{copy.history}</h2>
                <ul className="divide-y divide-slate-200">
                    {history.data.map((payment) => <li key={payment.id} className="py-3">
                        <p className="font-medium">{locale === 'bn' ? payment.terms.name_bn : payment.terms.name_en} · {billingAmount(payment.amount, locale)}</p>
                        <CouponLine coupon={payment.coupon} locale={locale} />
                        <SenderLine payment={payment} locale={locale} />
                        <p className="break-all text-sm text-slate-700">{copy.reference} · {payment.reference}</p>
                        <p className="text-sm text-slate-700">{copy[payment.state]} · {billingDate(payment.submitted_at, locale)}</p>
                        <TermPeriod dates={payment} locale={locale} />
                    </li>)}
                </ul>
                <Pagination page={history} locale={locale} />
            </section>}
        </AccountLayout>
    );
}
