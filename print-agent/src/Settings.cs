// What the agent keeps on this PC: where the shop's server is, the token it was given there and which printer is for
// what. Also its note of what became of each file, until the server has heard it.
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace Softech.PrintAgent
{
    public sealed class Settings
    {
        public string Server { get; set; }
        /// <summary>The token, locked to this Windows user, so that the file alone is of no use on another PC.</summary>
        public string Key { get; set; }
        public string Name { get; set; }
        public string Shop { get; set; }
        public string Branch { get; set; }
        public string Mono { get; set; }
        public string Colour { get; set; }
        /// <summary>For testing: every print is written into a file in this folder and nothing goes to paper.</summary>
        public string ToFolder { get; set; }

        public static string Home
        {
            get
            {
                var set = Environment.GetEnvironmentVariable("SOFTECH_AGENT_HOME");
                return string.IsNullOrEmpty(set)
                    ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "SoftechPrintAgent")
                    : set;
            }
        }

        public string Token()
        {
            if (string.IsNullOrEmpty(Key)) return null;
            try
            {
                return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(Key), null, DataProtectionScope.CurrentUser));
            }
            catch (CryptographicException)
            {
                // Copied from another PC or another user: connect again.
                return null;
            }
        }

        public void KeepToken(string token)
        {
            Key = Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(token), null, DataProtectionScope.CurrentUser));
        }

        public static Settings Load()
        {
            return Store.Read<Settings>("config.json") ?? new Settings();
        }

        public void Save()
        {
            Store.Write("config.json", this);
        }

        private const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run";

        public static bool StartsWithWindows
        {
            get
            {
                using (var key = Registry.CurrentUser.OpenSubKey(Run))
                {
                    return key != null && key.GetValue("SoftechPrintAgent") != null;
                }
            }
            set
            {
                using (var key = Registry.CurrentUser.CreateSubKey(Run))
                {
                    if (value) key.SetValue("SoftechPrintAgent", "\"" + System.Reflection.Assembly.GetExecutingAssembly().Location + "\" tray");
                    else key.DeleteValue("SoftechPrintAgent", false);
                }
            }
        }
    }

    /// <summary>What the server is to be told about one file.</summary>
    public sealed class Report
    {
        public long Job { get; set; }
        public string Status { get; set; }
        public string Problem { get; set; }
        public int? Pages { get; set; }
    }

    /// <summary>
    /// The reports not yet heard. Written before anything is done with a file, so that after a power cut the PC can still
    /// say whether the file never reached the printer or may be on paper.
    /// </summary>
    public static class Journal
    {
        private const string File = "pending.json";

        public static List<Report> Read()
        {
            return Store.Read<List<Report>>(File) ?? new List<Report>();
        }

        public static void Put(Report report)
        {
            var all = Read();
            all.RemoveAll(delegate(Report other) { return other.Job == report.Job; });
            all.Add(report);
            Store.Write(File, all);
        }

        public static void Remove(long job)
        {
            var all = Read();
            if (all.RemoveAll(delegate(Report other) { return other.Job == job; }) > 0) Store.Write(File, all);
        }
    }

    /// <summary>Small files in the agent's folder, each replaced whole so that a cut leaves the old one or the new one.</summary>
    internal static class Store
    {
        private static readonly object Gate = new object();

        public static T Read<T>(string name) where T : class
        {
            lock (Gate)
            {
                var path = Path.Combine(Settings.Home, name);
                if (!System.IO.File.Exists(path)) return null;
                try
                {
                    return new JavaScriptSerializer().Deserialize<T>(System.IO.File.ReadAllText(path, Encoding.UTF8));
                }
                catch (ArgumentException)
                {
                    return null;
                }
            }
        }

        public static void Write(string name, object value)
        {
            lock (Gate)
            {
                Directory.CreateDirectory(Settings.Home);
                var path = Path.Combine(Settings.Home, name);
                var next = path + ".new";
                using (var stream = new FileStream(next, FileMode.Create, FileAccess.Write))
                {
                    var bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(value));
                    stream.Write(bytes, 0, bytes.Length);
                    // On the disk, not only in Windows' memory, before anything goes to the printer.
                    stream.Flush(true);
                }
                if (System.IO.File.Exists(path)) System.IO.File.Replace(next, path, null);
                else System.IO.File.Move(next, path);
            }
        }
    }
}
