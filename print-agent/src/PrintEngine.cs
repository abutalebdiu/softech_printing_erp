// M14 (FR 14-10, 14-13): puts one received file on paper with no print window. A PDF is drawn by the renderer built
// into Windows and a picture by its codecs; each page is then sent to the chosen printer as an image, so nothing in a
// customer's file is ever run.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Printing;
using System.IO;
using System.Text.RegularExpressions;
using Windows.Data.Pdf;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace Softech.PrintAgent
{
    /// <summary>What to print and how. The copies of a file come out one after another.</summary>
    public sealed class PrintOrder
    {
        public string File;
        public string Printer;
        public int Copies = 1;
        public bool Colour;
        public bool BothSides;
        public string Paper = "A4";
        /// <summary>Such as "1-2,4"; empty prints every page.</summary>
        public string Pages = "";
        public string Title;
        /// <summary>More pages than this, counted over all copies, are not printed without a person. 0 is no limit.</summary>
        public int PageLimit;
        /// <summary>For testing: write what would go to paper into this file.</summary>
        public string ToFile;
    }

    public sealed class PrintOutcome
    {
        public int DocumentPages;
        public int PrintedPages;
        public int Sheets;
    }

    /// <summary>Why a file was not printed. The code goes to the shop's screen, the message is shown on this PC.</summary>
    public sealed class PrintRefused : Exception
    {
        public readonly string Code;

        public PrintRefused(string code, string message) : base(message)
        {
            Code = code;
        }
    }

    public sealed class PrinterInfo
    {
        public string Name;
        public bool Colour;
        public bool BothSides;
        public bool Default;
    }

    public static class PrintEngine
    {
        public const int MaxCopies = 99;
        private const int DotsPerInch = 200;
        private static readonly Dictionary<string, Size> Papers = new Dictionary<string, Size>
        {
            // Hundredths of an inch, as Windows measures paper.
            { "A4", new Size(827, 1169) }, { "A3", new Size(1169, 1654) }, { "Legal", new Size(850, 1400) }, { "4x6", new Size(400, 600) },
        };

        public static List<PrinterInfo> Printers()
        {
            var list = new List<PrinterInfo>();
            foreach (string name in PrinterSettings.InstalledPrinters)
            {
                var settings = new PrinterSettings { PrinterName = name };
                list.Add(new PrinterInfo { Name = name, Colour = settings.SupportsColor, BothSides = settings.CanDuplex, Default = settings.IsDefaultPrinter });
            }
            return list;
        }

        /// <summary>A "printer" that writes a file or sends a fax: it opens a window and waits, with nobody there to answer.</summary>
        public static bool NotPaper(string name)
        {
            return Regex.IsMatch(name ?? "", @"print to pdf|xps document writer|onenote|adobe pdf|cutepdf|dopdf|pdf24|pdfcreator|bullzip|foxit|nitro pdf|\bfax\b",
                RegexOptions.IgnoreCase);
        }

        /// <summary>
        /// Prints the file, or throws <see cref="PrintRefused"/>. With any code but "unsure" nothing has been sent; "unsure"
        /// says it stopped part of the way, so that some of it may be on paper.
        /// </summary>
        public static PrintOutcome Print(PrintOrder order)
        {
            if (order.Copies < 1 || order.Copies > MaxCopies) throw new PrintRefused("failed", "Copies must be from 1 to " + MaxCopies + ".");
            Size size;
            if (!Papers.TryGetValue(order.Paper, out size)) throw new PrintRefused("no_paper", "Unknown paper: " + order.Paper);
            var settings = new PrinterSettings { PrinterName = order.Printer };
            if (string.IsNullOrEmpty(order.Printer) || !settings.IsValid) throw new PrintRefused("no_printer", "No such printer: " + order.Printer);
            var toFile = order.ToFile != null;
            if (!toFile && NotPaper(order.Printer)) throw new PrintRefused("no_printer", "This one does not put anything on paper: " + order.Printer);
            if (order.Colour && !settings.SupportsColor) throw new PrintRefused("no_colour", "This printer prints only black and white.");
            // A file has no sides; the blank backs are still put in, so that a test shows what paper would get.
            if (order.BothSides && !toFile && !settings.CanDuplex) throw new PrintRefused("no_duplex", "This printer cannot print on both sides.");
            var paper = PaperOf(settings, size);
            if (paper == null) throw new PrintRefused("no_paper", "This printer has no " + order.Paper + " paper.");

            using (var source = Open(order.File))
            {
                var pages = ChosenPages(order.Pages, source.Pages);
                if (pages == null) throw new PrintRefused("bad_pages", "The pages asked for are not in this file: " + order.Pages);
                if (order.PageLimit > 0 && pages.Count * order.Copies > order.PageLimit)
                {
                    throw new PrintRefused("too_many_pages", pages.Count * order.Copies + " pages is over the limit of " + order.PageLimit + ".");
                }
                var sequence = Sequence(pages, order.Copies, order.BothSides);
                var longSide = (int)Math.Round(Math.Max(size.Width, size.Height) / 100.0 * DotsPerInch);
                using (var document = new PrintDocument())
                {
                    document.PrinterSettings = settings;
                    // The standard one shows no progress window.
                    document.PrintController = new StandardPrintController();
                    document.DocumentName = order.Title ?? Path.GetFileName(order.File);
                    settings.Copies = 1;
                    if (settings.CanDuplex) settings.Duplex = order.BothSides ? Duplex.Vertical : Duplex.Simplex;
                    if (toFile)
                    {
                        settings.PrintToFile = true;
                        settings.PrintFileName = Path.GetFullPath(order.ToFile);
                    }
                    document.DefaultPageSettings = new PageSettings(settings) { PaperSize = paper, Color = order.Colour, Landscape = false };
                    var at = 0;
                    Exception broken = null;
                    document.PrintPage += delegate(object sender, PrintPageEventArgs e)
                    {
                        try
                        {
                            if (sequence[at] > 0)
                            {
                                using (var image = source.Draw(sequence[at], longSide)) Place(e, image, source.Photo, !order.Colour);
                            }
                            e.HasMorePages = ++at < sequence.Count;
                        }
                        catch (Exception error)
                        {
                            broken = error;
                            e.Cancel = true;
                        }
                    };
                    try
                    {
                        document.Print();
                    }
                    catch (Exception error)
                    {
                        if (at == 0) throw;
                        throw new PrintRefused("unsure", "Stopped after " + at + " of " + sequence.Count + " sides: " + error.Message);
                    }
                    // Pages already handed to the printer may come out although the job was cancelled.
                    if (broken != null) throw new PrintRefused(at == 0 ? "failed" : "unsure", "A page could not be drawn: " + broken.Message);
                }
                return new PrintOutcome
                {
                    DocumentPages = source.Pages,
                    PrintedPages = pages.Count * order.Copies,
                    Sheets = (order.BothSides ? (pages.Count + 1) / 2 : pages.Count) * order.Copies,
                };
            }
        }

        /// <summary>How many pages the file has; a picture has one. Throws <see cref="PrintRefused"/> when it cannot be read.</summary>
        public static int PageCount(string path)
        {
            using (var source = Open(path)) return source.Pages;
        }

        /// <summary>The pages asked for, in order and once each; every page when nothing is said; null when it names none.</summary>
        public static List<int> ChosenPages(string range, int total)
        {
            var text = Regex.Replace(range ?? "", @"\s+", "");
            var wanted = new bool[total + 1];
            if (text.Length == 0)
            {
                for (var page = 1; page <= total; page++) wanted[page] = true;
            }
            else
            {
                if (!Regex.IsMatch(text, @"\A[0-9]{1,6}(-[0-9]{1,6})?(,[0-9]{1,6}(-[0-9]{1,6})?)*\z")) return null;
                foreach (var part in text.Split(','))
                {
                    var ends = part.Split('-');
                    var from = int.Parse(ends[0]);
                    var to = ends.Length > 1 ? int.Parse(ends[1]) : from;
                    for (var page = Math.Max(1, from); page <= Math.Min(to, total); page++) wanted[page] = true;
                }
            }
            var chosen = new List<int>();
            for (var page = 1; page <= total; page++)
            {
                if (wanted[page]) chosen.Add(page);
            }
            return chosen.Count == 0 ? null : chosen;
        }

        /// <summary>
        /// Every page as it goes to the printer. On both sides of the paper, a copy with an odd number of pages is followed
        /// by a blank (0), so that the next copy does not start on the back of its last sheet.
        /// </summary>
        public static List<int> Sequence(List<int> pages, int copies, bool bothSides)
        {
            var sequence = new List<int>();
            for (var copy = 0; copy < copies; copy++)
            {
                sequence.AddRange(pages);
                if (bothSides && pages.Count % 2 == 1) sequence.Add(0);
            }
            if (sequence[sequence.Count - 1] == 0) sequence.RemoveAt(sequence.Count - 1);
            return sequence;
        }

        private static PaperSize PaperOf(PrinterSettings settings, Size wanted)
        {
            foreach (PaperSize paper in settings.PaperSizes)
            {
                // A few hundredths either way: drivers round millimetres differently.
                if (Math.Abs(paper.Width - wanted.Width) <= 5 && Math.Abs(paper.Height - wanted.Height) <= 5) return paper;
            }
            return null;
        }

        /// <summary>One page on the sheet: upright, as large as the printer can print, in the middle.</summary>
        private static void Place(PrintPageEventArgs e, Bitmap image, bool photo, bool grey)
        {
            if (image.Width > image.Height) image.RotateFlip(RotateFlipType.Rotate90FlipNone);
            // The drawing starts at the corner of what the printer can reach.
            var area = e.PageSettings.PrintableArea;
            var margin = photo ? 20f : 0f;
            var width = area.Width - 2 * margin;
            var height = area.Height - 2 * margin;
            var scale = Math.Min(width / image.Width, height / image.Height);
            var target = new Rectangle(
                (int)Math.Round(margin + (width - image.Width * scale) / 2), (int)Math.Round(margin + (height - image.Height * scale) / 2),
                (int)Math.Round(image.Width * scale), (int)Math.Round(image.Height * scale));
            e.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            e.Graphics.PageUnit = GraphicsUnit.Display;
            using (var attributes = new ImageAttributes())
            {
                if (grey)
                {
                    // Black and white is made here, so that it does not depend on the printer's own setting.
                    attributes.SetColorMatrix(new ColorMatrix(new[]
                    {
                        new[] { 0.299f, 0.299f, 0.299f, 0f, 0f }, new[] { 0.587f, 0.587f, 0.587f, 0f, 0f }, new[] { 0.114f, 0.114f, 0.114f, 0f, 0f },
                        new[] { 0f, 0f, 0f, 1f, 0f }, new[] { 0f, 0f, 0f, 0f, 1f },
                    }));
                }
                e.Graphics.DrawImage(image, target, 0, 0, image.Width, image.Height, GraphicsUnit.Pixel, attributes);
            }
        }

        private interface ISource : IDisposable
        {
            int Pages { get; }
            bool Photo { get; }
            /// <summary>A new bitmap of the page, which the caller disposes of.</summary>
            Bitmap Draw(int page, int longSide);
        }

        private static ISource Open(string path)
        {
            try
            {
                var bytes = System.IO.File.ReadAllBytes(path);
                var pdf = bytes.Length > 4 && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F';
                return pdf ? (ISource)new PdfSource(bytes) : new PictureSource(bytes);
            }
            catch (Exception error)
            {
                throw new PrintRefused("unreadable", "The file cannot be read (damaged, or a PDF with a password): " + error.Message.Trim());
            }
        }

        private sealed class PdfSource : ISource
        {
            private readonly InMemoryRandomAccessStream stream;
            private readonly PdfDocument document;

            public PdfSource(byte[] bytes)
            {
                stream = WinRt.Stream(bytes);
                document = WinRt.Result(PdfDocument.LoadFromStreamAsync(stream));
                if (document.PageCount == 0) throw new InvalidDataException("no pages");
            }

            public int Pages { get { return (int)document.PageCount; } }

            public bool Photo { get { return false; } }

            public Bitmap Draw(int page, int longSide)
            {
                using (var source = document.GetPage((uint)(page - 1)))
                using (var output = new InMemoryRandomAccessStream())
                {
                    var scale = longSide / Math.Max(source.Size.Width, source.Size.Height);
                    var options = new PdfPageRenderOptions
                    {
                        DestinationWidth = (uint)Math.Max(1, Math.Round(source.Size.Width * scale)),
                        DestinationHeight = (uint)Math.Max(1, Math.Round(source.Size.Height * scale)),
                    };
                    WinRt.Wait((Windows.Foundation.IAsyncInfo)source.RenderToStreamAsync(output, options));
                    using (var drawn = Image.FromStream(WinRt.Bytes(output))) return new Bitmap(drawn);
                }
            }

            public void Dispose()
            {
                stream.Dispose();
            }
        }

        private sealed class PictureSource : ISource
        {
            private readonly Bitmap picture;

            public PictureSource(byte[] bytes)
            {
                using (var stream = WinRt.Stream(bytes))
                using (var output = new InMemoryRandomAccessStream())
                {
                    var decoder = WinRt.Result(BitmapDecoder.CreateAsync(stream));
                    // Turned the way the camera held it, as every screen shows it.
                    var pixels = WinRt.Result(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied,
                        new BitmapTransform(), ExifOrientationMode.RespectExifOrientation, ColorManagementMode.ColorManageToSRgb));
                    var encoder = WinRt.Result(BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, output));
                    encoder.SetSoftwareBitmap(pixels);
                    WinRt.Wait((Windows.Foundation.IAsyncInfo)encoder.FlushAsync());
                    using (var decoded = Image.FromStream(WinRt.Bytes(output))) picture = new Bitmap(decoded);
                }
            }

            public int Pages { get { return 1; } }

            public bool Photo { get { return true; } }

            public Bitmap Draw(int page, int longSide)
            {
                var scale = Math.Min(1.0, (double)longSide / Math.Max(picture.Width, picture.Height));
                var sized = new Bitmap(Math.Max(1, (int)Math.Round(picture.Width * scale)), Math.Max(1, (int)Math.Round(picture.Height * scale)));
                using (var graphics = Graphics.FromImage(sized))
                {
                    // White under a picture with see-through parts.
                    graphics.Clear(Color.White);
                    graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    graphics.DrawImage(picture, 0, 0, sized.Width, sized.Height);
                }
                return sized;
            }

            public void Dispose()
            {
                picture.Dispose();
            }
        }
    }
}
