using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LuxSwitch {
    sealed class MainWindow : Form {
        const string Origin = "https://lux-switch.invalid/";
        readonly Dictionary<string, byte[]> files = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        readonly PanelClient panel;
        readonly BrowserLogin login = new BrowserLogin();
        readonly bool test;
        readonly bool onlineCheck;
        readonly WebView2 view;
        readonly Timer deadline;
        internal int Result;

        internal MainWindow(bool smoke, bool check) {
            onlineCheck = check;
            panel = new PanelClient(smoke);
            test = smoke;
            Result = smoke ? 2 : 0;
            Text = "LUX-Switch";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            BackColor = Color.FromArgb(248, 249, 252);
            AutoScaleMode = AutoScaleMode.None;
            StartPosition = FormStartPosition.CenterScreen;
            float dpi;
            using (var g = Graphics.FromHwnd(IntPtr.Zero)) dpi = g.DpiX / 96f;
            var area = Screen.PrimaryScreen.WorkingArea;
            Size frame = SizeFromClientSize(Size.Empty);
            int availableW = Math.Max(1, area.Width - frame.Width - (int)(20 * dpi));
            int availableH = Math.Max(1, area.Height - frame.Height - (int)(20 * dpi));
            ClientSize = new Size(Math.Min(availableW, (int)(1180 * dpi)), Math.Min(availableH, (int)(780 * dpi)));
            MinimumSize = SizeFromClientSize(new Size(Math.Min(availableW, (int)(980 * dpi)), Math.Min(availableH, (int)(680 * dpi))));
            if (test) {
                ShowInTaskbar = false;
                Opacity = 0;
                deadline = new Timer { Interval = 33000 };
                deadline.Tick += delegate { Finish(3); };
                deadline.Start();
            }
            view = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor, AllowExternalDrop = false };
            Controls.Add(view);
            Shown += Open;
        }

        protected override bool ShowWithoutActivation { get { return test; } }

        protected override void Dispose(bool disposing) {
            if (disposing) { login.Dispose(); panel.Dispose(); }
            if (disposing && deadline != null) deadline.Dispose();
            base.Dispose(disposing);
        }

        void Finish(int code) {
            Result = code;
            if (!IsDisposed) Close();
        }

        async void Open(object sender, EventArgs args) {
            try {
                var home = test
                    ? Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "test-data")
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LUX-Switch", "Desktop");
                Directory.CreateDirectory(home);
                panel.Config = new AgentConfig(home,test);
                if (test && !panel.Config.Smoke()) { Finish(35);return; }
                var sdk = Path.Combine(home, "WebView2-1.0.3967.48");
                Directory.CreateDirectory(sdk);
                Program.EnsureAsset(sdk, "WebView2Loader.dll");
                Program.EnsureAsset(sdk, "WebView2-LICENSE.txt");
                Program.EnsureAsset(sdk, "WebView2-NOTICE.txt");
                Program.EnsureAsset(home, "Frontend-LICENSES.txt");
                CoreWebView2Environment.SetLoaderDllFolderPath(sdk);
                using (var z = new ZipArchive(new MemoryStream(Program.ReadAsset("site.zip")), ZipArchiveMode.Read)) {
                    foreach (var item in z.Entries) {
                        if (item.Name.Length == 0) continue;
                        using (var file = item.Open())
                        using (var output = new MemoryStream()) {
                            file.CopyTo(output);
                            files.Add("/" + item.FullName.Replace('\\', '/'), output.ToArray());
                        }
                    }
                }
                var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(home, test ? "PreviewTest" : "Profile"));
                if (IsDisposed) return;
                await view.EnsureCoreWebView2Async(env);
                if (IsDisposed) return;
                var core = view.CoreWebView2;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.IsPasswordAutosaveEnabled = false;
                core.Settings.IsGeneralAutofillEnabled = false;
                core.Settings.IsPinchZoomEnabled = false;
                core.PermissionRequested += (s, e) => e.State = CoreWebView2PermissionState.Deny;
                core.DownloadStarting += (s, e) => e.Cancel = true;
                core.LaunchingExternalUriScheme += (s, e) => e.Cancel = true;
                core.FrameNavigationStarting += (s, e) => e.Cancel = true;
                core.NewWindowRequested += (s, e) => {
                    e.Handled = true;
                    if (e.IsUserInitiated) OpenExternal(e.Uri);
                };
                core.NavigationStarting += (s, e) => {
                    if (e.Uri.StartsWith(Origin, StringComparison.Ordinal)) return;
                    e.Cancel = true;
                    if (e.IsUserInitiated) OpenExternal(e.Uri);
                };
                core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += (s, e) => Serve(env, e);
                if (test) core.NavigationCompleted += Verify;
                core.Navigate(Origin);
            } catch (Exception error) {
                if (IsDisposed) return;
                if (!test) MessageBox.Show(this, "无法启动 LUX-Switch。请检查 Microsoft Edge WebView2 运行时是否已安装。\n\n" + error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                Finish(4);
            }
        }

        void OpenExternal(string url) {
            Uri uri;
            if (test || !Uri.TryCreate(url, UriKind.Absolute, out uri) || uri.Scheme != "https" ||
                !uri.IsDefaultPort || uri.UserInfo.Length != 0 ||
                (uri.IdnHost != "docs.claudeip.online" && uri.IdnHost != "www.claudeip.online")) return;
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
            catch { MessageBox.Show(this, "无法打开默认浏览器。请检查系统浏览器设置。", Text); }
        }

        void Serve(CoreWebView2Environment env, CoreWebView2WebResourceRequestedEventArgs e) {
            var request = e.Request;
            if (request.Uri.StartsWith(Origin + "native/",StringComparison.Ordinal)) {
                var parser = new System.Web.Script.Serialization.JavaScriptSerializer();
                int status = 400;
                object data = new {};
                try {
                    if (request.Method != "POST" || !request.Headers.Contains("X-Lux-Client") || request.Headers.GetHeader("X-Lux-Client") != "desktop") throw new ArgumentException();
                    var input = request.Content;
                    if (input.CanSeek) input.Position = 0;
                    var fields = parser.Deserialize<Dictionary<string,string>>(new StreamReader(input).ReadToEnd());
                    switch (request.Uri.Substring((Origin+"native/").Length)) {
                        case "config-status": data=panel.Config.Status(fields["agent"]);break;
                        case "config-restore": data=panel.Config.Restore(fields["agent"]);break;
                        case "saved": data = new { saved = panel.Device.Saved }; break;
                        case "clear": panel.Device.Clear(); break;
                        case "begin": {
                            string redirect = login.Begin(fields["state"]);
                            var query = System.Web.HttpUtility.ParseQueryString(fields["query"]);
                            if (query["state"] != fields["state"] || query["client_id"]!="lux-switch") throw new ArgumentException();
                            query["redirect_uri"] = redirect;
                            OpenExternal("https://www.claudeip.online/lux/authorize?" + query.ToString());
                            data = new { redirect };
                            break;
                        }
                        case "poll": data = new { query = login.Poll(fields["state"],false) }; break;
                        case "cancel": login.Poll(fields["state"],true); break;
                        default: throw new ArgumentException();
                    }
                    status = 200;
                } catch { }
                e.Response = env.CreateWebResourceResponse(new MemoryStream(System.Text.Encoding.UTF8.GetBytes(parser.Serialize(data))),status,status==200?"OK":"Invalid request","Content-Type: application/json\r\nCache-Control: no-store");
                return;
            }
            if (request.Uri.StartsWith(Origin + "api/v1/", StringComparison.Ordinal)) {
                panel.Send(env, e);
                return;
            }
            var path = Uri.UnescapeDataString(new Uri(request.Uri).AbsolutePath);
            if (path == "/") path = "/index.html";
            byte[] fileData;
            if (request.Method != "GET" || !request.Uri.StartsWith(Origin, StringComparison.Ordinal) || !files.TryGetValue(path, out fileData)) {
                e.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "Cache-Control: no-store");
                return;
            }
            const string policy = "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'";
            var headers = "Content-Type: " + Mime(path) + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: " + policy;
            e.Response = env.CreateWebResourceResponse(new MemoryStream(fileData, false), 200, "OK", headers);
        }

        static string Mime(string file) {
            switch (Path.GetExtension(file).ToLowerInvariant()) {
                case ".html": return "text/html; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".js": case ".mjs": return "text/javascript; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".png": return "image/png";
                case ".webp": return "image/webp";
                case ".svg": return "image/svg+xml";
                case ".jpg": case ".jpeg": return "image/jpeg";
                case ".ico": return "image/x-icon";
                case ".woff2": return "font/woff2";
                case ".woff": return "font/woff";
                case ".ttf": return "font/ttf";
                default: return "application/octet-stream";
            }
        }

        async void Verify(object sender, CoreWebView2NavigationCompletedEventArgs args) {
            try {
                if (!args.IsSuccess) { Finish(5); return; }
                for (int i = 0; i < 60 && !IsDisposed; ++i) {
                    string ok = await view.CoreWebView2.ExecuteScriptAsync(
                        "(function(){const r=document.getElementById('root');if(!r || !r.firstElementChild || !r.innerText.trim())return false;" +
                        "localStorage.setItem('__smoke','ok');const saved=localStorage.getItem('__smoke')==='ok';localStorage.removeItem('__smoke');return saved;})()");
                    if (ok == "true") {
                        if (onlineCheck) {
                            if (!DeviceLogin.TestStorage()) { Finish(34);return; }
                            string ready = await view.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('.sso button')");
                            if (ready != "true") { await Task.Delay(100); continue; }
                            await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('.sso button').click();true");
                            for (int n=0;n<50 && login.TestRedirect==null;n++) await Task.Delay(100);
                            if (login.TestRedirect==null) { Finish(31); return; }
                            using (var client = new System.Net.Http.HttpClient(new System.Net.Http.HttpClientHandler {UseProxy=false,AllowAutoRedirect=false})) {
                                using (var result = await client.GetAsync(login.TestRedirect)) {
                                    if (!result.IsSuccessStatusCode) { Finish(32); return; }
                                }
                            }
                            for (int n=0;n<60;n++) {
                                var denied=await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('.auth-error')?.textContent.includes('已取消授权') || false");
                                if(denied=="true")break;
                                if(n==59){ Finish(33);return; }
                                await Task.Delay(100);
                            }
                            await view.CoreWebView2.ExecuteScriptAsync(
                                "Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('浏览公开模型'))?.click()");
                            for (int j = 0; j < 160 && !IsDisposed; ++j) {
                                string status = await view.CoreWebView2.ExecuteScriptAsync(
                                    "document.querySelector('.catalog-list button') ? 1 : document.querySelector('.load-info .link') ? -1 : 0");
                                if (status == "1") { Finish(0); return; }
                                if (status == "-1") { Finish(panel.CheckStatus); return; }
                                await Task.Delay(150);
                            }
                            Finish(8); return;
                        }
                        Finish(0); return;
                    }
                    await Task.Delay(150);
                }
                Finish(6);
            } catch { Finish(7); }
        }
    }
}
