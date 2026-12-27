import { usePage } from '@inertiajs/react';
import type { SharedProps } from './chrome';

const stepCopy = {
    bn: { label: 'কাজের ধাপ', names: ['ফাইল দিন', 'ঠিক করুন', 'ছাপুন বা নামান'] },
    en: { label: 'Steps', names: ['Choose a file', 'Adjust', 'Print or download'] },
};

/**
 * The three steps every everyday tool follows (UX-06), with the one the person is at. The page shows all its controls
 * at once; this only says where to look next: the file first, then the settings and the result.
 */
export default function ToolSteps({ chosen }: { chosen: boolean }) {
    const { locale } = usePage<SharedProps>().props;
    const copy = stepCopy[locale];
    const current = chosen ? 1 : 0;
    const number = new Intl.NumberFormat(locale === 'bn' ? 'bn-BD' : 'en-BD');

    return (
        <ol aria-label={copy.label} className="mt-3 grid grid-cols-3 gap-2 sm:flex print:hidden">
            {copy.names.map((name, index) => (
                <li key={name} aria-current={index === current ? 'step' : undefined}
                    className={'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-center text-sm font-medium sm:flex-row sm:gap-2 sm:rounded-full sm:px-3 sm:py-1 ' + (index === current ? 'border-blue-700 bg-blue-50 text-blue-900' : 'border-slate-300 bg-white text-slate-700')}>
                    <span className={'inline-flex size-6 shrink-0 items-center justify-center rounded-full font-semibold ' + (index === current ? 'bg-blue-700 text-white' : 'bg-slate-100')}>{number.format(index + 1)}</span>
                    {name}
                </li>
            ))}
        </ol>
    );
}
