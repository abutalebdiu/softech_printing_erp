<!DOCTYPE html>
<html lang="{{ app()->getLocale() }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" href="{{ asset('favicon.ico') }}" sizes="any">
    <link rel="manifest" href="{{ asset('manifest.webmanifest') }}">
    <meta name="theme-color" content="#0f6e56">
    <link rel="apple-touch-icon" href="{{ asset('apple-touch-icon.png') }}">
    <meta name="service-worker" content="{{ asset('sw.js') }}">
    @isset($meta)
        <title>{{ $meta['title'] }}</title>
        <meta name="description" content="{{ $meta['description'] }}">
        <link rel="canonical" href="{{ $meta['canonical'] }}">
        <meta property="og:type" content="website">
        <meta property="og:site_name" content="{{ __('site.brand') }}">
        <meta property="og:title" content="{{ $meta['title'] }}">
        <meta property="og:description" content="{{ $meta['description'] }}">
        <meta property="og:url" content="{{ $meta['canonical'] }}">
        <meta property="og:locale" content="{{ $meta['locale'] === 'bn' ? 'bn_BD' : 'en_US' }}">
        <meta name="twitter:card" content="summary">
        <script type="application/ld+json">{!! json_encode($meta['schema'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_THROW_ON_ERROR) !!}</script>
    @endisset
    @viteReactRefresh
    @vite(['resources/css/app.css', 'resources/js/app.tsx'])
    @inertiaHead
</head>
<body class="bg-slate-50 text-slate-950 antialiased">
    @inertia
    @isset($meta)
        <noscript>
            <h1>{{ $meta['name'] }}</h1>
            <p>{{ $meta['description'] }}</p>
            <p>{{ __('site.tools.needs_script') }}</p>
            <nav aria-label="{{ __('site.nav.tools') }}">
                <a href="{{ route('site.home', $meta['locale']) }}">{{ __('site.brand') }}</a>
                @foreach (\App\PublicSite::tools() as $tool)
                    <a href="{{ route($tool['route']) }}">{{ __('site.tools.'.$tool['key'].'.name') }}</a>
                @endforeach
                <a href="{{ route('site.pricing', $meta['locale']) }}">{{ __('site.nav.pricing') }}</a>
                <a href="{{ route('site.help', $meta['locale']) }}">{{ __('site.nav.help') }}</a>
            </nav>
        </noscript>
    @endisset
</body>
</html>
