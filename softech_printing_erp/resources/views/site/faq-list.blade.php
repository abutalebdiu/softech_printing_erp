<div class="on-paper divide-y-2 divide-dashed divide-line rounded-card border border-line bg-white text-ink">
    @foreach ($faq as $item)
        <details class="group px-5 py-2">
            <summary class="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-2 font-bold [&::-webkit-details-marker]:hidden">
                {{ $item['q'] }}
                <x-site.icon name="chevron" class="shrink-0 text-blue-700 transition group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <p class="max-w-[65ch] pb-3 text-muted">{{ $item['a'] }}</p>
        </details>
    @endforeach
</div>
