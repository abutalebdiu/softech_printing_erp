import { Button, Card, IconLabel } from '../layouts/ui';
import { deleteRecord, Facts, LinkButton, SlipPreview, useVoter, VoterPage } from '../voterslip/ui';

type Voter = { id: number; serial: number | null; voter_no: string; name: string; father: string; mother: string; address: string; birth_date: string; area: string };
type Props = { list: { id: number; title: string; centre: string | null }; voter: Voter; editUrl: string; deleteUrl: string; makeUrl: string; backUrl: string };

export default function VoterShow({ list, voter, editUrl, deleteUrl, makeUrl, backUrl }: Props) {
    const { locale, copy, number, day } = useVoter();
    const digits = (value: string) => (locale === 'bn' ? value.replace(/[0-9]/g, (digit) => number(Number(digit))) : value);
    const voterNo = digits(voter.voter_no);

    return (
        <VoterPage title={voter.name} subtitle={copy.voter.number.replace(':number', voterNo)} back={backUrl} actions={<>
            <LinkButton href={makeUrl} icon="printer" variant="accent">{copy.voter.slip}</LinkButton>
            <LinkButton href={editUrl} icon="pen">{copy.common.edit}</LinkButton>
            <Button variant="danger" onClick={() => void deleteRecord(deleteUrl, copy.list.voterConfirm.replace(':name', voter.name).replace(':number', voterNo))}>
                <IconLabel icon="trash">{copy.common.remove}</IconLabel>
            </Button>
        </>}>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <Card title={copy.voter.info}>
                    <Facts rows={[
                        [copy.fields.serial, voter.serial === null ? '' : digits(String(voter.serial))],
                        [copy.fields.name, voter.name],
                        [copy.fields.voterNo, voterNo],
                        [copy.fields.birthDate, voter.birth_date === '' ? '' : day(voter.birth_date)],
                        [copy.fields.father, voter.father],
                        [copy.fields.mother, voter.mother],
                        [copy.fields.address, voter.address],
                        [copy.fields.area, voter.area],
                        [copy.fields.centre, list.centre ?? copy.lists.unchosen],
                        [copy.lists.list, list.title],
                    ]} />
                </Card>
                <Card title={copy.voter.preview}>
                    <SlipPreview lang={locale} size={6} label={copy.voter.preview} voter={{
                        serial: String(voter.serial ?? ''), name: voter.name, voterNo: voter.voter_no, centre: list.centre ?? '', area: '',
                        father: voter.father, address: voter.address,
                    }} />
                </Card>
            </div>
        </VoterPage>
    );
}
