// Softech Print Agent. For now it prints one file at a time, from its window or from the command line; taking orders
// from the shop's software comes next.
//
//   PrintAgent.exe                      opens the test window
//   PrintAgent.exe printers             lists the printers of this PC
//   PrintAgent.exe print FILE --printer NAME [--copies N] [--colour] [--both-sides] [--paper A4] [--pages 1-2,4]
//                                       [--limit N] [--to-file OUT.pdf]
using System;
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
            if (args.Length == 0)
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new TestWindow());
                return 0;
            }

            var code = 1;
            // The PDF renderer is waited for, which the thread of a window must not do.
            var worker = new Thread(delegate() { code = Command(args); });
            worker.Start();
            worker.Join();
            return code;
        }

        private static int Command(string[] args)
        {
            try
            {
                Console.OutputEncoding = Encoding.UTF8;
            }
            catch (System.IO.IOException)
            {
                // There is no console to set.
            }

            try
            {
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
                Console.WriteLine("Use: PrintAgent.exe [printers | print FILE --printer NAME ...]");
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
