import { useForm, usePage } from '@inertiajs/react';
import { useEffect, useState, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import BillMoney, { moneyFields, moneySummary, startingMoney, type BillMoneyValue } from '../layouts/BillMoney';
import { askConfirm } from '../layouts/confirm';
import InvoicePaymentPanel, { type Payment, type Transaction } from '../layouts/InvoicePaymentPanel';
import { PrintableBill, PrintableReceipt, printCopy, type Letterhead } from '../layouts/InvoicePrint';
import { jobCopy, jobDate, taka, type JobShop } from '../layouts/jobs';
import { decimalText } from '../layouts/lineTotal';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';
import { settle } from '../layouts/settlement';
import { Button, StatusBadge, IconLabel } from '../layouts/ui';
import { LinkButton } from '../layouts/page';
import WhatsAppSend from '../layouts/WhatsAppSend';
import { poisha } from '../transfer/billMath';

type Item = { name_bn: string; name_en: string | null; unit: string | null; quantity: string; price: string; total: string };
type Props = {
    shop: JobShop; number: string | null; jobNumber: string | null; customer: string | null; issuedAt: string | null;
    items: Item[]; total: string; discount: string; backUrl: string; postUrl: string | null; submission: string | null; payment: Payment | null; counterUrl: string | null; letterhead: Letterhead | null;
    voided: { at: string; reason: string | null } | null; voidUrl: string | null; token: { number: number; date: string } | null;
    whatsappUrl: string | null;
};

export default function SalesInvoiceDetails({ shop, number, jobNumber, customer, issuedAt, items, total, discount, submission, backUrl, postUrl, payment, counterUrl, letterhead, voided, voidUrl, token, whatsappUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const jobs = jobCopy[locale];
    const form = useForm<BillMoneyValue>(startingMoney);
    // The total of the bill to be made, in poisha.
    const owed = poisha(total)!;
    const figures = settle(owed, form.data.received ?? decimalText(owed), form.data.rest);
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

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!postUrl || form.processing || figures === null) return;
        if (!(await askConfirm(`${copy.confirmCounter} ${taka(total, locale)}\n${moneySummary(form.data, owed, locale)}\n${copy.confirmed}`))) return;
        // The total on the screen goes along, so a job edited meanwhile is not billed unseen.
        form.transform((data) => ({ expected_total: total, submission, ...moneyFields(data, owed) }));
        form.post(postUrl, { preserveScroll: true });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={number ?? copy.preview} error={errors.invoice ?? (postUrl ? errors.payment ?? errors.expected_total ?? errors.submission : undefined)}
            back={backUrl} backLabel={number ? copy.invoices : copy.jobs}>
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
                <div className="border-t border-slate-200 pt-3">
                    {discount !== '0.00' && <>
                        <p className="flex flex-wrap justify-between gap-2"><span>{copy.subtotal}</span><bdi>{taka(decimalText(poisha(total)! + poisha(discount)!), locale)}</bdi></p>
                        <p className="flex flex-wrap justify-between gap-2"><span>{copy.discount}</span><bdi>{taka('-' + discount, locale)}</bdi></p>
                    </>}
                    <p className="flex flex-wrap justify-between gap-2 font-semibold">
                        <span>{jobs.amount}</span><bdi>{taka(total, locale)}</bdi>
                    </p>
                </div>
            </section>
            {postUrl && (
                <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-300 p-3">
                    <BillMoney total={owed} value={form.data} errors={errors} disabled={form.processing} locale={locale}
                        onChange={(value) => form.setData(value)} />
                    <button type="submit" className={primaryButton} disabled={form.processing || figures === null}><IconLabel icon="receipt">{form.processing ? copy.issuing : copy.issue}</IconLabel></button>
                </form>
            )}
            {payment && (!voided || payment.history.data.length > 0)
                && <InvoicePaymentPanel payment={payment} locale={locale} onPrint={letterhead && number ? setReceipt : undefined} />}
            {letterhead && number && payment && (receipt
                ? <PrintableReceipt shop={shop} letterhead={letterhead} invoiceNumber={number} payment={receipt} due={payment.due} locale={locale} />
                : <PrintableBill shop={shop} letterhead={letterhead} number={number} customer={customer} jobNumber={jobNumber} token={tokenNumber} issuedAt={issuedAt}
                    items={items} total={total} discount={discount} received={payment.received} due={payment.due} locale={locale} />)}
        </SalesInvoiceLayout>
    );
}
