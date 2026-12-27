import { usePage } from '@inertiajs/react';
import Icon from '../shop/Icon';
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
        <ol aria-label={copy.label} className="mt-4 flex max-w-2xl items-start print:hidden">
            {copy.names.map((name, index) => {
                const done = index < current;
                const here = index === current;

                return (
                    <li key={name} aria-current={here ? 'step' : undefined} className="relative flex min-w-0 flex-1 flex-col items-center gap-1 px-1 text-center text-sm">
                        {index > 0 && <span aria-hidden="true" className={'absolute top-4 right-1/2 -left-1/2 h-1 ' + (index <= current ? 'bg-blue-700' : 'bg-line')} />}
                        <span className={'relative z-10 inline-flex size-9 shrink-0 items-center justify-center rounded-full border-2 font-bold '
                            + (here ? 'border-blue-700 bg-blue-700 text-white' : done ? 'border-blue-700 bg-white text-blue-800' : 'border-line bg-white text-muted')}>
                            {done ? <Icon name="check" /> : number.format(index + 1)}
                        </span>
                        <span className={here ? 'font-bold text-ink' : 'text-muted'}>{name}</span>
                    </li>
                );
            })}
        </ol>
    );
}
