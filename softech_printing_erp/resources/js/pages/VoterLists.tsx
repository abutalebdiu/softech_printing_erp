import { Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { textLink } from '../layouts/chrome';
import DataTable, { SearchBox, type Column } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import { listHref, tableCopy } from '../layouts/table';
import { EmptyState, Select, StatusBadge } from '../layouts/ui';
import { deleteRecord, DownloadDialog, IconAction, LinkButton, RowActions, useVoter, VoterPage, type Gate, type ListRow } from '../voterslip/ui';

type Props = {
    gate: Gate; lists: Page<ListRow>; centres: { id: number; name: string }[];
    query: { q: string; centre: string }; currentUrl: string; createUrl: string;
};

export default function VoterLists({ gate, lists, centres, query, createUrl }: Props) {
    const { url } = usePage();
    const { locale, copy, number } = useVoter();
    const words = copy.lists;
    const [downloading, setDownloading] = useState<ListRow | null>(null);
    const filtered = query.q !== '' || query.centre !== '';

    const columns: Column<ListRow>[] = [
        {
            id: 'list', header: words.list,
            cell: (row) => <>
                <Link href={row.showUrl} className={textLink + ' wrap-anywhere text-left'}>{row.title}</Link>
                <span className="block text-sm font-normal text-muted wrap-anywhere">{row.note || (row.area && words.areaLine.replace(':area', row.area))}</span>
            </>,
        },
        { id: 'voters', header: words.voters, cell: (row) => <span className="tabular-nums">{number(row.count)}</span> },
        {
            id: 'centre', header: copy.fields.centre,
            cell: (row) => <StatusBadge tone={row.centre === null ? 'warning' : 'neutral'}>{row.centre ?? words.unchosen}</StatusBadge>,
        },
        {
            id: 'action', header: copy.common.action, end: true,
            cell: (row) => (
                <RowActions>
                    <IconAction icon="eye" label={`${copy.common.view}: ${row.title}`} href={row.showUrl} />
                    {gate.allowed && <>
                        <IconAction icon="pen" label={`${copy.common.edit}: ${row.title}`} href={row.editUrl} />
                        <IconAction icon="download" label={`${copy.common.download}: ${row.title}`} onClick={() => setDownloading(row)} />
                        <IconAction icon="printer" label={`${copy.common.make}: ${row.title}`} href={row.makeUrl} />
                    </>}
                    <IconAction icon="trash" danger label={`${copy.common.remove}: ${row.title}`}
                        onClick={() => void deleteRecord(row.deleteUrl, words.removeConfirm.replace(':title', row.title).replace(':count', number(row.count)))} />
                </RowActions>
            ),
        },
    ];

    return (
        <VoterPage title={words.title} gate={gate} actions={gate.allowed && <LinkButton href={createUrl} icon="plus" variant="accent">{words.add}</LinkButton>}>
            <div className="flex flex-col gap-3 sm:flex-row">
                <SearchBox key={query.q} label={words.search} hint={words.hint} value={query.q} />
                <div className="flex flex-col sm:w-64">
                    <label htmlFor="centre-filter" className="block font-medium">{words.centreFilter}</label>
                    <Select id="centre-filter" className="sm:flex-1" value={query.centre} onChange={(event) => router.get(listHref(url, { centre: event.currentTarget.value }))}>
                        <option value="">{words.all}</option>
                        {centres.map((centre) => <option key={centre.id} value={String(centre.id)}>{centre.name}</option>)}
                        <option value="none">{words.noCentre}</option>
                    </Select>
                </div>
            </div>
            {lists.data.length === 0
                ? <EmptyState message={filtered ? tableCopy[locale].noMatch : words.empty} />
                : <DataTable caption={words.title} columns={columns} rows={lists.data} rowKey={(row) => row.id} />}
            <Pagination page={lists} locale={locale} />
            {downloading && <DownloadDialog list={downloading} onClose={() => setDownloading(null)} />}
        </VoterPage>
    );
}
