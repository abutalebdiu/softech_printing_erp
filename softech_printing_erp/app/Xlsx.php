<?php

namespace App;

use RuntimeException;
use ZipArchive;

/**
 * A small writer for Excel (.xlsx) workbooks, for the shop's report downloads. A string is always stored as a text cell,
 * so nothing a person typed can run as a formula. Amounts are copied from their decimal text and never pass through a
 * PHP float.
 */
final class Xlsx
{
    public const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    /** Excel holds 15 significant digits of a number and would round a longer one without saying so. */
    private const MAX_DIGITS = 15;

    /** Positions in the list of cell formats in styles(). */
    private const STYLE_HEADING = 1;

    private const STYLE_AMOUNT = 2;

    private const STYLE_DATE_TIME = 3;

    private const STYLE_DATE = 4;

    private const STYLE_QUOTED = 5;

    private const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

    private const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

    private const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

    /** @return array{type: string, value: string} */
    public static function heading(string $text): array
    {
        return ['type' => 'heading', 'value' => $text];
    }

    /**
     * An amount of money, such as "-1250.50".
     *
     * @return array{type: string, value: string}
     */
    public static function amount(string $decimal): array
    {
        return ['type' => 'amount', 'value' => $decimal];
    }

    /**
     * A count or a quantity, such as 3 or "1.250".
     *
     * @return array{type: string, value: string}
     */
    public static function number(int|string $value): array
    {
        return ['type' => 'number', 'value' => (string) $value];
    }

    /**
     * A day such as "2026-12-27", or a moment such as "2026-12-27 12:00:00". It is shown as written, so give it in the
     * reader's time zone.
     *
     * @return array{type: string, value: string}
     */
    public static function date(string $value): array
    {
        return ['type' => 'date', 'value' => $value];
    }

    /**
     * A row holds strings (text), null (an empty cell) and the cells made by the methods above.
     *
     * @param  list<array{name: string, widths: list<int>, rows: iterable<list<mixed>>, header?: bool}>  $sheets  "header"
     *                                                                                                            keeps the first row in view while the rest scrolls
     * @return string the bytes of the .xlsx file
     */
    public static function workbook(array $sheets, string $font = 'Calibri'): string
    {
        $temporary = [];
        try {
            $parts = [];
            foreach ($sheets as $index => $sheet) {
                $temporary[] = $path = self::temporaryFile();
                self::writeSheet($path, $sheet);
                $parts['xl/worksheets/sheet'.($index + 1).'.xml'] = $path;
            }

            $temporary[] = $archive = self::temporaryFile();
            $zip = new ZipArchive;
            if ($zip->open($archive, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
                throw new RuntimeException('The workbook could not be created.');
            }
            $zip->addFromString('[Content_Types].xml', self::contentTypes(count($sheets)));
            $zip->addFromString('_rels/.rels', self::DECLARATION.'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                .'<Relationship Id="rId1" Type="'.self::RELATIONSHIPS.'/officeDocument" Target="xl/workbook.xml"/></Relationships>');
            $zip->addFromString('xl/workbook.xml', self::book(array_column($sheets, 'name')));
            $zip->addFromString('xl/_rels/workbook.xml.rels', self::bookRelations(count($sheets)));
            $zip->addFromString('xl/styles.xml', self::styles($font));
            foreach ($parts as $name => $path) {
                $zip->addFile($path, $name);
            }
            if (! $zip->close()) {
                throw new RuntimeException('The workbook could not be written.');
            }

            return (string) file_get_contents($archive);
        } finally {
            foreach ($temporary as $path) {
                if (is_file($path)) {
                    unlink($path);
                }
            }
        }
    }

    private static function temporaryFile(): string
    {
        $path = tempnam(sys_get_temp_dir(), 'xlsx');
        if ($path === false) {
            throw new RuntimeException('No temporary file could be made for the workbook.');
        }

        return $path;
    }

    /**
     * Writes one sheet row by row, so a long report is not held in memory as a whole.
     *
     * @param  array{name: string, widths: list<int>, rows: iterable<list<mixed>>, header?: bool}  $sheet
     */
    private static function writeSheet(string $path, array $sheet): void
    {
        $file = fopen($path, 'wb');
        fwrite($file, self::DECLARATION.'<worksheet xmlns="'.self::MAIN.'">');
        if ($sheet['header'] ?? false) {
            fwrite($file, '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
                .'<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>');
        }
        fwrite($file, '<cols>');
        foreach ($sheet['widths'] as $index => $width) {
            fwrite($file, '<col min="'.($index + 1).'" max="'.($index + 1).'" width="'.$width.'" customWidth="1"/>');
        }
        fwrite($file, '</cols><sheetData>');
        $number = 0;
        foreach ($sheet['rows'] as $row) {
            $number++;
            $cells = '';
            foreach (array_values($row) as $column => $cell) {
                $cells .= self::cell(self::columnName($column).$number, $cell);
            }
            fwrite($file, '<row r="'.$number.'">'.$cells.'</row>');
        }
        fwrite($file, '</sheetData></worksheet>');
        fclose($file);
    }

    /** @param string|array{type: string, value: string}|null $cell */
    private static function cell(string $reference, string|array|null $cell): string
    {
        if ($cell === null || $cell === '') {
            return '';
        }
        ['type' => $type, 'value' => $value] = is_string($cell) ? ['type' => 'text', 'value' => $cell] : $cell;

        if (($type === 'amount' || $type === 'number') && self::isExactNumber($value)) {
            return '<c r="'.$reference.'"'.($type === 'amount' ? ' s="'.self::STYLE_AMOUNT.'"' : '').'><v>'.$value.'</v></c>';
        }
        if ($type === 'date' && ($serial = self::serial($value)) !== null) {
            return '<c r="'.$reference.'" s="'.(strlen($value) > 10 ? self::STYLE_DATE_TIME : self::STYLE_DATE).'"><v>'.$serial.'</v></c>';
        }

        // The quote prefix keeps such text as text even when someone edits the cell in Excel.
        $style = match (true) {
            $type === 'heading' => self::STYLE_HEADING,
            preg_match('/\A[=+\-@\t\r]/', $value) === 1 => self::STYLE_QUOTED,
            default => 0,
        };

        return '<c r="'.$reference.'" t="inlineStr"'.($style === 0 ? '' : ' s="'.$style.'"').'><is><t xml:space="preserve">'.self::escape($value).'</t></is></c>';
    }

    private static function isExactNumber(string $value): bool
    {
        if (preg_match('/\A-?[0-9]+(?:\.[0-9]+)?\z/', $value) !== 1) {
            return false;
        }
        $significant = str_contains($value, '.') ? rtrim($value, '0') : $value;

        return strlen(ltrim(str_replace(['-', '.'], '', $significant), '0')) <= self::MAX_DIGITS;
    }

    /** Excel counts days from 30 December 1899. Its calendar is wrong before March 1900, so such a date stays text. */
    private static function serial(string $value): ?string
    {
        $moment = strtotime($value.' UTC');
        if ($moment === false || $value < '1900-03-01') {
            return null;
        }
        $seconds = $moment - strtotime('1899-12-30 00:00:00 UTC');

        return $seconds % 86400 === 0 ? (string) intdiv($seconds, 86400) : rtrim(sprintf('%.10F', $seconds / 86400), '0');
    }

    private static function escape(string $value): string
    {
        // XML cannot hold most control characters, and a cell holds 32767 characters.
        $value = preg_replace('/[^\x09\x0A\x0D\x20-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u', '', mb_scrub($value, 'UTF-8'));
        // Excel reads "_x0041_" as the letter A; this keeps such text as it was typed.
        $value = preg_replace('/_(?=x[0-9A-Fa-f]{4}_)/', '_x005F_', mb_substr($value, 0, 32767));

        return htmlspecialchars($value, ENT_QUOTES | ENT_XML1, 'UTF-8');
    }

    private static function columnName(int $index): string
    {
        $name = '';
        for ($number = $index + 1; $number > 0; $number = intdiv($number - 1, 26)) {
            $name = chr(65 + ($number - 1) % 26).$name;
        }

        return $name;
    }

    private static function contentTypes(int $sheets): string
    {
        $type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
        $xml = self::DECLARATION.'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .'<Override PartName="/xl/workbook.xml" ContentType="'.$type.'sheet.main+xml"/>'
            .'<Override PartName="/xl/styles.xml" ContentType="'.$type.'styles+xml"/>';
        for ($sheet = 1; $sheet <= $sheets; $sheet++) {
            $xml .= '<Override PartName="/xl/worksheets/sheet'.$sheet.'.xml" ContentType="'.$type.'worksheet+xml"/>';
        }

        return $xml.'</Types>';
    }

    /** @param list<string> $names */
    private static function book(array $names): string
    {
        $xml = self::DECLARATION.'<workbook xmlns="'.self::MAIN.'" xmlns:r="'.self::RELATIONSHIPS.'"><sheets>';
        foreach ($names as $index => $name) {
            // Excel refuses these characters and more than 31 of them in a sheet name.
            $name = mb_substr(str_replace(['[', ']', ':', '*', '?', '/', '\\'], ' ', $name), 0, 31);
            $xml .= '<sheet name="'.self::escape($name).'" sheetId="'.($index + 1).'" r:id="rId'.($index + 1).'"/>';
        }

        return $xml.'</sheets></workbook>';
    }

    private static function bookRelations(int $sheets): string
    {
        $xml = self::DECLARATION.'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
        for ($sheet = 1; $sheet <= $sheets; $sheet++) {
            $xml .= '<Relationship Id="rId'.$sheet.'" Type="'.self::RELATIONSHIPS.'/worksheet" Target="worksheets/sheet'.$sheet.'.xml"/>';
        }

        return $xml.'<Relationship Id="rId'.($sheets + 1).'" Type="'.self::RELATIONSHIPS.'/styles" Target="styles.xml"/></Relationships>';
    }

    private static function styles(string $font): string
    {
        $face = '<sz val="11"/><name val="'.self::escape($font).'"/>';
        $format = fn (int $number, int $fontId = 0, string $more = ''): string => '<xf numFmtId="'.$number.'" fontId="'.$fontId.'" fillId="0" borderId="0" xfId="0"'.$more.'/>';

        return self::DECLARATION.'<styleSheet xmlns="'.self::MAIN.'">'
            .'<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\-mm\-dd\ hh:mm"/><numFmt numFmtId="165" formatCode="yyyy\-mm\-dd"/></numFmts>'
            .'<fonts count="2"><font>'.$face.'</font><font><b/>'.$face.'</font></fonts>'
            .'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            .'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            .'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            .'<cellXfs count="6">'
            .$format(0)
            .$format(0, 1, ' applyFont="1"')
            // 4 is Excel's own "#,##0.00".
            .$format(4, 0, ' applyNumberFormat="1"')
            .$format(164, 0, ' applyNumberFormat="1"')
            .$format(165, 0, ' applyNumberFormat="1"')
            .$format(0, 0, ' quotePrefix="1"')
            .'</cellXfs>'
            .'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
            .'</styleSheet>';
    }
}
