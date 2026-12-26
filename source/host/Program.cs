using System.Diagnostics;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace IronveilTD;

internal static class AppPaths
{
    public static readonly string Root = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "IRONVEIL-TD");
    public static readonly string LogFile = Path.Combine(Root, "host.log");

    public static void Log(string message)
    {
        try
        {
            Directory.CreateDirectory(Root);
            File.AppendAllText(LogFile,
                $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {message}{Environment.NewLine}", Encoding.UTF8);
        }
        catch { /* logging must never crash the app */ }
    }
}

/// <summary>Extracts the embedded wwwroot payload into a content-addressed cache folder.</summary>
internal static class PayloadManager
{
    private const string ResourceName = "payload.zip";
    private const string VirtualHost = "ironveil.local";

    public static string EnsurePayload(out string stamp)
    {
        var overrideDir = Environment.GetEnvironmentVariable("IRONVEIL_PAYLOAD_DIR");
        if (!string.IsNullOrWhiteSpace(overrideDir) && Directory.Exists(overrideDir))
        {
            stamp = "override-" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(overrideDir))).Substring(0, 8).ToLowerInvariant();
            return overrideDir;
        }

        var asm = Assembly.GetExecutingAssembly();
        using var stream = asm.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException("内置资源 payload.zip 缺失，请重新构建程序。");
        using var ms = new MemoryStream();
        stream.CopyTo(ms);
        var bytes = ms.ToArray();
        stamp = Convert.ToHexString(SHA256.HashData(bytes)).Substring(0, 12).ToLowerInvariant();

        var payloadDir = Path.Combine(AppPaths.Root, "payload", stamp);
        var marker = Path.Combine(payloadDir, ".complete");
        if (File.Exists(marker) && File.Exists(Path.Combine(payloadDir, "index.html")))
            return payloadDir;

        var tempDir = payloadDir + ".tmp-" + Environment.ProcessId;
        if (Directory.Exists(tempDir)) Directory.Delete(tempDir, true);
        Directory.CreateDirectory(tempDir);
        var rootFull = Path.GetFullPath(tempDir) + Path.DirectorySeparatorChar;

        using (var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read))
        {
            foreach (var entry in zip.Entries)
            {
                var dest = Path.GetFullPath(Path.Combine(tempDir, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
                if (!dest.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("非法的归档条目：" + entry.FullName);
                if (string.IsNullOrEmpty(entry.Name))
                {
                    Directory.CreateDirectory(dest);
                }
                else
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
                    entry.ExtractToFile(dest, overwrite: true);
                }
            }
        }
        File.WriteAllText(Path.Combine(tempDir, ".complete"), stamp);
        if (Directory.Exists(payloadDir)) Directory.Delete(payloadDir, true);
        Directory.Move(tempDir, payloadDir);
        AppPaths.Log($"payload extracted: {stamp} -> {payloadDir}");
        return payloadDir;
    }

    public static string VirtualHostName => VirtualHost;
}

internal sealed class MainForm : Form
{
    private readonly string _payloadDir;
    private readonly string _userDataDir;
    private WebView2 _web;
    private Panel _splash;
    private bool _fullscreen;
    private FormBorderStyle _prevBorder = FormBorderStyle.Sizable;
    private FormWindowState _prevState = FormWindowState.Normal;
    private Rectangle _prevBounds;
    private bool _initStarted;
    private LanBridge _lan;

    public MainForm(string payloadDir, string userDataDir)
    {
        _payloadDir = payloadDir;
        _userDataDir = userDataDir;
        Text = "IRONVEIL // 钢铁防线";
        BackColor = Color.FromArgb(10, 13, 17);
        ForeColor = Color.FromArgb(236, 229, 219);
        StartPosition = FormStartPosition.CenterScreen;
        var wa = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1440, 900);
        Size = new Size(Math.Min(1440, Math.Max(1024, wa.Width - 60)), Math.Min(900, Math.Max(640, wa.Height - 60)));
        MinimumSize = new Size(1024, 640);
        KeyPreview = false;
        AutoScaleMode = AutoScaleMode.Dpi;
        try
        {
            var exe = Environment.ProcessPath;
            if (!string.IsNullOrEmpty(exe)) Icon = Icon.ExtractAssociatedIcon(exe);
        }
        catch { /* icon is cosmetic */ }

        _splash = new Panel { Dock = DockStyle.Fill, BackColor = Color.FromArgb(10, 13, 17) };
        var title = new Label
        {
            Dock = DockStyle.Fill,
            TextAlign = ContentAlignment.MiddleCenter,
            ForeColor = Color.FromArgb(240, 230, 215),
            Font = new Font("Segoe UI Semibold", 26f, FontStyle.Bold),
            Text = "IRONVEIL // 钢铁防线\r\n\r\n正在启动 3D 战场…",
        };
        _splash.Controls.Add(title);
        Controls.Add(_splash);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        try
        {
            int on = 1;
            // DWMWA_USE_IMMERSIVE_DARK_MODE (20); 19 for older builds
            if (DwmSetWindowAttribute(Handle, 20, ref on, sizeof(int)) != 0)
                DwmSetWindowAttribute(Handle, 19, ref on, sizeof(int));
            int corner = 2; // DWMWCP_ROUND
            DwmSetWindowAttribute(Handle, 33, ref corner, sizeof(int));
        }
        catch { /* dark title bar is cosmetic */ }
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        if (_initStarted) return;
        _initStarted = true;
        await InitializeWebViewAsync();
    }

    private static string BuildBrowserArguments()
    {
        var sb = new StringBuilder();
        sb.Append("--ignore-gpu-blocklist --enable-gpu-rasterization --enable-zero-copy ");
        sb.Append("--disable-background-timer-throttling --disable-renderer-backgrounding ");
        sb.Append("--disable-backgrounding-occluded-windows ");
        sb.Append("--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,Translate,msEdgeTranslate,EdgeTranslate ");
        sb.Append("--autoplay-policy=no-user-gesture-required --disable-pinch --overscroll-history-navigation=0 ");
        var debugPort = Environment.GetEnvironmentVariable("IRONVEIL_DEBUG_PORT");
        if (!string.IsNullOrWhiteSpace(debugPort) && int.TryParse(debugPort, out var port) && port > 0)
            sb.Append("--remote-debugging-port=").Append(port).Append(" --remote-debugging-address=127.0.0.1 --remote-allow-origins=* ");
        return sb.ToString().Trim();
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            Directory.CreateDirectory(_userDataDir);
            var args = BuildBrowserArguments();
            AppPaths.Log($"init webview2: payload={_payloadDir} userData={_userDataDir} args={args}");
            var env = await CoreWebView2Environment.CreateAsync(
                browserExecutableFolder: null,
                userDataFolder: _userDataDir,
                options: new CoreWebView2EnvironmentOptions { AdditionalBrowserArguments = args });

            _web = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(10, 13, 17),
                AllowExternalDrop = false,
            };
            Controls.Add(_web);
            _web.BringToFront();
            await _web.EnsureCoreWebView2Async(env);

            var core = _web.CoreWebView2;
            var s = core.Settings;
            s.AreDefaultContextMenusEnabled = false;
            s.AreDevToolsEnabled = false;
            s.AreBrowserAcceleratorKeysEnabled = false;
            s.IsStatusBarEnabled = false;
            s.IsZoomControlEnabled = false;
            s.IsPinchZoomEnabled = false;
            s.IsSwipeNavigationEnabled = false;
            s.IsPasswordAutosaveEnabled = false;
            s.IsGeneralAutofillEnabled = false;
            s.IsWebMessageEnabled = true;
            s.IsBuiltInErrorPageEnabled = true;

            core.WebMessageReceived += OnWebMessageReceived;
            _lan = new LanBridge(payload => PostToWeb(payload));
            core.NavigationStarting += (_, ev) =>
            {
                if (!ev.Uri.StartsWith($"https://{PayloadManager.VirtualHostName}/", StringComparison.OrdinalIgnoreCase))
                {
                    AppPaths.Log("blocked navigation: " + ev.Uri);
                    ev.Cancel = true;
                }
            };
            core.NewWindowRequested += (_, ev) => { ev.Handled = true; };
            core.NavigationCompleted += (_, ev) =>
            {
                AppPaths.Log($"navigation completed: success={ev.IsSuccess} webError={ev.WebErrorStatus}");
                if (_splash != null) { _splash.Visible = false; _splash.Dispose(); _splash = null; }
                if (!ev.IsSuccess)
                    MessageBox.Show(this, "无法载入游戏页面（" + ev.WebErrorStatus + "）。\n请重新启动 IRONVEIL-TD.exe。",
                        "IRONVEIL // 钢铁防线", MessageBoxButtons.OK, MessageBoxIcon.Error);
            };
            core.ProcessFailed += (_, ev) =>
            {
                AppPaths.Log("webview process failed: " + ev.ProcessFailedKind);
                if (ev.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited && !IsDisposed)
                {
                    BeginInvoke(new Action(() =>
                    {
                        try { if (_web?.CoreWebView2 != null) _web.Reload(); } catch { /* ignore */ }
                    }));
                }
            };

            core.SetVirtualHostNameToFolderMapping(
                PayloadManager.VirtualHostName, _payloadDir, CoreWebView2HostResourceAccessKind.Allow);
            _web.Source = new Uri($"https://{PayloadManager.VirtualHostName}/index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            AppPaths.Log("WebView2 runtime not found");
            MessageBox.Show(this,
                "未检测到 Microsoft Edge WebView2 运行时。\n\nIRONVEIL 使用系统自带的 WebView2 渲染 3D 画面，请安装 WebView2 Runtime（Windows 11 通常已预装）后重试。",
                "IRONVEIL // 钢铁防线", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
        catch (Exception ex)
        {
            AppPaths.Log("init failed: " + ex);
            MessageBox.Show(this, "启动失败：" + ex.Message + "\n\n详细信息已写入：\n" + AppPaths.LogFile,
                "IRONVEIL // 钢铁防线", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            if (!doc.RootElement.TryGetProperty("type", out var t) || t.ValueKind != JsonValueKind.String) return;
            switch (t.GetString())
            {
                case "toggleFullscreen":
                    ToggleFullscreen();
                    break;
                case "lanHost":
                    {
                        int port = ReadInt(doc.RootElement, "port", LanBridge.DefaultPort);
                        string name = ReadString(doc.RootElement, "name", "IRONVEIL 房间");
                        _lan?.Host(port, name);
                        break;
                    }
                case "lanDiscover":
                    _lan?.Discover();
                    break;
                case "lanJoin":
                    {
                        string ip = ReadString(doc.RootElement, "ip", "");
                        int port = ReadInt(doc.RootElement, "port", LanBridge.DefaultPort);
                        if (ip.Length > 0) _lan?.Join(ip, port);
                        break;
                    }
                case "lanSend":
                    {
                        if (doc.RootElement.TryGetProperty("data", out var dataEl))
                        {
                            string raw = dataEl.ValueKind == JsonValueKind.String ? (dataEl.GetString() ?? "") : dataEl.GetRawText();
                            _lan?.Send(raw);
                        }
                        break;
                    }
                case "lanClose":
                    _lan?.Close();
                    break;
            }
        }
        catch (Exception ex) { AppPaths.Log("web message error: " + ex.Message); }
    }

    private static string ReadString(JsonElement el, string name, string fallback)
        => el.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? fallback) : fallback;

    private static int ReadInt(JsonElement el, string name, int fallback)
        => el.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetInt32(out var n) ? n : fallback;

    /// <summary>任意线程 → UI 线程：把 LAN 宿主事件以 JSON 形式投递给页面（window.chrome.webview message）。</summary>
    private void PostToWeb(object payload)
    {
        if (IsDisposed || !IsHandleCreated) return;
        string json;
        try { json = JsonSerializer.Serialize(payload); } catch { return; }
        try
        {
            if (InvokeRequired) BeginInvoke(new Action(() => PostToWebJson(json)));
            else PostToWebJson(json);
        }
        catch { /* 窗口关闭过程中忽略 */ }
    }

    private void PostToWebJson(string json)
    {
        try
        {
            if (!IsDisposed && _web?.CoreWebView2 != null) _web.CoreWebView2.PostWebMessageAsJson(json);
        }
        catch { /* WebView 可能已销毁 */ }
    }

    private void ToggleFullscreen()
    {
        if (!_fullscreen)
        {
            _prevBorder = FormBorderStyle;
            _prevState = WindowState;
            _prevBounds = Bounds;
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Normal;
            Bounds = Screen.FromControl(this).Bounds;
            _fullscreen = true;
        }
        else
        {
            FormBorderStyle = _prevBorder == FormBorderStyle.None ? FormBorderStyle.Sizable : _prevBorder;
            Bounds = _prevBounds;
            WindowState = _prevState;
            _fullscreen = false;
        }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        try { _lan?.Dispose(); } catch { /* ignore */ }
        _lan = null;
        try { _web?.Dispose(); } catch { /* ignore */ }
        base.OnFormClosed(e);
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
}

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        using var mutex = new Mutex(true, @"Local\IRONVEIL-TD-SingleInstance", out bool createdNew);
        if (!createdNew)
        {
            MessageBox.Show("IRONVEIL 已在运行中。", "IRONVEIL // 钢铁防线", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        try
        {
            var payloadDir = PayloadManager.EnsurePayload(out var stamp);
            var userDataDir = Path.Combine(AppPaths.Root, "WebView2", stamp);
            Application.Run(new MainForm(payloadDir, userDataDir));
        }
        catch (Exception ex)
        {
            AppPaths.Log("fatal: " + ex);
            MessageBox.Show("IRONVEIL 启动失败：" + ex.Message + "\n\n日志：" + AppPaths.LogFile,
                "IRONVEIL // 钢铁防线", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}