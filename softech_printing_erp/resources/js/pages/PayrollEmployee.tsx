import { router, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { toAsciiDigits } from '../layouts/digits';
import { expenseCopy, expenseDate, expenseMethods, type ExpenseMethod } from '../layouts/expenses';
import { jobButton, taka, type JobShop } from '../layouts/jobs';
import { Facts, LinkButton, PanelTabs } from '../layouts/page';
import { attendanceStates, monthName, payrollCopy, type AttendanceDays } from '../layouts/payroll';
import SalesInvoiceLayout from '../layouts/SalesInvoiceLayout';
import { fieldControl, fieldError, focusError, ManagementField } from '../layouts/ShopManagementLayout';
import { EmptyState, IconLabel, Notice, StatusBadge } from '../layouts/ui';

type Entry = {
    id: number; kind: 'advance' | 'salary'; month: string | null; date: string; gross: string; bonus: string; deduction: string; adjusted: string;
    amount: string; method: ExpenseMethod; note: string | null; cancelUrl: string | null;
};
type Props = {
    shop: JobShop; today: string;
    employee: { name: string; designation: string | null; phone: string | null; salary: string; joinedOn: string | null; leftOn: string | null };
    advance: string; months: string[]; paidMonths: string[]; month: string; days: AttendanceDays | null; deduction: string; entries: Entry[];
    advanceKey: string; salaryKey: string; indexUrl: string; pageUrl: string; editUrl: string; advanceUrl: string; salaryUrl: string;
};

/** An amount as typed, for the figure shown while typing. The server does the real sum. */
function amountOf(text: string): number {
    const value = Number(toAsciiDigits(text).trim());

    return Number.isFinite(value) && value > 0 ? value : 0;
}

/** The warning of the expense form, for money that is more than the open drawer should hold. */
function DrawerWarning({ drawer, busy, onKeep }: { drawer: string; busy: boolean; onKeep: () => void }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = expenseCopy[locale];

    return (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <p className="text-amber-950">{copy.overDrawer.replace(':expected', taka(drawer, locale))}</p>
            <button type="button" className={jobButton} disabled={busy} onClick={onKeep}><IconLabel icon="check">{copy.overDrawerKeep}</IconLabel></button>
        </div>
    );
}

function MethodAndDate({ today, date, method, errors, prefix, onDate, onMethod }: {
    today: string; date: string; method: ExpenseMethod; errors: { date?: string; method?: string }; prefix: string;
    onDate: (value: string) => void; onMethod: (value: ExpenseMethod) => void;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = payrollCopy[locale];

    return (
        <>
            <ManagementField id={prefix + '-date'} label={copy.paidOn} error={errors.date}>
                <input id={prefix + '-date'} type="date" required max={today} className={fieldControl} value={date}
                    {...fieldError(prefix + '-date', errors.date)} onChange={(event) => onDate(event.currentTarget.value)} />
            </ManagementField>
            <ManagementField id={prefix + '-method'} label={copy.method} error={errors.method}>
                <select id={prefix + '-method'} className={fieldControl} value={method} onChange={(event) => onMethod(event.currentTarget.value as ExpenseMethod)}>
                    {Object.entries(expenseMethods[locale]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
            </ManagementField>
        </>
    );
}

function SalaryForm(props: Props) {
    const { today, employee, advance, months, paidMonths, month, days, deduction, salaryKey, pageUrl, salaryUrl } = props;
    const { locale } = usePage<SharedProps>().props;
    const copy = payrollCopy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const owed = Math.max(0, Number(employee.salary) - Number(deduction));
    const form = useForm({
        month, gross: employee.salary, bonus: '', deduction: deduction === '0.00' ? '' : deduction,
        advance_adjusted: advance === '0.00' ? '' : Math.min(Number(advance), owed).toFixed(2),
        date: today, method: 'cash' as ExpenseMethod, note: '', idempotency_key: salaryKey,
    });
    const errors = form.errors as Record<string, string | undefined>;
    const net = amountOf(form.data.gross) + amountOf(form.data.bonus) - amountOf(form.data.deduction) - amountOf(form.data.advance_adjusted);
    const paid = paidMonths.includes(month);
    const hint = deduction === '0.00' ? undefined : copy.deductionHint.replace(':amount', taka(deduction, locale));

    function store(overDrawer: boolean) {
        form.transform((data) => ({ ...data, confirm_drawer: overDrawer }));
        form.post(salaryUrl, { preserveScroll: true, onError: focusError });
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const amount = taka(Math.max(0, net).toFixed(2), locale);
        if (form.processing || !(await askConfirm(copy.confirmSalary.replace(':name', employee.name).replace(':amount', amount)))) return;
        store(false);
    }

    return (
        <form onSubmit={submit} className="form-columns space-y-3">
            <ManagementField id="month" label={copy.month} error={form.errors.month}>
                <select id="month" className={fieldControl} value={month} onChange={(event) => router.get(pageUrl, { month: event.currentTarget.value }, { preserveScroll: true })}>
                    {months.map((choice) => <option key={choice} value={choice}>{monthName(choice, locale)}{paidMonths.includes(choice) ? ' · ' + copy.paid : ''}</option>)}
                </select>
            </ManagementField>
            {days && <p className="col-span-full text-sm text-slate-700">{attendanceStates.map((state) => `${copy[state]} ${number.format(days[state])}`).join(' · ')}</p>}
            {paid ? <Notice tone="neutral" spaced>{copy.monthPaid}</Notice> : (
                <>
                    {([['gross', copy.gross], ['bonus', copy.bonus], ['deduction', copy.deduction], ['advance_adjusted', copy.adjusted]] as const).map(([id, label]) => (
                        (id !== 'advance_adjusted' || advance !== '0.00') && (
                            <ManagementField key={id} id={id} label={label} error={form.errors[id]} hint={id === 'deduction' ? hint : undefined}>
                                <input id={id} inputMode="decimal" maxLength={19} required={id === 'gross'} className={fieldControl} value={form.data[id]}
                                    {...fieldError(id, form.errors[id], id === 'deduction' && hint ? 'deduction-hint' : undefined)}
                                    onChange={(event) => form.setData(id, event.currentTarget.value)} />
                            </ManagementField>
                        )
                    ))}
                    <MethodAndDate today={today} date={form.data.date} method={form.data.method} errors={form.errors} prefix="salary"
                        onDate={(value) => form.setData('date', value)} onMethod={(value) => form.setData('method', value)} />
                    <ManagementField id="salary-note" label={copy.note} error={form.errors.note}>
                        <input id="salary-note" maxLength={255} className={fieldControl} value={form.data.note} onChange={(event) => form.setData('note', event.currentTarget.value)} />
                    </ManagementField>
                    <p className="col-span-full rounded-lg bg-slate-100 p-3 font-semibold">
                        {copy.net}: <bdi>{taka(Math.max(0, net).toFixed(2), locale)}</bdi>
                        {net === 0 && <span className="block text-sm font-normal">{copy.netZero}</span>}
                    </p>
                    {errors.drawer && form.data.method === 'cash' && <DrawerWarning drawer={errors.drawer} busy={form.processing} onKeep={() => store(true)} />}
                    <button type="submit" className={primaryButton} disabled={form.processing || net < 0}>
                        <IconLabel icon="check">{form.processing ? copy.saving : copy.paySalary}</IconLabel>
                    </button>
                </>
            )}
        </form>
    );
}

function AdvanceForm({ today, employee, advanceKey, advanceUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = payrollCopy[locale];
    const form = useForm({ amount: '', date: today, method: 'cash' as ExpenseMethod, note: '', idempotency_key: advanceKey });
    const errors = form.errors as Record<string, string | undefined>;

    function store(overDrawer: boolean) {
        form.transform((data) => ({ ...data, confirm_drawer: overDrawer }));
        form.post(advanceUrl, { preserveScroll: true, onError: focusError });
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const amount = taka(amountOf(form.data.amount).toFixed(2), locale);
        if (form.processing || !(await askConfirm(copy.confirmAdvance.replace(':name', employee.name).replace(':amount', amount)))) return;
        store(false);
    }

    return (
        <form onSubmit={submit} className="form-columns space-y-3">
            <ManagementField id="amount" label={copy.amount} error={form.errors.amount}>
                <input id="amount" required inputMode="decimal" maxLength={19} className={fieldControl} value={form.data.amount}
                    {...fieldError('amount', form.errors.amount)} onChange={(event) => form.setData('amount', event.currentTarget.value)} />
            </ManagementField>
            <MethodAndDate today={today} date={form.data.date} method={form.data.method} errors={form.errors} prefix="advance"
                onDate={(value) => form.setData('date', value)} onMethod={(value) => form.setData('method', value)} />
            <ManagementField id="advance-note" label={copy.note} error={form.errors.note}>
                <input id="advance-note" maxLength={255} className={fieldControl} value={form.data.note} onChange={(event) => form.setData('note', event.currentTarget.value)} />
            </ManagementField>
            {errors.drawer && form.data.method === 'cash' && <DrawerWarning drawer={errors.drawer} busy={form.processing} onKeep={() => store(true)} />}
            <button type="submit" className={primaryButton} disabled={form.processing}>
                <IconLabel icon="check">{form.processing ? copy.saving : copy.giveAdvance}</IconLabel>
            </button>
        </form>
    );
}

function History({ entries }: { entries: Entry[] }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = payrollCopy[locale];
    const [cancelling, setCancelling] = useState<number | null>(null);
    const form = useForm({ reason: '' });

    function cancel(event: FormEvent<HTMLFormElement>, url: string) {
        event.preventDefault();
        form.post(url, { preserveScroll: true, onSuccess: () => { setCancelling(null); form.reset(); } });
    }

    if (entries.length === 0) return <EmptyState message={copy.noHistory} />;

    return (
        <ul className="divide-y divide-slate-200 rounded-card border border-line bg-white">
            {entries.map((entry) => (
                <li key={entry.id} className="p-3">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-semibold">
                            {entry.kind === 'advance' ? copy.advanceEntry : copy.salaryEntry}
                            {entry.month && ' · ' + monthName(entry.month, locale)}
                        </span>
                        <bdi className={'font-semibold' + (entry.cancelUrl === null ? ' text-slate-600 line-through' : '')}>{taka(entry.amount, locale)}</bdi>
                    </p>
                    <p className="text-sm text-slate-700">
                        <time dateTime={entry.date}>{expenseDate(entry.date, locale)}</time> · {expenseMethods[locale][entry.method]}
                        {entry.kind === 'salary' && ` · ${copy.ofSalary} ${taka(entry.gross, locale)}`}
                        {entry.bonus !== '0.00' && ` · ${copy.extra} ${taka(entry.bonus, locale)}`}
                        {entry.deduction !== '0.00' && ` · ${copy.cut} ${taka(entry.deduction, locale)}`}
                        {entry.adjusted !== '0.00' && ` · ${copy.taken} ${taka(entry.adjusted, locale)}`}
                    </p>
                    {entry.note && <p className="wrap-anywhere text-sm">{entry.note}</p>}
                    {entry.cancelUrl === null ? <StatusBadge tone="muted">{copy.cancelled}</StatusBadge> : cancelling === entry.id ? (
                        <form onSubmit={(event) => cancel(event, entry.cancelUrl as string)} className="mt-2 flex flex-wrap items-end gap-2">
                            <ManagementField id="reason" label={copy.reason} error={form.errors.reason}>
                                <input id="reason" required maxLength={255} autoFocus className={fieldControl} value={form.data.reason}
                                    {...fieldError('reason', form.errors.reason)} onChange={(event) => form.setData('reason', event.currentTarget.value)} />
                            </ManagementField>
                            <button type="submit" className={jobButton} disabled={form.processing}><IconLabel icon="ban">{copy.cancel}</IconLabel></button>
                            <button type="button" className={jobButton} onClick={() => setCancelling(null)}><IconLabel icon="close">{copy.keep}</IconLabel></button>
                        </form>
                    ) : (
                        <button type="button" className="inline-flex min-h-11 items-center font-semibold text-red-700 hover:underline"
                            onClick={() => { form.reset(); form.clearErrors(); setCancelling(entry.id); }}>
                            <IconLabel icon="ban">{copy.cancel}</IconLabel>
                        </button>
                    )}
                </li>
            ))}
        </ul>
    );
}

export default function PayrollEmployee(props: Props) {
    const { shop, employee, advance, month, indexUrl, editUrl, entries } = props;
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = payrollCopy[locale];
    const [tab, setTab] = useState<'salary' | 'advance'>('salary');
    const left = employee.leftOn !== null;
    // Changes only when something was recorded, so the form then starts from the new figures and a new key, and a refused
    // one keeps what was typed.
    const recorded = `${entries[0]?.id ?? 0}:${advance}`;

    return (
        <SalesInvoiceLayout shop={shop} title={employee.name} back={indexUrl} backLabel={copy.back} error={errors.payroll ?? errors.expense ?? errors.branch_id}
            actions={<LinkButton href={editUrl} icon="pen">{copy.edit}</LinkButton>}>
            <Facts rows={[
                [copy.job, employee.designation],
                [copy.salary, taka(employee.salary, locale)],
                [copy.advanceLeft, taka(advance, locale)],
                [copy.joinedDate, employee.joinedOn && expenseDate(employee.joinedOn, locale)],
                [copy.left, employee.leftOn && expenseDate(employee.leftOn, locale)],
            ]} />
            <section className="mt-4 space-y-3 rounded-card border border-line bg-white p-4">
                <p className="text-sm text-slate-700">{copy.bookNote}</p>
                {!left && <PanelTabs label={copy.title} current={tab} onChange={setTab} panel="pay-panel" tabs={[
                    { id: 'salary', label: copy.paySalary, icon: 'cash' }, { id: 'advance', label: copy.giveAdvance, icon: 'wallet' },
                ]} />}
                <div id="pay-panel" role={left ? undefined : 'tabpanel'}>
                    {tab === 'salary' || left ? <SalaryForm key={month + recorded} {...props} /> : <AdvanceForm key={recorded} {...props} />}
                </div>
            </section>
            <h2 className="mt-5 mb-2 text-lg font-semibold">{copy.history}</h2>
            <History entries={entries} />
        </SalesInvoiceLayout>
    );
}
