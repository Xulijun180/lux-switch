using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading.Tasks;
using System.Collections.Generic;
using Microsoft.Web.WebView2.Core;

namespace LuxSwitch {
    // Only the packaged UI can use this outbound transport.
    sealed class PanelClient : IDisposable {
        const string Host = "https://www.claudeip.online";
        const string Prefix = "/api/v1/";
        static readonly HashSet<string> Reads = new HashSet<string>(StringComparer.Ordinal) {
            "auth/me", "usage/dashboard/stats", "usage/dashboard/trend",
            "payment/orders/my", "usage/dashboard/models", "groups/available", "channel-monitors", "model-plaza"
        };
        static readonly HashSet<string> Writes = new HashSet<string>(StringComparer.Ordinal) {
            "lux/agents/keys", "lux/panel/agents/keys", "lux/agents/import", "lux/panel/agents/import",
            "lux/token", "lux/revoke", "auth/login", "auth/login/2fa", "auth/refresh", "auth/logout"
        };
        readonly HttpClient api = new HttpClient(new HttpClientHandler {
            AllowAutoRedirect = false, UseCookies = false, UseDefaultCredentials = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
        }) { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 8*1024*1024 };

        internal readonly DeviceLogin Device;
        internal AgentConfig Config;
        internal PanelClient(bool test) { Device = new DeviceLogin(test); }
        internal int CheckStatus = 10;
        public void Dispose() { api.Dispose(); }

        static CoreWebView2WebResourceResponse Response(CoreWebView2Environment env, int status, byte[] data) {
            return env.CreateWebResourceResponse(new MemoryStream(data, false), status,
                status == 200 ? "OK" : "Panel request failed",
                "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
        }

        public async void Send(CoreWebView2Environment env, CoreWebView2WebResourceRequestedEventArgs e) {
            var wait = e.GetDeferral();
            try {
                CheckStatus = 11;
                var local = e.Request;
                var uri = new Uri(local.Uri);
                var resource = uri.AbsolutePath.Substring(Prefix.Length);
                bool post = local.Method == "POST";
                bool form = resource == "lux/token" || resource == "lux/revoke";
                bool import = resource=="lux/agents/import" || resource=="lux/panel/agents/import";
                byte[] selection=null;
                bool readable = resource=="lux/agents/keys" || resource=="lux/panel/agents/keys" || Reads.Contains(resource) || resource == "lux/jwks" ||
                    (resource.StartsWith("lux/", StringComparison.Ordinal) && Reads.Contains(resource.Substring(4)));
                if (uri.Host != "lux-switch.invalid" || uri.Scheme != "https" ||
                    !(post ? Writes.Contains(resource) : local.Method == "GET" && readable)
                    || (post && uri.Query.Length != 0) || uri.Query.Length > 300 ||
                    !local.Headers.Contains("X-Lux-Client") || local.Headers.GetHeader("X-Lux-Client") != "desktop") {
                    e.Response = Response(env, 403, new byte[0]); return;
                }
                using (var req = new HttpRequestMessage(post ? HttpMethod.Post : HttpMethod.Get, Host + uri.PathAndQuery)) {
                    req.Headers.Accept.ParseAdd("application/json");
                    req.Headers.AcceptLanguage.ParseAdd("zh-CN");
                    req.Headers.UserAgent.ParseAdd("LUX-Switch/0.5.2");
                    if (local.Headers.Contains("Authorization")) {
                        var header = AuthenticationHeaderValue.Parse(local.Headers.GetHeader("Authorization"));
                        if (header.Scheme != "Bearer") { e.Response = Response(env, 400, new byte[0]); return; }
                        req.Headers.Authorization = header;
                    }
                    if (post) {
                        var stream = local.Content;
                        if (stream == null) { e.Response = Response(env, 400, new byte[0]); return; }
                        if (stream.CanSeek) stream.Position = 0;
                        using (var buf = new MemoryStream()) {
                            var chunk = new byte[4096];
                            int count;
                            while ((count = stream.Read(chunk, 0, chunk.Length)) > 0) {
                                if (buf.Length + count > 16384) { e.Response = Response(env, 413, new byte[0]); return; }
                                buf.Write(chunk, 0, count);
                            }
                            if(import)selection=buf.ToArray();
                            req.Content = new ByteArrayContent(form ? Device.Form(resource,buf.ToArray()) : buf.ToArray());
                            req.Content.Headers.ContentType = new MediaTypeHeaderValue(form ? "application/x-www-form-urlencoded" : "application/json");
                        }
                    }
                    CheckStatus = 12;
                    using (var result = await api.SendAsync(req)) {
                        var status = (int)result.StatusCode;
                        CheckStatus = status;
                        if (status >= 300 && status < 400) status = 502;
                        var json = result.Content.Headers.ContentType != null &&
                            result.Content.Headers.ContentType.MediaType == "application/json";
                        var data = json ? await result.Content.ReadAsByteArrayAsync() : new byte[0];
                        if (import) {
                            if(status==200 && json) {
                                try { data=Config.Apply(selection,data); }
                                catch (InvalidDataException) { status=422;data=new byte[0]; }
                                catch { status=423;data=new byte[0]; }
                            } else { data=new byte[0];if(status==200)status=502; }
                        }
                        if (resource=="lux/token" && status==200 && local.Headers.Contains("X-Lux-Remember") && local.Headers.GetHeader("X-Lux-Remember")=="yes") data=Device.Remember(data);
                        e.Response = Response(env, status, data);
                    }
                }
            } catch (Exception ex) {
                if (ex is TaskCanceledException) CheckStatus = 13;
                for (var cause = ex; cause != null; cause = cause.InnerException) {
                    var web = cause as WebException;
                    if (web != null) CheckStatus = 20 + (int)web.Status;
                }
                try { e.Response = Response(env, 502, new byte[0]); } catch { }
            } finally {
                try { wait.Complete(); } catch { }
            }
        }
    }
}
