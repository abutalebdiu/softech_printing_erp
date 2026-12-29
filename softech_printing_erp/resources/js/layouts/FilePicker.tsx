import { usePage } from '@inertiajs/react';
import { useRef, type ChangeEventHandler, type Ref } from 'react';
import type { SharedProps } from './chrome';
import { IconLabel } from './ui';

const pickerCopy = {
    bn: { one: 'ফাইল বাছুন', many: 'ফাইল বাছুন', none: 'কোনো ফাইল বাছা হয়নি', count: ':count টি ফাইল বাছা হয়েছে' },
    en: { one: 'Choose a file', many: 'Choose files', none: 'No file chosen', count: ':count files chosen' },
};

/**
 * A file field whose button and "nothing chosen" line are in the page's language (the browser's own file field is in
 * the browser's language). The real field is still there, hidden from the eye but not from the keyboard or a screen
 * reader, and keeps the label the page gave it. `names` are the files chosen so far, from the page's own state;
 * pass null to show no line at all, for a page that takes the files straight away.
 */
export default function FilePicker({ id, names, multiple = false, accept, required, disabled, describedBy, invalid, inputRef, onChange }: {
    id: string; names: string[] | null; multiple?: boolean; accept?: string; required?: boolean; disabled?: boolean;
    describedBy?: string; invalid?: boolean; inputRef?: Ref<HTMLInputElement>; onChange: ChangeEventHandler<HTMLInputElement>;
}) {
    const { locale } = usePage<SharedProps>().props;
    const copy = pickerCopy[locale];
    const own = useRef<HTMLInputElement | null>(null);
    const status = names === null ? null
        : names.length === 0 ? copy.none
            : names.length === 1 ? names[0]
                : copy.count.replace(':count', new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD').format(names.length));

    function attach(element: HTMLInputElement | null) {
        own.current = element;
        if (typeof inputRef === 'function') inputRef(element);
        else if (inputRef) (inputRef as { current: HTMLInputElement | null }).current = element;
    }

    return (
        <div className="flex flex-wrap items-center gap-3">
            <input ref={attach} id={id} type="file" className="peer sr-only" multiple={multiple} accept={accept} required={required} disabled={disabled}
                aria-describedby={describedBy} aria-invalid={invalid} onChange={onChange} />
            <span aria-hidden="true" onClick={() => !disabled && own.current?.click()}
                className="inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-blue-50 px-4 font-semibold text-blue-800 hover:bg-blue-100 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700 peer-disabled:cursor-not-allowed peer-disabled:opacity-60">
                <IconLabel icon="upload">{multiple ? copy.many : copy.one}</IconLabel>
            </span>
            {status !== null && <span role="status" className="min-w-0 text-sm text-slate-700 wrap-anywhere">{status}</span>}
        </div>
    );
}
