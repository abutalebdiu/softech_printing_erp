import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { matchPlaces, type Place } from './places';
import { fieldControl } from './ui';

/**
 * A choice from a long list of places that can be narrowed by typing, in Bangla or English. Typing alone chooses
 * nothing: a place must be picked from the list, so the value is always a real id.
 */
export default function PlaceSelect({ id, places, value, onChange, locale, placeholder, empty, required = false, disabled = false, error }: {
    id: string; places: Place[]; value: number | ''; onChange: (value: number | '') => void; locale: 'bn' | 'en';
    placeholder: string; empty: string; required?: boolean; disabled?: boolean; error?: string;
}) {
    const chosen = places.find((place) => place.id === value);
    const [typed, setTyped] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const input = useRef<HTMLInputElement>(null);
    const matches = matchPlaces(places, typed ?? '', locale);
    const listId = id + '-list';
    const shown = open && !disabled;

    // Words typed without picking a place are not a choice. Set after every draw: the form aids take a message away
    // as soon as the browser has shown it.
    useEffect(() => {
        input.current?.setCustomValidity(required && !disabled && !chosen ? placeholder : '');
    });

    useEffect(() => {
        if (shown) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
    }, [shown, active, listId]);

    function close() {
        setOpen(false);
        setTyped(null);
    }

    function pick(place: Place) {
        onChange(place.id);
        close();
    }

    function keyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) setOpen(true);
            else setActive(Math.max(0, Math.min(matches.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
        } else if (event.key === 'Enter' && shown) {
            event.preventDefault();
            if (matches[active]) pick(matches[active]);
        } else if (event.key === 'Escape' && shown) {
            event.preventDefault();
            close();
        }
    }

    return (
        <div className="relative">
            <input ref={input} id={id} type="text" role="combobox" autoComplete="off" disabled={disabled} className={'block ' + fieldControl}
                aria-expanded={shown} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={shown && matches[active] ? `${listId}-${active}` : undefined}
                required={required} aria-invalid={!!error} aria-describedby={error ? id + '-error' : undefined}
                placeholder={placeholder} value={typed ?? chosen?.[locale] ?? ''}
                onChange={(event) => { setTyped(event.target.value); setOpen(true); setActive(0); if (value !== '') onChange(''); }}
                onClick={() => setOpen(true)} onKeyDown={keyDown} onBlur={close} />
            {shown && (
                <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-control border border-field bg-white shadow-lg">
                    {matches.map((place, index) => (
                        // The pointer must not take focus from the input, or the list closes before the click lands.
                        <li key={place.id} id={`${listId}-${index}`} role="option" aria-selected={place.id === value}
                            onMouseDown={(event) => event.preventDefault()} onClick={() => pick(place)}
                            className={'flex min-h-11 cursor-pointer items-center px-3 ' + (index === active ? 'bg-blue-100' : 'hover:bg-blue-50')}>
                            {place[locale]}
                        </li>
                    ))}
                    {matches.length === 0 && <li role="presentation" className="px-3 py-2 text-muted">{empty}</li>}
                </ul>
            )}
        </div>
    );
}
