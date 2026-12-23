import { useEffect, useRef, useState, type ReactNode } from 'react';
import { isLetter, usesPhoto, type Doc, type Entry } from './model';
import { docWords } from './words';

type Words = (typeof docWords)['bn'];

const split = (text: string): string[] => text.split(/[\n,]+/).map((part) => part.trim()).filter(Boolean);
const filled = (entry: Entry): boolean => Object.values(entry).some((value) => value.trim() !== '');

function period(entry: Entry, words: Words): string {
    const from = entry.from.trim();
    const to = entry.to.trim();
    if (from === '' && to === '') return '';

    return `${from} – ${to || (from ? words.present : '')}`.replace(/^ – /, '');
}

function Entries({ rows, words }: { rows: Entry[]; words: Words }) {
    return (
        <div className="space-y-2.5">
            {rows.filter(filled).map((entry, index) => (
                <div key={index} className="break-inside-avoid">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                        <p className="font-semibold">{[entry.title, entry.place].filter((part) => part.trim() !== '').join(', ')}</p>
                        {period(entry, words) && <p className="shrink-0 text-slate-700">{period(entry, words)}</p>}
                    </div>
                    {entry.details.trim() !== '' && <p className="mt-0.5 whitespace-pre-line text-slate-800">{entry.details}</p>}
                </div>
            ))}
        </div>
    );
}

function Block({ title, children, layout }: { title: string; children: ReactNode; layout: Doc['layout'] }) {
    const style = layout === 'modern' ? 'mb-1.5 text-[13px] font-bold uppercase tracking-wide text-blue-900'
        : layout === 'compact' ? 'mb-1 border-b border-slate-400 text-[12px] font-bold uppercase tracking-wide'
            : 'mb-2 border-b border-slate-500 pb-0.5 text-[13px] font-bold uppercase tracking-wide';

    return (
        <section className="mt-4 first:mt-0 print:break-inside-auto">
            <h3 className={style}>{title}</h3>
            {children}
        </section>
    );
}

function ExtrasTable({ doc }: { doc: Doc }) {
    const rows = doc.extras.filter((extra) => extra.value.trim() !== '');

    return (
        <table className="w-full border-collapse text-start">
            <tbody>
                {rows.map((extra, index) => (
                    <tr key={index} className="break-inside-avoid align-top">
                        <th scope="row" className="w-2/5 border-b border-slate-300 py-1 pe-3 text-start font-semibold">{extra.label}</th>
                        <td className="border-b border-slate-300 py-1">{extra.value}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function Contact({ doc, words, separator }: { doc: Doc; words: Words; separator: ' | ' | 'lines' }) {
    const { person } = doc;
    const parts = [
        person.phone && { key: 'phone', label: words.phone, value: person.phone },
        person.email && { key: 'email', label: words.email, value: person.email },
        person.address && { key: 'address', label: words.address, value: person.address },
    ].filter(Boolean) as { key: string; label: string; value: string }[];
    if (parts.length === 0) return null;

    return separator === 'lines' ? (
        <ul className="space-y-1">
            {parts.map((part) => <li key={part.key} className="break-words"><span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-600">{part.label}</span>{part.value}</li>)}
        </ul>
    ) : (
        <p className="break-words text-slate-800">{parts.map((part) => part.value).join(separator)}</p>
    );
}

function Photo({ doc, alt, className }: { doc: Doc; alt: string; className: string }) {
    return usesPhoto(doc.kind) && doc.person.photo ? <img src={doc.person.photo} alt={alt} className={'object-cover ' + className} /> : null;
}

function Letter({ doc, words }: { doc: Doc; words: Words }) {
    const { person, letter } = doc;
    const lines = (text: string) => text.split('\n').filter((line) => line.trim() !== '');

    return (
        <div className="space-y-5 text-[14px] leading-7">
            <div>
                {person.name && <p className="font-bold">{person.name}</p>}
                {lines(person.address).map((line, index) => <p key={index}>{line}</p>)}
                {person.phone && <p>{person.phone}</p>}
                {person.email && <p className="break-words">{person.email}</p>}
            </div>
            {letter.date && <p>{letter.date}</p>}
            {(letter.recipient || letter.organization || letter.address) && (
                <div>
                    {letter.recipient && <p>{letter.recipient}</p>}
                    {letter.organization && <p>{letter.organization}</p>}
                    {lines(letter.address).map((line, index) => <p key={index}>{line}</p>)}
                </div>
            )}
            {letter.subject && <p className="font-bold">{words.subject}: {letter.subject}</p>}
            {letter.body && <p className="whitespace-pre-line">{letter.body}</p>}
            {(letter.body || person.name) && (
                <div className="break-inside-avoid">
                    <p>{words.closing}</p>
                    <p className="mt-8 font-semibold">{person.name}</p>
                </div>
            )}
            {letter.enclosures.trim() !== '' && (
                <div className="break-inside-avoid">
                    <p className="font-semibold">{words.enclosures}:</p>
                    <ul className="list-disc ps-5">{lines(letter.enclosures).map((line, index) => <li key={index}>{line}</li>)}</ul>
                </div>
            )}
        </div>
    );
}

function Sections({ doc, words, skip = [] }: { doc: Doc; words: Words; skip?: string[] }) {
    const biodata = doc.kind === 'biodata' || doc.kind === 'marriage';
    const has = (key: string) => !skip.includes(key);
    const summary = doc.kind === 'marriage' ? words.summaryMarriage : doc.kind === 'biodata' ? words.summaryBiodata : words.summary;
    const skills = split(doc.skills);
    const languages = split(doc.languages);
    const blocks: Record<string, ReactNode> = {
        summary: has('summary') && doc.summary.trim() !== '' && <Block key="summary" title={summary} layout={doc.layout}><p className="whitespace-pre-line">{doc.summary}</p></Block>,
        extras: has('extras') && doc.extras.some((extra) => extra.value.trim() !== '') && <Block key="extras" title={words.extras} layout={doc.layout}><ExtrasTable doc={doc} /></Block>,
        experience: doc.experience.some(filled) && <Block key="experience" title={words.experience} layout={doc.layout}><Entries rows={doc.experience} words={words} /></Block>,
        education: doc.education.some(filled) && <Block key="education" title={words.education} layout={doc.layout}><Entries rows={doc.education} words={words} /></Block>,
        skills: has('skills') && skills.length > 0 && <Block key="skills" title={words.skills} layout={doc.layout}><p>{skills.join(', ')}</p></Block>,
        languages: has('languages') && languages.length > 0 && <Block key="languages" title={words.languages} layout={doc.layout}><p>{languages.join(', ')}</p></Block>,
    };
    const order = biodata ? ['extras', 'education', 'experience', 'skills', 'summary'] : ['summary', 'experience', 'education', 'skills', 'languages', 'extras'];

    return <>{order.map((key) => blocks[key] || null)}</>;
}

function Resume({ doc, photoAlt }: { doc: Doc; photoAlt: string }) {
    const words = docWords[doc.lang];
    const { person } = doc;
    const biodata = doc.kind === 'biodata' || doc.kind === 'marriage';
    const title = doc.kind === 'marriage' ? words.marriage : doc.kind === 'biodata' ? words.biodata : '';
    const compact = doc.layout === 'compact';

    if (doc.layout === 'modern') {
        return (
            <div className="grid min-h-[273mm] grid-cols-[32%_1fr] gap-6 text-[13.5px] leading-relaxed">
                <aside className="space-y-4 bg-slate-100 p-4 print:[print-color-adjust:exact]">
                    <Photo doc={doc} alt={photoAlt} className="mx-auto h-40 w-30" />
                    <Block title={words.contact} layout="modern"><Contact doc={doc} words={words} separator="lines" /></Block>
                    {split(doc.skills).length > 0 && <Block title={words.skills} layout="modern"><ul className="list-disc ps-4">{split(doc.skills).map((skill, index) => <li key={index}>{skill}</li>)}</ul></Block>}
                    {split(doc.languages).length > 0 && <Block title={words.languages} layout="modern"><ul className="list-disc ps-4">{split(doc.languages).map((language, index) => <li key={index}>{language}</li>)}</ul></Block>}
                    {doc.extras.some((extra) => extra.value.trim() !== '') && <Block title={words.extras} layout="modern"><ExtrasTable doc={doc} /></Block>}
                </aside>
                <div>
                    {person.name && <p className="text-3xl font-bold text-blue-950">{person.name}</p>}
                    {person.headline && <p className="mt-1 text-lg text-slate-700">{person.headline}</p>}
                    <div className="mt-5"><Sections doc={doc} words={words} skip={['skills', 'languages', 'extras']} /></div>
                </div>
            </div>
        );
    }

    return (
        <div className={compact ? 'text-[12.5px] leading-snug' : 'text-[14px] leading-relaxed'}>
            <header className="mb-4 flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
                <div className="min-w-0">
                    {title && <p className="mb-1 text-sm font-bold uppercase tracking-wide text-slate-700">{title}</p>}
                    {person.name && <p className={(compact ? 'text-2xl' : 'text-3xl') + ' break-words font-bold'}>{person.name}</p>}
                    {person.headline && <p className={(compact ? 'text-base' : 'text-lg') + ' text-slate-700'}>{person.headline}</p>}
                    <div className="mt-1.5"><Contact doc={doc} words={words} separator=" | " /></div>
                </div>
                <Photo doc={doc} alt={photoAlt} className={compact || biodata ? 'h-28 w-21 shrink-0' : 'h-36 w-27 shrink-0'} />
            </header>
            <Sections doc={doc} words={words} />
        </div>
    );
}

/** The paper itself: one A4 page of text that runs on to more pages when it is printed. */
export function DocumentPage({ doc, photoAlt }: { doc: Doc; photoAlt: string }) {
    return (
        <div lang={doc.lang} className="cv-page min-h-[297mm] w-full bg-white p-[12mm] text-slate-900">
            {isLetter(doc.kind) ? <Letter doc={doc} words={docWords[doc.lang]} /> : <Resume doc={doc} photoAlt={photoAlt} />}
        </div>
    );
}

/**
 * Shows the A4 page smaller on a narrow screen. The page keeps its real size and is only scaled down on screen, so that
 * printing uses the full size.
 */
export function FitPage({ children, pagesLabel, full = false }: { children: ReactNode; pagesLabel: string; full?: boolean }) {
    const box = useRef<HTMLDivElement>(null);
    const page = useRef<HTMLDivElement>(null);
    const [fit, setFit] = useState({ scale: 1, height: 0, pages: 1 });

    useEffect(() => {
        const outer = box.current;
        const inner = page.current;
        if (!outer || !inner) return;

        const measure = () => {
            const width = inner.offsetWidth;
            const height = inner.offsetHeight;
            if (width === 0) return;
            const scale = full ? 1 : Math.min(1, outer.clientWidth / width);
            const pages = Math.max(1, Math.ceil((height - width * (24 / 210)) / (width * (273 / 210)) - 0.01));
            setFit((current) => (current.scale === scale && current.height === height * scale && current.pages === pages ? current : { scale, height: height * scale, pages }));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(outer);
        observer.observe(inner);

        return () => observer.disconnect();
    }, [full]);

    return (
        <div className="space-y-2">
            <p role="status" className="text-sm text-slate-700 print:hidden">{pagesLabel}: {fit.pages}</p>
            <div ref={box} className={'cv-box rounded-lg border border-slate-300 bg-slate-200 ' + (full ? 'overflow-x-auto' : 'overflow-hidden')} style={{ height: full ? undefined : fit.height || undefined }}>
                <div ref={page} className="cv-fit" style={{ width: '210mm', transform: `scale(${fit.scale})`, transformOrigin: 'top left' }}>
                    {children}
                </div>
            </div>
        </div>
    );
}
