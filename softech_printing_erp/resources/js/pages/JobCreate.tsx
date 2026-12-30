import { useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import BillMoney, { moneyFields, moneySummary, startingMoney, type BillMoneyValue } from '../layouts/BillMoney';
import { AddedHeading, BillSummary, choiceButton, CustomerPanel, LineTable, NoServiceYet, Panel, screenGrid, screenSide, ServicePicker, type ScreenLine } from '../layouts/BillScreen';
import { askConfirm } from '../layouts/confirm';
import { JobLayout, jobCopy, taka, type CustomerChoice, type JobShop, type Options, type Priority, type ServiceChoice } from '../layouts/jobs';
import { decimalText, sumAmounts } from '../layouts/lineTotal';
import { LinkButton } from '../layouts/page';
import { salesCopy } from '../layouts/SalesInvoiceLayout';
import { settle } from '../layouts/settlement';
import { fieldControl, fieldError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';
import { typedAmount } from '../transfer/billMath';

/** `price` is what this customer is charged: it starts at the shop's price and can be changed. */
type Line = { service: ServiceChoice; quantity: string; price: string };
type Draft = { branch_id: number; submission: string; customer_id: number | null; priority: Priority; due_at: string; notes: string;
    version: number; items: { service_id: number; quantity: string; quoted_price: string }[] } & BillMoneyValue;
/** Given when a job is being corrected rather than created. The price on each line is the one agreed for the job. */
type Editing = { number: string; url: string; version: number; priority: Priority; notes: string; due_at: string; lines: Omit<Line, 'price'>[] };
type Props = { shop: JobShop; branchId: number; submission: string; customer: CustomerChoice | null; catalog: Options<ServiceChoice>;
    storeUrl: string; lookupUrl: string; indexUrl: string; addCustomerUrl: string | null; firstServiceUrl: string | null; job?: Editing;
    /** The note a new job begins with when it comes from a received file or a saved quote. */
    start?: { kind: 'file' | 'quote'; notes: string } | null;
    /** Whether this person may make a bill and take money, so a new job can be billed as it is saved. */
    billing: boolean };

const toItems = (lines: Line[]) => lines.map(({ service, quantity, price }) => ({ service_id: service.id, quantity, quoted_price: price }));

/** The time of day a deadline gets when only its date is picked. */
const evening = '18:00';
/** Today's date in Dhaka, which has no daylight saving. */
const dhakaToday = () => new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 10);

/** The deadline as a date and a time of day, each picked on its own. `value` is what a datetime-local box would hold. */
function Deadline({ value, onChange, disabled, error }: { value: string; onChange: (value: string) => void; disabled: boolean; error?: string }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const [day, setDay] = useState(value.slice(0, 10));
    const [time, setTime] = useState(value.slice(11, 16));

    function set(nextDay: string, nextTime: string) {
        setDay(nextDay);
        setTime(nextTime);
        onChange(nextDay === '' ? '' : nextDay + 'T' + (nextTime || evening));
    }

    return (
        <fieldset className="min-w-0 space-y-1">
            <legend className="font-semibold">{copy.due} <span className="text-sm font-normal text-muted">{copy.dhaka}</span></legend>
            <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-2">
                <input id="due_at" type="date" aria-label={copy.day} className={fieldControl} value={day} readOnly={disabled} {...fieldError('due_at', error)}
                    onChange={(event) => set(event.currentTarget.value, event.currentTarget.value !== '' && time === '' ? evening : time)}
                    onBlur={() => { if (day === '') setTime(''); }} />
                <input id="due_time" type="time" aria-label={copy.time} className={fieldControl} value={time} readOnly={disabled}
                    onChange={(event) => set(day === '' && event.currentTarget.value !== '' ? dhakaToday() : day, event.currentTarget.value)}
                    onBlur={() => { if (day !== '' && time === '') setTime(evening); }} />
            </div>
            {error && <p id="due_at-error" role="alert" className="text-sm text-danger">{error}</p>}
        </fieldset>
    );
}

export default function JobCreate({ shop, branchId, submission, customer, catalog, storeUrl, lookupUrl, indexUrl, addCustomerUrl, firstServiceUrl, job, start, billing }: Props) {
    const { locale, links } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    // On a job being corrected the service carries the price agreed for it.
    const [agreed] = useState<Line[]>(() => (job?.lines ?? []).map((line) => ({ ...line, price: line.service.price })));
    const form = useForm<Draft>({ branch_id: branchId, submission, customer_id: customer?.id ?? null,
        priority: job?.priority ?? 'normal', due_at: job?.due_at ?? '', notes: job?.notes ?? start?.notes ?? '', version: job?.version ?? 1, items: toItems(agreed), ...startingMoney });
    const [chosen, setChosen] = useState(customer);
    const [lines, setLines] = useState<Line[]>(agreed);
    const [billOn, setBillOn] = useState(false);
    useDraftConfirmation(form.isDirty, copy.leave);
    const failures = form.errors as Record<string, string>;
    // What is not said beside the thing it is about.
    const errors = Object.entries(failures).filter(([key]) => !key.startsWith('items.') && !['priority', 'due_at', 'notes', 'customer_id', 'received', 'reference'].includes(key));
    const amounts = lines.map(({ quantity, price }) => typedAmount(quantity, price));
    const total = sumAmounts(amounts);
    const money: BillMoneyValue = { received: form.data.received, rest: form.data.rest, method: form.data.method, reference: form.data.reference };
    const billable = billing && !job;
    const billNow = billable && billOn;
    const unreadable = billNow && (total === null || settle(total, money.received ?? decimalText(total), money.rest) === null);
    const serviceName = (service: ServiceChoice) => locale === 'bn' ? service.name_bn : service.name_en ?? service.name_bn;
    const rows: ScreenLine[] = lines.map(({ service, quantity, price }, index) => (
        { key: String(service.id), name: serviceName(service), typed: false, unit: service.unit, quantity, price, amount: amounts[index] }
    ));

    function changeLines(next: Line[]) {
        setLines(next);
        form.setData('items', toItems(next));
    }

    function add(service: ServiceChoice) {
        // A service taken off and put back keeps the price agreed for this job.
        const before = agreed.find((line) => line.service.id === service.id);
        changeLines([...lines, { service, quantity: '1', price: before?.price ?? service.price }]);
    }

    function choose(entry: CustomerChoice | null) {
        setChosen(entry);
        form.setData('customer_id', entry?.id ?? null);
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const { due_at: due } = form.data;
        // Dhaka has no daylight saving, so its offset can be written out.
        if (form.processing || !lines.length || unreadable) return;
        if (due !== '' && due !== (job?.due_at ?? '') && new Date(due + ':00+06:00').getTime() < Date.now() && !(await askConfirm(copy.pastDue))) return;
        const sales = salesCopy[locale];
        if (billNow && !(await askConfirm(`${sales.confirmCounter} ${taka(decimalText(total!), locale)}\n${moneySummary(money, total!, locale)}\n${sales.confirmed}`))) return;
        form.transform(({ received: _received, rest: _rest, method: _method, reference: _reference, ...data }) =>
            billNow ? { ...data, expected_total: decimalText(total!), ...moneyFields(money, total!) } : data);
        form.submit(job ? 'put' : 'post', storeUrl, { preserveScroll: true });
    }

    return (
        <JobLayout plain shop={shop} title={job ? copy.editJob : copy.newJob} backUrl={job ? job.url : indexUrl}
            back={job ? job.url : links.dashboard} backLabel={job ? job.number + ' · ' + copy.backToJob : copy.back}
            actions={<LinkButton href={indexUrl} icon="list">{copy.jobs}</LinkButton>}>
            {job && <p className="text-sm text-slate-700">{copy.keptPrice}</p>}
            {start && <p className="rounded-control bg-slate-100 p-3 text-sm text-slate-800">{start.kind === 'file' ? copy.fromFile : copy.fromQuote}</p>}
            <div className={screenGrid}>
                <CustomerPanel url={lookupUrl} chosen={chosen} choose={choose} addUrl={addCustomerUrl} disabled={form.processing} error={failures.customer_id} />
                <form onSubmit={submit} className="contents">
                    <Panel icon="grid" title={copy.services}>
                        {catalog.entries.length === 0 ? <NoServiceYet url={firstServiceUrl} />
                            : <ServicePicker url={lookupUrl} initial={catalog} add={add} disabled={form.processing || lines.length >= 20}
                                taken={(id) => lines.some((line) => line.service.id === id)} />}
                        <AddedHeading count={lines.length} />
                        <LineTable lines={rows} errors={failures} disabled={form.processing}
                            change={(index, part) => changeLines(lines.map((line, position) => position === index ? { ...line, ...part } : line))}
                            remove={(index) => changeLines(lines.filter((_line, position) => position !== index))} />
                        {lines.length === 20 && <p className="text-sm text-muted">{copy.itemLimit}</p>}
                        <ManagementField id="notes" label={copy.notes} error={form.errors.notes}>
                            <textarea id="notes" className={fieldControl + ' py-2'} rows={3} maxLength={2000} readOnly={form.processing} placeholder={copy.notesHint}
                                value={form.data.notes} onChange={(event) => form.setData('notes', event.currentTarget.value)} {...fieldError('notes', form.errors.notes)} />
                        </ManagementField>
                    </Panel>
                    <div className={screenSide}>
                        <Panel icon="clipboard" title={copy.details}>
                            <div role="group" aria-label={copy.priorityLabel} className="space-y-1">
                                <p aria-hidden="true" className="font-semibold">{copy.priorityLabel}</p>
                                <div className="grid grid-cols-2 gap-2">
                                    {(['normal', 'urgent'] as const).map((priority) => <button key={priority} type="button" className={choiceButton} disabled={form.processing}
                                        aria-pressed={form.data.priority === priority} onClick={() => form.setData('priority', priority)}>
                                        <IconLabel icon={priority === 'normal' ? 'check' : 'bolt'}>{copy.priority[priority]}</IconLabel>
                                    </button>)}
                                </div>
                                {form.errors.priority && <p role="alert" className="text-sm text-danger">{form.errors.priority}</p>}
                            </div>
                            <Deadline value={form.data.due_at} onChange={(value) => form.setData('due_at', value)} disabled={form.processing} error={form.errors.due_at} />
                        </Panel>
                        <BillSummary lines={rows} total={total}>
                            {billable && <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
                                <span id="bill-now" className="font-semibold">{copy.billNow}</span>
                                <button type="button" role="switch" aria-checked={billOn} aria-labelledby="bill-now" disabled={form.processing} onClick={() => setBillOn(!billOn)}
                                    className="group grid h-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-blue-700">
                                    <span className="flex h-7 w-13 rounded-full bg-slate-300 p-0.5 group-aria-checked:bg-blue-700">
                                        <span className="size-6 rounded-full bg-white shadow transition-transform group-aria-checked:translate-x-6" />
                                    </span>
                                </button>
                            </div>}
                            {billNow && total !== null && lines.length > 0 && <BillMoney total={total} value={money} errors={failures} disabled={form.processing} locale={locale}
                                onChange={(value) => form.setData({ ...form.data, ...value })} />}
                            {errors.length > 0 && <ul role="alert" className="list-disc ps-5 text-sm text-danger">
                                {errors.map(([key, error]) => <li key={key}>{error}</li>)}
                            </ul>}
                            <button className={primaryButton + ' w-full text-lg'} type="submit" disabled={form.processing || !lines.length || unreadable}>
                                <IconLabel icon="check">{form.processing ? copy.saving : job ? copy.saveChanges : billNow ? copy.saveAndBill : copy.save}</IconLabel>
                            </button>
                        </BillSummary>
                    </div>
                </form>
            </div>
        </JobLayout>
    );
}
