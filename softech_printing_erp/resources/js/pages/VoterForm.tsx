import { useForm } from '@inertiajs/react';
import type { FormEvent, InputHTMLAttributes } from 'react';
import { useDraftConfirmation } from '../layouts/chrome';
import { Card, Field, fieldControl } from '../layouts/ui';
import { LIMITS } from '../voterslip/model';
import { FormFooter, invalid, useVoter, VoterPage } from '../voterslip/ui';

type Voter = { id: number; serial: number | null; voter_no: string; name: string; father: string; mother: string; address: string; birth_date: string; area: string };
type Props = { list: { id: number; title: string }; voter: Voter | null; nextSerial: number | null; today: string; saveUrl: string; backUrl: string };
type Key = 'serial' | 'voter_no' | 'name' | 'birth_date' | 'father' | 'mother' | 'address' | 'area';

export default function VoterForm({ list, voter, nextSerial, today, saveUrl, backUrl }: Props) {
    const { copy } = useVoter();
    const words = copy.voter;
    const form = useForm<Record<Key, string>>({
        serial: String((voter ? voter.serial : nextSerial) ?? ''), voter_no: voter?.voter_no ?? '', name: voter?.name ?? '', birth_date: voter?.birth_date ?? '',
        father: voter?.father ?? '', mother: voter?.mother ?? '', address: voter?.address ?? '', area: voter?.area ?? '',
    });
    useDraftConfirmation(form.isDirty && !form.processing, copy.common.discard);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        form.submit(voter ? 'put' : 'post', saveUrl);
    }

    const input = (key: Key, label: string, extra: InputHTMLAttributes<HTMLInputElement> = {}) => (
        <Field id={key} label={label} error={form.errors[key]}>
            <input id={key} className={fieldControl} autoComplete="off" value={form.data[key]} {...invalid(key, form.errors[key])}
                onChange={(event) => form.setData(key, event.currentTarget.value)} {...extra} />
        </Field>
    );

    return (
        <VoterPage title={voter ? words.editTitle : words.newTitle} subtitle={list.title} back={backUrl}>
            <form onSubmit={submit} className="space-y-4">
                <Card title={words.identity}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {input('serial', copy.fields.serial, { inputMode: 'numeric', maxLength: 6 })}
                        {input('name', copy.fields.name, { required: true, maxLength: LIMITS.name })}
                        {input('voter_no', copy.fields.voterNo, { required: true, inputMode: 'numeric', maxLength: 24 })}
                        {input('birth_date', copy.fields.birthDate, { type: 'date', min: '1900-01-01', max: today })}
                    </div>
                </Card>
                <Card title={words.family}>
                    <div className="grid gap-4 sm:grid-cols-2">
                        {input('father', copy.fields.father, { maxLength: LIMITS.father })}
                        {input('mother', copy.fields.mother, { maxLength: LIMITS.mother })}
                        {input('address', copy.fields.address, { maxLength: LIMITS.address })}
                        {input('area', copy.fields.area, { maxLength: LIMITS.area })}
                    </div>
                </Card>
                <FormFooter cancel={backUrl} saving={form.processing} />
            </form>
        </VoterPage>
    );
}
