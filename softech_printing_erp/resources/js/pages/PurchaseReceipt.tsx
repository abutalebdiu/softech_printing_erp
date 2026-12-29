import { usePage } from '@inertiajs/react';
import type { SharedProps } from '../layouts/AccountLayout';
import { expenseDate } from '../layouts/expenses';
import InventoryLayout, { inventoryCopy, inventoryQuantity, type InventoryLinks, type StockUnit } from '../layouts/inventory';
import { jobCopy, taka, type JobShop } from '../layouts/jobs';
import { shopName, type Names } from '../layouts/ShopManagementLayout';

type Item = Names & { id: number; sku: string; unit: StockUnit; quantity: string; unitCost: string; total: string };
type Props = { shop: JobShop; nav: InventoryLinks; number: string; supplier: string; reference: string | null; date: string; total: string; items: Item[] };

export default function PurchaseReceipt({ shop, nav, number, supplier, reference, date, total, items }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = inventoryCopy[locale];

    return (
        <InventoryLayout shop={shop} nav={nav} tab="purchases" back={nav.purchases} title={number}>
            <p className="break-words font-semibold">{supplier} · <time dateTime={date}>{expenseDate(date, locale)}</time></p>
            {reference && <p className="break-words"><bdi>{reference}</bdi></p>}
            <section className="my-4 rounded-xl border border-slate-200 p-3">
                <h2 className="font-semibold">{copy.purchaseItems}</h2>
                <ul className="divide-y divide-slate-200">
                    {items.map((item) => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2">
                        <div className="min-w-0">
                            <p className="wrap-anywhere font-semibold">{shopName(item, locale)} · {item.sku}</p>
                            <p className="text-sm text-slate-700">{inventoryQuantity(item.quantity, locale)} {copy.units[item.unit]} × {taka(item.unitCost, locale)}</p>
                        </div>
                        <bdi className="font-semibold">{taka(item.total, locale)}</bdi>
                    </li>)}
                </ul>
                <p className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3 font-semibold">
                    <span>{jobCopy[locale].amount}</span><bdi>{taka(total, locale)}</bdi>
                </p>
            </section>
        </InventoryLayout>
    );
}
