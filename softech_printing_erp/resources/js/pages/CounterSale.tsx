import { Link, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, jobCopy, taka, type CustomerChoice, type JobShop, type Options, type ServiceChoice } from '../layouts/jobs';
import { decimalText as decimal, lineAmount, sumAmounts } from '../layouts/lineTotal';
import NewCustomer from '../layouts/NewCustomer';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';
import ServiceLookup from '../layouts/ServiceLookup';
import { fieldControl, fieldError, ManagementField, shopName } from '../layouts/ShopManagementLayout';
import { askConfirm } from '../layouts/confirm';
import { Notice, IconLabel } from '../layouts/ui';
import { lineTotal, poisha, wholeCount } from '../transfer/billMath';

/** A line of the bill: a service from the shop's list, or one typed here (no `service`) with its own name and price. */
type Line = { key: string; service: ServiceChoice | null; label: string; quantity: string; price: string };
type Props = { shop: JobShop; branchId: number; submission: string; catalog: Options<ServiceChoice>; lookupUrl: string; postUrl: string; invoicesUrl: string; addCustomerUrl: string | null; firstServiceUrl: string | null };

const lineCopy = {
    bn: {
        typeIn: 'হাতে লিখে যোগ করুন', what: 'কী বিক্রি করছেন', rate: 'দর', noList: 'দোকানে সার্ভিসের তালিকা নেই। হাতে লিখে বিল করুন।',
        addList: 'সার্ভিসের তালিকা বানান', incomplete: 'সব লাইনে নাম, পরিমাণ আর দর দিন।',
    },
    en: {
        typeIn: 'Type it in', what: 'What are you selling', rate: 'Rate', noList: 'The shop has no service list. Type the lines in to make the bill.',
        addList: 'Make a service list', incomplete: 'Give a name, a quantity and a rate on every line.',
    },
};

const typedLine = (number: number): Line => ({ key: 'typed-' + number, service: null, label: '', quantity: '1', price: '' });

export default function CounterSale({ shop, branchId, submission, catalog, lookupUrl, postUrl, invoicesUrl, addCustomerUrl, firstServiceUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const jobs = jobCopy[locale];
    const words = lineCopy[locale];
    const hasList = catalog.entries.length > 0;
    const [customer, setCustomer] = useState<CustomerChoice | null>(null);
    const [typedCount, setTypedCount] = useState(1);
    // With no service list there is only typing, so the first line is ready to be filled in.
    const form = useForm<{ branch_id: number; submission: string; customer_id: number | null; items: Line[] }>({
        branch_id: branchId, submission, customer_id: null, items: hasList ? [] : [typedLine(0)],
    });
    const lines = form.data.items;
    const amounts = lines.map((line) => line.service ? lineAmount(line.quantity, line.service.price) : lineTotal(line.quantity, line.price));
    const total = sumAmounts(amounts);
    const named = lines.every((line) => line.service !== null || line.label.trim() !== '');
    const usable = lines.length > 0 && named && total !== null;
    const full = lines.length >= 20;

    function chooseCustomer(entry: CustomerChoice | null) {
        setCustomer(entry);
        form.setData('customer_id', entry?.id ?? null);
    }

    function add(service: ServiceChoice) {
        form.setData('items', [...lines, { key: 'service-' + service.id, service, label: '', quantity: '1', price: service.price }]);
    }

    function addTyped() {
        form.setData('items', [...lines, typedLine(typedCount)]);
        setTypedCount(typedCount + 1);
    }

    function change(key: string, part: Partial<Line>) {
        form.setData('items', lines.map((line) => line.key === key ? { ...line, ...part } : line));
    }

    function remove(key: string) {
        form.setData('items', lines.filter((line) => line.key !== key));
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing && usable && await askConfirm(`${copy.confirmCounter} ${taka(decimal(total), locale)}`)) {
            form.transform((data) => ({
                ...data,
                items: data.items.map((line) => line.service
                    ? { service_id: line.service.id, quantity: line.quantity, quoted_price: line.service.price, quoted_unit: line.service.unit }
                    : { label: line.label.trim(), quantity: String(wholeCount(line.quantity)), quoted_price: decimal(poisha(line.price)!) }),
            }));
            form.post(postUrl, { preserveScroll: true });
        }
    }

    return <SalesInvoiceLayout shop={shop} title={copy.counterSale} error={errors.invoice ?? errors.branch_id ?? errors.submission ?? errors.items}>
        <Link className={textLink} href={invoicesUrl}><IconLabel icon="receipt">{copy.invoices}</IconLabel></Link>
        {!hasList && <Notice tone="neutral" spaced>
            {words.noList} {firstServiceUrl && <Link href={firstServiceUrl} className={textLink}><IconLabel icon="list">{words.addList}</IconLabel></Link>}
        </Notice>}
        <div className="grid gap-3 md:grid-cols-2">
            {hasList && <ServiceLookup type="service" url={lookupUrl} initial={catalog} select={add}
                disabled={(entry) => form.processing || full || lines.some((line) => line.service?.id === entry.id)}
                row={(entry) => <>{shopName(entry, locale)}<span className="block text-slate-600">{entry.code} · {taka(entry.price, locale)}</span></>} />}
            <div className="space-y-2">
                <ServiceLookup<CustomerChoice> type="customer" url={lookupUrl} requireTerm select={chooseCustomer} disabled={(entry) => form.processing || customer?.id === entry.id}
                    row={(entry) => <>{entry.name}{entry.phone && <bdi className="block text-slate-600">{entry.phone}</bdi>}</>} />
                {addCustomerUrl && <NewCustomer url={addCustomerUrl} select={chooseCustomer} />}
            </div>
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{customer?.name ?? jobs.walkIn}</span>
                {customer && <button className={textLink} type="button" disabled={form.processing} onClick={() => chooseCustomer(null)}><IconLabel icon="trash">{jobs.remove}</IconLabel></button>}
            </div>
            {errors.customer_id && <p role="alert" className="text-red-800">{errors.customer_id}</p>}
            {lines.length > 0 && <ul className="divide-y divide-slate-200">
                {lines.map((line, index) => {
                    const service = line.service;
                    const error = (field: string) => errors[`items.${index}.${field}`];
                    const nameId = `counter-name-${line.key}`;
                    const quantityId = `counter-quantity-${line.key}`;
                    const priceId = `counter-price-${line.key}`;
                    const lineError = error('service_id') ?? error('quoted_unit') ?? (service ? error('quoted_price') : undefined);
                    const amount = amounts[index];
                    const quantity = (
                        <input id={quantityId} required inputMode={service?.unit === 'hour' ? 'decimal' : 'numeric'} maxLength={10} className={fieldControl} value={line.quantity}
                            readOnly={form.processing} {...fieldError(quantityId, error('quantity'))}
                            onChange={(event) => change(line.key, { quantity: event.currentTarget.value })} />
                    );
                    const removeButton = <button type="button" className={jobButton + ' shrink-0'} disabled={form.processing} onClick={() => remove(line.key)}><IconLabel icon="trash">{jobs.remove}</IconLabel></button>;

                    return <li key={line.key} className="space-y-2 py-2">
                        {service ? <>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <p className="wrap-anywhere font-medium">{shopName(service, locale)}</p>
                                    <p className="text-sm text-slate-700">{taka(service.price, locale)} · {jobs.units[service.unit as keyof typeof jobs.units] ?? service.unit}</p>
                                </div>
                                {removeButton}
                            </div>
                            {lineError && <p role="alert" className="text-red-800">{lineError}</p>}
                            <div className="flex flex-wrap items-end justify-between gap-2">
                                <ManagementField id={quantityId} label={`${jobs.quantity} · ${shopName(service, locale)}`} error={error('quantity')}>{quantity}</ManagementField>
                                {amount !== null && <bdi className="font-semibold">{taka(decimal(amount), locale)}</bdi>}
                            </div>
                        </> : <>
                            <div className="flex items-end gap-2">
                                <div className="min-w-0 flex-1">
                                    <ManagementField id={nameId} label={words.what} error={error('label')}>
                                        <input id={nameId} required maxLength={200} autoComplete="off" className={fieldControl} value={line.label}
                                            readOnly={form.processing} {...fieldError(nameId, error('label'))}
                                            onChange={(event) => change(line.key, { label: event.currentTarget.value })} />
                                    </ManagementField>
                                </div>
                                {removeButton}
                            </div>
                            {lineError && <p role="alert" className="text-red-800">{lineError}</p>}
                            <div className="grid grid-cols-2 items-start gap-2 sm:max-w-sm">
                                <ManagementField id={quantityId} label={jobs.quantity} error={error('quantity')}>{quantity}</ManagementField>
                                <ManagementField id={priceId} label={words.rate} error={error('quoted_price')}>
                                    <input id={priceId} required inputMode="decimal" maxLength={12} className={fieldControl} value={line.price}
                                        readOnly={form.processing} {...fieldError(priceId, error('quoted_price'))}
                                        onChange={(event) => change(line.key, { price: event.currentTarget.value })} />
                                </ManagementField>
                            </div>
                            {amount !== null && <p className="text-right"><bdi className="font-semibold">{taka(decimal(amount), locale)}</bdi></p>}
                        </>}
                    </li>;
                })}
            </ul>}
            <button type="button" className={jobButton + ' w-full'} disabled={form.processing || full} onClick={addTyped}><IconLabel icon="plus">{words.typeIn}</IconLabel></button>
            {full && <p className="text-sm text-slate-700">{jobs.itemLimit}</p>}
            {lines.length > 0 && !usable && <p className="text-sm text-slate-700">{words.incomplete}</p>}
            {lines.length > 0 && total !== null && <p className="flex flex-wrap justify-between gap-2 font-semibold">
                <span>{jobs.amount}</span><bdi>{taka(decimal(total), locale)}</bdi>
            </p>}
            <button type="submit" className={primaryButton} disabled={form.processing || !usable}><IconLabel icon="check">
                {form.processing ? copy.issuing : copy.issue}
            </IconLabel></button>
        </form>
    </SalesInvoiceLayout>;
}
