// Prints into files through "Microsoft Print to PDF", then reads the files back and looks at what would be on paper.
// Run with "build.cmd test". No paper is used.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Printing;
using System.IO;
using System.Runtime.Serialization;
using System.Threading;
using Windows.Data.Pdf;
using Windows.Storage.Streams;

namespace Softech.PrintAgent
{
    internal static class SelfTest
    {
        private const string FilePrinter = "Microsoft Print to PDF";
        private static string folder;
        private static int failed;

        private static int Main(string[] args)
        {
            folder = Path.GetFullPath(args[0]);
            Directory.CreateDirectory(folder);
            foreach (var old in Directory.GetFiles(folder)) File.Delete(old);

            var document = Sample();
            var picture = At("wide.png");
            using (var image = Halves(600, 400)) image.Save(picture, ImageFormat.Png);
            var photo = At("turned.jpg");
            SaveTurned(photo);

            Check("black and white, chosen pages", delegate
            {
                var sheets = Printed(new PrintOrder { File = document, Pages = "1-2,4" });
                Same(sheets.Count, 3, "sheets");
                foreach (var sheet in sheets) That(sheet.Ink && sheet.Colour < 12, "a page is not black and white");
                That(Math.Abs(sheets[0].Width / sheets[0].Height - 210.0 / 297) < 0.01, "the paper is not A4");
            });
            Check("colour, two copies on both sides", delegate
            {
                var sheets = Printed(new PrintOrder { File = document, Pages = "1", Copies = 2, Colour = true, BothSides = true });
                Same(sheets.Count, 3, "sides");
                That(sheets[0].Colour > 150 && sheets[2].Colour > 150, "the colour is lost");
                That(!sheets[1].Ink, "the back of the first copy is not blank");
            });
            Check("a wide picture is turned to stand upright", delegate
            {
                var sheets = Printed(new PrintOrder { File = picture, Colour = true });
                Same(sheets.Count, 1, "sheets");
                That(IsRed(sheets[0].At(0.5, 0.25)) && IsBlue(sheets[0].At(0.5, 0.75)), "not turned a quarter to the right");
            });
            Check("a phone photo is turned the way it was taken", delegate
            {
                var sheets = Printed(new PrintOrder { File = photo, Colour = true });
                That(IsBlue(sheets[0].At(0.5, 0.25)) && IsRed(sheets[0].At(0.5, 0.75)), "the camera's orientation was not followed");
            });
            Check("Legal paper", delegate
            {
                var sheets = Printed(new PrintOrder { File = picture, Paper = "Legal" });
                That(Math.Abs(sheets[0].Width / sheets[0].Height - 8.5 / 14) < 0.01, "the paper is not Legal");
            });
            Refuses("too many pages wait for a person", "too_many_pages", new PrintOrder { File = document, Copies = 2, PageLimit = 7 });
            Refuses("pages the file does not have", "bad_pages", new PrintOrder { File = document, Pages = "9" });
            File.WriteAllText(At("broken.pdf"), "%PDF-1.4\nnot really a document\n%%EOF\n");
            Refuses("a file that cannot be read", "unreadable", new PrintOrder { File = At("broken.pdf") });
            Refuses("a printer that is not there", "no_printer", new PrintOrder { File = document, Printer = "No such printer" });
            Refuses("a file writer is not printed to unless asked for a file", "no_printer", new PrintOrder { File = document }, false);
            Check("what does not put anything on paper", delegate
            {
                foreach (var name in new[] { FilePrinter, "Microsoft XPS Document Writer", "Fax", "OneNote (Desktop)", "HP LaserJet M404 (FAX)" })
                {
                    That(PrintEngine.NotPaper(name), name + " is taken for a printer");
                }
                foreach (var name in new[] { "HP LaserJet Pro M404", "Canon LBP6230", "Canon Generic Plus XPS" })
                {
                    That(!PrintEngine.NotPaper(name), name + " is not taken for a printer");
                }
            });
            Check("the order of pages", delegate
            {
                Same(string.Join(" ", PrintEngine.Sequence(new List<int> { 1, 2, 3 }, 2, false)), "1 2 3 1 2 3", "one side");
                Same(string.Join(" ", PrintEngine.Sequence(new List<int> { 1, 2, 3 }, 2, true)), "1 2 3 0 1 2 3", "both sides");
                That(PrintEngine.ChosenPages("2-9", 3).Count == 2 && PrintEngine.ChosenPages("3-1", 4) == null, "page ranges");
            });

            Console.WriteLine(failed == 0 ? "All passed." : failed + " failed.");
            return failed == 0 ? 0 : 1;
        }

        private static string At(string name)
        {
            return Path.Combine(folder, name);
        }

        /// <summary>A four page document with colour on every page.</summary>
        private static string Sample()
        {
            var path = At("sample.pdf");
            var colours = new[] { Color.Red, Color.Green, Color.Blue, Color.Purple };
            var page = 0;
            using (var document = new PrintDocument())
            {
                document.PrinterSettings.PrinterName = FilePrinter;
                document.PrinterSettings.PrintToFile = true;
                document.PrinterSettings.PrintFileName = path;
                document.PrintController = new StandardPrintController();
                document.PrintPage += delegate(object sender, PrintPageEventArgs e)
                {
                    using (var brush = new SolidBrush(colours[page])) e.Graphics.FillRectangle(brush, 60, 60, 600, 300);
                    using (var font = new Font("Arial", 60)) e.Graphics.DrawString("PAGE " + (page + 1), font, Brushes.Black, 60, 450);
                    e.HasMorePages = ++page < colours.Length;
                };
                document.Print();
            }
            WaitFor(path);
            return path;
        }

        /// <summary>Red on the left, blue on the right.</summary>
        private static Bitmap Halves(int width, int height)
        {
            var image = new Bitmap(width, height);
            using (var graphics = Graphics.FromImage(image))
            {
                graphics.FillRectangle(Brushes.Red, 0, 0, width / 2, height);
                graphics.FillRectangle(Brushes.Blue, width / 2, 0, width / 2, height);
            }
            return image;
        }

        /// <summary>Stored lying down and marked "turn me a quarter to the left", as a phone held sideways does.</summary>
        private static void SaveTurned(string path)
        {
            using (var image = Halves(400, 200))
            {
                var mark = (PropertyItem)FormatterServices.GetUninitializedObject(typeof(PropertyItem));
                mark.Id = 0x0112;
                mark.Type = 3;
                mark.Len = 2;
                mark.Value = new byte[] { 8, 0 };
                image.SetPropertyItem(mark);
                image.Save(path, ImageFormat.Jpeg);
            }
        }

        private sealed class Sheet
        {
            public double Width;
            public double Height;
            public int Colour;
            public bool Ink;
            public Bitmap Picture;

            public Color At(double across, double down)
            {
                return Picture.GetPixel((int)(Picture.Width * across), (int)(Picture.Height * down));
            }
        }

        private static List<Sheet> Printed(PrintOrder order)
        {
            var output = At("out-" + Guid.NewGuid().ToString("N") + ".pdf");
            order.Printer = order.Printer ?? FilePrinter;
            order.ToFile = output;
            PrintEngine.Print(order);
            WaitFor(output);

            var sheets = new List<Sheet>();
            using (var stream = WinRt.Stream(File.ReadAllBytes(output)))
            {
                var document = WinRt.Result(PdfDocument.LoadFromStreamAsync(stream));
                for (uint index = 0; index < document.PageCount; index++)
                {
                    using (var page = document.GetPage(index))
                    using (var drawn = new InMemoryRandomAccessStream())
                    {
                        WinRt.Wait((Windows.Foundation.IAsyncInfo)page.RenderToStreamAsync(drawn, new PdfPageRenderOptions { DestinationWidth = 200 }));
                        var picture = new Bitmap(Image.FromStream(WinRt.Bytes(drawn)));
                        var sheet = new Sheet { Width = page.Size.Width, Height = page.Size.Height, Picture = picture };
                        for (var x = 0; x < picture.Width; x++)
                        {
                            for (var y = 0; y < picture.Height; y++)
                            {
                                var dot = picture.GetPixel(x, y);
                                var lowest = Math.Min(dot.R, Math.Min(dot.G, dot.B));
                                sheet.Colour = Math.Max(sheet.Colour, Math.Max(dot.R, Math.Max(dot.G, dot.B)) - lowest);
                                sheet.Ink |= lowest < 250;
                            }
                        }
                        sheets.Add(sheet);
                    }
                }
            }
            return sheets;
        }

        /// <summary>Windows writes the file after the job is accepted, so wait until it is whole.</summary>
        private static void WaitFor(string path)
        {
            long last = -1;
            for (var tries = 0; tries < 200; tries++)
            {
                Thread.Sleep(150);
                var size = File.Exists(path) ? new FileInfo(path).Length : 0;
                if (size > 0 && size == last)
                {
                    try
                    {
                        using (File.Open(path, FileMode.Open, FileAccess.Read, FileShare.None)) return;
                    }
                    catch (IOException)
                    {
                        // Still being written.
                    }
                }
                last = size;
            }
            throw new TimeoutException("Nothing was written to " + path);
        }

        private static bool IsRed(Color dot)
        {
            return dot.R > 180 && dot.B < 90;
        }

        private static bool IsBlue(Color dot)
        {
            return dot.B > 180 && dot.R < 90;
        }

        private static void That(bool right, string wrong)
        {
            if (!right) throw new Exception(wrong);
        }

        private static void Same<T>(T actual, T expected, string what)
        {
            That(EqualityComparer<T>.Default.Equals(actual, expected), what + ": " + actual + ", not " + expected);
        }

        private static void Check(string name, Action test)
        {
            try
            {
                test();
                Console.WriteLine("ok    " + name);
            }
            catch (Exception error)
            {
                failed++;
                Console.WriteLine("FAIL  " + name + ": " + error.Message);
            }
        }

        private static void Refuses(string name, string code, PrintOrder order, bool intoFile = true)
        {
            Check(name, delegate
            {
                order.Printer = order.Printer ?? FilePrinter;
                order.ToFile = intoFile ? At("refused.pdf") : null;
                try
                {
                    PrintEngine.Print(order);
                }
                catch (PrintRefused refused)
                {
                    Same(refused.Code, code, "reason");
                    return;
                }
                throw new Exception("it was printed");
            });
        }
    }
}
