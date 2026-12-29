// Softech Print Agent: prints the shop's auto print orders without anyone pressing anything.
//
//   PrintAgent.exe                      opens the window ("tray": starts by the clock without showing it)
//   PrintAgent.exe connect URL CODE     connects this PC with a code from the shop's software
//   PrintAgent.exe set [--mono NAME] [--colour NAME] [--to-folder DIR]
//   PrintAgent.exe once                 asks for one order, prints it and ends
//   PrintAgent.exe printers             lists the printers of this PC
//   PrintAgent.exe print FILE --printer NAME [--copies N] [--colour] [--both-sides] [--paper A4] [--pages 1-2,4]
//                                       [--limit N] [--to-file OUT.pdf]
using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace Softech.PrintAgent
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            if (args.Length == 0 || args[0] == "tray")
            {
                return Window(args.Length > 0);
            }

            var code = 1;
            // The PDF renderer is waited for, which the thread of a window must not do.
            var worker = new Thread(delegate() { code = Command(args); });
            worker.Start();
            worker.Join();
            return code;
        }

        private static int Window(bool hidden)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool first;
            // Two agents on one PC would take two orders at once and mix their notes.
            using (new Mutex(true, "Local\\SoftechPrintAgent", out first))
            {
                if (!first)
                {
                    if (!hidden) MessageBox.Show("Print Agent আগেই চালু আছে। ঘড়ির পাশের icon দেখুন।", "Softech Print Agent");
                    return 0;
                }
                ClearLeftovers();
                var window = new MainWindow();
                if (!hidden) window.Show();
                Application.Run();
                return 0;
            }
        }

        /// <summary>Customers' files left behind by a power cut in the middle of an order.</summary>
        private static void ClearLeftovers()
        {
            try
            {
                Directory.Delete(Path.Combine(Path.GetTempPath(), "SoftechPrintAgent"), true);
            }
            catch (IOException)
            {
            }
            catch (UnauthorizedAccessException)
            {
            }
        }

        private static int Command(string[] args)
        {
            // A window program has no console of its own whose code page could be set; written as UTF-8 whatever reads it.
            Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });

            try
            {
                if (args[0] == "connect" && args.Length == 3)
                {
                    var settings = Worker.Connect(args[1], args[2]);
                    Console.WriteLine("connected: " + settings.Shop + " | " + settings.Branch + " | " + settings.Name);
                    return 0;
                }
                if (args[0] == "set")
                {
                    var settings = Settings.Load();
                    for (var at = 1; at + 1 < args.Length; at += 2)
                    {
                        switch (args[at])
                        {
                            case "--mono": settings.Mono = args[at + 1]; break;
                            case "--colour": settings.Colour = args[at + 1]; break;
                            case "--to-folder": settings.ToFolder = args[at + 1].Length == 0 ? null : Path.GetFullPath(args[at + 1]); break;
                            default: throw new ArgumentException("Unknown option: " + args[at]);
                        }
                    }
                    settings.Save();
                    return 0;
                }
                if (args[0] == "once")
                {
                    var worker = new Worker();
                    worker.Said += Console.WriteLine;
                    Console.WriteLine(worker.Cycle() ? "handled an order" : "no order");
                    return 0;
                }
                if (args[0] == "printers")
                {
                    foreach (var info in PrintEngine.Printers())
                    {
                        Console.WriteLine(info.Name + (info.Default ? " [default]" : "") + " | colour: " + (info.Colour ? "yes" : "no")
                            + " | both sides: " + (info.BothSides ? "yes" : "no"));
                    }
                    return 0;
                }
                if (args[0] == "print" && args.Length >= 2)
                {
                    var order = new PrintOrder { File = args[1] };
                    for (var at = 2; at < args.Length; at++)
                    {
                        switch (args[at])
                        {
                            case "--colour": order.Colour = true; break;
                            case "--both-sides": order.BothSides = true; break;
                            case "--printer": order.Printer = args[++at]; break;
                            case "--copies": order.Copies = int.Parse(args[++at]); break;
                            case "--paper": order.Paper = args[++at]; break;
                            case "--pages": order.Pages = args[++at]; break;
                            case "--limit": order.PageLimit = int.Parse(args[++at]); break;
                            case "--to-file": order.ToFile = args[++at]; break;
                            default: throw new ArgumentException("Unknown option: " + args[at]);
                        }
                    }
                    var done = PrintEngine.Print(order);
                    Console.WriteLine("sent: " + done.PrintedPages + " pages on " + done.Sheets + " sheets (the file has " + done.DocumentPages + ")");
                    return 0;
                }
                Console.WriteLine("Use: PrintAgent.exe [tray | connect URL CODE | set ... | once | printers | print FILE --printer NAME ...]");
                return 1;
            }
            catch (PrintRefused refused)
            {
                Console.WriteLine("refused (" + refused.Code + "): " + refused.Message);
                return 2;
            }
            catch (Exception error)
            {
                Console.WriteLine("error: " + error.Message);
                return 1;
            }
        }
    }
}
