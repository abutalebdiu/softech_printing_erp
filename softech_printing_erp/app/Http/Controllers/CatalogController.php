<?php

namespace App\Http\Controllers;

use App\CatalogEntity;
use App\CatalogEntries;
use App\Http\Requests\SaveCatalogEntryRequest;
use App\InvoicePayments;
use App\ListQuery;
use App\Money;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class CatalogController extends Controller
{
    public function index(Request $request): Response
    {
        $workspace = $request->attributes->get('catalogWorkspace');
        $entity = $request->attributes->get('catalogEntity');
        $input = $request->query('q');
        $search = is_string($input) ? mb_substr(trim($input), 0, 120) : '';
        $state = $request->query('state');
        $state = in_array($state, ['active', 'inactive', 'archived'], true) ? $state : 'current';
        $query = $entity->query($workspace->tenant_id);
        match ($state) {
            'archived' => $query->whereNotNull('archived_at'),
            'active' => $query->whereNull('archived_at')->where('active', true),
            'inactive' => $query->whereNull('archived_at')->where('active', false),
            default => $query->whereNull('archived_at'),
        };
        if ($search !== '') {
            $pattern = '%'.strtr($search, ['!' => '!!', '%' => '!%', '_' => '!_']).'%';
            $query->where(fn (Builder $scope): Builder => $scope
                ->whereRaw("name_bn LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("name_en LIKE ? ESCAPE '!'", [$pattern])
                ->orWhereRaw("code LIKE ? ESCAPE '!'", [$pattern]));
        }
        $sorts = ['order' => 'asc', 'name' => 'asc'] + ($entity === CatalogEntity::Service ? ['price' => 'desc'] : []);
        $order = ListQuery::sort($request, $sorts, 'order');
        if ($order['sort'] === 'name') {
            $query->orderBy(app()->getLocale() === 'en' ? DB::raw('COALESCE(name_en, name_bn)') : 'name_bn', $order['dir']);
        } elseif ($order['sort'] === 'price') {
            $query->orderByRaw(InvoicePayments::minorUnits('base_price').' '.$order['dir']);
        } elseif ($entity === CatalogEntity::Category) {
            $query->orderBy('sort_order', $order['dir']);
        }

        $entries = $query->orderBy('id', $order['dir'])->paginate(25)
            ->appends(['state' => $state, ...ListQuery::carried($request, $search, $order)]);
        $categories = $entity === CatalogEntity::Service
            ? CatalogEntity::Category->query($workspace->tenant_id)->whereIn('id', $entries->getCollection()->pluck('category_id'))
                ->get(['id', 'name_bn', 'name_en'])->keyBy('id')
            : collect();

        $entries->through(fn (object $entry): array => [
            ...$this->entry($entity, $entry),
            'category' => $categories->get($entry->category_id ?? null),
            'editUrl' => $entity->url('edit', $workspace->slug, $entry->id),
            'archiveUrl' => $entity->url('archive', $workspace->slug, $entry->id),
            'restoreUrl' => $entity->url('restore', $workspace->slug, $entry->id),
        ]);

        return Inertia::render('CatalogIndex', [
            'entity' => $entity->value,
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'entries' => $entries,
            'query' => ['q' => $search, ...$order],
            'state' => $state,
            'categoryUrl' => CatalogEntity::Category->url('index', $workspace->slug),
            'serviceUrl' => CatalogEntity::Service->url('index', $workspace->slug),
            'createUrl' => $entity->url('create', $workspace->slug),
        ]);
    }

    public function form(Request $request): Response
    {
        $workspace = $request->attributes->get('catalogWorkspace');
        $entity = $request->attributes->get('catalogEntity');
        $id = $request->route('entry');
        $record = $id === null ? null : $entity->query($workspace->tenant_id)->whereNull('archived_at')->where('id', $id)->firstOrFail();
        $categories = $entity === CatalogEntity::Service
            ? CatalogEntity::Category->query($workspace->tenant_id)->whereNull('archived_at')->orderBy('sort_order')->orderBy('id')
                ->get(['id', 'name_bn', 'name_en', 'active'])->map(fn (object $category): array => [
                    'id' => $category->id, 'name_bn' => $category->name_bn, 'name_en' => $category->name_en, 'active' => (bool) $category->active,
                ])
            : [];

        return Inertia::render('CatalogForm', [
            'entity' => $entity->value,
            'shop' => ['name_bn' => $workspace->name_bn, 'name_en' => $workspace->name_en],
            'entry' => $record === null ? null : $this->entry($entity, $record),
            'categories' => $categories,
            'categoryCreateUrl' => CatalogEntity::Category->url('create', $workspace->slug),
            'actionUrl' => $record === null
                ? $entity->url('store', $workspace->slug).($request->boolean('first') ? '?first=1' : '')
                : $entity->url('update', $workspace->slug, $record->id),
            'indexUrl' => $entity->url('index', $workspace->slug),
        ]);
    }

    public function save(SaveCatalogEntryRequest $request): RedirectResponse
    {
        $entity = $request->attributes->get('catalogEntity');
        $id = $request->route('entry') === null ? null : (int) $request->route('entry');
        CatalogEntries::save($request, $entity, $id);

        // A new shop's first category, on the way to its first service: the service form is the next step.
        $workspace = $request->attributes->get('catalogWorkspace');
        if ($request->boolean('first') && $id === null && $entity === CatalogEntity::Category
            && ! CatalogEntity::Service->query($workspace->tenant_id)->exists()) {
            return redirect(CatalogEntity::Service->url('create', $request->route('shop')))->with('status', __('catalog.first_category_saved'));
        }

        return redirect($entity->url('index', $request->route('shop')))->with('status', __('catalog.saved'));
    }

    public function archive(Request $request): RedirectResponse
    {
        return $this->changeArchiveState($request, true);
    }

    public function restore(Request $request): RedirectResponse
    {
        return $this->changeArchiveState($request, false);
    }

    private function changeArchiveState(Request $request, bool $archive): RedirectResponse
    {
        $entity = $request->attributes->get('catalogEntity');
        CatalogEntries::archive($request, $entity, (int) $request->route('entry'), $archive);

        return back()->with('status', __($archive ? 'catalog.archived' : 'catalog.restored'));
    }

    /** @return array<string, string|int|bool|null> */
    private function entry(CatalogEntity $entity, object $entry): array
    {
        return [
            'id' => $entry->id,
            'code' => $entry->code,
            'name_bn' => $entry->name_bn,
            'name_en' => $entry->name_en,
            'active' => (bool) $entry->active,
            'archived' => $entry->archived_at !== null,
            ...($entity === CatalogEntity::Category ? ['sort_order' => $entry->sort_order] : [
                'category_id' => $entry->category_id,
                'unit' => $entry->unit,
                'base_price' => Money::decimal((string) $entry->base_price),
                'unit_cost' => $entry->unit_cost === null ? null : Money::decimal((string) $entry->unit_cost),
                'is_public' => (bool) $entry->is_public,
            ]),
        ];
    }
}
