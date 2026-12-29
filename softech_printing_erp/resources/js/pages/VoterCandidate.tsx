import { useMemo, useState } from 'react';
import { Button, Card, chipLink, IconLabel, StatCard } from '../layouts/ui';
import { callLine, candidateDefaults, DESIGN_IDS, placeOf, previewVoter, ROLES, toDrawing, type DesignId, type SavedCandidate } from '../voterslip/candidate';
import { deleteRecord, Facts, LinkButton, SlipPreview, usePictures, useVoter, VoterPage, type Gate } from '../voterslip/ui';

type Props = { gate: Gate; candidate: SavedCandidate; picturesUrl: string; editUrl: string; deleteUrl: string; makeUrl: string; backUrl: string };

export default function VoterCandidate({ gate, candidate, picturesUrl, editUrl, deleteUrl, makeUrl, backUrl }: Props) {
    const { locale, copy, day } = useVoter();
    const words = copy.candidates;
    const [design, setDesign] = useState<DesignId>('tall');
    const pictures = usePictures(picturesUrl);
    const drawing = useMemo(() => (pictures === null ? null : toDrawing(candidate, pictures, design, locale)), [candidate, pictures, design, locale]);
    const post = candidateDefaults[locale].roles[ROLES.indexOf(candidate.role)];
    const has = (yes: boolean) => (yes ? words.has : words.hasNot);

    return (
        <VoterPage title={candidate.name} subtitle={[post, placeOf(candidate, locale)].filter(Boolean).join(' · ')} back={backUrl} gate={gate} actions={<>
            {gate.allowed && <>
                <LinkButton href={makeUrl} icon="printer" variant="accent">{copy.common.make}</LinkButton>
                <LinkButton href={editUrl} icon="pen">{copy.common.edit}</LinkButton>
            </>}
            <Button variant="danger" onClick={() => void deleteRecord(deleteUrl, words.removeConfirm.replace(':name', candidate.name))}><IconLabel icon="trash">{copy.common.remove}</IconLabel></Button>
        </>}>
            <div className="grid gap-3 sm:grid-cols-3">
                <StatCard label={words.symbol} value={candidate.symbol_name || copy.common.none} strong />
                <StatCard label={words.voteDate} value={candidate.vote_date === '' ? copy.common.none : day(candidate.vote_date)} />
                <StatCard label={words.phone} value={candidate.phone === '' ? copy.common.none : <bdi>{candidate.phone}</bdi>} />
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
                <Card>
                    <Facts rows={[
                        [words.address, candidate.address],
                        [words.heading, candidate.heading || candidateDefaults[locale].heading],
                        [words.call, callLine({ call: candidate.call_line, symbolName: candidate.symbol_name }, locale)],
                        [words.photo, has(candidate.has_photo)],
                        [words.symbolPicture, has(candidate.has_symbol)],
                        [words.poster, has(candidate.has_poster)],
                        [words.note, candidate.note],
                    ]} />
                </Card>
                <Card title={words.preview}>
                    <div className="space-y-3">
                        <div className="flex flex-wrap gap-2" role="group" aria-label={words.previewFor}>
                            {DESIGN_IDS.map((id) => (
                                <button key={id} type="button" className={chipLink} aria-current={design === id ? 'true' : undefined} onClick={() => setDesign(id)}><IconLabel icon={design === id ? 'check' : 'image'}>{copy.make.designs[id]}</IconLabel></button>
                            ))}
                        </div>
                        {drawing === null ? <p role="status" className="text-muted">{words.loading}</p>
                            : <SlipPreview lang={locale} size={design === 'compact' ? 6 : 4} candidate={drawing} voter={previewVoter(locale)} date={candidate.vote_date} label={words.preview} />}
                    </div>
                </Card>
            </div>
        </VoterPage>
    );
}
