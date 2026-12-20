import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { expenseCopy, expenseDate } from '../layouts/expenses';
import { taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import SalesInvoiceLayout, { paymentMethods, type PaymentMethod } from '../layouts/SalesInvoiceLayout';
import { shopName, type Names } from '../layouts/ShopManagementLayout';

type Row = { number: string; category: Names; description: string; date: string; method: PaymentMethod; amount: string };
type Props = { shop: JobShop; records: Page<Row>; createUrl: string; cashbookUrl: string };

export default function ShopExpenses({ shop, records, createUrl, cashbookUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = expenseCopy[locale];

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title}>
            <nav className="flex flex-wrap gap-x-4" aria-label={copy.title}>
                <Link href={createUrl} className={textLink}>{copy.add}</Link>
                <Link href={cashbookUrl} className={textLink}>{copy.cashbook}</Link>
            </nav>
            {records.data.length === 0 ? <p>{copy.empty}</p> : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 px-3">
                    {records.data.map((row) => <li key={row.number} className="flex flex-wrap justify-between gap-2 py-2">
                        <div className="min-w-0">
                            <p className="font-semibold">{row.number} · {shopName(row.category, locale)}</p>
                            <p className="wrap-anywhere">{row.description}</p>
                            <p className="text-sm text-slate-700">
                                <time dateTime={row.date}>{expenseDate(row.date, locale)}</time> · {paymentMethods[locale][row.method]}
                            </p>
                        </div>
                        <bdi className="font-semibold">{taka(row.amount, locale)}</bdi>
                    </li>)}
                </ul>
            )}
            <Pagination page={records} locale={locale} />
        </SalesInvoiceLayout>
    );
}
