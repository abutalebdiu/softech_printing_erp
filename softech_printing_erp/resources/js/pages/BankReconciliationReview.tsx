import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { bankReconciliationCopy, type BankTransfer } from '../layouts/bankReconciliation';
import { expenseDate } from '../layouts/expenses';
import { jobDate, taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Props = { shop: JobShop; transfer: BankTransfer; today: string; backUrl: string; confirmUrl: string | null };

export default function BankReconciliationReview({ shop, transfer, today, backUrl, confirmUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = bankReconciliationCopy[locale];
    const form = useForm({ reference: '', amount: '', direction: '', statement_date: '' });

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (confirmUrl && !form.processing) form.post(confirmUrl, { onError: focusError });
    }

    return (
        <SalesInvoiceLayout shop={shop} title={confirmUrl ? copy.review : copy.details} error={confirmUrl ? undefined : errors.statement_date} back={backUrl} backLabel={copy.back}>
            <section className="space-y-2 rounded-xl border border-slate-200 p-3">
                <h2 className="font-semibold">{copy.recorded}</h2>
                <p className="flex flex-wrap justify-between gap-2">
                    <span>{transfer.number} · {copy[transfer.direction]}</span><bdi>{taka(transfer.amount, locale)}</bdi>
                </p>
                <p className="wrap-anywhere text-sm text-slate-700">{copy.reference} · <bdi>{transfer.reference}</bdi></p>
                <p className="text-sm text-slate-700">{jobDate(transfer.paidAt, locale)} · <Link href={transfer.invoiceUrl} className={textLink}>{transfer.invoiceNumber}</Link></p>
                {transfer.statementDate && <p>{copy.statementDate} · {expenseDate(transfer.statementDate, locale)}</p>}
            </section>
            {confirmUrl && (
                <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-300 p-3">
                    <h2 className="font-semibold">{copy.statement}</h2>
                    <ManagementField id="reference" label={copy.statementReference} error={form.errors.reference}>
                        <input id="reference" required maxLength={120} autoComplete="off" className={fieldControl} value={form.data.reference}
                            {...fieldError('reference', form.errors.reference)} onChange={(event) => form.setData('reference', event.currentTarget.value)} />
                    </ManagementField>
                    <ManagementField id="amount" label={copy.statementAmount} error={form.errors.amount}>
                        <input id="amount" required inputMode="decimal" maxLength={19} className={fieldControl} value={form.data.amount}
                            {...fieldError('amount', form.errors.amount)} onChange={(event) => form.setData('amount', event.currentTarget.value)} />
                    </ManagementField>
                    <ManagementField id="direction" label={copy.direction} error={form.errors.direction}>
                        <select id="direction" required className={fieldControl} value={form.data.direction} {...fieldError('direction', form.errors.direction)}
                            onChange={(event) => form.setData('direction', event.currentTarget.value)}>
                            <option value="" disabled>{copy.choose}</option>
                            <option value="receipt">{copy.bankIn}</option>
                            <option value="refund">{copy.bankOut}</option>
                        </select>
                    </ManagementField>
                    <ManagementField id="statement_date" label={copy.statementDate} error={form.errors.statement_date}>
                        <input id="statement_date" type="date" required min="1000-01-01" max={today} className={fieldControl} value={form.data.statement_date}
                            {...fieldError('statement_date', form.errors.statement_date)} onChange={(event) => form.setData('statement_date', event.currentTarget.value)} />
                    </ManagementField>
                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">{form.processing ? copy.saving : copy.confirm}</IconLabel></button>
                </form>
            )}
        </SalesInvoiceLayout>
    );
}
