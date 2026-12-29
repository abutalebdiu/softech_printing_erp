import { useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import { askConfirm } from '../layouts/confirm';
import { JobLayout, jobButton, jobCopy, taka, type CustomerChoice, type JobShop, type Options, type Priority, type ServiceChoice } from '../layouts/jobs';
import { decimalText, lineAmount, sumAmounts } from '../layouts/lineTotal';
import NewCustomer from '../layouts/NewCustomer';
import Lookup, { NoServiceYet } from '../layouts/ServiceLookup';
import { fieldControl, fieldError, ManagementField } from '../layouts/ShopManagementLayout';
import { IconLabel } from '../layouts/ui';

type Line = { service: ServiceChoice; quantity: string };
type Draft = { branch_id: number; submission: string; customer_id: number | null; priority: Priority; due_at: string; notes: string;
    version: number; items: { service_id: number; quantity: string; quoted_price: string }[] };
/** Given when a job is being corrected rather than created. The price on each line is the one agreed for the job. */
type Editing = { number: string; url: string; version: number; priority: Priority; notes: string; due_at: string; lines: Line[] };
type Props = { shop: JobShop; branchId: number; submission: string; customer: CustomerChoice | null; catalog: Options<ServiceChoice>;
    storeUrl: string; lookupUrl: string; indexUrl: string; addCustomerUrl: string | null; firstServiceUrl: string | null; job?: Editing;
    /** The note a new job begins with when it comes from a received file or a saved quote. */
    start?: { kind: 'file' | 'quote'; notes: string } | null };

const toItems = (lines: Line[]) => lines.map(({ service, quantity }) => ({ service_id: service.id, quantity, quoted_price: service.price }));

export default function JobCreate({ shop, branchId, submission, customer, catalog, storeUrl, lookupUrl, indexUrl, addCustomerUrl, firstServiceUrl, job, start }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = jobCopy[locale];
    const form = useForm<Draft>({ branch_id: branchId, submission, customer_id: customer?.id ?? null,
        priority: job?.priority ?? 'normal', due_at: job?.due_at ?? '', notes: job?.notes ?? start?.notes ?? '', version: job?.version ?? 1, items: toItems(job?.lines ?? []) });
    const [chosen, setChosen] = useState(customer);
    const [lines, setLines] = useState<Line[]>(job?.lines ?? []);
    useDraftConfirmation(form.isDirty, copy.leave);
    const errors = Object.entries(form.errors).filter(([key]) => !['priority', 'due_at', 'notes'].includes(key));
    const amounts = lines.map(({ service, quantity }) => lineAmount(quantity, service.price));
    const total = sumAmounts(amounts);

    function changeLines(next: Line[]) {
        setLines(next);
        form.setData('items', toItems(next));
    }

    function add(service: ServiceChoice) {
        // A service taken off and put back keeps the price agreed for this job.
        const agreed = job?.lines.find((line) => line.service.id === service.id)?.service;
        changeLines([...lines, { service: agreed ?? service, quantity: '1' }]);
    }

    function choose(entry: CustomerChoice | null) {
        setChosen(entry);
        form.setData('customer_id', entry?.id ?? null);
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const { due_at: due } = form.data;
        // Dhaka has no daylight saving, so its offset can be written out.
        if (due !== '' && due !== (job?.due_at ?? '') && new Date(due + ':00+06:00').getTime() < Date.now() && !(await askConfirm(copy.pastDue))) return;
        form.submit(job ? 'put' : 'post', storeUrl, { preserveScroll: true });
    }

    const serviceName = (service: ServiceChoice) => locale === 'bn' ? service.name_bn : service.name_en ?? service.name_bn;

    return (
        <JobLayout shop={shop} title={job ? copy.editJob : copy.newJob} backUrl={job ? job.url : indexUrl} backLabel={job ? job.number + ' · ' + copy.backToJob : undefined}>
            {job && <p className="mb-3 text-sm text-slate-700">{copy.keptPrice}</p>}
            {start && <p className="mb-3 rounded-lg bg-slate-100 p-3 text-sm text-slate-800">{start.kind === 'file' ? copy.fromFile : copy.fromQuote}</p>}
            {catalog.entries.length === 0 && <NoServiceYet url={firstServiceUrl} />}
            <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                    <Lookup<CustomerChoice> type="customer" url={lookupUrl} select={choose}
                        disabled={(entry) => form.processing || chosen?.id === entry.id}
                        row={(entry) => <>{entry.name}{entry.phone && <bdi className="block text-slate-600">{entry.phone}</bdi>}</>} />
                    {addCustomerUrl && <NewCustomer url={addCustomerUrl} select={choose} />}
                </div>
                <Lookup type="service" url={lookupUrl} initial={catalog} select={add}
                    disabled={(entry) => form.processing || lines.length >= 20 || lines.some((line) => line.service.id === entry.id)}
                    row={(entry) => <>{serviceName(entry)} <span className="block text-slate-600">{entry.code} · {taka(entry.price, locale)}</span></>} />
            </div>
            <form onSubmit={submit} className="mt-5 space-y-4">
                <div className="flex flex-wrap items-center gap-x-3">
                    <span className="font-semibold">{copy.customer}</span>
                    <span>{chosen?.name ?? copy.walkIn}</span>
                    {chosen && <button type="button" className={textLink} disabled={form.processing} onClick={() => choose(null)}><IconLabel icon="trash">{copy.remove}</IconLabel></button>}
                </div>
                {lines.length > 0 && <section className="rounded-xl border border-slate-200 p-3">
                    <h2 className="font-semibold">{copy.selected}</h2>
                    <ul className="divide-y divide-slate-200">
                        {lines.map(({ service, quantity }, index) => <li key={service.id} className="flex flex-wrap items-end justify-between gap-3 py-2">
                            <div className="min-w-0 grow">
                                <p className="wrap-anywhere font-medium">{serviceName(service)}</p>
                                <p className="text-sm text-slate-600">{taka(service.price, locale)} · {copy.units[service.unit as keyof typeof copy.units] ?? service.unit}</p>
                            </div>
                            <label className="w-25 text-sm">{copy.quantity}
                                <input id={`items.${index}.quantity`} className={fieldControl} inputMode={service.unit === 'hour' ? 'decimal' : 'numeric'} required maxLength={10} readOnly={form.processing}
                                    aria-invalid={!!(form.errors as Record<string, string>)[`items.${index}.quantity`]}
                                    value={quantity} onChange={(event) => {
                                        const value = event.currentTarget.value;
                                        changeLines(lines.map((line, position) => position === index ? { ...line, quantity: value } : line));
                                    }} />
                            </label>
                            {amounts[index] !== null && <bdi className="min-w-20 text-end font-semibold">{taka(decimalText(amounts[index]), locale)}</bdi>}
                            <button type="button" className={jobButton} disabled={form.processing}
                                onClick={() => changeLines(lines.filter((line) => line.service.id !== service.id))}><IconLabel icon="trash">{copy.remove}</IconLabel></button>
                        </li>)}
                    </ul>
                    {total !== null && <p className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-2 font-semibold">
                        <span>{copy.amount}</span><bdi>{taka(decimalText(total), locale)}</bdi>
                    </p>}
                </section>}
                {lines.length === 20 && <p className="text-sm text-slate-600">{copy.itemLimit}</p>}
                <div className="grid gap-3 sm:grid-cols-2">
                    <ManagementField id="priority" label={copy.priorityLabel} error={form.errors.priority}>
                        <select id="priority" className={fieldControl} disabled={form.processing} value={form.data.priority}
                            onChange={(event) => form.setData('priority', event.currentTarget.value as Priority)} {...fieldError('priority', form.errors.priority)}>
                            <option value="normal">{copy.priority.normal}</option><option value="urgent">{copy.priority.urgent}</option>
                        </select>
                    </ManagementField>
                    <ManagementField id="due_at" label={copy.due + ' · ' + copy.dhaka} error={form.errors.due_at}>
                        <input id="due_at" className={fieldControl} type="datetime-local" readOnly={form.processing}
                            value={form.data.due_at} onChange={(event) => form.setData('due_at', event.currentTarget.value)} {...fieldError('due_at', form.errors.due_at)} />
                    </ManagementField>
                </div>
                <ManagementField id="notes" label={copy.notes} error={form.errors.notes}>
                    <textarea id="notes" className={fieldControl + ' py-2'} rows={3} maxLength={2000} readOnly={form.processing}
                        value={form.data.notes} onChange={(event) => form.setData('notes', event.currentTarget.value)} {...fieldError('notes', form.errors.notes)} />
                </ManagementField>
                {errors.length > 0 && <ul role="alert" className="list-disc ps-5 text-sm text-red-800">
                    {errors.map(([key, error]) => <li key={key}>{error}</li>)}
                </ul>}
                <button className={primaryButton} type="submit" disabled={form.processing || !lines.length}><IconLabel icon="check">{form.processing ? copy.saving : job ? copy.saveChanges : copy.save}</IconLabel></button>
            </form>
        </JobLayout>
    );
}
