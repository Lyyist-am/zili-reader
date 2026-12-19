// Tiny zero-dependency helper: sends Ctrl+C to the foreground window.
// Compiled by scripts/build-windows-helper.mjs (Windows PowerShell's csc.exe).
using System;
using System.Runtime.InteropServices;
using System.Threading;

internal static class ZiliSelection
{
    private const byte VkControl = 0x11;
    private const byte VkC = 0x43;
    private const uint KeyUp = 0x0002;

    [DllImport("user32.dll", SetLastError = true)]
    private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [STAThread]
    private static int Main()
    {
        try
        {
            keybd_event(VkControl, 0, 0, UIntPtr.Zero);
            Thread.Sleep(12);
            keybd_event(VkC, 0, 0, UIntPtr.Zero);
            Thread.Sleep(18);
            keybd_event(VkC, 0, KeyUp, UIntPtr.Zero);
            Thread.Sleep(8);
            keybd_event(VkControl, 0, KeyUp, UIntPtr.Zero);
            return 0;
        }
        catch
        {
            return 1;
        }
    }
}
