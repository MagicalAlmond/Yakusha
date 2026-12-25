// Framework v4 csc /nologo /codepage:65001 /target:winexe /optimize+ /out:src\engines\portable-runner.exe tools\launcher\portable.cs
using System;
using System.Collections;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Windows.Forms;

#pragma warning disable 0649
[DataContract]
sealed class PackageInfo {
    [DataMember] public int schema;
    [DataMember] public string engine,exe,executable,data,sub,language,archive;
    [DataMember] public string[] hashes;
}
#pragma warning restore 0649

static class Portable {
    static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Root = Path.GetFullPath(Path.Combine(Dir,".."));
    static readonly UTF8Encoding Utf = new UTF8Encoding(false);
    static readonly string[] Native = {"yakusha_rgss_hook.dll","libunwind.dll","yakusha_injector.exe","bootstrap.rb","dictionary.txt"};
    static void Check(bool ok,string message) { if (!ok) throw new IOException(message); }
    // .NET Framework builds a case-insensitive dictionary from the process
    // environment; hosts that export case-variant duplicates make
    // ProcessStartInfo.EnvironmentVariables throw before the game can start.
    static void CleanEnvironment() {
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var names=new List<string>();
        foreach(DictionaryEntry entry in Environment.GetEnvironmentVariables())names.Add((string)entry.Key);
        foreach(string name in names)if(!seen.Add(name))Environment.SetEnvironmentVariable(name,null);
    }
    static string Child(string dir,string leaf) {
        Check(!String.IsNullOrEmpty(leaf) && leaf.IndexOfAny(Path.GetInvalidFileNameChars())<0 &&
            leaf.TrimEnd(' ','.')==leaf,"文件名无效。");
        string file=Path.Combine(dir,leaf);
        try { Check((File.GetAttributes(file)&FileAttributes.ReparsePoint)==0,"不支持链接文件或目录。"); }
        catch (FileNotFoundException) {} catch (DirectoryNotFoundException) {}
        return file;
    }
    static string Hex(byte[] b) { return BitConverter.ToString(b).Replace("-","").ToLowerInvariant(); }
    static string Hash(string s) { using(var h=SHA256.Create())return Hex(h.ComputeHash(Utf.GetBytes(s))); }
    static string Digest(string f) { using(var h=SHA256.Create())using(var s=File.OpenRead(f))return Hex(h.ComputeHash(s)); }
    static bool Match(string name,string pattern) {return Regex.IsMatch(name,pattern,RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);}
    static void Collect(Dictionary<string,string> files,string engine,string dir,string prefix) {
        foreach(string f in Directory.GetFiles(dir)) {
            string n=Path.GetFileName(f);
            if(engine=="krkr" && !Match(n,@"\.xp3$"))continue;
            if(engine=="rgss" && !Match(n,prefix=="" ? @"^(Game\.ini|.+\.(rgssad|rgss[23]a))$" : @"\.(rxdata|rvdata2?)$"))continue;
            if(engine=="renpy" && (!Match(n,@"\.(rpyc?|rpa)$") || (Match(n,@"\.rpyc$") && File.Exists(f.Substring(0,f.Length-1)))))continue;
            files.Add(prefix+n,Child(dir,n));
        }
        if(engine=="renpy")foreach(string d in Directory.GetDirectories(dir)){
            string n=Path.GetFileName(d);
            if(!Match(n,"^(cache|saves)$")) Collect(files,engine,Child(dir,n),prefix+n+"/");
        }
    }
    static string VersionHash(PackageInfo m,string data) {
        var files=new Dictionary<string,string>();
        Collect(files,m.engine,data,m.sub==""?"":m.sub+"/");
        string extra=Child(Root,"Data");
        if(m.engine=="rgss" && Directory.Exists(extra))Collect(files,m.engine,extra,"Data/");
        var keys=new List<string>(files.Keys);
        keys.Sort(StringComparer.Ordinal);
        var rows=new StringBuilder();
        foreach(string key in keys)rows.Append(key).Append('\n').Append(Digest(files[key])).Append('\n');
        return Hash(rows.ToString());
    }
    static Process Running(string game) {
        foreach(Process p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(game))) {
            try { if(String.Equals(p.MainModule.FileName,game,StringComparison.OrdinalIgnoreCase))return p; }
            catch(InvalidOperationException) {} catch(System.ComponentModel.Win32Exception) {}
            p.Dispose();
        }
        return null;
    }
    static string Quote(string path) {return "\""+path+"\"";}
    static void Play(string game,PackageInfo m,bool zh,string native) {
        var start=new ProcessStartInfo(game){UseShellExecute=false,WorkingDirectory=Root};
        var env=start.EnvironmentVariables;
        foreach(string key in new[]{"YAKUSHA_API_KEY","DEEPSEEK_API_KEY","OPENAI_API_KEY","YAKUSHA_OCR_API_KEY","YAKUSHA_GAME_LANGUAGE"})
            env.Remove(key);
        if(zh && m.engine=="renpy") {
            env["RENPY_SEARCHPATH"]=Dir.TrimEnd('\\');
            env["RENPY_LANGUAGE"]=m.language;
        }
        bool wrapped=zh && m.engine=="rgss";
        if(wrapped) {
            start.FileName=Child(native,"yakusha_injector.exe");
            start.Arguments="--game "+Quote(game)+" --dll "+Quote(Child(native,"yakusha_rgss_hook.dll"));
            start.CreateNoWindow=true;
        }
        string locale=Environment.GetEnvironmentVariable("YAKUSHA_LOCALE_PATH");
        string file=Child(Dir,"locale.txt");
        if(locale==null && m.engine=="krkr" && File.Exists(file))locale=File.ReadAllText(file).Trim();
        if(!String.IsNullOrEmpty(locale) && m.engine!="renpy"){
            Check(Path.IsPathRooted(locale) && File.Exists(locale) && String.Equals(Path.GetFileName(locale),"LEProc.exe",StringComparison.OrdinalIgnoreCase),"请在 locale.txt 配置本机 LEProc.exe 的路径。");
            start.Arguments=Quote(start.FileName)+" "+start.Arguments;
            start.FileName=locale; wrapped=true;
        }
        using(var child=Process.Start(start)){
            if(wrapped) {
                for(int i=0;i<200;i++){
                    using(var actual=Running(game)){
                        if(actual!=null){actual.WaitForExit();return;}
                    }
                    if(child.HasExited && child.ExitCode!=0)break;
                    System.Threading.Thread.Sleep(100);
                }
                throw new IOException("未检测到目标游戏，请检查游戏环境和区域设置。");
            }
            child.WaitForExit();
        }
    }
    // Only a completed, non-overwriting copy earns a line in the receipt.
    // Do not infer ownership from the presence of an identical stock file.
    static string Receipt(PackageInfo m) {
        return Hash(String.Join("\n",new[]{m.engine,m.exe,m.executable,m.sub,m.archive,m.data,String.Join(",",m.hashes)}));
    }
    static void Cleanup(string lease,string[] dest,PackageInfo m) {
        if(!File.Exists(lease))return;
        Check(dest.Length>0 && new FileInfo(lease).Length<4096,"临时补丁记录无效。");
        var rows=File.ReadAllLines(lease);
        Check(rows.Length>0 && rows.Length<=dest.Length+1 && rows[0]==Receipt(m),"临时补丁版本不匹配，请使用之前的补丁清理。");
        for(int i=0;i<rows.Length-1;i++){
            Check(rows[i+1]==Path.GetFileName(dest[i]),"临时文件记录不匹配。");
            if(File.Exists(dest[i]))Check(Digest(dest[i])==m.hashes[i],"临时组件已被修改，请手动检查，未删除文件。");
        }
        for(int i=0;i<rows.Length-1;i++)if(File.Exists(dest[i]))File.Delete(dest[i]);
        File.Delete(lease);
    }
    static void Shortcut(string desktop,string game) {
        string launcher=Child(Dir,"启动中文版.exe");
        Check(File.Exists(launcher) && Digest(launcher)==Digest(Application.ExecutablePath),
            "中文启动器缺失或已改变，请重新解压完整补丁。");
        Check(Path.IsPathRooted(desktop) && Directory.Exists(desktop),"找不到桌面目录。");
        string title=new DirectoryInfo(Root).Name;
        if(String.IsNullOrEmpty(title) || title.IndexOfAny(Path.GetInvalidFileNameChars())>=0)title="游戏";
        title+=" - 中文版";
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
        string temp=Path.Combine(desktop,Guid.NewGuid().ToString("N")+".lnk");
        try {
            dynamic link=shell.CreateShortcut(temp);
            link.TargetPath=launcher;
            link.WorkingDirectory=Root;
            link.IconLocation=game+",0";
            link.Description=title;
            link.Save();
            for(int i=1;i<=100;i++) {
                string dest=Child(desktop,title+(i==1?"":" ("+i+")")+".lnk");
                if(Directory.Exists(dest))continue;
                if(File.Exists(dest)) {
                    try {
                        dynamic old=shell.CreateShortcut(dest);
                        if(String.Equals(old.TargetPath,launcher,StringComparison.OrdinalIgnoreCase) &&
                           String.IsNullOrEmpty(old.Arguments) &&
                           String.Equals(old.WorkingDirectory,Root,StringComparison.OrdinalIgnoreCase) &&
                           String.Equals(old.IconLocation,link.IconLocation,StringComparison.OrdinalIgnoreCase))return;
                    } catch(System.Runtime.InteropServices.COMException) { /* Preserve unreadable links. */ }
                    continue;
                }
                File.Move(temp,dest);
                return;
            }
            throw new IOException("同名快捷方式过多。");
        } finally { if(File.Exists(temp))File.Delete(temp); }
    }
    static void Run(string action,string desktop){
        PackageInfo m;
        using(var f=File.OpenRead(Child(Dir,"manifest.json"))){
            Check(f.Length<8192,"清单无效。");
            m=(PackageInfo)new DataContractJsonSerializer(typeof(PackageInfo)).ReadObject(f);
        }
        Check(m.schema==2 && Match(m.exe,@"^.+\.exe$") && (
            (m.engine=="krkr" && (m.sub=="data" || m.sub=="") && Match(m.archive,@"^patch\d*\.xp3$")) ||
            (m.engine=="rgss" && m.sub=="") ||
            (m.engine=="renpy" && m.sub=="game" && (m.language=="japanese" || m.language=="yakusha_chinese"))),"补丁清单不受支持。");
        string game=Child(Root,m.exe),data=m.sub==""?Root:Child(Root,m.sub);
        Check(Running(game)==null,"请先关闭游戏。");
        string home=Child(Root,"yakusha"),native=Child(home,"native");
        string lease=Child(home,"portable-active.txt");
        var names=m.engine=="rgss"?Native:new[]{m.engine=="krkr"?"translation.bin":"yakusha_portable.rpy"};
        Check(m.hashes.Length==names.Length,"清单不完整。");
        string[] dest=m.engine=="rgss"?Array.ConvertAll(Native,n=>Child(native,n)):
            m.engine=="krkr"?new[]{Child(data,m.archive)}:new string[0];
        if(action=="--uninstall"){Cleanup(lease,dest,m);return;}
        Check(Digest(game)==m.executable,"启动程序版本不匹配。");
        for(int i=0;i<names.Length;i++)Check(Digest(Child(Dir,names[i]))==m.hashes[i],"补丁文件损坏，请重新解压。");
        Check(!File.Exists(lease),"检测到未清理的临时补丁，请先运行清理程序。");
        foreach(string f in dest)Check(!File.Exists(f),"已有同名文件，请先还原本地翻译或使用干净副本。");
        if(m.engine=="renpy")Check(!File.Exists(Child(data,"yakusha_translation.rpy")) &&
            !File.Exists(Child(data,"yakusha_translation.rpyc")),"请先卸载本地翻译。");
        Check(VersionHash(m,data)==m.data,"游戏数据版本不匹配。");
        if(action=="--check")return;
        if(action=="--shortcut"){Shortcut(desktop,game);return;}
        bool zh=action=="--zh";
        if(!zh || dest.Length==0){Play(game,m,zh,native);return;}
        Directory.CreateDirectory(home);
        if(m.engine=="rgss")Directory.CreateDirectory(native);
        using(var s=new StreamWriter(new FileStream(lease,FileMode.CreateNew,FileAccess.Write),Utf))
            s.WriteLine(Receipt(m));
        try {
            for(int i=0;i<dest.Length;i++){
                File.Copy(Child(Dir,names[i]),dest[i],false);
                File.AppendAllText(lease,Path.GetFileName(dest[i])+Environment.NewLine,Utf);
                Check(Digest(dest[i])==m.hashes[i],"临时组件复制失败。");
            }
            Play(game,m,zh,native);
        } finally { if(Running(game)==null)Cleanup(lease,dest,m); }
    }
    [STAThread]static int Main(string[] args){
        CleanEnvironment();
        string name=Path.GetFileName(Application.ExecutablePath);
        bool quiet=args.Length>0;
        string action=quiet?args[0]:name=="启动中文版.exe"?"--zh":name=="启动原版.exe"?"--original":
            name=="清理临时补丁.exe"?"--uninstall":name=="创建桌面快捷方式.exe"?"--shortcut":"";
        if(action=="" || (quiet && action!="--check" && action!="--uninstall" && action!="--shortcut"))return 2;
        if(quiet && action=="--shortcut" && (name!="创建桌面快捷方式.exe" || args.Length!=2 || !Path.IsPathRooted(args[1])))return 2;
        try{
            using(var gate=new System.Threading.Mutex(false,"Local\\YakushaOffline-"+Hash(Root.ToUpperInvariant()))){
                Check(gate.WaitOne(0),"游戏或补丁正在运行。请先关闭游戏。");
                try {Run(action,action!="--shortcut" ? null : quiet ? args[1] :
                    Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory));}finally{gate.ReleaseMutex();}
            }
            if(!quiet && action=="--shortcut")MessageBox.Show("中文版桌面快捷方式已就绪。","Yakusha");
            if(!quiet && action=="--uninstall")MessageBox.Show("临时补丁已清理。","Yakusha");
            return 0;
        }catch(Exception e){
            if(quiet)Console.Error.WriteLine(e.Message);else MessageBox.Show(e.Message,"Yakusha",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
