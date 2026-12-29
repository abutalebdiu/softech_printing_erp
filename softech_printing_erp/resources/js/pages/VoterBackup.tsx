import { router, useHttp } from '@inertiajs/react';
import { useRef, useState, type FormEvent } from 'react';
import FilePicker from '../layouts/FilePicker';
import { Button, Card, Field, fieldControl, IconLabel, Notice } from '../layouts/ui';
import { downloadPhoto } from '../photo/exports';
import { LIMITS } from '../voterslip/model';
import { useVoter, VoterPage, type Gate } from '../voterslip/ui';
import { BackupError, lockBackup, unlockBackup } from '../voterslip/vault';

type Counts = { lists: number; voters: number; centres: number; candidates: number };
type Added = Counts & { skipped: number };
type Props = { gate: Gate; counts: Counts; dataUrl: string; restoreUrl: string };

export default function VoterBackup({ gate, counts, dataUrl, restoreUrl }: Props) {
    const { copy, number } = useVoter();
    const words = copy.backup;
    const [passphrase, setPassphrase] = useState('');
    const [repeated, setRepeated] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [filePassphrase, setFilePassphrase] = useState('');
    const [busy, setBusy] = useState<'save' | 'restore' | null>(null);
    const [saved, setSaved] = useState<{ ok: boolean; text: string } | null>(null);
    const [restored, setRestored] = useState<{ ok: boolean; text: string; skipped?: number } | null>(null);
    const picker = useRef<HTMLInputElement>(null);
    const read = useHttp<Record<string, string>, object>({});
    // What an unlocked file holds is sent as it is; the server checks every row of it again.
    const send = useHttp<Record<string, string>, Added>({});

    const short = passphrase !== '' && passphrase.length < LIMITS.passphrase;
    const differ = repeated !== '' && repeated !== passphrase;
    const ready = passphrase.length >= LIMITS.passphrase && repeated === passphrase;
    const filled = (text: string, figures: Counts) => text.replace(':lists', number(figures.lists)).replace(':voters', number(figures.voters))
        .replace(':centres', number(figures.centres)).replace(':candidates', number(figures.candidates));

    async function save(event: FormEvent) {
        event.preventDefault();
        if (!ready || busy !== null) return;
        setBusy('save');
        setSaved(null);
        try {
            const data = await read.get(dataUrl);
            if (!data) throw new Error('refused');
            const bytes = await lockBackup(JSON.stringify(data), passphrase);
            const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
            downloadPhoto(new Blob([bytes as BlobPart], { type: 'application/octet-stream' }), `voter-backup-${day}.svbk`);
            setSaved({ ok: true, text: words.saved });
            setPassphrase('');
            setRepeated('');
        } catch {
            setSaved({ ok: false, text: copy.common.failed });
        }
        setBusy(null);
    }

    async function restore(event: FormEvent) {
        event.preventDefault();
        if (file === null || filePassphrase === '' || busy !== null) return;
        setBusy('restore');
        setRestored(null);
        try {
            const kept = JSON.parse(await unlockBackup(new Uint8Array(await file.arrayBuffer()), filePassphrase)) as object;
            send.transform(() => kept);
            let refused = '';
            const added = await send.post(restoreUrl, { onError: (errors) => { refused = Object.values(errors)[0] ?? ''; } });
            if (!added) {
                setRestored({ ok: false, text: refused || copy.common.failed });
            } else {
                setRestored({ ok: true, text: filled(words.restored, added), skipped: added.skipped });
                setFile(null);
                setFilePassphrase('');
                if (picker.current) picker.current.value = '';
                router.reload({ only: ['counts'] });
            }
        } catch (error) {
            setRestored({ ok: false, text: error instanceof BackupError ? (error.code === 'notBackup' ? words.notBackup : words.wrong) : copy.common.failed });
        }
        setBusy(null);
    }

    return (
        <VoterPage title={words.title} subtitle={filled(words.now, counts)} gate={gate}>
            <div className="grid items-start gap-4 lg:grid-cols-2">
                <Card title={words.saveTitle}>
                    <form className="space-y-4" onSubmit={save}>
                        <p className="text-muted">{words.saveHint}</p>
                        <Field id="passphrase" label={words.passphrase} error={short ? words.short : undefined}>
                            <input id="passphrase" type="password" autoComplete="new-password" className={fieldControl} value={passphrase} disabled={!gate.allowed}
                                onChange={(event) => setPassphrase(event.currentTarget.value)} />
                        </Field>
                        <Field id="passphrase-again" label={words.again} error={differ ? words.differ : undefined}>
                            <input id="passphrase-again" type="password" autoComplete="new-password" className={fieldControl} value={repeated} disabled={!gate.allowed}
                                onChange={(event) => setRepeated(event.currentTarget.value)} />
                        </Field>
                        <Notice tone="neutral">{words.lost}</Notice>
                        {saved && <Notice tone={saved.ok ? 'success' : 'error'}>{saved.text}</Notice>}
                        <Button type="submit" variant="accent" disabled={!gate.allowed || !ready || busy !== null}>
                            <IconLabel icon="download">{busy === 'save' ? words.working : words.save}</IconLabel>
                        </Button>
                    </form>
                </Card>

                <Card title={words.restoreTitle}>
                    <form className="space-y-4" onSubmit={restore}>
                        <p className="text-muted">{words.restoreHint}</p>
                        <div>
                            <label htmlFor="backup-file" className="block font-medium">{words.file}</label>
                            <FilePicker id="backup-file" inputRef={picker} names={file === null ? [] : [file.name]} accept=".svbk" disabled={!gate.allowed}
                                onChange={(event) => { setFile(event.currentTarget.files?.[0] ?? null); setRestored(null); }} />
                        </div>
                        <Field id="file-passphrase" label={words.filePass}>
                            <input id="file-passphrase" type="password" autoComplete="off" className={fieldControl} value={filePassphrase} disabled={!gate.allowed}
                                onChange={(event) => setFilePassphrase(event.currentTarget.value)} />
                        </Field>
                        {restored && <Notice tone={restored.ok ? 'success' : 'error'}>{restored.text}</Notice>}
                        {!!restored?.skipped && <Notice tone="neutral">{words.skipped.replace(':count', number(restored.skipped))}</Notice>}
                        <Button type="submit" variant="accent" disabled={!gate.allowed || file === null || filePassphrase === '' || busy !== null}>
                            <IconLabel icon="upload">{busy === 'restore' ? words.restoring : words.restore}</IconLabel>
                        </Button>
                    </form>
                </Card>
            </div>
        </VoterPage>
    );
}
