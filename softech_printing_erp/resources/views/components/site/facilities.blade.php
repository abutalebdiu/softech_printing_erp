@props(['groups'])
{{-- Everything a package adds, listed on one long slip: a perforation between the groups, the small print on the stub. --}}
<div {{ $attributes->class(['overflow-hidden rounded-card border border-line bg-white text-ink shadow-lift']) }}>
    <ul class="grid md:grid-cols-2 lg:grid-cols-3">
        @foreach ($groups as $group)
            <li class="-mt-0.5 border-t-2 border-dashed border-line p-5 md:p-6">
                <h3 class="flex items-center gap-3 text-xl font-bold">
                    <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-700"><x-site.icon :name="$group['icon']" /></span>
                    {{ __('site.facilities.groups.'.$group['key'].'.title') }}
                </h3>
                <ul class="mt-4 space-y-2">
                    @foreach ($group['items'] as $item)
                        <li class="flex gap-2.5"><x-site.icon name="check" class="mt-1 size-4 shrink-0 text-success" /><span>{{ __('site.facilities.groups.'.$group['key'].'.items.'.$item) }}</span></li>
                    @endforeach
                </ul>
            </li>
        @endforeach
    </ul>
    <p class="flex gap-2.5 border-t-2 border-dashed border-line bg-blue-50 px-5 py-4 font-bold md:px-6"><x-site.icon name="check" class="mt-1 size-4 shrink-0 text-success" /><span>{{ __('site.facilities.expiry_note') }}</span></p>
</div>
