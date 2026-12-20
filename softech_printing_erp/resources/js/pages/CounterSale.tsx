import { Link, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { jobButton, jobCopy, taka, type CustomerChoice, type JobShop, type Options, type ServiceChoice } from '../layouts/jobs';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';
import ServiceLookup from '../layouts/ServiceLookup';
import { fieldControl, fieldError, ManagementField, shopName } from '../layouts/ShopManagementLayout';

type Item = { service_id: number; quantity: string; quoted_price: string; quoted_unit: string };
type Props = { shop: JobShop; branchId: number; submission: string; catalog: Options<ServiceChoice>; lookupUrl: string; postUrl: string; invoicesUrl: string };

function lineTotal(item: Item): bigint | null {
    const input = item.quantity.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    if (!/^[0-9]{1,6}(?:\.[0-9]{1,3})?$/.test(input)) return null;
    const [whole, fraction = ''] = input.split('.');
    const thousandths = BigInt(whole + fraction.padEnd(3, '0'));
    if (thousandths === 0n) return null;

    return (BigInt(item.quoted_price.replace('.', '')) * thousandths + 500n) / 1000n;
}

function decimal(amount: bigint) {
    return `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`;
}

export default function CounterSale({ shop, branchId, submission, catalog, lookupUrl, postUrl, invoicesUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const jobs = jobCopy[locale];
    const [customer, setCustomer] = useState<CustomerChoice | null>(null);
    const [services, setServices] = useState<ServiceChoice[]>([]);
    const form = useForm<{ branch_id: number; submission: string; customer_id: number | null; items: Item[] }>({ branch_id: branchId, submission, customer_id: null, items: [] });
    const totals = form.data.items.map(lineTotal);
    const total = totals.reduce<bigint | null>((sum, line) => sum === null || line === null ? null : sum + line, 0n);

    function chooseCustomer(entry: CustomerChoice | null) {
        setCustomer(entry);
        form.setData('customer_id', entry?.id ?? null);
    }

    function add(service: ServiceChoice) {
        setServices([...services, service]);
        form.setData('items', [...form.data.items, { service_id: service.id, quantity: '1', quoted_price: service.price, quoted_unit: service.unit }]);
    }

    function remove(id: number) {
        setServices(services.filter((service) => service.id !== id));
        form.setData('items', form.data.items.filter((item) => item.service_id !== id));
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing && total !== null && services.length > 0 && window.confirm(`${copy.confirmCounter} ${taka(decimal(total), locale)}`)) {
            form.post(postUrl, { preserveScroll: true });
        }
    }

    return <SalesInvoiceLayout shop={shop} title={copy.counterSale} error={errors.invoice ?? errors.branch_id ?? errors.submission ?? errors.items}>
        <Link className={textLink} href={invoicesUrl}>{copy.invoices}</Link>
        <div className="grid gap-3 md:grid-cols-2">
            <ServiceLookup type="service" url={lookupUrl} initial={catalog} select={add}
                disabled={(entry) => form.processing || services.length >= 20 || services.some((service) => service.id === entry.id)}
                row={(entry) => <>{shopName(entry, locale)}<span className="block text-slate-600">{entry.code} · {taka(entry.price, locale)}</span></>} />
            <ServiceLookup<CustomerChoice> type="customer" url={lookupUrl} requireTerm select={chooseCustomer} disabled={(entry) => form.processing || customer?.id === entry.id}
                row={(entry) => <>{entry.name}{entry.phone && <bdi className="block text-slate-600">{entry.phone}</bdi>}</>} />
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{customer?.name ?? jobs.walkIn}</span>
                {customer && <button className={textLink} type="button" disabled={form.processing} onClick={() => chooseCustomer(null)}>{jobs.remove}</button>}
            </div>
            {errors.customer_id && <p role="alert" className="text-red-800">{errors.customer_id}</p>}
            {services.length > 0 && <ul className="divide-y divide-slate-200">
                {services.map((service, index) => {
                    const id = `counter-quantity-${service.id}`;
                    const quantityError = errors[`items.${index}.quantity`];
                    const lineError = errors[`items.${index}.service_id`] ?? errors[`items.${index}.quoted_price`] ?? errors[`items.${index}.quoted_unit`];
                    const amount = totals[index];

                    return <li key={service.id} className="space-y-2 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <p className="wrap-anywhere font-medium">{shopName(service, locale)}</p>
                                <p className="text-sm text-slate-700">{taka(service.price, locale)} · {jobs.units[service.unit as keyof typeof jobs.units] ?? service.unit}</p>
                            </div>
                            <button type="button" className={jobButton} disabled={form.processing} onClick={() => remove(service.id)}>{jobs.remove}</button>
                        </div>
                        {lineError && <p role="alert" className="text-red-800">{lineError}</p>}
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <ManagementField id={id} label={`${jobs.quantity} · ${shopName(service, locale)}`} error={quantityError}>
                                <input id={id} required inputMode="decimal" maxLength={10} className={fieldControl} value={form.data.items[index].quantity}
                                    readOnly={form.processing} {...fieldError(id, quantityError)} onChange={(event) => {
                                        const quantity = event.currentTarget.value;
                                        form.setData('items', form.data.items.map((item) => item.service_id === service.id ? { ...item, quantity } : item));
                                    }} />
                            </ManagementField>
                            {amount !== null && <bdi className="font-semibold">{taka(decimal(amount), locale)}</bdi>}
                        </div>
                    </li>;
                })}
            </ul>}
            {services.length === 20 && <p className="text-sm text-slate-700">{jobs.itemLimit}</p>}
            {services.length > 0 && total !== null && <p className="flex flex-wrap justify-between gap-2 font-semibold">
                <span>{jobs.amount}</span><bdi>{taka(decimal(total), locale)}</bdi>
            </p>}
            <button type="submit" className={primaryButton} disabled={form.processing || services.length === 0 || total === null}>
                {form.processing ? copy.issuing : copy.issue}
            </button>
        </form>
    </SalesInvoiceLayout>;
}
