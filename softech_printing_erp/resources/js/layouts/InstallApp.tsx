import { useState, type ReactNode } from 'react';
import Icon from '../shop/Icon';
import { useInstall } from './install';

/** A menu row that puts the site on the home screen like an app. Nothing is drawn where that cannot be done. */
export default function InstallApp({ label, iosHelp, className, wrapper }: { label: string; iosHelp: string; className: string; wrapper: (row: ReactNode) => ReactNode }) {
    const { way, install } = useInstall();
    const [help, setHelp] = useState(false);
    if (way === null) return null;

    return wrapper(
        <>
            <button type="button" className={className} aria-expanded={way === 'ios' ? help : undefined} onClick={() => (way === 'ios' ? setHelp(!help) : void install())}>
                <Icon name="download" className="size-5 shrink-0 text-blue-700" />{label}
            </button>
            {way === 'ios' && help && <p className="px-3 py-2 text-sm text-muted">{iosHelp}</p>}
        </>,
    );
}
