import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import AccountLayout, { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { billingAmount, billingCopy, billingDate, billingInput, TermPeriod, type Payment, type PaymentState, type TermDates } from '../layouts/BillingDetails';
import Pagination, { type Page } from '../layouts/Pagination';
import { PlanTerms, type ModuleNames, type Terms } from '../layouts/PlanTerms';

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
};

export default function ShopBilling({ shop, submitUrl, plansUrl, requestKey, pending, scheduled, plans, moduleNames, history }: Props) {
    const { locale, status } = usePage<SharedProps>().props;
    const copy = billingCopy[locale];
    const form = useForm({ plan_code: '', reference: '', expected_amount: '', idempotency_key: requestKey });
    const plan = plans.data.find((candidate) => candidate.code === form.data.plan_code);
    const planError = form.errors.plan_code ?? form.errors.expected_amount;
    const referenceError = form.errors.reference ?? form.errors.idempotency_key;
    const leave = useDraftConfirmation(form.isDirty && !form.processing, locale === 'bn' ? 'সেভ না করে বের হবেন?' : 'Leave without saving?');

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!plan) return;

        form.transform((values) => ({ ...values, expected_amount: plan.price }));
        form.post(submitUrl, {
            preserveState: 'errors',
            onError: (errors) => document.getElementById(errors.plan_code || errors.expected_amount ? 'plan_code' : 'reference')?.focus(),
        });
    }

    return (
        <AccountLayout title={copy.title}>
            <p className="mb-4 font-medium text-slate-800">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>
            {status && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-900">{status}</p>}
            {pending && <p className="mb-4 rounded-lg bg-blue-50 p-3 text-blue-950">{copy.pendingNote}</p>}
            {scheduled && <section className="mb-5 rounded-lg border border-slate-200 p-4">
                <p className="mb-2 font-semibold text-blue-950">{copy.next}</p>
                <PlanTerms plan={scheduled.terms} locale={locale} moduleNames={moduleNames} />
                <TermPeriod dates={scheduled} locale={locale} />
            </section>}
            {!pending && !scheduled && (plans.data.length === 0 ? <p className="text-slate-700">{copy.noPlans}</p> : (
                <>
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
                            <label className="block font-medium" htmlFor="reference">{copy.reference}</label>
                            <input id="reference" name="reference" className={billingInput} required maxLength={120} value={form.data.reference}
                                aria-invalid={!!referenceError} aria-describedby={referenceError ? 'reference-hint reference-error' : 'reference-hint'}
                                onChange={(event) => form.setData('reference', event.target.value)} />
                            <p id="reference-hint" className="mt-1 text-sm text-slate-600">{copy.instruction}</p>
                            {referenceError && <p id="reference-error" className="mt-1 text-sm text-red-700" role="alert">{referenceError}</p>}
                        </div>
                        <button type="submit" className={primaryButton} disabled={!plan || form.processing}>{copy.submit}</button>
                    </form>
                    <Pagination page={plans} locale={locale} />
                </>
            ))}
            {history.data.length > 0 && <section className="mt-6">
                <h2 className="mb-2 text-lg font-semibold text-slate-950">{copy.history}</h2>
                <ul className="divide-y divide-slate-200">
                    {history.data.map((payment) => <li key={payment.id} className="py-3">
                        <p className="font-medium">{locale === 'bn' ? payment.terms.name_bn : payment.terms.name_en} · {billingAmount(payment.amount, locale)}</p>
                        <p className="break-all text-sm text-slate-700">{payment.reference}</p>
                        <p className="text-sm text-slate-700">{copy[payment.state]} · {billingDate(payment.submitted_at, locale)}</p>
                        <TermPeriod dates={payment} locale={locale} />
                    </li>)}
                </ul>
                <Pagination page={history} locale={locale} />
            </section>}
            <Link href={plansUrl} className={textLink + ' mt-4'} onBefore={leave}>{copy.back}</Link>
        </AccountLayout>
    );
}
