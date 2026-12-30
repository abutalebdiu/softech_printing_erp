import { useState, type ComponentProps } from 'react';
import Icon from '../shop/Icon';

const copy = {
    bn: { show: 'পাসওয়ার্ড দেখান' },
    en: { show: 'Show password' },
};

/** A password field with a button that shows what was typed, so a mistake can be seen before it is sent. */
export default function PasswordInput({ locale, className = '', ...props }: Omit<ComponentProps<'input'>, 'type'> & { locale: 'bn' | 'en' }) {
    const [visible, setVisible] = useState(false);
    const label = copy[locale].show;

    return (
        <div className="relative">
            <input {...props} type={visible ? 'text' : 'password'} className={className + ' pr-12'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            <button type="button" aria-label={label} title={label} aria-pressed={visible} aria-controls={props.id} onClick={() => setVisible((shown) => !shown)}
                className="absolute top-1 right-0 bottom-0 inline-flex w-12 cursor-pointer items-center justify-center rounded-control text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-blue-700">
                <Icon name={visible ? 'eyeOff' : 'eye'} className="size-5" />
            </button>
        </div>
    );
}
