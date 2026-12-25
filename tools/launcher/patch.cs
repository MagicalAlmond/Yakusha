// Build on Windows using .NET Framework 4:
// csc /nologo /codepage:65001 /target:winexe /optimize+ /out:src\engines\rm\patch-runner.exe tools\launcher\patch.cs
using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Security.Cryptography;
using System.Windows.Forms;

[DataContract]
sealed class Manifest {
    [DataMember] public int schema, offset;
    [DataMember] public string engine, exe, executable, core, data, entry, runtime;
    [DataMember] public bool bundled, www;
}

static class Patch {
    static readonly string Package = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Host = Path.GetFullPath(Path.Combine(Package, ".."));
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

    static void Run(string action) {
        Manifest m;
        using (var input = File.OpenRead(Child(Package,"manifest.json"))) {
            Require(input.Length < 8192, "补丁信息无效。");
            m = (Manifest)new DataContractJsonSerializer(typeof(Manifest)).ReadObject(input);
        }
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
        byte[] runtime = File.ReadAllBytes(Child(Package,"runtime.js"));
        Require(Hash(runtime) == m.runtime,"补丁内容已损坏，请重新解压。");
        if (action == "--check") return;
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
        string action = quiet ? args[0] :
            Path.GetFileName(Application.ExecutablePath) == "卸载补丁.exe" ? "--uninstall" : "--launch";
        if (quiet && action != "--check" && action != "--install" && action != "--uninstall") return 2;
        try {
            if (!quiet && action == "--uninstall" && MessageBox.Show(
                "请先关闭游戏。卸载独立汉化补丁并保留存档和备份？","Yakusha",
                MessageBoxButtons.YesNo,MessageBoxIcon.Question) != DialogResult.Yes) return 0;
            using (var gate = new System.Threading.Mutex(false,"Local\\YakushaPatch-"+Hash(Utf8.GetBytes(Host.ToUpperInvariant())))) {
                Require(gate.WaitOne(0),"补丁正在处理中，请稍后再试。");
                try { Run(action); } finally { gate.ReleaseMutex(); }
            }
            if (!quiet && action == "--uninstall") MessageBox.Show("补丁已卸载，可移除 YakushaPatch 文件夹。","Yakusha");
            return 0;
        } catch (Exception e) {
            if (!quiet) MessageBox.Show(e.Message,"Yakusha",MessageBoxButtons.OK,MessageBoxIcon.Error);
            else Console.Error.WriteLine(e.Message);
            return 1;
        }
    }
}
