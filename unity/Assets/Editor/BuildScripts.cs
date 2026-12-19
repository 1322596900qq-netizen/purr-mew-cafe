using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

// Batchmode build entry points for Purr Mew Cafe (呼噜喵语馆) Tuanjie project.
public static class BuildScripts
{
    static readonly string[] Scenes = { "Assets/Scenes/Sample.unity" };

    static string ProjectRoot => Path.GetFullPath(Path.Combine(Application.dataPath, ".."));

    static void Finish(BuildReport report, string outPath)
    {
        var s = report.summary;
        Debug.Log($"[BuildScripts] result={s.result} size={s.totalSize} errors={s.totalErrors} warnings={s.totalWarnings} duration={s.totalTime.TotalSeconds:F1}s path={outPath}");
        EditorApplication.Exit(s.result == BuildResult.Succeeded ? 0 : 1);
    }

    public static void BuildAndroid()
    {
        string outDir = Path.Combine(ProjectRoot, "Build", "Android");
        Directory.CreateDirectory(outDir);
        string apk = Path.Combine(outDir, "PurrMewCafe.apk");

        PlayerSettings.companyName = "PurrMew";
        PlayerSettings.productName = "呼噜喵语馆";
        PlayerSettings.bundleVersion = "1.0.0";
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.purrmew.cafe");
        PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
        PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel24;
        PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto;
        PlayerSettings.Android.bundleVersionCode = 100;
        PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
        PlayerSettings.allowedAutorotateToPortrait = true;
        PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
        PlayerSettings.allowedAutorotateToLandscapeLeft = true;
        PlayerSettings.allowedAutorotateToLandscapeRight = true;
        PlayerSettings.stripEngineCode = false;

        EditorUserBuildSettings.buildAppBundle = false;
        EditorUserBuildSettings.androidBuildSystem = AndroidBuildSystem.Gradle;
        PurrMewSetup.EnsureAlwaysIncludedShaders();
        AssetDatabase.SaveAssets();

        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = Scenes,
            locationPathName = apk,
            target = BuildTarget.Android,
            options = BuildOptions.CompressWithLz4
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
        PlayerSettings.SetScriptingBackend(BuildTargetGroup.Standalone, ScriptingImplementation.Mono2x);
        PlayerSettings.defaultIsFullScreen = false;
        PlayerSettings.defaultScreenWidth = 1280;
        PlayerSettings.defaultScreenHeight = 720;
        PlayerSettings.resizableWindow = true;
        PlayerSettings.runInBackground = true;
        PurrMewSetup.EnsureAlwaysIncludedShaders();
        AssetDatabase.SaveAssets();
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = Scenes,
            locationPathName = exe,
            target = BuildTarget.StandaloneWindows64,
            options = BuildOptions.CompressWithLz4
        });
        Finish(report, exe);
    }
}
