Add-Type -AssemblyName System.Drawing
$code = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class IconGen
{
    static GraphicsPath RoundRect(float x, float y, float w, float h, float r)
    {
        var p = new GraphicsPath();
        float d = r * 2f;
        p.AddArc(x, y, d, d, 180, 90);
        p.AddArc(x + w - d, y, d, d, 270, 90);
        p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
        p.AddArc(x, y + h - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    public static string Make(string outPath)
    {
        int[] sizes = { 16, 24, 32, 48, 64, 128, 256 };
        var pngs = new List<byte[]>();
        foreach (int s in sizes)
        {
            using (var bmp = new Bitmap(s, s, PixelFormat.Format32bppArgb))
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);
                float k = s / 256f;
                using (var bg = new LinearGradientBrush(new PointF(0, 0), new PointF(0, 256 * k), Color.FromArgb(255, 30, 38, 50), Color.FromArgb(255, 8, 11, 16)))
                using (var shape = RoundRect(6 * k, 6 * k, 244 * k, 244 * k, 50 * k))
                {
                    g.FillPath(bg, shape);
                    using (var pen = new Pen(Color.FromArgb(120, 255, 158, 68), Math.Max(1f, 5 * k)))
                        g.DrawPath(pen, shape);
                }
                PointF[] outer = {
                    new PointF(128 * k, 40 * k), new PointF(210 * k, 206 * k),
                    new PointF(128 * k, 164 * k), new PointF(46 * k, 206 * k)
                };
                using (var eg = new GraphicsPath())
                using (var eb = new LinearGradientBrush(new PointF(0, 40 * k), new PointF(0, 208 * k), Color.FromArgb(255, 255, 204, 104), Color.FromArgb(255, 238, 98, 24)))
                {
                    eg.AddPolygon(outer);
                    g.FillPath(eb, eg);
                }
                PointF[] inner = {
                    new PointF(128 * k, 98 * k), new PointF(164 * k, 168 * k),
                    new PointF(128 * k, 149 * k), new PointF(92 * k, 168 * k)
                };
                using (var ig = new GraphicsPath())
                using (var ib = new SolidBrush(Color.FromArgb(230, 17, 21, 27)))
                {
                    ig.AddPolygon(inner);
                    g.FillPath(ib, ig);
                }
                using (var ms = new MemoryStream())
                {
                    bmp.Save(ms, ImageFormat.Png);
                    pngs.Add(ms.ToArray());
                }
            }
        }
        int offset = 6 + 16 * sizes.Length;
        using (var fs = File.Create(outPath))
        using (var bw = new BinaryWriter(fs))
        {
            bw.Write((ushort)0); bw.Write((ushort)1); bw.Write((ushort)sizes.Length);
            for (int i = 0; i < sizes.Length; i++)
            {
                int s = sizes[i];
                bw.Write((byte)(s >= 256 ? 0 : s));
                bw.Write((byte)(s >= 256 ? 0 : s));
                bw.Write((byte)0); bw.Write((byte)0);
                bw.Write((ushort)1); bw.Write((ushort)32);
                bw.Write((uint)pngs[i].Length); bw.Write((uint)offset);
                offset += pngs[i].Length;
            }
            foreach (var png in pngs) bw.Write(png);
        }
        return outPath + " (" + new FileInfo(outPath).Length + " bytes)";
    }
}
'@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
$outIco = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\host\app.ico'))
Write-Output ('icon written: ' + [IconGen]::Make($outIco))