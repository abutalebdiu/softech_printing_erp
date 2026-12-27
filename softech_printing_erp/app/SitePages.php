<?php

namespace App;

use App\Http\Middleware\EnsurePlatformSecondFactor;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * FR-01-14: pages of the public site that the platform team writes and publishes. The text is plain:
 * a blank line starts a new paragraph and a line that begins with "## " is a heading. Nothing else is
 * understood, and everything is escaped when it is shown, so a page can never carry markup or script.
 */
final class SitePages
{
    public const SCOPE = 'platform';

    public const PAGE_LIMIT = 30;

    /** The page with this address is shown to shops on the plan payment screen (where to send the money). */
    public const PAYMENT_PAGE = 'payment-instructions';

    /** The footer of the public site lists this many published pages. */
    public const FOOTER_LIMIT = 8;

    public const SLUG_PATTERN = '/\A[a-z0-9]+(?:-[a-z0-9]+)*\z/';

    public static function platform(): Builder
    {
        return DB::table('site_pages')->where('scope_key', self::SCOPE);
    }

    public static function published(): Builder
    {
        return self::platform()->where('state', 'published');
    }

    /** @return list<array{slug: string, title: string}> pages for the footer, in the language of the visitor */
    public static function footer(string $locale): array
    {
        return self::published()->where('slug', '!=', self::PAYMENT_PAGE)->orderBy('published_at')->orderBy('id')->limit(self::FOOTER_LIMIT)->get(['slug', 'title_bn', 'title_en'])
            ->map(fn (object $page): array => ['slug' => $page->slug, 'title' => $locale === 'en' && filled($page->title_en) ? $page->title_en : $page->title_bn])->all();
    }

    /** @return list<string> */
    public static function publishedSlugs(): array
    {
        return self::published()->where('slug', '!=', self::PAYMENT_PAGE)->orderBy('id')->pluck('slug')->all();
    }

    /**
     * What a visitor reads, falling back to the Bangla text when there is no English one.
     *
     * @return array{title: string, blocks: list<array{type: string, text: string}>, description: string, lang: string}|null
     */
    public static function view(string $slug, string $locale): ?array
    {
        $page = self::published()->where('slug', $slug)->first();
        if ($page === null) {
            return null;
        }
        $english = $locale === 'en' && filled($page->body_en);
        $body = $english ? $page->body_en : $page->body_bn;
        $seo = json_decode((string) $page->seo, true) ?: [];
        $description = $seo[$english ? 'description_en' : 'description_bn'] ?? null;

        return [
            'title' => $english && filled($page->title_en) ? $page->title_en : $page->title_bn,
            'blocks' => self::blocks($body),
            'description' => filled($description) ? $description : Str::limit(trim(preg_replace('/\s+/u', ' ', str_replace('## ', '', $body))), 155),
            'lang' => $english ? 'en' : 'bn',
        ];
    }

    /**
     * @return list<array{type: string, text: string}>
     */
    public static function blocks(string $text): array
    {
        $blocks = [];
        foreach (preg_split('/\R{2,}/u', trim(str_replace("\r\n", "\n", $text))) ?: [] as $chunk) {
            $chunk = trim($chunk);
            if ($chunk === '') {
                continue;
            }
            $blocks[] = str_starts_with($chunk, '## ') && ! str_contains($chunk, "\n")
                ? ['type' => 'heading', 'text' => trim(substr($chunk, 3))]
                : ['type' => 'paragraph', 'text' => $chunk];
        }

        return $blocks;
    }

    /**
     * Creates or updates a page. The address of a page never changes after it is created, so a link that
     * was shared keeps working.
     *
     * @param  array<string, mixed>  $input
     */
    public static function save(Request $request, ?int $id, array $input): int
    {
        return DB::transaction(function () use ($request, $id, $input): int {
            $actor = User::query()->lockForUpdate()->findOrFail($request->user()->getKey());
            abort_unless($actor->status === 'active' && $actor->hasVerifiedEmail() && $actor->canManagePlans()
                && EnsurePlatformSecondFactor::confirmedFor($actor, $request->session()), 403);

            $publish = (bool) $input['published'];
            $values = [
                'title_bn' => $input['title_bn'], 'title_en' => $input['title_en'] ?? null,
                'body_bn' => $input['body_bn'], 'body_en' => $input['body_en'] ?? null,
            ];
            $seo = ['description_bn' => $input['description_bn'] ?? null, 'description_en' => $input['description_en'] ?? null];
            $now = now();

            if ($id === null) {
                if (self::platform()->count() >= self::PAGE_LIMIT) {
                    throw ValidationException::withMessages(['title_bn' => __('cms.page_limit', ['count' => self::PAGE_LIMIT])]);
                }
                if (self::platform()->where('slug', $input['slug'])->exists()) {
                    throw ValidationException::withMessages(['slug' => __('cms.duplicate_slug')]);
                }
                $id = self::platform()->insertGetId([
                    ...$values, 'seo' => json_encode($seo, JSON_THROW_ON_ERROR), 'tenant_id' => null, 'scope_key' => self::SCOPE, 'slug' => $input['slug'],
                    'state' => $publish ? 'published' : 'draft', 'published_at' => $publish ? $now : null, 'created_at' => $now, 'updated_at' => $now,
                ]);
                AuditLog::append('cms.page_created', 'site_page', $id, null, $actor->getKey(), ['slug' => $input['slug'], 'state' => $publish ? 'published' : 'draft']);

                return $id;
            }

            $page = self::platform()->where('id', $id)->lockForUpdate()->first();
            abort_if($page === null, 404);
            $changed = array_keys(array_diff_assoc($values, (array) $page));
            if ((json_decode((string) $page->seo, true) ?: []) != $seo) {
                $changed[] = 'seo';
            }
            $state = $publish ? 'published' : 'draft';
            $update = [...$values, 'seo' => json_encode($seo, JSON_THROW_ON_ERROR)];
            if ($state !== $page->state) {
                $changed[] = 'state';
                $update['state'] = $state;
                $update['published_at'] = $publish ? ($page->published_at ?? $now) : $page->published_at;
            }
            if ($changed === []) {
                return $id;
            }
            self::platform()->where('id', $id)->update([...$update, 'updated_at' => $now]);
            AuditLog::append('cms.page_updated', 'site_page', $id, null, $actor->getKey(), ['slug' => $page->slug, 'fields' => $changed, 'state' => $state]);

            return $id;
        }, 3);
    }
}
