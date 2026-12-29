import { Link, useForm, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { type Column } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import InventoryLayout, { inventoryCopy, inventoryQuantity, type InventoryLinks, type StockUnit } from '../layouts/inventory';
import type { JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { fieldControl, fieldError, ManagementField, shopName, type Names } from '../layouts/ShopManagementLayout';
import { askConfirm } from '../layouts/confirm';
import { IconLabel } from '../layouts/ui';

type StockAction = 'issue' | 'count';
type StockState = { onHand: string; revision: string };
type Movement = { id: number; kind: 'purchase_receipt' | 'purchase_void' | 'issue' | 'count_adjustment'; quantity: string; before: string | null;
    after: string | null; reason: string | null; date: string; receipt: { number: string; url: string } | null };
type Props = { shop: JobShop; nav: InventoryLinks; branchId: number; product: Names & { sku: string; unit: StockUnit };
    stock: StockState; submission: string; postUrl: string; movements: Page<Movement> };

export default function ProductStockMovements({ shop, nav, branchId, product, stock, submission, postUrl, movements }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = inventoryCopy[locale];
    const name = shopName(product, locale);
    const kind = { purchase_receipt: copy.received, purchase_void: copy.voided, issue: copy.issued, count_adjustment: copy.adjusted };
    const words = locale === 'bn' ? { date: 'তারিখ', kind: 'ধরন', note: 'কারণ বা রসিদ', change: 'পরিবর্তন' } : { date: 'Date', kind: 'Type', note: 'Reason or receipt', change: 'Change' };
    const quantity = (value: string | null) => value === null ? '—' : <bdi>{inventoryQuantity(value, locale)}</bdi>;
    const columns: Column<Movement>[] = [
        { id: 'date', header: words.date, cell: (movement) => <time className="whitespace-nowrap font-semibold" dateTime={movement.date}>{expenseDate(movement.date, locale)}</time> },
        { id: 'kind', header: words.kind, cell: (movement) => kind[movement.kind] },
        {
            id: 'note', header: words.note,
            cell: (movement) => <>
                {movement.reason && <span className="block wrap-anywhere">{movement.reason}</span>}
                {movement.receipt ? <Link className={textLink} href={movement.receipt.url}>{movement.receipt.number}</Link> : !movement.reason && '—'}
            </>,
        },
        { id: 'before', header: copy.before, end: true, cell: (movement) => quantity(movement.before) },
        { id: 'change', header: words.change, end: true, cell: (movement) => <bdi className="whitespace-nowrap font-semibold">{movement.quantity.startsWith('-') ? '' : '+'}{inventoryQuantity(movement.quantity, locale)} {copy.units[product.unit]}</bdi> },
        { id: 'after', header: copy.after, end: true, cell: (movement) => quantity(movement.after) },
    ];

    return (
        <InventoryLayout shop={shop} nav={nav} tab="stock" back={nav.stock} title={copy.movements} error={errors.inventory ?? errors.branch_id ?? errors.revision ?? errors.submission ?? errors.unit ?? errors.action}>
            <h2 className="wrap-anywhere font-semibold">{name} · {product.sku}</h2>
            <p className="mb-4">{copy.onHand} · <bdi className="font-semibold">{inventoryQuantity(stock.onHand, locale)}</bdi> {copy.units[product.unit]}</p>
            <StockForm key={`${branchId}:${product.sku}:${product.unit}:${stock.revision}`} stock={stock} branchId={branchId} unit={product.unit}
                submission={submission} postUrl={postUrl} locale={locale} />
            <section className="my-4 rounded-xl border border-slate-200 p-3">
                <h2 className="font-semibold">{copy.movements}</h2>
                <div className="mt-2">
                    {movements.data.length === 0 ? <p>{copy.noMovements}</p>
                        : <DataTable caption={copy.movements} columns={columns} rows={movements.data} rowKey={(movement) => movement.id} />}
                </div>
                <Pagination page={movements} locale={locale} />
            </section>
        </InventoryLayout>
    );
}

function StockForm({ locale, stock, branchId, unit, submission, postUrl }: {
    locale: 'bn' | 'en'; stock: StockState; branchId: number; unit: StockUnit; submission: string; postUrl: string;
}) {
    const copy = inventoryCopy[locale];
    const form = useForm<{ branch_id: number; action: StockAction; quantity: string; reason: string; unit: StockUnit; revision: string; submission: string }>({
        branch_id: branchId, action: 'issue', quantity: '', reason: '', unit, revision: stock.revision, submission,
    });
    const counting = form.data.action === 'count';

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!form.processing && await askConfirm(counting ? copy.confirmCount : copy.confirmIssue)) {
            form.post(postUrl, { preserveScroll: true, onSuccess: () => form.reset('quantity', 'reason') });
        }
    }

    return <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 p-3">
        <fieldset disabled={form.processing} className="space-y-3">
            <div className="flex flex-wrap gap-x-4">
                <label className="flex min-h-11 items-center gap-2">
                    <input type="radio" name="action" checked={!counting} onChange={() => form.setData('action', 'issue')} />{copy.issue}
                </label>
                <label className="flex min-h-11 items-center gap-2">
                    <input type="radio" name="action" checked={counting} onChange={() => form.setData('action', 'count')} />{copy.count}
                </label>
            </div>
            <ManagementField id="stock-quantity" label={`${counting ? copy.countedQuantity : copy.issuedQuantity} (${copy.units[unit]})`} error={form.errors.quantity}>
                <input id="stock-quantity" required inputMode="decimal" maxLength={15} className={fieldControl} value={form.data.quantity}
                    {...fieldError('stock-quantity', form.errors.quantity)} onChange={(event) => form.setData('quantity', event.currentTarget.value)} />
            </ManagementField>
            <ManagementField id="stock-reason" label={copy.reason} error={form.errors.reason}>
                <textarea id="stock-reason" maxLength={255} rows={2} className={fieldControl + ' py-2'} value={form.data.reason}
                    {...fieldError('stock-reason', form.errors.reason)} onChange={(event) => form.setData('reason', event.currentTarget.value)} />
            </ManagementField>
        </fieldset>
        <button type="submit" className={primaryButton} disabled={form.processing}><IconLabel icon="check">
            {form.processing ? copy.saving : counting ? copy.count : copy.issue}
        </IconLabel></button>
    </form>;
}
