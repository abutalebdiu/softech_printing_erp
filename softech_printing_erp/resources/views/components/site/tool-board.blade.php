@props(['tools'])
{{-- Every free tool as one row each, the whole row being the link. --}}
<ul {{ $attributes->class(['grid gap-x-12 md:grid-cols-2']) }}>
    @foreach ($tools as $tool)
        <li class="border-b-2 border-dashed border-line">
            <a href="{{ route($tool['route']) }}" class="group flex min-h-20 items-center gap-4 py-3">
                <span class="grid size-11 shrink-0 place-items-center rounded-control border border-line bg-white text-blue-700"><x-site.icon :name="$tool['icon']" class="size-6" /></span>
                <div class="min-w-0">
                    <h3 class="font-sans text-lg font-bold text-ink group-hover:text-blue-700 group-hover:underline group-hover:underline-offset-4">{{ __('site.tools.'.$tool['key'].'.name') }}</h3>
                    <p class="text-muted">{{ __('site.tools.'.$tool['key'].'.text') }}</p>
                </div>
            </a>
        </li>
    @endforeach
</ul>
