import { Link, useForm, useHttp, usePage } from '@inertiajs/react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import InventoryLayout, { inventoryCopy, type InventoryLinks, type StockUnit } from '../layouts/inventory';
import { jobButton, jobCopy, type JobShop, type Options } from '../layouts/jobs';
import { fieldControl, fieldError, ManagementField, shopName, type Names } from '../layouts/ShopManagementLayout';
import { askConfirm } from '../layouts/confirm';
import { IconLabel } from '../layouts/ui';

type Supplier = { id: number; name: string };
type Product = Names & { id: number; sku: string; unit: StockUnit };
type Item = { product_id: number; quantity: string; unit_cost: string; unit: StockUnit };
type Props = { shop: JobShop; nav: InventoryLinks; branchId: number; today: string; receivingKey: string;
    suppliers: Options<Supplier>; products: Options<Product>; lookupUrl: string; postUrl: string };

function PurchaseLookup<T extends { id: number }>({ type, initial, lookupUrl, disabled, choose, label }: {
    type: 'supplier' | 'product'; initial: Options<T>; lookupUrl: string;
    disabled: (entry: T) => boolean; choose: (entry: T) => void; label: (entry: T) => ReactNode;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = inventoryCopy[locale];
    const search = useHttp<{ type: 'supplier' | 'product'; term: string }, Options<T>>({ type, term: '' });
    const [results, setResults] = useState(initial);
    const [failed, setFailed] = useState(false);
    const id = `lookup-${type}`;

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setFailed(false);
        try {
            setResults(await search.post(lookupUrl));
        } catch {
            setFailed(true);
        }
    }

    return <section className="space-y-2 rounded-xl border border-slate-200 p-3">
        <form onSubmit={(event) => void submit(event)}>
            <label htmlFor={id} className="font-semibold">{copy[type]}</label>
            <div className="flex gap-2">
                <input id={id} className={fieldControl + ' min-w-0'} maxLength={160} autoComplete="off"
                    value={search.data.term} onChange={(event) => search.setData('term', event.currentTarget.value)} />
                <button type="submit" className={jobButton + ' mt-1'} disabled={search.processing}><IconLabel icon="search">{copy.search}</IconLabel></button>
            </div>
        </form>
        {failed && <p role="alert" className="text-red-800">{copy.searchFailed}</p>}
        {results.entries.length === 0 ? <p>{jobCopy[locale].noMatches}</p> : (
            <ul className="max-h-48 divide-y divide-slate-200 overflow-y-auto">
                {results.entries.map((entry) => <li key={entry.id} className="flex items-center justify-between gap-2 py-1">
                    <p className="min-w-0 wrap-anywhere">{label(entry)}</p>
                    <button type="button" className={jobButton + ' shrink-0'} disabled={disabled(entry)} onClick={() => choose(entry)}><IconLabel icon={type === 'supplier' ? 'check' : 'plus'}>
                        {type === 'supplier' ? copy.select : copy.addLine}
                    </IconLabel></button>
                </li>)}
            </ul>
        )}
        {results.hasMore && <p>{copy.more}</p>}
    </section>;
}

export default function PurchaseReceiveForm({ shop, nav, branchId, today, receivingKey, suppliers, products, lookupUrl, postUrl }: Props) {
    const { locale, errors, shopMenu } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = inventoryCopy[locale];
    const form = useForm<{ branch_id: number; supplier_id: number | null; received_on: string; reference: string; receiving_key: string; items: Item[] }>({
        branch_id: branchId, supplier_id: null, received_on: today, reference: '', receiving_key: receivingKey, items: [],
    });
    const [supplier, setSupplier] = useState<Supplier | null>(null);
    const [selected, setSelected] = useState<Product[]>([]);

    function editItem(id: number, field: 'quantity' | 'unit_cost', value: string) {
        form.setData('items', form.data.items.map((item) => item.product_id === id ? { ...item, [field]: value } : item));
    }

    function add(product: Product) {
        setSelected([...selected, product]);
        form.setData('items', [...form.data.items, { product_id: product.id, quantity: '1', unit_cost: '', unit: product.unit }]);
    }

    function remove(id: number) {
        setSelected(selected.filter((product) => product.id !== id));
        form.setData('items', form.data.items.filter((item) => item.product_id !== id));
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (supplier && form.data.items.length > 0 && !form.processing && await askConfirm(copy.confirmReceive)) {
            form.post(postUrl, { preserveScroll: true });
        }
    }

    return (
        <InventoryLayout shop={shop} nav={nav} tab="purchases" back={nav.purchases} title={copy.receive} error={errors.inventory ?? errors.branch_id ?? errors.receiving_key}>
            <p className="mb-3 rounded-lg bg-slate-100 p-3 text-sm text-slate-800">
                {copy.notInAccounts}
                {shopMenu?.urls.expenses && <> <Link href={shopMenu.urls.expenses} className={textLink}><IconLabel icon="cash">{copy.recordPayment}</IconLabel></Link></>}
            </p>
            <div className="grid gap-3 md:grid-cols-2">
                <PurchaseLookup type="supplier" initial={suppliers} lookupUrl={lookupUrl}
                    disabled={(entry) => form.processing || supplier?.id === entry.id}
                    choose={(entry) => { setSupplier(entry); form.setData('supplier_id', entry.id); }} label={(entry) => entry.name} />
                <PurchaseLookup type="product" initial={products} lookupUrl={lookupUrl} choose={add}
                    disabled={(entry) => form.processing || selected.length >= 20 || selected.some((product) => product.id === entry.id)}
                    label={(entry) => <>{shopName(entry, locale)} · {entry.sku}</>} />
            </div>
            <form onSubmit={submit} className="mt-4 space-y-3 rounded-xl border border-slate-200 p-3">
                {supplier && <p className="break-words font-semibold">{copy.supplier} · {supplier.name}</p>}
                {form.errors.supplier_id && <p role="alert" className="text-red-800">{form.errors.supplier_id}</p>}
                <ManagementField id="received_on" label={copy.receivedOn} error={form.errors.received_on}>
                    <input id="received_on" type="date" required max={today} className={fieldControl} value={form.data.received_on}
                        {...fieldError('received_on', form.errors.received_on)} onChange={(event) => form.setData('received_on', event.currentTarget.value)} />
                </ManagementField>
                <ManagementField id="reference" label={copy.reference} error={form.errors.reference}>
                    <input id="reference" maxLength={120} className={fieldControl} value={form.data.reference}
                        {...fieldError('reference', form.errors.reference)} onChange={(event) => form.setData('reference', event.currentTarget.value)} />
                </ManagementField>
                {form.errors.items && <p role="alert" className="text-red-800">{form.errors.items}</p>}
                {selected.length > 0 && <section>
                    <h2 className="font-semibold">{copy.purchaseItems}</h2>
                    <ul className="divide-y divide-slate-200">
                        {selected.map((product, index) => {
                            const item = form.data.items[index];
                            const qtyId = `quantity-${product.id}`;
                            const costId = `cost-${product.id}`;
                            return <li key={product.id} className="space-y-2 py-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="wrap-anywhere font-medium">{shopName(product, locale)} · {copy.units[product.unit]}</p>
                                    <button type="button" className={jobButton} disabled={form.processing} onClick={() => remove(product.id)}><IconLabel icon="trash">{copy.remove}</IconLabel></button>
                                </div>
                                {errors[`items.${index}.product_id`] && <p role="alert" className="text-red-800">{errors[`items.${index}.product_id`]}</p>}
                                {errors[`items.${index}.unit`] && <p role="alert" className="text-red-800">{errors[`items.${index}.unit`]}</p>}
                                <div className="grid grid-cols-2 gap-2">
                                    <ManagementField id={qtyId} label={copy.quantity} error={errors[`items.${index}.quantity`]}>
                                        <input id={qtyId} required inputMode="decimal" maxLength={13} className={fieldControl} value={item.quantity}
                                            {...fieldError(qtyId, errors[`items.${index}.quantity`])} onChange={(event) => editItem(product.id, 'quantity', event.currentTarget.value)} />
                                    </ManagementField>
                                    <ManagementField id={costId} label={copy.unitCost} error={errors[`items.${index}.unit_cost`]}>
                                        <input id={costId} required inputMode="decimal" maxLength={19} className={fieldControl} value={item.unit_cost}
                                            {...fieldError(costId, errors[`items.${index}.unit_cost`])} onChange={(event) => editItem(product.id, 'unit_cost', event.currentTarget.value)} />
                                    </ManagementField>
                                </div>
                            </li>;
                        })}
                    </ul>
                </section>}
                <button type="submit" className={primaryButton} disabled={form.processing || !supplier || selected.length === 0}><IconLabel icon="check">
                    {form.processing ? copy.saving : copy.receive}
                </IconLabel></button>
            </form>
        </InventoryLayout>
    );
}
