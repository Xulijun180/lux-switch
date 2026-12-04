using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web;

namespace LuxSwitch {
    // Each authorization owns a newly bound loopback port for at most five minutes.
    sealed class BrowserLogin : IDisposable {
        const string Issuer = "https://www.claudeip.online";
        static readonly Regex Value = new Regex(@"\A[A-Za-z0-9_-]{43}\z");
        TcpListener listener;
        string state, callback;
        DateTime deadline;
        public void Dispose() {
            if (listener != null) listener.Stop();
            listener = null; state = null; callback = null;
        }
        internal string TestRedirect { get; private set; }
        public string Begin(string id) {
            if (!Value.IsMatch(id)) throw new ArgumentException();
            Dispose();
            state = id;
            listener = new TcpListener(IPAddress.Loopback, 0);
            listener.ExclusiveAddressUse = true;
            listener.Start(4);
            int port = ((IPEndPoint)listener.LocalEndpoint).Port;
            deadline = DateTime.UtcNow.AddMinutes(5);
            Listen(listener, port);
            var redirect = "http://127.0.0.1:" + port + "/lux/callback";
            TestRedirect = redirect + "?state="+id+"&iss="+Uri.EscapeDataString(Issuer)+"&error=access_denied";
            return redirect;
        }
        public string Poll(string id, bool cancel) {
            if (state == null || state != id || DateTime.UtcNow >= deadline) throw new ArgumentException();
            var result = callback;
            if (cancel || result != null) Dispose();
            return result;
        }
        async void Listen(TcpListener own, int port) {
            try {
                var end = Task.Delay(TimeSpan.FromMinutes(5));
                while (listener == own && callback == null) {
                    var next = own.AcceptTcpClientAsync();
                    if (await Task.WhenAny(next,end) == end) break;
                    using(var peer = await next) {
                        try {
                            var task = Receive(own,peer,port);
                            if(await Task.WhenAny(task,Task.Delay(2500)) == task) await task;
                        } catch (IOException) { }
                    }
                }
            } catch (ObjectDisposedException) { } catch (SocketException) { }
            finally {
                own.Stop();
                if (listener == own && callback == null) Dispose();
            }
        }
        async Task Receive(TcpListener own,TcpClient peer,int port) {
            var stream=peer.GetStream();
            var buf=new byte[8192]; int used=0;
            string header="";
            while(used<buf.Length) {
                int n=await stream.ReadAsync(buf,used,buf.Length-used);
                if(n==0) return;
                used+=n; header=Encoding.ASCII.GetString(buf,0,used);
                if(header.Contains("\r\n\r\n")) break;
            }
            if(!header.Contains("\r\n\r\n")) return;
            var lines=header.Substring(0,header.IndexOf("\r\n\r\n",StringComparison.Ordinal)).Split(new[]{"\r\n"},StringSplitOptions.None);
            var parts=lines[0].Split(' ');
            int hosts=0;
            foreach(var line in lines) if(line.StartsWith("Host:",StringComparison.OrdinalIgnoreCase)) {
                if(line.Substring(5).Trim()!="127.0.0.1:"+port) return;
                hosts++;
            }
            const string path="/lux/callback?";
            if(hosts!=1 || parts.Length!=3 || parts[0]!="GET" || !parts[1].StartsWith(path,StringComparison.Ordinal) || parts[1].Length>2048)return;
            var raw=parts[1].Substring(path.Length);
            var q=HttpUtility.ParseQueryString(raw);
            if(listener!=own || q["state"]!=state || q["iss"]!=Issuer || DateTime.UtcNow>=deadline ||
                !(Value.IsMatch(q["code"]??"") || q["error"]=="access_denied")) return;
            callback=raw;
            var msg=q["error"]==null?"授权已送达，请返回 LUX-Switch 查看登录结果。":"已取消登录，可以关闭此页面。";
            var html=Encoding.UTF8.GetBytes("<!doctype html><html lang=zh><meta charset=utf-8><title>LUX-Switch</title><main style='font:18px system-ui;text-align:center;margin:22vh auto;color:#44326d'><h1>LUX-Switch</h1>"+msg+"</main></html>");
            var head=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'\r\nConnection: close\r\nContent-Length: "+html.Length+"\r\n\r\n");
            await stream.WriteAsync(head,0,head.Length); await stream.WriteAsync(html,0,html.Length);
        }
    }
}
