<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveSitePageRequest;
use App\PublicSite;
use App\SitePages;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** The platform team's editor for public pages. Only plan managers reach it, after the second factor. */
class PlatformPageController extends Controller
{
    public function index(): Response
    {
        $pages = SitePages::platform()->orderByDesc('updated_at')->orderByDesc('id')->paginate(20, ['id', 'slug', 'title_bn', 'title_en', 'state', 'published_at', 'updated_at']);

        return Inertia::render('PlatformPages', [
            'pages' => $pages->through(fn (object $page): array => [
                ...(array) $page,
                'editUrl' => route('admin.pages.edit', $page->id),
                'viewUrl' => $page->state === 'published' ? route('site.page', ['bn', $page->slug]) : null,
            ]),
            'createUrl' => route('admin.pages.create'),
            'remaining' => max(0, SitePages::PAGE_LIMIT - SitePages::platform()->count()),
        ]);
    }

    public function form(Request $request): Response
    {
        $id = $request->route('page');
        $page = $id === null ? null : SitePages::platform()->where('id', $id)->first();
        abort_if($id !== null && $page === null, 404);
        $seo = $page === null ? [] : (json_decode((string) $page->seo, true) ?: []);

        $suggested = $page === null && is_string($request->query('slug')) && preg_match(SitePages::SLUG_PATTERN, $request->query('slug')) === 1
            ? $request->query('slug') : '';

        return Inertia::render('PlatformPageForm', [
            'suggestedSlug' => $suggested,
            'page' => $page === null ? null : [
                'slug' => $page->slug, 'title_bn' => $page->title_bn, 'title_en' => $page->title_en, 'body_bn' => $page->body_bn, 'body_en' => $page->body_en,
                'description_bn' => $seo['description_bn'] ?? null, 'description_en' => $seo['description_en'] ?? null, 'published' => $page->state === 'published',
                'viewUrl' => $page->state === 'published' ? route('site.page', ['bn', $page->slug]) : null,
            ],
            'saveUrl' => $page === null ? route('admin.pages.store') : route('admin.pages.update', $page->id),
            'indexUrl' => route('admin.pages.index'),
            'addressBase' => rtrim(PublicSite::url('bn'), '/').'/page/',
        ]);
    }

    public function save(SaveSitePageRequest $request): RedirectResponse
    {
        $id = $request->route('page');
        $id = SitePages::save($request, $id === null ? null : (int) $id, $request->validated() + ['slug' => null]);

        return to_route('admin.pages.edit', $id)->with('status', __('cms.saved'));
    }
}
