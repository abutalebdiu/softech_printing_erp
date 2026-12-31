@php
    $other = $locale === 'bn' ? 'en' : 'bn';
    $returnTo = parse_url($meta['alternates'][$other], PHP_URL_PATH);
    $home = route('site.home', $locale);
    $links = [
        ['label' => __('site.nav.services'), 'href' => $home.'#services', 'icon' => 'printer'],
        ['label' => __('site.nav.tools'), 'href' => $home.'#tools', 'icon' => 'grid'],
        ['label' => __('site.nav.pricing'), 'href' => route('site.pricing', $locale), 'icon' => 'tag'],
        ['label' => __('site.nav.help'), 'href' => route('site.help', $locale), 'icon' => 'help'],
        ['label' => __('site.nav.contact'), 'href' => $home.'#contact', 'icon' => 'phone'],
    ];
    $navLink = 'inline-flex min-h-11 items-center gap-2 rounded-lg px-2.5 font-medium whitespace-nowrap hover:bg-white/10';
    $menuLink = 'flex min-h-11 items-center gap-2 rounded-lg px-3 font-medium hover:bg-blue-50';
    $headerButton = 'inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-control border border-white/50 px-3 font-medium hover:bg-white/10';
    $footerLink = 'inline-flex min-h-11 min-w-11 items-center gap-2 hover:text-white hover:underline';
@endphp
<!DOCTYPE html>
<html lang="{{ $locale }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" href="{{ asset('favicon.ico') }}" sizes="any">
    <link rel="manifest" href="{{ asset('manifest.webmanifest') }}">
    <meta name="theme-color" content="#0f6e56">
    <link rel="apple-touch-icon" href="{{ asset('apple-touch-icon.png') }}">
    <title>{{ $meta['title'] }}</title>
    <meta name="description" content="{{ $meta['description'] }}">
    <link rel="canonical" href="{{ $meta['canonical'] }}">
    @foreach ($meta['alternates'] as $language => $href)
        <link rel="alternate" hreflang="{{ $language }}" href="{{ $href }}">
    @endforeach
    <link rel="alternate" hreflang="x-default" href="{{ $meta['alternates']['bn'] }}">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="{{ __('site.brand') }}">
    <meta property="og:title" content="{{ $meta['title'] }}">
    <meta property="og:description" content="{{ $meta['description'] }}">
    <meta property="og:url" content="{{ $meta['canonical'] }}">
    <meta property="og:locale" content="{{ $locale === 'bn' ? 'bn_BD' : 'en_US' }}">
    <meta property="og:locale:alternate" content="{{ $locale === 'bn' ? 'en_US' : 'bn_BD' }}">
    <meta name="twitter:card" content="summary">
    @foreach ($meta['schemas'] as $schema)
        <script type="application/ld+json">{!! json_encode($schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_THROW_ON_ERROR) !!}</script>
    @endforeach
    @if (file_exists(public_path('build/manifest.json')) || file_exists(public_path('hot')))
        @vite(['resources/css/app.css', 'resources/js/site.ts'])
    @endif
</head>
<body class="site bg-white text-ink antialiased">
    <a href="#main" class="sr-only rounded-lg bg-white px-4 py-3 font-semibold text-blue-900 focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50">{{ __('site.nav.skip') }}</a>

    <header class="on-navy sticky top-0 z-30 bg-blue-700 text-white">
        <div class="mx-auto flex min-h-17 max-w-7xl items-center justify-between gap-2 px-4 py-2 sm:px-6">
            <a href="{{ $home }}" class="inline-flex min-h-11 min-w-0 items-center gap-2 font-heading text-lg leading-tight font-bold sm:text-xl sm:whitespace-nowrap">
                <x-site.brand-mark class="max-[399px]:hidden" />
                {{ __('site.brand') }}
            </a>
            <nav aria-label="{{ __('site.nav.label') }}" class="hidden items-center gap-1 xl:flex">
                @foreach ($links as $link)
                    <a href="{{ $link['href'] }}" class="{{ $navLink }}"><x-site.icon :name="$link['icon']" />{{ $link['label'] }}</a>
                @endforeach
            </nav>
            <div class="flex items-center gap-2">
                <form method="POST" action="{{ route('language') }}">
                    @csrf
                    @method('PUT')
                    <input type="hidden" name="locale" value="{{ $other }}">
                    <input type="hidden" name="return_to" value="{{ $returnTo }}">
                    <button type="submit" lang="{{ $other }}" class="{{ $headerButton }}"><x-site.icon name="globe" />{{ $other === 'en' ? 'English' : 'বাংলা' }}</button>
                </form>
                <div class="hidden items-center gap-2 whitespace-nowrap xl:flex">
                    @auth
                        <x-site.button :href="route('dashboard')" variant="accent" icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
                    @else
                        <a href="{{ route('login') }}" class="{{ $navLink }}"><x-site.icon name="login" />{{ __('site.nav.login') }}</a>
                        <x-site.button :href="route('register')" variant="accent" icon="userPlus">{{ __('site.nav.register') }}</x-site.button>
                    @endauth
                </div>
                <details class="group relative xl:hidden">
                    <summary class="list-none {{ $headerButton }} [&::-webkit-details-marker]:hidden">
                        <x-site.icon name="menu" class="group-open:hidden" />
                        <x-site.icon name="close" class="hidden group-open:block" />
                        {{ __('site.nav.menu') }}
                    </summary>
                    <div class="on-paper absolute top-full right-0 mt-2 w-64 rounded-card border border-line bg-white p-2 text-ink shadow-lift">
                        @foreach ($links as $link)
                            <a href="{{ $link['href'] }}" class="{{ $menuLink }}"><x-site.icon :name="$link['icon']" />{{ $link['label'] }}</a>
                        @endforeach
                        <div class="mt-2 grid gap-2 border-t-2 border-dashed border-line pt-3">
                            @auth
                                <x-site.button :href="route('dashboard')" variant="accent" icon="grid">{{ __('site.nav.dashboard') }}</x-site.button>
                            @else
                                <x-site.button :href="route('register')" variant="accent" icon="userPlus">{{ __('site.nav.register') }}</x-site.button>
                                <x-site.button :href="route('login')" variant="secondary" icon="login">{{ __('site.nav.login') }}</x-site.button>
                            @endauth
                        </div>
                    </div>
                </details>
            </div>
        </div>
    </header>

    <main id="main">
        @yield('content')
    </main>

    <footer class="on-navy bg-blue-900 text-blue-100">
        <div class="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-12">
            <div class="md:col-span-4">
                <p class="flex items-center gap-2 font-heading text-xl font-bold text-white"><x-site.brand-mark />{{ __('site.brand') }}</p>
                <p class="mt-3 max-w-sm">{{ __('site.footer.tagline') }}</p>
                <address class="mt-4 max-w-sm not-italic">{{ __('site.contact.address') }}</address>
                <ul class="mt-2">
                    @foreach (\App\PublicSite::contactLinks() as $link)
                        <li><a href="{{ $link['href'] }}" class="{{ $footerLink }} break-all"><x-site.icon :name="$link['icon']" class="size-4 shrink-0" />{{ $link['label'] }}</a></li>
                    @endforeach
                </ul>
                <ul class="mt-2 text-sm">
                    @foreach (trans('site.contact.hours') as $row)
                        <li>{{ $row['days'] }}: {{ $row['time'] }}</li>
                    @endforeach
                </ul>
            </div>
            <nav aria-label="{{ __('site.nav.tools') }}" class="md:col-span-5">
                <p class="font-bold text-white">{{ __('site.nav.tools') }}</p>
                <ul class="mt-2 grid grid-cols-2 gap-x-4">
                    @foreach (\App\PublicSite::tools() as $tool)
                        <li><a href="{{ route($tool['route']) }}" class="{{ $footerLink }}"><x-site.icon :name="$tool['icon']" class="size-4 shrink-0" />{{ __('site.tools.'.$tool['key'].'.name') }}</a></li>
                    @endforeach
                </ul>
            </nav>
            <nav aria-label="{{ __('site.footer.links') }}" class="md:col-span-3">
                <p class="font-bold text-white">{{ __('site.footer.links') }}</p>
                <ul class="mt-2">
                    <li><a href="{{ route('site.pricing', $locale) }}" class="{{ $footerLink }}"><x-site.icon name="tag" class="size-4 shrink-0" />{{ __('site.nav.pricing') }}</a></li>
                    <li><a href="{{ route('site.help', $locale) }}" class="{{ $footerLink }}"><x-site.icon name="help" class="size-4 shrink-0" />{{ __('site.nav.help') }}</a></li>
                    @foreach (\App\SitePages::footer($locale) as $footerPage)
                        <li><a href="{{ route('site.page', [$locale, $footerPage['slug']]) }}" class="{{ $footerLink }}"><x-site.icon name="file" class="size-4 shrink-0" />{{ $footerPage['title'] }}</a></li>
                    @endforeach
                    @guest
                        <li><a href="{{ route('login') }}" class="{{ $footerLink }}"><x-site.icon name="login" class="size-4 shrink-0" />{{ __('site.nav.login') }}</a></li>
                    @endguest
                </ul>
            </nav>
        </div>
        <div class="border-t border-white/15">
            <p class="mx-auto max-w-6xl px-4 py-4 pr-20 text-sm sm:px-6 sm:pr-20">{{ __('site.footer.copy', ['year' => \App\PublicSite::digits((string) now()->year, $locale), 'brand' => __('site.brand')]) }}</p>
        </div>
    </footer>

    @php($whatsApp = \App\PublicSite::whatsAppButton())
    @if ($whatsApp !== null)
        <x-site.whatsapp-button :href="$whatsApp['href']" :label="$whatsApp['label']" />
    @endif
</body>
</html>
