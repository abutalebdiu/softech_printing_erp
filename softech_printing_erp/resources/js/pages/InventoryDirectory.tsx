import { Link, usePage } from '@inertiajs/react';
import { textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import InventoryLayout, { inventoryCopy, inventoryQuantity, type InventoryLinks, type InventoryTab, type StockUnit } from '../layouts/inventory';
import { taka, type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconAction, LinkButton, RowActions } from '../layouts/page';
import { shopName, type Names } from '../layouts/ShopManagementLayout';
import { tableCopy, type ListQuery } from '../layouts/table';
import { EmptyState, StatusBadge } from '../layouts/ui';

type StockRow = Names & { kind: 'stock'; id: number; sku: string; unit: StockUnit; onHand: string; low: boolean; active: boolean; url: string; movementsUrl: string };
type SupplierRow = { kind: 'suppliers'; id: number; name: string; phone: string | null; archived: boolean; url: string };
type ReceiptRow = { kind: 'purchases'; id: number; number: string; supplier: string; date: string; total: string; url: string; void: boolean };
type Props = { shop: JobShop; tab: InventoryTab; nav: InventoryLinks; records: Page<StockRow | SupplierRow | ReceiptRow>; query: ListQuery; createUrl: string };

const listCopy = {
    bn: {
        searchStock: 'পণ্য খুঁজুন', hintStock: 'পণ্যের কোড বা নাম', searchSuppliers: 'সরবরাহকারী খুঁজুন', hintSuppliers: 'নাম বা ফোন নম্বর',
        action: 'কাজ', open: 'দেখুন', searchPurchases: 'ক্রয় খুঁজুন', hintPurchases: 'ক্রয় নম্বর বা সরবরাহকারীর নাম',
        product: 'পণ্য', code: 'কোড', status: 'অবস্থা', stock: 'স্টক', supplier: 'সরবরাহকারী', phone: 'ফোন', number: 'ক্রয় নম্বর', voided: 'বাতিল', date: 'তারিখ', total: 'মোট',
        byCode: 'কোড অনুযায়ী (ক→খ)', byCodeBack: 'কোড অনুযায়ী (উল্টো)', fewest: 'কম স্টক আগে', most: 'বেশি স্টক আগে',
        nameUp: 'নাম অনুযায়ী (ক→খ)', nameDown: 'নাম অনুযায়ী (উল্টো)',
        newest: 'নতুন ক্রয় আগে', oldest: 'পুরোনো ক্রয় আগে', biggest: 'বেশি টাকার ক্রয় আগে', smallest: 'কম টাকার ক্রয় আগে',
    },
    en: {
        searchStock: 'Find a product', hintStock: 'Product code or name', searchSuppliers: 'Find a supplier', hintSuppliers: 'Name or phone number',
        action: 'Action', open: 'View', searchPurchases: 'Find a purchase', hintPurchases: 'Receipt number or supplier name',
        product: 'Product', code: 'Code', status: 'Status', stock: 'Stock', supplier: 'Supplier', phone: 'Phone', number: 'Receipt number', voided: 'Void', date: 'Date', total: 'Total',
        byCode: 'Code, A to Z', byCodeBack: 'Code, Z to A', fewest: 'Lowest stock first', most: 'Highest stock first',
        nameUp: 'Name, A to Z', nameDown: 'Name, Z to A',
        newest: 'Newest first', oldest: 'Oldest first', biggest: 'Largest total first', smallest: 'Smallest total first',
    },
};

export default function InventoryDirectory({ shop, tab, nav, records, query, createUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = inventoryCopy[locale];
    const words = listCopy[locale];
    const add = { stock: copy.addProduct, suppliers: copy.addSupplier, purchases: copy.receive };
    const empty = { stock: copy.emptyStock, suppliers: copy.emptySuppliers, purchases: copy.emptyPurchases };
    const search = { stock: [words.searchStock, words.hintStock], suppliers: [words.searchSuppliers, words.hintSuppliers], purchases: [words.searchPurchases, words.hintPurchases] };
    const rows = records.data;

    const stockColumns: Column<StockRow>[] = [
        { id: 'sku', header: words.code, sortKey: 'sku', startsIn: 'asc', cell: (row) => <bdi className="whitespace-nowrap">{row.sku}</bdi> },
        {
            id: 'name', header: words.product, cell: (row) => <Link href={row.url} className={textLink}>{shopName(row, locale)}</Link>,
        },
        {
            id: 'status', header: words.status, cell: (row) => <span className="inline-flex flex-wrap gap-1">
                <StatusBadge tone={row.active ? 'success' : 'muted'} className="whitespace-nowrap">{row.active ? copy.active : copy.inactive}</StatusBadge>
                {row.low && <StatusBadge tone="danger" className="whitespace-nowrap">{copy.low}</StatusBadge>}
            </span>,
        },
        {
            id: 'stock', header: words.stock, sortKey: 'onhand', startsIn: 'asc', end: true,
            cell: (row) => <span className="whitespace-nowrap font-semibold"><bdi>{inventoryQuantity(row.onHand, locale)}</bdi> {copy.units[row.unit]}</span>,
        },
        {
            id: 'action', header: words.action, end: true,
            cell: (row) => <RowActions>
                <IconAction icon="pen" label={`${copy.editProduct} · ${shopName(row, locale)}`} href={row.url} />
                <IconAction icon="list" label={`${copy.movements} · ${shopName(row, locale)}`} href={row.movementsUrl} />
            </RowActions>,
        },
    ];
    const supplierColumns: Column<SupplierRow>[] = [
        { id: 'name', header: words.supplier, sortKey: 'name', startsIn: 'asc', cell: (row) => <Link href={row.url} className={textLink}>{row.name}</Link> },
        { id: 'phone', header: words.phone, cell: (row) => row.phone && <bdi className="whitespace-nowrap">{row.phone}</bdi> },
        { id: 'status', header: words.status, cell: (row) => row.archived && <StatusBadge tone="neutral" className="whitespace-nowrap">{copy.archived}</StatusBadge> },
        { id: 'action', header: words.action, end: true, cell: (row) => <RowActions><IconAction icon="pen" label={`${copy.editSupplier} · ${row.name}`} href={row.url} /></RowActions> },
    ];
    const receiptColumns: Column<ReceiptRow>[] = [
        {
            id: 'number', header: words.number, cell: (row) => <>
                <Link href={row.url} className={textLink + ' whitespace-nowrap'}><bdi>{row.number}</bdi></Link>
                {row.void && <StatusBadge tone="danger" className="ml-2 whitespace-nowrap">{words.voided}</StatusBadge>}
            </>,
        },
        { id: 'supplier', header: words.supplier, cell: (row) => row.supplier },
        {
            id: 'date', header: words.date, sortKey: 'date', startsIn: 'desc',
            cell: (row) => <time className="whitespace-nowrap" dateTime={row.date}>{expenseDate(row.date, locale)}</time>,
        },
        { id: 'total', header: words.total, sortKey: 'total', startsIn: 'desc', end: true, cell: (row) => <bdi className="whitespace-nowrap font-semibold">{taka(row.total, locale)}</bdi> },
        { id: 'action', header: words.action, end: true, cell: (row) => <RowActions><IconAction icon="eye" label={`${words.open} ${row.number}`} href={row.url} /></RowActions> },
    ];
    const choices: Record<InventoryTab, SortChoice[]> = {
        stock: [
            { sort: 'sku', dir: 'asc', label: words.byCode }, { sort: 'sku', dir: 'desc', label: words.byCodeBack },
            { sort: 'onhand', dir: 'asc', label: words.fewest }, { sort: 'onhand', dir: 'desc', label: words.most },
        ],
        suppliers: [{ sort: 'name', dir: 'asc', label: words.nameUp }, { sort: 'name', dir: 'desc', label: words.nameDown }],
        purchases: [
            { sort: 'date', dir: 'desc', label: words.newest }, { sort: 'date', dir: 'asc', label: words.oldest },
            { sort: 'total', dir: 'desc', label: words.biggest }, { sort: 'total', dir: 'asc', label: words.smallest },
        ],
    };

    return (
        <InventoryLayout shop={shop} title={copy[tab]} tab={tab} nav={nav} plain actions={<LinkButton href={createUrl} icon="plus" variant="accent">{add[tab]}</LinkButton>}>
            <ListTools label={search[tab][0]} hint={search[tab][1]} query={query} total={records.total ?? rows.length} choices={choices[tab]} />
            {rows.length === 0 ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : empty[tab]} /> : <>
                {tab === 'stock' && <DataTable caption={copy.stock} columns={stockColumns} rows={rows as StockRow[]} rowKey={(row) => row.id} query={query} />}
                {tab === 'suppliers' && <DataTable caption={copy.suppliers} columns={supplierColumns} rows={rows as SupplierRow[]} rowKey={(row) => row.id} query={query} />}
                {tab === 'purchases' && <DataTable caption={copy.purchases} columns={receiptColumns} rows={rows as ReceiptRow[]} rowKey={(row) => row.id} query={query} />}
            </>}
            <Pagination page={records} locale={locale} />
        </InventoryLayout>
    );
}
