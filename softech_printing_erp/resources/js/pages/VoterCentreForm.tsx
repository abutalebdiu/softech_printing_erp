import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { useDraftConfirmation } from '../layouts/chrome';
import { Card, Field, fieldControl } from '../layouts/ui';
import { FormFooter, invalid, useVoter, VoterPage } from '../voterslip/ui';

type Props = {
    centre: { id: number; name: string; address: string | null; note: string | null } | null;
    lists: { id: number; title: string; centreId: number | null }[]; saveUrl: string; backUrl: string;
};

export default function VoterCentreForm({ centre, lists, saveUrl, backUrl }: Props) {
    const { copy } = useVoter();
    const words = copy.centres;
    const form = useForm({
        name: centre?.name ?? '', address: centre?.address ?? '', note: centre?.note ?? '',
        lists: centre ? lists.filter((list) => list.centreId === centre.id).map((list) => list.id) : [],
    });
    useDraftConfirmation(form.isDirty && !form.processing, copy.common.discard);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(centre ? 'put' : 'post', saveUrl);
    }

    return (
        <VoterPage title={centre ? words.editTitle : words.add} back={backUrl}>
            <form onSubmit={submit} className="space-y-4">
                <Card title={words.info}>
                    <div className="space-y-4">
                        <Field id="name" label={copy.fields.name} error={form.errors.name}>
                            <input id="name" className={fieldControl} required maxLength={150} autoComplete="off" value={form.data.name} {...invalid('name', form.errors.name)}
                                onChange={(event) => form.setData('name', event.currentTarget.value)} />
                        </Field>
                        <Field id="address" label={words.address} error={form.errors.address}>
                            <input id="address" className={fieldControl} maxLength={200} autoComplete="off" value={form.data.address} {...invalid('address', form.errors.address)}
                                onChange={(event) => form.setData('address', event.currentTarget.value)} />
                        </Field>
                        <Field id="note" label={words.note} error={form.errors.note}>
                            <input id="note" className={fieldControl} maxLength={200} autoComplete="off" value={form.data.note} {...invalid('note', form.errors.note)}
                                onChange={(event) => form.setData('note', event.currentTarget.value)} />
                        </Field>
                    </div>
                </Card>
                <Card title={words.which}>
                    {lists.length === 0 ? <p className="text-muted">{words.noListsYet}</p> : (
                        <fieldset>
                            <legend className="mb-2 text-muted">{words.whichHint}</legend>
                            <div className="flex flex-wrap gap-2">
                                {lists.map((list) => (
                                    <label key={list.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-line bg-white px-4 font-semibold has-checked:border-blue-700 has-checked:bg-blue-50">
                                        <input type="checkbox" className="size-4" checked={form.data.lists.includes(list.id)} onChange={(event) =>
                                            form.setData('lists', event.currentTarget.checked ? [...form.data.lists, list.id] : form.data.lists.filter((id) => id !== list.id))} />
                                        {list.title}
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    )}
                </Card>
                <FormFooter cancel={backUrl} saving={form.processing} />
            </form>
        </VoterPage>
    );
}
