using System;
using System.Globalization;
using System.Runtime.InteropServices;

// The Electron host passes the native handle of its own floating toolbar.
// This helper never shows, moves, resizes or activates a window.
internal static class QuickCaptureTopmost
{
    private const int ExtendedStyle = -20;
    private const int TopmostStyle = 0x00000008;
    private const uint NoSize = 0x0001;
    private const uint NoMove = 0x0002;
    private const uint NoActivate = 0x0010;
    private const uint NoOwnerZOrder = 0x0200;

    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong(IntPtr window, int index);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr insertAfter,
        int x, int y, int width, int height, uint flags);

    private static int Main(string[] args)
    {
        long handle;
        uint expectedProcess;
        if (args.Length != 2 ||
            !long.TryParse(args[0], NumberStyles.None, CultureInfo.InvariantCulture, out handle) ||
            !uint.TryParse(args[1], NumberStyles.None, CultureInfo.InvariantCulture, out expectedProcess) ||
            handle <= 0 || expectedProcess == 0) return 1;

        IntPtr window = new IntPtr(handle);
        uint actualProcess;
        if (!IsWindow(window) ||
            GetWindowThreadProcessId(window, out actualProcess) == 0 ||
            actualProcess != expectedProcess || !IsWindowVisible(window) || IsIconic(window)) return 2;

        if ((GetWindowLong(window, ExtendedStyle) & TopmostStyle) != 0) return 0;
        if (!SetWindowPos(window, new IntPtr(-1), 0, 0, 0, 0,
            NoSize | NoMove | NoActivate | NoOwnerZOrder)) return 3;
        return (GetWindowLong(window, ExtendedStyle) & TopmostStyle) != 0 ? 0 : 4;
    }
}
