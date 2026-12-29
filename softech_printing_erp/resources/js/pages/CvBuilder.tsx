import { usePage } from '@inertiajs/react';
import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { cvCopy } from '../cv/copy';
import {
    addVersion, blankDoc, checkKeywords, emptyEntry, isLetter, keywordsOf, KINDS, LIMITS, layoutsOf, parse, sampleBody, sectionsOf, serialize,
    switchKind, switchLang, usesPhoto, type Doc, type DocLang, type Entry, type Kind, type Layout, type Version,
} from '../cv/model';
import { preparePhoto } from '../cv/photo';
import { DocumentPage, FitPage } from '../cv/Preview';
import { cvDocx, WORD_TYPE } from '../cv/word';
import { labelsFor } from '../cv/words';
import { textLink, useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import { askConfirm } from '../layouts/confirm';
import { PanelTabs } from '../layouts/page';
import { IconLabel } from '../layouts/ui';
import PageTitle from '../layouts/PageTitle';
import { downloadPhoto } from '../photo/exports';

type Locale = 'bn' | 'en';
type ListKey = 'experience' | 'education';
type Part = 'start' | ReturnType<typeof sectionsOf>[number] | 'check' | 'versions';
const partIcons = {
    start: 'file', person: 'idCard', summary: 'list', experience: 'clipboard', education: 'book', skills: 'target', languages: 'globe',
    extras: 'tag', letter: 'send', check: 'search', versions: 'save',
} as const;

const control = 'block min-h-11 w-full rounded-lg border border-field bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const primaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-800 px-5 font-semibold text-white hover:bg-blue-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
const fileButton = secondaryButton + ' cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-700';
const card = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5';
const MAX_FILE = 700_000;

function Field({ id, label, value, onChange, max = LIMITS.short, hint, ltr = false }: {
    id: string; label: string; value: string; onChange: (value: string) => void; max?: number; hint?: string; ltr?: boolean;
}) {
    return (
        <div className="space-y-1.5">
            <label htmlFor={id} className="block font-semibold text-slate-900">{label}</label>
            <input id={id} type="text" autoComplete="off" maxLength={max} value={value} dir={ltr ? 'ltr' : undefined} className={control}
                aria-describedby={hint ? id + '-hint' : undefined} onChange={(event) => onChange(event.currentTarget.value)} />
            {hint && <p id={id + '-hint'} className="text-sm text-slate-600">{hint}</p>}
        </div>
    );
}

function Area({ id, label, value, onChange, rows = 4, max = LIMITS.text, hint, quiet = false }: {
    id: string; label: string; value: string; onChange: (value: string) => void; rows?: number; max?: number; hint?: string; quiet?: boolean;
}) {
    return (
        <div className="space-y-1.5">
            <label htmlFor={id} className={quiet ? 'sr-only' : 'block font-semibold text-slate-900'}>{label}</label>
            <textarea id={id} rows={rows} maxLength={max} value={value} className={control} aria-describedby={hint ? id + '-hint' : undefined}
                onChange={(event) => onChange(event.currentTarget.value)} />
            {hint && <p id={id + '-hint'} className="text-sm text-slate-600">{hint}</p>}
        </div>
    );
}

function Card({ id, title, children }: { id: string; title: string; children: ReactNode }) {
    return (
        <section aria-labelledby={id} className={card}>
            <h2 id={id} className="text-xl font-semibold text-slate-950">{title}</h2>
            {children}
        </section>
    );
}

function Choice<T extends string>({ name, legend, options, value, onChange, hint, quiet = false }: {
    name: string; legend: string; options: { value: T; label: string; hint?: string }[]; value: T; onChange: (value: T) => void; hint?: string; quiet?: boolean;
}) {
    return (
        <fieldset className="space-y-2">
            <legend className={quiet ? 'sr-only' : 'font-semibold text-slate-900'}>{legend}</legend>
            {hint && <p className="text-sm text-slate-600">{hint}</p>}
            <div className="grid gap-2 sm:grid-cols-2">
                {options.map((option) => (
                    <label key={option.value} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-slate-300 p-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-700">
                        <input type="radio" name={name} className="mt-0.5 size-5 shrink-0" checked={value === option.value} onChange={() => onChange(option.value)} />
                        <span>
                            <span className="block font-semibold text-slate-900">{option.label}</span>
                            {option.hint && <span className="block text-sm text-slate-700">{option.hint}</span>}
                        </span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
}

function EntryList({ list, rows, copy, numbers, title, titleLabel, placeLabel, detailsLabel, onChange }: {
    list: ListKey; rows: Entry[]; copy: (typeof cvCopy)['bn']; numbers: Intl.NumberFormat; title: string; titleLabel: string; placeLabel: string; detailsLabel: string;
    onChange: (rows: Entry[]) => void;
}) {
    const set = (index: number, field: keyof Entry, value: string) => onChange(rows.map((row, at) => (at === index ? { ...row, [field]: value } : row)));

    return (
        <Card id={list + '-title'} title={title}>
            {rows.map((row, index) => (
                <fieldset key={index} className="space-y-3 rounded-xl border border-slate-200 p-3">
                    <legend className="px-1 font-semibold text-slate-900">{copy.entry} {numbers.format(index + 1)}</legend>
                    <Field id={`${list}-${index}-title`} label={titleLabel} value={row.title} onChange={(value) => set(index, 'title', value)} />
                    <Field id={`${list}-${index}-place`} label={placeLabel} value={row.place} onChange={(value) => set(index, 'place', value)} />
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field id={`${list}-${index}-from`} label={copy.from} value={row.from} max={40} onChange={(value) => set(index, 'from', value)} />
                        <Field id={`${list}-${index}-to`} label={copy.to} value={row.to} max={40} onChange={(value) => set(index, 'to', value)} />
                    </div>
                    <Area id={`${list}-${index}-details`} label={detailsLabel} value={row.details} rows={3} onChange={(value) => set(index, 'details', value)} />
                    <button type="button" className={secondaryButton} onClick={() => onChange(rows.filter((unused, at) => at !== index))}><IconLabel icon="trash">{copy.removeEntry} {numbers.format(index + 1)}</IconLabel></button>
                </fieldset>
            ))}
            <div className="space-y-1.5">
                <button type="button" className={secondaryButton} disabled={rows.length >= LIMITS.entries} onClick={() => onChange([...rows, emptyEntry()])}><IconLabel icon="plus">{copy.addEntry}</IconLabel></button>
                {rows.length >= LIMITS.entries && <p className="text-sm text-slate-600">{copy.entryLimit}</p>}
            </div>
        </Card>
    );
}

function timeText(locale: Locale, at: number): string {
    return new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(at));
}

export default function CvBuilder({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = cvCopy[locale];
    const numbers = useMemo(() => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { useGrouping: false }), [locale]);
    const [doc, setDoc] = useState<Doc>(() => blankDoc('cv', locale));
    const [changed, setChanged] = useState(false);
    const [versions, setVersions] = useState<Version[]>([]);
    const [advert, setAdvert] = useState('');
    const [position, setPosition] = useState('');
    const [fullSize, setFullSize] = useState(false);
    const [part, setPart] = useState<Part>('start');
    const [status, setStatus] = useState<{ text: string; problem: boolean }>({ text: '', problem: false });
    const [wordResult, setWordResult] = useState<'wordSaved' | 'wordFailed' | null>(null);
    useDraftConfirmation(changed, copy.leave);

    useEffect(() => {
        const clear = () => {
            setDoc(blankDoc('cv', 'bn'));
            setVersions([]);
            setAdvert('');
        };
        window.addEventListener('pagehide', clear);

        return () => window.removeEventListener('pagehide', clear);
    }, []);

    const edit = (change: (current: Doc) => Doc) => {
        setDoc(change);
        setChanged(true);
        setStatus({ text: '', problem: false });
        setWordResult(null);
    };
    const person = (field: keyof Doc['person'], value: string) => edit((current) => ({ ...current, person: { ...current.person, [field]: value } }));
    const letter = (field: keyof Doc['letter'], value: string) => edit((current) => ({ ...current, letter: { ...current.letter, [field]: value } }));
    const say = (text: string, problem = false) => setStatus({ text, problem });

    const keywords = useMemo(() => keywordsOf(advert), [advert]);
    const matches = useMemo(() => checkKeywords(keywords, doc), [keywords, doc]);
    const docLabels = labelsFor(doc.kind, doc.lang);

    async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        const result = await preparePhoto(file);
        if (result.ok) {
            edit((current) => ({ ...current, person: { ...current.person, photo: result.photo } }));
        } else {
            say(copy.photoErrors[result.reason], true);
        }
    }

    async function openFile(event: ChangeEvent<HTMLInputElement>) {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (!file) return;
        const opened = file.size > MAX_FILE ? null : parse(await file.text());
        if (opened === null) {
            say(copy.fileBad, true);

            return;
        }
        if (changed && !(await askConfirm(copy.fileReplace))) return;
        setDoc(opened);
        setChanged(false);
        say(copy.fileOpened);
    }

    function saveFile() {
        const link = document.createElement('a');
        const url = URL.createObjectURL(new Blob([serialize(doc)], { type: 'application/json' }));
        link.href = url;
        link.download = `document-${doc.kind}.json`;
        link.click();
        URL.revokeObjectURL(url);
        setChanged(false);
        say(copy.fileSaved);
    }

    function saveWord() {
        try {
            downloadPhoto(new Blob([cvDocx(doc, copy.photoAlt)], { type: WORD_TYPE }), `document-${doc.kind}.docx`);
            setWordResult('wordSaved');
        } catch {
            setWordResult('wordFailed');
        }
    }

    async function insertSample() {
        if (doc.letter.body.trim() !== '' && !(await askConfirm(copy.sampleReplace))) return;
        letter('body', sampleBody(doc.kind, doc.lang, position));
    }

    async function clearAll() {
        if (changed && !(await askConfirm(copy.clearConfirm, { danger: true }))) return;
        setDoc(blankDoc(doc.kind, doc.lang, docLabels));
        setChanged(false);
        say('');
    }

    const today = () => letter('date', new Intl.DateTimeFormat(doc.lang === 'bn' ? 'bn-BD' : 'en-GB', { dateStyle: 'long' }).format(new Date()));
    const sections = sectionsOf(doc.kind);
    const layouts = layoutsOf(doc.kind);
    const summaryTitle = doc.kind === 'marriage' ? copy.summaryMarriage : doc.kind === 'biodata' ? copy.summaryBiodata : copy.summaryTitle;
    const letterKind = isLetter(doc.kind);
    const checks = !(doc.kind === 'biodata' || doc.kind === 'marriage');

    const titles: Record<Part, string> = {
        start: copy.kindTitle, person: copy.personTitle, summary: summaryTitle, experience: copy.experienceTitle, education: copy.educationTitle,
        skills: copy.skillsTitle, languages: copy.languagesTitle, extras: copy.extrasTitle, letter: copy.letterTitle, check: copy.checkTab, versions: copy.versionsTitle,
    };
    const parts: Part[] = ['start', ...sections, ...(checks ? ['check' as const] : []), 'versions'];
    // Another kind of document has other parts, so one that is gone gives way to the first.
    const shown = parts.includes(part) ? part : 'start';
    const next = parts[parts.indexOf(shown) + 1];
    const tabPanel = (id: Part) => ({ id: 'panel-cv-' + id, role: 'tabpanel', 'aria-labelledby': 'tab-cv-' + id, hidden: shown !== id });
    const openPart = (id: Part) => {
        setPart(id);
        document.getElementById('cv-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    return (
        <ToolFrame title={copy.title} homeLabel={copy.home} width="max-w-7xl" fill className="space-y-5 print:max-w-none print:space-y-0 print:p-0">
            <div className="print:hidden">
                <PageTitle>{copy.title}</PageTitle>
                {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
                <p className="mt-2 max-w-3xl text-slate-700">{copy.privacy}</p>
                <a href="#preview-title" className={textLink + ' lg:hidden'}><IconLabel icon="eye">{copy.jumpPreview}</IconLabel></a>
            </div>
            <div id="cv-form" className="scroll-mt-20 print:hidden">
                <PanelTabs label={copy.title} current={`cv-${shown}`} onChange={(id) => setPart(id.slice(3) as Part)}
                    tabs={parts.map((id) => ({ id: `cv-${id}` as const, label: titles[id], icon: partIcons[id] }))} />
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:block">
                <div className="min-w-0 space-y-5 lg:col-span-5 2xl:col-span-6 print:hidden">
                    <div {...tabPanel('start')}>
                    <Card id="start-title" title={copy.kindTitle}>
                        <Choice<Kind> name="cv-kind" legend={copy.kindTitle} quiet value={doc.kind}
                            options={KINDS.map((kind) => ({ value: kind, label: copy.kinds[kind].name, hint: copy.kinds[kind].hint }))}
                            onChange={(kind) => edit((current) => switchKind(current, kind, labelsFor(kind, current.lang)))} />
                        <Choice<DocLang> name="cv-lang" legend={copy.docLangTitle} hint={copy.docLangNote} value={doc.lang}
                            options={(['bn', 'en'] as const).map((lang) => ({ value: lang, label: copy.docLangs[lang] }))}
                            onChange={(lang) => edit((current) => switchLang(current, lang, labelsFor(current.kind, current.lang), labelsFor(current.kind, lang)))} />
                        {layouts.length > 1 && (
                            <Choice<Layout> name="cv-layout" legend={copy.layoutTitle} value={doc.layout}
                                options={layouts.map((layout) => ({ value: layout, label: copy.layouts[layout] }))}
                                onChange={(layout) => edit((current) => ({ ...current, layout }))} />
                        )}
                    </Card>
                    </div>

                    {sections.map((section) => {
                        const card = () => {
                        switch (section) {
                            case 'person':
                                return (
                                    <Card key={section} id="person-title" title={copy.personTitle}>
                                        <Field id="person-name" label={copy.name} value={doc.person.name} onChange={(value) => person('name', value)} />
                                        {!letterKind && doc.kind !== 'marriage' && <Field id="person-headline" label={copy.headline} value={doc.person.headline} onChange={(value) => person('headline', value)} />}
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <Field id="person-phone" label={copy.phone} value={doc.person.phone} max={40} ltr onChange={(value) => person('phone', value)} />
                                            <Field id="person-email" label={copy.email} value={doc.person.email} ltr onChange={(value) => person('email', value)} />
                                        </div>
                                        <Area id="person-address" label={copy.address} value={doc.person.address} rows={2} max={400} onChange={(value) => person('address', value)} />
                                        {usesPhoto(doc.kind) && (
                                            <div className="space-y-2">
                                                <p className="font-semibold text-slate-900">{copy.photoTitle}</p>
                                                {doc.person.photo && <img src={doc.person.photo} alt={copy.photoAlt} className="h-32 w-24 rounded-md border border-slate-300 object-cover" />}
                                                <div className="flex flex-wrap gap-3">
                                                    <label className={fileButton}>
                                                        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={choosePhoto} />
                                                        {doc.person.photo ? copy.photoChange : copy.photoChoose}
                                                    </label>
                                                    {doc.person.photo && <button type="button" className={secondaryButton} onClick={() => edit((current) => ({ ...current, person: { ...current.person, photo: null } }))}><IconLabel icon="trash">{copy.photoRemove}</IconLabel></button>}
                                                </div>
                                                <p className="text-sm text-slate-600">{copy.photoHelp}</p>
                                            </div>
                                        )}
                                    </Card>
                                );
                            case 'summary':
                                return (
                                    <Card key={section} id="summary-title" title={summaryTitle}>
                                        <Area id="summary-text" label={summaryTitle} quiet value={doc.summary} rows={5} onChange={(value) => edit((current) => ({ ...current, summary: value }))} />
                                    </Card>
                                );
                            case 'experience':
                                return (
                                    <EntryList key={section} list="experience" rows={doc.experience} copy={copy} numbers={numbers} title={copy.experienceTitle} titleLabel={copy.jobTitle}
                                        placeLabel={copy.company} detailsLabel={copy.details} onChange={(rows) => edit((current) => ({ ...current, experience: rows }))} />
                                );
                            case 'education':
                                return (
                                    <EntryList key={section} list="education" rows={doc.education} copy={copy} numbers={numbers} title={copy.educationTitle} titleLabel={copy.degree}
                                        placeLabel={copy.school} detailsLabel={copy.resultDetails} onChange={(rows) => edit((current) => ({ ...current, education: rows }))} />
                                );
                            case 'skills':
                                return (
                                    <Card key={section} id="skills-title" title={copy.skillsTitle}>
                                        <Area id="skills-text" label={copy.skillsTitle} quiet value={doc.skills} rows={4} hint={copy.skillsHelp} onChange={(value) => edit((current) => ({ ...current, skills: value }))} />
                                    </Card>
                                );
                            case 'languages':
                                return (
                                    <Card key={section} id="languages-title" title={copy.languagesTitle}>
                                        <Area id="languages-text" label={copy.languagesTitle} quiet value={doc.languages} rows={2} hint={copy.skillsHelp} onChange={(value) => edit((current) => ({ ...current, languages: value }))} />
                                    </Card>
                                );
                            case 'extras':
                                return (
                                    <Card key={section} id="extras-title" title={copy.extrasTitle}>
                                        {doc.extras.map((extra, index) => (
                                            <div key={index} className="space-y-2 rounded-xl border border-slate-200 p-3">
                                                <div className="grid gap-3 sm:grid-cols-2">
                                                <Field id={`extra-${index}-label`} label={copy.extraLabel} value={extra.label} max={80}
                                                    onChange={(value) => edit((current) => ({ ...current, extras: current.extras.map((row, at) => (at === index ? { ...row, label: value } : row)) }))} />
                                                <Field id={`extra-${index}-value`} label={copy.extraValue} value={extra.value}
                                                    onChange={(value) => edit((current) => ({ ...current, extras: current.extras.map((row, at) => (at === index ? { ...row, value } : row)) }))} />
                                                </div>
                                                <button type="button" className={secondaryButton} onClick={() => edit((current) => ({ ...current, extras: current.extras.filter((unused, at) => at !== index) }))}><IconLabel icon="trash">
                                                    {copy.removeExtra} ({numbers.format(index + 1)})
                                                </IconLabel></button>
                                            </div>
                                        ))}
                                        <div className="space-y-1.5">
                                            <button type="button" className={secondaryButton} disabled={doc.extras.length >= LIMITS.extras}
                                                onClick={() => edit((current) => ({ ...current, extras: [...current.extras, { label: '', value: '' }] }))}><IconLabel icon="plus">{copy.addExtra}</IconLabel></button>
                                            {doc.extras.length >= LIMITS.extras && <p className="text-sm text-slate-600">{copy.extraLimit}</p>}
                                        </div>
                                    </Card>
                                );
                            case 'letter':
                                return (
                                    <Card key={section} id="letter-title" title={copy.letterTitle}>
                                        <div className="space-y-1.5">
                                            <Field id="letter-date" label={copy.letterDate} value={doc.letter.date} max={40} onChange={(value) => letter('date', value)} />
                                            <button type="button" className={secondaryButton} onClick={today}><IconLabel icon="calendar">{copy.today}</IconLabel></button>
                                        </div>
                                        <Field id="letter-recipient" label={copy.recipient} value={doc.letter.recipient} onChange={(value) => letter('recipient', value)} />
                                        <Field id="letter-organization" label={copy.organization} value={doc.letter.organization} onChange={(value) => letter('organization', value)} />
                                        <Area id="letter-address" label={copy.recipientAddress} value={doc.letter.address} rows={2} max={400} onChange={(value) => letter('address', value)} />
                                        <Field id="letter-subject" label={copy.subject} value={doc.letter.subject} onChange={(value) => letter('subject', value)} />
                                        <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                                            <Field id="letter-position" label={copy.position} value={position} onChange={setPosition} />
                                            <button type="button" className={secondaryButton} onClick={insertSample}><IconLabel icon="file">{copy.sample}</IconLabel></button>
                                            <p className="text-sm text-slate-600">{copy.sampleNote}</p>
                                        </div>
                                        <Area id="letter-body" label={copy.body} value={doc.letter.body} rows={10} onChange={(value) => letter('body', value)} />
                                        <Area id="letter-enclosures" label={copy.enclosures} value={doc.letter.enclosures} rows={3} max={600} onChange={(value) => letter('enclosures', value)} />
                                    </Card>
                                );
                        }
                        };

                        return <div key={section} {...tabPanel(section)}>{card()}</div>;
                    })}

                    {checks && (
                        <div {...tabPanel('check')}>
                        <Card id="check-title" title={copy.checkTitle}>
                            <p className="text-slate-700">{copy.checkIntro}</p>
                            <Area id="check-advert" label={copy.checkLabel} value={advert} rows={5} max={8000} onChange={setAdvert} />
                            <div aria-live="polite" className="space-y-3">
                                {advert.trim() === '' ? <p className="text-slate-600">{copy.checkEmpty}</p> : keywords.length === 0 ? <p className="text-slate-600">{copy.checkNone}</p> : (
                                    <>
                                        {([['checkFound', matches.found], ['checkMissing', matches.missing]] as const).map(([key, words]) => (
                                            <div key={key}>
                                                <p className="font-semibold text-slate-900">{copy[key]}: {numbers.format(words.length)}/{numbers.format(keywords.length)}</p>
                                                <ul className="mt-1 flex flex-wrap gap-2">
                                                    {words.map((word) => <li key={word} className="rounded-md bg-slate-100 px-2.5 py-1 text-sm text-slate-800"><span aria-hidden="true">{key === 'checkFound' ? '✓ ' : '✗ '}</span>{word}</li>)}
                                                </ul>
                                            </div>
                                        ))}
                                    </>
                                )}
                            </div>
                            <p className="text-sm text-slate-600">{copy.checkNote}</p>
                        </Card>
                        </div>
                    )}

                    <div {...tabPanel('versions')}>
                    <Card id="versions-title" title={copy.versionsTitle}>
                        <p className="text-slate-700">{copy.versionsIntro}</p>
                        <div className="flex flex-wrap gap-3">
                            <button type="button" className={secondaryButton} onClick={() => { setVersions((current) => addVersion(current, doc, Date.now())); say(copy.versionSaved); }}><IconLabel icon="save">{copy.saveVersion}</IconLabel></button>
                            <button type="button" className={secondaryButton} onClick={saveFile}><IconLabel icon="download">{copy.saveFile}</IconLabel></button>
                            <label className={fileButton}>
                                <input type="file" accept=".json,application/json" className="sr-only" onChange={openFile} />
                                {copy.openFile}
                            </label>
                        </div>
                        <p className="text-sm text-slate-600">{copy.fileNote}</p>
                        {versions.length === 0 ? <p className="text-slate-600">{copy.noVersions}</p> : (
                            <ul className="space-y-2">
                                {versions.map((version) => (
                                    <li key={version.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3">
                                        <span className="font-medium text-slate-900">{copy.version} {numbers.format(version.id)}: {copy.kinds[version.doc.kind].name}, {timeText(locale, version.savedAt)}</span>
                                        <span className="flex gap-2">
                                            <button type="button" className={secondaryButton} onClick={() => void askConfirm(copy.restoreConfirm).then((yes) => { if (yes) { setDoc(structuredClone(version.doc)); setChanged(true); } })}><IconLabel icon="restore">{copy.restore}</IconLabel></button>
                                            <button type="button" className={secondaryButton} onClick={() => setVersions((current) => current.filter((item) => item.id !== version.id))}><IconLabel icon="trash">{copy.removeVersion}</IconLabel></button>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <button type="button" className={secondaryButton} onClick={clearAll}><IconLabel icon="trash">{copy.clearAll}</IconLabel></button>
                    </Card>
                    </div>
                    <p role="status" className={'min-h-6 text-sm font-medium ' + (status.problem ? 'text-red-800' : 'text-green-800')}>{status.text}</p>
                    {next && <button type="button" className={secondaryButton + ' w-full'} onClick={() => openPart(next)}><IconLabel icon="forward">{copy.nextPart}: {titles[next]}</IconLabel></button>}
                </div>

                <section aria-labelledby="preview-title" className="min-w-0 space-y-3 lg:col-span-7 2xl:col-span-6 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto print:static print:max-h-none print:overflow-visible">
                    <div className="space-y-2 print:hidden">
                        <h2 id="preview-title" className="text-xl font-semibold text-slate-950">{copy.previewTitle}</h2>
                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" className={primaryButton} onClick={() => window.print()}><IconLabel icon="printer">{copy.print}</IconLabel></button>
                            <button type="button" className={secondaryButton} onClick={saveWord}><IconLabel icon="download">{copy.word}</IconLabel></button>
                            <button type="button" className={secondaryButton} aria-pressed={fullSize} onClick={() => setFullSize((current) => !current)}><IconLabel icon="zoom">{fullSize ? copy.zoomFit : copy.zoomFull}</IconLabel></button>
                            <a href="#cv-form" className={textLink + ' lg:hidden'}><IconLabel icon="pen">{copy.jumpForm}</IconLabel></a>
                        </div>
                        <p className="text-sm text-slate-700">{copy.printHelp}</p>
                        <p className="text-sm text-slate-600">{copy.wordHelp}</p>
                        <p role="status" className={'text-sm font-medium ' + (wordResult === 'wordFailed' ? 'text-red-800' : 'text-green-800')}>
                            {wordResult && copy[wordResult]}
                        </p>
                    </div>
                    <FitPage pagesLabel={copy.pages} full={fullSize}>
                        <DocumentPage doc={doc} photoAlt={copy.photoAlt} />
                    </FitPage>
                </section>
            </div>
        </ToolFrame>
    );
}
