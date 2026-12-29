import { useState } from 'react';
import { addMonths, ageOn, parseDay, standing } from '../age/age';
import { PrintDocument } from '../layouts/InvoicePrint';
import { Amount, control, Field, panel, secondary, ToolPage, useLocale } from '../layouts/toolKit';
import { Button, IconLabel, Notice, StatusBadge } from '../layouts/ui';

type Shop = { name_bn: string; name_en: string | null };

const bn = {
    title: 'বয়স হিসাব', privacy: 'জন্ম তারিখ কোথাও জমা রাখা হয় না।', birth: 'জন্ম তারিখ', on: 'যে তারিখে বয়স ধরবেন', onHint: 'চাকরির বিজ্ঞপ্তিতে যে তারিখ লেখা থাকে সেটি দিন।',
    today: 'আজ', min: 'সর্বনিম্ন বয়স', max: 'সর্বোচ্চ বয়স', limitHint: 'বয়সসীমা বিজ্ঞপ্তি দেখে বদলান; কোটা থাকলে সীমা আলাদা হতে পারে।',
    empty: 'জন্ম তারিখ আর হিসাবের তারিখ দিন।', before: 'হিসাবের তারিখ জন্ম তারিখের আগে হতে পারে না।', ageAt: ':date তারিখে বয়স',
    age: ':years বছর :months মাস :days দিন', under: 'বয়স কম, আবেদন করা যাবে না', over: 'বয়সসীমা পার হয়েছে', within: 'বয়সসীমার ভেতরে আছে',
    totalMonths: 'মোট মাস', totalDays: 'মোট দিন', reaches: ':years বছর পূর্ণ হয়', badLimits: 'সর্বনিম্ন বয়স সর্বোচ্চ বয়সের বেশি হতে পারে না।',
    copy: 'ফল কপি করুন', copied: 'কপি হয়েছে।', noCopy: 'কপি করা গেল না।', print: 'স্লিপ ছাপুন', slip: 'বয়স হিসাবের স্লিপ', birthRow: 'জন্ম তারিখ', limits: 'বয়সসীমা', range: ':min থেকে :max বছর',
};

const en: typeof bn = {
    title: 'Age calculator', privacy: 'The birth date is not stored anywhere.', birth: 'Date of birth', on: 'Count the age on', onHint: 'Use the date written in the job circular.',
    today: 'Today', min: 'Youngest age', max: 'Oldest age', limitHint: 'Change the limits to what the circular says; a quota may have other limits.',
    empty: 'Enter the date of birth and the date to count on.', before: 'The date to count on cannot be before the date of birth.', ageAt: 'Age on :date',
    age: ':years years :months months :days days', under: 'Too young to apply', over: 'Over the age limit', within: 'Within the age limit',
    totalMonths: 'Total months', totalDays: 'Total days', reaches: 'Turns :years on', badLimits: 'The youngest age cannot be more than the oldest.',
    copy: 'Copy the result', copied: 'Copied.', noCopy: 'Could not copy.', print: 'Print a slip', slip: 'Age slip', birthRow: 'Date of birth', limits: 'Age limit', range: ':min to :max years',
};

const fill = (text: string, values: Record<string, string>) => Object.entries(values).reduce((result, [key, value]) => result.replace(':' + key, value), text);

/** Today as a date field holds it, by the computer's own calendar. */
function todayValue(): string {
    const now = new Date();

    return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export default function AgeCalculator({ shop }: { shop: Shop }) {
    const { locale, number } = useLocale();
    const words = locale === 'bn' ? bn : en;
    const [birth, setBirth] = useState('');
    const [on, setOn] = useState(todayValue);
    const [min, setMin] = useState(18);
    const [max, setMax] = useState(32);
    const [copied, setCopied] = useState<'copied' | 'noCopy' | null>(null);

    const born = parseDay(birth);
    const day = parseDay(on);
    const age = born && day ? ageOn(born, day) : null;
    const state = age && born && day && min <= max ? standing(born, day, min, max) : null;
    const show = (value: Date) => new Intl.DateTimeFormat(locale === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(value);
    const ageText = age ? fill(words.age, { years: number(age.years), months: number(age.months), days: number(age.days) }) : '';
    const rows: [string, string][] = age && born && day ? [
        [words.totalMonths, number(age.totalMonths)],
        [words.totalDays, number(age.totalDays)],
        [fill(words.reaches, { years: number(min) }), show(addMonths(born, min * 12))],
        [fill(words.reaches, { years: number(max) }), show(addMonths(born, max * 12))],
    ] : [];
    const summary = age && born && day ? [
        `${words.birthRow}: ${show(born)}`, `${fill(words.ageAt, { date: show(day) })}: ${ageText}`,
        ...(state ? [`${words.limits}: ${fill(words.range, { min: number(min), max: number(max) })} — ${words[state]}`] : []),
    ].join('\n') : '';
    const year = new Date().getFullYear();
    const quick = [[todayValue(), words.today], [`${year}-01-01`, show(parseDay(`${year}-01-01`)!)], [`${year + 1}-01-01`, show(parseDay(`${year + 1}-01-01`)!)]] as const;

    async function copy() {
        try {
            await navigator.clipboard.writeText(summary);
            setCopied('copied');
        } catch {
            setCopied('noCopy');
        }
    }

    return (
        <ToolPage title={words.title} privacy={words.privacy}>
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
                <section className={panel}>
                    <Field label={words.birth}><input type="date" className={control} value={birth} min="1900-01-01" onChange={(event) => { setBirth(event.target.value); setCopied(null); }} /></Field>
                    <Field label={words.on} hint={words.onHint}><input type="date" className={control} value={on} min="1900-01-01" onChange={(event) => { setOn(event.target.value); setCopied(null); }} /></Field>
                    <div className="flex flex-wrap gap-2">
                        {quick.map(([value, label]) => (
                            <button key={value + label} type="button" className={secondary + ' aria-pressed:border-blue-700 aria-pressed:bg-blue-50'} aria-pressed={on === value} onClick={() => { setOn(value); setCopied(null); }}>{label}</button>
                        ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3 border-t-2 border-dashed border-line pt-3">
                        <Amount label={words.min} value={min} onChange={setMin} max={100} />
                        <Amount label={words.max} value={max} onChange={setMax} max={100} />
                    </div>
                    <p className="text-sm text-muted">{words.limitHint}</p>
                </section>
                <section className={panel} aria-live="polite">
                    {!born || !day ? <p className="text-slate-700">{words.empty}</p> : !age ? <Notice tone="error">{words.before}</Notice> : (
                        <>
                            <p className="text-sm text-muted">{fill(words.ageAt, { date: show(day) })}</p>
                            <p className="font-heading text-3xl font-bold text-ink">{ageText}</p>
                            {state ? <StatusBadge tone={state === 'within' ? 'success' : 'danger'}>{words[state]}</StatusBadge> : <Notice tone="error">{words.badLimits}</Notice>}
                            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 border-t-2 border-dashed border-line pt-3">
                                {rows.map(([label, value]) => (
                                    <div key={label} className="contents"><dt className="font-medium text-muted">{label}</dt><dd>{value}</dd></div>
                                ))}
                            </dl>
                            <Button variant="secondary" className="w-full" onClick={() => void copy()}><IconLabel icon="copy">{words.copy}</IconLabel></Button>
                            {copied && <Notice tone={copied === 'copied' ? 'success' : 'error'} className="text-sm">{words[copied]}</Notice>}
                            <Button variant="accent" className="w-full" onClick={() => window.print()}><IconLabel icon="printer">{words.print}</IconLabel></Button>
                        </>
                    )}
                </section>
            </div>
            {age && born && day && (
                <PrintDocument>
                    <h1 className="text-center text-[14pt] font-bold">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</h1>
                    <p className="border-b border-black pb-2 text-center font-semibold">{words.slip}</p>
                    <dl className="mt-3 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1">
                        <dt>{words.birthRow}</dt><dd>{show(born)}</dd>
                        <dt>{fill(words.ageAt, { date: show(day) })}</dt><dd className="font-bold">{ageText}</dd>
                        {state && <><dt>{words.limits}</dt><dd>{fill(words.range, { min: number(min), max: number(max) })} — {words[state]}</dd></>}
                        {rows.map(([label, value]) => <div key={label} className="contents"><dt>{label}</dt><dd>{value}</dd></div>)}
                    </dl>
                </PrintDocument>
            )}
        </ToolPage>
    );
}
