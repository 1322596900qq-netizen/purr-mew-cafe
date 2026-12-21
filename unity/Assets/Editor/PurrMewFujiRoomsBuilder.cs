using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

// 小小星球 · 富士山樱花电车站 / 樱花神社：把 Blender 导出的 glbgz 场景预装配为 Unity 房间预制体
// 模型来自 little-planet 圣诞礼物分支的 fuji_sakura 建模脚本（已合并网格、减面并缩放到猫咖房间尺度）
public static class PurrMewFujiRoomsBuilder
{
    const string ModelsDir = "Assets/PurrMew/FujiScenes/Models";
    const string RoomsResDir = "Assets/Resources/Rooms";

    struct WarmLightDef
    {
        public Vector3 pos;
        public float range;
        public WarmLightDef(float x, float y, float z, float range)
        {
            pos = new Vector3(x, y, z);
            this.range = range;
        }
    }

    [MenuItem("PurrMew/Build Fuji Sakura Rooms (13-14)")]
    public static void BuildMenu()
    {
        int n = BuildAllFujiRooms();
        Debug.Log($"[PurrMewFujiRoomsBuilder] Built {n}/2 fuji room prefabs.");
    }

    // 供 -executeMethod 批处理调用
    public static void BuildBatch()
    {
        BuildMenu();
    }

    public static int BuildAllFujiRooms()
    {
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        Directory.CreateDirectory(RoomsResDir);
        int built = 0;
        built += BuildFujiStation() ? 1 : 0;
        built += BuildFujiShrine() ? 1 : 0;
        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        return built;
    }

    static GameObject LoadSceneModel(string id)
    {
        var go = AssetDatabase.LoadAssetAtPath<GameObject>($"{ModelsDir}/{id}.glbgz");
        if (go == null) go = AssetDatabase.LoadAssetAtPath<GameObject>($"{ModelsDir}/{id}.glb");
        return go;
    }

    static bool BuildFujiStation()
    {
        const string id = "fuji_station";
        var warm = new[]
        {
            new WarmLightDef(4.28f, 1.05f, 2.45f, 4.6f),   // 站房门口
            new WarmLightDef(-5.35f, 0.95f, 1.50f, 4.0f),  // 鸟居
            new WarmLightDef(-5.35f, 0.85f, 0.00f, 4.2f),  // 小神社
            new WarmLightDef(-1.10f, 1.30f, 2.55f, 4.0f),  // 月台 / 电车
        };
        return BuildSceneRoom(
            id,
            sceneScale: 0.70f,
            warmLights: warm,
            petalCenter: new Vector3(0f, 3.35f, 0.25f),
            petalBox: new Vector3(15.5f, 1.4f, 7.6f),
            petalRate: 15f,
            petalMax: 150);
    }

    static bool BuildFujiShrine()
    {
        const string id = "fuji_shrine";
        var warm = new[]
        {
            new WarmLightDef(0.00f, 1.60f, -0.20f, 4.8f),  // 拜殿前
            new WarmLightDef(0.00f, 1.90f, -3.55f, 4.8f),  // 本殿前
            new WarmLightDef(3.20f, 1.25f, -4.00f, 4.2f),  // 东侧殿
            new WarmLightDef(-3.20f, 1.25f, -4.00f, 4.2f), // 西侧殿
            new WarmLightDef(2.10f, 0.95f, 1.10f, 3.8f),   // 手水舍
            new WarmLightDef(0.00f, 1.15f, 6.20f, 4.2f),   // 鸟居
        };
        return BuildSceneRoom(
            id,
            sceneScale: 1.0f,
            warmLights: warm,
            petalCenter: new Vector3(0f, 3.25f, 0f),
            petalBox: new Vector3(13.5f, 1.5f, 13.5f),
            petalRate: 14f,
            petalMax: 140);
    }

    static bool BuildSceneRoom(string id, float sceneScale, WarmLightDef[] warmLights,
        Vector3 petalCenter, Vector3 petalBox, float petalRate, int petalMax)
    {
        var modelPrefab = LoadSceneModel(id);
        if (modelPrefab == null)
        {
            Debug.LogError($"[PurrMewFujiRoomsBuilder] Missing model for {id} in {ModelsDir}");
            return false;
        }

        var spec = RoomDefinitions.Get(id);
        var root = new GameObject("Room_" + id);

        var scene = (GameObject)PrefabUtility.InstantiatePrefab(modelPrefab);
        scene.name = "Scene";
        scene.transform.SetParent(root.transform, false);
        scene.transform.localPosition = Vector3.zero;
        scene.transform.localRotation = Quaternion.identity;
        scene.transform.localScale = Vector3.one * sceneScale;

        // 暖色点光源（夜晚由 RoomRuntimeController 自动增亮）
        var lights = new List<Light>();
        for (int i = 0; i < warmLights.Length; i++)
        {
            var lgo = new GameObject("WarmLight_" + i);
            lgo.transform.SetParent(root.transform, false);
            lgo.transform.localPosition = warmLights[i].pos;
            var lt = lgo.AddComponent<Light>();
            lt.type = LightType.Point;
            lt.color = new Color(1f, 0.80f, 0.50f);
            lt.range = warmLights[i].range;
            lt.intensity = 0.38f;
            lt.shadows = LightShadows.None;
            lights.Add(lt);
        }

        CreatePetalsFx(root.transform, petalCenter, petalBox, petalRate, petalMax);
        AddFloorCollider(root.transform, spec);

        var ctrl = root.AddComponent<RoomRuntimeController>();
        ctrl.roomId = id;
        ctrl.warmLights = lights.ToArray();

        string prefabPath = $"{RoomsResDir}/{id}.prefab";
        var saved = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
        Object.DestroyImmediate(root);
        if (saved == null)
        {
            Debug.LogError($"[PurrMewFujiRoomsBuilder] Failed to save {prefabPath}");
            return false;
        }
        Debug.Log($"[PurrMewFujiRoomsBuilder] Saved {prefabPath}");
        return true;
    }

    static void AddFloorCollider(Transform parent, RoomDefinitions.RoomSpec spec)
    {
        var go = new GameObject("FloorCollider");
        go.layer = 8;
        go.transform.SetParent(parent, false);
        float w = Mathf.Max(4f, (spec.bounds.maxX - spec.bounds.minX) + 1.6f);
        float d = Mathf.Max(4f, (spec.bounds.maxZ - spec.bounds.minZ) + 1.6f);
        go.transform.localPosition = new Vector3((spec.bounds.minX + spec.bounds.maxX) * 0.5f, -0.10f, (spec.bounds.minZ + spec.bounds.maxZ) * 0.5f);
        var bc = go.AddComponent<BoxCollider>();
        bc.size = new Vector3(w, 0.20f, d);
    }

    static void CreatePetalsFx(Transform parent, Vector3 center, Vector3 boxSize, float rate, int maxParticles)
    {
        var go = new GameObject("SakuraPetalsFX");
        go.transform.SetParent(parent, false);
        go.transform.localPosition = center;
        var ps = go.AddComponent<ParticleSystem>();
        var main = ps.main;
        main.duration = 10f;
        main.loop = true;
        main.startLifetime = new ParticleSystem.MinMaxCurve(7.0f, 12.0f);
        main.startSpeed = new ParticleSystem.MinMaxCurve(0.22f, 0.55f);
        main.startSize = new ParticleSystem.MinMaxCurve(0.055f, 0.115f);
        main.startColor = new ParticleSystem.MinMaxGradient(new Color(1f, 0.78f, 0.85f, 0.92f), new Color(1f, 0.90f, 0.94f, 0.88f));
        main.gravityModifier = 0.04f;
        main.maxParticles = maxParticles;
        var em = ps.emission;
        em.rateOverTime = rate;
        var shape = ps.shape;
        shape.shapeType = ParticleSystemShapeType.Box;
        shape.scale = boxSize;
        var rend = go.GetComponent<ParticleSystemRenderer>();
        var pMat = AssetDatabase.LoadAssetAtPath<Material>("Assets/PurrMew/Sakura/SakuraPetalMat.mat");
        if (pMat != null) rend.sharedMaterial = pMat;
    }
}
