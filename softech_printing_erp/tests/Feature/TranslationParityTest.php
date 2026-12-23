<?php

namespace Tests\Feature;

use Illuminate\Support\Arr;
use Illuminate\Support\Facades\File;
use Tests\Support\CopyCatalog;
use Tests\TestCase;

class TranslationParityTest extends TestCase
{
    /** Laravel ships these English files, so the project only overrides them in Bangla. */
    private const FRAMEWORK_ENGLISH = ['auth', 'pagination', 'passwords', 'validation'];

    /** Latin terms that stay as they are in Bangla copy: formats, units and brand names. */
    private const KEEP_LATIN = [
        'A3', 'A4', 'A5', '4R', 'PDF', 'QR', 'DPI', 'JPG', 'JPEG', 'PNG', 'WebP', 'TXT', 'UTF-8', 'ID', 'NID', 'OCR', 'KB', 'MB',
        'bKash', 'Nagad', 'EAN-13', 'Code', '128', 'BDT', 'URL', 'PIN', 'SMS', 'OTP', 'M02', 'M03', 'M10', 'mm', 'px', 'GB', 'API', 'GSM',
    ];

    public function test_backend_language_files_have_matching_keys_and_placeholders(): void
    {
        $problems = [];
        $names = collect(File::files(lang_path('bn')))->map(fn ($file): string => $file->getFilenameWithoutExtension())
            ->merge(collect(File::files(lang_path('en')))->map(fn ($file): string => $file->getFilenameWithoutExtension()))
            ->unique()->sort()->values();

        foreach ($names as $name) {
            $bangla = lang_path("bn/{$name}.php");
            $english = lang_path("en/{$name}.php");
            if (! is_file($english)) {
                if (! in_array($name, self::FRAMEWORK_ENGLISH, true)) {
                    $problems[] = "lang/en/{$name}.php is missing";
                }

                continue;
            }
            if (! is_file($bangla)) {
                $problems[] = "lang/bn/{$name}.php is missing";

                continue;
            }

            $bn = Arr::dot(require $bangla);
            $en = Arr::dot(require $english);
            foreach (array_diff_key($en, $bn) as $key => $unused) {
                $problems[] = "{$name}.{$key} has no Bangla text";
            }
            foreach (array_diff_key($bn, $en) as $key => $unused) {
                $problems[] = "{$name}.{$key} has no English text";
            }
            foreach (array_intersect_key($bn, $en) as $key => $text) {
                if (is_string($text) && is_string($en[$key]) && $this->placeholders($text) !== $this->placeholders($en[$key])) {
                    $problems[] = "{$name}.{$key} uses different placeholders in the two languages";
                }
            }
        }

        $this->assertSame([], $problems, implode("\n", $problems));
    }

    public function test_json_translations_are_written_in_bangla(): void
    {
        $translations = json_decode(file_get_contents(lang_path('bn.json')), true, flags: JSON_THROW_ON_ERROR);
        $problems = [];
        foreach ($translations as $english => $bangla) {
            if (! is_string($bangla) || preg_match('/\p{Bengali}/u', $bangla) !== 1) {
                $problems[] = "bn.json: \"{$english}\" has no Bangla text";
            } elseif ($this->placeholders($english) !== $this->placeholders($bangla)) {
                $problems[] = "bn.json: \"{$english}\" uses different placeholders";
            }
        }

        $this->assertSame([], $problems, implode("\n", $problems));
    }

    public function test_frontend_copy_has_the_same_keys_in_both_languages(): void
    {
        $problems = [];
        $found = 0;
        foreach ($this->frontendFiles() as $path => $source) {
            $blocks = CopyCatalog::blocks($source);
            $found += count($blocks['bn']) + count($blocks['en']);
            if (count($blocks['bn']) !== count($blocks['en'])) {
                $problems[] = "{$path}: has ".count($blocks['bn']).' Bangla and '.count($blocks['en']).' English copy blocks';

                continue;
            }
            foreach ($blocks['bn'] as $index => $bn) {
                $en = $blocks['en'][$index];
                foreach (array_diff_key($en, $bn) as $key => $unused) {
                    $problems[] = "{$path} block ".($index + 1).": \"{$key}\" has no Bangla text";
                }
                foreach (array_diff_key($bn, $en) as $key => $unused) {
                    $problems[] = "{$path} block ".($index + 1).": \"{$key}\" has no English text";
                }
                foreach (array_intersect_key($bn, $en) as $key => $text) {
                    if (is_string($text) && str_starts_with($text, '@array:') && $text !== $en[$key]) {
                        $problems[] = "{$path} block ".($index + 1).": \"{$key}\" lists ".substr($text, 7).' items in Bangla and '.substr((string) $en[$key], 7).' in English';
                    }
                }
            }
        }

        $this->assertGreaterThan(20, $found, 'The frontend copy reader found almost nothing. Check CopyCatalog.');
        $this->assertSame([], $problems, implode("\n", $problems));
    }

    public function test_frontend_copy_uses_one_language_per_block(): void
    {
        $problems = [];
        foreach ($this->frontendFiles() as $path => $source) {
            $blocks = CopyCatalog::blocks($source);
            foreach ($blocks['bn'] as $index => $entries) {
                foreach ($entries as $key => $text) {
                    if (is_string($text) && trim($text) === '') {
                        $problems[] = "{$path} Bangla block ".($index + 1).": \"{$key}\" is empty";
                    } elseif (is_string($text) && ! str_starts_with($text, '@array:') && ! $this->isBangla($text)) {
                        $problems[] = "{$path} Bangla block ".($index + 1).": \"{$key}\" is not Bangla: {$text}";
                    }
                }
            }
            foreach ($blocks['en'] as $index => $entries) {
                foreach ($entries as $key => $text) {
                    if (is_string($text) && trim($text) === '') {
                        $problems[] = "{$path} English block ".($index + 1).": \"{$key}\" is empty";
                    } elseif (is_string($text) && preg_match('/\p{Bengali}/u', $text) === 1) {
                        $problems[] = "{$path} English block ".($index + 1).": \"{$key}\" contains Bangla: {$text}";
                    }
                }
            }
        }

        $this->assertSame([], $problems, implode("\n", $problems));
    }

    public function test_translation_keys_used_by_the_backend_and_the_views_exist_in_both_languages(): void
    {
        $catalog = [];
        foreach (['bn', 'en'] as $locale) {
            foreach (File::files(lang_path($locale)) as $file) {
                $catalog[$locale][$file->getFilenameWithoutExtension()] = Arr::dot(require $file->getPathname());
            }
        }

        $problems = [];
        $sources = [...File::allFiles(app_path()), ...File::allFiles(resource_path('views'))];
        foreach ($sources as $file) {
            if ($file->getExtension() !== 'php') {
                continue;
            }
            preg_match_all('/\b(?:__|trans)\(\s*\'([a-z_]+)\.([^\'$]+)\'\s*[,)]/', file_get_contents($file->getPathname()), $matches, PREG_SET_ORDER);
            foreach ($matches as [, $group, $key]) {
                if (in_array($group, self::FRAMEWORK_ENGLISH, true) && ! isset($catalog['en'][$group])) {
                    continue;
                }
                foreach (['bn', 'en'] as $locale) {
                    if (! isset($catalog[$locale][$group][$key]) && ! $this->hasNested($catalog[$locale][$group] ?? [], $key)) {
                        $problems[] = $file->getRelativePathname()." uses {$group}.{$key}, which has no {$locale} text";
                    }
                }
            }
        }

        $this->assertSame([], array_values(array_unique($problems)), implode("\n", array_unique($problems)));
    }

    /** @return array<string, string> */
    private function frontendFiles(): array
    {
        $files = [];
        foreach (File::allFiles(resource_path('js')) as $file) {
            if (in_array($file->getExtension(), ['ts', 'tsx'], true)) {
                $files['resources/js/'.str_replace('\\', '/', $file->getRelativePathname())] = file_get_contents($file->getPathname());
            }
        }
        ksort($files);

        return $files;
    }

    /** @return list<string> */
    private function placeholders(string $text): array
    {
        preg_match_all('/:[A-Za-z_]+\b/', $text, $matches);
        $names = array_values(array_unique($matches[0]));
        sort($names);

        return $names;
    }

    private function isBangla(string $text): bool
    {
        if (preg_match('/\p{Bengali}/u', $text) === 1) {
            return true;
        }
        $latin = preg_split('/[^A-Za-z0-9\-]+/', $text, -1, PREG_SPLIT_NO_EMPTY);

        return array_diff($latin, self::KEEP_LATIN) === [];
    }

    /** @param array<string, mixed> $dotted */
    private function hasNested(array $dotted, string $prefix): bool
    {
        foreach (array_keys($dotted) as $key) {
            if (str_starts_with((string) $key, $prefix.'.')) {
                return true;
            }
        }

        return false;
    }
}
