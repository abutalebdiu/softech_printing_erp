// M14 (FR 14-10, 14-13): asks the server for the next auto print order, prints it and says what became of each file.
// Nothing is printed twice by itself: before a file goes to the printer it is noted as "may be on paper", and only a
// person sends such a file again.
using System;
using System.Collections.Generic;
using System.Drawing.Printing;
using System.IO;
using System.Net;
using System.Threading;

namespace Softech.PrintAgent
{
    internal sealed class Worker
    {
        private const int AskEvery = 5000;
        private const int StillHere = 15000;
        private readonly AutoResetEvent wake = new AutoResetEvent(false);
        private volatile bool stopping;
        private volatile bool held;
        private string last = "";

        /// <summary>Something new to show. Comes on the worker's own thread.</summary>
        public event Action<string> Said;

        /// <summary>This PC takes no new order, though it stays connected.</summary>
        public bool Held
        {
            get { return held; }
            set
            {
                held = value;
                wake.Set();
            }
        }

        public void Start()
        {
            var thread = new Thread(delegate()
            {
                while (!stopping)
                {
                    var busy = false;
                    try
                    {
                        busy = Cycle();
                    }
                    catch (Exception error)
                    {
                        Say("সমস্যা: " + error.Message);
                    }
                    // After an order the next one is asked for at once.
                    if (!busy) wake.WaitOne(AskEvery);
                }
            }) { IsBackground = true };
            thread.Start();
        }

        public void Stop()
        {
            stopping = true;
            wake.Set();
        }

        public void Wake()
        {
            wake.Set();
        }

        public static Settings Connect(string address, string code)
        {
            var server = new Server(address, null);
            var paired = server.Post<Paired>("pair", new { code = code, printers = Printers(Settings.Load()) });
            var settings = Settings.Load();
            settings.Server = address.Trim();
            settings.KeepToken(paired.token);
            settings.Name = paired.name;
            settings.Shop = paired.shop;
            settings.Branch = paired.branch;
            settings.Save();
            return settings;
        }

        /// <summary>One question to the server and whatever follows from the answer; true when an order was handled.</summary>
        public bool Cycle()
        {
            var settings = Settings.Load();
            var token = settings.Token();
            if (token == null)
            {
                Say("যুক্ত করা হয়নি। দোকানের software থেকে কোড নিয়ে যুক্ত করুন।");
                return false;
            }
            try
            {
                var server = new Server(settings.Server, token);
                Flush(server);
                if (Held)
                {
                    server.Post<Reply>("ping", null);
                    Say("এই PC থামানো আছে।");
                    return false;
                }
                // An order taken with no printer to give it to would only wait at the shop for a person.
                if (string.IsNullOrEmpty(settings.Mono) && string.IsNullOrEmpty(settings.Colour))
                {
                    server.Post<Reply>("ping", null);
                    Say("প্রিন্টার বাছা নেই। আগে প্রিন্টার বেছে নিন, তারপর অর্ডার আসবে।");
                    return false;
                }
                var reply = server.Post<Reply>("poll", new { printers = Printers(settings) });
                if (reply.order == null)
                {
                    Say(reply.paused ? "দোকানের স্ক্রিন থেকে প্রিন্ট থামানো আছে।" : "অর্ডারের অপেক্ষায়।");
                    return false;
                }
                Handle(server, settings, reply.order);
                return true;
            }
            catch (ServerRefused refused)
            {
                Say(refused.Status == 401
                    ? "server এই PC-কে চিনছে না। দোকানের প্যাকেজ চালু আছে কিনা দেখুন। PC বাদ দেওয়া হয়ে থাকলে নতুন কোড দিয়ে আবার যুক্ত করুন।"
                    : "server থেকে সমস্যা এসেছে (" + refused.Status + ")। আবার চেষ্টা হবে।");
            }
            catch (WebException)
            {
                Say("server-এ পৌঁছানো যাচ্ছে না। internet দেখুন। আবার চেষ্টা হবে।");
            }
            catch (IOException error)
            {
                Say("সমস্যা: " + error.Message);
            }
            return false;
        }

        private static object Printers(Settings settings)
        {
            var names = new List<string>();
            foreach (string name in PrinterSettings.InstalledPrinters)
            {
                if (names.Count < 40) names.Add(name);
            }
            return new { all = names, mono = settings.Mono, colour = settings.Colour };
        }

        private sealed class Ready
        {
            public Job Job;
            public string File;
            public int Pages;
        }

        private void Handle(Server server, Settings settings, Order order)
        {
            Say("টোকেন " + order.number + ": অর্ডার পাওয়া গেছে (" + order.jobs.Count + " টা ফাইল)।");
            // Until a file goes to the printer, the truth about it is that it was not touched.
            foreach (var job in order.jobs) Journal.Put(new Report { Job = job.id, Status = "released" });
            var folder = Path.Combine(Path.GetTempPath(), "SoftechPrintAgent", Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(folder);
            var beat = new Timer(delegate
            {
                try
                {
                    server.Post<Reply>("ping", null);
                }
                catch (Exception)
                {
                    // The next call says what is wrong.
                }
            }, null, StillHere, StillHere);
            try
            {
                var ready = new List<Ready>();
                var total = 0;
                foreach (var job in order.jobs)
                {
                    try
                    {
                        var file = Fetch(server, job, folder);
                        var chosen = PrintEngine.ChosenPages(job.range, PrintEngine.PageCount(file));
                        if (chosen == null) throw new PrintRefused("bad_pages", "");
                        total += chosen.Count * job.copies;
                        ready.Add(new Ready { Job = job, File = file, Pages = chosen.Count });
                    }
                    catch (PrintRefused refused)
                    {
                        Hold(server, order, job, refused.Code);
                    }
                    catch (ServerRefused refused)
                    {
                        // Busy or down for a moment: the order goes back as it was and is asked for again.
                        if (refused.Status == 401 || refused.Status == 429 || (refused.Status >= 502 && refused.Status <= 504)) throw;
                        Hold(server, order, job, "failed");
                    }
                }
                if (order.pageLimit > 0 && total > order.pageLimit)
                {
                    foreach (var item in ready) Hold(server, order, item.Job, "too_many_pages");
                    return;
                }
                foreach (var item in ready)
                {
                    // Asked before each file, so that "stop all printing" works in the middle of an order too.
                    if (Held || server.Post<Reply>("ping", null).paused)
                    {
                        Say("টোকেন " + order.number + ": থামানো হয়েছে, বাকি ফাইল ফেরত গেল।");
                        Tell(server, new Report { Job = item.Job.id, Status = "released" });
                        continue;
                    }
                    Print(server, settings, order, item);
                }
            }
            finally
            {
                beat.Dispose();
                try
                {
                    Directory.Delete(folder, true);
                }
                catch (IOException)
                {
                    // Something still has a file open; the folder is cleared at the next start.
                }
                catch (UnauthorizedAccessException)
                {
                }
            }
        }

        private static string Fetch(Server server, Job job, string folder)
        {
            // Named by us: the customer's own file name never becomes a path here.
            var path = Path.Combine(folder, "job-" + job.id + (job.kind == "pdf" ? ".pdf" : ".img"));
            server.Download(job.id, path);
            var verdict = Defender.Check(path);
            if (verdict == Verdict.Threat) throw new PrintRefused("threat", "");
            if (verdict == Verdict.Unknown && job.unscanned) throw new PrintRefused("not_scanned", "");
            return path;
        }

        private void Print(Server server, Settings settings, Order order, Ready item)
        {
            var job = item.Job;
            var printer = job.colour ? settings.Colour : settings.Mono;
            if (string.IsNullOrEmpty(printer))
            {
                Hold(server, order, job, job.colour ? "no_colour" : "no_printer");
                return;
            }
            var request = new PrintOrder
            {
                File = item.File, Printer = printer, Copies = job.copies, Colour = job.colour, BothSides = job.sides == 2,
                Paper = job.paper, Pages = job.range, Title = "Token " + order.number + " - " + job.id,
            };
            if (!string.IsNullOrEmpty(settings.ToFolder))
            {
                Directory.CreateDirectory(settings.ToFolder);
                request.ToFile = Path.Combine(settings.ToFolder, "token-" + order.number + "-job-" + job.id + ".pdf");
            }
            // From here on the file may be on paper, whatever happens to this PC.
            Journal.Put(new Report { Job = job.id, Status = "held", Problem = "unsure" });
            Report report;
            try
            {
                PrintEngine.Print(request);
                report = new Report { Job = job.id, Status = "printed", Pages = item.Pages };
                Say("টোকেন " + order.number + ": " + job.name + " প্রিন্টারে পাঠানো হয়েছে।");
            }
            catch (PrintRefused refused)
            {
                report = new Report { Job = job.id, Status = "held", Problem = refused.Code };
                Say("টোকেন " + order.number + ": " + job.name + " ছাপা যায়নি। " + refused.Message);
            }
            catch (Exception error)
            {
                report = new Report { Job = job.id, Status = "held", Problem = "failed" };
                Say("টোকেন " + order.number + ": " + job.name + " ছাপা যায়নি। " + error.Message);
            }
            Tell(server, report);
        }

        private void Hold(Server server, Order order, Job job, string problem)
        {
            Say("টোকেন " + order.number + ": " + job.name + " আটকে রাখা হলো (" + problem + ")।");
            Tell(server, new Report { Job = job.id, Status = "held", Problem = problem });
        }

        /// <summary>Written down first, then sent. What cannot be sent now is sent before the next order is asked for.</summary>
        private static void Tell(Server server, Report report)
        {
            Journal.Put(report);
            try
            {
                Send(server, report);
            }
            catch (WebException)
            {
            }
            catch (ServerRefused refused)
            {
                if (refused.Status == 401) throw;
            }
        }

        private static void Flush(Server server)
        {
            foreach (var report in Journal.Read()) Send(server, report);
        }

        private static void Send(Server server, Report report)
        {
            try
            {
                server.Post<Reply>("jobs/" + report.Job + "/result", new { status = report.Status, problem = report.Problem, pages = report.Pages });
            }
            catch (ServerRefused refused)
            {
                // Not this PC's file, or not a report the server takes: saying it again would change nothing.
                if (refused.Status != 404 && refused.Status != 422) throw;
            }
            Journal.Remove(report.Job);
        }

        private void Say(string text)
        {
            // Said every few seconds while nothing happens; once is enough.
            if (text == last) return;
            last = text;
            var said = Said;
            if (said != null) said(text);
        }
    }
}
