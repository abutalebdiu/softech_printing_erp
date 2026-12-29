import { useHttp } from '@inertiajs/react';
import { useState, type FormEvent } from 'react';
import { tableCopy } from '../layouts/table';
import { Button, chipLink, Field, fieldControl, IconLabel, Notice, Select, StatusBadge } from '../layouts/ui';
import type { SortBy } from './model';
import { IconAction, LinkButton, useVoter, type ListRow } from './ui';

export type Who = 'all' | 'range' | 'some';
export type Picked = { id: number; listId: number; serial: number | null; name: string; voterNo: string };

/** The choice of voters: which lists, which of their voters and in what order the slips come out. */
export type Choice = { lists: number[]; who: Who; from: string; to: string; picked: Picked[]; sort: SortBy };

type Props = {
    choice: Choice; onChange: (change: Partial<Choice>) => void; lists: ListRow[]; centres: { id: number; name: string }[];
    searchUrl: string; newListUrl: string; most: number;
};

const card = 'flex min-h-11 cursor-pointer items-start gap-3 rounded-card border-2 border-line bg-white p-3 has-checked:border-blue-700 has-checked:bg-blue-50';

export default function PickVoters({ choice, onChange, lists, centres, searchUrl, newListUrl, most }: Props) {
    const { locale, copy, number } = useVoter();
    const words = copy.make;
    const search = useHttp<Record<string, string>, { voters: Picked[] }>({});
    const [term, setTerm] = useState('');
    const [found, setFound] = useState<Picked[] | null>(null);
    const [failed, setFailed] = useState(false);
    const withoutCentre = lists.filter((list) => choice.who !== 'some' && choice.lists.includes(list.id) && list.centre === null);
    const usedCentres = centres.filter((centre) => lists.some((list) => list.centreId === centre.id));
    const digits = (value: string) => (locale === 'bn' ? value.replace(/[0-9]/g, (digit) => number(Number(digit))) : value);

    async function find(event: FormEvent) {
        event.preventDefault();
        if (term.trim() === '' || choice.lists.length === 0) return;
        const query = new URLSearchParams([...choice.lists.map((id) => ['lists[]', String(id)]), ['q', term.trim()]]);
        setFailed(false);
        try {
            const result = await search.get(searchUrl + '?' + query.toString());
            setFound(result?.voters ?? []);
        } catch {
            setFailed(true);
        }
    }

    if (lists.length === 0) {
        return <div className="space-y-3"><p className="text-muted">{words.noLists}</p><LinkButton href={newListUrl} icon="plus" variant="primary">{words.newList}</LinkButton></div>;
    }

    return (
        <div className="space-y-5">
            <fieldset className="space-y-3">
                <legend className="mb-2 text-lg font-bold text-ink">{words.whichList}</legend>
                {usedCentres.length > 0 && (
                    <div className="max-w-sm">
                        <Field id="by-centre" label={words.byCentre}>
                            <Select id="by-centre" value="" onChange={(event) => {
                                const centre = Number(event.currentTarget.value);
                                if (centre > 0) onChange({ lists: lists.filter((list) => list.centreId === centre).map((list) => list.id), picked: [] });
                            }}>
                                <option value="">{copy.common.none}</option>
                                {usedCentres.map((centre) => <option key={centre.id} value={centre.id}>{centre.name}</option>)}
                            </Select>
                        </Field>
                    </div>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                    {lists.map((list) => (
                        <label key={list.id} className={card}>
                            <input type="checkbox" className="mt-1 size-5 shrink-0" checked={choice.lists.includes(list.id)} onChange={(event) => {
                                const chosen = event.currentTarget.checked ? [...choice.lists, list.id] : choice.lists.filter((id) => id !== list.id);
                                onChange({ lists: chosen, picked: choice.picked.filter((voter) => chosen.includes(voter.listId)) });
                            }} />
                            <span className="min-w-0 flex-1">
                                <span className="block font-semibold text-ink wrap-anywhere">{list.title}</span>
                                <span className="block text-sm text-muted">{copy.common.people.replace(':count', number(list.count))}</span>
                                <StatusBadge tone={list.centre === null ? 'warning' : 'neutral'} className="mt-1">{list.centre ?? copy.lists.unchosen}</StatusBadge>
                            </span>
                        </label>
                    ))}
                </div>
                {withoutCentre.map((list) => (
                    <div key={list.id} className="flex flex-wrap items-center gap-2">
                        <Notice tone="error">{words.noCentreWarning.replace(':title', list.title)}</Notice>
                        <LinkButton href={list.editUrl} icon="pin">{words.setCentre}</LinkButton>
                    </div>
                ))}
            </fieldset>

            <fieldset className="space-y-3">
                <legend className="mb-2 text-lg font-bold text-ink">{words.who}</legend>
                <div className="flex flex-wrap gap-2">
                    {([['all', words.everyone], ['range', words.range], ['some', words.picked]] as [Who, string][]).map(([who, label]) => (
                        <button key={who} type="button" className={chipLink} aria-current={choice.who === who ? 'true' : undefined} onClick={() => onChange({ who })}><IconLabel icon={({ all: 'users', range: 'list', some: 'check' } as const)[who]}>{label}</IconLabel></button>
                    ))}
                </div>
                {choice.who === 'range' && (
                    <div className="grid max-w-md gap-3 sm:grid-cols-2">
                        {(['from', 'to'] as const).map((key) => (
                            <Field key={key} id={'range-' + key} label={words[key]}>
                                <input id={'range-' + key} className={fieldControl} inputMode="numeric" maxLength={6} value={choice[key]} onChange={(event) => onChange({ [key]: event.currentTarget.value })} />
                            </Field>
                        ))}
                    </div>
                )}
            </fieldset>

            {choice.who === 'some' && (
                <div className="space-y-3">
                    {choice.lists.length === 0 ? <p className="text-muted">{words.chooseListFirst}</p> : (
                        <form role="search" onSubmit={(event) => void find(event)} className="max-w-xl">
                            <label htmlFor="pick-search" className="block font-medium">{words.find}</label>
                            <div className="mt-1 flex gap-2">
                                <input id="pick-search" type="search" className={fieldControl + ' mt-0! min-w-0'} placeholder={words.findHint} maxLength={60} autoComplete="off"
                                    value={term} onChange={(event) => setTerm(event.currentTarget.value)} />
                                <Button type="submit" disabled={search.processing}><IconLabel icon="search">{tableCopy[locale].search}</IconLabel></Button>
                            </div>
                        </form>
                    )}
                    {failed && <Notice tone="error">{copy.common.failed}</Notice>}
                    {found !== null && (found.length === 0 ? <p role="status" className="text-muted">{copy.common.nothing}</p> : (
                        <ul className="divide-y divide-line rounded-control border border-line">
                            {found.map((voter) => {
                                const added = choice.picked.some((entry) => entry.id === voter.id);

                                return (
                                    <li key={voter.id} className="flex flex-wrap items-center justify-between gap-2 p-2 px-3">
                                        <span className="min-w-0 wrap-anywhere"><span className="font-semibold">{voter.name}</span>
                                            <span className="block text-sm text-muted">{voter.serial === null ? '' : digits(String(voter.serial)) + ' · '}{digits(voter.voterNo)}</span></span>
                                        <Button variant="secondary" disabled={added || choice.picked.length >= most} onClick={() => onChange({ picked: [...choice.picked, voter] })}>
                                            <IconLabel icon={added ? 'check' : 'plus'}>{added ? words.added : copy.common.add}</IconLabel>
                                        </Button>
                                    </li>
                                );
                            })}
                        </ul>
                    ))}
                    {choice.picked.length > 0 && (
                        <div>
                            <p className="mb-1 font-semibold">{words.picked}: {copy.common.people.replace(':count', number(choice.picked.length))}</p>
                            <ul className="divide-y divide-line rounded-control border border-line bg-carbon">
                                {choice.picked.map((voter) => (
                                    <li key={voter.id} className="flex items-center justify-between gap-2 py-1 ps-3 pe-1">
                                        <span className="min-w-0 wrap-anywhere">{voter.serial === null ? '' : digits(String(voter.serial)) + '. '}{voter.name}</span>
                                        <IconAction icon="close" danger label={`${words.remove}: ${voter.name}`} onClick={() => onChange({ picked: choice.picked.filter((entry) => entry.id !== voter.id) })} />
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}

            <fieldset>
                <legend className="mb-2 text-lg font-bold text-ink">{words.sort}</legend>
                <div className="flex flex-wrap gap-2">
                    {(['serial', 'address', 'name'] as const).map((sort) => (
                        <button key={sort} type="button" className={chipLink} aria-current={choice.sort === sort ? 'true' : undefined} onClick={() => onChange({ sort })}><IconLabel icon="sort">{words.sorts[sort]}</IconLabel></button>
                    ))}
                </div>
            </fieldset>
        </div>
    );
}
