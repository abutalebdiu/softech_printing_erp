// A second look at a received file with the antivirus that comes with Windows, before it is opened here.
using System;
using System.Diagnostics;
using System.IO;

namespace Softech.PrintAgent
{
    public enum Verdict
    {
        Clean,
        Threat,
        /// <summary>No Windows Defender here, or it did not answer.</summary>
        Unknown,
    }

    public static class Defender
    {
        public static Verdict Check(string path)
        {
            // Defender may take the file away the moment it lands.
            if (!File.Exists(path)) return Verdict.Threat;
            var program = Program();
            if (program == null) return Verdict.Unknown;
            var start = new ProcessStartInfo(program, "-Scan -ScanType 3 -File \"" + path + "\" -DisableRemediation")
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true,
            };
            try
            {
                using (var scan = Process.Start(start))
                {
                    var said = scan.StandardOutput.ReadToEndAsync();
                    if (!scan.WaitForExit(120000))
                    {
                        scan.Kill();
                        return Verdict.Unknown;
                    }
                    if (scan.ExitCode == 0) return File.Exists(path) ? Verdict.Clean : Verdict.Threat;
                    // 2 is also what a scan that failed gives, so what it said decides.
                    return scan.ExitCode == 2 && said.Result.IndexOf("Threat", StringComparison.OrdinalIgnoreCase) >= 0 ? Verdict.Threat : Verdict.Unknown;
                }
            }
            catch (System.ComponentModel.Win32Exception)
            {
                return Verdict.Unknown;
            }
        }

        private static string Program()
        {
            var path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Windows Defender", "MpCmdRun.exe");
            return File.Exists(path) ? path : null;
        }
    }
}
