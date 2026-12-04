using System;
using System.Text;
using System.IO;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

namespace LuxSwitch {
    internal sealed class AgentConfig {
        [DllImport("kernel32.dll", CharSet=CharSet.Unicode,SetLastError=true)]
        static extern IntPtr LoadLibraryEx(string name,IntPtr file,uint flags);
        [DllImport("kernel32.dll",CharSet=CharSet.Ansi,ExactSpelling=true)]
        static extern IntPtr GetProcAddress(IntPtr handle,string name);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
        delegate UIntPtr Merge(byte[] input,UIntPtr n,[Out] byte[] output,UIntPtr capacity);
        readonly Merge merge;
        readonly string home,store;
        readonly bool isolated;
        readonly JavaScriptSerializer json=new JavaScriptSerializer { MaxJsonLength=8*1024*1024 };
        static readonly UTF8Encoding utf=new UTF8Encoding(false,true);
        const int Limit=1024*1024;
        internal AgentConfig(string app,bool test) {
            isolated=test;
            home=test?Path.Combine(app,"test-"+Guid.NewGuid().ToString("N")):Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            store=Path.Combine(test?home:app,"AgentBackups");
            var asset=Program.ReadAsset("lux_agent.dll");
            var dir=Path.Combine(app,"core-"+Hash(asset).Substring(0,16));
            Directory.CreateDirectory(dir);
            Program.EnsureAsset(dir,"lux_agent.dll");
            var lib=LoadLibraryEx(Path.Combine(dir,"lux_agent.dll"),IntPtr.Zero,0x00000800);
            if(lib==IntPtr.Zero)throw new InvalidOperationException();
            merge=(Merge)Marshal.GetDelegateForFunctionPointer(GetProcAddress(lib,"lux_merge"),typeof(Merge));
        }
        static string Hash(byte[] data){
            if(data==null)return "-";
            using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(data)).Replace("-","");
        }
        string Dir(string variable,string fallback){
            var value=isolated?null:Environment.GetEnvironmentVariable(variable);
            if(String.IsNullOrWhiteSpace(value))return fallback;
            if(!System.Text.RegularExpressions.Regex.IsMatch(value,@"^[A-Za-z]:[\\/]"))throw new IOException();
            return Path.GetFullPath(value);
        }
        static void Check(string file) {
            if(file.StartsWith(@"\\",StringComparison.Ordinal))throw new IOException();
            for(var p=file;!String.IsNullOrEmpty(p);p=Path.GetDirectoryName(p)) {
                try {if((File.GetAttributes(p)&FileAttributes.ReparsePoint)!=0)throw new IOException();}
                catch(FileNotFoundException){} catch(DirectoryNotFoundException){}
            }
        }
        string Target(string agent){
            string p;
            switch(agent){
                case "claude": p=Path.Combine(Dir("CLAUDE_CONFIG_DIR",Path.Combine(home,".claude")),"settings.json");break;
                case "codex": p=Path.Combine(Dir("CODEX_HOME",Path.Combine(home,".codex")),"config.toml");break;
                case "opencode":
                    var d=Dir("OPENCODE_CONFIG_DIR",Path.Combine(Dir("XDG_CONFIG_HOME",Path.Combine(home,".config")),"opencode"));
                    p=Path.Combine(d,File.Exists(Path.Combine(d,"opencode.jsonc"))?"opencode.jsonc":"opencode.json");break;
                default:throw new ArgumentException();
            }
            Check(p);return p;
        }
        string Backup(string path){return Path.Combine(store,Hash(utf.GetBytes(path.ToUpperInvariant()))+".bin");}
        static byte[] Read(string path){
            Check(path);
            if(!File.Exists(path))return null;
            if(new FileInfo(path).Length>Limit)throw new IOException();
            return File.ReadAllBytes(path);
        }
        static void Write(string path,byte[] data) {
            Check(path);Directory.CreateDirectory(Path.GetDirectoryName(path));
            var tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
            try{
                using(var f=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){f.Write(data,0,data.Length);f.Flush(true);}
                if(File.Exists(path)) File.Replace(tmp,path,null);else File.Move(tmp,path);
            }finally{if(File.Exists(tmp)) File.Delete(tmp);}
        }
        const string ProfileId="c8c84be0-bc34-4227-a3ad-f143efbc0b11";
        string DesktopDir(bool thirdParty) {
            var root=isolated?Path.Combine(home,"Local"):Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if(String.IsNullOrEmpty(root))throw new IOException();
            var exact=Path.Combine(root,thirdParty?"Claude-3p":"Claude");
            if(Directory.Exists(exact)||!Directory.Exists(root))return exact;
            var dirs=Directory.GetDirectories(root,"Claude*");
            Array.Sort(dirs,StringComparer.OrdinalIgnoreCase);
            foreach(var dir in dirs) {
                var name=Path.GetFileName(dir);
                if(name.IndexOf("-3p",StringComparison.OrdinalIgnoreCase)>=0 != thirdParty)continue;
                if(File.Exists(Path.Combine(dir,"claude_desktop_config.json")) ||
                   (thirdParty && Directory.Exists(Path.Combine(dir,"configLibrary"))))return dir;
            }
            return exact;
        }
        string[] Targets(string agent,bool sync) {
            var single=Target(agent);
            if(agent!="claude"||!sync)return new[]{single};
            var normal=DesktopDir(false);
            var third=DesktopDir(true);
            var library=Path.Combine(third,"configLibrary");
            // Activate only after the gateway profile and its index are ready.
            var paths=new[]{single,Path.Combine(library,ProfileId+".json"),Path.Combine(library,"_meta.json"),
                Path.Combine(third,"claude_desktop_config.json"),Path.Combine(normal,"claude_desktop_config.json")};
            foreach(var path in paths)Check(path);
            return paths;
        }
        static readonly string[] DesktopKinds={"claude","desktop-profile","desktop-meta","desktop-mode","desktop-mode"};
        public sealed class Snapshot {
            public string before {get;set;}
            public string after {get;set;}
            public string target {get;set;}
        }
        sealed class Change {
            public string File;
            public byte[] Before,After;
            public Snapshot Record() {
                return new Snapshot{before=Before==null?null:Convert.ToBase64String(Before),after=Hash(After),target=Hash(utf.GetBytes(File.ToUpperInvariant()))};
            }
        }
        static void Put(string file,byte[] value) {
            if(value==null){Check(file);File.Delete(file);}else Write(file,value);
        }
        static void Commit(List<Change> changes) {
            var applied=new Stack<Change>();
            try {
                foreach(var c in changes) {
                    if(Hash(Read(c.File))!=Hash(c.Before))throw new IOException();
                    if(Hash(c.Before)==Hash(c.After))continue;
                    Put(c.File,c.After);
                    applied.Push(c);
                }
            } catch {
                bool incomplete=false;
                while(applied.Count>0) {
                    var c=applied.Pop();
                    try {
                        if(Hash(Read(c.File))!=Hash(c.After))throw new IOException();
                        Put(c.File,c.Before);
                    } catch {incomplete=true;}
                }
                if(incomplete)throw new AggregateException("Configuration rollback incomplete");
                throw;
            }
        }
        internal object Status(string agent) {
            var file=Target(agent);
            string desktop=null;
            if(agent=="claude"){
                try {desktop=Targets(agent,true)[1];}catch(IOException){}catch(UnauthorizedAccessException){}
            }
            return new {path=file,desktop,exists=File.Exists(file),backup=File.Exists(Backup(file))};
        }
        internal object Restore(string agent){
            var file=Target(agent);var backup=Backup(file);Check(backup);
            var bytes=ProtectedData.Unprotect(File.ReadAllBytes(backup),utf.GetBytes(file),DataProtectionScope.CurrentUser);
            var text=utf.GetString(bytes);
            // 0.4 kept a single object, 0.5 keeps the entire operation as one encrypted array.
            var records=text.StartsWith("[",StringComparison.Ordinal)?json.Deserialize<Snapshot[]>(text):new[]{json.Deserialize<Snapshot>(text)};
            var files=Targets(agent,records.Length>1);
            if(files.Length!=records.Length)throw new InvalidDataException();
            var changes=new List<Change>();
            for(int i=0;i<files.Length;i++){
                var row=records[i];
                if(row.target!=null&&row.target!=Hash(utf.GetBytes(files[i].ToUpperInvariant())))return new {changed=true};
                var before=row.before==null?null:Convert.FromBase64String(row.before);
                if(Hash(before)==row.after)continue;
                var now=Read(files[i]);
                if(Hash(now)==Hash(before))continue;
                if(Hash(now)!=row.after)return new {changed=true};
                changes.Add(new Change{File=files[i],Before=now,After=before});
            }
            changes.Reverse();
            Commit(changes);
            File.Delete(backup);
            return new {restored=true};
        }
        byte[] Project(string agent,string platform,string key,string model,string version,byte[] before) {
            var text=before==null?"":utf.GetString(before).TrimStart('\uFEFF');
            var input=utf.GetBytes(json.Serialize(new {agent,platform,key,model,version,text}));
            var output=new byte[Limit];
            int length=(int)merge(input,(UIntPtr)input.Length,output,(UIntPtr)output.Length);
            if(length==0)throw new InvalidDataException();
            Array.Resize(ref output,length);return output;
        }
        internal byte[] Apply(byte[] body,byte[] response){
            var fields=json.Deserialize<Dictionary<string,object>>(utf.GetString(body));
            var result=json.Deserialize<Dictionary<string,object>>(utf.GetString(response));
            if(Convert.ToInt32(result["code"])!=0)throw new InvalidDataException();
            var data=(Dictionary<string,object>)result["data"];
            if(!Equals(data["id"],fields["ID"])||!Equals(data["group"],fields["GroupID"]))throw new InvalidDataException();
            var agent=(string)fields["Agent"];
            bool sync=agent=="claude"&&fields.ContainsKey("Desktop")&&Equals(fields["Desktop"],true);
            var files=Targets(agent,sync);
            var backup=Backup(files[0]);
            var changes=new List<Change>();
            var records=new List<Snapshot>();
            bool same=true;
            for(int i=0;i<files.Length;i++){
                var old=Read(files[i]);
                var updated=Project(i==0?agent:DesktopKinds[i],(string)data["platform"],(string)data["key"],
                    (string)fields["Model"],i==0?(string)fields["Version"]:ProfileId,old);
                var change=new Change{File=files[i],Before=old,After=updated};
                changes.Add(change);records.Add(change.Record());
                if(Hash(old)!=Hash(updated))same=false;
            }
            if(!same){
                var record=utf.GetBytes(json.Serialize(records));
                Check(backup);
                var previous=File.Exists(backup)?File.ReadAllBytes(backup):null;
                Write(backup,ProtectedData.Protect(record,utf.GetBytes(files[0]),DataProtectionScope.CurrentUser));
                try{Commit(changes);}
                catch(AggregateException){throw;} // Keep the recovery record when rollback could not finish.
                catch{Put(backup,previous);throw;}
            }
            return utf.GetBytes(json.Serialize(new {code=0,data=new {path=files[0],same,backup=File.Exists(backup),desktop=sync?files[1]:null}}));
        }
        bool PairSmoke(){
            var files=Targets("claude",true);
            var req=utf.GetBytes(json.Serialize(new {ID=11,GroupID=12,Agent="claude",Model="claude-sonnet-5",Version="auto",Desktop=true}));
            var result=utf.GetBytes(json.Serialize(new {code=0,data=new {key="fixture-claude-shared",platform="anthropic",id=11,group=12}}));
            var previous=utf.GetBytes("{\"deploymentMode\":\"1p\",\"mcpServers\":{\"old\":{}}}");
            var meta=utf.GetBytes("{\"entries\":[{\"id\":\"other\",\"name\":\"keep\"}],\"appliedId\":\"other\"}");
            Write(files[4],previous);Write(files[2],meta);
            using(var held=new FileStream(files[4],FileMode.Open,FileAccess.Read,FileShare.Read)){
                bool refused=false;
                try {Apply(req,result);} catch(IOException){refused=true;} catch(UnauthorizedAccessException){refused=true;}
                if(!refused || File.Exists(files[0]) || File.Exists(files[1]) || Hash(Read(files[2]))!=Hash(meta))return false;
            }
            Apply(req,result);Apply(req,result);
            for(int i=0;i<files.Length;i++){
                var text=utf.GetString(Read(files[i]));
                if(text.Contains("fixture-claude-shared")!=(i<2))return false;
                if(i==2&&(!text.Contains(ProfileId)||!text.Contains("keep")))return false;
                if(i>=3&&!text.Contains("3p"))return false;
            }
            var profile=Read(files[1]);
            Write(files[1],utf.GetBytes("{}"));Restore("claude");
            if(!File.Exists(files[0])||!File.Exists(Backup(files[0])))return false;
            Write(files[1],profile);Restore("claude");
            if(File.Exists(files[0])||File.Exists(files[1])||File.Exists(files[3]))return false;
            return Hash(Read(files[4]))==Hash(previous)&&Hash(Read(files[2]))==Hash(meta);
        }
        internal bool Smoke(){
            if(!isolated || !PairSmoke()) return false;
            foreach(var agent in new[]{"claude","codex","opencode"}){
                var path=Target(agent);
                var req=utf.GetBytes(json.Serialize(new {ID=11,GroupID=12,Agent=agent,Model="sample-model",Version="auto"}));
                var response=utf.GetBytes(json.Serialize(new {code=0,data=new {key="fake-local-only",platform="openai",id=11,group=12}}));
                var result=Apply(req,response);
                if(utf.GetString(result).Contains("fake-local-only")||!utf.GetString(Read(path)).Contains("fake-local-only"))return false;
                Restore(agent); if(File.Exists(path))return false;
                var old=utf.GetBytes(agent=="codex"?"# keep\n[projects.example]\ntrust_level='trusted'\n":"{\"custom\":true}");
                Write(path,old);Apply(req,response);Apply(req,response);
                var applied=Read(path);
                Write(path,utf.GetBytes("changed-outside"));Restore(agent);if(!File.Exists(Backup(path)))return false;
                Write(path,applied);Restore(agent);
                if(Hash(Read(path))!=Hash(old))return false;
                File.Delete(path);
            }
            return true;
        }
    }
}
