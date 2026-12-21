using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

// Purr Mew Cafe (呼噜喵语馆) Tuanjie 全量 11 房 + 4 高模骨骼猫场景装配入口。
// Run: Tuanjie.exe -batchmode -quit -projectPath <proj> -executeMethod PurrMewSetup.Run
public static class PurrMewSetup
{
    const string ScenePath = "Assets/Scenes/Sample.unity";
    const string CatsDir = "Assets/PurrMew/Cats";
    const string CatTexDir = "Assets/PurrMew/Cats/Textures";

    [MenuItem("PurrMew/Rebuild Full 11-Room Cafe Scene")]
    public static void Run()
    {
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        ForceReimportAudioAndLightmaps();

        EnsureAlwaysIncludedShaders();
        ConfigureQualityAndLighting();

        // 1. 预装配全部 11 套房间到 Assets/Resources/Rooms/<id>.prefab
        int builtRooms = PurrMewRoomBuilder.BuildAllRooms();
        Debug.Log($"[PurrMewSetup] Pre-built {builtRooms}/{RoomDefinitions.Catalog.Length} rooms.");

        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        // 2. 场景主光源（方向光 + 柔和补光，由 RoomManager 随 11 房与日夜实时调节）
        var lightsRoot = new GameObject("Lighting");

        var sunGo = new GameObject("Sun Light");
        sunGo.transform.SetParent(lightsRoot.transform, false);
        sunGo.transform.position = new Vector3(-8.0f, 14.0f, 9.5f);
        sunGo.transform.LookAt(Vector3.zero);
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1.0f, 0.949f, 0.867f);
        sun.intensity = 0.88f;
        sun.shadows = LightShadows.Soft;
        sun.shadowStrength = 0.52f;
        sun.shadowBias = 0.03f;
        sun.shadowNormalBias = 0.25f;

        var fillGo = new GameObject("Purple Fill Light");
        fillGo.transform.SetParent(lightsRoot.transform, false);
        fillGo.transform.position = new Vector3(1.5f, 3.8f, -1.0f);
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Point;
        fill.color = new Color(0.831f, 0.549f, 1.0f);
        fill.intensity = 0.22f;
        fill.range = 24f;
        fill.shadows = LightShadows.None;

        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(0.64f, 0.66f, 0.72f);
        RenderSettings.ambientEquatorColor = new Color(0.52f, 0.50f, 0.54f);
        RenderSettings.ambientGroundColor = new Color(0.34f, 0.31f, 0.36f);
        RenderSettings.fog = false;

        // 3. 四只真实高模骨骼猫（21,006 顶点 / 22 骨骼 / 4 表情混合形 / 12,000 丝绒毛发）
        var catsRoot = new GameObject("Cats");
        SpawnCat(catsRoot.transform, "qiqi", "七七", "INFJ", "黏人争宠",
            scale: 1.75f, pos: new Vector3(-1.2f, 0.05f, 1.4f), yawDeg: 44f,
            idleScale: 0.95f, scratchMult: 0.9f, cozyMult: 1.0f, rubHand: true);

        SpawnCat(catsRoot.transform, "naiyou", "奶油", "ISTP", "到处抓抓",
            scale: 1.75f, pos: new Vector3(1.4f, 0.05f, 1.6f), yawDeg: 32f,
            idleScale: 0.80f, scratchMult: 2.0f, cozyMult: 0.85f, rubHand: false);

        SpawnCat(catsRoot.transform, "coco", "coco", "ISFP", "乖乖安静",
            scale: 1.75f, pos: new Vector3(-2.2f, 0.05f, 0.2f), yawDeg: 52f,
            idleScale: 1.25f, scratchMult: 0.45f, cozyMult: 2.35f, rubHand: false);

        SpawnCat(catsRoot.transform, "mashu", "麻薯", "ENTP", "活泼好动",
            scale: 1.32f, pos: new Vector3(2.2f, 0.05f, 0.2f), yawDeg: 24f,
            idleScale: 0.25f, scratchMult: 1.1f, cozyMult: 0.72f, rubHand: false);

        // 4. 主相机 + 触摸轨道控制器
        var camGo = new GameObject("Main Camera");
        camGo.tag = "MainCamera";
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.11f, 0.09f, 0.14f);
        cam.fieldOfView = 35f;
        cam.nearClipPlane = 0.35f;
        cam.farClipPlane = 260f;
        cam.allowHDR = false; // 移动端省带宽且与 BakedDayNight / Linear 色彩稳定兼容
        cam.allowMSAA = true;
        camGo.AddComponent<AudioListener>();

        var orbit = camGo.AddComponent<OrbitCameraTouch>();
        var firstRoom = RoomDefinitions.Get("xmas_duplex");
        orbit.defaultPortraitPos = firstRoom.camPortrait;
        orbit.defaultLandscapePos = firstRoom.camLandscape;
        orbit.defaultTarget = firstRoom.camTarget;
        camGo.transform.position = orbit.defaultLandscapePos;
        camGo.transform.LookAt(orbit.defaultTarget);

        // 5. 总控 GameManager（运行时自动挂载 RoomManager / HPA / Decor / ToyBall / CatAI / PhotoWall / Music / Farewell）
        var gmGo = new GameObject("GameManager");
        var gm = gmGo.AddComponent<GameManager>();
        gm.orbitCamera = orbit;

        // 6. 全功能中文 HUD
        var hudGo = new GameObject("PurrMewHUD");
        var hud = hudGo.AddComponent<PurrMewHud>();
        gm.hud = hud;

        Directory.CreateDirectory("Assets/Scenes");
        EditorSceneManager.SaveScene(scene, ScenePath);
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };

        ConfigurePlayer();
        AssetDatabase.SaveAssets();
        Debug.Log("[PurrMewSetup] Built complete " + RoomDefinitions.Catalog.Length + "-room + 4-cat Purr Mew Cafe scene: " + ScenePath);
    }

    static void SpawnCat(
        Transform parent, string key, string displayName, string mbti, string trait,
        float scale, Vector3 pos, float yawDeg,
        float idleScale, float scratchMult, float cozyMult, bool rubHand)
    {
        string catAsset = $"{CatsDir}/Cat_{key}.pmcat";
        var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(catAsset);
        if (prefab == null)
        {
            Debug.LogError("[PurrMewSetup] Missing rigged cat asset: " + catAsset);
            return;
        }

        var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
        go.name = $"Cat_{key}_{displayName}";
        go.transform.SetParent(parent, false);
        go.transform.localPosition = pos;
        go.transform.localRotation = Quaternion.Euler(0f, yawDeg, 0f);
        go.transform.localScale = Vector3.one * scale;

        var ctrl = go.AddComponent<RiggedCatController>();
        ctrl.catKey = key;
        ctrl.displayName = displayName;
        ctrl.mbti = mbti;
        ctrl.trait = trait;
        ctrl.idleScale = idleScale;
        ctrl.scratchMult = scratchMult;
        ctrl.cozyMult = cozyMult;
        ctrl.rubHandDefault = rubHand;
        ctrl.initialFacingYawUnityDeg = yawDeg;
        ctrl.autonomousAI = false; // 由 CatAiCoordinator 统一驱动

        Transform bt = go.transform.Find("BodyMesh");
        if (bt != null) ctrl.bodyRenderer = bt.GetComponent<SkinnedMeshRenderer>();
        Transform ft = go.transform.Find("FurMesh");
        if (ft != null)
        {
            ctrl.furRenderer = ft.GetComponent<SkinnedMeshRenderer>();
            ctrl.furRenderer.enabled = false;
            ft.gameObject.SetActive(false);
        }
        ctrl.furUserEnabled = false;

        ctrl.faceOpenTexture = AssetDatabase.LoadAssetAtPath<Texture2D>($"{CatTexDir}/FaceOpen_{key}.jpg");
        ctrl.faceClosedTexture = AssetDatabase.LoadAssetAtPath<Texture2D>($"{CatTexDir}/FaceClosed_{key}.jpg");
    }

    public static void EnsureAlwaysIncludedShaders()
    {
        string[] shaderNames =
        {
            "PurrMew/BakedDayNight",
            "PurrMew/PBRVertexColor",
            "PurrMew/PBRGlass",
            "PurrMew/SkyDome",
            "Unlit/Texture",
            "Unlit/Color",
            "Sprites/Default"
        };
        var gs = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset");
        if (gs == null || gs.Length == 0) return;

        var so = new SerializedObject(gs[0]);
        var prop = so.FindProperty("m_AlwaysIncludedShaders");
        if (prop == null) return;

        // 严禁将 Built-in Standard 加入 AlwaysIncludedShaders（否则会强制编译 49,152+ 变体，暴涨构建耗时与 APK 体积）
        var stdShader = Shader.Find("Standard");
        for (int i = prop.arraySize - 1; i >= 0; i--)
        {
            var obj = prop.GetArrayElementAtIndex(i).objectReferenceValue;
            if (obj == stdShader || (obj != null && obj.name == "Standard"))
            {
                prop.DeleteArrayElementAtIndex(i);
            }
        }

        foreach (string name in shaderNames)
        {
            var sh = Shader.Find(name);
            if (sh == null)
            {
                Debug.LogWarning("[PurrMewSetup] Shader not found: " + name);
                continue;
            }
            bool exists = false;
            for (int i = 0; i < prop.arraySize; i++)
            {
                if (prop.GetArrayElementAtIndex(i).objectReferenceValue == sh) { exists = true; break; }
            }
            if (!exists)
            {
                int idx = prop.arraySize;
                prop.InsertArrayElementAtIndex(idx);
                prop.GetArrayElementAtIndex(idx).objectReferenceValue = sh;
            }
        }
        so.ApplyModifiedPropertiesWithoutUndo();
    }

    static void ForceReimportAudioAndLightmaps()
    {
        string[] paths =
        {
            "Assets/PurrMew/Rooms/bruno/Textures/lightMap.jpg",
            "Assets/PurrMew/Rooms/bruno/Textures/lightMap.png",
            "Assets/PurrMew/Rooms/at/Textures/lightMap.jpg",
            "Assets/PurrMew/Rooms/at/Textures/lightMap.png"
        };
        foreach (string p in paths)
            if (File.Exists(p)) AssetDatabase.ImportAsset(p, ImportAssetOptions.ForceUpdate | ImportAssetOptions.ForceSynchronousImport);

        if (Directory.Exists("Assets/Resources/Audio/Bgm"))
        {
            foreach (string f in Directory.GetFiles("Assets/Resources/Audio/Bgm"))
            {
                if (f.EndsWith(".meta")) continue;
                string assetPath = f.Replace('\\', '/');
                AssetDatabase.ImportAsset(assetPath, ImportAssetOptions.ForceUpdate | ImportAssetOptions.ForceSynchronousImport);
            }
        }
    }

    static void ConfigureQualityAndLighting()
    {
        PlayerSettings.colorSpace = ColorSpace.Linear;
        QualitySettings.shadows = ShadowQuality.HardOnly;
        QualitySettings.shadowResolution = ShadowResolution.Medium;
        QualitySettings.shadowDistance = 38f;
        QualitySettings.shadowCascades = 2;
        QualitySettings.antiAliasing = 2;
    }

    public static void ConfigurePlayer()
    {
        PlayerSettings.companyName = "PurrMew";
        PlayerSettings.productName = "呼噜喵语馆";
        PlayerSettings.bundleVersion = "1.0.0";
        PlayerSettings.colorSpace = ColorSpace.Linear;

        PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
        PlayerSettings.allowedAutorotateToPortrait = true;
        PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
        PlayerSettings.allowedAutorotateToLandscapeLeft = true;
        PlayerSettings.allowedAutorotateToLandscapeRight = true;

        // Android: IL2CPP + ARM64 (API 24+ -> Auto)
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.purrmew.cafe");
        PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
        PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel24;
        PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto;
        PlayerSettings.Android.bundleVersionCode = 100;
        PlayerSettings.stripEngineCode = false;

        // WebGL
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.WebGL, "com.purrmew.cafe");
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
        PlayerSettings.WebGL.decompressionFallback = false;
        PlayerSettings.WebGL.template = "APPLICATION:Default";
        PlayerSettings.WebGL.dataCaching = false;
        PlayerSettings.defaultWebScreenWidth = 540;
        PlayerSettings.defaultWebScreenHeight = 960;
        PlayerSettings.runInBackground = true;

        AssetDatabase.SaveAssets();
        Debug.Log("[PurrMewSetup] Player settings configured for Android ARM64 IL2CPP.");
    }
}
