// Stands in for MeshLess-pipe.exe in install.Tests.ps1: the command line the install scripts call,
// and a real Windows service. Built once per kind, chosen with a compiler symbol:
//   GOOD, GOOD2  reach the hub, unless a file "hub-down" lies beside the config
//   MUTE         runs and never reaches the hub
//   CRASH        reaches the hub and dies 8 s later, and from then on dies each time it starts
//   CRASHGONE    as CRASH, but from then on ends before it answers Windows
//   NOSTART      ends before it answers Windows
// Each takes 0.1 s to stop, as the real one closes its connections first, and 4 s to start while a
// file "slow-start" lies beside the config.
using System;
using System.Diagnostics;
using System.IO;
using System.ServiceProcess;
using System.Threading;

class FakePipe : ServiceBase {
#if GOOD
    const string Kind = "GOOD";
#elif GOOD2
    const string Kind = "GOOD2";
#elif MUTE
    const string Kind = "MUTE";
#elif CRASH
    const string Kind = "CRASH";
#elif CRASHGONE
    const string Kind = "CRASHGONE";
#elif NOSTART
    const string Kind = "NOSTART";
#endif
    const string Service = "MeshLess-pipe";
    static string data;
    static bool Crashed { get { return File.Exists(Path.Combine(data, "crashed")); } }

    static int Main(string[] args) {
        data = Path.GetDirectoryName(args[args.Length - 1]);
        switch (args[0] == "service" ? args[1] : args[0]) {
            case "install":
                string exe = Process.GetCurrentProcess().MainModule.FileName;
                int failed = Sc("create " + Service + " start= auto binPath= \"\\\"" + exe + "\\\" run --config \\\"" + args[3] + "\\\"\"");
                return failed != 0 ? failed : Configure();
            case "version": Console.WriteLine(Kind); return 0;
            case "configure": return Configure();
            case "uninstall": return Sc("delete " + Service);
            case "report-uninstall":
                File.WriteAllText(Environment.GetEnvironmentVariable("FAKE_PIPE_REPORT"), Kind);
                return 0;
            case "run":
                if (Kind != "NOSTART" && !(Kind == "CRASHGONE" && Crashed)) Run(new FakePipe());
                return 0;
        }
        return 2;
    }

    // The registration of the real one that matters here: started again 5 s after a crash. The
    // description names the kind, so a test sees whose registration the service has.
    static int Configure() {
        int failed = Sc("failure " + Service + " reset= 86400 actions= restart/5000");
        return failed != 0 ? failed : Sc("description " + Service + " " + Kind);
    }

    static int Sc(string arguments) {
        var info = new ProcessStartInfo("sc.exe", arguments) { UseShellExecute = false };
        using (var sc = Process.Start(info)) { sc.WaitForExit(); return sc.ExitCode; }
    }

    protected override void OnStart(string[] args) {
        if (Kind == "CRASH" && Crashed) Process.GetCurrentProcess().Kill();
        if (File.Exists(Path.Combine(data, "slow-start"))) Thread.Sleep(4000);
        new Thread(Work) { IsBackground = true }.Start();
    }

    protected override void OnStop() { Thread.Sleep(100); }

    static void Work() {
        Log("started " + Kind);
        while (Kind == "MUTE" || File.Exists(Path.Combine(data, "hub-down"))) Thread.Sleep(500);
        Log("hub: connected as test-pc (session 1)");
        if (!Kind.StartsWith("CRASH")) return;
        Thread.Sleep(8000);
        File.WriteAllText(Path.Combine(data, "crashed"), "");
        Process.GetCurrentProcess().Kill();
    }

    static void Log(string text) {
        File.AppendAllText(Path.Combine(data, "pipe.log"), DateTime.Now.ToString("yyyy'/'MM'/'dd HH':'mm':'ss ") + text + "\n");
    }
}
