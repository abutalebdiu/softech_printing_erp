import { useState } from 'react';
import FilePicker from '../layouts/FilePicker';
import { PanelTabs } from '../layouts/page';
import { Choice, columns, emptyNote, panel, Tick, ToolPage, useLocale, useTask } from '../layouts/toolKit';
import { Button, IconLabel, Notice } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import ArtView from '../press/ArtView';
import { loadArtwork, pageCount, type Artwork } from '../press/artwork';
import { bookletSheets, nupGrids, nupSides, type Binding, type Flow, type PerSide } from '../press/booklet';
import { bookletPdf, nupLayout, nupPdf, type BookletPaper } from '../press/output';

const bn = {
    title: 'বই ও N-up', privacy: 'PDF আপনার কম্পিউটারেই থাকে, সার্ভারে যায় না।', mode: 'ধরন', booklet: 'বুকলেট (ভাঁজ করা বই)', nup: 'N-up (এক পাতায় কয়েক পাতা)',
    choose: 'PDF বাছুন', none: 'PDF বাছুন; কোন কাগজে কোন পাতা বসবে এখানে দেখা যাবে।', pdfOnly: 'এখানে শুধু PDF ফাইল নেওয়া হয়।',
    needs: ':pages পাতার বইয়ে লাগবে :sheets টি কাগজ', blanks: ' · :count টি পাতা ফাঁকা যাবে', sheet: 'কাগজ :number', front: 'সামনে', back: 'পেছনে', blank: 'ফাঁকা',
    binding: 'বই বাঁধাই', left: 'বাম দিকে (বাংলা, ইংরেজি)', right: 'ডান দিকে (আরবি)', paper: 'কাগজ',
    papers: { a4: 'A4 ভাঁজ করে A5 বই', a3: 'A3 ভাঁজ করে A4 বই', legal: 'Legal ভাঁজ করে ছোট বই' },
    fold: 'প্রিন্টারে দুই পিঠে ছাপার সময় “ছোট পাশ বরাবর উল্টান” বাছুন। সব কাগজ একসাথে ভাঁজ করে মাঝে পিন দিন।',
    sides: ':pages পাতা ছাপতে লাগবে :sides টি পিঠ', side: 'পিঠ :number', per: 'এক পাতায় কয় পাতা', perOption: ':count পাতা', flow: 'সাজানোর ক্রম',
    row: 'বাম থেকে ডানে, তারপর নিচে', column: 'ওপর থেকে নিচে, তারপর ডানে', border: 'প্রতি পাতার চারপাশে দাগ', numbers: 'পাতার নম্বর লিখুন', download: 'ছাপার PDF নামান',
    more: 'আরও :count টি পিঠ PDF-এ আছে।',
};

const en: typeof bn = {
    title: 'Booklet and N-up', privacy: 'The PDF stays on your computer and is not sent to the server.', mode: 'Kind', booklet: 'Booklet (folded)', nup: 'N-up (several pages to a sheet)',
    choose: 'Choose a PDF', none: 'Choose a PDF to see which page goes where.', pdfOnly: 'Only a PDF can be used here.',
    needs: 'A book of :pages pages needs :sheets sheets', blanks: ' · :count pages stay blank', sheet: 'Sheet :number', front: 'Front', back: 'Back', blank: 'Blank',
    binding: 'Binding side', left: 'Left (Bangla, English)', right: 'Right (Arabic)', paper: 'Paper',
    papers: { a4: 'A4 folded into an A5 book', a3: 'A3 folded into an A4 book', legal: 'Legal folded into a small book' },
    fold: 'When printing both sides, choose “flip on short edge”. Fold the sheets together and staple in the middle.',
    sides: ':pages pages need :sides sides', side: 'Side :number', per: 'Pages to a sheet', perOption: ':count pages', flow: 'Order',
    row: 'Left to right, then down', column: 'Top to bottom, then right', border: 'A line around each page', numbers: 'Write page numbers', download: 'Download the print PDF',
    more: ':count more sides are in the PDF.',
};

const previewLimit = 24;

export default function Booklet() {
    const { locale, number, shared } = useLocale();
    const words = locale === 'bn' ? bn : en;
    const [mode, setMode] = useState<'booklet' | 'nup'>('booklet');
    const [source, setSource] = useState<Artwork | null>(null);
    const [binding, setBinding] = useState<Binding>('left');
    const [paper, setPaper] = useState<BookletPaper>('a4');
    const [per, setPer] = useState<PerSide>('4');
    const [flow, setFlow] = useState<Flow>('row');
    const [border, setBorder] = useState(true);
    const [numbers, setNumbers] = useState(false);
    const [rejected, setRejected] = useState(false);
    const task = useTask();

    const total = source ? pageCount(source) : 0;
    const sheets = source ? bookletSheets(total, binding) : [];
    const sides = source ? nupSides(total, per, flow) : [];
    const layout = nupLayout(per);

    async function choose(file: File | undefined) {
        if (!file) return;
        setRejected(false);
        await task.run(async () => {
            if (!(await file.slice(0, 1024).text()).includes('%PDF-')) {
                setRejected(true);
                return;
            }
            setSource(await loadArtwork(file));
        });
    }

    const download = () => task.run(async () => {
        const blob = mode === 'booklet'
            ? await bookletPdf(source!, paper, binding)
            : await nupPdf(source!, { per, flow, border, numbers: numbers ? number : null });
        downloadPhoto(blob, mode === 'booklet' ? 'booklet.pdf' : 'n-up.pdf');
    });

    const leaf = (page: number) => (
        <span className="relative block aspect-[148/210] min-w-0 border border-slate-300 bg-white">
            {page > total ? <span className="grid size-full place-items-center bg-slate-100 text-sm text-slate-500">{words.blank}</span> : (
                <>
                    <ArtView src={source?.preview[page - 1]} box={{ width: 148, height: 210 }} fit="contain" />
                    <span className="absolute right-1 bottom-1 rounded bg-ink px-1.5 text-sm font-bold text-white">{number(page)}</span>
                </>
            )}
        </span>
    );

    return (
        <ToolPage title={words.title} privacy={words.privacy} chosen={source !== null}>
            <div className="mt-4">
                <PanelTabs label={words.mode} current={mode} onChange={setMode} panel="booklet-panel" tabs={[{ id: 'booklet', label: words.booklet, icon: 'book' }, { id: 'nup', label: words.nup, icon: 'grid' }]} />
            </div>
            <div id="booklet-panel" className={columns}>
                <section className={panel + ' min-w-0'}>
                    {!source ? <p className={emptyNote}>{words.none}</p> : mode === 'booklet' ? (
                        <>
                            <p className="font-semibold">
                                {words.needs.replace(':pages', number(total)).replace(':sheets', number(sheets.length))}
                                {sheets.length * 4 > total ? words.blanks.replace(':count', number(sheets.length * 4 - total)) : ''}
                            </p>
                            <ul className="grid gap-4 xl:grid-cols-2">
                                {sheets.map((sheet, index) => (
                                    <li key={index} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                                        <p className="mb-2 font-bold">{words.sheet.replace(':number', number(index + 1))}</p>
                                        {(['front', 'back'] as const).map((face) => (
                                            <div key={face} className="mb-2 flex items-center gap-2">
                                                <span className="w-16 shrink-0 text-sm text-muted">{words[face]}</span>
                                                <div className="grid max-w-64 flex-1 grid-cols-2 border-2 border-slate-400 shadow-sm">{sheet[face].map((page, side) => <div key={side}>{leaf(page)}</div>)}</div>
                                            </div>
                                        ))}
                                    </li>
                                ))}
                            </ul>
                        </>
                    ) : (
                        <>
                            <p className="font-semibold">{words.sides.replace(':pages', number(total)).replace(':sides', number(sides.length))}</p>
                            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                                {sides.slice(0, previewLimit).map((side, index) => (
                                    <li key={index}>
                                        <div className="relative border border-slate-400 bg-white shadow-sm" style={{ aspectRatio: `${layout.sheet.width} / ${layout.sheet.height}` }}>
                                            {side.map((page, place) => {
                                                const cell = layout.cells[place];
                                                if (!page) return null;

                                                return (
                                                    <span key={place} className={'absolute block ' + (border ? 'border border-slate-400' : '')}
                                                        style={{ left: `${cell.x / layout.sheet.width * 100}%`, top: `${cell.y / layout.sheet.height * 100}%`, width: `${cell.width / layout.sheet.width * 100}%`, height: `${cell.height / layout.sheet.height * 100}%` }}>
                                                        <ArtView src={source.preview[page - 1]} box={cell} fit="contain" />
                                                        {(numbers || !source.preview[page - 1]) && <span className="absolute inset-x-0 bottom-0 text-center text-xs font-bold">{number(page)}</span>}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                        <p className="mt-1 text-center text-sm text-muted">{words.side.replace(':number', number(index + 1))}</p>
                                    </li>
                                ))}
                            </ul>
                            {sides.length > previewLimit && <p className="text-sm text-muted">{words.more.replace(':count', number(sides.length - previewLimit))}</p>}
                        </>
                    )}
                </section>
                <div className="min-w-0 space-y-3 max-lg:order-first">
                    <section className={panel}>
                        <label htmlFor="booklet-file" className="block font-medium">{words.choose}</label>
                        <FilePicker id="booklet-file" names={source ? [source.name] : []} accept="application/pdf"
                            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void choose(file); }} />
                        {rejected && <Notice tone="error">{words.pdfOnly}</Notice>}
                        {mode === 'booklet' ? (
                            <>
                                <Choice label={words.binding} value={binding} onChange={setBinding} options={[['left', words.left], ['right', words.right]]} />
                                <Choice label={words.paper} value={paper} onChange={setPaper} options={(['a4', 'a3', 'legal'] as const).map((id) => [id, words.papers[id]])} />
                                <Notice tone="neutral" className="text-sm">{words.fold}</Notice>
                            </>
                        ) : (
                            <>
                                <Choice label={words.per} value={per} onChange={setPer} options={(Object.keys(nupGrids) as PerSide[]).map((id) => [id, words.perOption.replace(':count', number(Number(id)))])} />
                                <Choice label={words.flow} value={flow} onChange={setFlow} options={[['row', words.row], ['column', words.column]]} />
                                <Tick label={words.border} checked={border} onChange={setBorder} />
                                <Tick label={words.numbers} checked={numbers} onChange={setNumbers} />
                            </>
                        )}
                        {task.problem && <Notice tone="error">{task.problem}</Notice>}
                        <Button variant="accent" className="w-full" disabled={!source || task.busy} onClick={() => void download()}>
                            <IconLabel icon="download">{task.busy ? shared.working : words.download}</IconLabel>
                        </Button>
                    </section>
                </div>
            </div>
        </ToolPage>
    );
}
