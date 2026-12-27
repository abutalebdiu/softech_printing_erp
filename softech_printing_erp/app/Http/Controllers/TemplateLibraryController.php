<?php

namespace App\Http\Controllers;

use App\Http\Requests\SaveTemplateRequest;
use App\ListQuery;
use App\TemplateLibrary;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class TemplateLibraryController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = $request->attributes->get('templateWorkspace');
        $archived = $request->boolean('archived');
        $category = max(0, $request->integer('category'));
        $canManage = TemplateLibrary::canManage($request->user(), $workspace->tenant_id);
        $term = ListQuery::term($request);
        $order = ListQuery::sort($request, ['added' => 'asc', 'title' => 'asc'], 'added');
        $query = array_filter(['archived' => $archived ? '1' : null, 'category' => $category > 0 ? $category : null]);
        $listing = TemplateLibrary::listing($workspace, $archived)->reorder()
            ->when($category > 0, fn ($builder) => $builder->where('templates.category_id', $category));
        ListQuery::contains($listing, $term, ['templates.title_bn', 'templates.title_en', 'templates.code']);
        if ($order['sort'] === 'title') {
            $listing->orderBy('templates.title_bn', $order['dir']);
        }
        $templates = $listing->orderBy('templates.id', $order['dir'])
            ->paginate(25)->appends($query + ListQuery::carried($request, $term, $order))->through(fn (object $row): array => [
                'id' => (int) $row->id, 'revision' => (int) $row->revision, 'code' => $row->code, 'type' => $row->type,
                'title_bn' => $row->title_bn, 'title_en' => $row->title_en, 'status' => $row->status,
                'category_bn' => $row->category_bn, 'category_en' => $row->category_en, 'locale' => $row->latest_locale,
                'latest_version' => (int) $row->latest_version, 'live_version' => $row->live_version === null ? null : (int) $row->live_version,
                'useUrl' => $row->status === 'published' ? route('templates.use', $row->id) : null,
                'editUrl' => $canManage && ! $archived ? route('templates.edit', $row->id) : null,
                'stateUrl' => $canManage ? route('templates.state', [$row->id, $archived ? 'restore' : 'archive']) : null,
            ]);

        return Inertia::render('Templates', [
            'shop' => $this->shop($workspace), 'archived' => $archived, 'category' => $category > 0 ? $category : null,
            'categories' => TemplateLibrary::categories($workspace->tenant_id), 'templates' => $templates, 'query' => ['q' => $term, ...$order],
            'currentUrl' => route('templates.index'), 'archiveUrl' => route('templates.index', ['archived' => '1']),
            'createUrl' => $canManage ? route('templates.create') : null, 'startersUrl' => $canManage ? route('templates.starters') : null,
        ]);
    }

    public function starters(Request $request): RedirectResponse
    {
        $workspace = $request->attributes->get('templateWorkspace');
        abort_unless(TemplateLibrary::canManage($request->user(), $workspace->tenant_id), 403);
        $added = TemplateLibrary::addStarters($workspace, $request->user());

        return to_route('templates.index')->with('status', $added > 0 ? __('templates.starters_added', ['count' => $added]) : __('templates.starters_present'));
    }

    public function form(Request $request, ?int $template = null): Response
    {
        $workspace = $request->attributes->get('templateWorkspace');
        abort_unless(TemplateLibrary::canManage($request->user(), $workspace->tenant_id), 403);
        $found = $template === null ? null : TemplateLibrary::editing($workspace, $template);
        abort_if($template !== null && $found === null, 404);
        TemplateLibrary::ensureCategories($workspace->tenant_id);

        return Inertia::render('TemplateForm', [
            'shop' => $this->shop($workspace), 'categories' => TemplateLibrary::categories($workspace->tenant_id),
            'template' => $found === null ? null : [
                'id' => (int) $found['template']->id, 'revision' => (int) $found['template']->revision, 'category_id' => (int) $found['template']->category_id,
                'type' => $found['template']->type, 'title_bn' => $found['template']->title_bn, 'title_en' => $found['template']->title_en,
                'locale' => $found['version']->locale, 'version' => (int) $found['version']->version, 'published' => $found['version']->published_at !== null,
                'fields' => TemplateLibrary::fields($found['version']), 'layout' => TemplateLibrary::layoutOf($found['version']),
            ],
            'types' => TemplateLibrary::TYPES, 'maxFields' => TemplateLibrary::MAX_FIELDS, 'maxBody' => TemplateLibrary::MAX_BODY,
            'indexUrl' => route('templates.index'), 'saveUrl' => $template === null ? route('templates.store') : route('templates.update', $template),
        ]);
    }

    public function save(SaveTemplateRequest $request, ?int $template = null): RedirectResponse
    {
        $input = $request->validated();
        $input['body'] = (string) ($input['body'] ?? '');
        $publish = (bool) ($input['publish'] ?? false);
        try {
            TemplateLibrary::save($request->attributes->get('templateWorkspace'), $request->user(), $template, $input, $publish);
        } catch (ValidationException $error) {
            $route = $template === null ? route('templates.create') : route('templates.edit', $template);

            return redirect($route)->withErrors($error->errors());
        }

        return to_route('templates.index')->with('status', __($publish ? 'templates.published' : 'templates.saved'));
    }

    public function state(Request $request, int $template, string $action): RedirectResponse
    {
        $workspace = $request->attributes->get('templateWorkspace');
        abort_unless(TemplateLibrary::canManage($request->user(), $workspace->tenant_id), 403);
        $revision = $request->validate(['revision' => ['required', 'integer', 'min:1']])['revision'];
        $archive = $action === 'archive';
        try {
            TemplateLibrary::setArchived($workspace, $request->user(), $template, $revision, $archive);
        } catch (ValidationException $error) {
            return to_route('templates.index', $archive ? [] : ['archived' => '1'])->withErrors($error->errors());
        }

        return to_route('templates.index', $archive ? ['archived' => '1'] : [])->with('status', __($archive ? 'templates.archived' : 'templates.restored'));
    }

    public function use(Request $request, int $template): Response
    {
        $workspace = $request->attributes->get('templateWorkspace');
        $found = TemplateLibrary::usable($workspace, $template);
        abort_if($found === null, 404);

        return Inertia::render('TemplateUse', [
            'shop' => $this->shop($workspace),
            'template' => [
                'id' => (int) $found['template']->id, 'title_bn' => $found['template']->title_bn, 'title_en' => $found['template']->title_en,
                'type' => $found['template']->type, 'locale' => $found['version']->locale, 'version' => (int) $found['version']->version,
            ],
            'fields' => TemplateLibrary::fields($found['version']), 'layout' => TemplateLibrary::layoutOf($found['version']),
            'indexUrl' => route('templates.index'),
        ]);
    }

    private function shop(object $workspace): array
    {
        return ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en, 'branch_bn' => $workspace->branch_bn, 'branch_en' => $workspace->branch_en];
    }
}
