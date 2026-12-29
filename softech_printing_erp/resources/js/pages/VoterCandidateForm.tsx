import { useForm } from '@inertiajs/react';
import { useMemo, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { useDraftConfirmation } from '../layouts/chrome';
import FilePicker from '../layouts/FilePicker';
import { Button, Card, chipLink, Field, fieldControl, IconLabel, Notice } from '../layouts/ui';
import {
    candidateDefaults, DESIGN_IDS, PICTURES, previewVoter, ROLES, toDrawing,
    type CandidatePictures, type DesignId, type PictureKind, type Role, type SavedCandidate,
} from '../voterslip/candidate';
import { prepareUpload } from '../voterslip/candidateDraw';
import { FormFooter, invalid, SlipPreview, usePictures, useVoter, VoterPage } from '../voterslip/ui';

type Props = { candidate: SavedCandidate | null; picturesUrl: string | null; rolesWithoutWard: Role[]; saveUrl: string; backUrl: string };
type Words = 'name' | 'union_name' | 'ward' | 'symbol_name' | 'phone' | 'address' | 'heading' | 'call_line' | 'vote_date' | 'note';

const NO_PICTURES: CandidatePictures = { photo: '', symbol: '', poster: '' };

export default function VoterCandidateForm({ candidate, picturesUrl, rolesWithoutWard, saveUrl, backUrl }: Props) {
    const { locale, copy } = useVoter();
    const words = copy.candidates;
    const form = useForm<Record<Words, string> & { role: Role }>({
        role: candidate?.role ?? 'member', name: candidate?.name ?? '', union_name: candidate?.union_name ?? '', ward: candidate?.ward ?? '', symbol_name: candidate?.symbol_name ?? '',
        phone: candidate?.phone ?? '', address: candidate?.address ?? '', heading: candidate?.heading ?? '', call_line: candidate?.call_line ?? '', vote_date: candidate?.vote_date ?? '',
        note: candidate?.note ?? '',
    });
    // Only a picture that was chosen or removed here is sent; the others stay as they are on the server.
    const [changed, setChanged] = useState<Partial<CandidatePictures>>({});
    const [badPicture, setBadPicture] = useState<PictureKind | null>(null);
    const [design, setDesign] = useState<DesignId>('tall');
    const saved = usePictures(picturesUrl);
    const pictures = useMemo(() => ({ ...NO_PICTURES, ...saved, ...changed }), [saved, changed]);
    const data = form.data;
    const drawing = useMemo(() => toDrawing({ ...data, id: 0, has_photo: false, has_symbol: false, has_poster: false }, pictures, design, locale), [data, pictures, design, locale]);
    const withWard = !rolesWithoutWard.includes(data.role);
    useDraftConfirmation((form.isDirty || Object.keys(changed).length > 0) && !form.processing, copy.common.discard);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.transform((typed) => ({ ...typed, ...changed }));
        form.submit(candidate ? 'put' : 'post', saveUrl);
    }

    async function choose(kind: PictureKind, file: File | undefined) {
        if (!file) return;
        setBadPicture(null);
        try {
            const url = await prepareUpload(file, kind);
            setChanged((all) => ({ ...all, [kind]: url }));
        } catch {
            setBadPicture(kind);
        }
    }

    const input = (key: Words, label: string, extra: InputHTMLAttributes<HTMLInputElement> = {}, hint?: string) => (
        <Field id={key} label={label} hint={hint} error={form.errors[key]}>
            <input id={key} className={fieldControl} autoComplete="off" value={data[key]} {...invalid(key, form.errors[key])}
                onChange={(event) => form.setData(key, event.currentTarget.value)} {...extra} />
        </Field>
    );
    const pictureNames: Record<PictureKind, string> = { photo: words.photo, symbol: words.symbolPicture, poster: words.poster };
    const errors = form.errors as Partial<Record<string, string>>;

    return (
        <VoterPage title={candidate ? words.editTitle : words.newTitle} back={backUrl}>
            <form onSubmit={submit} className="space-y-4">
                <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
                    <div className="space-y-4">
                        <Card title={words.step1}>
                            <div className="space-y-4">
                                <fieldset>
                                    <legend className="mb-1 font-medium">{words.role}</legend>
                                    <div className="flex flex-wrap gap-2">
                                        {ROLES.map((role, index) => (
                                            <label key={role} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-line bg-white px-4 font-semibold has-checked:border-blue-700 has-checked:bg-blue-50">
                                                <input type="radio" name="role" className="size-4" checked={data.role === role} onChange={() => form.setData('role', role)} />
                                                {candidateDefaults[locale].roles[index]}
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                                <div className="grid gap-4 sm:grid-cols-2">
                                    {input('name', words.name, { required: true, maxLength: 60 })}
                                    {input('phone', words.phone, { maxLength: 20, inputMode: 'tel' })}
                                </div>
                                {input('address', words.address, { maxLength: 200 })}
                            </div>
                        </Card>
                        <Card title={words.step2}>
                            <div className="grid gap-4 sm:grid-cols-3">
                                {input('union_name', words.union, { maxLength: 60 })}
                                {withWard && input('ward', words.ward, { required: true, maxLength: 40 })}
                                {input('vote_date', words.voteDate, { type: 'date', min: '2000-01-01', max: '2100-12-31' })}
                            </div>
                        </Card>
                        <Card title={words.step3}>
                            <div className="space-y-4">
                                {input('symbol_name', words.symbolName, { maxLength: 30 })}
                                <p className="text-sm text-muted">{words.pictureHint}</p>
                                <div className="grid gap-4 sm:grid-cols-3">
                                    {PICTURES.map((kind) => (
                                        <div key={kind} className="space-y-2">
                                            <label htmlFor={'picture-' + kind} className="block font-medium">{pictureNames[kind]}</label>
                                            {pictures[kind] !== '' && <img src={pictures[kind]} alt={pictureNames[kind]} className="h-28 w-full rounded-control border border-line bg-white object-contain p-1" />}
                                            <FilePicker id={'picture-' + kind} names={null} accept="image/jpeg,image/png,image/webp" onChange={(event) => {
                                                const file = event.currentTarget.files?.[0];
                                                event.currentTarget.value = '';
                                                void choose(kind, file);
                                            }} />
                                            {pictures[kind] !== '' && <Button variant="secondary" onClick={() => setChanged((all) => ({ ...all, [kind]: '' }))}><IconLabel icon="trash">{words.removePicture}</IconLabel></Button>}
                                            {badPicture === kind && <Notice tone="error">{words.badPicture}</Notice>}
                                            {errors[kind] && <Notice tone="error">{errors[kind]}</Notice>}
                                        </div>
                                    ))}
                                </div>
                                {picturesUrl !== null && saved === null && <p role="status" className="text-sm text-muted">{words.loading}</p>}
                            </div>
                        </Card>
                        <Card title={words.step4}>
                            <div className="space-y-4">
                                {input('heading', words.heading, { maxLength: 80 }, words.headingHint.replace(':heading', candidateDefaults[locale].heading))}
                                {input('call_line', words.call, { maxLength: 70 }, words.callHint)}
                                <Field id="note" label={words.note} error={form.errors.note}>
                                    <textarea id="note" className={fieldControl + ' py-2'} rows={2} maxLength={500} value={data.note} {...invalid('note', form.errors.note)}
                                        onChange={(event) => form.setData('note', event.currentTarget.value)} />
                                </Field>
                            </div>
                        </Card>
                    </div>
                    <div>
                        <Card title={words.preview} className="xl:sticky xl:top-20">
                            <div className="space-y-3">
                                <div className="flex flex-wrap gap-2" role="group" aria-label={words.previewFor}>
                                    {DESIGN_IDS.map((id) => (
                                        <button key={id} type="button" className={chipLink} aria-current={design === id ? 'true' : undefined} onClick={() => setDesign(id)}><IconLabel icon={design === id ? 'check' : 'image'}>{copy.make.designs[id]}</IconLabel></button>
                                    ))}
                                </div>
                                <SlipPreview lang={locale} size={design === 'compact' ? 6 : 4} candidate={drawing} voter={previewVoter(locale)} date={data.vote_date} label={words.preview} />
                            </div>
                        </Card>
                    </div>
                </div>
                <FormFooter cancel={backUrl} saving={form.processing} />
            </form>
        </VoterPage>
    );
}
