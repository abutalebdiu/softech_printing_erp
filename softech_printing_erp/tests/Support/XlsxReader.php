<?php

namespace Tests\Support;

use DOMDocument;
use DOMElement;
use DOMXPath;
use PHPUnit\Framework\Assert;
use ZipArchive;

/** Reads a workbook back as a spreadsheet program would, and fails on a part that is not well formed or holds a formula. */
final class XlsxReader
{
    private const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

    /** Cell formats of App\Xlsx that hold a value rather than text. */
    private const KINDS = [0 => 'number', 2 => 'amount', 3 => 'datetime', 4 => 'date'];

    /**
     * A text cell is its text, and any other cell is "kind:value", such as "amount:57.09". An empty cell is "".
     *
     * @return array<string, list<list<string>>> sheet name => rows
     */
    public static function sheets(string $bytes): array
    {
        $path = tempnam(sys_get_temp_dir(), 'read');
        file_put_contents($path, $bytes);
        $zip = new ZipArchive;
        Assert::assertTrue($zip->open($path, ZipArchive::RDONLY) === true, 'The download is not a ZIP archive.');

        $parts = [];
        for ($index = 0; $index < $zip->numFiles; $index++) {
            $name = $zip->getNameIndex($index);
            $document = new DOMDocument;
            Assert::assertTrue($document->loadXML($zip->getFromIndex($index)), $name.' is not well formed.');
            $parts[$name] = new DOMXPath($document);
            $parts[$name]->registerNamespace('s', self::MAIN);
        }
        $zip->close();
        unlink($path);

        foreach (['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml'] as $required) {
            Assert::assertArrayHasKey($required, $parts);
        }

        $sheets = [];
        foreach ($parts['xl/workbook.xml']->query('//s:sheet') as $position => $sheet) {
            $xpath = $parts['xl/worksheets/sheet'.($position + 1).'.xml'];
            Assert::assertSame(0, $xpath->query('//s:f')->length, 'A cell holds a formula.');
            $rows = [];
            foreach ($xpath->query('//s:row') as $row) {
                $cells = [];
                foreach ($xpath->query('s:c', $row) as $cell) {
                    $column = 0;
                    foreach (str_split(rtrim($cell->getAttribute('r'), '0123456789')) as $letter) {
                        $column = $column * 26 + ord($letter) - 64;
                    }
                    $cells = array_pad($cells, $column - 1, '');
                    $cells[] = self::value($cell);
                }
                $rows[] = $cells;
            }
            $sheets[$sheet->getAttribute('name')] = $rows;
        }

        return $sheets;
    }

    private static function value(DOMElement $cell): string
    {
        if ($cell->getAttribute('t') === 'inlineStr') {
            return $cell->getElementsByTagName('t')->item(0)->textContent;
        }
        $style = (int) $cell->getAttribute('s');
        Assert::assertArrayHasKey($style, self::KINDS);

        return self::KINDS[$style].':'.$cell->getElementsByTagName('v')->item(0)->textContent;
    }
}
