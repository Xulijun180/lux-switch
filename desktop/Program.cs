using System;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("LUX-Switch")]
[assembly: AssemblyProduct("LUX-Switch")]
[assembly: AssemblyDescription("LUX-Switch Desktop")]
[assembly: AssemblyCompany("LUX-Code")]
[assembly: AssemblyVersion("0.5.2.0")]
[assembly: AssemblyFileVersion("0.5.2.0")]

namespace LuxSwitch {
    static class Program {
        [STAThread]
        static int Main(string[] args) {
            bool onlineCheck = args.Length == 1 && args[0] == "--panel-test";
            bool test = onlineCheck || (args.Length == 1 && args[0] == "--smoke-test");
            AppDomain.CurrentDomain.AssemblyResolve += Resolve;
            System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try {
                using (var window = new MainWindow(test, onlineCheck)) {
                    Application.Run(window);
                    return window.Result;
                }
            } catch (Exception e) {
                if (!test) MessageBox.Show("LUX-Switch 无法启动。\n" + e.Message, "LUX-Switch");
                return 1;
            }
        }

        static Assembly Resolve(object sender, ResolveEventArgs args) {
            var name = new AssemblyName(args.Name).Name;
            if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
            return Assembly.Load(ReadAsset(name + ".dll"));
        }

        internal static byte[] ReadAsset(string name) {
            using (var input = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using (var output = new MemoryStream()) {
                if (input == null) throw new FileNotFoundException(name);
                input.CopyTo(output);
                return output.ToArray();
            }
        }

        internal static void EnsureAsset(string folder, string name) {
            var target = Path.Combine(folder, name);
            var bytes = ReadAsset(name);
            if (File.Exists(target) && System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(target), bytes)) return;
            string temp = target + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try {
                File.WriteAllBytes(temp, bytes);
                if (File.Exists(target)) File.Replace(temp, target, null);
                else File.Move(temp, target);
            } finally { if (File.Exists(temp)) File.Delete(temp); }
        }
    }
}
