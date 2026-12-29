import { Card } from '../layouts/ui';
import type { DesignId } from '../voterslip/candidate';
import type { PerSheet, SlipField, SlipLang, SortBy } from '../voterslip/model';
import type { Who } from '../voterslip/PickVoters';
import { Facts, LinkButton, useVoter, VoterPage, type Gate } from '../voterslip/ui';

type Run = {
    id: number; at: string; candidate: string | null; count: number; parts: number; picked: number; lists: string[];
    options: { lists: number[]; who: Who; from: number | null; to: number | null; sort: SortBy; design: DesignId | null; size: PerSheet; language: SlipLang; fields: SlipField[] };
};

export default function VoterSlipRun({ gate, run, againUrl, backUrl }: { gate: Gate; run: Run; againUrl: string; backUrl: string }) {
    const { locale, copy, number, moment } = useVoter();
    const { run: words, make } = copy;
    const { options } = run;
    const whose = run.candidate ?? make.plain;
    const tiles: [string, number][] = [
        [words.slips, run.count], [words.pages, options.size], [words.paper, Math.ceil(run.count / options.size)], [words.pdfs, run.parts],
    ];
    const gone = options.lists.length - run.lists.length;
    const who = options.who === 'all' ? make.everyone
        : options.who === 'range' ? words.rangeText.replace(':from', number(options.from ?? 0)).replace(':to', number(options.to ?? 0))
            : words.pickedText.replace(':count', number(run.picked));

    return (
        <VoterPage title={words.title} subtitle={`${whose} · ${moment(run.at)}`} back={backUrl} gate={gate}
            actions={gate.allowed ? <LinkButton href={againUrl} icon="rotate" variant="accent">{words.again}</LinkButton> : undefined}>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {tiles.map(([label, value]) => (
                    <div key={label} className="rounded-card border border-line bg-white p-4">
                        <dt className="text-sm font-medium text-muted">{label}</dt>
                        <dd className="text-2xl font-bold tabular-nums text-ink">{number(value)}</dd>
                    </div>
                ))}
            </dl>

            <Card title={make.summary}>
                <Facts rows={[
                    [make.forWhom, whose],
                    [words.lists, [...run.lists, ...Array<string>(Math.max(0, gone)).fill(words.gone)].join(', ')],
                    [words.who, who],
                    [words.sort, make.sorts[options.sort]],
                    [make.design, options.design === null ? '' : make.designs[options.design]],
                    [make.fields, options.size === 14 ? '' : options.fields.map((field) => make.fieldNames[field]).join(', ')],
                    [make.language, options.language === 'bn' ? 'বাংলা' : 'English'],
                ]} />
                <p className="mt-4 text-sm text-muted">{words.againHint}</p>
            </Card>
        </VoterPage>
    );
}
