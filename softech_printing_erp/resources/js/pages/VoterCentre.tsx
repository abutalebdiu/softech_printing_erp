import { Link } from '@inertiajs/react';
import DataTable, { type Column } from '../layouts/DataTable';
import { textLink } from '../layouts/chrome';
import { Button, EmptyState, IconLabel, StatCard } from '../layouts/ui';
import { deleteRecord, IconAction, LinkButton, RowActions, useVoter, VoterPage, type Gate, type ListRow } from '../voterslip/ui';

type Props = {
    gate: Gate; centre: { id: number; name: string; address: string | null; note: string | null }; lists: ListRow[];
    editUrl: string; deleteUrl: string; makeUrl: string; backUrl: string;
};

export default function VoterCentre({ gate, centre, lists, editUrl, deleteUrl, makeUrl, backUrl }: Props) {
    const { copy, number } = useVoter();
    const words = copy.centres;
    const columns: Column<ListRow>[] = [
        { id: 'list', header: copy.lists.list, cell: (row) => <Link href={row.showUrl} className={textLink + ' wrap-anywhere text-left'}>{row.title}</Link> },
        { id: 'voters', header: words.voters, cell: (row) => <span className="tabular-nums">{number(row.count)}</span> },
        {
            id: 'action', header: copy.common.action, end: true,
            cell: (row) => (
                <RowActions>
                    <IconAction icon="eye" label={`${copy.common.view}: ${row.title}`} href={row.showUrl} />
                    {gate.allowed && <IconAction icon="printer" label={`${copy.common.make}: ${row.title}`} href={row.makeUrl} />}
                </RowActions>
            ),
        },
    ];

    return (
        <VoterPage title={centre.name} subtitle={centre.address ?? undefined} back={backUrl} gate={gate} actions={<>
            {gate.allowed && <>
                {lists.length > 0 && <LinkButton href={makeUrl} icon="printer" variant="accent">{copy.common.make}</LinkButton>}
                <LinkButton href={editUrl} icon="pen">{copy.common.edit}</LinkButton>
            </>}
            <Button variant="danger" onClick={() => void deleteRecord(deleteUrl, words.removeConfirm.replace(':name', centre.name))}><IconLabel icon="trash">{copy.common.remove}</IconLabel></Button>
        </>}>
            <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label={words.lists} value={number(lists.length)} />
                <StatCard label={words.total} value={number(lists.reduce((sum, list) => sum + list.count, 0))} strong />
                <StatCard label={words.note} value={centre.note || copy.common.none} />
            </div>
            {lists.length === 0 ? <EmptyState message={words.noLists} /> : <DataTable caption={words.lists} columns={columns} rows={lists} rowKey={(row) => row.id} />}
        </VoterPage>
    );
}
