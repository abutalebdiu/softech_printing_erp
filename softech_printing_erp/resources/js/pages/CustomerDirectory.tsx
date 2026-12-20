import { Link, useHttp, usePage } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import { customerCopy } from '../layouts/customerCopy';
import Pagination, { type Page } from '../layouts/Pagination';
import ShopManagementLayout, { fieldControl, type Names } from '../layouts/ShopManagementLayout';

type Customer = { id: number; name: string; phone: string | null; url: string };
type SearchResult = { customers: Customer[]; hasMore: boolean };
type Props = { shop: Names; customers: Page<Customer>; archived: boolean; activeUrl: string; archiveUrl: string; searchUrl: string; createUrl: string };

export default function CustomerDirectory(props: Props) {
    return <Directory key={String(props.archived)} {...props} />;
}

function Directory({ shop, customers, archived, activeUrl, archiveUrl, searchUrl, createUrl }: Props) {
    const { locale, links } = usePage<SharedProps>().props;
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

    return (
        <ShopManagementLayout title={copy.title} shop={shop} wide>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Link href={links.dashboard} className={textLink}>{copy.studio}</Link>
                <Link href={createUrl} className={primaryButton + ' inline-flex items-center'}>{copy.create}</Link>
            </div>
            <nav className="mt-3 flex gap-5 border-b border-slate-200" aria-label={copy.list}>
                <Link href={activeUrl} aria-current={!archived ? 'page' : undefined}
                    className={textLink + ' aria-[current=page]:underline'}>{copy.active}</Link>
                <Link href={archiveUrl} aria-current={archived ? 'page' : undefined}
                    className={textLink + ' aria-[current=page]:underline'}>{copy.archived}</Link>
            </nav>
            <form onSubmit={(event) => void submit(event)} className="my-5 max-w-2xl space-y-2">
                <label className="block font-medium" htmlFor="customer-search">{copy.searchLabel}</label>
                <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                    <input id="customer-search" className={fieldControl + ' mt-0'} required maxLength={160} autoComplete="off"
                        value={search.data.term} onChange={(event) => search.setData('term', event.currentTarget.value)} />
                    <button type="submit" disabled={search.processing || !search.data.term.trim()} className={primaryButton}>
                        {search.processing ? copy.searching : copy.search}
                    </button>
                    {result && <button type="button" disabled={search.processing} className={textLink + ' px-2 whitespace-nowrap'} onClick={() => {
                        search.resetAndClearErrors();
                        setResult(null);
                        setFailed(false);
                    }}>{copy.clear}</button>}
                </div>
                {failed && <p role="alert" className="text-sm text-red-800">{copy.searchError}</p>}
            </form>
            {entries.length === 0
                ? <p className="text-slate-600">{result ? copy.noMatch : copy.empty}</p>
                : <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
                    {entries.map((entry) => <li key={entry.id}>
                        <Link href={entry.url} className="flex min-h-13 flex-wrap items-center justify-between gap-x-4 px-4 py-2 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700">
                            <span className="wrap-anywhere font-semibold text-blue-900">{entry.name}</span>
                            {entry.phone && <bdi className="text-sm text-slate-700">{entry.phone}</bdi>}
                        </Link>
                    </li>)}
                </ul>}
            {result?.hasMore && <p className="mt-3 text-sm text-slate-700">{copy.more}</p>}
            {!result && <Pagination page={customers} locale={locale} />}
        </ShopManagementLayout>
    );
}
