import { Link, usePage } from '@inertiajs/react';
import DataTable, { SearchBox, type Column } from '../layouts/DataTable';
import { textLink } from '../layouts/chrome';
import Pagination, { type Page } from '../layouts/Pagination';
import { listHref, tableCopy } from '../layouts/table';
import { chipLink, EmptyState, IconLabel } from '../layouts/ui';
import { candidateDefaults, placeOf, ROLES, type Role } from '../voterslip/candidate';
import { deleteRecord, IconAction, LinkButton, RowActions, useVoter, VoterPage, type Gate } from '../voterslip/ui';

type Row = {
    id: number; name: string; role: Role; union_name: string | null; ward: string | null; symbol_name: string | null; phone: string | null;
    showUrl: string; editUrl: string; deleteUrl: string; makeUrl: string;
};
type Props = { gate: Gate; candidates: Page<Row>; query: { q: string; role: string }; currentUrl: string; createUrl: string };

export default function VoterCandidates({ gate, candidates, query, createUrl }: Props) {
    const { url } = usePage();
    const { locale, copy } = useVoter();
    const words = copy.candidates;
    const roles = candidateDefaults[locale].roles;
    const columns: Column<Row>[] = [
        { id: 'candidate', header: words.candidate, cell: (row) => <Link href={row.showUrl} className={textLink + ' wrap-anywhere text-left'}>{row.name}</Link> },
        {
            id: 'post', header: words.post,
            cell: (row) => <>
                <span className="block">{roles[ROLES.indexOf(row.role)]}</span>
                <span className="block text-sm text-muted">{placeOf({ role: row.role, union_name: row.union_name ?? '', ward: row.ward ?? '' }, locale)}</span>
            </>,
        },
        { id: 'symbol', header: words.symbol, cell: (row) => row.symbol_name || copy.common.none },
        { id: 'phone', header: words.phone, cell: (row) => (row.phone ? <bdi>{row.phone}</bdi> : copy.common.none) },
        {
            id: 'action', header: copy.common.action, end: true,
            cell: (row) => (
                <RowActions>
                    <IconAction icon="eye" label={`${copy.common.view}: ${row.name}`} href={row.showUrl} />
                    {gate.allowed && <>
                        <IconAction icon="pen" label={`${copy.common.edit}: ${row.name}`} href={row.editUrl} />
                        <IconAction icon="printer" label={`${copy.common.make}: ${row.name}`} href={row.makeUrl} />
                    </>}
                    <IconAction icon="trash" danger label={`${copy.common.remove}: ${row.name}`} onClick={() => void deleteRecord(row.deleteUrl, words.removeConfirm.replace(':name', row.name))} />
                </RowActions>
            ),
        },
    ];

    return (
        <VoterPage title={words.title} gate={gate} actions={gate.allowed && <LinkButton href={createUrl} icon="plus" variant="accent">{words.add}</LinkButton>}>
            <SearchBox key={query.q} label={words.search} hint={words.hint} value={query.q} />
            <nav className="flex flex-wrap gap-2" aria-label={words.role}>
                <Link href={listHref(url, { role: null })} className={chipLink} aria-current={query.role === '' ? 'true' : undefined}><IconLabel icon="list">{words.all}</IconLabel></Link>
                {ROLES.map((role, index) => (
                    <Link key={role} href={listHref(url, { role })} className={chipLink} aria-current={query.role === role ? 'true' : undefined}><IconLabel icon="users">{roles[index]}</IconLabel></Link>
                ))}
            </nav>
            {candidates.data.length === 0
                ? <EmptyState message={query.q !== '' || query.role !== '' ? tableCopy[locale].noMatch : words.empty} />
                : <DataTable caption={words.title} columns={columns} rows={candidates.data} rowKey={(row) => row.id} />}
            <Pagination page={candidates} locale={locale} />
        </VoterPage>
    );
}
