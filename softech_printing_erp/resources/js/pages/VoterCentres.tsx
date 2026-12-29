import { Link } from '@inertiajs/react';
import DataTable, { type Column } from '../layouts/DataTable';
import { textLink } from '../layouts/chrome';
import { EmptyState } from '../layouts/ui';
import { deleteRecord, IconAction, LinkButton, RowActions, useVoter, VoterPage, type Gate } from '../voterslip/ui';

type Centre = { id: number; name: string; address: string | null; lists: number; voters: number; showUrl: string; editUrl: string; deleteUrl: string };
type Props = { gate: Gate; centres: Centre[]; createUrl: string };

export default function VoterCentres({ gate, centres, createUrl }: Props) {
    const { copy, number } = useVoter();
    const words = copy.centres;
    const columns: Column<Centre>[] = [
        { id: 'centre', header: words.centre, cell: (row) => <Link href={row.showUrl} className={textLink + ' wrap-anywhere text-left'}>{row.name}</Link> },
        { id: 'address', header: words.address, cell: (row) => row.address || copy.common.none },
        { id: 'lists', header: words.lists, cell: (row) => <span className="tabular-nums">{number(row.lists)}</span> },
        { id: 'voters', header: words.voters, cell: (row) => <span className="tabular-nums">{number(row.voters)}</span> },
        {
            id: 'action', header: copy.common.action, end: true,
            cell: (row) => (
                <RowActions>
                    <IconAction icon="eye" label={`${copy.common.view}: ${row.name}`} href={row.showUrl} />
                    {gate.allowed && <IconAction icon="pen" label={`${copy.common.edit}: ${row.name}`} href={row.editUrl} />}
                    <IconAction icon="trash" danger label={`${copy.common.remove}: ${row.name}`} onClick={() => void deleteRecord(row.deleteUrl, words.removeConfirm.replace(':name', row.name))} />
                </RowActions>
            ),
        },
    ];

    return (
        <VoterPage title={words.title} gate={gate} actions={gate.allowed && <LinkButton href={createUrl} icon="plus" variant="accent">{words.add}</LinkButton>}>
            {centres.length === 0 ? <EmptyState message={words.empty} /> : <DataTable caption={words.title} columns={columns} rows={centres} rowKey={(row) => row.id} />}
        </VoterPage>
    );
}
