import { Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { primaryButton, textLink, type SharedProps } from '../layouts/AccountLayout';
import DataTable, { ListTools, type Column, type SortChoice } from '../layouts/DataTable';
import { type JobShop } from '../layouts/jobs';
import Pagination, { type Page } from '../layouts/Pagination';
import { PrinterLayout, printerCopy, type PrinterProfile } from '../layouts/printers';
import { tableCopy, type ListQuery } from '../layouts/table';
import { askConfirm } from '../layouts/confirm';

type Row = PrinterProfile & { editUrl: string | null; stateUrl: string | null };
type Props = { shop: JobShop; archived: boolean; profiles: Page<Row>; query: ListQuery; currentUrl: string; archiveUrl: string; createUrl: string | null };

const listCopy = {
    bn: {
        search: 'প্রিন্টার খুঁজুন', hint: 'প্রিন্টারের নাম বা কোড', name: 'প্রিন্টার', setup: 'রং ও কপি', action: 'করণীয়',
        added: 'যোগ করার ক্রমে', latest: 'নতুন আগে', nameUp: 'নাম ধরে (শুরু থেকে)', nameDown: 'নাম ধরে (শেষ থেকে)',
    },
    en: {
        search: 'Find a printer', hint: 'Printer name or code', name: 'Printer', setup: 'Colour and copies', action: 'Action',
        added: 'Order added', latest: 'Newest first', nameUp: 'Name, A to Z', nameDown: 'Name, Z to A',
    },
};

export default function PrinterProfiles({ shop, archived, profiles, query, currentUrl, archiveUrl, createUrl }: Props) {
    const { locale, errors } = usePage<SharedProps & { errors: Record<string, string> }>().props;
    const copy = printerCopy[locale];
    const words = listCopy[locale];
    const [saving, setSaving] = useState(false);
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const navLink = textLink + ' aria-[current=page]:underline aria-[current=page]:underline-offset-4';

    async function changeState(row: Row) {
        if (saving || !row.stateUrl || !(await askConfirm(archived ? copy.confirmRestore : copy.confirmArchive, { danger: !archived }))) return;
        setSaving(true);
        router.post(row.stateUrl, { version: row.version }, { onFinish: () => setSaving(false) });
    }

    const columns: Column<Row>[] = [
        {
            id: 'name', header: words.name, sortKey: 'name', startsIn: 'asc',
            cell: (row) => <>
                <span className="block wrap-anywhere font-semibold">{row.name}</span>
                <span className="block text-sm text-slate-700"><bdi>{row.code}</bdi> · {copy.kinds[row.kind]}</span>
            </>,
        },
        { id: 'papers', header: copy.paperSizes, cell: (row) => row.paper_sizes.join(', ') },
        { id: 'paper', header: copy.defaultPaper, cell: (row) => row.default_paper },
        { id: 'setup', header: words.setup, cell: (row) => <>{copy.colors[row.color_mode]} · {copy.copies} {number.format(row.copies)}</> },
        {
            id: 'action', header: words.action, end: true,
            cell: (row) => <span className="inline-flex flex-wrap justify-end gap-x-4 md:flex-nowrap md:whitespace-nowrap">
                {row.editUrl && <Link href={row.editUrl} className={textLink} aria-label={`${copy.edit} ${row.name}`}>{copy.edit}</Link>}
                {row.stateUrl && <button type="button" className={textLink} disabled={saving} aria-label={`${archived ? copy.restore : copy.archive} ${row.name}`}
                    onClick={() => changeState(row)}>{archived ? copy.restore : copy.archive}</button>}
            </span>,
        },
    ];
    const choices: SortChoice[] = [
        { sort: 'added', dir: 'asc', label: words.added }, { sort: 'added', dir: 'desc', label: words.latest },
        { sort: 'name', dir: 'asc', label: words.nameUp }, { sort: 'name', dir: 'desc', label: words.nameDown },
    ];

    return (
        <PrinterLayout shop={shop} title={copy.title} error={errors.profile ?? errors.version}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <nav className="flex flex-wrap gap-4" aria-label={copy.title}>
                    <Link href={currentUrl} className={navLink} aria-current={archived ? undefined : 'page'}>{copy.current}</Link>
                    <Link href={archiveUrl} className={navLink} aria-current={archived ? 'page' : undefined}>{copy.archived}</Link>
                </nav>
                {createUrl && <Link href={createUrl} className={primaryButton}>{copy.add}</Link>}
            </div>
            <ListTools label={words.search} hint={words.hint} query={query} total={profiles.total ?? profiles.data.length} choices={choices} />
            {profiles.data.length === 0
                ? <p>{query.q !== '' ? tableCopy[locale].noMatch : copy.empty}</p>
                : <DataTable caption={copy.title} columns={columns} rows={profiles.data} rowKey={(row) => row.id} query={query} />}
            <Pagination page={profiles} locale={locale} />
        </PrinterLayout>
    );
}
