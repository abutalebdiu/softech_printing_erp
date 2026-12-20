import { Link, router, usePage } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import CatalogLayout, { catalogCopy, control, localizedName, type Entity, type Entry, type Names } from '../layouts/CatalogLayout';
import Pagination, { type Page } from '../layouts/Pagination';

type CatalogRow = Entry & { category: Names | null; editUrl: string; archiveUrl: string; restoreUrl: string };
type State = 'current' | 'active' | 'inactive' | 'archived';
type Props = {
    entity: Entity;
    shop: Names;
    entries: Page<CatalogRow> & { total: number };
    filters: { q: string; state: State };
    categoryUrl: string;
    serviceUrl: string;
    createUrl: string;
};

const states: State[] = ['current', 'active', 'inactive', 'archived'];

export default function CatalogIndex({ entity, shop, entries, filters, categoryUrl, serviceUrl, createUrl }: Props) {
    const { locale, status, links, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const labels = catalogCopy[locale];
    const isCategory = entity === 'categories';

    function search(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const input = new FormData(event.currentTarget);
        router.get(isCategory ? categoryUrl : serviceUrl, { q: String(input.get('q')), state: String(input.get('state')) });
    }

    return (
        <CatalogLayout title={labels[entity]} shop={localizedName(shop, locale)} wide>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <nav className="flex gap-4" aria-label={labels.navigation}>
                    <Link href={categoryUrl} className={textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4'} aria-current={isCategory ? 'page' : undefined}>{labels.categories}</Link>
                    <Link href={serviceUrl} className={textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4'} aria-current={isCategory ? undefined : 'page'}>{labels.services}</Link>
                </nav>
                <Link href={createUrl} className={'inline-flex items-center ' + primaryButton}>{isCategory ? labels.categoryCreate : labels.serviceCreate}</Link>
            </div>
            {status && <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-emerald-900">{status}</p>}
            {errors.entry && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{errors.entry}</p>}
            <form onSubmit={search} className="mb-4 flex flex-wrap items-end gap-3">
                <label className="min-w-48 flex-1 font-medium" htmlFor="catalog-search">
                    {labels.searchLabel}
                    <input id="catalog-search" name="q" type="search" defaultValue={filters.q} maxLength={120} className={control} />
                </label>
                <label className="font-medium" htmlFor="catalog-state">
                    {labels.state}
                    <select id="catalog-state" name="state" className={control} defaultValue={filters.state}>
                        {states.map((state) => <option key={state} value={state}>{labels[state]}</option>)}
                    </select>
                </label>
                <button type="submit" className={primaryButton}>{labels.search}</button>
            </form>
            <p className="mb-3 text-sm text-slate-600">
                {new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(entries.total)} {locale === 'bn' ? 'টি ফল' : 'results'}
            </p>
            {entries.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{labels.empty}</p>}
            <ul className="divide-y divide-slate-200">
                {entries.data.map((entry) => {
                    const name = localizedName(entry, locale);
                    const price = locale === 'bn' ? entry.base_price?.replace(/[0-9]/g, (digit) => '০১২৩৪৫৬৭৮৯'[Number(digit)]) : entry.base_price;
                    return (
                        <li key={entry.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 py-3">
                            <div className="min-w-0">
                                <h2 className="break-words text-base font-semibold text-slate-950">{name}</h2>
                                {entry.unit && <p className="text-sm text-slate-700">
                                    ৳{price} / {labels.units[entry.unit]}{entry.category && <> · {localizedName(entry.category, locale)}</>}
                                </p>}
                                <p className="text-sm text-slate-700">{entry.archived ? labels.archived : entry.active ? labels.active : labels.inactive}</p>
                            </div>
                            <div className="flex flex-wrap gap-4">
                                {entry.archived ? (
                                    <Link method="post" as="button" href={entry.restoreUrl} preserveScroll className={textLink} aria-label={labels.restore + ' ' + name}>{labels.restore}</Link>
                                ) : (
                                    <>
                                        <Link href={entry.editUrl} className={textLink} aria-label={labels.edit + ' ' + name}>{labels.edit}</Link>
                                        <Link method="post" as="button" href={entry.archiveUrl} preserveScroll className={textLink}
                                            aria-label={labels.archive + ' ' + name} onBefore={() => window.confirm(name + '\n' + labels.archiveTitle)}>{labels.archive}</Link>
                                    </>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <Pagination page={entries} locale={locale} />
            <Link href={links.dashboard} className={textLink + ' mt-3'}>{labels.workspace}</Link>
        </CatalogLayout>
    );
}
