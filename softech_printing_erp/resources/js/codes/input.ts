export type CodeFormat = 'qr' | 'code128' | 'ean13';
export type CodeIssue = 'empty' | 'qrLength' | 'code128Characters' | 'code128Length' | 'eanDigits' | 'eanCheckDigit';

export const codeFormats: CodeFormat[] = ['qr', 'code128', 'ean13'];
export const qrByteLimit = 600;
export const code128Limit = 48;

export function prepareCode(format: CodeFormat, input: string): { text: string } | { issue: CodeIssue } {
    if (!input.trim()) return { issue: 'empty' };

    if (format === 'qr') {
        if (new TextEncoder().encode(input).length > qrByteLimit) return { issue: 'qrLength' };
        return { text: input };
    }

    if (format === 'code128') {
        if (input.length > code128Limit) return { issue: 'code128Length' };
        if (/[^ -~]/.test(input)) return { issue: 'code128Characters' };
        return { text: input };
    }

    const digits = input.trim().replace(/[০-৯]/g, (digit) => String('০১২৩৪৫৬৭৮৯'.indexOf(digit)));
    if (!/^[0-9]{12,13}$/.test(digits)) return { issue: 'eanDigits' };
    const sum = Array.from(digits.slice(0, 12)).reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
    const checkDigit = (10 - (sum % 10)) % 10;
    const verified = digits.slice(0, 12) + checkDigit;
    if (digits.length === 13 && digits !== verified) return { issue: 'eanCheckDigit' };
    return { text: verified };
}
