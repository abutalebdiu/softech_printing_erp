import { useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { expenseCopy, expenseDate, expenseMethods, type ExpenseMethod } from '../layouts/expenses';
import { jobButton, taka, type JobShop } from '../layouts/jobs';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, ManagementField, shopName, type Names } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Category = Names & { code: string };
type Props = { shop: JobShop; today: string; branchId: number; submission: string; categories: Category[]; postUrl: string; indexUrl: string };

export default function ShopExpenseForm({ shop, today, branchId, submission, categories, postUrl, indexUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = expenseCopy[locale];
    const [reviewing, setReviewing] = useState(false);
    const form = useForm({ branch_id: branchId, idempotency_key: submission, category: '', description: '', expense_date: today, amount: '', method: 'cash' as ExpenseMethod });
    const category = categories.find((choice) => choice.code === form.data.category);
    // Set when the expense is more than the open drawer should hold: the amount that should be there.
    const drawer = (form.errors as Record<string, string>).drawer;

    function store(overDrawer: boolean) {
        form.transform((data) => ({ ...data, confirm_drawer: overDrawer }));
        form.post(postUrl, { onError: () => setReviewing(false) });
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (form.processing) return;
        if (!reviewing) {
            setReviewing(true);
            return;
        }
        store(false);
    }

    return (
        <SalesInvoiceLayout shop={shop} title={copy.add} error={errors.expense ?? errors.branch_id ?? errors.idempotency_key} back={indexUrl} backLabel={copy.back}>
            <form onSubmit={submit} className="form-columns space-y-3">
                {reviewing ? (
                    <div className="space-y-2">
                        <h2 className="font-semibold">{copy.review}</h2>
                        <p className="font-medium">{category && shopName(category, locale)} · {expenseMethods[locale][form.data.method]}</p>
                        <p className="whitespace-pre-wrap wrap-anywhere">{form.data.description}</p>
                        <p><time dateTime={form.data.expense_date}>{expenseDate(form.data.expense_date, locale)}</time> · <bdi>৳{form.data.amount}</bdi></p>
                    </div>
                ) : (
                    <>
                        <ManagementField id="category" label={copy.category} error={form.errors.category}>
                            <select id="category" required className={fieldControl} value={form.data.category} {...fieldError('category', form.errors.category)}
                                onChange={(event) => form.setData('category', event.currentTarget.value)}>
                                <option value="">{copy.choose}</option>
                                {categories.map((choice) => <option key={choice.code} value={choice.code}>{shopName(choice, locale)}</option>)}
                            </select>
                        </ManagementField>
                        <ManagementField id="description" label={copy.description} error={form.errors.description}>
                            <textarea id="description" required maxLength={255} rows={2} className={fieldControl + ' py-2'} value={form.data.description}
                                {...fieldError('description', form.errors.description)} onChange={(event) => form.setData('description', event.currentTarget.value)} />
                        </ManagementField>
                        <ManagementField id="expense_date" label={copy.date} error={form.errors.expense_date}>
                            <input id="expense_date" required type="date" max={today} className={fieldControl} value={form.data.expense_date}
                                {...fieldError('expense_date', form.errors.expense_date)} onChange={(event) => form.setData('expense_date', event.currentTarget.value)} />
                        </ManagementField>
                        <ManagementField id="amount" label={copy.amount} error={form.errors.amount}>
                            <input id="amount" required inputMode="decimal" maxLength={19} className={fieldControl} value={form.data.amount}
                                {...fieldError('amount', form.errors.amount)} onChange={(event) => form.setData('amount', event.currentTarget.value)} />
                        </ManagementField>
                        <ManagementField id="method" label={copy.method} error={form.errors.method}>
                            <select id="method" className={fieldControl} value={form.data.method} {...fieldError('method', form.errors.method)}
                                onChange={(event) => form.setData('method', event.currentTarget.value as ExpenseMethod)}>
                                {Object.entries(expenseMethods[locale]).map(([method, label]) => <option key={method} value={method}>{label}</option>)}
                            </select>
                        </ManagementField>
                        <p className="text-sm text-slate-700">{copy.ownerHint}</p>
                        {drawer && form.data.method === 'cash' && (
                            <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                                <p className="text-amber-950">{copy.overDrawer.replace(':expected', taka(drawer, locale))}</p>
                                <button type="button" className={jobButton} disabled={form.processing} onClick={() => store(true)}><IconLabel icon="check">{copy.overDrawerKeep}</IconLabel></button>
                            </div>
                        )}
                    </>
                )}
                <div className="flex flex-wrap gap-2">
                    <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon={reviewing ? 'check' : 'eye'}>{form.processing ? copy.saving : reviewing ? copy.confirm : copy.review}</IconLabel></button>
                    {reviewing && <button type="button" className={jobButton} disabled={form.processing} onClick={() => setReviewing(false)}><IconLabel icon="pen">{copy.edit}</IconLabel></button>}
                </div>
            </form>
        </SalesInvoiceLayout>
    );
}
