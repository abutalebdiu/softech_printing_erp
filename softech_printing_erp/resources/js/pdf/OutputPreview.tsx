/** How to download the listed pages (one PDF or several), and which pages each file will hold. */
import { pdfCopy } from './copy';
import type { Tone } from './PageCard';
import { placesText, type Part, type SplitMode } from './split';

const modes: SplitMode[] = ['one', 'each', 'ranges'];
const tones: Tone[] = [
    { chip: 'bg-blue-700', edge: 'border-blue-700' },
    { chip: 'bg-emerald-700', edge: 'border-emerald-700' },
    { chip: 'bg-amber-700', edge: 'border-amber-700' },
    { chip: 'bg-violet-700', edge: 'border-violet-700' },
    { chip: 'bg-rose-700', edge: 'border-rose-700' },
    { chip: 'bg-cyan-800', edge: 'border-cyan-800' },
];

/** The colour of the file at this place among the files; the colours repeat. */
export const fileTone = (at: number): Tone => tones[at % tones.length];

export default function OutputPreview({ locale, mode, ranges, rangesWrong, parts, pageCount, finishing, disabled, onMode, onRanges }: {
    locale: 'bn' | 'en'; mode: SplitMode; ranges: string; rangesWrong: boolean; parts: Part[]; pageCount: number;
    finishing: boolean; disabled: boolean; onMode: (mode: SplitMode) => void; onRanges: (ranges: string) => void;
}) {
    const copy = pdfCopy[locale];
    const numbers = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');
    const names = { one: copy.modeOne, each: copy.modeEach, ranges: copy.modeRanges };

    return (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
            <fieldset disabled={disabled} className="min-w-0">
                <legend className="font-semibold text-slate-900">{copy.output}</legend>
                {modes.map((value) => <label key={value} className="flex min-h-11 items-center gap-2 font-medium">
                    <input type="radio" name="pdf-output" id={'pdf-output-' + value} className="size-5 shrink-0 accent-blue-700"
                        checked={mode === value} onChange={() => onMode(value)} />
                    {names[value]}
                </label>)}
                {mode === 'ranges' && <div className="mt-2">
                    <label className="block text-sm font-medium" htmlFor="pdf-ranges">{copy.rangesLabel}</label>
                    <input id="pdf-ranges" className="mt-1 min-h-11 w-full rounded-lg border border-field bg-white px-3 text-slate-900"
                        inputMode="text" autoComplete="off" placeholder={copy.rangesExample} value={ranges} aria-invalid={rangesWrong}
                        aria-describedby={'pdf-ranges-hint' + (rangesWrong ? ' pdf-ranges-error' : '')} onChange={(event) => onRanges(event.target.value)} />
                    <p id="pdf-ranges-hint" className="mt-1 text-sm text-slate-600">{copy.rangesHint}</p>
                    {rangesWrong && <p id="pdf-ranges-error" role="alert" className="mt-1 text-sm text-red-800">{copy.rangesError} {numbers.format(pageCount)}</p>}
                </div>}
            </fieldset>

            <div role="group" aria-labelledby="pdf-preview" className="space-y-2 rounded-lg bg-slate-50 p-3">
                <h3 id="pdf-preview" className="font-semibold text-slate-900">{copy.preview}</h3>
                <p aria-live="polite" className="text-sm text-slate-700">{parts.length === 0 ? copy.previewEmpty
                    : copy.fileCount + ' ' + numbers.format(parts.length) + (parts.length > 1 ? ' · ' + copy.zipNote : '')}</p>
                {finishing && <p className="text-sm text-slate-600">{copy.previewNote}</p>}
                {parts.length > 0 && <ol className="max-h-44 space-y-1 overflow-y-auto">
                    {parts.map((part, at) => <li key={part.name} data-part={part.name} className="flex items-start gap-2 text-sm">
                        <span aria-hidden="true" className={'mt-1 size-3 shrink-0 rounded-sm ' + fileTone(at).chip} />
                        <span className="min-w-0 wrap-anywhere text-slate-600">
                            <bdi className="font-semibold text-slate-900">{part.name}</bdi> · {copy.sheet} {placesText(part.places, (place) => numbers.format(place))}
                        </span>
                    </li>)}
                </ol>}
            </div>
        </div>
    );
}
