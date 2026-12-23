<div class="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
    @foreach ($faq as $item)
        <details class="group px-5 py-2">
            <summary class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-2 font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 [&::-webkit-details-marker]:hidden">
                {{ $item['q'] }}
                <x-site.icon name="chevron" class="shrink-0 text-blue-800 transition group-open:rotate-180" />
            </summary>
            <p class="pb-3 text-slate-700">{{ $item['a'] }}</p>
        </details>
    @endforeach
</div>
