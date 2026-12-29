import { Field, fieldControl } from '../layouts/ui';
import type { EcDetails } from './ecList';
import { useVoter } from './ui';

const KEYS: (keyof EcDetails)[] = ['gender', 'district', 'upazila', 'union', 'ward', 'area', 'area_no', 'post_office', 'post_code', 'published'];

/** What the cover of a list says, filled from the file and open to correction. */
export default function DetailsFields({ details, onChange }: { details: Record<string, string>; onChange: (key: keyof EcDetails, value: string) => void }) {
    const { copy } = useVoter();

    return (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {KEYS.map((key) => (
                <Field key={key} id={'details-' + key} label={copy.details[key]}>
                    <input id={'details-' + key} className={fieldControl} type={key === 'published' ? 'date' : 'text'} maxLength={100} value={details[key] ?? ''}
                        onChange={(event) => onChange(key, event.currentTarget.value)} />
                </Field>
            ))}
        </div>
    );
}
