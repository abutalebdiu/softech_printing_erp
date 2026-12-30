import { Link } from '@inertiajs/react';
import { textLink } from './chrome';
import { IconLabel } from './ui';

export type Instructions = { title: string; lang: string; blocks: { type: string; text: string }[] };

const copy = {
    bn: { title: 'টাকা কোথায় পাঠাবেন', none: 'পেমেন্টের তথ্য এখনো প্রকাশ করা হয়নি। টাকা পাঠানোর আগে সহায়তায় জিজ্ঞেস করুন।', support: 'সহায়তা' },
    en: { title: 'Where to send the money', none: 'The payment details are not published yet. Ask support before you send money.', support: 'Support' },
};

/** Where to send the money, as the platform's own "payment instructions" page says it. */
export default function PaymentInstructions({ instructions, locale, supportUrl }: { instructions: Instructions | null; locale: 'bn' | 'en'; supportUrl?: string | null }) {
    const labels = copy[locale];

    return (
        <section aria-labelledby="pay-heading" className="rounded-control border border-blue-200 bg-blue-50 p-4">
            <h2 id="pay-heading" className="font-bold text-blue-950">{instructions?.title ?? labels.title}</h2>
            {instructions ? (
                <div lang={instructions.lang} className="mt-2 space-y-2">
                    {instructions.blocks.map((block, index) => block.type === 'heading'
                        ? <h3 key={index} className="font-semibold">{block.text}</h3>
                        : <p key={index} className="whitespace-pre-line break-words">{block.text}</p>)}
                </div>
            ) : (
                <div className="mt-2">
                    <p>{labels.none}</p>
                    {supportUrl && <Link href={supportUrl} className={textLink}><IconLabel icon="help">{labels.support}</IconLabel></Link>}
                </div>
            )}
        </section>
    );
}
