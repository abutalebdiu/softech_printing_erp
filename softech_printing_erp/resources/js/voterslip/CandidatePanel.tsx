import { useEffect, useRef, useState } from 'react';
import { askConfirm } from '../layouts/confirm';
import FilePicker from '../layouts/FilePicker';
import { LocalImageError } from '../photo/localImage';
import {
    callLine, candidateDefaults, CANDIDATE_LIMITS, DESIGN_IDS, DESIGNS, emptyCandidate, PICTURES, slipsPerPage,
    type Candidate, type DesignId, type PictureKind,
} from './candidate';
import { drawCandidateSlip, loadPictures, prepareUpload, type Pictures } from './candidateDraw';
import type { SlipCopy } from './copy';
import type { Printer, SlipLang, Voter } from './model';
import { loadSlipFonts } from './slip';

export type SlipKind = 'plain' | 'candidate';

const control = 'block min-h-11 w-full rounded-lg border border-field bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700';
const choice = 'flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-slate-300 p-3 has-[:checked]:border-blue-700 has-[:checked]:bg-blue-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blue-700';

/** The candidate's pictures, ready to draw. */
function usePictures(candidate: Candidate): Pictures {
    const [pictures, setPictures] = useState<Pictures>({});
    const { photo, symbol, poster } = candidate;

    useEffect(() => {
        let current = true;
        void loadPictures({ photo, symbol, poster } as Candidate).then((loaded) => {
            if (current) setPictures(loaded);
        });

        return () => {
            current = false;
        };
    }, [photo, symbol, poster]);

    return pictures;
}

/** One candidate slip on screen, drawn by the same code as the PDF. */
export function CandidateSlip({ candidate, design, voter, lang, date, printer, dpi, label, id }: {
    candidate: Candidate; design: DesignId; voter: Voter; lang: SlipLang; date: string; printer: Printer | null; dpi: number; label: string; id?: string;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const pictures = usePictures(candidate);
    // Compared as text, so typing somewhere else on the page does not draw the slip again.
    const rest = JSON.stringify([voter, printer]);

    useEffect(() => {
        let current = true;
        void loadSlipFonts().then(() => {
            if (!current || !canvas.current) return;
            const [who, by] = JSON.parse(rest) as [Voter, Printer | null];
            drawCandidateSlip(canvas.current, { ...candidate, design }, pictures, who, lang, date, by, dpi);
        });

        return () => {
            current = false;
        };
    }, [candidate, design, pictures, rest, lang, date, dpi]);

    return (
        <canvas ref={canvas} id={id} role="img" aria-label={label} className="block h-auto w-full border border-slate-300 bg-white"
            style={{ maxWidth: DESIGNS[design].width + 'mm' }} />
    );
}

/**
 * Which kind of slip to print and, for a candidate's, who the candidate is: their written approval, the design,
 * the words and the pictures. Everything stays on this computer.
 */
export default function CandidatePanel({ copy, lang, kind, onKind, candidate, onChange, approved, onApproved, voter, date, printer, hasExtra, saved, number }: {
    copy: SlipCopy; lang: SlipLang; kind: SlipKind; onKind: (kind: SlipKind) => void;
    candidate: Candidate; onChange: (change: Partial<Candidate>) => void;
    approved: boolean; onApproved: (approved: boolean) => void;
    voter: Voter; date: string; printer: Printer | null; hasExtra: boolean; saved: boolean; number: Intl.NumberFormat;
}) {
    const text = copy.candidate;
    const [problem, setProblem] = useState<{ kind: PictureKind; message: string } | null>(null);
    const posts = candidateDefaults[lang].posts;

    async function upload(picture: PictureKind, input: HTMLInputElement) {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        setProblem(null);
        try {
            onChange({ [picture]: await prepareUpload(file, picture) });
        } catch (error) {
            setProblem({ kind: picture, message: error instanceof LocalImageError && error.code === 'tooLarge' ? text.bigImage : text.badImage });
        }
    }

    const field = (key: 'name' | 'post' | 'place' | 'heading' | 'symbolName' | 'call', hint?: string, placeholder?: string) => (
        <div className="min-w-0 space-y-1.5">
            <label htmlFor={'candidate-' + key} className="block font-medium text-slate-900">{text[key]}</label>
            <input id={'candidate-' + key} type="text" maxLength={CANDIDATE_LIMITS[key]} className={control} value={candidate[key]} placeholder={placeholder}
                list={key === 'post' ? 'candidate-posts' : undefined} aria-describedby={hint ? 'candidate-' + key + '-hint' : undefined}
                onChange={(event) => onChange({ [key]: event.currentTarget.value })} />
            {hint && <p id={'candidate-' + key + '-hint'} className="text-sm text-slate-600">{hint}</p>}
        </div>
    );

    return (
        <div className="space-y-5">
            <fieldset className="grid gap-3 sm:grid-cols-2">
                <legend className="sr-only">{text.title}</legend>
                {(['plain', 'candidate'] as const).map((option) => (
                    <label key={option} className={choice}>
                        <input type="radio" name="slip-kind" value={option} className="mt-1 size-5 shrink-0" checked={kind === option} onChange={() => onKind(option)} />
                        <span>
                            <span className="block font-semibold text-slate-900">{text[option]}</span>
                            <span className="block text-sm text-slate-700">{option === 'plain' ? text.plainHelp : text.candidateHelp}</span>
                        </span>
                    </label>
                ))}
            </fieldset>

            {kind === 'candidate' && (
                <>
                    <div className="space-y-2">
                        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">{text.legal}</p>
                        <label className="flex min-h-11 cursor-pointer items-start gap-3 font-medium text-slate-900">
                            <input id="candidate-approved" type="checkbox" className="mt-1 size-5 shrink-0" checked={approved} onChange={(event) => onApproved(event.currentTarget.checked)} />
                            {text.approval}
                        </label>
                        {!hasExtra && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-blue-950">{text.noExtra}</p>}
                    </div>

                    <fieldset className="min-w-0 space-y-4">
                        <legend className="font-semibold text-slate-900">{text.details}</legend>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {field('name')}
                            {field('post')}
                            {field('place', text.placeHint)}
                            {field('symbolName', text.symbolHint)}
                            {field('call', text.callHint, callLine({ ...candidate, call: '' }, lang))}
                            {field('heading')}
                        </div>
                        <datalist id="candidate-posts">{posts.map((post) => <option key={post} value={post} />)}</datalist>
                        <div className="grid gap-4 sm:grid-cols-3">
                            {PICTURES.map((picture) => (
                                <div key={picture} className="min-w-0 space-y-2">
                                    <label htmlFor={'candidate-' + picture} className="block font-medium text-slate-900">{text.pictures[picture]}</label>
                                    <FilePicker id={'candidate-' + picture} names={null} accept="image/jpeg,image/png,image/webp"
                                        describedBy={picture === 'poster' ? 'candidate-poster-hint' : undefined} onChange={(event) => void upload(picture, event.currentTarget)} />
                                    {candidate[picture] !== '' && (
                                        <div className="flex flex-wrap items-center gap-3">
                                            <img src={candidate[picture]} alt={text.pictures[picture] + ' · ' + text.added} className="h-16 w-16 rounded border border-slate-300 object-contain" />
                                            <button type="button" className={secondaryButton} onClick={() => onChange({ [picture]: '' })}>{text.remove}</button>
                                        </div>
                                    )}
                                    {picture === 'poster' && <p id="candidate-poster-hint" className="text-sm text-slate-600">{text.posterHint}</p>}
                                    {problem?.kind === picture && <p role="alert" className="text-sm font-medium text-red-800">{problem.message}</p>}
                                </div>
                            ))}
                        </div>
                    </fieldset>

                    <fieldset className="min-w-0 space-y-3">
                        <legend className="font-semibold text-slate-900">{text.designTitle}</legend>
                        <div className="grid grid-cols-1 gap-3 min-[30rem]:grid-cols-2 lg:grid-cols-5">
                            {DESIGN_IDS.map((design) => (
                                <label key={design} className={choice + ' flex-col'}>
                                    <span className="flex items-start gap-3">
                                        <input type="radio" name="slip-design" value={design} className="mt-1 size-5 shrink-0" checked={candidate.design === design}
                                            onChange={() => onChange({ design })} />
                                        <span>
                                            <span className="block font-semibold text-slate-900">{text.designs[design]}</span>
                                            <span className="block text-sm text-slate-700">{text.perPage} {number.format(slipsPerPage(design))}{text.unit}</span>
                                        </span>
                                    </span>
                                    <CandidateSlip candidate={candidate} design={design} voter={voter} lang={lang} date={date} printer={printer} dpi={110} label={text.designs[design]} />
                                </label>
                            ))}
                        </div>
                    </fieldset>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-slate-600">{saved ? text.saved : text.notSaved}</p>
                        <button type="button" className={secondaryButton}
                            onClick={() => void askConfirm(text.clearConfirm, { danger: true }).then((yes) => yes && onChange(emptyCandidate(lang)))}>{text.clear}</button>
                    </div>
                </>
            )}
        </div>
    );
}
