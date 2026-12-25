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
using System.Runtime.InteropServices;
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

[ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellLinkW {
    void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszFile, int cchMaxPath, IntPtr pfd, uint fFlags);
    void GetIDList(out IntPtr ppidl);
    void SetIDList(IntPtr pidl);
    void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszName, int cchName);
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string pszName);
    void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszDir, int cchDir);
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string pszDir);
    void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszArgs, int cchArgs);
    void SetArguments([MarshalAs(UnmanagedType.LPWStr)] string pszArgs);
    void GetHotkey(out short pwHotkey);
    void SetHotkey(short wHotkey);
    void GetShowCmd(out int piShowCmd);
    void SetShowCmd(int iShowCmd);
    void GetIconLocation([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pszIconPath, int cchIconPath, out int piIcon);
    void SetIconLocation([MarshalAs(UnmanagedType.LPWStr)] string pszIconPath, int iIcon);
    void SetRelativePath([MarshalAs(UnmanagedType.LPWStr)] string pszPathRel, int dwReserved);
    void Resolve(IntPtr hwnd, int fFlags);
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string pszFile);
}

[ComImport, Guid("0000010b-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPersistFile {
    void GetClassID(out Guid pClassID);
    [PreserveSig] int IsDirty();
    void Load([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, uint dwMode);
    void Save([MarshalAs(UnmanagedType.LPWStr)] string pszFileName, [MarshalAs(UnmanagedType.Bool)] bool fRemember);
    void SaveCompleted([MarshalAs(UnmanagedType.LPWStr)] string pszFileName);
    void GetCurFile([MarshalAs(UnmanagedType.LPWStr)] out string ppszFileName);
}

[StructLayout(LayoutKind.Sequential)]
struct BY_HANDLE_FILE_INFORMATION {
    public uint FileAttributes;
    public uint CreationTimeLow,CreationTimeHigh;
    public uint LastAccessTimeLow,LastAccessTimeHigh;
    public uint LastWriteTimeLow,LastWriteTimeHigh;
    public uint VolumeSerialNumber;
    public uint FileSizeHigh,FileSizeLow;
    public uint NumberOfLinks;
    public uint FileIndexHigh,FileIndexLow;
}

static class Portable {
    static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Root = Path.GetFullPath(Path.Combine(Dir,".."));
    static readonly UTF8Encoding Utf = new UTF8Encoding(false);
    static readonly string[] Native = {"yakusha_rgss_hook.dll","libunwind.dll","yakusha_injector.exe","bootstrap.rb","dictionary.txt"};
    const int MaxPayload = 128*1024*1024;
    const int MaxDelta = 160*1024*1024;
    const uint FILE_READ_ATTRIBUTES = 0x80;
    const uint FILE_SHARE_ALL = 0x7;
    const uint OPEN_EXISTING = 3;
    const uint FILE_FLAG_OPEN_REPARSE_POINT = 0x00200000;
    const uint FILE_FLAG_BACKUP_SEMANTICS = 0x02000000;
    static readonly IntPtr InvalidHandle = new IntPtr(-1);
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int SHGetKnownFolderPath(ref Guid rfid,uint dwFlags,IntPtr hToken,out IntPtr ppszPath);
    [DllImport("ole32.dll")]
    static extern void CoTaskMemFree(IntPtr pv);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern IntPtr CreateFileW(string lpFileName,uint dwDesiredAccess,uint dwShareMode,
        IntPtr lpSecurityAttributes,uint dwCreationDisposition,uint dwFlagsAndAttributes,IntPtr hTemplateFile);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, ExactSpelling=true, SetLastError=true)]
    static extern uint GetFinalPathNameByHandleW(IntPtr hFile,StringBuilder lpszFilePath,uint cchFilePath,uint dwFlags);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool GetFileInformationByHandle(IntPtr hFile,out BY_HANDLE_FILE_INFORMATION lpFileInformation);
    [DllImport("kernel32.dll", SetLastError=true)]
    static extern bool CloseHandle(IntPtr hObject);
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
    static string HashBytes(byte[] b) { using(var h=SHA256.Create())return Hex(h.ComputeHash(b)); }
    static string Digest(string f) { using(var h=SHA256.Create())using(var s=File.OpenRead(f))return Hex(h.ComputeHash(s)); }
    static bool Match(string name,string pattern) {return Regex.IsMatch(name,pattern,RegexOptions.IgnoreCase|RegexOptions.CultureInvariant);}
    static bool SameBytes(byte[] a,byte[] b) {
        if(a.Length!=b.Length)return false;
        for(int i=0;i<a.Length;i++)if(a[i]!=b[i])return false;
        return true;
    }
    static void WriteFile(string file,byte[] bytes,bool replace) {
        string temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
        try {
            using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write))stream.Write(bytes,0,bytes.Length);
            if(replace)File.Replace(temp,file,null);
            else File.Move(temp,file);
        } finally { if(File.Exists(temp))File.Delete(temp); }
    }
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
    static PackageInfo ReadPackage(string dir) {
        string file=Child(dir,"manifest.json");
        Check(File.Exists(file),"找不到补丁清单。");
        try {
            using(var f=File.OpenRead(file)){
                Check(f.Length<8192,"清单无效。");
                return (PackageInfo)new DataContractJsonSerializer(typeof(PackageInfo)).ReadObject(f);
            }
        } catch(IOException) { throw; } catch(Exception) { throw new IOException("清单无效。"); }
    }
    static void ValidateManifest(PackageInfo m) {
        Check(m!=null && m.schema==2 && Match(m.exe,@"^.+\.exe$") && (
            (m.engine=="krkr" && (m.sub=="data" || m.sub=="") && Match(m.archive,@"^patch\d*\.xp3$")) ||
            (m.engine=="rgss" && m.sub=="") ||
            (m.engine=="renpy" && m.sub=="game" && (m.language=="japanese" || m.language=="yakusha_chinese"))),"补丁清单不受支持。");
        Check(m.hashes!=null && m.hashes.Length>0,"清单不完整。");
    }
    static string[] PayloadNames(string engine) {
        Check(engine=="rgss" || engine=="krkr" || engine=="renpy","不支持的引擎。");
        return engine=="rgss"?Native:new[]{engine=="krkr"?"translation.bin":"yakusha_portable.rpy"};
    }
    static byte[] SerializePayload(string dir,string[] names,string[] hashes) {
        using(var mem=new MemoryStream()) {
            for(int i=0;i<names.Length;i++) {
                string file=Child(dir,names[i]);
                Check(File.Exists(file),"已安装的补丁文件缺失或已改变，请使用新版完整补丁。");
                byte[] data=File.ReadAllBytes(file);
                Check(HashBytes(data)==hashes[i],"已安装的补丁文件缺失或已改变，请使用新版完整补丁。");
                Check((long)mem.Length+4+data.Length<=MaxPayload,"补丁载荷超过更新上限，请使用新版完整补丁。");
                byte[] head=BitConverter.GetBytes(data.Length);
                mem.Write(head,0,4);
                mem.Write(data,0,data.Length);
            }
            return mem.ToArray();
        }
    }
    static byte[] DecodeDelta(byte[] basis,string file) {
        const string invalid="差分包损坏，请重新解压。";
        FileInfo info=new FileInfo(file);
        Check(info.Exists && info.Length>=44 && info.Length<=MaxDelta,invalid);
        byte[] delta=File.ReadAllBytes(file);
        try {
            using(var reader=new BinaryReader(new MemoryStream(delta))) {
                var stream=reader.BaseStream;
                Check(reader.ReadUInt32()==0x31444b59u,invalid);
                Check(Hex(reader.ReadBytes(32))==HashBytes(basis),
                    "差分包与已安装的译文版本不匹配，请使用对应的更新包或新版完整补丁。");
                int size=reader.ReadInt32();
                Check(size>0 && size<=MaxPayload,invalid);
                var result=new byte[size];
                int pos=0;
                while(pos<size) {
                    int length=reader.ReadInt32();
                    Check(length!=0 && length>=pos-size && length<=size-pos,invalid);
                    if(length>0) {
                        int offset=reader.ReadInt32();
                        Check(offset>=0 && offset<=basis.Length-length,invalid);
                        Buffer.BlockCopy(basis,offset,result,pos,length);
                    } else {
                        length=-length;
                        Check(reader.Read(result,pos,length)==length,invalid);
                    }
                    pos+=length;
                }
                Check(stream.Position==stream.Length,invalid);
                return result;
            }
        } catch(EndOfStreamException) { throw new IOException(invalid); }
    }
    static byte[][] SplitPayload(byte[] stream,string[] names,string[] hashes) {
        const string invalid="差分包内容校验失败，请重新解压。";
        byte[][] result=new byte[names.Length][];
        int pos=0;
        for(int i=0;i<names.Length;i++) {
            Check(pos+4<=stream.Length,invalid);
            int length=BitConverter.ToInt32(stream,pos);
            pos+=4;
            Check(length>=0 && length<=stream.Length-pos,invalid);
            byte[] bytes=new byte[length];
            Buffer.BlockCopy(stream,pos,bytes,0,length);
            pos+=length;
            Check(HashBytes(bytes)==hashes[i],invalid);
            result[i]=bytes;
        }
        Check(pos==stream.Length,invalid);
        return result;
    }
    static void Update(PackageInfo current,string package) {
        Check(!File.Exists(Child(package,".yakusha-local.json")),
            "这是 Yakusha 本地双入口，请在首页更新，或使用新版完整补丁。");
        PackageInfo next=ReadPackage(Dir);
        ValidateManifest(next);
        string[] names=PayloadNames(current.engine);
        Check(current.hashes!=null && current.hashes.Length==names.Length &&
            next.hashes!=null && next.hashes.Length==names.Length,"清单不完整。");
        Check(next.schema==current.schema && next.engine==current.engine &&
            String.Equals(next.exe,current.exe,StringComparison.OrdinalIgnoreCase) &&
            next.executable==current.executable && next.sub==current.sub &&
            next.language==current.language && next.archive==current.archive && next.data==current.data,
            "差分包与已安装补丁或游戏版本不匹配。");
        string home=Child(Root,"yakusha"), lease=Child(home,"portable-active.txt");
        Check(!File.Exists(lease),"检测到未清理的临时补丁，请先运行清理程序。");
        bool same=true;
        for(int i=0;i<names.Length;i++)if(current.hashes[i]!=next.hashes[i]){same=false;break;}
        if(same)return;
        string manifestFile=Child(package,"manifest.json");
        byte[] newManifest=File.ReadAllBytes(Child(Dir,"manifest.json"));
        Check(newManifest.Length<8192,"清单无效。");
        byte[] basis=SerializePayload(package,names,current.hashes);
        byte[] result=DecodeDelta(basis,Child(Dir,"payload.delta"));
        byte[][] files=SplitPayload(result,names,next.hashes);
        var old=new List<KeyValuePair<string,byte[]>>();
        var writes=new List<KeyValuePair<string,byte[]>>();
        for(int i=0;i<names.Length;i++) {
            string file=Child(package,names[i]);
            byte[] previous=File.ReadAllBytes(file);
            if(HashBytes(previous)==next.hashes[i])continue;
            old.Add(new KeyValuePair<string,byte[]>(file,previous));
            writes.Add(new KeyValuePair<string,byte[]>(file,files[i]));
        }
        byte[] oldManifest=File.ReadAllBytes(manifestFile);
        if(!SameBytes(oldManifest,newManifest)) {
            old.Add(new KeyValuePair<string,byte[]>(manifestFile,oldManifest));
            writes.Add(new KeyValuePair<string,byte[]>(manifestFile,newManifest));
        }
        var done=new List<KeyValuePair<string,byte[]>>();
        try {
            for(int i=0;i<writes.Count;i++) {
                WriteFile(writes[i].Key,writes[i].Value,true);
                done.Add(old[i]);
            }
        } catch(Exception e) {
            bool rollback=true;
            for(int i=done.Count-1;i>=0;i--) {
                try { WriteFile(done[i].Key,done[i].Value,true); } catch { rollback=false; }
            }
            if(!rollback) throw new IOException("更新失败且回滚未完成，请重新解压完整补丁："+e.Message);
            throw;
        }
    }
    static IShellLinkW NewLink() {
        return (IShellLinkW)Activator.CreateInstance(
            Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
    }
    static void ReleaseLink(object link) {
        if(link!=null && Marshal.IsComObject(link))Marshal.FinalReleaseComObject(link);
    }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, EntryPoint="GetLongPathNameW", ExactSpelling=true, SetLastError=true)]
    static extern uint GetLongPathNameW([MarshalAs(UnmanagedType.LPWStr)] string shortPath,
        [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder longPath, uint cchBuffer);
    static string TrimPath(string value) {
        string trimmed=value.TrimEnd('\\','/');
        if(trimmed.Length==2 && trimmed[1]==':')trimmed+="\\";
        return trimmed;
    }
    static string LongPath(string full) {
        var buffer=new StringBuilder(32768);
        uint length=GetLongPathNameW(full,buffer,(uint)buffer.Capacity);
        if(length>0 && length<(uint)buffer.Capacity) {
            string expanded=buffer.ToString(0,(int)length);
            try { return TrimPath(Path.GetFullPath(expanded)); } catch { return TrimPath(expanded); }
        }
        return full;
    }
    static string NormalizePath(string value) {
        if(String.IsNullOrEmpty(value))return "";
        string full;
        try { full=TrimPath(Path.GetFullPath(value)); } catch { return value; }
        string probe=full, tail="";
        while(!File.Exists(probe) && !Directory.Exists(probe)) {
            string name=Path.GetFileName(probe);
            string parent=Path.GetDirectoryName(probe);
            if(String.IsNullOrEmpty(name) || String.IsNullOrEmpty(parent) || String.Equals(parent,probe,StringComparison.Ordinal))break;
            tail=String.IsNullOrEmpty(tail) ? name : Path.Combine(name,tail);
            probe=parent;
        }
        string resolved=(File.Exists(probe) || Directory.Exists(probe)) ? LongPath(probe) : TrimPath(probe);
        if(!String.IsNullOrEmpty(tail))resolved=TrimPath(Path.Combine(resolved,tail));
        return resolved;
    }
    static bool SamePath(string left,string right) {
        return String.Equals(NormalizePath(left),NormalizePath(right),StringComparison.OrdinalIgnoreCase);
    }
    static string NativePath(string full) {
        if(full.StartsWith(@"\\?\"))return full;
        if(full.StartsWith(@"\\"))return @"\\?\UNC\"+full.Substring(2);
        return @"\\?\"+full;
    }
    static string StripNativePrefix(string path) {
        if(path.StartsWith(@"\\?\UNC\",StringComparison.OrdinalIgnoreCase))return @"\\"+path.Substring(8);
        if(path.StartsWith(@"\\?\",StringComparison.Ordinal))return path.Substring(4);
        return path;
    }
    static string DesktopDirectory() {
        Guid id=new Guid("B4BFCC3A-DB2C-424C-B029-7FE99A87C641");
        IntPtr raw;
        int hr=SHGetKnownFolderPath(ref id,0,IntPtr.Zero,out raw);
        if(hr!=0 || raw==IntPtr.Zero)throw new IOException("无法确定当前用户桌面目录。");
        try {
            string path=Marshal.PtrToStringUni(raw);
            if(String.IsNullOrEmpty(path) || !Path.IsPathRooted(path))throw new IOException("无法确定当前用户桌面目录。");
            return TrimPath(Path.GetFullPath(path));
        } finally { CoTaskMemFree(raw); }
    }
    // Compare the final directory paths through handles so 8.3 aliases, case
    // differences, Unicode/space names and redirected Desktop locations all
    // resolve to the same directory. Junctions below the Desktop resolve
    // elsewhere and therefore fail the direct-child check.
    static string FinalDirectoryPath(string dir) {
        IntPtr handle=CreateFileW(NativePath(dir),FILE_READ_ATTRIBUTES,FILE_SHARE_ALL,IntPtr.Zero,
            OPEN_EXISTING,FILE_FLAG_BACKUP_SEMANTICS,IntPtr.Zero);
        if(handle==InvalidHandle)return null;
        try {
            var buffer=new StringBuilder(32768);
            uint length=GetFinalPathNameByHandleW(handle,buffer,(uint)buffer.Capacity,0);
            if(length==0 || length>=(uint)buffer.Capacity)return null;
            return TrimPath(StripNativePrefix(buffer.ToString(0,(int)length)));
        } finally { CloseHandle(handle); }
    }
    static bool IsDirectDesktopChild(string path,string desktop) {
        string parent;
        try { parent=Path.GetDirectoryName(path); } catch { return false; }
        if(String.IsNullOrEmpty(parent))return false;
        string desktopFinal=FinalDirectoryPath(desktop);
        if(String.IsNullOrEmpty(desktopFinal))return false;
        string parentFinal=FinalDirectoryPath(parent);
        if(String.IsNullOrEmpty(parentFinal))return false;
        return String.Equals(desktopFinal,parentFinal,StringComparison.OrdinalIgnoreCase);
    }
    static bool IsPlainSingleLinkFile(string path) {
        IntPtr handle=CreateFileW(NativePath(path),FILE_READ_ATTRIBUTES,FILE_SHARE_ALL,IntPtr.Zero,
            OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT,IntPtr.Zero);
        if(handle==InvalidHandle)return false;
        try {
            BY_HANDLE_FILE_INFORMATION info;
            if(!GetFileInformationByHandle(handle,out info))return false;
            if((info.FileAttributes & (uint)(FileAttributes.ReparsePoint | FileAttributes.Directory))!=0)return false;
            return info.NumberOfLinks==1;
        } finally { CloseHandle(handle); }
    }
    static void SaveLink(string file,string target,string cwd,string icon,string description) {
        IShellLinkW link=NewLink();
        try {
            link.SetPath(target);
            link.SetWorkingDirectory(cwd);
            link.SetIconLocation(icon,0);
            link.SetArguments("");
            link.SetDescription(description);
            ((IPersistFile)link).Save(file,true);
        } finally { ReleaseLink(link); }
    }
    static IShellLinkW OpenLink(string file) {
        IShellLinkW link=NewLink();
        try {
            ((IPersistFile)link).Load(file,0);
            return link;
        } catch { ReleaseLink(link); throw; }
    }
    static string LinkTarget(IShellLinkW link) {
        var buffer=new StringBuilder(32768);
        link.GetPath(buffer,buffer.Capacity,IntPtr.Zero,0);
        return buffer.ToString();
    }
    static string LinkArguments(IShellLinkW link) {
        var buffer=new StringBuilder(32768);
        link.GetArguments(buffer,buffer.Capacity);
        return buffer.ToString();
    }
    static string LinkWorkingDirectory(IShellLinkW link) {
        var buffer=new StringBuilder(32768);
        link.GetWorkingDirectory(buffer,buffer.Capacity);
        return buffer.ToString();
    }
    static string LinkIconLocation(IShellLinkW link,out int index) {
        var buffer=new StringBuilder(32768);
        link.GetIconLocation(buffer,buffer.Capacity,out index);
        return buffer.ToString();
    }
    // Remove one recorded desktop link only when it is still a plain, single
    // link .lnk directly inside the current user's Desktop Known Folder (or the
    // explicit test-injected Desktop root) and every link field matches the
    // values the GUI recorded. Exit codes: 0 removed,
    // 3 preserved/absent/mismatched, 1 write failure, 2 bad input.
    static int Unlink(string link,string launcher,string cwd,string icon,int expectedIcon,string testDesktop) {
        string path=Path.GetFullPath(link);
        string desktop=testDesktop==null ? DesktopDirectory() : Path.GetFullPath(testDesktop);
        if(!IsDirectDesktopChild(path,desktop))return 3;
        if(!IsPlainSingleLinkFile(path))return 3;
        IShellLinkW old=null;
        string target,arguments,working,iconPath;
        int iconIndex=-1;
        try {
            old=OpenLink(path);
            target=LinkTarget(old);
            arguments=LinkArguments(old);
            working=LinkWorkingDirectory(old);
            iconPath=LinkIconLocation(old,out iconIndex);
        } catch(Exception) { return 3; }
        finally { ReleaseLink(old); }
        if(!String.IsNullOrEmpty(arguments))return 3;
        if(!Path.IsPathRooted(target) || !Path.IsPathRooted(working) || !Path.IsPathRooted(iconPath))return 3;
        if(iconIndex!=expectedIcon)return 3;
        if(!SamePath(target,launcher) || !SamePath(working,cwd) || !SamePath(iconPath,icon))return 3;
        if(!IsDirectDesktopChild(path,desktop) || !IsPlainSingleLinkFile(path))return 3;
        File.Delete(path);
        return 0;
    }
    static void Shortcut(string desktop,string game) {
        string launcher=Child(Dir,"启动中文版.exe");
        Check(File.Exists(launcher) && Digest(launcher)==Digest(Application.ExecutablePath),
            "中文启动器缺失或已改变，请重新解压完整补丁。");
        Check(Path.IsPathRooted(desktop) && Directory.Exists(desktop),"找不到桌面目录。");
        string title=new DirectoryInfo(Root).Name;
        if(String.IsNullOrEmpty(title) || title.IndexOfAny(Path.GetInvalidFileNameChars())>=0)title="游戏";
        title+=" - 中文版";
        string temp=Path.Combine(desktop,Guid.NewGuid().ToString("N")+".lnk");
        try {
            SaveLink(temp,launcher,Root,game,title);
            for(int i=1;i<=100;i++) {
                string dest=Child(desktop,title+(i==1?"":" ("+i+")")+".lnk");
                if(Directory.Exists(dest))continue;
                if(File.Exists(dest)) {
                    IShellLinkW old=null;
                    try {
                        old=OpenLink(dest);
                        int iconIndex;
                        string iconPath=LinkIconLocation(old,out iconIndex);
                        if(SamePath(LinkTarget(old),launcher) &&
                           String.IsNullOrEmpty(LinkArguments(old)) &&
                           SamePath(LinkWorkingDirectory(old),Root) &&
                           SamePath(iconPath,game) && iconIndex==0)return;
                    } catch(COMException) {
                        /* Preserve unreadable links. */
                    } finally { ReleaseLink(old); }
                    continue;
                }
                File.Move(temp,dest);
                return;
            }
            throw new IOException("同名快捷方式过多。");
        } finally { if(File.Exists(temp))File.Delete(temp); }
    }
    static void Run(string action,string desktop){
        bool update=action=="--update";
        string package=update?Child(Root,"YakushaPatch"):Dir;
        if(update)Check(Directory.Exists(package),"请先将 YakushaPatch 与 YakushaUpdate 放在游戏目录旁。");
        PackageInfo m=ReadPackage(package);
        ValidateManifest(m);
        string game=Child(Root,m.exe),data=m.sub==""?Root:Child(Root,m.sub);
        Check(Running(game)==null,"请先关闭游戏。");
        string home=Child(Root,"yakusha"),native=Child(home,"native");
        string lease=Child(home,"portable-active.txt");
        var names=PayloadNames(m.engine);
        Check(m.hashes.Length==names.Length,"清单不完整。");
        string[] dest=m.engine=="rgss"?Array.ConvertAll(Native,n=>Child(native,n)):
            m.engine=="krkr"?new[]{Child(data,m.archive)}:new string[0];
        if(action=="--uninstall"){Cleanup(lease,dest,m);return;}
        Check(Digest(game)==m.executable,"启动程序版本不匹配。");
        for(int i=0;i<names.Length;i++)Check(Digest(Child(package,names[i]))==m.hashes[i],
            update?"已安装的补丁文件缺失或已改变，请使用新版完整补丁。":"补丁文件损坏，请重新解压。");
        Check(!File.Exists(lease),"检测到未清理的临时补丁，请先运行清理程序。");
        foreach(string f in dest)Check(!File.Exists(f),"已有同名文件，请先还原本地翻译或使用干净副本。");
        if(m.engine=="renpy")Check(!File.Exists(Child(data,"yakusha_translation.rpy")) &&
            !File.Exists(Child(data,"yakusha_translation.rpyc")),"请先卸载本地翻译。");
        Check(VersionHash(m,data)==m.data,"游戏数据版本不匹配。");
        if(action=="--check")return;
        if(action=="--update"){Update(m,package);return;}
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
            name=="清理临时补丁.exe"?"--uninstall":name=="创建桌面快捷方式.exe"?"--shortcut":
            name=="更新汉化.exe"?"--update":"";
        if(action=="" || (quiet && action!="--check" && action!="--uninstall" && action!="--shortcut" && action!="--update" && action!="--unlink" && action!="--unlink-test"))return 2;
        if(quiet && action=="--shortcut" && (name!="创建桌面快捷方式.exe" || args.Length!=2 || !Path.IsPathRooted(args[1])))return 2;
        if(action=="--unlink"){
            int iconAt=args.Length==5 ? args[4].LastIndexOf(',') : -1;
            int iconNumber=0;
            if(args.Length!=5 || !Path.IsPathRooted(args[1]) || !Path.IsPathRooted(args[2]) || !Path.IsPathRooted(args[3]) ||
                !Match(args[1],@"\.lnk$") || iconAt<=0 || !Path.IsPathRooted(args[4].Substring(0,iconAt)) ||
                !Match(args[4].Substring(iconAt+1),@"^\d+$") ||
                !int.TryParse(args[4].Substring(iconAt+1),out iconNumber))return 2;
            try { return Unlink(args[1],args[2],args[3],args[4].Substring(0,iconAt),iconNumber,null); }
            catch(Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        }
        if(action=="--unlink-test"){
            // Test-only injection: production cleanup never passes this root.
            int iconAt=args.Length==6 ? args[5].LastIndexOf(',') : -1;
            int iconNumber=0;
            if(args.Length!=6 || !Path.IsPathRooted(args[1]) || !Path.IsPathRooted(args[2]) || !Path.IsPathRooted(args[3]) ||
                !Path.IsPathRooted(args[4]) || !Match(args[2],@"\.lnk$") || iconAt<=0 ||
                !Path.IsPathRooted(args[5].Substring(0,iconAt)) || !Match(args[5].Substring(iconAt+1),@"^\d+$") ||
                !int.TryParse(args[5].Substring(iconAt+1),out iconNumber))return 2;
            try { return Unlink(args[2],args[3],args[4],args[5].Substring(0,iconAt),iconNumber,args[1]); }
            catch(Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        }
        try{
            using(var gate=new System.Threading.Mutex(false,"Local\\YakushaOffline-"+Hash(Root.ToUpperInvariant()))){
                Check(gate.WaitOne(0),"游戏或补丁正在运行。请先关闭游戏。");
                try {Run(action,action!="--shortcut" ? null : quiet ? args[1] : DesktopDirectory());}finally{gate.ReleaseMutex();}
            }
            if(!quiet && action=="--shortcut")MessageBox.Show("中文版桌面快捷方式已就绪。","Yakusha");
            if(!quiet && action=="--update")MessageBox.Show("汉化已更新。请继续使用原来的中文启动器。","Yakusha");
            if(!quiet && action=="--uninstall")MessageBox.Show("临时补丁已清理。","Yakusha");
            return 0;
        }catch(Exception e){
            if(quiet)Console.Error.WriteLine(e.Message);else MessageBox.Show(e.Message,"Yakusha",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
