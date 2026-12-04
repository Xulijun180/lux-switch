using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

namespace LuxSwitch {
    // Persistent refresh credentials stay in the native process. The UI only gets a handle.
    sealed class DeviceLogin {
        readonly string path;
        internal DeviceLogin(bool test) {
            path = test ? null : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LUX-Switch", "Desktop", "device.dat");
        }
        DeviceLogin(string isolated) { path = isolated; }
        internal static bool TestStorage() {
            string file = Path.Combine(Path.GetTempPath(), "lux-device-test-"+Guid.NewGuid().ToString("N")+".dat");
            try {
                var first = new DeviceLogin(file);
                var sample = new string('a',43)+"."+new string('b',43);
                var result = first.Remember(Encoding.UTF8.GetBytes("{\"refresh_token\":\""+sample+"\"}"));
                if (!first.Saved || !Encoding.UTF8.GetString(result).Contains("@device") || Encoding.UTF8.GetString(File.ReadAllBytes(file)).Contains(sample)) return false;
                var next = new DeviceLogin(file);
                var form = next.Form("lux/token",Encoding.UTF8.GetBytes("refresh_token=%40device"));
                if (System.Web.HttpUtility.ParseQueryString(Encoding.UTF8.GetString(form))["refresh_token"] != sample) return false;
                var rotate = sample.Replace('b','c');
                next.Remember(Encoding.UTF8.GetBytes("{\"refresh_token\":\""+rotate+"\"}"));
                form = next.Form("lux/revoke",Encoding.UTF8.GetBytes("token=%40device"));
                return !next.Saved && System.Web.HttpUtility.ParseQueryString(Encoding.UTF8.GetString(form))["token"] == rotate;
            } finally { if (File.Exists(file)) File.Delete(file); }
        }
        internal bool Saved { get { return path != null && File.Exists(path); } }
        internal void Clear() { if (Saved) File.Delete(path); }
        internal byte[] Form(string route, byte[] body) {
            var form = System.Web.HttpUtility.ParseQueryString(Encoding.UTF8.GetString(body));
            var key = route == "lux/token" ? "refresh_token" : "token";
            if (form[key] != "@device") return body;
            if (!Saved) throw new InvalidOperationException();
            var data = ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser);
            form[key] = Encoding.UTF8.GetString(data);
            if (route == "lux/revoke") Clear();
            return Encoding.UTF8.GetBytes(form.ToString());
        }
        internal byte[] Remember(byte[] body) {
            if (path == null) return body;
            var parser = new JavaScriptSerializer();
            var response = parser.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(body));
            var value = (string)response["refresh_token"];
            if (!Regex.IsMatch(value, @"\A[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}\z")) throw new InvalidDataException();
            var tmp=path+"."+Guid.NewGuid().ToString("N");
            try {
                File.WriteAllBytes(tmp,ProtectedData.Protect(Encoding.UTF8.GetBytes(value),null,DataProtectionScope.CurrentUser));
                if (File.Exists(path)) File.Replace(tmp,path,null); else File.Move(tmp,path);
            } finally { if (File.Exists(tmp)) File.Delete(tmp); }
            response["refresh_token"]="@device";
            return Encoding.UTF8.GetBytes(parser.Serialize(response));
        }
    }
}
