using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

// Batchmode build entry points for Purr Mew Cafe (猫咖) Tuanjie sample.
public static class BuildScripts
{
    static readonly string[] Scenes = { "Assets/Scenes/Sample.unity" };

    static string ProjectRoot { get { return Path.GetFullPath(Path.Combine(Application.dataPath, "..")); } }

    static void Finish(BuildReport report, string outPath)
    {
        var s = report.summary;
        Debug.Log(string.Format("[BuildScripts] result={0} size={1} errors={2} path={3}", s.result, s.totalSize, s.totalErrors, outPath));
        EditorApplication.Exit(s.result == BuildResult.Succeeded ? 0 : 1);
    }

    public static void BuildAndroid()
    {
        string outDir = Path.Combine(ProjectRoot, "Build", "Android");
        Directory.CreateDirectory(outDir);
        string apk = Path.Combine(outDir, "PurrMewCafe.apk");

        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.purrmew.cafe");
        PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
        EditorUserBuildSettings.buildAppBundle = false;

        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = Scenes,
            locationPathName = apk,
            target = BuildTarget.Android,
            options = BuildOptions.None
        });
        Finish(report, apk);
    }

    public static void BuildWebGL()
    {
        string outDir = Path.Combine(ProjectRoot, "Build", "WebGL");
        Directory.CreateDirectory(outDir);

        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
        PlayerSettings.WebGL.decompressionFallback = false;

        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = Scenes,
            locationPathName = outDir,
            target = BuildTarget.WebGL,
            options = BuildOptions.None
        });
        Finish(report, outDir);
    }

    public static void BuildWindows()
    {
        string outDir = Path.Combine(ProjectRoot, "Build", "Windows");
        Directory.CreateDirectory(outDir);
        string exe = Path.Combine(outDir, "PurrMewCafe.exe");
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = Scenes,
            locationPathName = exe,
            target = BuildTarget.StandaloneWindows64,
            options = BuildOptions.None
        });
        Finish(report, exe);
    }
}
