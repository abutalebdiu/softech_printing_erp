@props(['plan', 'full' => false, 'heading' => 'h2'])
{{-- One plan as a slip: the price on the stub, the limits under the perforation. `full` adds storage and the modules. --}}
<div {{ $attributes->class(['flex h-full flex-col rounded-card border border-line bg-white text-ink shadow-lift']) }}>
    <div class="p-5">
        <{{ $heading }} class="text-2xl font-bold break-words">{{ $plan['name'] }}</{{ $heading }}>
        <p class="mt-2"><span class="font-heading text-4xl font-bold">{{ $plan['free'] ? __('site.pricing.free') : '৳'.$plan['price'] }}</span> <span class="text-muted">/ {{ __('site.pricing.term', ['days' => $plan['term_days']]) }}</span></p>
        @if ($plan['trial_days'] && ! $plan['free'])
            <p class="mt-3"><span class="inline-block rounded-md border-2 border-current bg-success-tint px-2.5 py-0.5 text-sm font-bold text-success">{{ __('site.pricing.trial', ['days' => $plan['trial_days']]) }}</span></p>
        @endif
    </div>
    <div class="flex flex-1 flex-col border-t-2 border-dashed border-line p-5">
        <dl class="divide-y divide-line">
            <div class="flex justify-between gap-4 py-1.5"><dt class="text-muted">{{ __('site.pricing.branches') }}</dt><dd class="font-bold">{{ $plan['branches'] }}</dd></div>
            <div class="flex justify-between gap-4 py-1.5"><dt class="text-muted">{{ __('site.pricing.staff') }}</dt><dd class="font-bold">{{ $plan['staff'] }}</dd></div>
            @if ($full && $plan['storage'] !== null)
                <div class="flex justify-between gap-4 py-1.5"><dt class="text-muted">{{ __('site.pricing.storage') }}</dt><dd class="font-bold">{{ $plan['storage'] }}</dd></div>
            @endif
        </dl>
        @if ($full && $plan['modules'] !== [])
            <p class="mt-4 font-bold">{{ __('site.pricing.includes') }}</p>
            <ul class="mt-2 space-y-1">
                @foreach ($plan['modules'] as $module)
                    <li class="flex gap-2"><x-site.icon name="check" class="mt-1 size-4 shrink-0 text-success" /><span>{{ $module }}</span></li>
                @endforeach
            </ul>
        @endif
        <div class="mt-auto pt-5">
            @auth
                <x-site.button :href="route('dashboard')" class="w-full" icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
            @else
                <x-site.button :href="route('register', ['plan' => $plan['code']])" class="w-full" icon="userPlus">{{ __('site.pricing.start') }}</x-site.button>
            @endauth
        </div>
    </div>
</div>
