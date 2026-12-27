import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import CatalogLayout, { catalogCopy, localizedName, type Entity, type Entry, type Names } from '../layouts/CatalogLayout';
import { ConfirmPost } from '../layouts/ConfirmHost';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { taka } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { listHref, tableCopy, type ListQuery } from '../layouts/table';
import { Notice, StatusBadge } from '../layouts/ui';

type CatalogRow = Entry & { category: Names | null; editUrl: string; archiveUrl: string; restoreUrl: string };
type State = 'current' | 'active' | 'inactive' | 'archived';
type Props = {
    entity: Entity;
    shop: Names;
    entries: Page<CatalogRow>;
    query: ListQuery;
    state: State;
    categoryUrl: string;
    serviceUrl: string;
    createUrl: string;
};

const states: State[] = ['current', 'active', 'inactive', 'archived'];

const listCopy = {
    bn: {
        hint: 'নাম বা কোড', name: 'নাম', category: 'ক্যাটাগরি', price: 'দাম', status: 'অবস্থা', action: 'করণীয়',
        ordered: 'সাজানো ক্রমে', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)', dearest: 'বেশি দাম আগে', cheapest: 'কম দাম আগে',
    },
    en: {
        hint: 'Name or code', name: 'Name', category: 'Category', price: 'Price', status: 'Status', action: 'Action',
        ordered: 'Set order', nameUp: 'Name, A to Z', nameDown: 'Name, Z to A', dearest: 'Highest price first', cheapest: 'Lowest price first',
    },
};

export default function CatalogIndex({ entity, shop, entries, query, state, categoryUrl, serviceUrl, createUrl }: Props) {
    const { url, props: { locale, status, errors } } = usePage<SharedProps & { errors: Record<string, string> }>();
    const labels = catalogCopy[locale];
    const words = listCopy[locale];
    const isCategory = entity === 'categories';
    const current = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    const columns: Column<CatalogRow>[] = [
        {
            id: 'name', header: words.name, sortKey: 'name', startsIn: 'asc',
            cell: (entry) => <span className="wrap-anywhere font-semibold text-slate-950">{localizedName(entry, locale)}</span>,
        },
        ...(isCategory ? [] : [
            { id: 'category', header: words.category, cell: (entry: CatalogRow) => entry.category ? localizedName(entry.category, locale) : tableCopy[locale].none },
            {
                id: 'price', header: words.price, sortKey: 'price', startsIn: 'desc' as const, end: true,
                cell: (entry: CatalogRow) => entry.unit && entry.base_price !== undefined && entry.base_price !== null
                    && <bdi className="whitespace-nowrap">{taka(entry.base_price, locale)} / {labels.units[entry.unit]}</bdi>,
            },
        ]),
        {
            id: 'status', header: words.status,
            cell: (entry) => <StatusBadge tone={entry.archived ? 'muted' : entry.active ? 'success' : 'neutral'} className="whitespace-nowrap">
                {entry.archived ? labels.archived : entry.active ? labels.active : labels.inactive}</StatusBadge>,
        },
        {
            id: 'action', header: words.action, end: true,
            cell: (entry) => {
                const name = localizedName(entry, locale);

                return entry.archived
                    ? <Link method="post" as="button" href={entry.restoreUrl} preserveScroll className={textLink} aria-label={labels.restore + ' ' + name}>{labels.restore}</Link>
                    : <span className="inline-flex flex-wrap justify-end gap-x-4">
                        <Link href={entry.editUrl} className={textLink} aria-label={labels.edit + ' ' + name}>{labels.edit}</Link>
                        <ConfirmPost href={entry.archiveUrl} preserveScroll className={textLink}
                            label={labels.archive + ' ' + name} message={name + '\n' + labels.archiveTitle}>{labels.archive}</ConfirmPost>
                    </span>;
            },
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'order', dir: 'asc', label: words.ordered },
        { sort: 'name', dir: 'asc', label: words.nameUp }, { sort: 'name', dir: 'desc', label: words.nameDown },
        ...(isCategory ? [] : [{ sort: 'price', dir: 'desc' as const, label: words.dearest }, { sort: 'price', dir: 'asc' as const, label: words.cheapest }]),
    ];

    return (
        <CatalogLayout title={labels[entity]} shop={localizedName(shop, locale)} wide>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <nav className="flex gap-4" aria-label={labels.navigation}>
                    <Link href={categoryUrl} className={current} aria-current={isCategory ? 'page' : undefined}>{labels.categories}</Link>
                    <Link href={serviceUrl} className={current} aria-current={isCategory ? undefined : 'page'}>{labels.services}</Link>
                </nav>
                <Link href={createUrl} className={'inline-flex items-center ' + primaryButton}>{isCategory ? labels.categoryCreate : labels.serviceCreate}</Link>
            </div>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            {errors.entry && <Notice tone="error" spaced>{errors.entry}</Notice>}
            <nav className="flex flex-wrap gap-x-4 border-b border-slate-200" aria-label={labels.state}>
                {states.map((key) => <Link key={key} href={listHref(url, { state: key === 'current' ? null : key })} className={current}
                    aria-current={key === state ? 'page' : undefined}>{labels[key]}</Link>)}
            </nav>
            <ListTools label={labels.searchLabel} hint={words.hint} query={query} total={entries.total ?? entries.data.length} choices={choices} />
            {entries.data.length === 0
                ? <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{query.q !== '' ? tableCopy[locale].noMatch : labels.empty}</p>
                : <DataTable caption={labels[entity]} columns={columns} rows={entries.data} rowKey={(entry) => entry.id} query={query} />}
            <Pagination page={entries} locale={locale} />
        </CatalogLayout>
    );
}
