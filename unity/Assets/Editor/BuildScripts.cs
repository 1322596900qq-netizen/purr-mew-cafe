using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

// Batchmode build entry points for Purr Mew Cafe (呼噜喵语馆) Tuanjie project.
public static class BuildScripts
{
    static readonly string[] Scenes = { "Assets/Scenes/Sample.unity" };

    static string ProjectRoot => Path.GetFullPath(Path.Combine(Application.dataPath, ".."));

    static void ConfigureBrandingAndSplash()
    {
        PlayerSettings.companyName = "PurrMew";
        PlayerSettings.productName = "呼噜喵语馆";

        // 1. 替换全部平台应用图标为新 Logo（Assets/Icons/app_icon_512.png）
        const string iconPath = "Assets/Icons/app_icon_512.png";
        AssetDatabase.ImportAsset(iconPath, ImportAssetOptions.ForceUpdate);
        var iconTex = AssetDatabase.LoadAssetAtPath<Texture2D>(iconPath);
        if (iconTex != null)
        {
            PlayerSettings.SetIcons(NamedBuildTarget.Unknown, new[] { iconTex }, IconKind.Any);

            int[] standSizes = PlayerSettings.GetIconSizes(NamedBuildTarget.Standalone, IconKind.Application);
            if (standSizes != null && standSizes.Length > 0)
            {
                var arr = new Texture2D[standSizes.Length];
                for (int i = 0; i < arr.Length; i++) arr[i] = iconTex;
                PlayerSettings.SetIcons(NamedBuildTarget.Standalone, arr, IconKind.Application);
            }

            int[] androidSizes = PlayerSettings.GetIconSizes(NamedBuildTarget.Android, IconKind.Application);
            if (androidSizes != null && androidSizes.Length > 0)
            {
                var arr = new Texture2D[androidSizes.Length];
                for (int i = 0; i < arr.Length; i++) arr[i] = iconTex;
                PlayerSettings.SetIcons(NamedBuildTarget.Android, arr, IconKind.Application);
            }
            Debug.Log("[BuildScripts] Applied custom app icon: " + iconPath);
        }

        // 2. 配置引擎启动页：关闭默认引擎 Logo，统一底色为 Logo 暖奶油色 #f3dec4（若引擎个人版强制展示原生启动页则用同色暖背景衔接）
        PlayerSettings.SplashScreen.show = false;
        PlayerSettings.SplashScreen.showUnityLogo = false;
        PlayerSettings.SplashScreen.backgroundColor = new Color(0.953f, 0.871f, 0.769f, 1f);
        PlayerSettings.SplashScreen.overlayOpacity = 0f;

        // 强制重新导入新 UI 资源（pet_hand.png & app_logo.png）
        AssetDatabase.ImportAsset("Assets/Resources/UI/pet_hand.png", ImportAssetOptions.ForceUpdate);
        AssetDatabase.ImportAsset("Assets/Resources/UI/app_logo.png", ImportAssetOptions.ForceUpdate);
    }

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

        ConfigureBrandingAndSplash();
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
        ConfigureBrandingAndSplash();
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
