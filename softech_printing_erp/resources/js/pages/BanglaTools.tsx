import { usePage } from '@inertiajs/react';
import { useEffect, useMemo, useState } from 'react';
import { hasOtherScript, toBijoy, toUnicode } from '../bangla/bijoy';
import { banglaCopy } from '../bangla/copy';
import { FIRST_YEAR, GREGORIAN_MONTHS, LAST_YEAR, MONTHS, WEEKDAYS, isGregorianDate, toBangla, toGregorian, weekday } from '../bangla/calendar';
import { amountToWords, numberToWords } from '../bangla/numberWords';
import { CONSONANTS, MARKS, VOWELS, transliterate } from '../bangla/phonetic';
import { useDraftConfirmation, type SharedProps } from '../layouts/AccountLayout';
import ToolFrame from '../layouts/ToolFrame';
import { PanelTabs } from '../layouts/page';
import PageTitle from '../layouts/PageTitle';
import { IconLabel } from '../layouts/ui';

type Locale = 'bn' | 'en';

const control = 'block min-h-11 w-full rounded-lg border border-field bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
const secondaryButton = 'min-h-11 rounded-lg border border-slate-300 px-4 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
const card = 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5';
const sides = 'grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-6';

function CopyButton({ text, locale }: { text: string; locale: Locale }) {
    const copy = banglaCopy[locale];
    const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');

    useEffect(() => setState('idle'), [text]);

    async function write() {
        try {
            await navigator.clipboard.writeText(text);
            setState('done');
        } catch {
            setState('failed');
        }
    }

    return (
        <>
            <button type="button" className={secondaryButton} onClick={write}><IconLabel icon="copy">{copy.copy}</IconLabel></button>
            <span role="status" className={'text-sm ' + (state === 'failed' ? 'font-medium text-red-800' : 'text-green-800')}>
                {state === 'done' ? copy.copied : state === 'failed' ? copy.copyFailed : ''}
            </span>
        </>
    );
}

function Result({ label, text, locale, lang }: { label: string; text: string; locale: Locale; lang: Locale }) {
    return (
        <div className="space-y-1.5">
            <p className="font-semibold text-slate-900">{label}</p>
            <p lang={lang} className="min-h-11 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-lg text-slate-950">{text}</p>
            <div className="flex flex-wrap items-center gap-3"><CopyButton text={text} locale={locale} /></div>
        </div>
    );
}

function NumberWords({ locale }: { locale: Locale }) {
    const copy = banglaCopy[locale];
    const [text, setText] = useState('');
    const [amount, setAmount] = useState(true);
    const result = useMemo(() => (text.trim() === '' ? null : amount ? amountToWords(text) : numberToWords(text)), [text, amount]);
    const error = result && !result.ok && result.reason !== 'empty' ? copy.numberErrors[result.reason] : null;

    return (
        <section aria-labelledby="number-title" className={card}>
            <h2 id="number-title" className="sr-only">{copy.numberTitle}</h2>
            <p className="text-slate-700">{copy.numberIntro}</p>
            <div className={sides}>
            <div className="space-y-4">
            <div className="space-y-1.5">
                <label htmlFor="number-input" className="block font-semibold text-slate-900">{copy.numberLabel}</label>
                <input id="number-input" type="text" inputMode="decimal" autoComplete="off" dir="ltr" value={text} placeholder={copy.numberPlaceholder} maxLength={40}
                    className={control} aria-invalid={!!error} aria-describedby={error ? 'number-hint number-error' : 'number-hint'} onChange={(event) => setText(event.currentTarget.value)} />
                <p id="number-hint" className="text-sm text-slate-600">{copy.numberHint}</p>
                {error && <p id="number-error" role="alert" className="text-sm font-medium text-red-800">{error}</p>}
            </div>
            <label className="flex min-h-11 items-center gap-3 font-medium text-slate-900">
                <input type="checkbox" className="size-5" checked={amount} onChange={(event) => setAmount(event.currentTarget.checked)} />
                {copy.asAmount}
            </label>
            </div>
            <div aria-live="polite" className="space-y-4">
                {result?.ok ? (
                    <>
                        <Result label={copy.inBangla} text={result.words.bn} locale={locale} lang="bn" />
                        <Result label={copy.inEnglish} text={result.words.en} locale={locale} lang="en" />
                    </>
                ) : !error && <p className="text-slate-600">{copy.numberEmpty}</p>}
            </div>
            </div>
        </section>
    );
}

function today(): { year: number; month: number; day: number } {
    const now = new Date();

    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function Dates({ locale }: { locale: Locale }) {
    const copy = banglaCopy[locale];
    const numbers = useMemo(() => new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { useGrouping: false }), [locale]);
    const [mode, setMode] = useState<'toBangla' | 'toGregorian'>('toBangla');
    const [gregorian, setGregorian] = useState(() => {
        const { year, month, day } = today();

        return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    });
    const [bangla, setBangla] = useState(() => {
        const { year, month, day } = toBangla(today());

        return { day: String(day), month: String(month), year: String(year) };
    });

    const fromGregorian = useMemo(() => {
        const [year, month, day] = gregorian.split('-').map(Number);
        const date = { year, month, day };
        if (!gregorian || !isGregorianDate(date)) return null;

        return { bangla: toBangla(date), weekday: weekday(date) };
    }, [gregorian]);

    const fromBangla = useMemo(() => {
        const result = toGregorian({ year: Number(bangla.year), month: Number(bangla.month), day: Number(bangla.day) });

        return result === null ? null : { gregorian: result, weekday: weekday(result) };
    }, [bangla]);

    const name = (names: readonly { bn: string; en: string }[], index: number) => (locale === 'bn' ? names[index].bn : `${names[index].en} (${names[index].bn})`);
    const banglaText = fromGregorian && `${numbers.format(fromGregorian.bangla.day)} ${name(MONTHS, fromGregorian.bangla.month - 1)} ${numbers.format(fromGregorian.bangla.year)}, ${name(WEEKDAYS, fromGregorian.weekday)}`;
    const gregorianText = fromBangla && `${numbers.format(fromBangla.gregorian.day)} ${name(GREGORIAN_MONTHS, fromBangla.gregorian.month - 1)} ${numbers.format(fromBangla.gregorian.year)}, ${name(WEEKDAYS, fromBangla.weekday)}`;
    const dateError = mode === 'toBangla' ? (gregorian && !fromGregorian ? copy.dateRange : null) : fromBangla ? null : copy.dateInvalid;

    return (
        <section aria-labelledby="date-title" className={card}>
            <h2 id="date-title" className="sr-only">{copy.dateTitle}</h2>
            <p className="text-slate-700">{copy.dateIntro}</p>
            <fieldset>
                <legend className="font-semibold text-slate-900">{copy.dateMode}</legend>
                <div className="flex flex-wrap gap-x-6">
                    {(['toBangla', 'toGregorian'] as const).map((option) => (
                        <label key={option} className="flex min-h-11 items-center gap-3">
                            <input type="radio" name="date-mode" className="size-5" checked={mode === option} onChange={() => setMode(option)} />
                            {copy[option]}
                        </label>
                    ))}
                </div>
            </fieldset>
            <div className={sides}>
            <div className="space-y-2">
            {mode === 'toBangla' ? (
                <div className="space-y-1.5">
                    <label htmlFor="date-gregorian" className="block font-semibold text-slate-900">{copy.gregorianDate}</label>
                    <input id="date-gregorian" type="date" min={`${FIRST_YEAR}-01-01`} max={`${LAST_YEAR}-12-31`} value={gregorian} className={control + ' sm:max-w-xs'}
                        aria-invalid={!!dateError} aria-describedby={dateError ? 'date-error' : undefined} onChange={(event) => setGregorian(event.currentTarget.value)} />
                </div>
            ) : (
                <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                        <label htmlFor="bangla-day" className="block font-semibold text-slate-900">{copy.banglaDay}</label>
                        <input id="bangla-day" type="number" inputMode="numeric" min={1} max={31} value={bangla.day} className={control} aria-invalid={!!dateError}
                            aria-describedby={dateError ? 'date-error' : undefined} onChange={(event) => setBangla({ ...bangla, day: event.currentTarget.value })} />
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="bangla-month" className="block font-semibold text-slate-900">{copy.banglaMonth}</label>
                        <select id="bangla-month" value={bangla.month} className={control} onChange={(event) => setBangla({ ...bangla, month: event.currentTarget.value })}>
                            {MONTHS.map((month, index) => <option key={month.en} value={index + 1}>{locale === 'bn' ? month.bn : `${month.en} (${month.bn})`}</option>)}
                        </select>
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="bangla-year" className="block font-semibold text-slate-900">{copy.banglaYear}</label>
                        <input id="bangla-year" type="number" inputMode="numeric" min={FIRST_YEAR - 593} max={LAST_YEAR - 593} value={bangla.year} className={control} aria-invalid={!!dateError}
                            aria-describedby={dateError ? 'date-error' : undefined} onChange={(event) => setBangla({ ...bangla, year: event.currentTarget.value })} />
                    </div>
                </div>
            )}
            {dateError && <p id="date-error" role="alert" className="text-sm font-medium text-red-800">{dateError}</p>}
            </div>
            <div aria-live="polite">
                {mode === 'toBangla' && banglaText && <Result label={copy.banglaDateResult} text={banglaText} locale={locale} lang={locale} />}
                {mode === 'toGregorian' && gregorianText && <Result label={copy.gregorianDateResult} text={gregorianText} locale={locale} lang={locale} />}
            </div>
            </div>
            <p className="text-sm text-slate-600">{copy.dateNote}</p>
        </section>
    );
}

function rows(rules: Record<string, string | [string, string]>) {
    return Object.entries(rules).map(([roman, bangla]) => [roman, Array.isArray(bangla) ? bangla.filter(Boolean).join(' / ') || '—' : bangla] as const);
}

function RuleList({ title, items }: { title: string; items: (readonly [string, string])[] }) {
    return (
        <div>
            <h4 className="mb-1 font-semibold text-slate-900">{title}</h4>
            <ul className="flex flex-wrap gap-2">
                {items.map(([roman, bangla]) => (
                    <li key={roman} className="rounded-md bg-slate-100 px-2.5 py-1 text-sm text-slate-800"><span dir="ltr" className="font-mono">{roman}</span> → <span lang="bn">{bangla}</span></li>
                ))}
            </ul>
        </div>
    );
}

function Phonetic({ locale, text, setText }: { locale: Locale; text: string; setText: (text: string) => void }) {
    const copy = banglaCopy[locale];
    const [digits, setDigits] = useState(true);
    const output = useMemo(() => transliterate(text, { banglaDigits: digits }), [text, digits]);

    return (
        <section aria-labelledby="phonetic-title" className={card}>
            <h2 id="phonetic-title" className="sr-only">{copy.phoneticTitle}</h2>
            <p className="text-slate-700">{copy.phoneticIntro}</p>
            <div className={sides}>
            <div className="space-y-4">
            <div className="space-y-1.5">
                <label htmlFor="phonetic-input" className="block font-semibold text-slate-900">{copy.phoneticLabel}</label>
                <textarea id="phonetic-input" rows={5} dir="ltr" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={text} placeholder="ami bhalO achi" className={control + ' lg:min-h-72'}
                    onChange={(event) => setText(event.currentTarget.value)} />
            </div>
            <label className="flex min-h-11 items-center gap-3 font-medium text-slate-900">
                <input type="checkbox" className="size-5" checked={digits} onChange={(event) => setDigits(event.currentTarget.checked)} />
                {copy.banglaDigits}
            </label>
            </div>
            <div aria-live="polite" className="space-y-2">
                <p className="font-semibold text-slate-900">{copy.phoneticOutput}</p>
                <p lang="bn" className="min-h-24 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 text-lg text-slate-950 lg:min-h-72">{output || <span className="text-base text-slate-600">{copy.phoneticEmpty}</span>}</p>
                <div className="flex flex-wrap items-center gap-3">
                    <CopyButton text={output} locale={locale} />
                    <button type="button" className={secondaryButton} disabled={!text} onClick={() => setText('')}><IconLabel icon="trash">{copy.clear}</IconLabel></button>
                </div>
            </div>
            </div>
            <details className="rounded-xl border border-slate-200 p-3">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold text-slate-900"><IconLabel icon="info">{copy.rulesTitle}</IconLabel></summary>
                <div className="space-y-4 pt-2">
                    <RuleList title={copy.consonants} items={rows(CONSONANTS)} />
                    <RuleList title={copy.vowels} items={rows(VOWELS)} />
                    <RuleList title={copy.marks} items={rows(MARKS)} />
                    <ul className="list-disc space-y-1 ps-5 text-slate-700">
                        {copy.notes.map((note) => <li key={note}>{note}</li>)}
                    </ul>
                </div>
            </details>
        </section>
    );
}

/** Text typed for SutonnyMJ is shown in it where the computer has the font, larger because that font looks small. */
const bijoyFont = ' font-[family-name:SutonnyMJ,monospace] text-xl';

function Bijoy({ locale, text, setText }: { locale: Locale; text: string; setText: (text: string) => void }) {
    const copy = banglaCopy[locale];
    const [toOld, setToOld] = useState(false);
    const output = useMemo(() => (toOld ? toBijoy(text) : toUnicode(text)), [text, toOld]);

    return (
        <section aria-labelledby="bijoy-title" className={card}>
            <h2 id="bijoy-title" className="sr-only">{copy.bijoyTitle}</h2>
            <p className="text-slate-700">{copy.bijoyIntro}</p>
            <fieldset>
                <legend className="font-semibold text-slate-900">{copy.dateMode}</legend>
                <div className="flex flex-wrap gap-x-6">
                    {([false, true] as const).map((option) => (
                        <label key={String(option)} className="flex min-h-11 items-center gap-3">
                            <input type="radio" name="bijoy-mode" className="size-5" checked={toOld === option} onChange={() => setToOld(option)} />
                            {option ? copy.unicodeToBijoy : copy.bijoyToUnicode}
                        </label>
                    ))}
                </div>
            </fieldset>
            <div className={sides}>
            <div className="space-y-1.5">
                <label htmlFor="bijoy-input" className="block font-semibold text-slate-900">{toOld ? copy.unicodeInput : copy.bijoyInput}</label>
                <textarea id="bijoy-input" rows={5} spellCheck={false} autoCapitalize="off" autoCorrect="off" value={text}
                    className={control + ' lg:min-h-72' + (toOld ? '' : bijoyFont)} onChange={(event) => setText(event.currentTarget.value)} />
            </div>
            <div aria-live="polite" className="space-y-2">
                <p className="font-semibold text-slate-900">{toOld ? copy.bijoyOutput : copy.unicodeOutput}</p>
                <p id="bijoy-output" className={'min-h-24 whitespace-pre-wrap wrap-anywhere rounded-lg bg-slate-50 p-3 text-lg text-slate-950 lg:min-h-72' + (toOld ? bijoyFont : '')}>
                    {output || <span className="font-sans text-base text-slate-600">{copy.bijoyEmpty}</span>}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                    <CopyButton text={output} locale={locale} />
                    <button type="button" className={secondaryButton} disabled={!text} onClick={() => setText('')}><IconLabel icon="trash">{copy.clear}</IconLabel></button>
                </div>
            </div>
            </div>
            {toOld && hasOtherScript(text) && <p id="bijoy-other" role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">{copy.bijoyOther}</p>}
            <p className="text-sm text-slate-600">{toOld ? copy.bijoyPasteNote : copy.bijoyReadNote}</p>
        </section>
    );
}

export default function BanglaTools({ shop }: { shop: { name_bn: string; name_en: string | null } | null }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = banglaCopy[locale];
    const [phoneticText, setPhoneticText] = useState('');
    const [bijoyText, setBijoyText] = useState('');
    const [tool, setTool] = useState<'bijoy' | 'number' | 'date' | 'phonetic'>('bijoy');
    const tools = [
        { id: 'bijoy', label: copy.bijoyTitle, icon: 'rotate', panel: <Bijoy locale={locale} text={bijoyText} setText={setBijoyText} /> },
        { id: 'number', label: copy.numberTitle, icon: 'calculator', panel: <NumberWords locale={locale} /> },
        { id: 'date', label: copy.dateTitle, icon: 'calendar', panel: <Dates locale={locale} /> },
        { id: 'phonetic', label: copy.phoneticTitle, icon: 'pen', panel: <Phonetic locale={locale} text={phoneticText} setText={setPhoneticText} /> },
    ] as const;
    useDraftConfirmation(phoneticText !== '' || bijoyText !== '', copy.leave);

    useEffect(() => {
        const clear = () => {
            setPhoneticText('');
            setBijoyText('');
        };
        window.addEventListener('pagehide', clear);

        return () => window.removeEventListener('pagehide', clear);
    }, []);

    return (
        <ToolFrame title={copy.title} homeLabel={copy.home} width="max-w-6xl" fill className="space-y-4">
            <div>
                <PageTitle>{copy.title}</PageTitle>
                {shop && <p className="mt-1 font-medium text-blue-900">{locale === 'bn' ? shop.name_bn : shop.name_en ?? shop.name_bn}</p>}
                <p className="mt-2 text-slate-700">{copy.privacy}</p>
            </div>
            <PanelTabs label={copy.title} tabs={[...tools]} current={tool} onChange={setTool} />
            {tools.map(({ id, panel }) => <div key={id} role="tabpanel" id={'panel-' + id} aria-labelledby={'tab-' + id} hidden={tool !== id}>{panel}</div>)}
        </ToolFrame>
    );
}
