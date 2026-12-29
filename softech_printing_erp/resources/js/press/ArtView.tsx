/* A preview of the customer's file in a box, covering or contained, turned a quarter when it must lie the other way. */
export default function ArtView({ src, box, turned = false, fit = 'cover' }: { src: string | undefined; box: { width: number; height: number }; turned?: boolean; fit?: 'cover' | 'contain' }) {
    if (!src) return <span aria-hidden="true" className="block size-full bg-slate-100" />;

    return (
        <span className="relative block size-full overflow-hidden">
            <img src={src} alt="" className={'absolute top-1/2 left-1/2 max-w-none ' + (fit === 'cover' ? 'object-cover' : 'object-contain')}
                style={{
                    width: turned ? `${box.height / box.width * 100}%` : '100%', height: turned ? `${box.width / box.height * 100}%` : '100%',
                    transform: 'translate(-50%, -50%)' + (turned ? ' rotate(90deg)' : ''),
                }} />
        </span>
    );
}
