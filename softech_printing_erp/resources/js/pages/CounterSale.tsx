import { Link, useForm, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import BillMoney, { moneyFields, moneySummary, startingMoney, type BillMoneyValue } from '../layouts/BillMoney';
import { AddedHeading, BillSummary, CustomerPanel, LineTable, Panel, screenGrid, screenSide, ServicePicker, type ScreenLine } from '../layouts/BillScreen';
import { jobButton, jobCopy, taka, type CustomerChoice, type JobShop, type Options, type ServiceChoice } from '../layouts/jobs';
import { decimalText as decimal, sumAmounts } from '../layouts/lineTotal';
import { LinkButton } from '../layouts/page';
import SalesInvoiceLayout, { salesCopy } from '../layouts/SalesInvoiceLayout';
import { shopName } from '../layouts/ShopManagementLayout';
import { askConfirm } from '../layouts/confirm';
import { settle } from '../layouts/settlement';
import { IconLabel } from '../layouts/ui';
import { lineTotal, poisha, typedAmount, wholeCount } from '../transfer/billMath';

/** A line of the bill: a service from the shop's list, or one typed here (no `service`) with its own name and price. */
type Line = { key: string; service: ServiceChoice | null; label: string; quantity: string; price: string };
type Props = { shop: JobShop; branchId: number; submission: string; catalog: Options<ServiceChoice>; lookupUrl: string; postUrl: string; invoicesUrl: string; addCustomerUrl: string | null; firstServiceUrl: string | null };

const lineCopy = {
    bn: {
        typeIn: 'হাতে লিখে যোগ করুন', noList: 'দোকানে সার্ভিসের তালিকা নেই। হাতে লিখে বিল করুন।',
        addList: 'সার্ভিসের তালিকা বানান', incomplete: 'সব লাইনে নাম, পরিমাণ আর দর দিন।',
    },
    en: {
        typeIn: 'Type it in', noList: 'The shop has no service list. Type the lines in to make the bill.',
        addList: 'Make a service list', incomplete: 'Give a name, a quantity and a rate on every line.',
    },
};

const typedLine = (number: number): Line => ({ key: 'typed-' + number, service: null, label: '', quantity: '1', price: '' });

export default function CounterSale({ shop, branchId, submission, catalog, lookupUrl, postUrl, invoicesUrl, addCustomerUrl, firstServiceUrl }: Props) {
    const { locale, links, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = salesCopy[locale];
    const jobs = jobCopy[locale];
    const words = lineCopy[locale];
    const hasList = catalog.entries.length > 0;
    const [customer, setCustomer] = useState<CustomerChoice | null>(null);
    const [typedCount, setTypedCount] = useState(1);
    // With no service list there is only typing, so the first line is ready to be filled in.
    const form = useForm<{ branch_id: number; submission: string; customer_id: number | null; items: Line[] } & BillMoneyValue>({
        branch_id: branchId, submission, customer_id: null, items: hasList ? [] : [typedLine(0)], ...startingMoney,
    });
    const lines = form.data.items;
    const amounts = lines.map((line) => line.service ? typedAmount(line.quantity, line.price) : lineTotal(line.quantity, line.price));
    const total = sumAmounts(amounts);
    const named = lines.every((line) => line.service !== null || line.label.trim() !== '');
    const complete = lines.length > 0 && named && total !== null;
    const money: BillMoneyValue = { received: form.data.received, rest: form.data.rest, method: form.data.method, reference: form.data.reference };
    const figures = total === null ? null : settle(total, money.received ?? decimal(total), money.rest);
    const usable = complete && figures !== null;
    // What is not said beside the thing it is about.
    const refusals = Object.entries(errors).filter(([key]) => !key.startsWith('items.') && !['customer_id', 'received', 'reference'].includes(key));
    const full = lines.length >= 20;
    const rows: ScreenLine[] = lines.map((line, index) => ({
        key: line.key, name: line.service ? shopName(line.service, locale) : line.label, typed: line.service === null,
        unit: line.service?.unit ?? null, quantity: line.quantity, price: line.price, amount: amounts[index],
    }));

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

    function change(index: number, { name, ...part }: { name?: string; quantity?: string; price?: string }) {
        form.setData('items', lines.map((line, position) => position === index ? { ...line, ...part, ...(name === undefined ? {} : { label: name }) } : line));
    }

    function remove(index: number) {
        form.setData('items', lines.filter((_line, position) => position !== index));
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing && usable && await askConfirm(`${copy.confirmCounter} ${taka(decimal(total), locale)}\n${moneySummary(money, total, locale)}`)) {
            form.transform((data) => ({
                ...data,
                ...moneyFields(money, total),
                items: data.items.map((line) => line.service
                    ? { service_id: line.service.id, quantity: line.quantity, quoted_price: decimal(poisha(line.price)!), quoted_unit: line.service.unit }
                    : { label: line.label.trim(), quantity: String(wholeCount(line.quantity)), quoted_price: decimal(poisha(line.price)!) }),
            }));
            form.post(postUrl, { preserveScroll: true });
        }
    }

    return <SalesInvoiceLayout plain shop={shop} title={copy.counterSale} back={links.dashboard} backLabel={jobs.back}
        actions={<LinkButton href={invoicesUrl} icon="receipt">{copy.invoices}</LinkButton>}>
        <div className={screenGrid}>
            <CustomerPanel url={lookupUrl} chosen={customer} choose={chooseCustomer} addUrl={addCustomerUrl} disabled={form.processing} error={errors.customer_id} />
            <form onSubmit={submit} className="contents">
                <Panel icon="grid" title={jobs.services}>
                    {hasList ? <ServicePicker url={lookupUrl} initial={catalog} add={add} disabled={form.processing || full}
                        taken={(id) => lines.some((line) => line.service?.id === id)} />
                        : <p className="text-muted">{words.noList} {firstServiceUrl && <Link href={firstServiceUrl} className={textLink}><IconLabel icon="list">{words.addList}</IconLabel></Link>}</p>}
                    <AddedHeading count={lines.length} />
                    <LineTable lines={rows} change={change} remove={remove} errors={errors} disabled={form.processing} />
                    <button type="button" className={jobButton + ' w-full'} disabled={form.processing || full} onClick={addTyped}><IconLabel icon="plus">{words.typeIn}</IconLabel></button>
                    {full && <p className="text-sm text-muted">{jobs.itemLimit}</p>}
                    {lines.length > 0 && !complete && <p className="text-sm text-muted">{words.incomplete}</p>}
                </Panel>
                <div className={screenSide}>
                    <BillSummary lines={rows} total={total}>
                        {lines.length > 0 && total !== null && <BillMoney total={total} value={money} errors={errors} disabled={form.processing} locale={locale}
                            onChange={(value) => form.setData({ ...form.data, ...value })} />}
                        {refusals.length > 0 && <ul role="alert" className="list-disc ps-5 text-sm text-danger">
                            {refusals.map(([key, error]) => <li key={key}>{error}</li>)}
                        </ul>}
                        <button type="submit" className={primaryButton + ' w-full text-lg'} disabled={form.processing || !usable}>
                            <IconLabel icon="check">{form.processing ? copy.issuing : copy.issue}</IconLabel>
                        </button>
                    </BillSummary>
                </div>
            </form>
        </div>
    </SalesInvoiceLayout>;
}
