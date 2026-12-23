import { Link, usePage } from '@inertiajs/react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import PlatformLayout from '../layouts/PlatformLayout';
import Pagination, { type Page } from '../layouts/Pagination';
import { platformDate } from '../layouts/shopStatus';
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

export default function PlatformPages({ pages, createUrl, remaining }: { pages: Page<Row>; createUrl: string; remaining: number }) {
    const { locale, status } = usePage<SharedProps>().props;
    const labels = copy[locale];
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    return (
        <PlatformLayout title={labels.title}>
            {status && <Notice tone="success" spaced>{status}</Notice>}
            <p className="mb-4 text-slate-700">{labels.intro}</p>
            <div className="mb-4 flex flex-wrap items-center gap-4">
                {remaining > 0 && <Link href={createUrl} className={'inline-flex items-center ' + primaryButton}>{labels.add}</Link>}
                <span className="text-sm text-slate-700">{labels.remaining} · {number.format(remaining)}</span>
            </div>
            {pages.data.length === 0 && <p className="rounded-lg border border-slate-200 p-4 text-slate-700">{labels.none}</p>}
            <ul className="divide-y divide-slate-200">
                {pages.data.map((page) => (
                    <li key={page.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0 break-words">
                            <h2 className="font-semibold text-slate-950">{locale === 'en' && page.title_en ? page.title_en : page.title_bn}</h2>
                            <p className="text-sm text-slate-700">/{page.slug} · {labels.updated} {platformDate(page.updated_at, locale)}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4">
                            <StatusBadge tone={page.state === 'published' ? 'success' : 'muted'}>{page.state === 'published' ? labels.published : labels.draft}</StatusBadge>
                            <Link href={page.editUrl} className={textLink} aria-label={labels.edit + ' ' + page.slug}>{labels.edit}</Link>
                            {page.viewUrl && <a href={page.viewUrl} className={textLink}>{labels.view}</a>}
                        </div>
                    </li>
                ))}
            </ul>
            <Pagination page={pages} locale={locale} />
        </PlatformLayout>
    );
}
