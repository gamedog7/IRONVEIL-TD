// Standalone harness for host/LanBridge.cs: Host + Join on loopback, verify all events and JSON-line messages flow in order.
using System.Collections.Concurrent;
using System.Text.Json;

namespace IronveilTD;

internal static class AppPaths
{
    public static void Log(string message) { /* silent in harness */ }
}

internal static class Program
{
    private static readonly BlockingCollection<JsonElement> HostEvents = new();
    private static readonly BlockingCollection<JsonElement> GuestEvents = new();
    private static int _failed;

    private static void Check(string name, bool ok, string extra = "")
    {
        if (!ok) _failed++;
        Console.WriteLine($"{(ok ? "PASS" : "FAIL")}  {name}{(extra.Length > 0 ? "  " + extra : "")}");
    }

    private static JsonElement ToEl(object payload) => JsonSerializer.SerializeToElement(payload);

    private static JsonElement? Wait(BlockingCollection<JsonElement> q, Func<JsonElement, bool> pred, int timeoutMs = 4000)
    {
        long deadline = Environment.TickCount64 + timeoutMs;
        var stash = new List<JsonElement>();
        try
        {
            while (true)
            {
                int remain = (int)(deadline - Environment.TickCount64);
                if (remain <= 0) return null;
                if (!q.TryTake(out var el, remain)) return null;
                if (pred(el)) { foreach (var s in stash) q.Add(s); return el; }
                stash.Add(el);
            }
        }
        finally { foreach (var s in stash) q.Add(s); }
    }

    private static string Ev(JsonElement e) => e.TryGetProperty("ev", out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : "";
    private static string Raw(JsonElement e) => e.TryGetProperty("raw", out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : "";

    private static int Main()
    {
        var host = new LanBridge(p => HostEvents.Add(ToEl(p)));
        var guest = new LanBridge(p => GuestEvents.Add(ToEl(p)));
        try
        {
            host.Host(47150, "HarnessRoom");
            var hosting = Wait(HostEvents, e => Ev(e) == "hosting");
            Check("host emits hosting", hosting.HasValue, hosting.HasValue ? hosting.Value.GetRawText() : "timeout");
            int port = hosting.HasValue && hosting.Value.TryGetProperty("port", out var pe) ? pe.GetInt32() : 0;

            guest.Join("127.0.0.1", port);
            var joined = Wait(GuestEvents, e => Ev(e) == "joined");
            var peerConn = Wait(HostEvents, e => Ev(e) == "peerConnected");
            Check("guest emits joined", joined.HasValue, joined.HasValue ? joined.Value.GetRawText() : "timeout");
            Check("host emits peerConnected", peerConn.HasValue, peerConn.HasValue ? peerConn.Value.GetRawText() : "timeout");

            host.Send("{\"op\":\"hello\",\"name\":\"A\",\"ver\":2}");
            host.Send("{\"op\":\"start\",\"round\":1}");
            var gHello = Wait(GuestEvents, e => Ev(e) == "message");
            var gStart = Wait(GuestEvents, e => Ev(e) == "message");
            Check("guest receives hello line from host", gHello.HasValue && Raw(gHello.Value).Contains("\"op\":\"hello\""), gHello.HasValue ? Raw(gHello.Value) : "timeout");
            Check("guest receives start line from host", gStart.HasValue && Raw(gStart.Value).Contains("\"op\":\"start\""), gStart.HasValue ? Raw(gStart.Value) : "timeout");

            guest.Send("{\"op\":\"hello\",\"name\":\"B\",\"ver\":2}");
            guest.Send("{\"op\":\"attack\",\"unit\":\"scout\",\"n\":1}");
            guest.Send("{\"op\":\"tower\",\"act\":\"build\",\"tid\":1,\"type\":\"vulcan\",\"gx\":8,\"gz\":-20,\"level\":1}");
            var h1 = Wait(HostEvents, e => Ev(e) == "message");
            var h2 = Wait(HostEvents, e => Ev(e) == "message");
            var h3 = Wait(HostEvents, e => Ev(e) == "message");
            Check("host receives hello from guest", h1.HasValue && Raw(h1.Value).Contains("\"op\":\"hello\""), h1.HasValue ? Raw(h1.Value) : "timeout");
            Check("host receives attack from guest", h2.HasValue && Raw(h2.Value).Contains("\"op\":\"attack\"") && Raw(h2.Value).Contains("\"unit\":\"scout\""), h2.HasValue ? Raw(h2.Value) : "timeout");
            Check("host receives tower from guest", h3.HasValue && Raw(h3.Value).Contains("\"op\":\"tower\""), h3.HasValue ? Raw(h3.Value) : "timeout");

            // burst: 60 lines guest -> host must all arrive in order (framing test)
            for (int i = 0; i < 60; i++) guest.Send("{\"op\":\"tower\",\"act\":\"build\",\"tid\":" + (100 + i) + ",\"type\":\"vulcan\",\"gx\":" + i + ",\"gz\":-20,\"level\":1}");
            int got = 0; bool orderOk = true; long burstDeadline = Environment.TickCount64 + 6000;
            while (got < 60 && Environment.TickCount64 < burstDeadline)
            {
                int remain = (int)Math.Max(1, burstDeadline - Environment.TickCount64);
                if (!HostEvents.TryTake(out var el, remain)) break;
                if (Ev(el) != "message") continue;
                string r = Raw(el);
                if (r.Contains("\"tid\":" + (100 + got))) got++; else { orderOk = false; break; }
            }
            Check("burst of 60 messages arrives intact & in order", got == 60 && orderOk, $"got={got}");

            // peer leave: dispose guest -> host sees peerLeft
            guest.Dispose();
            var left = Wait(HostEvents, e => Ev(e) == "peerLeft", 5000);
            Check("host receives peerLeft after guest closes", left.HasValue);
        }
        finally
        {
            host.Dispose();
            guest.Dispose();
        }
        Console.WriteLine(_failed == 0 ? "ALL PASS" : $"{_failed} FAILED");
        return _failed == 0 ? 0 : 1;
    }
}