<?php

namespace App;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * A shop's template library (M08). Templates belong to the whole shop, not to one branch. A published
 * version is never edited: changing a published template saves a new draft version, and the shop keeps
 * using the last published version until the new one is published.
 */
final class TemplateLibrary
{
    public const TYPES = ['application', 'letter', 'notice', 'letterhead', 'assignment_cover', 'admit_card', 'visiting_card', 'custom'];

    public const PAGES = ['a4', 'a5', 'card'];

    public const LOCALES = ['bn', 'en'];

    public const FIELD_TYPES = ['text', 'textarea', 'date', 'number'];

    public const MAX_FIELDS = 30;

    public const MAX_BODY = 8000;

    public const KEY_PATTERN = '/\A[a-z][a-z0-9_]{0,31}\z/';

    private const PLACEHOLDER = '/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/';

    public static function canManage(User $actor, int $tenant): bool
    {
        return WorkspaceAccess::ownedShops($actor)->where('tenants.id', $tenant)->exists()
            || TenantRoles::allows($actor, $tenant, TenantRoles::EDIT_BRANCHES);
    }

    /** @return list<string> the field names a text refers to, in order, without repeats */
    public static function placeholders(string ...$texts): array
    {
        $found = [];
        foreach ($texts as $text) {
            preg_match_all(self::PLACEHOLDER, $text, $matches);
            array_push($found, ...$matches[1]);
        }

        return array_values(array_unique($found));
    }

    /** Creates the shop's standard categories the first time they are needed. */
    public static function ensureCategories(int $tenant): void
    {
        $now = now();
        DB::table('template_categories')->insertOrIgnore(array_map(
            fn (string $code, array $names): array => [
                'tenant_id' => $tenant, 'code' => $code, 'name_bn' => $names['bn'], 'name_en' => $names['en'],
                'active' => true, 'created_at' => $now, 'updated_at' => $now,
            ],
            array_keys(TemplatePresets::CATEGORIES), TemplatePresets::CATEGORIES,
        ));
    }

    /** @return list<array{id: int, name_bn: string, name_en: ?string}> */
    public static function categories(int $tenant): array
    {
        return DB::table('template_categories')->where('tenant_id', $tenant)->where('active', true)->orderBy('id')
            ->get(['id', 'name_bn', 'name_en'])->map(fn (object $row): array => [
                'id' => (int) $row->id, 'name_bn' => $row->name_bn, 'name_en' => $row->name_en,
            ])->all();
    }

    /** One query for the list: the newest version, the newest published version and its language come from sub-selects. */
    public static function listing(object $workspace, bool $archived): Builder
    {
        $version = fn (string $select) => DB::table('template_versions as v')->selectRaw($select)
            ->whereColumn('v.tenant_id', 'templates.tenant_id')->whereColumn('v.template_id', 'templates.id');

        return DB::table('templates')
            ->join('template_categories', fn ($join) => $join->on('template_categories.tenant_id', '=', 'templates.tenant_id')
                ->on('template_categories.id', '=', 'templates.category_id'))
            ->where('templates.tenant_id', $workspace->tenant_id)
            ->whereIn('templates.status', $archived ? ['archived'] : ['draft', 'published'])
            ->select('templates.*', 'template_categories.name_bn as category_bn', 'template_categories.name_en as category_en')
            ->selectSub($version('max(v.version)'), 'latest_version')
            ->selectSub($version('max(v.version)')->whereNotNull('v.published_at'), 'live_version')
            ->selectSub($version('v.locale')->orderByDesc('v.version')->limit(1), 'latest_locale')
            ->orderBy('templates.id');
    }

    /** @return array{template: object, version: object}|null the template with its newest version, drafts included */
    public static function editing(object $workspace, int $id): ?array
    {
        $template = DB::table('templates')->where('tenant_id', $workspace->tenant_id)->where('id', $id)->where('status', '!=', 'archived')->first();
        $version = $template === null ? null : self::versions($workspace->tenant_id, $id)->orderByDesc('version')->first();

        return $template === null || $version === null ? null : ['template' => $template, 'version' => $version];
    }

    /** @return array{template: object, version: object}|null the template with its newest published version */
    public static function usable(object $workspace, int $id): ?array
    {
        $template = DB::table('templates')->where('tenant_id', $workspace->tenant_id)->where('id', $id)->where('status', 'published')->first();
        $version = $template === null ? null : self::versions($workspace->tenant_id, $id)->whereNotNull('published_at')->orderByDesc('version')->first();

        return $template === null || $version === null ? null : ['template' => $template, 'version' => $version];
    }

    /**
     * @param  array{category_id: int, type: string, title_bn: string, title_en: ?string, locale: string, fields: list<array{key: string, label: string, type: string, required: bool}>, page: string, title: ?string, title_align: string, body: string, revision?: int}  $input
     */
    public static function save(object $workspace, User $actor, ?int $id, array $input, bool $publish): int
    {
        // A request may leave these out, and an empty box arrives as null.
        $input = [...$input, 'title_en' => $input['title_en'] ?? null, 'title' => $input['title'] ?? null, 'body' => (string) ($input['body'] ?? '')];
        self::checkContent($input, $publish);

        return DB::transaction(function () use ($workspace, $actor, $id, $input, $publish): int {
            self::lockWorkspace($workspace, $actor);
            $tenant = (int) $workspace->tenant_id;
            self::ensureCategories($tenant);
            if (! DB::table('template_categories')->where('tenant_id', $tenant)->where('id', $input['category_id'])->where('active', true)->exists()) {
                throw ValidationException::withMessages(['category_id' => __('templates.category_missing')]);
            }

            $now = now();
            $meta = ['category_id' => $input['category_id'], 'type' => $input['type'], 'title_bn' => $input['title_bn'], 'title_en' => $input['title_en']];
            $fields = self::normalizedFields($input['fields']);
            $layout = self::layout($input);
            $content = [
                'locale' => $input['locale'],
                'field_schema' => json_encode($fields, JSON_THROW_ON_ERROR),
                'layout_payload' => json_encode($layout, JSON_THROW_ON_ERROR),
            ];

            if ($id === null) {
                $id = DB::table('templates')->insertGetId([
                    ...$meta, 'tenant_id' => $tenant, 'code' => self::newCode($tenant), 'status' => 'draft', 'revision' => 1,
                    'created_at' => $now, 'updated_at' => $now,
                ]);
                DB::table('template_versions')->insert([...$content, 'tenant_id' => $tenant, 'template_id' => $id, 'version' => 1, 'created_at' => $now, 'updated_at' => $now]);
                self::audit($workspace, $actor, $id, 'created');
            } else {
                $template = DB::table('templates')->where('tenant_id', $tenant)->where('id', $id)->lockForUpdate()->firstOrFail();
                abort_if($template->status === 'archived', 404);
                self::checkRevision($template, (int) $input['revision']);
                $latest = self::versions($tenant, $id)->orderByDesc('version')->lockForUpdate()->firstOrFail();
                $unchanged = self::same($template, $meta) && $latest->locale === $input['locale']
                    && array_map(self::sorted(...), self::fields($latest)) === array_map(self::sorted(...), $fields)
                    && self::sorted(self::layoutOf($latest)) === self::sorted($layout);
                if (! $unchanged) {
                    DB::table('templates')->where('tenant_id', $tenant)->where('id', $id)->update([...$meta, 'revision' => $template->revision + 1, 'updated_at' => $now]);
                    if ($latest->published_at === null) {
                        DB::table('template_versions')->where('tenant_id', $tenant)->where('id', $latest->id)->update([...$content, 'updated_at' => $now]);
                    } else {
                        DB::table('template_versions')->insert([
                            ...$content, 'tenant_id' => $tenant, 'template_id' => $id, 'version' => $latest->version + 1, 'created_at' => $now, 'updated_at' => $now,
                        ]);
                    }
                    self::audit($workspace, $actor, $id, 'updated');
                }
            }

            if ($publish) {
                self::publishNewest($workspace, $actor, $tenant, $id);
            }

            return $id;
        }, 3);
    }

    /** Copies the starter templates a shop does not have yet. Returns how many were added. */
    public static function addStarters(object $workspace, User $actor): int
    {
        return DB::transaction(function () use ($workspace, $actor): int {
            self::lockWorkspace($workspace, $actor);
            $tenant = (int) $workspace->tenant_id;
            $added = self::copyStarters($tenant);
            if ($added > 0) {
                AuditLog::append('template.starters_added', 'templates', $tenant, $tenant, $actor->getKey(), ['count' => $added]);
            }

            return $added;
        }, 3);
    }

    /** Writes the starter templates and categories the shop lacks. The caller holds the transaction. */
    public static function copyStarters(int $tenant): int
    {
        self::ensureCategories($tenant);
        $categories = DB::table('template_categories')->where('tenant_id', $tenant)->pluck('id', 'code');
        $existing = DB::table('templates')->where('tenant_id', $tenant)->where('code', 'like', 'starter-%')->pluck('code')->all();
        $now = now();
        $added = 0;

        foreach (TemplatePresets::all() as $preset) {
            if (in_array($preset['code'], $existing, true)) {
                continue;
            }
            $id = DB::table('templates')->insertGetId([
                'tenant_id' => $tenant, 'category_id' => $categories[$preset['category']], 'code' => $preset['code'], 'type' => $preset['type'],
                'title_bn' => $preset['title_bn'], 'title_en' => $preset['title_en'], 'status' => 'published', 'revision' => 1,
                'created_at' => $now, 'updated_at' => $now,
            ]);
            DB::table('template_versions')->insert([
                'tenant_id' => $tenant, 'template_id' => $id, 'version' => 1, 'locale' => $preset['locale'],
                'field_schema' => json_encode($preset['fields'], JSON_THROW_ON_ERROR), 'layout_payload' => json_encode($preset['layout'], JSON_THROW_ON_ERROR),
                'published_at' => $now, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $added++;
        }

        return $added;
    }

    public static function setArchived(object $workspace, User $actor, int $id, int $revision, bool $archive): void
    {
        DB::transaction(function () use ($workspace, $actor, $id, $revision, $archive): void {
            self::lockWorkspace($workspace, $actor);
            $tenant = (int) $workspace->tenant_id;
            $template = DB::table('templates')->where('tenant_id', $tenant)->where('id', $id)->lockForUpdate()->firstOrFail();
            if (($template->status === 'archived') === $archive) {
                return;
            }

            self::checkRevision($template, $revision);
            $restored = self::versions($tenant, $id)->whereNotNull('published_at')->exists() ? 'published' : 'draft';
            DB::table('templates')->where('tenant_id', $tenant)->where('id', $id)->update([
                'status' => $archive ? 'archived' : $restored, 'archived_at' => $archive ? now() : null,
                'revision' => $template->revision + 1, 'updated_at' => now(),
            ]);
            self::audit($workspace, $actor, $id, $archive ? 'archived' : 'restored');
        }, 3);
    }

    /** @return array{key: string, label: string, type: string, required: bool}[] */
    public static function fields(object $version): array
    {
        return json_decode($version->field_schema, true, flags: JSON_THROW_ON_ERROR);
    }

    /** @return array{page: string, title: string, title_align: string, body: string} */
    public static function layoutOf(object $version): array
    {
        return json_decode($version->layout_payload, true, flags: JSON_THROW_ON_ERROR);
    }

    private static function versions(int $tenant, int $id): Builder
    {
        return DB::table('template_versions')->where('tenant_id', $tenant)->where('template_id', $id);
    }

    /** @param array<string, mixed> $input */
    private static function checkContent(array $input, bool $publish): void
    {
        $keys = array_column($input['fields'], 'key');
        $title = (string) ($input['title'] ?? '');
        $unknown = array_diff(self::placeholders($title, $input['body']), $keys);
        if ($unknown !== []) {
            throw ValidationException::withMessages(['body' => __('templates.unknown_field', ['fields' => implode(', ', $unknown)])]);
        }
        if ($publish) {
            $unused = array_diff($keys, self::placeholders($title, $input['body']));
            if ($unused !== []) {
                throw ValidationException::withMessages(['fields' => __('templates.unused_field', ['fields' => implode(', ', $unused)])]);
            }
        }
    }

    /** @param array<string, mixed> $input @return array{page: string, title: string, title_align: string, body: string} */
    private static function layout(array $input): array
    {
        return [
            'page' => $input['page'], 'title' => (string) ($input['title'] ?? ''),
            'title_align' => $input['title_align'], 'body' => str_replace("\r\n", "\n", $input['body']),
        ];
    }

    /** @param list<array<string, mixed>> $fields @return list<array{key: string, label: string, type: string, required: bool}> */
    private static function normalizedFields(array $fields): array
    {
        return array_map(fn (array $field): array => [
            'key' => $field['key'], 'label' => $field['label'], 'type' => $field['type'], 'required' => (bool) $field['required'],
        ], array_values($fields));
    }

    private static function publishNewest(object $workspace, User $actor, int $tenant, int $id): void
    {
        $latest = self::versions($tenant, $id)->orderByDesc('version')->lockForUpdate()->firstOrFail();
        if ($latest->published_at !== null) {
            return;
        }

        $now = now();
        DB::table('template_versions')->where('tenant_id', $tenant)->where('id', $latest->id)->update(['published_at' => $now, 'updated_at' => $now]);
        $template = DB::table('templates')->where('tenant_id', $tenant)->where('id', $id)->first();
        DB::table('templates')->where('tenant_id', $tenant)->where('id', $id)->update(['status' => 'published', 'revision' => $template->revision + 1, 'updated_at' => $now]);
        self::audit($workspace, $actor, $id, 'published', ['version' => $latest->version]);
    }

    /** MySQL hands JSON back with its keys reordered, so stored and submitted content are compared with their keys in the same order. */
    private static function sorted(array $values): array
    {
        ksort($values);

        return $values;
    }

    /** @param array<string, mixed> $values */
    private static function same(object $row, array $values): bool
    {
        foreach ($values as $column => $value) {
            if ((string) $row->{$column} !== (string) $value) {
                return false;
            }
        }

        return true;
    }

    private static function newCode(int $tenant): string
    {
        do {
            $code = 'custom-'.Str::lower(Str::random(10));
        } while (DB::table('templates')->where('tenant_id', $tenant)->where('code', $code)->exists());

        return $code;
    }

    private static function checkRevision(object $template, int $revision): void
    {
        if ((int) $template->revision !== $revision) {
            throw ValidationException::withMessages(['template' => __('templates.template_changed')]);
        }
    }

    private static function lockWorkspace(object $workspace, User $actor): void
    {
        $user = User::query()->lockForUpdate()->findOrFail($actor->getKey());
        abort_unless($user->status === 'active' && $user->hasVerifiedEmail(), 403);
        DB::table('tenants')->where('id', $workspace->tenant_id)->where('status', 'active')->lockForUpdate()->firstOrFail();
        abort_unless(WorkspaceAccess::branches($user)->where('branches.id', $workspace->branch_id)->exists(), 404);
        abort_unless(
            self::canManage($user, $workspace->tenant_id) && SubscriptionAccess::hasModule(SubscriptionAccess::effective($workspace->tenant_id), 'M08'),
            403,
        );
    }

    /** @param array<string, mixed> $extra */
    private static function audit(object $workspace, User $actor, int $id, string $action, array $extra = []): void
    {
        AuditLog::append('template.'.$action, 'templates', $id, $workspace->tenant_id, $actor->getKey(), $extra);
    }
}
