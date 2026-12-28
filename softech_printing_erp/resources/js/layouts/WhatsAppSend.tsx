import { textLink } from './AccountLayout';
import { IconLabel } from './ui';

const whatsAppCopy = {
    bn: { send: 'WhatsApp-এ পাঠান' },
    en: { send: 'Send on WhatsApp' },
};

/** Opens WhatsApp with the message written. Nothing is sent until the person presses send there. */
export default function WhatsAppSend({ url, locale }: { url: string; locale: 'bn' | 'en' }) {
    return (
        <a href={url} target="_blank" rel="noopener noreferrer" className={textLink + ' print:hidden'}>
            <IconLabel icon="send">{whatsAppCopy[locale].send}</IconLabel>
        </a>
    );
}
