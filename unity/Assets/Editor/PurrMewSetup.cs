using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

// Purr Mew Cafe (呼噜喵语馆) Tuanjie full-asset scene builder.
// Builds Assets/Scenes/Sample.unity with the real Sakura Courtyard (63 GLBs / 77 instances)
// and all 4 real high-poly rigged cats (21,006 verts, 42,000 tris, 22 bones, 12,000 velvet fur blades).
// Run: Tuanjie.exe -batchmode -quit -projectPath <proj> -executeMethod PurrMewSetup.Run
public static class PurrMewSetup
{
    const string ScenePath = "Assets/Scenes/Sample.unity";
    const string LayoutJsonPath = "Assets/PurrMew/Sakura/sakura_layout.json";
    const string SakuraModelsDir = "Assets/PurrMew/Sakura/Models";
    const string CatsDir = "Assets/PurrMew/Cats";
    const string CatTexDir = "Assets/PurrMew/Cats/Textures";

    [Serializable]
    class AssetMeta
    {
        public string id;
        public string label_zh;
        public string category;
        public bool movable;
        public float width_x;
        public float depth_z;
        public float height_y;
    }

    [Serializable]
    class InstanceMeta
    {
        public string id;
        public string asset;
        public string category;
        public bool movable;
        public float px;
        public float py;
        public float pz;
        public float rotation_y_deg;
        public float scale;
    }

    [Serializable]
    class SakuraLayout
    {
        public AssetMeta[] assets;
        public InstanceMeta[] instances;
    }

    [MenuItem("PurrMew/Rebuild Sakura Courtyard Scene")]
    public static void Run()
    {
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);

        EnsureAlwaysIncludedShaders();
        ConfigureQualityAndLighting();

        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

        // 1. Lights (matched to main.js + sakura_room.js)
        var lightsRoot = new GameObject("Lighting");

        var sunGo = new GameObject("Sun Light");
        sunGo.transform.SetParent(lightsRoot.transform, false);
        sunGo.transform.position = new Vector3(-8.0f, 14.0f, 9.5f);
        sunGo.transform.LookAt(Vector3.zero);
        var sun = sunGo.AddComponent<Light>();
        sun.type = LightType.Directional;
        sun.color = new Color(1.0f, 0.949f, 0.867f);
        sun.intensity = 0.86f;
        sun.shadows = LightShadows.Soft;
        sun.shadowStrength = 0.56f;
        sun.shadowBias = 0.03f;
        sun.shadowNormalBias = 0.25f;

        var fillGo = new GameObject("Purple Fill Light");
        fillGo.transform.SetParent(lightsRoot.transform, false);
        fillGo.transform.position = new Vector3(1.5f, 3.8f, -1.0f);
        var fill = fillGo.AddComponent<Light>();
        fill.type = LightType.Point;
        fill.color = new Color(0.831f, 0.549f, 1.0f);
        fill.intensity = 0.14f;
        fill.range = 22f;
        fill.shadows = LightShadows.None;

        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(0.64f, 0.66f, 0.72f);
        RenderSettings.ambientEquatorColor = new Color(0.52f, 0.50f, 0.54f);
        RenderSettings.ambientGroundColor = new Color(0.34f, 0.31f, 0.36f);
        RenderSettings.fog = false;

        // 2. Sakura Courtyard (63 GLBs, 77 instances)
        var courtyardGo = new GameObject("SakuraCourtyard");
        var courtyardCtrl = courtyardGo.AddComponent<SakuraCourtyardController>();
        courtyardCtrl.sunLight = sun;
        courtyardCtrl.fillPointLight = fill;

        var lanternLights = new List<Light>();

        if (!File.Exists(LayoutJsonPath))
        {
            Debug.LogError("[PurrMewSetup] Missing " + LayoutJsonPath);
            return;
        }
        var layout = JsonUtility.FromJson<SakuraLayout>(File.ReadAllText(LayoutJsonPath));
        var metaById = new Dictionary<string, AssetMeta>();
        if (layout.assets != null)
        {
            foreach (var a in layout.assets) metaById[a.id] = a;
        }

        int placedInstances = 0;
        foreach (var inst in layout.instances)
        {
            string glbPath = SakuraModelsDir + "/" + inst.asset + ".glb";
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(glbPath);
            if (prefab == null)
            {
                Debug.LogWarning("[PurrMewSetup] Missing GLB prefab: " + glbPath);
                continue;
            }

            var node = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            node.name = inst.id;
            node.transform.SetParent(courtyardGo.transform, false);
            // RH glTF -> LH Unity: x' = -x, rotY' = -rotY
            node.transform.localPosition = new Vector3(-inst.px, inst.py, inst.pz);
            node.transform.localRotation = Quaternion.Euler(0f, -inst.rotation_y_deg, 0f);
            float sc = inst.scale > 0.0001f ? inst.scale : 1f;
            node.transform.localScale = Vector3.one * sc;

            if (inst.asset == "base_ground" || inst.asset == "paving")
            {
                SetLayerRecursive(node, 8);
                foreach (var mf in node.GetComponentsInChildren<MeshFilter>(true))
                {
                    if (mf.sharedMesh != null)
                    {
                        var mc = mf.gameObject.AddComponent<MeshCollider>();
                        mc.sharedMesh = mf.sharedMesh;
                    }
                }
            }

            // Warm point light inside lanterns (glows at night)
            if (inst.asset == "lantern_wall" || inst.asset == "lantern_gate")
            {
                var lgo = new GameObject("LanternGlowLight");
                lgo.transform.SetParent(node.transform, false);
                lgo.transform.localPosition = new Vector3(0f, 0.28f, 0f);
                var pt = lgo.AddComponent<Light>();
                pt.type = LightType.Point;
                pt.color = new Color(1.0f, 0.80f, 0.48f);
                pt.intensity = 0.15f;
                pt.range = 6.5f;
                pt.shadows = LightShadows.None;
                lanternLights.Add(pt);
            }

            // Add courtyard obstacle matching sakura_room.js obstacleFromInstance()
            metaById.TryGetValue(inst.asset, out AssetMeta meta);
            if (TryBuildObstacle(inst, meta, out SakuraCourtyardController.Obstacle obs))
            {
                courtyardCtrl.obstacles.Add(obs);
            }

            placedInstances++;
        }

        courtyardCtrl.lanternLights = lanternLights.ToArray();
        courtyardCtrl.petalParticles = CreateSakuraPetalParticles(courtyardGo.transform);

        Debug.Log($"[PurrMewSetup] Placed {placedInstances} Sakura Courtyard GLB instances and {courtyardCtrl.obstacles.Count} obstacles.");

        // 3. Four Real High-Poly Rigged Cats (exact scales from sakura_room.js, clear courtyard spawns)
        var catsRoot = new GameObject("Cats");
        SpawnCat(catsRoot.transform, "qiqi", "七七", "INFJ", "黏人争宠",
            scale: 1.82f, pos: new Vector3(-0.9f, 0.052f, 1.4f), yawDeg: 44f,
            idleScale: 0.95f, scratchMult: 0.9f, cozyMult: 1.0f, rubHand: true);

        SpawnCat(catsRoot.transform, "naiyou", "奶油", "ISTP", "到处抓抓",
            scale: 1.82f, pos: new Vector3(1.1f, 0.052f, 2.0f), yawDeg: 32f,
            idleScale: 0.80f, scratchMult: 2.0f, cozyMult: 0.85f, rubHand: false);

        SpawnCat(catsRoot.transform, "coco", "coco", "ISFP", "乖乖安静",
            scale: 1.82f, pos: new Vector3(-2.3f, 0.052f, 0.2f), yawDeg: 52f,
            idleScale: 1.25f, scratchMult: 0.45f, cozyMult: 2.35f, rubHand: false);

        SpawnCat(catsRoot.transform, "mashu", "麻薯", "ENTP", "活泼好动",
            scale: 1.38f, pos: new Vector3(2.3f, 0.052f, 0.4f), yawDeg: 24f,
            idleScale: 0.35f, scratchMult: 1.1f, cozyMult: 0.72f, rubHand: false);

        // 4. Main Camera (FOV 35, exact Sakura Courtyard framing from sakura_room.js)
        var camGo = new GameObject("Main Camera");
        camGo.tag = "MainCamera";
        var cam = camGo.AddComponent<Camera>();
        cam.clearFlags = CameraClearFlags.SolidColor;
        cam.backgroundColor = new Color(0.812f, 0.906f, 1.0f); // #cfe7ff
        cam.fieldOfView = 35f;
        cam.nearClipPlane = 0.25f;
        cam.farClipPlane = 140f;
        cam.allowHDR = true;
        cam.allowMSAA = true;
        camGo.AddComponent<AudioListener>();

        var orbit = camGo.AddComponent<OrbitCameraTouch>();
        orbit.defaultPortraitPos = new Vector3(22.0f, 19.2f, 22.0f);
        orbit.defaultLandscapePos = new Vector3(14.5f, 12.8f, 14.5f);
        orbit.defaultTarget = new Vector3(0.2f, 1.3f, 0.1f);

        camGo.transform.position = orbit.defaultLandscapePos;
        camGo.transform.LookAt(orbit.defaultTarget);
        courtyardCtrl.mainCamera = cam;

        // 5. Interactive HUD
        var hudGo = new GameObject("PurrMewHUD");
        hudGo.AddComponent<PurrMewHud>();

        Directory.CreateDirectory("Assets/Scenes");
        EditorSceneManager.SaveScene(scene, ScenePath);
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };

        ConfigurePlayer();
        AssetDatabase.SaveAssets();
        Debug.Log("[PurrMewSetup] Built complete Sakura Courtyard + 4 Rigged Cats scene: " + ScenePath);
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

        Transform bt = go.transform.Find("BodyMesh");
        if (bt != null) ctrl.bodyRenderer = bt.GetComponent<SkinnedMeshRenderer>();
        Transform ft = go.transform.Find("FurMesh");
        if (ft != null) ctrl.furRenderer = ft.GetComponent<SkinnedMeshRenderer>();

        ctrl.faceOpenTexture = AssetDatabase.LoadAssetAtPath<Texture2D>($"{CatTexDir}/FaceOpen_{key}.jpg");
        ctrl.faceClosedTexture = AssetDatabase.LoadAssetAtPath<Texture2D>($"{CatTexDir}/FaceClosed_{key}.jpg");
    }

    static ParticleSystem CreateSakuraPetalParticles(Transform parent)
    {
        var go = new GameObject("SakuraPetalsFX");
        go.transform.SetParent(parent, false);
        go.transform.localPosition = new Vector3(1.8f, 5.2f, -3.5f);

        var ps = go.AddComponent<ParticleSystem>();
        var main = ps.main;
        main.duration = 10f;
        main.loop = true;
        main.startLifetime = new ParticleSystem.MinMaxCurve(6.5f, 11.0f);
        main.startSpeed = new ParticleSystem.MinMaxCurve(0.25f, 0.65f);
        main.startSize = new ParticleSystem.MinMaxCurve(0.06f, 0.13f);
        main.startRotation3D = true;
        main.startRotationX = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
        main.startRotationY = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
        main.startRotationZ = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
        main.startColor = new ParticleSystem.MinMaxGradient(
            new Color(1.0f, 0.78f, 0.85f, 0.92f),
            new Color(1.0f, 0.90f, 0.94f, 0.88f));
        main.gravityModifier = 0.045f;
        main.maxParticles = 140;
        main.simulationSpace = ParticleSystemSimulationSpace.World;

        var emission = ps.emission;
        emission.rateOverTime = 14f;

        var shape = ps.shape;
        shape.shapeType = ParticleSystemShapeType.Box;
        shape.scale = new Vector3(9.0f, 1.5f, 8.5f);

        var vel = ps.velocityOverLifetime;
        vel.enabled = true;
        vel.space = ParticleSystemSimulationSpace.World;
        vel.x = new ParticleSystem.MinMaxCurve(-0.35f, 0.15f);
        vel.y = new ParticleSystem.MinMaxCurve(-0.35f, -0.15f);
        vel.z = new ParticleSystem.MinMaxCurve(0.10f, 0.45f);

        var rot = ps.rotationOverLifetime;
        rot.enabled = true;
        rot.separateAxes = true;
        rot.x = new ParticleSystem.MinMaxCurve(-1.5f, 1.5f);
        rot.y = new ParticleSystem.MinMaxCurve(-1.5f, 1.5f);
        rot.z = new ParticleSystem.MinMaxCurve(-2.0f, 2.0f);

        var renderer = go.GetComponent<ParticleSystemRenderer>();
        renderer.renderMode = ParticleSystemRenderMode.Billboard;
        string petalMatPath = "Assets/PurrMew/Sakura/SakuraPetalMat.mat";
        var pMat = AssetDatabase.LoadAssetAtPath<Material>(petalMatPath);
        if (pMat == null)
        {
            Shader s = Shader.Find("Sprites/Default");
            if (s == null) s = Shader.Find("Particles/Standard Unlit");
            pMat = new Material(s);
            pMat.color = new Color(1f, 0.82f, 0.88f, 0.92f);
            AssetDatabase.CreateAsset(pMat, petalMatPath);
        }
        renderer.sharedMaterial = pMat;
        return ps;
    }

    static bool TryBuildObstacle(InstanceMeta inst, AssetMeta meta, out SakuraCourtyardController.Obstacle obs)
    {
        obs = default;
        string a = inst.asset;
        if (a == "base_ground" || a == "paving" || a.StartsWith("stepping_stone") ||
            a.StartsWith("plants_") || a == "lantern_wall" || a == "lantern_gate" ||
            a == "plush_toy" || a == "watering_can")
            return false;

        float w = meta != null ? Mathf.Max(0.2f, meta.width_x) : 0.8f;
        float d = meta != null ? Mathf.Max(0.2f, meta.depth_z) : 0.8f;
        // Convert to Unity coords (x' = -x)
        float x = -inst.px;
        float z = inst.pz;

        if (a == "cherry_tree")
        {
            obs = new SakuraCourtyardController.Obstacle { isBox = false, id = inst.id, x = x, z = z, radius = 0.65f };
            return true;
        }
        if (a.StartsWith("wall_pillar"))
        {
            obs = new SakuraCourtyardController.Obstacle { isBox = false, id = inst.id, x = x, z = z, radius = 0.25f };
            return true;
        }
        if (a == "pond")
        {
            obs = new SakuraCourtyardController.Obstacle { isBox = false, id = inst.id, x = x, z = z, radius = Mathf.Max(0.65f, Mathf.Max(w, d) * 0.44f) };
            return true;
        }
        if (a == "bench" || a == "round_table" || a == "bench_small")
        {
            obs = new SakuraCourtyardController.Obstacle { isBox = false, id = inst.id, x = x, z = z, radius = Mathf.Max(0.42f, Mathf.Max(w, d) * 0.44f) };
            return true;
        }
        if (a == "cottage")
        {
            obs = new SakuraCourtyardController.Obstacle
            {
                isBox = true, id = inst.id, x = x, z = z,
                minX = x - w * 0.48f, maxX = x + w * 0.48f,
                minZ = z - d * 0.48f, maxZ = z + d * 0.48f
            };
            return true;
        }
        if (a.StartsWith("wall_segment") || a == "gate")
        {
            float hx = Mathf.Max(0.14f, w * 0.5f);
            float hz = Mathf.Max(0.14f, d * 0.5f);
            obs = new SakuraCourtyardController.Obstacle
            {
                isBox = true, id = inst.id, x = x, z = z,
                minX = x - hx, maxX = x + hx,
                minZ = z - hz, maxZ = z + hz
            };
            return true;
        }

        obs = new SakuraCourtyardController.Obstacle
        {
            isBox = true, id = inst.id, x = x, z = z,
            minX = x - w * 0.42f, maxX = x + w * 0.42f,
            minZ = z - d * 0.42f, maxZ = z + d * 0.42f
        };
        return true;
    }

    static void SetLayerRecursive(GameObject go, int layer)
    {
        go.layer = layer;
        foreach (Transform c in go.transform) SetLayerRecursive(c.gameObject, layer);
    }

    static void EnsureAlwaysIncludedShaders()
    {
        string[] shaderNames = { "PurrMew/PBRVertexColor", "PurrMew/PBRGlass", "Sprites/Default" };
        var gs = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset");
        if (gs == null || gs.Length == 0) return;

        var so = new SerializedObject(gs[0]);
        var prop = so.FindProperty("m_AlwaysIncludedShaders");
        if (prop == null) return;

        foreach (string name in shaderNames)
        {
            var sh = Shader.Find(name);
            if (sh == null) continue;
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

    static void ConfigureQualityAndLighting()
    {
        PlayerSettings.colorSpace = ColorSpace.Linear;
        QualitySettings.shadows = ShadowQuality.All;
        QualitySettings.shadowResolution = ShadowResolution.High;
        QualitySettings.shadowDistance = 60f;
        QualitySettings.shadowCascades = 2;
        QualitySettings.antiAliasing = 4;
    }

    public static void ConfigurePlayer()
    {
        PlayerSettings.companyName = "PurrMew";
        PlayerSettings.productName = "Purr Mew Cafe";
        PlayerSettings.colorSpace = ColorSpace.Linear;

        PlayerSettings.defaultInterfaceOrientation = UIOrientation.Portrait;
        PlayerSettings.allowedAutorotateToPortrait = true;
        PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
        PlayerSettings.allowedAutorotateToLandscapeLeft = true;
        PlayerSettings.allowedAutorotateToLandscapeRight = true;

        // Android: IL2CPP + ARM64
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.purrmew.cafe");
        PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
        PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel24;

        // WebGL: uncompressed for static hosting / local open
        PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.WebGL, "com.purrmew.cafe");
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled;
        PlayerSettings.WebGL.decompressionFallback = false;
        PlayerSettings.WebGL.template = "APPLICATION:Default";
        PlayerSettings.WebGL.dataCaching = false;
        PlayerSettings.defaultWebScreenWidth = 540;
        PlayerSettings.defaultWebScreenHeight = 960;
        PlayerSettings.runInBackground = true;

        AssetDatabase.SaveAssets();
        Debug.Log("[PurrMewSetup] Player settings configured.");
    }
}
