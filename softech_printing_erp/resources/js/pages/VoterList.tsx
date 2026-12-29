import { Link } from '@inertiajs/react';
import { useState } from 'react';
import DataTable, { SearchBox, type Column } from '../layouts/DataTable';
import Pagination, { type Page } from '../layouts/Pagination';
import { tableCopy } from '../layouts/table';
import { Button, Card, EmptyState, IconLabel, StatCard } from '../layouts/ui';
import { textLink } from '../layouts/chrome';
import { deleteRecord, Facts, FileLink, IconAction, LinkButton, RowActions, useVoter, VoterPage, type Gate, type ListRow } from '../voterslip/ui';

export type VoterRow = {
    id: number; serial: number | null; voter_no: string; name: string; father: string; mother: string; address: string; birth_date: string; area: string;
    showUrl: string; editUrl: string; deleteUrl: string;
};
type Props = {
    gate: Gate; list: ListRow & { details: Record<string, string>; fileName: string | null };
    voters: Page<VoterRow> | null; query: { q: string }; currentUrl: string; addUrl: string; indexUrl: string;
};

export default function VoterList({ gate, list, voters, query, addUrl, indexUrl }: Props) {
    const { locale, copy, number, day } = useVoter();
    const words = copy.list;
    const [showAll, setShowAll] = useState(false);
    const digits = (value: string) => (locale === 'bn' ? value.replace(/[0-9]/g, (digit) => number(Number(digit))) : value);
    const about = list.note || (list.area && copy.lists.areaLine.replace(':area', list.area));
    const details = list.details;

    const columns: Column<VoterRow>[] = [
        { id: 'serial', header: copy.fields.serial, cell: (row) => <span className="tabular-nums">{row.serial === null ? copy.common.none : digits(String(row.serial))}</span> },
        { id: 'name', header: copy.fields.name, cell: (row) => <Link href={row.showUrl} className={textLink + ' wrap-anywhere text-left'}>{row.name}</Link> },
        { id: 'voterNo', header: copy.fields.voterNo, cell: (row) => <span className="tabular-nums">{digits(row.voter_no)}</span> },
        { id: 'birth', header: copy.fields.birthDate, cell: (row) => (row.birth_date === '' ? copy.common.none : day(row.birth_date)) },
        { id: 'father', header: copy.fields.father, cell: (row) => row.father || copy.common.none },
        { id: 'mother', header: copy.fields.mother, cell: (row) => row.mother || copy.common.none },
        { id: 'address', header: copy.fields.address, cell: (row) => row.address || copy.common.none },
        {
            id: 'action', header: copy.common.action, end: true,
            cell: (row) => (
                <RowActions>
                    <IconAction icon="eye" label={`${copy.common.view}: ${row.name}`} href={row.showUrl} />
                    {gate.allowed && <IconAction icon="pen" label={`${copy.common.edit}: ${row.name}`} href={row.editUrl} />}
                    <IconAction icon="trash" danger label={`${copy.common.remove}: ${row.name}`}
                        onClick={() => void deleteRecord(row.deleteUrl, words.voterConfirm.replace(':name', row.name).replace(':number', digits(row.voter_no)))} />
                </RowActions>
            ),
        },
    ];

    return (
        <VoterPage title={list.title} subtitle={about || undefined} back={indexUrl} gate={gate} actions={<>
            {gate.allowed && <>
                <LinkButton href={list.makeUrl} icon="printer" variant="accent">{copy.common.make}</LinkButton>
                <LinkButton href={list.editUrl} icon="pen">{copy.common.edit}</LinkButton>
                <FileLink href={list.csvUrl}>{copy.lists.csv}</FileLink>
                {list.fileUrl !== null && <FileLink href={list.fileUrl}>{details.gender !== undefined && details.gender !== '' ? copy.lists.original : copy.lists.originalFile}</FileLink>}
            </>}
            <Button variant="danger" onClick={() => void deleteRecord(list.deleteUrl, copy.lists.removeConfirm.replace(':title', list.title).replace(':count', number(list.count)))}>
                <IconLabel icon="trash">{copy.common.remove}</IconLabel>
            </Button>
        </>}>
            <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label={words.total} value={number(list.count)} strong />
                <StatCard label={words.centre} value={list.centre ?? copy.lists.unchosen} />
                <StatCard label={words.area} value={list.area || copy.common.none} />
            </div>

            <Button variant="secondary" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                <IconLabel icon="info">{showAll ? words.hideAll : words.showAll}</IconLabel>
            </Button>
            {showAll && (
                <Card>
                    <Facts rows={[
                        [copy.details.gender, details.gender ?? ''],
                        [copy.details.district, details.district ?? ''],
                        [copy.details.upazila, details.upazila ?? ''],
                        [copy.details.union, details.union ?? ''],
                        [copy.details.ward, digits(details.ward ?? '')],
                        [copy.details.area, details.area ?? ''],
                        [copy.details.area_no, digits(details.area_no ?? '')],
                        [words.postAndCode, [details.post_office, digits(details.post_code ?? '')].filter(Boolean).join(' - ')],
                        [copy.details.published, details.published ? day(details.published) : ''],
                        [words.file, list.fileName ?? ''],
                    ]} />
                </Card>
            )}

            {voters !== null && (
                <>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                        <SearchBox key={query.q} label={words.search} hint={words.hint} value={query.q} />
                        <LinkButton href={addUrl} icon="plus" variant="primary">{words.addVoter}</LinkButton>
                    </div>
                    {voters.data.length === 0
                        ? <EmptyState message={query.q !== '' ? tableCopy[locale].noMatch : words.empty} />
                        : <DataTable caption={list.title} columns={columns} rows={voters.data} rowKey={(row) => row.id} />}
                    <Pagination page={voters} locale={locale} />
                </>
            )}
        </VoterPage>
    );
}
