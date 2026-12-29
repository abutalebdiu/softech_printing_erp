import { useState } from 'react';
import FilePicker from '../layouts/FilePicker';
import { Amount, Choice, columns, emptyNote, panel, spot, Tick, ToolPage, useLocale, useTask } from '../layouts/toolKit';
import { Button, IconLabel, Notice } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import { artworkSize, loadArtwork, type Artwork } from '../press/artwork';
import { sheetPapers } from '../press/layout';
import { posterPdf } from '../press/output';
import { smallerPoster, tiling } from '../press/poster';

const posters = { a2: { width: 420, height: 594 }, a1: { width: 594, height: 841 }, ft: { width: 610, height: 914 }, wide: { width: 914, height: 610 } };
type PosterChoice = keyof typeof posters | 'custom';

const bn = {
    title: 'পোস্টার ভাগ', privacy: 'ছবি বা PDF আপনার কম্পিউটারেই থাকে, সার্ভারে যায় না।', choose: 'পোস্টারের ছবি বা PDF (প্রথম পাতা)',
    size: 'পোস্টার কত বড় হবে', sizes: { a2: 'A2', a1: 'A1', ft: '২ × ৩ ফুট', wide: '৩ × ২ ফুট (আড়াআড়ি)', custom: 'নিজের মাপ' }, wide: 'চওড়া (মিমি)', tall: 'লম্বা (মিমি)',
    paper: 'কোন কাগজে ছাপবেন', overlap: 'জোড়ার অংশ (মিমি)', fit: 'ছবি কীভাবে বসবে', cover: 'পুরো পোস্টার ভরুন (ধার কাটতে পারে)', contain: 'পুরো ছবি রাখুন (ফাঁকা থাকতে পারে)',
    smaller: 'পোস্টার একটু ছোট (:width × :height মিমি) করলে :pages টির বদলে :fewer টি পাতায় হবে।', shrink: 'ছোট করে নিন',
    marks: 'কাটার দাগ', labels: 'পাতার কোণে নম্বর (A1, A2 …)', blurry: 'এই মাপে ছবিটি প্রতি ইঞ্চিতে :dpi বিন্দু হবে; কাছ থেকে ঝাপসা দেখাতে পারে।',
    crops: 'ছবির অনুপাত পোস্টারের সাথে মেলে না, ধারের কিছু অংশ কাটা পড়বে।', download: ':pages পাতার PDF নামান',
    pages: ':columns × :rows = :pages টি :paper পাতা', landscape: ' (আড়াআড়ি)', join: 'প্রতিটি দাগ একটি পাতা। :overlap মিমি করে একটির ওপর আরেকটি জোড়া দিন।',
    none: 'ছবি বা PDF বাছুন; কোন পাতায় কী পড়বে এখানে দেখা যাবে।',
};

const en: typeof bn = {
    title: 'Poster tiles', privacy: 'The picture or PDF stays on your computer and is not sent to the server.', choose: 'Poster picture or PDF (first page)',
    size: 'How large the poster will be', sizes: { a2: 'A2', a1: 'A1', ft: '2 × 3 ft', wide: '3 × 2 ft (landscape)', custom: 'My own size' }, wide: 'Width (mm)', tall: 'Height (mm)',
    paper: 'Paper to print on', overlap: 'Overlap (mm)', fit: 'How the picture sits', cover: 'Fill the poster (edges may be cut)', contain: 'Keep the whole picture (may leave space)',
    smaller: 'A slightly smaller poster (:width × :height mm) needs :fewer pages instead of :pages.', shrink: 'Make it smaller',
    marks: 'Cut marks', labels: 'Page numbers in the margin (A1, A2 …)', blurry: 'At this size the picture has :dpi dots to the inch; it may look soft close up.',
    crops: 'The picture\'s shape differs from the poster\'s; part of the edges will be cut.', download: 'Download a :pages page PDF',
    pages: ':columns × :rows = :pages :paper pages', landscape: ' (landscape)', join: 'Each line is one page. Overlap them by :overlap mm.',
    none: 'Choose a picture or PDF to see what falls on each page.',
};

export default function Poster() {
    const { locale, number, shared } = useLocale();
    const words = locale === 'bn' ? bn : en;
    const [source, setSource] = useState<Artwork | null>(null);
    const [size, setSize] = useState<PosterChoice>('a1');
    const [custom, setCustom] = useState({ width: 500, height: 700 });
    const [paper, setPaper] = useState<'a4' | 'a3'>('a4');
    const [overlap, setOverlap] = useState(10);
    const [fit, setFit] = useState<'cover' | 'contain'>('cover');
    const [marks, setMarks] = useState(true);
    const [labels, setLabels] = useState(true);
    const task = useTask();

    const poster = size === 'custom' ? custom : posters[size];
    const cut = tiling(poster, sheetPapers[paper], overlap);
    const smaller = smallerPoster(poster, sheetPapers[paper], overlap);
    const picture = source ? artworkSize(source, 0) : null;
    // Only a picture has a fixed number of dots; a PDF page is sharp at any size.
    const dpi = source?.kind === 'image' && picture
        ? Math.round(25.4 / Math[fit === 'cover' ? 'max' : 'min'](poster.width / picture.width, poster.height / picture.height))
        : null;
    const crops = fit === 'cover' && picture !== null && Math.abs(picture.width / picture.height / (poster.width / poster.height) - 1) > 0.05;

    async function choose(file: File | undefined) {
        if (!file) return;
        await task.run(async () => setSource(await loadArtwork(file)));
    }

    const download = () => task.run(async () => {
        downloadPhoto(await posterPdf(source!, { poster, paper: sheetPapers[paper], overlap, fit, marks, labels }), 'poster.pdf');
    });

    const summary = words.pages.replace(':columns', number(cut.columns)).replace(':rows', number(cut.rows)).replace(':pages', number(cut.tiles.length)).replace(':paper', paper.toUpperCase())
        + (cut.landscape ? words.landscape : '');

    return (
        <ToolPage title={words.title} privacy={words.privacy} chosen={source !== null}>
            <div className={columns}>
                <section className={panel + ' min-w-0'}>
                    <p className="font-semibold">{summary}</p>
                    {!source && <p className={emptyNote}>{words.none}</p>}
                    <div className="relative mx-auto w-full overflow-hidden border border-slate-300 bg-white shadow-sm" style={{ aspectRatio: `${poster.width} / ${poster.height}`, maxWidth: poster.width > poster.height ? '44rem' : '30rem' }}>
                        {source?.preview[0] && <img src={source.preview[0]} alt="" className={'absolute inset-0 size-full ' + (fit === 'cover' ? 'object-cover' : 'object-contain')} />}
                        {cut.tiles.map((tile) => <div key={tile.label} style={spot(tile, poster)} className="border border-dashed border-accent-strong" />)}
                        {/* Named apart from the outlines: the last column or row may show only a sliver, and its name must stay on the poster. */}
                        {cut.tiles.map((tile) => (
                            <span key={'name-' + tile.label} className="absolute m-1 rounded bg-white px-1.5 text-sm font-bold text-ink"
                                style={{ left: `min(${tile.x / poster.width * 100}%, 100% - 2.5rem)`, top: `min(${tile.y / poster.height * 100}%, 100% - 2rem)` }}>
                                {tile.label}
                            </span>
                        ))}
                    </div>
                    <p className="text-center text-sm text-muted">{words.join.replace(':overlap', number(overlap))}</p>
                </section>
                <div className="min-w-0 space-y-3 max-lg:order-first">
                    <section className={panel}>
                        <label htmlFor="poster-file" className="block font-medium">{words.choose}</label>
                        <FilePicker id="poster-file" names={source ? [source.name] : []} accept="application/pdf,image/jpeg,image/png,image/webp"
                            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void choose(file); }} />
                        <Choice label={words.size} value={size} onChange={setSize} options={(['a2', 'a1', 'ft', 'wide', 'custom'] as const).map((id) => [id, words.sizes[id]])} />
                        {size === 'custom' && (
                            <div className="grid grid-cols-2 gap-3">
                                <Amount label={words.wide} value={custom.width} onChange={(width) => setCustom({ ...custom, width })} min={100} max={3000} />
                                <Amount label={words.tall} value={custom.height} onChange={(height) => setCustom({ ...custom, height })} min={100} max={3000} />
                            </div>
                        )}
                        <Choice label={words.paper} value={paper} onChange={setPaper} options={[['a4', 'A4'], ['a3', 'A3']]} />
                        <Amount label={words.overlap} value={overlap} onChange={setOverlap} max={30} />
                        <Choice label={words.fit} value={fit} onChange={setFit} options={[['cover', words.cover], ['contain', words.contain]]} />
                        {smaller && (
                            <div className="space-y-2 rounded-lg border border-warning/40 bg-warning-tint p-3 text-sm text-warning">
                                <p>{words.smaller.replace(':width', number(smaller.width)).replace(':height', number(smaller.height)).replace(':pages', number(cut.tiles.length)).replace(':fewer', number(smaller.pages))}</p>
                                <Button variant="secondary" onClick={() => { setCustom({ width: smaller.width, height: smaller.height }); setSize('custom'); }}><IconLabel icon="check">{words.shrink}</IconLabel></Button>
                            </div>
                        )}
                        <Tick label={words.marks} checked={marks} onChange={setMarks} />
                        <Tick label={words.labels} checked={labels} onChange={setLabels} />
                        {dpi !== null && dpi < 100 && <Notice tone="error" className="text-sm">{words.blurry.replace(':dpi', number(dpi))}</Notice>}
                        {crops && <Notice tone="neutral" className="text-sm">{words.crops}</Notice>}
                        {task.problem && <Notice tone="error">{task.problem}</Notice>}
                        <Button variant="accent" className="w-full" disabled={!source || task.busy} onClick={() => void download()}>
                            <IconLabel icon="download">{task.busy ? shared.working : words.download.replace(':pages', number(cut.tiles.length))}</IconLabel>
                        </Button>
                    </section>
                </div>
            </div>
        </ToolPage>
    );
}
