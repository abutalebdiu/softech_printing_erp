@extends('site.layout')

@section('content')
    <x-site.page-head :title="__('site.pricing.title')" :lead="__('site.pricing.lead')" class="pb-20 lg:pb-24" />

    <section class="flow-root bg-carbon pb-16 lg:pb-24" aria-label="{{ __('site.pricing.title') }}">
        {{-- The slips are pulled up over the navy band. --}}
        <div class="mx-auto -mt-12 max-w-6xl px-4 sm:px-6">
            @if ($plans === [])
                <div class="max-w-2xl rounded-card border border-line bg-white p-6 text-ink shadow-lift">
                    <h2 class="text-2xl font-bold">{{ __('site.pricing.empty_title') }}</h2>
                    <p class="mt-2 text-muted">{{ __('site.pricing.empty_text') }}</p>
                    <div class="mt-5">
                        <x-site.button :href="route('site.home', $locale).'#tools'" variant="accent">{{ __('site.home.cta_tools') }}</x-site.button>
                    </div>
                </div>
            @else
                <ul class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                    @foreach ($plans as $plan)
                        <li><x-site.plan-slip :plan="$plan" full /></li>
                    @endforeach
                </ul>
            @endif
        </div>
    </section>
@endsection
