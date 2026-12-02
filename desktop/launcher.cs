using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class PangaeaCrmLauncher
{
    private const string CrmUrl = "https://crm.pangaeapathways.com";

    [STAThread]
    private static void Main()
    {
        string[] browserPaths =
        {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe")
        };

        foreach (string browserPath in browserPaths)
        {
            if (!File.Exists(browserPath)) continue;

            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = browserPath,
                    Arguments = "--app=\"" + CrmUrl + "\" --new-window --no-first-run --no-default-browser-check",
                    UseShellExecute = false,
                    WorkingDirectory = Path.GetDirectoryName(browserPath)
                });
                return;
            }
            catch
            {
                // Try the next installed browser.
            }
        }

        try
        {
            Process.Start(new ProcessStartInfo(CrmUrl) { UseShellExecute = true });
        }
        catch
        {
            MessageBox.Show(
                "Could not open Pangaea Pathways CRM. Install Microsoft Edge or Google Chrome and try again.",
                "Pangaea Pathways CRM",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
        }
    }
}
