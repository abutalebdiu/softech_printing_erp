import { useState } from 'react';
import FilePicker from '../layouts/FilePicker';
import { PanelTabs } from '../layouts/page';
import { Amount, Choice, columns, emptyNote, Marks, panel, PaperView, spot, Tick, ToolPage, useLocale, useTask } from '../layouts/toolKit';
import { Button, IconLabel, Notice } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import ArtView from '../press/ArtView';
import { artworkSize, loadArtwork, pageCount, type Artwork } from '../press/artwork';
import { bestGrid, cutMarks, mirrored, sheetPapers, turned } from '../press/layout';
import { cardSheetPdf, hasBleed } from '../press/output';

const cards = { visiting: { width: 89, height: 51 }, id: { width: 54, height: 86 }, coupon: { width: 100, height: 70 } };
type CardChoice = keyof typeof cards | 'custom';
type PaperChoice = 'a4' | 'a3' | '12x18' | '13x19';
const margin = 8;

const bn = {
    title: 'কার্ড সাজানো', privacy: 'ডিজাইন ফাইল আপনার কম্পিউটারেই থাকে, সার্ভারে যায় না।', steps: 'ধাপ', file: 'ডিজাইন ফাইল', size: 'মাপ ও কাগজ',
    front: 'সামনের পিঠ (ছবি বা PDF)', back: 'পেছনের পিঠ (থাকলে)', many: 'ভিন্ন ভিন্ন নামের কার্ড হলে সব পাতা এক PDF-এ দিন; পরপর বসবে।', remove: 'ফাইল সরান',
    card: 'কার্ডের মাপ', cards: { visiting: 'ভিজিটিং কার্ড ৮৯×৫১ মিমি', id: 'আইডি কার্ড ৫৪×৮৬ মিমি', coupon: 'কুপন ১০০×৭০ মিমি', custom: 'নিজের মাপ' },
    wide: 'চওড়া (মিমি)', tall: 'লম্বা (মিমি)', paper: 'কাগজ', papers: { a4: 'A4', a3: 'A3', '12x18': '১২×১৮ ইঞ্চি', '13x19': '১৩×১৯ ইঞ্চি' },
    gap: 'কার্ডের ফাঁক (মিমি)', bleed: 'ব্লিড (মিমি)', marks: 'কাটার দাগ', both: 'দুই পিঠে ছাপা', quantity: 'মোট কয়টি কার্ড লাগবে',
    side: 'পিঠ', frontSide: 'সামনের পিঠ', backSide: 'পেছনের পিঠ', per: 'প্রতি শিটে :count টি (:columns × :rows)', turnedCards: ' · ঘুরিয়ে বসানো',
    none: 'এই কাগজে একটি কার্ডও ধরে না।', needs: ':quantity টি কার্ডে লাগবে :sheets টি শিট। PDF-এর শিটটি :sheets কপি ছাপুন।',
    different: 'ফাইলের :count টি আলাদা কার্ড :sheets টি শিটে বসবে।', duplex: 'দুই পিঠে ছাপলে প্রিন্টারে পাতা বাম-ডানে উল্টানো বাছুন (:edge পাশ বরাবর)।', long: 'লম্বা', short: 'ছোট',
    noBleed: 'ডিজাইনে ব্লিড নেই, তাই কার্ডের মাপেই বসানো হলো।', withBleed: 'ডিজাইন ব্লিডসহ, বাড়তি অংশ কাটার দাগের বাইরে যাবে।',
    backMissing: 'পেছনের পিঠের ফাইল দিন, অথবা “দুই পিঠে ছাপা” থেকে টিক তুলুন।', backCount: 'পেছনের ফাইলে ১টি অথবা সামনের সমান (:count) পাতা থাকা দরকার।',
    download: 'ছাপার PDF নামান', preview: 'সামনের পিঠের ডিজাইন দিন।',
};

const en: typeof bn = {
    title: 'Cards on a sheet', privacy: 'The design file stays on your computer and is not sent to the server.', steps: 'Steps', file: 'Design file', size: 'Size and paper',
    front: 'Front (picture or PDF)', back: 'Back (if any)', many: 'For cards with different names, give every page in one PDF; they are placed one after another.', remove: 'Remove the file',
    card: 'Card size', cards: { visiting: 'Visiting card 89 × 51 mm', id: 'ID card 54 × 86 mm', coupon: 'Coupon 100 × 70 mm', custom: 'My own size' },
    wide: 'Width (mm)', tall: 'Height (mm)', paper: 'Paper', papers: { a4: 'A4', a3: 'A3', '12x18': '12 × 18 inch', '13x19': '13 × 19 inch' },
    gap: 'Gap between cards (mm)', bleed: 'Bleed (mm)', marks: 'Cut marks', both: 'Print both sides', quantity: 'How many cards are needed',
    side: 'Side', frontSide: 'Front', backSide: 'Back', per: ':count to a sheet (:columns × :rows)', turnedCards: ' · cards turned',
    none: 'Not even one card fits on this paper.', needs: ':quantity cards need :sheets sheets. Print the PDF\'s sheet :sheets times.',
    different: ':count different cards from the file go on :sheets sheets.', duplex: 'For both sides, set the printer to flip on the :edge edge.', long: 'long', short: 'short',
    noBleed: 'The design has no bleed, so it is placed at the card\'s size.', withBleed: 'The design includes bleed; the extra falls outside the cut.',
    backMissing: 'Give the back design, or untick “Print both sides”.', backCount: 'The back file needs 1 page, or as many as the front (:count).',
    download: 'Download the print PDF', preview: 'Give the front design.',
};

export default function CardSheet() {
    const { locale, number, shared } = useLocale();
    const words = locale === 'bn' ? bn : en;
    const [tab, setTab] = useState<'file' | 'size'>('file');
    const [front, setFront] = useState<Artwork | null>(null);
    const [back, setBack] = useState<Artwork | null>(null);
    const [card, setCard] = useState<CardChoice>('visiting');
    const [custom, setCustom] = useState({ width: 90, height: 55 });
    const [paper, setPaper] = useState<PaperChoice>('12x18');
    const [gap, setGap] = useState(3);
    const [bleed, setBleed] = useState(2);
    const [marks, setMarks] = useState(true);
    const [both, setBoth] = useState(false);
    const [side, setSide] = useState<'front' | 'back'>('front');
    const [quantity, setQuantity] = useState(1000);
    const task = useTask();

    const size = card === 'custom' ? custom : cards[card];
    const grid = bestGrid(sheetPapers[paper], size, { margin, gap, turnCard: true });
    const per = grid.positions.length;
    const different = front ? pageCount(front) : 1;
    const sheets = per === 0 ? 0 : different > 1 ? Math.ceil(different / per) : Math.ceil(quantity / per);
    const backWrong = both && back !== null && pageCount(back) !== 1 && pageCount(back) !== different;
    const ready = front !== null && per > 0 && (!both || (back !== null && !backWrong));
    const shown = side === 'back' && both ? back : front;
    const positions = side === 'back' && both ? grid.positions.map((box) => mirrored(box, grid.paper)) : grid.positions;
    const cell = grid.cellTurned ? turned(grid.cell) : grid.cell;

    async function choose(file: File | undefined, which: 'front' | 'back') {
        if (!file) return;
        await task.run(async () => {
            const artwork = await loadArtwork(file);
            if (which === 'front') setFront(artwork);
            else {
                setBack(artwork);
                setBoth(true);
            }
        });
    }

    const download = () => task.run(async () => {
        downloadPhoto(await cardSheetPdf({ front: front!, back: both ? back : null, grid, gap, bleed, marks }), 'card-sheet.pdf');
    });

    return (
        <ToolPage title={words.title} privacy={words.privacy} chosen={front !== null}>
            <div className={columns}>
                <section className={panel + ' min-w-0'}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">
                            {words.per.replace(':count', number(per)).replace(':columns', number(grid.columns)).replace(':rows', number(grid.rows))}{grid.cellTurned ? words.turnedCards : ''}
                        </p>
                        {both && <PanelTabs label={words.side} current={side} onChange={setSide} panel="card-preview" tabs={[{ id: 'front', label: words.frontSide, icon: 'idCard' }, { id: 'back', label: words.backSide, icon: 'rotate' }]} />}
                    </div>
                    {!front && <p className={emptyNote}>{words.preview}</p>}
                    <div id="card-preview">
                        <PaperView width={grid.paper.width} height={grid.paper.height} label={words.papers[paper]}>
                            {positions.map((box, index) => {
                                const art = shown && (different > 1 ? index % Math.max(1, pageCount(shown)) : 0);
                                const source = shown ? shown.preview[art ?? 0] : undefined;
                                const artSize = shown ? artworkSize(shown, art ?? 0) : null;
                                const lies = artSize !== null && (artSize.width > artSize.height) !== (box.width > box.height);

                                return (
                                    <div key={index} style={spot(box, grid.paper)} className="outline outline-slate-300">
                                        <ArtView src={source} box={box} turned={lies} />
                                    </div>
                                );
                            })}
                            {marks && <Marks lines={cutMarks(positions, grid.paper, bleed)} paper={grid.paper} />}
                        </PaperView>
                    </div>
                </section>
                <div className="min-w-0 space-y-3">
                    <PanelTabs label={words.steps} current={tab} onChange={setTab} tabs={[{ id: 'file', label: words.file, icon: 'upload' }, { id: 'size', label: words.size, icon: 'sliders' }]} />
                    <section id="panel-file" role="tabpanel" hidden={tab !== 'file'} className={panel}>
                        {(['front', 'back'] as const).map((which) => {
                            const artwork = which === 'front' ? front : back;

                            return (
                                <div key={which} className="space-y-1">
                                    <label htmlFor={'card-' + which} className="block font-medium">{words[which]}</label>
                                    <FilePicker id={'card-' + which} names={artwork ? [artwork.name] : []} accept="application/pdf,image/jpeg,image/png,image/webp"
                                        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void choose(file, which); }} />
                                    {artwork && <Button variant="secondary" onClick={() => which === 'front' ? setFront(null) : setBack(null)}><IconLabel icon="trash">{words.remove}</IconLabel></Button>}
                                </div>
                            );
                        })}
                        <p className="text-sm text-muted">{words.many}</p>
                    </section>
                    <section id="panel-size" role="tabpanel" hidden={tab !== 'size'} className={panel}>
                        <Choice label={words.card} value={card} onChange={setCard} options={(['visiting', 'id', 'coupon', 'custom'] as const).map((id) => [id, words.cards[id]])} />
                        {card === 'custom' && (
                            <div className="grid grid-cols-2 gap-3">
                                <Amount label={words.wide} value={custom.width} onChange={(width) => setCustom({ ...custom, width })} min={20} max={300} />
                                <Amount label={words.tall} value={custom.height} onChange={(height) => setCustom({ ...custom, height })} min={20} max={450} />
                            </div>
                        )}
                        <Choice label={words.paper} value={paper} onChange={setPaper} options={(['a4', 'a3', '12x18', '13x19'] as const).map((id) => [id, words.papers[id]])} />
                        <div className="grid grid-cols-2 gap-3">
                            <Amount label={words.gap} value={gap} onChange={setGap} max={20} />
                            <Amount label={words.bleed} value={bleed} onChange={setBleed} max={5} />
                        </div>
                        <Tick label={words.marks} checked={marks} onChange={setMarks} />
                        <Tick label={words.both} checked={both} onChange={(value) => { setBoth(value); setSide('front'); }} />
                        {different === 1 && <Amount label={words.quantity} value={quantity} onChange={setQuantity} min={1} max={1000000} />}
                    </section>
                    {per === 0 ? <Notice tone="error">{words.none}</Notice> : (
                        <Notice tone="neutral">
                            {different > 1
                                ? words.different.replace(':count', number(different)).replace(':sheets', number(sheets))
                                : words.needs.replace(':quantity', number(quantity)).replaceAll(':sheets', number(sheets))}
                        </Notice>
                    )}
                    {front && bleed > 0 && <p className="text-sm text-muted">{hasBleed(front, 0, cell, bleed) ? words.withBleed : words.noBleed}</p>}
                    {both && !back && <Notice tone="error">{words.backMissing}</Notice>}
                    {backWrong && <Notice tone="error">{words.backCount.replace(':count', number(different))}</Notice>}
                    {both && <p className="text-sm text-muted">{words.duplex.replace(':edge', grid.paper.width < grid.paper.height ? words.long : words.short)}</p>}
                    {task.problem && <Notice tone="error">{task.problem}</Notice>}
                    <Button variant="accent" className="w-full" disabled={!ready || task.busy} onClick={() => void download()}>
                        <IconLabel icon="download">{task.busy ? shared.working : words.download}</IconLabel>
                    </Button>
                </div>
            </div>
        </ToolPage>
    );
}
