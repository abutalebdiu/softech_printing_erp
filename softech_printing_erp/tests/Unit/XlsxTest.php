<?php

namespace Tests\Unit;

use App\Xlsx;
use PHPUnit\Framework\TestCase;
use Tests\Support\XlsxReader;
use ZipArchive;

class XlsxTest extends TestCase
{
    public function test_typed_text_stays_text_and_a_number_is_written_only_when_excel_can_hold_it_exactly(): void
    {
        $formulas = ['=1+1', '+1', '-1', '@SUM(A1)', "\tx"];
        $sheets = XlsxReader::sheets(Xlsx::workbook([['name' => 'পরীক্ষা', 'widths' => [20], 'header' => true, 'rows' => [
            [Xlsx::heading('শিরোনাম')],
            $formulas,
            ['রহিম & <করিম> "ক"', "a\x00b\x0Bc", "bad\xB1byte", '_x0041_', '00012', null, 'after a gap'],
            [Xlsx::amount('-1250.50'), Xlsx::amount('9999999999999.99'), Xlsx::amount('90000000000000.09'), Xlsx::amount('0.00'),
                Xlsx::number('1.250'), Xlsx::number(3), Xlsx::amount('12,5'), Xlsx::number('=2')],
            [Xlsx::date('2026-12-27'), Xlsx::date('2026-12-27 12:00:00'), Xlsx::date('1899-05-01')],
        ]]]));

        $this->assertSame([
            ['শিরোনাম'],
            $formulas,
            // Excel turns "_x005F_" back into the underscore that was typed.
            ['রহিম & <করিম> "ক"', 'abc', 'bad?byte', '_x005F_x0041_', '00012', '', 'after a gap'],
            // Sixteen digits would be rounded by Excel, so that amount stays text.
            ['amount:-1250.50', 'amount:9999999999999.99', '90000000000000.09', 'amount:0.00', 'number:1.250', 'number:3', '12,5', '=2'],
            ['date:46383', 'datetime:46383.5', '1899-05-01'],
        ], $sheets['পরীক্ষা']);
    }

    public function test_text_that_looks_like_a_formula_is_marked_as_text_for_later_editing_and_a_sheet_name_is_made_safe(): void
    {
        $bytes = Xlsx::workbook([['name' => 'a/b:c*d?[e] and a very long name that Excel refuses', 'widths' => [10], 'rows' => [['=1+1', 'plain']]]]);
        $path = tempnam(sys_get_temp_dir(), 'test');
        file_put_contents($path, $bytes);
        $zip = new ZipArchive;
        $this->assertTrue($zip->open($path));
        $sheet = $zip->getFromName('xl/worksheets/sheet1.xml');
        $styles = $zip->getFromName('xl/styles.xml');
        $zip->close();
        unlink($path);

        $this->assertStringContainsString('<c r="A1" t="inlineStr" s="5">', $sheet);
        $this->assertStringContainsString('<c r="B1" t="inlineStr">', $sheet);
        $this->assertStringContainsString('quotePrefix="1"', $styles);
        $this->assertSame(['a b c d  e  and a very long nam'], array_keys(XlsxReader::sheets($bytes)));
    }
}
