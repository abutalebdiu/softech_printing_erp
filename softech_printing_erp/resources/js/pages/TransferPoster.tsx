import { Link, usePage } from '@inertiajs/react';
import { type SharedProps } from '../layouts/AccountLayout';
import { PrintDocument } from '../layouts/InvoicePrint';
import PageTitle from '../layouts/PageTitle';
import ToolFrame from '../layouts/ToolFrame';
import { transferCopy } from '../layouts/TransferCopy';
import { transferButton, type TransferShop } from '../layouts/TransferLayout';
import { Button, IconLabel, Notice } from '../layouts/ui';
import useQrImage from '../layouts/useQrImage';

type Props = {
    shop: TransferShop; counterName: string; url: string; localOnly: boolean; studioUrl: string;
    maxMiB: number; maxFiles: number; keptHours: number;
};

/** The sheet itself, in both languages whatever the staff's language is, because anyone may be standing at the counter. */
function Sheet({ shop, counterName, image, maxMiB, maxFiles, keptHours }: Pick<Props, 'shop' | 'counterName' | 'maxMiB' | 'maxFiles' | 'keptHours'> & { image: string | null }) {
    const bn = transferCopy.bn;
    const en = transferCopy.en;
    const fill = (text: string, locale: 'bn-BD' | 'en-BD') => {
        const number = new Intl.NumberFormat(locale);
        return text.replace(':files', number.format(maxFiles)).replace(':mib', number.format(maxMiB)).replace(':hours', number.format(keptHours));
    };
    const steps = [[bn.posterScan, en.posterScan], [bn.posterFill, en.posterFill], [bn.posterSend, en.posterSend]];

    return (
        <div className="poster-page space-y-4 text-center text-black">
            <div>
                <p className="text-3xl font-bold break-words">{shop.name_bn}</p>
                {shop.name_en && <p className="text-xl break-words" lang="en">{shop.name_en}</p>}
                <p className="break-words">{shop.branch_bn}{shop.branch_en && <span lang="en"> · {shop.branch_en}</span>}</p>
            </div>
            <div className="border-y-2 border-black py-2">
                <p className="text-2xl font-bold">{bn.posterTitle}</p>
                <p className="text-xl font-bold" lang="en">{en.posterTitle}</p>
            </div>
            <p className="text-2xl font-bold break-words"><bdi>{counterName}</bdi></p>
            {image && <img src={image} alt={bn.counterQr} className="mx-auto h-auto w-full max-w-72 [image-rendering:pixelated] print:w-[95mm] print:max-w-none" />}
            <ol className="space-y-2 text-left">
                {steps.map(([first, second], index) => (
                    <li key={index} className="flex break-inside-avoid gap-3">
                        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-black font-bold">{index + 1}</span>
                        <span className="min-w-0">
                            <span className="block font-semibold">{first}</span>
                            <span className="block text-sm" lang="en">{second}</span>
                        </span>
                    </li>
                ))}
            </ol>
            <div className="border-t border-black pt-2 text-sm">
                <p>{fill(bn.posterLimits, 'bn-BD')} {fill(bn.posterKept, 'bn-BD')}</p>
                <p lang="en">{fill(en.posterLimits, 'en-BD')} {fill(en.posterKept, 'en-BD')}</p>
            </div>
        </div>
    );
}

export default function TransferPoster({ url, localOnly, studioUrl, ...sheet }: Props) {
    const { locale } = usePage<SharedProps>().props;
    const copy = transferCopy[locale];
    const image = useQrImage(url);

    return (
        <ToolFrame title={copy.posterPage} homeLabel={copy.back} width="max-w-3xl" className="space-y-4">
            <PageTitle>{copy.posterPage}</PageTitle>
            {localOnly && <Notice tone="error">{copy.counterLocal}</Notice>}
            <div className="flex flex-wrap gap-2">
                <Button disabled={image === null} onClick={() => window.print()}><IconLabel icon="printer">{copy.printPoster}</IconLabel></Button>
                <Link href={studioUrl} className={transferButton}><IconLabel icon="back">{copy.back}</IconLabel></Link>
            </div>
            <div className="rounded-card border border-line bg-white p-4 sm:p-8">
                <Sheet image={image} {...sheet} />
            </div>
            <PrintDocument>
                <Sheet image={image} {...sheet} />
            </PrintDocument>
        </ToolFrame>
    );
}
