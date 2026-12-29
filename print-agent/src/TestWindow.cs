// A small window to try a printer with a file of one's own, before the agent takes orders from the shop.
using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;

namespace Softech.PrintAgent
{
    internal sealed class TestWindow : Form
    {
        private readonly TextBox file = new TextBox { ReadOnly = true, Dock = DockStyle.Fill };
        private readonly ComboBox printer = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Dock = DockStyle.Fill };
        private readonly NumericUpDown copies = new NumericUpDown { Minimum = 1, Maximum = PrintEngine.MaxCopies, Value = 1, Width = 80 };
        private readonly ComboBox paper = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 120 };
        private readonly TextBox pages = new TextBox { Width = 160 };
        private readonly CheckBox colour = new CheckBox { Text = "রঙিন (Colour)", AutoSize = true };
        private readonly CheckBox bothSides = new CheckBox { Text = "দুই পিঠে (Both sides)", AutoSize = true };
        private readonly Button print = new Button { Text = "পরীক্ষামূলক ছাপুন (Test print)", AutoSize = true, Padding = new Padding(12, 6, 12, 6) };
        private readonly Label status = new Label { AutoSize = true, MaximumSize = new Size(520, 0) };
        private readonly System.Collections.Generic.List<PrinterInfo> printers =
            PrintEngine.Printers().FindAll(delegate(PrinterInfo info) { return !PrintEngine.NotPaper(info.Name); });

        public TestWindow()
        {
            Text = "Softech Print Agent: প্রিন্টার পরীক্ষা";
            Font = new Font("Nirmala UI", 10f);
            AutoScaleMode = AutoScaleMode.Dpi;
            ClientSize = new Size(560, 380);
            MinimumSize = new Size(560, 420);
            StartPosition = FormStartPosition.CenterScreen;

            var grid = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, Padding = new Padding(12), AutoScroll = true };
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

            var choose = new Button { Text = "ফাইল বাছুন", AutoSize = true };
            choose.Click += delegate
            {
                using (var dialog = new OpenFileDialog { Filter = "PDF, JPG, PNG, WebP|*.pdf;*.jpg;*.jpeg;*.png;*.webp" })
                {
                    if (dialog.ShowDialog(this) == DialogResult.OK) file.Text = dialog.FileName;
                }
            };
            Row(grid, choose, file);
            Row(grid, Caption("প্রিন্টার"), printer);
            Row(grid, Caption("কপি"), copies);
            Row(grid, Caption("কাগজ"), paper);
            Row(grid, Caption("কোন পাতা (খালি = সব)"), pages);
            Row(grid, Caption(""), colour);
            Row(grid, Caption(""), bothSides);
            Row(grid, Caption(""), print);
            grid.Controls.Add(status);
            grid.SetColumnSpan(status, 2);
            Controls.Add(grid);

            foreach (var info in printers)
            {
                printer.Items.Add(info.Name);
                if (info.Default) printer.SelectedIndex = printer.Items.Count - 1;
            }
            paper.Items.AddRange(new object[] { "A4", "A3", "Legal", "4x6" });
            paper.SelectedIndex = 0;
            printer.SelectedIndexChanged += delegate { Capabilities(); };
            Capabilities();
            print.Click += delegate { Send(); };
        }

        private static Label Caption(string text)
        {
            return new Label { Text = text, AutoSize = true, Anchor = AnchorStyles.Left, Margin = new Padding(3, 8, 12, 3) };
        }

        private static void Row(TableLayoutPanel grid, Control label, Control field)
        {
            grid.Controls.Add(label);
            grid.Controls.Add(field);
        }

        /// <summary>What the chosen printer cannot do is switched off.</summary>
        private void Capabilities()
        {
            var info = printer.SelectedIndex < 0 ? null : printers[printer.SelectedIndex];
            colour.Enabled = info != null && info.Colour;
            bothSides.Enabled = info != null && info.BothSides;
            if (!colour.Enabled) colour.Checked = false;
            if (!bothSides.Enabled) bothSides.Checked = false;
        }

        private void Send()
        {
            if (!File.Exists(file.Text) || printer.SelectedIndex < 0)
            {
                status.Text = "ফাইল আর প্রিন্টার দুটোই বাছুন।";
                return;
            }
            var order = new PrintOrder
            {
                File = file.Text,
                Printer = (string)printer.SelectedItem,
                Copies = (int)copies.Value,
                Colour = colour.Checked,
                BothSides = bothSides.Checked,
                Paper = (string)paper.SelectedItem,
                Pages = pages.Text,
            };
            print.Enabled = false;
            status.Text = "পাঠানো হচ্ছে…";
            // Off the window's own thread, so that the window stays alive while pages are drawn.
            var worker = new Thread(delegate()
            {
                string said;
                try
                {
                    var done = PrintEngine.Print(order);
                    said = "প্রিন্টারে পাঠানো হয়েছে: " + done.PrintedPages + " পাতা, " + done.Sheets + " টা কাগজ।";
                }
                catch (Exception error)
                {
                    said = "ছাপা যায়নি। " + error.Message;
                }
                BeginInvoke((MethodInvoker)delegate
                {
                    status.Text = said;
                    print.Enabled = true;
                });
            });
            worker.IsBackground = true;
            worker.Start();
        }
    }
}
