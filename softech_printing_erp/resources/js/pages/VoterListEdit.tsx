import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import { useDraftConfirmation } from '../layouts/chrome';
import { Card, Field, fieldControl, Select } from '../layouts/ui';
import DetailsFields from '../voterslip/DetailsFields';
import { FormFooter, invalid, LinkButton, useVoter, VoterPage } from '../voterslip/ui';

type Props = {
    list: { id: number; title: string; note: string | null; centreId: number | null; details: Record<string, string> };
    centres: { id: number; name: string }[]; saveUrl: string; backUrl: string; newCentreUrl: string;
};

export default function VoterListEdit({ list, centres, saveUrl, backUrl, newCentreUrl }: Props) {
    const { copy } = useVoter();
    const form = useForm({ title: list.title, note: list.note ?? '', voter_centre_id: list.centreId === null ? '' : String(list.centreId), details: list.details });
    useDraftConfirmation(form.isDirty && !form.processing, copy.common.discard);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.put(saveUrl);
    }

    return (
        <VoterPage title={copy.list.editTitle} subtitle={list.title} back={backUrl}>
            <form onSubmit={submit} className="space-y-4">
                <Card>
                    <div className="space-y-4">
                        <Field id="title" label={copy.fields.title} error={form.errors.title}>
                            <input id="title" className={fieldControl} required maxLength={160} value={form.data.title} {...invalid('title', form.errors.title)}
                                onChange={(event) => form.setData('title', event.currentTarget.value)} />
                        </Field>
                        <Field id="note" label={copy.fields.note} error={form.errors.note}>
                            <textarea id="note" className={fieldControl + ' py-2'} rows={2} maxLength={500} value={form.data.note} {...invalid('note', form.errors.note)}
                                onChange={(event) => form.setData('note', event.currentTarget.value)} />
                        </Field>
                        <Field id="voter_centre_id" label={copy.fields.centre} error={form.errors.voter_centre_id}>
                            <Select id="voter_centre_id" value={form.data.voter_centre_id} {...invalid('voter_centre_id', form.errors.voter_centre_id)}
                                onChange={(event) => form.setData('voter_centre_id', event.currentTarget.value)}>
                                <option value="">{copy.lists.unchosen}</option>
                                {centres.map((centre) => <option key={centre.id} value={String(centre.id)}>{centre.name}</option>)}
                            </Select>
                        </Field>
                        <LinkButton href={newCentreUrl} icon="plus">{copy.newList.newCentre}</LinkButton>
                    </div>
                </Card>
                <Card title={copy.newList.fromFile}>
                    <DetailsFields details={form.data.details} onChange={(key, value) => form.setData('details', { ...form.data.details, [key]: value })} />
                </Card>
                <FormFooter cancel={backUrl} saving={form.processing} />
            </form>
        </VoterPage>
    );
}
