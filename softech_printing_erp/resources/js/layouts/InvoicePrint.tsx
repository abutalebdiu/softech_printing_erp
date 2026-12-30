import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { jobCopy, jobDate, taka, type JobShop } from './jobs';
import { paymentMethods, type PaymentMethod } from './SalesInvoiceLayout';

type Locale = 'bn' | 'en';

export type Letterhead = { phone: string | null; address_bn: string | null; address_en: string | null; logoUrl: string | null };
export type PrintItem = { name_bn: string; name_en: string | null; unit: string | null; quantity: string; price: string; total: string };
export type PrintPayment = {
    number: string; method: PaymentMethod; reference: string | null; amount: string; paidAt: string;
    direction: 'receipt' | 'refund'; receiptNumber: string | null;
};

export const printCopy = {
    bn: {
        bill: 'বিল', receipt: 'রসিদ', refund: 'ফেরতের রসিদ', printBill: 'বিল ছাপুন', printReceipt: 'রসিদ ছাপুন', phone: 'ফোন',
        customer: 'গ্রাহক', job: 'কাজ নম্বর', date: 'তারিখ', total: 'মোট', received: 'ফেরত বাদে জমা', due: 'বাকি', settled: 'বাকি নেই',
        method: 'পেমেন্টের মাধ্যম', reference: 'লেনদেনের রেফারেন্স', invoice: 'বিল নম্বর', discount: 'ছাড়', amount: 'টাকার পরিমাণ', original: 'মূল রসিদ',
        dueNow: 'এই বিলে এখন বাকি', thanks: 'ধন্যবাদ', token: 'টোকেন',
    },
    en: {
        bill: 'Invoice', receipt: 'Receipt', refund: 'Refund receipt', printBill: 'Print invoice', printReceipt: 'Print receipt', phone: 'Phone',
        customer: 'Customer', job: 'Job number', date: 'Date', total: 'Total', received: 'Net received', due: 'Amount due', settled: 'No balance due',
        method: 'Payment method', reference: 'Transaction reference', invoice: 'Invoice number', discount: 'Discount', amount: 'Amount', original: 'Original receipt',
        dueNow: 'Still due on this invoice', thanks: 'Thank you', token: 'Token',
    },
};

/**
 * A page that prints its own document. The document is drawn outside the app, directly in the page body, and while it is
 * there the app itself is not printed (see app.css), so the menu, the header and the page card never reach the paper.
 * Nothing in it is a fixed size: it fills the width of whatever paper is chosen, so one layout serves an 80 mm roll,
 * A5 and A4. Black on white only.
 */
export function PrintDocument({ children }: { children: ReactNode }) {
    useEffect(() => {
        document.body.dataset.print = 'document';

        return () => {
            delete document.body.dataset.print;
        };
    }, []);

    return createPortal(<div className="hidden text-black print:mx-auto print:block print:max-w-[180mm] print:text-[11pt] print:leading-snug">{children}</div>, document.body);
}

function Row({ label, children, strong = false }: { label: string; children: ReactNode; strong?: boolean }) {
    return <div className={'flex justify-between gap-3 ' + (strong ? 'font-bold' : '')}><dt>{label}</dt><dd className="text-right"><bdi>{children}</bdi></dd></div>;
}

export function LetterHead({ shop, letterhead, title, locale }: { shop: JobShop; letterhead: Letterhead; title: string; locale: Locale }) {
    const copy = printCopy[locale];
    const shopName = locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn;
    const branch = locale === 'bn' ? shop.branch_bn : shop.branch_en ?? shop.branch_bn;
    const address = locale === 'bn' ? letterhead.address_bn ?? letterhead.address_en : letterhead.address_en ?? letterhead.address_bn;

    return (
        <header className="border-b border-black pb-2 text-center">
            {letterhead.logoUrl && <img src={letterhead.logoUrl} alt="" className="mx-auto mb-1 max-h-16 max-w-full object-contain" />}
            <p className="text-[14pt] font-bold break-words">{shopName}</p>
            <p className="break-words">{branch}</p>
            {address && <p className="break-words">{address}</p>}
            {letterhead.phone && <p>{copy.phone}: <bdi>{letterhead.phone}</bdi></p>}
            <h1 className="mt-2 text-[13pt] font-bold uppercase tracking-wide">{title}</h1>
        </header>
    );
}

/** The bill a customer takes: the shop, the services with their prices, the total and what is still due. */
export function PrintableBill({ shop, letterhead, number, customer, jobNumber, token = null, issuedAt, items, total, discount = '0.00', received, due, locale }: {
    shop: JobShop; letterhead: Letterhead; number: string; customer: string | null; jobNumber: string | null; token?: string | null; issuedAt: string | null;
    items: PrintItem[]; total: string; discount?: string; received: string; due: string; locale: Locale;
}) {
    const copy = printCopy[locale];
    const jobs = jobCopy[locale];
    const quantity = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 3 });

    return (
        <PrintDocument>
            <LetterHead shop={shop} letterhead={letterhead} title={copy.bill} locale={locale} />
            <dl className="my-2 space-y-0.5">
                <Row label={copy.invoice}>{number}</Row>
                {issuedAt && <Row label={copy.date}>{jobDate(issuedAt, locale)}</Row>}
                <Row label={copy.customer}>{customer ?? jobs.walkIn}</Row>
                {jobNumber && <Row label={copy.job}>{jobNumber}</Row>}
                {token && <Row label={copy.token}>{token}</Row>}
            </dl>
            <ul className="border-y border-black py-1">
                {items.map((item, index) => (
                    <li key={index} className="break-inside-avoid py-1">
                        <p className="break-words font-semibold">{locale === 'bn' ? item.name_bn : item.name_en ?? item.name_bn}</p>
                        <p className="flex justify-between gap-3">
                            <span>{quantity.format(Number(item.quantity))}{item.unit && ` ${jobs.units[item.unit as keyof typeof jobs.units] ?? item.unit}`} × {taka(item.price, locale)}</span>
                            <bdi>{taka(item.total, locale)}</bdi>
                        </p>
                    </li>
                ))}
            </ul>
            <dl className="mt-2 space-y-0.5">
                {discount !== '0.00' && <Row label={copy.discount}>{taka('-' + discount, locale)}</Row>}
                <Row label={copy.total} strong>{taka(total, locale)}</Row>
                <Row label={copy.received}>{taka(received, locale)}</Row>
                <Row label={copy.due} strong>{due === '0.00' ? copy.settled : taka(due, locale)}</Row>
            </dl>
            <p className="mt-4 text-center">{copy.thanks}</p>
        </PrintDocument>
    );
}

/** A receipt for one payment or one refund: what was paid, how, and what is still due on the bill. */
export function PrintableReceipt({ shop, letterhead, invoiceNumber, payment, due, locale }: {
    shop: JobShop; letterhead: Letterhead; invoiceNumber: string; payment: PrintPayment; due: string; locale: Locale;
}) {
    const copy = printCopy[locale];
    const refund = payment.direction === 'refund';

    return (
        <PrintDocument>
            <LetterHead shop={shop} letterhead={letterhead} title={refund ? copy.refund : copy.receipt} locale={locale} />
            <dl className="my-2 space-y-0.5">
                <Row label={refund ? copy.refund : copy.receipt}>{payment.number}</Row>
                {payment.receiptNumber && <Row label={copy.original}>{payment.receiptNumber}</Row>}
                <Row label={copy.invoice}>{invoiceNumber}</Row>
                <Row label={copy.date}>{jobDate(payment.paidAt, locale)}</Row>
                <Row label={copy.method}>{paymentMethods[locale][payment.method]}</Row>
                {payment.reference && <Row label={copy.reference}>{payment.reference}</Row>}
            </dl>
            <dl className="space-y-0.5 border-y border-black py-1">
                <Row label={copy.amount} strong>{taka(refund ? '-' + payment.amount : payment.amount, locale)}</Row>
            </dl>
            <dl className="mt-2 space-y-0.5">
                <Row label={copy.dueNow}>{due === '0.00' ? copy.settled : taka(due, locale)}</Row>
            </dl>
            <p className="mt-4 text-center">{copy.thanks}</p>
        </PrintDocument>
    );
}
