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
                        <x-site.button :href="route('site.home', $locale).'#tools'" variant="accent" icon="grid">{{ __('site.home.cta_tools') }}</x-site.button>
                    </div>
                </div>
            @else
                <ul class="grid gap-5 md:grid-cols-2 {{ count($plans) === 2 ? 'mx-auto max-w-3xl' : 'lg:grid-cols-3' }}">
                    @foreach ($plans as $plan)
                        <li><x-site.plan-slip :plan="$plan" full /></li>
                    @endforeach
                </ul>
            @endif
        </div>
    </section>

    <section id="facilities" class="scroll-mt-20 bg-white" aria-labelledby="facilities-title">
        <div class="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-20">
            <h2 id="facilities-title" class="text-3xl font-bold text-ink sm:text-4xl">{{ __('site.facilities.title') }}</h2>
            <p class="mt-2 text-lg text-muted">{{ __('site.facilities.lead') }}</p>
            <p class="mt-1 text-muted">{{ __('site.facilities.free_note') }}</p>
            <x-site.facilities :groups="$facilities" class="mt-8" />
            <div class="mt-10 max-w-3xl">
                <h2 class="text-2xl font-bold text-ink">{{ __('site.facilities.how_title') }}</h2>
                <p class="mt-2 text-lg text-muted">{{ __('site.facilities.how') }}</p>
                <div class="mt-5">
                    @auth
                        <x-site.button :href="route('dashboard')" variant="accent" big icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
                    @else
                        <x-site.button :href="route('register')" variant="accent" big icon="userPlus">{{ __('site.home.cta_start') }}</x-site.button>
                    @endauth
                </div>
            </div>
        </div>
    </section>
@endsection
