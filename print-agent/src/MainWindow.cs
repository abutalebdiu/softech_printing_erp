// The agent's one window and its icon by the clock: connecting the PC, choosing the printers, and what it is doing.
using System;
using System.Drawing;
using System.Drawing.Printing;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace Softech.PrintAgent
{
    internal sealed class MainWindow : Form
    {
        private const string None = "— বাছা নেই —";
        /// <summary>Where shops sign in. It is filled in ready; a shop on another server writes its own over it.</summary>
        private const string Home = "https://jaman.com.bd";
        private readonly TextBox address = new TextBox { Dock = DockStyle.Fill };
        private readonly TextBox code = new TextBox { Width = 160, CharacterCasing = CharacterCasing.Upper, MaxLength = 20 };
        private readonly Button connect = new Button { Text = "যুক্ত করুন", AutoSize = true, Padding = new Padding(10, 4, 10, 4) };
        private readonly ComboBox mono = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
        private readonly ComboBox colour = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
        private readonly CheckBox autostart = new CheckBox { Text = "Windows চালু হলে নিজে থেকে চালু হবে", AutoSize = true };
        private readonly Button hold = new Button { AutoSize = true, Padding = new Padding(10, 4, 10, 4) };
        private readonly Button test = new Button { Text = "প্রিন্টার পরীক্ষা করুন", AutoSize = true, Padding = new Padding(10, 4, 10, 4) };
        private readonly Label shop = new Label { AutoSize = true, MaximumSize = new Size(560, 0), Font = new Font("Nirmala UI", 11f, FontStyle.Bold) };
        private readonly Label trial = new Label { AutoSize = true, MaximumSize = new Size(560, 0), ForeColor = Color.Firebrick, Font = new Font("Nirmala UI", 11f, FontStyle.Bold) };
        private readonly Button endTrial = new Button { Text = "পরীক্ষা মোড বন্ধ করুন", AutoSize = true, Padding = new Padding(10, 4, 10, 4) };
        private readonly ListBox log = new ListBox { Dock = DockStyle.Fill, IntegralHeight = false, HorizontalScrollbar = true };
        private readonly NotifyIcon tray = new NotifyIcon { Icon = SystemIcons.Application, Text = "Jaman Print Agent" };
        private readonly ToolStripMenuItem trayHold = new ToolStripMenuItem();
        private readonly Worker worker = new Worker();
        private bool closing;

        public MainWindow()
        {
            Text = "Jaman Print Agent";
            Font = new Font("Nirmala UI", 10f);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(600, 520);
            MinimumSize = new Size(600, 540);
            StartPosition = FormStartPosition.CenterScreen;

            var grid = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(12) };
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            Wide(grid, shop);
            var warning = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0), FlowDirection = FlowDirection.TopDown, WrapContents = false };
            warning.Controls.Add(trial);
            warning.Controls.Add(endTrial);
            Wide(grid, warning);
            Row(grid, "server-এর ঠিকানা", address);
            var pairing = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0) };
            pairing.Controls.Add(code);
            pairing.Controls.Add(connect);
            Row(grid, "কোড", pairing);
            Row(grid, "সাদাকালো প্রিন্টার", mono);
            Row(grid, "রঙিন প্রিন্টার", colour);
            Wide(grid, new Label
            {
                Text = "রঙিন ঘরে শুধু সত্যিকারের রঙিন প্রিন্টার দিন। না থাকলে খালি রাখুন; রঙিন ফাইল দোকানের স্ক্রিনে আটকে থাকবে।",
                AutoSize = true, MaximumSize = new Size(560, 0), ForeColor = SystemColors.GrayText,
            });
            Wide(grid, autostart);
            var buttons = new FlowLayoutPanel { AutoSize = true, Margin = new Padding(0) };
            buttons.Controls.Add(hold);
            buttons.Controls.Add(test);
            Wide(grid, buttons);
            Wide(grid, log);
            for (var row = 0; row < 9; row++) grid.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            grid.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            Controls.Add(grid);

            Fill();
            connect.Click += delegate { Connect(); };
            mono.SelectedIndexChanged += delegate { KeepPrinters(); };
            colour.SelectedIndexChanged += delegate { KeepPrinters(); };
            autostart.CheckedChanged += delegate { Settings.StartsWithWindows = autostart.Checked; };
            hold.Click += delegate { Toggle(); };
            trayHold.Click += delegate { Toggle(); };
            test.Click += delegate { new TestWindow().Show(); };
            endTrial.Click += delegate
            {
                var settings = Settings.Load();
                settings.ToFolder = null;
                settings.Save();
                Words();
                worker.Wake();
            };

            var menu = new ContextMenuStrip();
            menu.Items.Add("খুলুন", null, delegate { Open(); });
            menu.Items.Add(trayHold);
            menu.Items.Add("বন্ধ করুন", null, delegate
            {
                closing = true;
                Close();
            });
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { Open(); };
            tray.Visible = true;
            Words();

            // Made now, so that what the worker says reaches the window even while it has never been shown.
            var handle = Handle;
            worker.Said += delegate(string text)
            {
                if (handle != IntPtr.Zero && !IsDisposed) BeginInvoke((MethodInvoker)delegate
                {
                    Note(text);
                    // The worker stops itself when a printer does not answer.
                    Words();
                });
            };
            worker.Start();
        }

        public void Open()
        {
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }

        /// <summary>Closing the window leaves the agent working by the clock; only "বন্ধ করুন" there ends it.</summary>
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!closing && e.CloseReason == CloseReason.UserClosing && Settings.Load().Key != null)
            {
                e.Cancel = true;
                Hide();
                tray.ShowBalloonTip(4000, "Jaman Print Agent", "চালু আছে। ঘড়ির পাশের icon থেকে খুলুন বা বন্ধ করুন।", ToolTipIcon.Info);
                return;
            }
            base.OnFormClosing(e);
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            worker.Stop();
            tray.Visible = false;
            tray.Dispose();
            base.OnFormClosed(e);
            Application.ExitThread();
        }

        private static void Row(TableLayoutPanel grid, string label, Control field)
        {
            grid.Controls.Add(new Label { Text = label, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(3, 8, 12, 3) });
            grid.Controls.Add(field);
        }

        private static void Wide(TableLayoutPanel grid, Control control)
        {
            grid.Controls.Add(control);
            grid.SetColumnSpan(control, 2);
        }

        private void Fill()
        {
            var settings = Settings.Load();
            address.Text = settings.Server ?? Home;
            foreach (var box in new[] { mono, colour })
            {
                box.Items.Clear();
                box.Items.Add(None);
                foreach (string name in PrinterSettings.InstalledPrinters)
                {
                    if (!PrintEngine.NotPaper(name)) box.Items.Add(name);
                }
            }
            mono.SelectedIndex = Math.Max(0, mono.Items.IndexOf(settings.Mono ?? None));
            colour.SelectedIndex = Math.Max(0, colour.Items.IndexOf(settings.Colour ?? None));
            autostart.Checked = Settings.StartsWithWindows;
            Shop(settings);
        }

        private void Shop(Settings settings)
        {
            shop.Text = settings.Token() == null
                ? "এখনো কোনো দোকানে যুক্ত করা হয়নি।"
                : settings.Shop + " · " + settings.Branch + " · " + settings.Name;
        }

        private void KeepPrinters()
        {
            var settings = Settings.Load();
            settings.Mono = mono.SelectedIndex > 0 ? (string)mono.SelectedItem : null;
            settings.Colour = colour.SelectedIndex > 0 ? (string)colour.SelectedItem : null;
            settings.Save();
        }

        private void Toggle()
        {
            worker.Held = !worker.Held;
            Words();
        }

        private void Words()
        {
            hold.Text = trayHold.Text = worker.Held ? "এই PC আবার চালু করুন" : "এই PC থামান";
            var folder = Settings.Load().ToFolder;
            trial.Text = "পরীক্ষা মোড চালু: কাগজে কিছুই ছাপা হচ্ছে না! ফাইল জমা হচ্ছে: " + folder;
            trial.Visible = endTrial.Visible = !string.IsNullOrEmpty(folder);
        }

        private void Note(string text)
        {
            log.Items.Insert(0, DateTime.Now.ToString("hh:mm:ss tt") + "  " + text);
            while (log.Items.Count > 100) log.Items.RemoveAt(log.Items.Count - 1);
        }

        private void Connect()
        {
            var typed = address.Text;
            var given = code.Text;
            connect.Enabled = false;
            var thread = new Thread(delegate()
            {
                string said;
                try
                {
                    Worker.Connect(typed, given);
                    said = "যুক্ত হয়েছে।";
                }
                catch (ServerRefused refused)
                {
                    said = refused.Status == 422 ? "কোডটা ঠিক নয় বা সময় পার হয়েছে। নতুন কোড নিন।" : "server থেকে সমস্যা এসেছে (" + refused.Status + ")।";
                }
                catch (WebException)
                {
                    said = "server-এ পৌঁছানো যাচ্ছে না। ঠিকানা আর internet দেখুন।";
                }
                catch (Exception error)
                {
                    said = error.Message;
                }
                BeginInvoke((MethodInvoker)delegate
                {
                    connect.Enabled = true;
                    code.Text = "";
                    Shop(Settings.Load());
                    Note(said);
                    worker.Wake();
                });
            }) { IsBackground = true };
            thread.Start();
        }
    }
}
