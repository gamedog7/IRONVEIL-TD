using System.ComponentModel;
using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;

namespace IronveilTD;

/// <summary>局域网 1V1 对战宿主：TCP 房间、UDP 局域网发现、Windows 防火墙入站规则自动放行。</summary>
internal sealed class LanBridge : IDisposable
{
    public const int DefaultPort = 47100;
    private const int PortSpan = 20;                 // 默认端口段 47100-47119
    private const int UdpPort = 47101;               // 局域网发现（UDP 广播）
    private const string DiscoverMessage = "IRONVEIL_LAN_DISCOVER_V2";
    private const string TcpRuleName = "IRONVEIL LAN TCP";
    private const string UdpRuleName = "IRONVEIL LAN UDP";

    private readonly Action<object> _emit;
    private readonly object _gate = new object();
    private readonly object _writeGate = new object();
    private int _session;
    private TcpListener? _listener;
    private UdpClient? _udp;
    private TcpClient? _client;
    private NetworkStream? _stream;
    private volatile bool _disposed;

    public LanBridge(Action<object> emit) { _emit = emit; }

    private void Emit(object payload)
    {
        if (_disposed) return;
        try { _emit(payload); } catch { /* 窗口可能正在关闭 */ }
    }

    private int NextSession()
    {
        lock (_gate) { _session++; return _session; }
    }

    private bool IsCurrent(int session)
    {
        lock (_gate) return _session == session && !_disposed;
    }

    // ============================================================ 主机：创建房间
    public void Host(int preferredPort, string roomName)
    {
        int session = NextSession();
        CloseSockets();
        if (preferredPort < 1024 || preferredPort > 65535) preferredPort = DefaultPort;
        string room = string.IsNullOrWhiteSpace(roomName) ? "IRONVEIL 房间" : roomName.Trim();
        if (room.Length > 24) room = room.Substring(0, 24);

        Task.Run(() =>
        {
            TcpListener? listener = null;
            int bound = 0;
            string lastError = "";
            for (int i = 0; i < PortSpan; i++)
            {
                int p = preferredPort + i;
                if (p > 65535) break;
                try
                {
                    var l = new TcpListener(IPAddress.Any, p);
                    l.Start();
                    bound = p; listener = l;
                    break;
                }
                catch (SocketException ex) { lastError = ex.Message; }
            }
            if (listener == null)
            {
                Emit(new { type = "lan", ev = "error", message = $"无法在端口 {preferredPort}–{Math.Min(65535, preferredPort + PortSpan - 1)} 上创建房间：{lastError}" });
                return;
            }
            if (!IsCurrent(session)) { try { listener.Stop(); } catch { } return; }
            lock (_gate) { _listener = listener; }

            var addresses = LocalAddresses();
            AppPaths.Log($"lan host listening: port={bound} room={room} addrs={string.Join(",", addresses)}");
            Emit(new { type = "lan", ev = "hosting", port = bound, name = room, addresses });

            // UDP 发现应答（同一局域网的客机搜索房间时收到）
            StartUdpResponder(session, bound, room);

            // 防火墙自动放行：先立即回报 checking，再在后台检查 / 添加入站规则（必要时弹 UAC）
            Task.Run(() =>
            {
                if (!IsCurrent(session)) return;
                Emit(new { type = "lan", ev = "firewall", status = "checking", message = "正在检查防火墙规则…" });
                FirewallHelper.Result fw;
                try { fw = FirewallHelper.Ensure(bound, UdpPort); }
                catch (Exception ex) { fw = new FirewallHelper.Result { Status = "error", Message = ex.Message }; }
                AppPaths.Log($"lan firewall: {fw.Status} {fw.Message}");
                if (IsCurrent(session)) Emit(new { type = "lan", ev = "firewall", status = fw.Status, message = fw.Message });
            });

            AcceptLoop(session, listener);
        });
    }

    private void AcceptLoop(int session, TcpListener listener)
    {
        Task.Run(async () =>
        {
            while (IsCurrent(session))
            {
                TcpClient client;
                try { client = await listener.AcceptTcpClientAsync().ConfigureAwait(false); }
                catch (Exception) { break; }
                if (!IsCurrent(session)) { try { client.Close(); } catch { } break; }

                // 只接受一位对手；如已有连接则拒绝新的接入
                bool accepted = false;
                lock (_gate)
                {
                    if (_client == null)
                    {
                        try { client.NoDelay = true; } catch { }
                        _client = client;
                        _stream = client.GetStream();
                        accepted = true;
                    }
                }
                if (!accepted)
                {
                    try { client.Close(); } catch { }
                    continue;
                }
                AppPaths.Log($"lan peer connected: {client.Client.RemoteEndPoint}");
                Emit(new { type = "lan", ev = "peerConnected" });
                StartReadLoop(session, client, "host");
            }
        });
    }

    // ============================================================ 客机：加入房间
    public void Join(string host, int port)
    {
        int session = NextSession();
        CloseSockets();
        if (port < 1 || port > 65535) port = DefaultPort;
        host = (host ?? "").Trim();
        if (host.Length == 0) { Emit(new { type = "lan", ev = "error", message = "主机地址为空" }); return; }

        Task.Run(async () =>
        {
            TcpClient? client = null;
            try
            {
                client = new TcpClient { NoDelay = true };
                using var cts = new CancellationTokenSource(4000);
                await client.ConnectAsync(host, port, cts.Token).ConfigureAwait(false);
                if (!IsCurrent(session)) { try { client.Close(); } catch { } return; }
                lock (_gate) { _client = client; _stream = client.GetStream(); }
                AppPaths.Log($"lan joined: {host}:{port}");
                Emit(new { type = "lan", ev = "joined", host, port });
                StartReadLoop(session, client, "guest");
            }
            catch (OperationCanceledException)
            {
                try { client?.Close(); } catch { }
                if (IsCurrent(session))
                    Emit(new { type = "lan", ev = "error", message = $"连接 {host}:{port} 超时（4 秒）· 请确认主机已创建房间、双方在同一局域网，且防火墙已放行" });
            }
            catch (SocketException ex)
            {
                try { client?.Close(); } catch { }
                if (IsCurrent(session))
                    Emit(new { type = "lan", ev = "error", message = $"无法连接 {host}:{port}：{ex.Message}" });
            }
            catch (Exception ex)
            {
                try { client?.Close(); } catch { }
                if (IsCurrent(session)) Emit(new { type = "lan", ev = "error", message = "连接失败：" + ex.Message });
            }
        });
    }

    // ============================================================ 读写循环
    private void StartReadLoop(int session, TcpClient client, string role)
    {
        Task.Run(() =>
        {
            try
            {
                using var reader = new StreamReader(client.GetStream(), Encoding.UTF8, false, 4096, leaveOpen: true);
                while (IsCurrent(session))
                {
                    string? line = reader.ReadLine();
                    if (line == null) break;
                    if (line.Length == 0) continue;
                    if (line.Length > 16384) continue; // 丢弃异常超大报文
                    AppPaths.Log("lan <- " + Short(line));
                    Emit(new { type = "lan", ev = "message", raw = line });
                }
            }
            catch (Exception ex) { AppPaths.Log($"lan read loop ({role}) ended: {ex.Message}"); }
            if (!IsCurrent(session)) return;

            bool had;
            lock (_gate)
            {
                had = ReferenceEquals(_client, client);
                if (had) { _client = null; _stream = null; }
            }
            try { client.Close(); } catch { }
            if (had)
            {
                AppPaths.Log($"lan peer left ({role})");
                Emit(new { type = "lan", ev = "peerLeft" });
            }
        });
    }

    public void Send(string raw)
    {
        if (string.IsNullOrEmpty(raw)) return;
        NetworkStream? stream;
        lock (_gate) stream = _stream;
        var line = raw.Replace("\r", "").Replace("\n", "");
        if (stream == null) { AppPaths.Log("lan -> dropped (no peer): " + Short(line)); return; }
        var bytes = Encoding.UTF8.GetBytes(line + "\n");
        try
        {
            lock (_writeGate) { stream.Write(bytes, 0, bytes.Length); stream.Flush(); }
            AppPaths.Log("lan -> " + Short(line));
        }
        catch (Exception ex)
        {
            AppPaths.Log("lan send failed: " + ex.Message);
            Emit(new { type = "lan", ev = "peerLeft" });
        }
    }

    private static string Short(string s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Length <= 160 ? s : s.Substring(0, 160) + "…";
    }

    // ============================================================ UDP 房间发现
    private void StartUdpResponder(int session, int boundPort, string room)
    {
        UdpClient? udp = null;
        try
        {
            udp = new UdpClient();
            udp.Client.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
            udp.Client.Bind(new IPEndPoint(IPAddress.Any, UdpPort));
            udp.EnableBroadcast = true;
        }
        catch (Exception ex)
        {
            AppPaths.Log("lan udp responder bind failed: " + ex.Message);
            try { udp?.Dispose(); } catch { }
            return;
        }
        lock (_gate) { _udp = udp; }
        Task.Run(() =>
        {
            var ep = new IPEndPoint(IPAddress.Any, 0);
            while (IsCurrent(session))
            {
                try
                {
                    var data = udp.Receive(ref ep);
                    var text = Encoding.UTF8.GetString(data);
                    if (!text.Contains(DiscoverMessage, StringComparison.Ordinal)) continue;
                    var reply = JsonSerializer.Serialize(new
                    {
                        app = "IRONVEIL", ver = 2, port = boundPort, name = room, host = Environment.MachineName,
                    });
                    var bytes = Encoding.UTF8.GetBytes(reply);
                    udp.Send(bytes, bytes.Length, ep);
                }
                catch (SocketException ex)
                {
                    if (!IsCurrent(session)) break;
                    if (ex.SocketErrorCode == SocketError.TimedOut || ex.SocketErrorCode == SocketError.WouldBlock) continue;
                    if (ex.SocketErrorCode == SocketError.ConnectionReset) continue;
                    AppPaths.Log("lan udp loop socket error: " + ex.Message);
                    if (ex.SocketErrorCode == SocketError.NotSocket || ex.SocketErrorCode == SocketError.InvalidArgument) break;
                }
                catch (ObjectDisposedException) { break; }
                catch (Exception ex) { AppPaths.Log("lan udp loop error: " + ex.Message); break; }
            }
        });
    }

    public void Discover()
    {
        Task.Run(() =>
        {
            var rooms = new List<object>();
            var seen = new HashSet<string>();
            try
            {
                using var udp = new UdpClient(new IPEndPoint(IPAddress.Any, 0)) { EnableBroadcast = true };
                try { udp.Client.IOControl(unchecked((int)0x9800000C), new byte[] { 0, 0, 0, 0 }, null); } catch { /* 关闭 UDP 连接重置通知 */ }

                var targets = new List<IPAddress> { IPAddress.Broadcast };
                foreach (var t in ProbeTargets())
                    if (!targets.Contains(t)) targets.Add(t);
                var probe = Encoding.UTF8.GetBytes(DiscoverMessage);
                foreach (var t in targets)
                {
                    try { udp.Send(probe, probe.Length, new IPEndPoint(t, UdpPort)); } catch { /* 忽略个别网卡不可达 */ }
                }

                long deadline = Environment.TickCount64 + 1100;
                var ep = new IPEndPoint(IPAddress.Any, 0);
                while (true)
                {
                    int remain = (int)(deadline - Environment.TickCount64);
                    if (remain <= 0) break;
                    try { udp.Client.ReceiveTimeout = remain; } catch { break; }
                    try
                    {
                        var data = udp.Receive(ref ep);
                        var text = Encoding.UTF8.GetString(data);
                        using var doc = JsonDocument.Parse(text);
                        var root = doc.RootElement;
                        if (root.ValueKind != JsonValueKind.Object) continue;
                        if (!root.TryGetProperty("app", out var app) || app.ValueKind != JsonValueKind.String || app.GetString() != "IRONVEIL") continue;
                        int port = root.TryGetProperty("port", out var pe) && pe.ValueKind == JsonValueKind.Number && pe.TryGetInt32(out var pp) ? pp : DefaultPort;
                        string name = root.TryGetProperty("name", out var nm) && nm.ValueKind == JsonValueKind.String ? (nm.GetString() ?? "") : "";
                        string hostName = root.TryGetProperty("host", out var hn) && hn.ValueKind == JsonValueKind.String ? (hn.GetString() ?? "") : "";
                        string ip = ep.Address.ToString();
                        if (!seen.Add(ip + ":" + port)) continue;
                        rooms.Add(new { ip, port, name, host = hostName });
                    }
                    catch (SocketException ex)
                    {
                        if (ex.SocketErrorCode == SocketError.TimedOut) break;
                        continue; // 例如 WSAECONNRESET：收到 ICMP 端口不可达，忽略继续接收
                    }
                    catch (JsonException) { continue; }
                    catch (ObjectDisposedException) { break; }
                }
            }
            catch (Exception ex) { AppPaths.Log("lan discover error: " + ex.Message); }
            Emit(new { type = "lan", ev = "discovered", rooms });
        });
    }

    // ============================================================ 关闭 / 释放
    public void Close()
    {
        NextSession();
        CloseSockets();
        Emit(new { type = "lan", ev = "closed" });
    }

    private void CloseSockets()
    {
        TcpListener? l; UdpClient? u; TcpClient? c; NetworkStream? s;
        lock (_gate)
        {
            l = _listener; _listener = null;
            u = _udp; _udp = null;
            c = _client; _client = null;
            s = _stream; _stream = null;
        }
        try { l?.Stop(); } catch { }
        try { u?.Close(); } catch { }
        try { u?.Dispose(); } catch { }
        try { s?.Close(); } catch { }
        try { c?.Close(); } catch { }
        try { c?.Dispose(); } catch { }
    }

    public void Dispose()
    {
        lock (_gate) { _disposed = true; _session++; }
        CloseSockets();
    }

    // ============================================================ 网络地址工具
    public static List<string> LocalAddresses()
    {
        var list = new List<string>();
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                if (ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                {
                    if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                    string ip = ua.Address.ToString();
                    if (ip.StartsWith("169.254.", StringComparison.Ordinal)) continue;
                    if (!list.Contains(ip)) list.Add(ip);
                }
            }
        }
        catch { /* 取不到网卡信息时返回空列表 */ }
        list.Sort((a, b) => Rank(a).CompareTo(Rank(b)));
        return list;
    }

    private static int Rank(string ip)
    {
        if (ip.StartsWith("192.168.", StringComparison.Ordinal)) return 0;
        if (ip.StartsWith("10.", StringComparison.Ordinal)) return 1;
        if (ip.StartsWith("172.", StringComparison.Ordinal)) return 2;
        return 3;
    }

    private static IEnumerable<IPAddress> ProbeTargets()
    {
        var result = new List<IPAddress>();
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                if (ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                {
                    if (ua.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                    string ip = ua.Address.ToString();
                    if (ip.StartsWith("169.254.", StringComparison.Ordinal)) continue;
                    result.Add(ua.Address);
                    try
                    {
                        byte[] addr = ua.Address.GetAddressBytes();
                        byte[] mask = ua.IPv4Mask.GetAddressBytes();
                        if (mask.Length == 4)
                        {
                            var bcast = new byte[4];
                            bool allZero = true;
                            for (int i = 0; i < 4; i++)
                            {
                                bcast[i] = (byte)(addr[i] | (byte)~mask[i]);
                                if (mask[i] != 0) allZero = false;
                            }
                            if (!allZero) result.Add(new IPAddress(bcast));
                        }
                    }
                    catch { /* 某些网卡无 IPv4Mask，退化为直接探测本机地址 */ }
                }
            }
        }
        catch { /* ignore */ }
        return result;
    }

    private static bool IsLocalAddress(IPAddress address)
    {
        try
        {
            foreach (var ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                foreach (var ua in ni.GetIPProperties().UnicastAddresses)
                    if (ua.Address.Equals(address)) return true;
            }
        }
        catch { /* ignore */ }
        return false;
    }
}

/// <summary>Windows 防火墙入站规则自动放行（netsh advfirewall；非管理员时通过 UAC 提权一次性执行）。</summary>
internal static class FirewallHelper
{
    private const int DefaultTcpStart = LanBridge.DefaultPort; // 47100
    private const int DefaultTcpEnd = LanBridge.DefaultPort + 19; // 47119
    private const string TcpRuleName = "IRONVEIL LAN TCP";
    private const string UdpRuleName = "IRONVEIL LAN UDP";

    public sealed class Result
    {
        public string Status = "error"; // already | allowed | denied | error
        public string Message = "";
    }

    public static Result Ensure(int boundPort, int udpPort)
    {
        string tcpSpec = boundPort >= DefaultTcpStart && boundPort <= DefaultTcpEnd
            ? $"{DefaultTcpStart}-{DefaultTcpEnd}"
            : $"{DefaultTcpStart}-{DefaultTcpEnd},{boundPort}";

        // 1) 已有同名规则 → 无需重复添加
        if (RuleExists(TcpRuleName) && RuleExists(UdpRuleName))
            return new Result { Status = "already", Message = "防火墙入站规则已存在" };

        // 2) 当前进程已是管理员：直接写入
        if (TryAddDirect(tcpSpec, udpPort))
            return new Result { Status = "allowed", Message = "已自动添加防火墙入站放行规则" };

        // 3) 非管理员：弹 UAC，经管理员授权后执行一次性脚本
        int code = TryAddElevated(tcpSpec, udpPort);
        if (code == 0) return new Result { Status = "allowed", Message = "已通过管理员授权自动放行" };
        if (code == 1223) return new Result { Status = "denied", Message = "用户取消了管理员授权（UAC）" };
        if (code == -2) return new Result { Status = "error", Message = "等待管理员授权超时" };
        return new Result { Status = "error", Message = "写入防火墙规则失败，错误码 " + code + "（可能被安全软件拦截）" };
    }

    private static bool RuleExists(string ruleName)
    {
        try
        {
            var (code, output) = RunCapture("netsh", $"advfirewall firewall show rule name=\"{ruleName}\"", 8000);
            if (code != 0) return false;
            if (output.IndexOf("no rules match", StringComparison.OrdinalIgnoreCase) >= 0) return false;
            return true;
        }
        catch { return false; }
    }

    private static bool TryAddDirect(string tcpSpec, int udpPort)
    {
        try
        {
            RunCapture("netsh", $"advfirewall firewall delete rule name=\"{TcpRuleName}\"", 8000);
            RunCapture("netsh", $"advfirewall firewall delete rule name=\"{UdpRuleName}\"", 8000);
            var (c1, _) = RunCapture("netsh",
                $"advfirewall firewall add rule name=\"{TcpRuleName}\" dir=in action=allow protocol=TCP localport={tcpSpec} enable=yes profile=any", 8000);
            var (c2, _) = RunCapture("netsh",
                $"advfirewall firewall add rule name=\"{UdpRuleName}\" dir=in action=allow protocol=UDP localport={udpPort} enable=yes profile=any", 8000);
            return c1 == 0 && c2 == 0;
        }
        catch { return false; }
    }

    private static int TryAddElevated(string tcpSpec, int udpPort)
    {
        string? script = null;
        try
        {
            script = Path.Combine(Path.GetTempPath(), "IRONVEIL-lan-firewall-" + Environment.ProcessId + ".cmd");
            var sb = new StringBuilder();
            sb.AppendLine("@echo off");
            sb.AppendLine($"netsh advfirewall firewall delete rule name=\"{TcpRuleName}\" >nul 2>&1");
            sb.AppendLine($"netsh advfirewall firewall delete rule name=\"{UdpRuleName}\" >nul 2>&1");
            sb.AppendLine($"netsh advfirewall firewall add rule name=\"{TcpRuleName}\" dir=in action=allow protocol=TCP localport={tcpSpec} enable=yes profile=any >nul 2>&1");
            sb.AppendLine($"netsh advfirewall firewall add rule name=\"{UdpRuleName}\" dir=in action=allow protocol=UDP localport={udpPort} enable=yes profile=any >nul 2>&1");
            sb.AppendLine("exit /b %errorlevel%");
            File.WriteAllText(script, sb.ToString(), Encoding.ASCII);

            var psi = new ProcessStartInfo("cmd.exe", $"/c \"\"{script}\"\"")
            {
                Verb = "runas",
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Hidden,
            };
            using var p = Process.Start(psi);
            if (p == null) return -1;
            if (!p.WaitForExit(45000)) return -2;
            return p.ExitCode;
        }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            return 1223;
        }
        catch (Exception ex)
        {
            AppPaths.Log("lan firewall elevate failed: " + ex.Message);
            return -1;
        }
        finally
        {
            try { if (script != null && File.Exists(script)) File.Delete(script); } catch { }
        }
    }

    private static (int Code, string Output) RunCapture(string file, string args, int timeoutMs)
    {
        var psi = new ProcessStartInfo(file, args)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            WindowStyle = ProcessWindowStyle.Hidden,
        };
        using var p = Process.Start(psi);
        if (p == null) return (-1, "");
        var outTask = p.StandardOutput.ReadToEndAsync();
        var errTask = p.StandardError.ReadToEndAsync();
        if (!p.WaitForExit(timeoutMs))
        {
            try { p.Kill(); } catch { }
            return (-1, "");
        }
        string output = "";
        try { output = outTask.GetAwaiter().GetResult() + " " + errTask.GetAwaiter().GetResult(); } catch { /* ignore */ }
        return (p.ExitCode, output);
    }
}