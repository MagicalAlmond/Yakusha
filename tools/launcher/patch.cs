// Build on Windows using .NET Framework 4:
// csc /nologo /codepage:65001 /target:winexe /optimize+ /out:src\engines\rm\patch-runner.exe tools\launcher\patch.cs
using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using System.Windows.Forms;

#pragma warning disable 0649
[DataContract]
sealed class Manifest {
    [DataMember] public int schema, offset;
    [DataMember] public string engine, exe, executable, core, data, entry, runtime;
    [DataMember] public bool bundled, www;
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

static class Patch {
    static readonly string Source = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Host = Path.GetFullPath(Path.Combine(Source, ".."));
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);

    static void Require(bool condition, string reason) {
        if (!condition) throw new IOException(reason);
    }

    // Every writable path is fixed by this program, never read from a manifest.
    static string Child(string dir, string name) {
        string file = Path.Combine(dir, name);
        try {
            Require((File.GetAttributes(file) & FileAttributes.ReparsePoint) == 0,
                "补丁不支持链接目录或链接文件：" + name);
        } catch (FileNotFoundException) {} catch (DirectoryNotFoundException) {}
        return file;
    }

    static string Hex(byte[] bytes) {
        return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
    }
    static string Hash(byte[] bytes) {
        using (var sha = SHA256.Create()) return Hex(sha.ComputeHash(bytes));
    }
    static string FileHash(string file) {
        using (var sha = SHA256.Create())
        using (var input = File.OpenRead(file)) return Hex(sha.ComputeHash(input));
    }
    static string DataHash(string dir) {
        string[] files = Directory.GetFiles(dir);
        Array.Sort(files, StringComparer.Ordinal);
        var rows = new StringBuilder();
        foreach (string file in files) {
            string ext = Path.GetExtension(file).ToLowerInvariant();
            if (ext != ".json" && ext != ".fishwife") continue;
            string name = Path.GetFileName(file);
            rows.Append(name).Append('\n').Append(FileHash(Child(dir,name))).Append('\n');
        }
        return Hash(Utf8.GetBytes(rows.ToString()));
    }

    static void Write(string file, byte[] bytes, bool replace) {
        string temp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try {
            using (var stream = new FileStream(temp,FileMode.CreateNew,FileAccess.Write))
                stream.Write(bytes,0,bytes.Length);
            if (replace) File.Replace(temp,file,null);
            else File.Move(temp,file);
        } finally { if (File.Exists(temp)) File.Delete(temp); }
    }

    static void BackupSaves(string root, string home) {
        string save = Child(root,"save");
        if (!Directory.Exists(save)) return;
        string dest = Path.Combine(Child(home,"save-backups"),
            "patch-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss") + "-" + Guid.NewGuid().ToString("N"));
        foreach (string file in Directory.GetFiles(save)) {
            string ext = Path.GetExtension(file).ToLowerInvariant();
            if (!Array.Exists(new[]{".rpgsave",".rmmzsave",".jpeg",".jpg",".png",".bak"}, e=>e==ext)) continue;
            Directory.CreateDirectory(dest);
            string name = Path.GetFileName(file);
            File.Copy(Child(save,name),Path.Combine(dest,name),false);
        }
    }

    static byte[] Insert(Manifest m, byte[] original) {
        Require(m.offset > 0 && m.offset <= original.Length,"入口位置无效。");
        string mark = m.bundled
            ? "<script src=\"js/plugins/YAKUSHA_Portable.js\"></script>"
            : "{\"name\":\"YAKUSHA_Portable\",\"status\":true,\"description\":\"\",\"parameters\":{}},";
        byte[] tag = Utf8.GetBytes(mark);
        var result = new byte[original.Length+tag.Length];
        Array.Copy(original,result,m.offset);
        Array.Copy(tag,0,result,m.offset,tag.Length);
        Array.Copy(original,m.offset,result,m.offset+tag.Length,original.Length-m.offset);
        return result;
    }

    static Manifest ReadManifest(string file) {
        using (var input = File.OpenRead(file)) {
            Require(input.Length < 8192, "补丁信息无效。");
            return (Manifest)new DataContractJsonSerializer(typeof(Manifest)).ReadObject(input);
        }
    }

    static byte[] Decode(byte[] basis, string delta, string expected) {
        const string invalid = "差分包损坏，请重新解压。";
        using (var reader = new BinaryReader(File.OpenRead(delta))) {
            var stream = reader.BaseStream;
            Require(stream.Length <= 160*1024*1024 && reader.ReadUInt32() == 0x31444b59,invalid);
            Require(Hex(reader.ReadBytes(32)) == Hash(basis),"差分包与已安装的译文版本不匹配，请使用对应的更新包或新版完整补丁。");
            int size = reader.ReadInt32();
            Require(size > 0 && size <= 128*1024*1024,invalid);
            var result = new byte[size];
            int pos = 0;
            while (pos < size) {
                int length = reader.ReadInt32();
                Require(length != 0 && length >= pos-size && length <= size-pos,invalid);
                if (length > 0) {
                    int offset = reader.ReadInt32();
                    Require(offset >= 0 && offset <= basis.Length-length,invalid);
                    Buffer.BlockCopy(basis,offset,result,pos,length);
                } else {
                    length = -length;
                    Require(reader.Read(result,pos,length) == length,invalid);
                }
                pos += length;
            }
            Require(stream.Position == stream.Length && Hash(result) == expected,invalid);
            return result;
        }
    }

    static void Update(Manifest m, string manifest, string runtime, byte[] basis, string plugin, string receipt) {
        string target = Child(Source,"manifest.json");
        Manifest next = ReadManifest(target);
        Require(next.schema == m.schema && next.bundled == m.bundled && next.www == m.www &&
            next.engine == m.engine && next.exe == m.exe && next.executable == m.executable &&
            next.core == m.core && next.data == m.data && next.entry == m.entry && next.offset == m.offset,
            "差分包与游戏版本不匹配。");
        Require(File.ReadAllText(receipt) == m.runtime,"已安装的译文与补丁文件夹不一致，请先重新安装完整补丁。");
        if (next.runtime == m.runtime) return;
        byte[] result = Decode(basis,Child(Source,"runtime.delta"),next.runtime);
        // All version checks precede writes. Reverse completed changes if any replacement fails.
        Write(runtime,result,true);
        try {
            Write(plugin,result,true);
            try {
                Write(receipt,Utf8.GetBytes(next.runtime),true);
                try { Write(manifest,File.ReadAllBytes(target),true); }
                catch { Write(receipt,Utf8.GetBytes(m.runtime),true); throw; }
            } catch { Write(plugin,basis,true); throw; }
        } catch { Write(runtime,basis,true); throw; }
    }

    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, EntryPoint="GetLongPathNameW", ExactSpelling=true, SetLastError=true)]
    static extern uint GetLongPathNameW([MarshalAs(UnmanagedType.LPWStr)] string shortPath,
        [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder longPath, uint cchBuffer);

    static string TrimPath(string value) {
        string trimmed = value.TrimEnd('\\','/');
        if (trimmed.Length == 2 && trimmed[1] == ':') trimmed += "\\";
        return trimmed;
    }

    static string NormalizePath(string value) {
        if (String.IsNullOrEmpty(value)) return "";
        string full;
        try { full = TrimPath(Path.GetFullPath(value)); } catch { return value; }
        var buffer = new StringBuilder(32768);
        uint length = GetLongPathNameW(full,buffer,(uint)buffer.Capacity);
        if (length > 0 && length < (uint)buffer.Capacity) {
            string expanded = buffer.ToString(0,(int)length);
            try { expanded = TrimPath(Path.GetFullPath(expanded)); } catch {}
            if (expanded.Length > 0) full = expanded;
        }
        return full;
    }

    static bool SamePath(string left, string right) {
        return String.Equals(NormalizePath(left),NormalizePath(right),StringComparison.OrdinalIgnoreCase);
    }

    static IShellLinkW NewLink() {
        return (IShellLinkW)Activator.CreateInstance(
            Type.GetTypeFromCLSID(new Guid("00021401-0000-0000-C000-000000000046")));
    }

    static void ReleaseLink(object link) {
        if (link != null && Marshal.IsComObject(link)) Marshal.FinalReleaseComObject(link);
    }

    static void SaveLink(string file, string target, string cwd, string icon, string description) {
        IShellLinkW link = NewLink();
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
        IShellLinkW link = NewLink();
        try {
            ((IPersistFile)link).Load(file,0);
            return link;
        } catch { ReleaseLink(link); throw; }
    }

    static string LinkText(StringBuilder buffer) { return buffer.ToString(); }

    static string LinkTarget(IShellLinkW link) {
        var buffer = new StringBuilder(32768);
        link.GetPath(buffer,buffer.Capacity,IntPtr.Zero,0);
        return LinkText(buffer);
    }

    static string LinkArguments(IShellLinkW link) {
        var buffer = new StringBuilder(32768);
        link.GetArguments(buffer,buffer.Capacity);
        return LinkText(buffer);
    }

    static string LinkWorkingDirectory(IShellLinkW link) {
        var buffer = new StringBuilder(32768);
        link.GetWorkingDirectory(buffer,buffer.Capacity);
        return LinkText(buffer);
    }

    static string LinkIconLocation(IShellLinkW link, out int index) {
        var buffer = new StringBuilder(32768);
        link.GetIconLocation(buffer,buffer.Capacity,out index);
        return LinkText(buffer);
    }

    static void Shortcut(string dir, string package, string game) {
        string launcher = Child(package,"启动中文版.exe");
        Require(File.Exists(launcher) && Directory.Exists(dir),"找不到中文启动器或桌面目录。");
        string title = new DirectoryInfo(Host).Name + " - 中文版";
        string temp = Path.Combine(dir,Guid.NewGuid().ToString("N")+".lnk");
        try {
            SaveLink(temp,launcher,Host,game,title);
            for (int i=1; i<=100; i++) {
                string dest = Child(dir,title+(i==1 ? "" : " ("+i+")")+".lnk");
                if (File.Exists(dest)) {
                    string target = null, arguments = null, cwd = null, icon = null;
                    int iconIndex = -1;
                    IShellLinkW previous = null;
                    try {
                        previous = OpenLink(dest);
                        target = LinkTarget(previous);
                        arguments = LinkArguments(previous);
                        cwd = LinkWorkingDirectory(previous);
                        icon = LinkIconLocation(previous,out iconIndex);
                    } catch (COMException) { /* Preserve unreadable links. */ }
                    finally { ReleaseLink(previous); }
                    if (SamePath(target,launcher) && String.IsNullOrEmpty(arguments) &&
                        SamePath(cwd,Host) && SamePath(icon,game) && iconIndex == 0) return;
                    continue;
                }
                File.Move(temp,dest);
                return;
            }
            throw new IOException("同名快捷方式过多。");
        } finally { if (File.Exists(temp)) File.Delete(temp); }
    }

    static void Run(string action, string desktop) {
        string package = action == "--update" || action == "--shortcut" ? Child(Host,"YakushaPatch") : Source;
        string manifest = Child(package,"manifest.json");
        Manifest m = ReadManifest(manifest);
        Require(m.schema == 1 && (m.engine == "mv" || m.engine == "mz") &&
            !String.IsNullOrEmpty(m.exe) && m.exe.Length > 4 &&
            m.exe.IndexOfAny(Path.GetInvalidFileNameChars()) < 0 && !m.exe.Contains("..") &&
            m.exe.EndsWith(".exe",StringComparison.OrdinalIgnoreCase),"不支持的补丁版本或游戏文件名。");
        string game = Child(Host,m.exe);
        string root = m.www ? Child(Host,"www") : Host;
        string js = Child(root,"js");
        string plugins = Child(js,"plugins");
        string entry = m.bundled ? Child(root,"index.html") : Child(js,"plugins.js");
        string plugin = Child(plugins,"YAKUSHA_Portable.js");
        string home = Child(root,"yakusha");
        string backup = Child(home,"portable-entry.bak");
        string receipt = Child(home,"portable-runtime.sha256");
        bool installed = File.Exists(backup);
        const string mismatch = "游戏版本或入口不匹配。请确认补丁已解压到正确的游戏目录，并使用对应版本的原版游戏。";
        const string conflict = "现有翻译或游戏入口已变动。为保留已有文件，操作已停止。请检查安装状态。";
        Require(File.Exists(entry),mismatch);
        byte[] original = File.ReadAllBytes(installed ? backup : entry);
        Require(Hash(original) == m.entry,mismatch);
        byte[] patched = Insert(m,original);
        Require(File.Exists(plugin) == installed && File.Exists(receipt) == installed,conflict);
        if (installed) {
            Require(FileHash(entry) == Hash(patched) && File.ReadAllText(receipt) == FileHash(plugin),conflict);
        }
        if (action == "--uninstall") {
            if (!installed) return;
            Write(entry,original,true);
            File.Delete(plugin);
            File.Delete(receipt);
            File.Delete(backup);
            return;
        }

        string core = m.bundled ? "game.js" : m.engine == "mz" ? "rmmz_core.js" : "rpg_core.js";
        Require(!File.Exists(Child(plugins,"YAKUSHA_Translator.js")),conflict);
        Require(File.Exists(game) && FileHash(game) == m.executable && FileHash(Child(js,core)) == m.core &&
            DataHash(Child(root,"data")) == m.data,mismatch);
        string runtimePath = Child(package,"runtime.js");
        byte[] runtime = File.ReadAllBytes(runtimePath);
        Require(Hash(runtime) == m.runtime,"补丁内容已损坏，请重新解压。");
        if (action == "--check") return;
        if (action == "--shortcut") { Shortcut(desktop,package,game); return; }
        if (action == "--update") {
            Require(installed,"请先安装对应的完整汉化补丁。");
            Update(m,manifest,runtimePath,runtime,plugin,receipt);
            return;
        }
        if (!installed) {
            BackupSaves(root,home);
            Directory.CreateDirectory(home);
            Directory.CreateDirectory(plugins);
            Write(backup,original,false);
            try {
                Write(plugin,runtime,false);
                try {
                    Write(receipt,Utf8.GetBytes(m.runtime),false);
                    try { Write(entry,patched,true); }
                    catch { File.Delete(receipt); throw; }
                } catch { File.Delete(plugin); throw; }
            } catch { File.Delete(backup); throw; }
        } else if (File.ReadAllText(receipt) != m.runtime) {
            byte[] previous = File.ReadAllBytes(plugin);
            Write(plugin,runtime,true);
            try { Write(receipt,Utf8.GetBytes(m.runtime),true); }
            catch { Write(plugin,previous,true); throw; }
        }
        if (action == "--install") return;
        var start = new ProcessStartInfo(game) { WorkingDirectory=Host, UseShellExecute=false };
        foreach (string key in new[]{"YAKUSHA_API_KEY","DEEPSEEK_API_KEY","OPENAI_API_KEY","YAKUSHA_OCR_API_KEY"})
            start.EnvironmentVariables.Remove(key);
        start.EnvironmentVariables["YAKUSHA_GAME_LANGUAGE"] = "zh";
        Process.Start(start);
    }

    [STAThread]
    static int Main(string[] args) {
        bool quiet = args.Length > 0;
        string name = Path.GetFileName(Application.ExecutablePath);
        string action = quiet ? args[0] :
            name == "卸载补丁.exe" ? "--uninstall" : name == "更新汉化.exe" ? "--update" :
            name == "创建桌面快捷方式.exe" ? "--shortcut" : name == "启动中文版.exe" ? "--launch" : "";
        if (action == "" || (quiet && action != "--check" && action != "--install" &&
            action != "--uninstall" && action != "--update" && action != "--shortcut")) return 2;
        try {
            if (!quiet && action == "--uninstall" && MessageBox.Show(
                "请先关闭游戏。卸载独立汉化补丁并保留存档和备份？","Yakusha",
                MessageBoxButtons.YesNo,MessageBoxIcon.Question) != DialogResult.Yes) return 0;
            using (var gate = new System.Threading.Mutex(false,"Local\\YakushaPatch-"+Hash(Utf8.GetBytes(Host.ToUpperInvariant())))) {
                Require(gate.WaitOne(0),"补丁正在处理中，请稍后再试。");
                try { Run(action,args.Length == 2 ? args[1] : Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory)); }
                finally { gate.ReleaseMutex(); }
            }
            if (!quiet && action == "--shortcut") MessageBox.Show("中文版桌面快捷方式已就绪。","Yakusha");
            if (!quiet && action == "--update") MessageBox.Show("汉化已更新。请继续使用原来的中文启动器。","Yakusha");
            if (!quiet && action == "--uninstall") MessageBox.Show("补丁已卸载，可移除 YakushaPatch 文件夹。","Yakusha");
            return 0;
        } catch (Exception e) {
            if (!quiet) MessageBox.Show(e.Message,"Yakusha",MessageBoxButtons.OK,MessageBoxIcon.Error);
            else Console.Error.WriteLine(e.Message);
            return 1;
        }
    }
}
