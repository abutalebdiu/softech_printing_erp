import { Link, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import InvoicePaymentPanel, { type Payment } from '../layouts/InvoicePaymentPanel';
import { jobButton, jobCopy, jobDate, taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';

type Item = { name_bn: string; name_en: string | null; unit: string | null; quantity: string; price: string; total: string };
type Props = {
    shop: JobShop; number: string | null; jobNumber: string | null; customer: string | null; issuedAt: string | null;
    items: Item[]; total: string; backUrl: string; postUrl: string | null; payment: Payment | null; counterUrl: string | null;
};

export default function SalesInvoiceDetails({ shop, number, jobNumber, customer, issuedAt, items, total, backUrl, postUrl, payment, counterUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const jobs = jobCopy[locale];
    const form = useForm({});
    const [confirming, setConfirming] = useState(false);
    const quantity = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 3 });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (postUrl && confirming && !form.processing) form.post(postUrl);
    }

    return (
        <SalesInvoiceLayout shop={shop} title={number ?? copy.preview} error={errors.invoice}>
            <div className="flex flex-wrap gap-x-4">
                <Link href={backUrl} className={textLink}>{number ? copy.invoices : copy.jobs}</Link>
                {counterUrl && <Link href={counterUrl} className={textLink}>{copy.newCounterSale}</Link>}
            </div>
            <div className="my-3 space-y-1">
                <p className="break-words font-semibold">{customer ?? jobs.walkIn}</p>
                {jobNumber && <p>{jobs.number} · {jobNumber}</p>}
                {issuedAt && <time className="text-sm text-slate-700" dateTime={issuedAt}>{jobDate(issuedAt, locale)}</time>}
            </div>
            <section className="my-4 rounded-xl border border-slate-200 p-3">
                <h2 className="font-semibold">{jobs.selected}</h2>
                <ul className="divide-y divide-slate-200">
                    {items.map((item, index) => (
                        <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <div className="min-w-0">
                                <p className="wrap-anywhere font-medium">{locale === 'bn' ? item.name_bn : item.name_en ?? item.name_bn}</p>
                                <p className="text-sm text-slate-700">{quantity.format(Number(item.quantity))}
                                    {item.unit && ` ${jobs.units[item.unit as keyof typeof jobs.units] ?? item.unit}`} × {taka(item.price, locale)}</p>
                            </div>
                            <bdi className="font-semibold">{taka(item.total, locale)}</bdi>
                        </li>
                    ))}
                </ul>
                <p className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 font-semibold">
                    <span>{jobs.amount}</span><bdi>{taka(total, locale)}</bdi>
                </p>
            </section>
            {postUrl && (confirming ? (
                <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-300 p-3">
                    <h2 className="font-semibold">{copy.confirmTitle}</h2>
                    <p>{copy.confirmed} {copy.noPayment}</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="submit" className={primaryButton} disabled={form.processing}>{form.processing ? copy.issuing : copy.confirm}</button>
                        <button type="button" className={jobButton} disabled={form.processing} onClick={() => setConfirming(false)}>{copy.cancel}</button>
                    </div>
                </form>
            ) : <button type="button" className={primaryButton} onClick={() => setConfirming(true)}>{copy.issue}</button>)}
            {payment && <InvoicePaymentPanel payment={payment} locale={locale} />}
        </SalesInvoiceLayout>
    );
}
