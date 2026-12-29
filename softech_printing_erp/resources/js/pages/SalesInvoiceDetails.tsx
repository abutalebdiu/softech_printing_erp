import { useForm, usePage } from '@inertiajs/react';
import { useEffect, useState, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import InvoicePaymentPanel, { type Payment, type Transaction } from '../layouts/InvoicePaymentPanel';
import { PrintableBill, PrintableReceipt, printCopy, type Letterhead } from '../layouts/InvoicePrint';
import { jobButton, jobCopy, jobDate, taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';
import { Button, StatusBadge, IconLabel } from '../layouts/ui';
import { LinkButton } from '../layouts/page';
import WhatsAppSend from '../layouts/WhatsAppSend';

type Item = { name_bn: string; name_en: string | null; unit: string | null; quantity: string; price: string; total: string };
type Props = {
    shop: JobShop; number: string | null; jobNumber: string | null; customer: string | null; issuedAt: string | null;
    items: Item[]; total: string; backUrl: string; postUrl: string | null; payment: Payment | null; counterUrl: string | null; letterhead: Letterhead | null;
    voided: { at: string; reason: string | null } | null; voidUrl: string | null; token: { number: number; date: string } | null;
    whatsappUrl: string | null;
};

export default function SalesInvoiceDetails({ shop, number, jobNumber, customer, issuedAt, items, total, backUrl, postUrl, payment, counterUrl, letterhead, voided, voidUrl, token, whatsappUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const jobs = jobCopy[locale];
    const form = useForm({});
    const [confirming, setConfirming] = useState(false);
    const [receipt, setReceipt] = useState<Transaction | null>(null);
    const printing = printCopy[locale];
    const quantity = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 3 });
    // The print order this bills, so that the paper can be matched to it.
    const tokenNumber = token && new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { minimumIntegerDigits: 3, useGrouping: false }).format(token.number);

    useEffect(() => {
        if (receipt) window.print();
    }, [receipt]);

    useEffect(() => {
        const done = () => setReceipt(null);
        window.addEventListener('afterprint', done);

        return () => window.removeEventListener('afterprint', done);
    }, []);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!postUrl || !confirming || form.processing) return;
        // The total on the screen goes along, so a job edited meanwhile is not billed unseen.
        form.transform(() => ({ expected_total: total }));
        form.post(postUrl);
    }

    return (
        <SalesInvoiceLayout shop={shop} title={number ?? copy.preview} error={errors.invoice} back={backUrl} backLabel={number ? copy.invoices : copy.jobs}>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
                {letterhead && number && <Button variant="secondary" onClick={() => window.print()}><IconLabel icon="printer">{printing.printBill}</IconLabel></Button>}
                {whatsappUrl && <WhatsAppSend url={whatsappUrl} locale={locale} />}
                {counterUrl && <LinkButton href={counterUrl} icon="plus">{copy.newCounterSale}</LinkButton>}
                {voidUrl && <LinkButton href={voidUrl} icon="ban">{copy.voidInvoice}</LinkButton>}
            </div>
            {voided && (
                <div className="my-3 space-y-1 rounded-xl border border-red-300 bg-red-50 p-3">
                    <p className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone="danger">{copy.voided}</StatusBadge>
                        <time className="text-sm text-slate-800" dateTime={voided.at}>{jobDate(voided.at, locale)}</time>
                    </p>
                    {voided.reason && <p className="wrap-anywhere">{copy.voidReason}: {voided.reason}</p>}
                </div>
            )}
            <div className="my-3 space-y-1">
                <p className="break-words font-semibold">{customer ?? jobs.walkIn}</p>
                {jobNumber && <p>{jobs.number} · {jobNumber}</p>}
                {token && <p>{printing.token} {tokenNumber} · {new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(token.date + 'T00:00:00Z'))}</p>}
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
                        <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? copy.issuing : copy.confirm}</IconLabel></button>
                        <button type="button" className={jobButton} disabled={form.processing} onClick={() => setConfirming(false)}><IconLabel icon="close">{copy.cancel}</IconLabel></button>
                    </div>
                </form>
            ) : <button type="button" className={primaryButton} onClick={() => setConfirming(true)}><IconLabel icon="receipt">{copy.issue}</IconLabel></button>)}
            {payment && (!voided || payment.history.data.length > 0)
                && <InvoicePaymentPanel payment={payment} locale={locale} onPrint={letterhead && number ? setReceipt : undefined} />}
            {letterhead && number && payment && (receipt
                ? <PrintableReceipt shop={shop} letterhead={letterhead} invoiceNumber={number} payment={receipt} due={payment.due} locale={locale} />
                : <PrintableBill shop={shop} letterhead={letterhead} number={number} customer={customer} jobNumber={jobNumber} token={tokenNumber} issuedAt={issuedAt}
                    items={items} total={total} received={payment.received} due={payment.due} locale={locale} />)}
        </SalesInvoiceLayout>
    );
}
