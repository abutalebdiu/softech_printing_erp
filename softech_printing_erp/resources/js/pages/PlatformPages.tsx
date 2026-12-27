import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import PlatformLayout from '../layouts/PlatformLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import { platformDate } from '../layouts/shopStatus';
import { tableCopy, type ListQuery } from '../layouts/table';
import { Notice, StatusBadge } from '../layouts/ui';

type Row = { id: number; slug: string; title_bn: string; title_en: string | null; state: 'draft' | 'published'; updated_at: string; editUrl: string; viewUrl: string | null };

const copy = {
    bn: {
        title: 'পাবলিক সাইটের পাতা', intro: 'শর্তাবলী, আমাদের কথা বা সহায়তার মতো পাতা এখানে লিখুন। প্রকাশ করা পাতা সাইটের নিচের অংশে দেখা যায়।', add: 'নতুন পাতা',
        none: 'এখনো কোনো পাতা নেই।', draft: 'খসড়া', published: 'প্রকাশিত', edit: 'সম্পাদনা', view: 'সাইটে দেখুন', updated: 'শেষ বদল', remaining: 'আরও পাতা যোগ করা যাবে',
    },
    en: {
        title: 'Public site pages', intro: 'Write pages such as the terms, an about page or help pages here. Published pages are listed in the footer of the public site.', add: 'New page',
        none: 'There are no pages yet.', draft: 'Draft', published: 'Published', edit: 'Edit', view: 'View on the site', updated: 'Last changed', remaining: 'More pages can be added',
    },
};

const listCopy = {
    bn: { search: 'পাতা খুঁজুন', hint: 'শিরোনাম বা ঠিকানা', title: 'পাতা', state: 'অবস্থা', action: 'করণীয়', latest: 'সদ্য বদলানো আগে', first: 'অনেক আগে বদলানো আগে', titleUp: 'শিরোনাম ধরে (শুরু থেকে)', titleDown: 'শিরোনাম ধরে (শেষ থেকে)' },
    en: { search: 'Find a page', hint: 'Title or address', title: 'Page', state: 'Status', action: 'Action', latest: 'Changed most recently', first: 'Changed longest ago', titleUp: 'Title, A to Z', titleDown: 'Title, Z to A' },
};

export default function PlatformPages({ pages, query, createUrl, remaining }: { pages: Page<Row>; query: ListQuery; createUrl: string; remaining: number }) {
    const { locale, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const words = listCopy[locale];
    const columns: Column<Row>[] = [
        {
            id: 'title', header: words.title, sortKey: 'title', startsIn: 'asc',
            cell: (page) => <>
                <span className="block wrap-anywhere font-semibold text-slate-950">{locale === 'en' && page.title_en ? page.title_en : page.title_bn}</span>
                <bdi className="block wrap-anywhere text-sm text-slate-700">/{page.slug}</bdi>
            </>,
        },
        { id: 'updated', header: labels.updated, sortKey: 'updated', startsIn: 'desc', cell: (page) => platformDate(page.updated_at, locale) },
        { id: 'state', header: words.state, cell: (page) => <StatusBadge tone={page.state === 'published' ? 'success' : 'muted'} className="whitespace-nowrap">{page.state === 'published' ? labels.published : labels.draft}</StatusBadge> },
        {
            id: 'action', header: words.action, end: true,
            cell: (page) => <span className="inline-flex flex-wrap justify-end gap-x-4">
                <Link href={page.editUrl} className={textLink} aria-label={labels.edit + ' ' + page.slug}>{labels.edit}</Link>
                {page.viewUrl && <a href={page.viewUrl} className={textLink}>{labels.view}</a>}
            </span>,
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'updated', dir: 'desc', label: words.latest }, { sort: 'updated', dir: 'asc', label: words.first },
        { sort: 'title', dir: 'asc', label: words.titleUp }, { sort: 'title', dir: 'desc', label: words.titleDown },
    ];

    return (
        <PlatformLayout title={labels.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <p className="mb-4 text-slate-700">{labels.intro}</p>
            <div className="mb-4 flex flex-wrap items-center gap-4">
                {remaining > 0 && <Link href={createUrl} className={'inline-flex items-center ' + primaryButton}>{labels.add}</Link>}
                <span className="text-sm text-slate-700">{labels.remaining} · {number.format(remaining)}</span>
            </div>
            <ListTools label={words.search} hint={words.hint} query={query} total={pages.total ?? pages.data.length} choices={choices} />
            {pages.data.length === 0
                ? <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{query.q !== '' ? tableCopy[locale].noMatch : labels.none}</p>
                : <DataTable caption={labels.title} columns={columns} rows={pages.data} rowKey={(page) => page.id} query={query} />}
            <Pagination page={pages} locale={locale} />
        </PlatformLayout>
    );
}
