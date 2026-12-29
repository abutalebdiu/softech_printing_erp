<?php

namespace Tests\Support;

/**
 * Reads the bilingual copy objects that frontend files declare as `{ bn: { ... }, en: { ... } }`.
 *
 * The reader understands quoted strings, template literals, comments and nested objects. It does not
 * evaluate code. A value that is not a plain string literal is reported as null, and an array as `@array:N`.
 */
final class CopyCatalog
{
    /**
     * @return array{bn: list<array<string, ?string>>, en: list<array<string, ?string>>}
     */
    public static function blocks(string $source): array
    {
        $blocks = ['bn' => [], 'en' => []];
        $resume = 0;
        preg_match_all('/(?<![\w$.\'"`])(bn|en)\s*:\s*\{/', $source, $matches, PREG_OFFSET_CAPTURE);

        foreach ($matches[0] as $index => [$text, $offset]) {
            if ($offset < $resume) {
                continue;
            }
            $open = $offset + strlen($text) - 1;
            $close = self::matchClose($source, $open);
            $blocks[$matches[1][$index][0]][] = self::entries(substr($source, $open + 1, $close - $open - 1));
            $resume = $close + 1;
        }

        return $blocks;
    }

    /** @return array<string, ?string> */
    public static function entries(string $body, string $prefix = ''): array
    {
        $entries = [];
        foreach (self::splitTopLevel($body) as $segment) {
            // A comment above a key belongs to the same segment and must not hide the key.
            $segment = trim((string) preg_replace('#\A(?:\s*(?://[^\n]*|/\*.*?\*/))+#s', '', $segment));
            if (! preg_match('/\A(?:([A-Za-z_$][\w$]*)|\'((?:[^\'\\\\]|\\\\.)*)\'|"((?:[^"\\\\]|\\\\.)*)")\s*(:|\()/s', $segment, $match)) {
                continue;
            }
            $key = ($match[1] ?? '') !== '' ? $match[1] : (($match[2] ?? '') !== '' ? $match[2] : ($match[3] ?? ''));
            $path = $prefix === '' ? $key : $prefix.'.'.$key;
            if (end($match) === '(') {
                $entries[$path] = null;

                continue;
            }

            $value = trim(substr($segment, strlen($match[0])));
            if ($value !== '' && $value[0] === '{') {
                $entries += self::entries(substr($value, 1, self::matchClose($value, 0) - 1), $path);
            } elseif ($value !== '' && $value[0] === '[') {
                $items = self::splitTopLevel(substr($value, 1, self::matchClose($value, 0) - 1));
                $entries[$path] = '@array:'.count(array_filter($items, fn (string $item): bool => trim($item) !== ''));
            } else {
                $entries[$path] = self::literal($value);
            }
        }

        return $entries;
    }

    private static function literal(string $value): ?string
    {
        if (preg_match('/\A\'((?:[^\'\\\\]|\\\\.)*)\'\z/s', $value, $match) || preg_match('/\A"((?:[^"\\\\]|\\\\.)*)"\z/s', $value, $match)
            || preg_match('/\A`([^`$]*)`\z/s', $value, $match)) {
            return stripcslashes($match[1]);
        }

        return null;
    }

    /** @return list<string> */
    private static function splitTopLevel(string $body): array
    {
        $parts = [];
        $start = 0;
        $length = strlen($body);
        for ($i = 0; $i < $length; $i++) {
            $character = $body[$i];
            $end = self::skipLiteral($body, $i);
            if ($end !== null) {
                $i = $end - 1;
            } elseif (str_contains('{[(', $character)) {
                $i = self::matchClose($body, $i);
            } elseif ($character === ',') {
                $parts[] = substr($body, $start, $i - $start);
                $start = $i + 1;
            }
        }
        $parts[] = substr($body, $start);

        return $parts;
    }

    private static function matchClose(string $source, int $open): int
    {
        $pairs = ['{' => '}', '[' => ']', '(' => ')'];
        $stack = [$pairs[$source[$open]]];
        $length = strlen($source);
        for ($i = $open + 1; $i < $length; $i++) {
            $end = self::skipLiteral($source, $i);
            if ($end !== null) {
                $i = $end - 1;

                continue;
            }
            $character = $source[$i];
            if (isset($pairs[$character])) {
                $stack[] = $pairs[$character];
            } elseif ($character === end($stack)) {
                array_pop($stack);
                if ($stack === []) {
                    return $i;
                }
            }
        }

        throw new \RuntimeException('Unbalanced brackets in a frontend copy block.');
    }

    /** Returns the index after a string, template literal or comment that starts at $i, or null. */
    private static function skipLiteral(string $source, int $i): ?int
    {
        $character = $source[$i];
        $length = strlen($source);
        if ($character === '\'' || $character === '"') {
            for ($j = $i + 1; $j < $length; $j++) {
                if ($source[$j] === '\\') {
                    $j++;
                } elseif ($source[$j] === $character) {
                    return $j + 1;
                }
            }

            return $length;
        }
        if ($character === '`') {
            for ($j = $i + 1; $j < $length; $j++) {
                if ($source[$j] === '\\') {
                    $j++;
                } elseif ($source[$j] === '$' && ($source[$j + 1] ?? '') === '{') {
                    $j = self::matchClose($source, $j + 1);
                } elseif ($source[$j] === '`') {
                    return $j + 1;
                }
            }

            return $length;
        }
        if ($character === '/' && ($source[$i + 1] ?? '') === '/') {
            $end = strpos($source, "\n", $i);

            return $end === false ? $length : $end;
        }
        if ($character === '/' && ($source[$i + 1] ?? '') === '*') {
            $end = strpos($source, '*/', $i + 2);

            return $end === false ? $length : $end + 2;
        }

        return null;
    }
}
