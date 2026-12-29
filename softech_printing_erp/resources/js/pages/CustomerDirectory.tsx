import { Link, useHttp, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { customerCopy } from '../layouts/customerCopy';
import DataTable, { SortSelect, type Column, type SortChoice } from '../layouts/DataTable';
import { expenseDate } from '../layouts/expenses';
import Pagination, { type Page } from '../layouts/Pagination';
import { IconAction, LinkButton, RowActions, Tabs } from '../layouts/page';
import ShopManagementLayout, { fieldControl, type Names } from '../layouts/ShopManagementLayout';
import { dhakaDay, tableCopy, type ListQuery } from '../layouts/table';
import { IconLabel } from '../layouts/ui';

type Customer = { id: number; name: string; phone: string | null; url: string; added: string | null };
type SearchResult = { customers: Customer[]; hasMore: boolean };
type Props = { shop: Names; customers: Page<Customer>; query: ListQuery; archived: boolean; activeUrl: string; archiveUrl: string; searchUrl: string; createUrl: string };

const listCopy = {
    bn: { action: 'কাজ', added: 'যোগের তারিখ', phone: 'ফোন', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)', newest: 'নতুন গ্রাহক আগে', oldest: 'পুরোনো গ্রাহক আগে' },
    en: { action: 'Action', added: 'Added', phone: 'Phone', nameUp: 'Name, A to Z', nameDown: 'Name, Z to A', newest: 'Newest first', oldest: 'Oldest first' },
};

export default function CustomerDirectory(props: Props) {
    return <Directory key={String(props.archived)} {...props} />;
}

function Directory({ shop, customers, query, archived, activeUrl, archiveUrl, searchUrl, createUrl }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = customerCopy[locale];
    const search = useHttp<{ term: string; archived: boolean }, SearchResult>({ term: '', archived });
    const [result, setResult] = useState<SearchResult | null>(null);
    const [failed, setFailed] = useState(false);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setFailed(false);
        try {
            setResult(await search.post(searchUrl));
        } catch {
            setFailed(true);
        }
    }

    const entries = result?.customers ?? customers.data;
    const words = listCopy[locale];
    const total = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(result ? result.customers.length : customers.total ?? customers.data.length);
    const columns: Column<Customer>[] = [
        { id: 'name', header: copy.name, sortKey: 'name', startsIn: 'asc', cell: (row) => <Link href={row.url} className={textLink + ' wrap-anywhere'}>{row.name}</Link> },
        { id: 'phone', header: words.phone, cell: (row) => row.phone ? <bdi className="whitespace-nowrap">{row.phone}</bdi> : tableCopy[locale].none },
        {
            id: 'added', header: words.added, sortKey: 'added', startsIn: 'desc',
            cell: (row) => row.added && <time className="whitespace-nowrap" dateTime={dhakaDay(row.added)}>{expenseDate(dhakaDay(row.added), locale)}</time>,
        },
        { id: 'action', header: words.action, end: true, cell: (row) => <RowActions><IconAction icon="eye" label={`${copy.viewProfile}: ${row.name}`} href={row.url} /></RowActions> },
    ];
    const choices: SortChoice[] = [
        { sort: 'name', dir: 'asc', label: words.nameUp }, { sort: 'name', dir: 'desc', label: words.nameDown },
        { sort: 'added', dir: 'desc', label: words.newest }, { sort: 'added', dir: 'asc', label: words.oldest },
    ];

    return (
        <ShopManagementLayout title={copy.title} shop={shop} wide plain actions={<LinkButton href={createUrl} icon="plus" variant="accent">{copy.create}</LinkButton>}>
            <Tabs label={copy.list} tabs={[
                { href: activeUrl, label: copy.active, icon: 'check', current: !archived },
                { href: archiveUrl, label: copy.archived, icon: 'archive', current: archived },
            ]} />
            <form role="search" onSubmit={(event) => void submit(event)} className="my-5 max-w-2xl space-y-2">
                <label className="block font-medium" htmlFor="customer-search">{copy.searchLabel}</label>
                <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                    <input id="customer-search" className={fieldControl + ' mt-0'} required maxLength={160} autoComplete="off"
                        value={search.data.term} onChange={(event) => search.setData('term', event.currentTarget.value)} />
                    <button type="submit" disabled={search.processing || !search.data.term.trim()} className={primaryButton}><IconLabel icon="search">
                        {search.processing ? copy.searching : copy.search}
                    </IconLabel></button>
                    {result && <button type="button" disabled={search.processing} className={textLink + ' px-2 whitespace-nowrap'} onClick={() => {
                        search.resetAndClearErrors();
                        setResult(null);
                        setFailed(false);
                    }}><IconLabel icon="close">{copy.clear}</IconLabel></button>}
                </div>
                {failed && <p role="alert" className="text-sm text-red-800">{copy.searchError}</p>}
            </form>
            {/* A search is sent in the request body, so names and numbers are not left in addresses; its matches are not re-sorted. */}
            <div className="mb-3 space-y-3">
                <p role="status" className="text-sm text-slate-700">{(result ? tableCopy[locale].found : tableCopy[locale].total).replace(':count', total)}</p>
                {!result && <SortSelect choices={choices} query={query} />}
            </div>
            {entries.length === 0
                ? <p className="text-slate-600">{result ? copy.noMatch : copy.empty}</p>
                : <DataTable caption={copy.list} columns={columns} rows={entries} rowKey={(row) => row.id} query={result ? undefined : query} />}
            {result?.hasMore && <p className="mt-3 text-sm text-slate-700">{copy.more}</p>}
            {!result && <Pagination page={customers} locale={locale} />}
        </ShopManagementLayout>
    );
}
