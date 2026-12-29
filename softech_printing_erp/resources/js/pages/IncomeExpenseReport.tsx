import { useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { expenseDate } from '../layouts/expenses';
import { incomeExpenseCopy } from '../layouts/incomeExpense';
import { taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, focusError, ManagementField, shopName, type Names } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Account = Names & { code: string; amount: string };
type Props = {
    shop: JobShop; from: string; to: string; today: string; reportUrl: string; excelUrl: string;
    totals: { income: string; expense: string; net: string };
    accounts: { income: Account[]; expense: Account[] };
    purchases: string;
};

export default function IncomeExpenseReport({ shop, from, to, today, reportUrl, excelUrl, totals, accounts, purchases }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = incomeExpenseCopy[locale];
    const form = useForm({ from, to });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing) form.get(reportUrl, { preserveState: 'errors', onError: focusError });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={copy.title}>
            <div className="mt-3 grid gap-4">
                <p className="text-sm text-slate-700">{copy.scope}</p>
                <form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                    <ManagementField id="from" label={copy.from} error={errors.from}>
                        <input id="from" type="date" required min="1000-01-01" max={today} className={fieldControl} value={form.data.from}
                            {...fieldError('from', errors.from)} onChange={(event) => form.setData('from', event.currentTarget.value)} />
                    </ManagementField>
                    <ManagementField id="to" label={copy.to} error={errors.to}>
                        <input id="to" type="date" required min="1000-01-01" max={today} className={fieldControl} value={form.data.to}
                            {...fieldError('to', errors.to)} onChange={(event) => form.setData('to', event.currentTarget.value)} />
                    </ManagementField>
                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="search">{copy.show}</IconLabel></button>
                </form>
                <p className="text-sm text-slate-700">
                    <time dateTime={from}>{expenseDate(from, locale)}</time>
                    {from !== to && <> – <time dateTime={to}>{expenseDate(to, locale)}</time></>}
                </p>
                <dl className="grid gap-3 sm:grid-cols-3">
                    {(['income', 'expense', 'net'] as const).map((key) => (
                        <div key={key} className={key === 'net' ? 'rounded-xl bg-slate-100 p-3' : 'rounded-xl border border-slate-200 p-3'}>
                            <dt className="text-sm text-slate-700">{copy[key]}</dt>
                            <dd className="wrap-anywhere text-lg font-semibold"><bdi>{taka(totals[key], locale)}</bdi></dd>
                        </div>
                    ))}
                </dl>
                {purchases !== '0.00' && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">{copy.purchases.replace(':amount', taka(purchases, locale))}</p>}
                <div className="grid gap-3 sm:grid-cols-2">
                    {(['income', 'expense'] as const).map((key) => (
                        <section key={key} className="rounded-xl border border-slate-200 px-3">
                            <h2 className="py-3 font-semibold">{key === 'income' ? copy.incomeAccounts : copy.expenseAccounts}</h2>
                            {accounts[key].length === 0 ? <p className="pb-3 text-sm text-slate-700">{key === 'income' ? copy.noIncome : copy.noExpenses}</p> : (
                                <dl className="divide-y divide-slate-200 border-t border-slate-200">
                                    {accounts[key].map((account) => (
                                        <div key={account.code} className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2">
                                            <dt className="wrap-anywhere">{shopName(account, locale)}</dt>
                                            <dd className="wrap-anywhere font-medium"><bdi>{taka(account.amount, locale)}</bdi></dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                        </section>
                    ))}
                </div>
                <p className="print:hidden"><a href={excelUrl} className={textLink} download><IconLabel icon="download">{copy.excel}</IconLabel></a></p>
            </div>
        </SalesInvoiceLayout>
    );
}
