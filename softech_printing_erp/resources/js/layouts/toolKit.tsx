/* The pieces the print tool pages share: the page's frame, its form fields, a sheet preview and a slow action. */
import { usePage } from '@inertiajs/react';
import { useState, type ReactNode } from 'react';
import { PdfInputError, type PdfIssue } from '../pdf/pages';
import { LocalImageError } from '../photo/localImage';
import type { SharedProps } from './chrome';
import { toAsciiDigits } from './digits';
import PageTitle from './PageTitle';
import ToolFrame from './ToolFrame';
import ToolSteps from './ToolSteps';

export const control = 'mt-1 min-h-11 w-full rounded-lg border border-field bg-white px-3 text-slate-900';
export const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-50';
export const panel = 'space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5';
export const columns = 'mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_28rem]';
export const emptyNote = 'rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700';

const words = {
    bn: {
        home: 'প্রথম পাতা', working: 'তৈরি হচ্ছে…', failed: 'কাজটি করা গেল না। আবার চেষ্টা করুন; ফাইল খুব বড় হলে ছোট ফাইল দিন।',
        badType: 'এই ধরনের ফাইল নেওয়া যায় না।', tooLarge: 'ছবিটি খুব বড় (সর্বোচ্চ ২০ MB)।', invalidImage: 'ছবিটি পড়া যায়নি।',
        invalidPdf: 'PDF ফাইলটি পড়া যায়নি।', encrypted: 'PDF-টি পাসওয়ার্ড দিয়ে বন্ধ। পাসওয়ার্ড ছাড়া কপি দিন।',
        pageLimit: 'একবারে সর্বোচ্চ ১০০ পাতার PDF নেওয়া যায়।', imageLimit: 'অনেক বেশি ছবি দেওয়া হয়েছে।', pdfLimit: 'PDF ফাইলটি ৪০ MB-এর বেশি।',
    },
    en: {
        home: 'Home', working: 'Working…', failed: 'That could not be done. Try again; use a smaller file if it is very large.',
        badType: 'This kind of file cannot be used.', tooLarge: 'The picture is too large (20 MB at most).', invalidImage: 'The picture could not be read.',
        invalidPdf: 'The PDF could not be read.', encrypted: 'The PDF is locked with a password. Give a copy without one.',
        pageLimit: 'A PDF of at most 100 pages can be used at a time.', imageLimit: 'Too many pictures were given.', pdfLimit: 'The PDF is over 40 MB.',
    },
};

export function useLocale() {
    const { locale } = usePage<SharedProps>().props;
    const format = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD', { useGrouping: false, maximumFractionDigits: 1 });

    return { locale, number: (value: number) => format.format(value), shared: words[locale] };
}

/** What to tell the person about a file that could not be used, in the page's language. */
export function fileProblem(error: unknown, locale: 'bn' | 'en'): string {
    const code: PdfIssue | 'failed' = error instanceof PdfInputError || error instanceof LocalImageError ? error.code : 'failed';

    return words[locale][code];
}

/** A slow action such as making a PDF: the button can wait for it, and a failure is put into words. */
export function useTask() {
    const { locale } = useLocale();
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setProblem(null);
        try {
            // Let the button show that it is working before the page is held.
            await new Promise((resolve) => setTimeout(resolve, 30));
            await action();
        } catch (error) {
            setProblem(fileProblem(error, locale));
        } finally {
            setBusy(false);
        }
    }

    return { busy, problem, setProblem, run };
}

export function ToolPage({ title, privacy, chosen, children }: { title: string; privacy: string; chosen?: boolean; children: ReactNode }) {
    const { shared } = useLocale();

    return (
        <ToolFrame title={title} homeLabel={shared.home} width="max-w-6xl" fill>
            <PageTitle>{title}</PageTitle>
            <p className="mt-2 text-slate-700">{privacy}</p>
            {chosen !== undefined && <ToolSteps chosen={chosen} />}
            {children}
        </ToolFrame>
    );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
    return (
        <label className="block font-medium">{label}
            {children}
            {hint && <span className="mt-1 block text-sm font-normal text-slate-700">{hint}</span>}
        </label>
    );
}

export function TextField({ label, value, onChange, hint, maxLength = 120 }: { label: string; value: string; onChange: (value: string) => void; hint?: string; maxLength?: number }) {
    return <Field label={label} hint={hint}><input className={control} value={value} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} /></Field>;
}

export function Choice<K extends string>({ label, value, onChange, options, hint }: { label: string; value: K; onChange: (value: K) => void; options: [K, string][]; hint?: string }) {
    return (
        <Field label={label} hint={hint}>
            <select className={control} value={value} onChange={(event) => onChange(event.target.value as K)}>
                {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
        </Field>
    );
}

/** A whole number within limits, typed with Bangla or English digits. A half-typed one changes nothing yet. */
export function Amount({ label, value, onChange, min = 0, max = 9999, hint, disabled }: {
    label: string; value: number; onChange: (value: number) => void; min?: number; max?: number; hint?: string; disabled?: boolean;
}) {
    const [typed, setTyped] = useState<string | null>(null);
    const read = (text: string) => {
        const ascii = toAsciiDigits(text).trim();
        const number = Number(ascii);

        return /^[0-9]+$/.test(ascii) && number >= min && number <= max ? number : null;
    };

    return (
        <Field label={label} hint={hint}>
            <input type="text" inputMode="numeric" className={control + ' aria-invalid:border-danger'} value={typed ?? String(value)} disabled={disabled}
                aria-invalid={typed !== null && read(typed) === null}
                onChange={(event) => {
                    setTyped(event.target.value);
                    const number = read(event.target.value);
                    if (number !== null) onChange(number);
                }}
                onBlur={() => setTyped(null)} />
        </Field>
    );
}

export function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
    return (
        <label className="flex min-h-11 items-center gap-3 font-medium">
            <input type="checkbox" className="size-5 shrink-0 accent-blue-700" checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}
        </label>
    );
}

export function Swatches({ label, colors, value, onChange, names }: { label: string; colors: string[]; value: string; onChange: (value: string) => void; names: string[] }) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{label}</span>
            {colors.map((color, index) => (
                <button key={color} type="button" aria-label={names[index]} title={names[index]} aria-pressed={value === color} onClick={() => onChange(color)}
                    className={'size-11 rounded-full border-4 ' + (value === color ? 'border-accent' : 'border-white outline-1 outline-slate-300')} style={{ background: color }} />
            ))}
        </div>
    );
}

/** One sheet of paper drawn to scale; children are placed in millimetres with `spot`. */
export function PaperView({ width, height, children, label, max = '34rem' }: { width: number; height: number; children: ReactNode; label?: string; max?: string }) {
    return (
        <figure className="mx-auto w-full" style={{ maxWidth: width > height ? '44rem' : max }}>
            <div className="relative w-full overflow-hidden border border-slate-300 bg-white shadow-sm" style={{ aspectRatio: `${width} / ${height}` }}>{children}</div>
            {label && <figcaption className="mt-1 text-center text-sm text-muted">{label}</figcaption>}
        </figure>
    );
}

export function spot(box: { x: number; y: number; width: number; height: number }, paper: { width: number; height: number }) {
    return {
        position: 'absolute' as const,
        left: `${(box.x / paper.width) * 100}%`, top: `${(box.y / paper.height) * 100}%`,
        width: `${(box.width / paper.width) * 100}%`, height: `${(box.height / paper.height) * 100}%`,
    };
}

/** Cut marks over a preview. */
export function Marks({ lines, paper }: { lines: { from: { x: number; y: number }; to: { x: number; y: number } }[]; paper: { width: number; height: number } }) {
    return (
        <svg aria-hidden="true" viewBox={`0 0 ${paper.width} ${paper.height}`} className="pointer-events-none absolute inset-0 size-full">
            {lines.map(({ from, to }, index) => <line key={index} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#111" strokeWidth="0.35" />)}
        </svg>
    );
}
