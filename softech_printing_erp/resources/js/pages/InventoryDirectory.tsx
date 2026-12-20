import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import { expenseDate } from '../layouts/expenses';
import InventoryLayout, { inventoryCopy, inventoryQuantity, type InventoryLinks, type InventoryTab, type StockUnit } from '../layouts/inventory';
import { taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { shopName, type Names } from '../layouts/ShopManagementLayout';

type StockRow = Names & { kind: 'stock'; id: number; sku: string; unit: StockUnit; onHand: string; low: boolean; active: boolean; url: string; movementsUrl: string };
type SupplierRow = { kind: 'suppliers'; id: number; name: string; phone: string | null; archived: boolean; url: string };
type ReceiptRow = { kind: 'purchases'; id: number; number: string; supplier: string; date: string; total: string; url: string };
type Props = { shop: JobShop; tab: InventoryTab; nav: InventoryLinks; records: Page<StockRow | SupplierRow | ReceiptRow>; createUrl: string };

export default function InventoryDirectory({ shop, tab, nav, records, createUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = inventoryCopy[locale];
    const add = { stock: copy.addProduct, suppliers: copy.addSupplier, purchases: copy.receive };
    const empty = { stock: copy.emptyStock, suppliers: copy.emptySuppliers, purchases: copy.emptyPurchases };

    return (
        <InventoryLayout shop={shop} title={copy[tab]} tab={tab} nav={nav}>
            <Link href={createUrl} className={textLink}>{add[tab]}</Link>
            {records.data.length === 0 ? <p>{empty[tab]}</p> : (
                <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 px-3">
                    {records.data.map((row) => <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                        {row.kind === 'stock' && <>
                            <div className="min-w-0">
                                <Link href={row.url} className={textLink + ' wrap-anywhere'}>{shopName(row, locale)}</Link>
                                <p className="text-sm text-slate-700">{row.sku} · {row.active ? copy.active : copy.inactive}</p>
                                <Link href={row.movementsUrl} className={textLink} aria-label={`${copy.movements} · ${shopName(row, locale)}`}>{copy.movements}</Link>
                            </div>
                            <div>
                                <p className="font-semibold"><bdi>{inventoryQuantity(row.onHand, locale)}</bdi> {copy.units[row.unit]}</p>
                                {row.low && <p className="text-sm font-semibold text-amber-900">{copy.low}</p>}
                            </div>
                        </>}
                        {row.kind === 'suppliers' && <div className="min-w-0">
                            <Link href={row.url} className={textLink + ' wrap-anywhere'}>{row.name}</Link>
                            {row.archived && <p className="text-sm font-medium">{copy.archived}</p>}
                            {row.phone && <p className="text-sm text-slate-700"><bdi>{row.phone}</bdi></p>}
                        </div>}
                        {row.kind === 'purchases' && <>
                            <div className="min-w-0">
                                <Link href={row.url} className={textLink}>{row.number}</Link>
                                <p className="wrap-anywhere">{row.supplier}</p>
                                <time className="text-sm text-slate-700" dateTime={row.date}>{expenseDate(row.date, locale)}</time>
                            </div>
                            <bdi className="font-semibold">{taka(row.total, locale)}</bdi>
                        </>}
                    </li>)}
                </ul>
            )}
            <Pagination page={records} locale={locale} />
        </InventoryLayout>
    );
}
