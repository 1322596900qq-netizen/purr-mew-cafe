using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

// 将全部 11 套 Web 3D 房间预装配为 Assets/Resources/Rooms/<roomId>.prefab
// 收益：移动端无运行时 GLB/JSON 解析卡顿、贴图自动享受 Unity ASTC 6x6 硬件压缩、支持 RoomManager LRU 即时卸载释放显存
public static class PurrMewRoomBuilder
{
    const string RoomsResDir = "Assets/Resources/Rooms";
    const string RoomsSrcDir = "Assets/PurrMew/Rooms";

    [Serializable]
    class SplitInstance
    {
        public string id;
        public string asset;
        public float[] position_gltf_yup;
        public float rotation_y_deg;
        public float scale;
    }

    [Serializable]
    class SplitLayout
    {
        public SplitInstance[] instances;
    }

    [Serializable]
    class SakuraInstance
    {
        public string id;
        public string asset;
        public float px, py, pz;
        public float rotation_y_deg;
        public float scale;
    }

    [Serializable]
    class SakuraLayout
    {
        public SakuraInstance[] instances;
    }

    [MenuItem("PurrMew/Build All 11 Room Prefabs")]
    public static int BuildAllRooms()
    {
        Directory.CreateDirectory(RoomsResDir);
        int built = 0;

        built += BuildSplitLayoutRoom("xmas_duplex", new[] { "Struct_Floor", "Struct_Base", "Loft_Floor" }, true) ? 1 : 0;
        built += BuildSplitLayoutRoom("christmas", new[] { "Floor", "Loft_Floor" }, true) ? 1 : 0;
        built += BuildSakuraRoom() ? 1 : 0;
        built += BuildBrunoRoom() ? 1 : 0;
        built += BuildAtRoom() ? 1 : 0;
        built += BuildSooahRoom() ? 1 : 0;
        built += BuildIvanRoom() ? 1 : 0;
        built += BuildAnujRoom() ? 1 : 0;
        built += BuildGpt6Room() ? 1 : 0;
        built += BuildAptRoom("apt_living") ? 1 : 0;
        built += BuildAptRoom("apt_kitchen") ? 1 : 0;

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        Debug.Log($"[PurrMewRoomBuilder] Built {built}/11 room prefabs into {RoomsResDir}");
        return built;
    }

    // ---------- 通用辅助 ----------
    static GameObject LoadRoomModel(string roomId, string stem)
    {
        string p1 = $"{RoomsSrcDir}/{roomId}/Models/{stem}.glb";
        var go = AssetDatabase.LoadAssetAtPath<GameObject>(p1);
        if (go != null) return go;
        string p2 = $"{RoomsSrcDir}/{roomId}/Models/{stem}.glbgz";
        return AssetDatabase.LoadAssetAtPath<GameObject>(p2);
    }

    static Texture2D LoadRoomTex(string roomId, string stem)
    {
        string[] exts = { ".jpg", ".png", ".jpeg" };
        for (int i = 0; i < exts.Length; i++)
        {
            var t = AssetDatabase.LoadAssetAtPath<Texture2D>($"{RoomsSrcDir}/{roomId}/Textures/{stem}{exts[i]}");
            if (t != null) return t;
        }
        return null;
    }

    static Material SaveMat(string roomId, string matName, Material mat)
    {
        string dir = $"{RoomsSrcDir}/{roomId}/Materials";
        Directory.CreateDirectory(dir);
        string path = $"{dir}/{matName}.mat";
        var existing = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (existing != null)
        {
            existing.shader = mat.shader;
            existing.CopyPropertiesFromMaterial(mat);
            EditorUtility.SetDirty(existing);
            UnityEngine.Object.DestroyImmediate(mat);
            return existing;
        }
        AssetDatabase.CreateAsset(mat, path);
        return mat;
    }

    static Material CreateBakedMat(string roomId, string matName, Texture2D day, Texture2D night, Texture2D lm = null,
        Color? rCol = null, float rStr = 0f, Color? gCol = null, float gStr = 0f, Color? bCol = null, float bStr = 0f,
        bool useUv2 = false, bool ivanMode = false)
    {
        Shader sh = Shader.Find("PurrMew/BakedDayNight") ?? Shader.Find("Unlit/Texture") ?? Shader.Find("Standard");
        var mat = new Material(sh);
        if (day != null) mat.SetTexture("_DayTex", day);
        if (night != null) mat.SetTexture("_NightTex", night);
        if (lm != null) mat.SetTexture("_LightMapTex", lm);
        mat.SetFloat("_HasNightTex", night != null ? 1f : 0f);
        mat.SetFloat("_HasLightMap", lm != null ? 1f : 0f);
        mat.SetFloat("_NightMix", 0f);
        if (rCol.HasValue) mat.SetColor("_LightRColor", rCol.Value);
        mat.SetFloat("_LightRStrength", rStr);
        if (gCol.HasValue) mat.SetColor("_LightGColor", gCol.Value);
        mat.SetFloat("_LightGStrength", gStr);
        if (bCol.HasValue) mat.SetColor("_LightBColor", bCol.Value);
        mat.SetFloat("_LightBStrength", bStr);
        mat.SetFloat("_UseUv2", useUv2 ? 1f : 0f);
        mat.SetFloat("_IvanMode", ivanMode ? 1f : 0f);
        return SaveMat(roomId, matName, mat);
    }

    static Material CreateColorMat(string roomId, string matName, Color col, bool unlit = true)
    {
        Shader sh = unlit ? (Shader.Find("Unlit/Color") ?? Shader.Find("Standard")) : (Shader.Find("PurrMew/PBRVertexColor") ?? Shader.Find("Standard"));
        var mat = new Material(sh);
        mat.color = col;
        if (mat.HasProperty("_UseVertexColor")) mat.SetFloat("_UseVertexColor", 0f);
        return SaveMat(roomId, matName, mat);
    }

    static Material CreateTexUnlitMat(string roomId, string matName, Texture2D tex, Color tint)
    {
        Shader sh = Shader.Find("Unlit/Texture") ?? Shader.Find("Standard");
        var mat = new Material(sh);
        mat.mainTexture = tex;
        mat.color = tint;
        return SaveMat(roomId, matName, mat);
    }

    static void AddInvisibleFloorCollider(Transform parent, RoomDefinitions.RectBounds b)
    {
        var go = new GameObject("FloorCollider");
        go.layer = 8;
        go.transform.SetParent(parent, false);
        float w = Mathf.Max(8f, (b.maxX - b.minX) + 4f);
        float d = Mathf.Max(8f, (b.maxZ - b.minZ) + 4f);
        go.transform.localPosition = new Vector3((b.minX + b.maxX) * 0.5f, -0.10f, (b.minZ + b.maxZ) * 0.5f);
        var bc = go.AddComponent<BoxCollider>();
        bc.size = new Vector3(w, 0.20f, d);
    }

    static void AddFloorMeshColliders(GameObject node)
    {
        SetLayerRecursive(node, 8);
        foreach (var mf in node.GetComponentsInChildren<MeshFilter>(true))
        {
            if (mf.sharedMesh != null && mf.gameObject.GetComponent<Collider>() == null)
            {
                var mc = mf.gameObject.AddComponent<MeshCollider>();
                mc.sharedMesh = mf.sharedMesh;
            }
        }
    }

    static void SetLayerRecursive(GameObject go, int layer)
    {
        go.layer = layer;
        foreach (Transform c in go.transform) SetLayerRecursive(c.gameObject, layer);
    }

    static Light AddWarmLight(Transform parent, string name, Vector3 localPos, Color col, float range, float baseInt = 0.25f)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        var lt = go.AddComponent<Light>();
        lt.type = LightType.Point;
        lt.color = col;
        lt.intensity = baseInt;
        lt.range = range;
        lt.shadows = LightShadows.None;
        return lt;
    }

    static bool SaveRoomPrefab(string roomId, GameObject root, List<Material> bakedMats, List<Light> warmLights, Transform swayPivot = null)
    {
        var ctrl = root.GetComponent<RoomRuntimeController>();
        if (ctrl == null) ctrl = root.AddComponent<RoomRuntimeController>();
        ctrl.roomId = roomId;
        ctrl.warmLights = warmLights != null ? warmLights.ToArray() : Array.Empty<Light>();
        ctrl.swayChairPivot = swayPivot;

        string prefabPath = $"{RoomsResDir}/{roomId}.prefab";
        var saved = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
        UnityEngine.Object.DestroyImmediate(root);
        if (saved == null)
        {
            Debug.LogError("[PurrMewRoomBuilder] Failed to save prefab: " + prefabPath);
            return false;
        }
        Debug.Log($"[PurrMewRoomBuilder] Saved {prefabPath}");
        return true;
    }

    // ---------- 1 & 2. Xmas Duplex / Christmas Loft ----------
    static bool BuildSplitLayoutRoom(string roomId, string[] floorAssetNames, bool addWarmLights)
    {
        string layoutPath = $"{RoomsSrcDir}/{roomId}/layout.json";
        if (!File.Exists(layoutPath))
        {
            Debug.LogError("[PurrMewRoomBuilder] Missing layout: " + layoutPath);
            return false;
        }
        var layout = JsonUtility.FromJson<SplitLayout>(File.ReadAllText(layoutPath));
        var root = new GameObject("Room_" + roomId);
        var floorSet = new HashSet<string>(floorAssetNames);
        var warmLights = new List<Light>();

        int placed = 0;
        if (layout != null && layout.instances != null)
        {
            foreach (var inst in layout.instances)
            {
                var prefab = LoadRoomModel(roomId, inst.asset);
                if (prefab == null) continue;
                var node = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
                node.name = string.IsNullOrEmpty(inst.id) ? inst.asset : inst.id;
                node.transform.SetParent(root.transform, false);
                float px = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[0] : 0f;
                float py = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[1] : 0f;
                float pz = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[2] : 0f;
                // RH glTF -> LH Unity: x' = -x, rotY' = -rotY
                node.transform.localPosition = new Vector3(-px, py, pz);
                node.transform.localRotation = Quaternion.Euler(0f, -inst.rotation_y_deg, 0f);
                float sc = inst.scale > 0.0001f ? inst.scale : 1f;
                node.transform.localScale = Vector3.one * sc;

                if (floorSet.Contains(inst.asset)) AddFloorMeshColliders(node);
                placed++;
            }
        }

        var spec = RoomDefinitions.Get(roomId);
        AddInvisibleFloorCollider(root.transform, spec.bounds);

        if (addWarmLights)
        {
            warmLights.Add(AddWarmLight(root.transform, "WarmGlow_Center", new Vector3(0f, 3.2f, 0f), new Color(1.0f, 0.78f, 0.48f), 14f, 0.25f));
            warmLights.Add(AddWarmLight(root.transform, "WarmGlow_Fire", new Vector3(-2.4f, 1.8f, -2.2f), new Color(1.0f, 0.62f, 0.30f), 10f, 0.35f));
        }
        Debug.Log($"[PurrMewRoomBuilder] {roomId}: placed {placed} instances");
        return SaveRoomPrefab(roomId, root, null, warmLights);
    }

    // ---------- 3. Sakura Courtyard ----------
    static bool BuildSakuraRoom()
    {
        const string layoutPath = "Assets/PurrMew/Sakura/sakura_layout.json";
        const string modelsDir = "Assets/PurrMew/Sakura/Models";
        if (!File.Exists(layoutPath))
        {
            Debug.LogError("[PurrMewRoomBuilder] Missing " + layoutPath);
            return false;
        }
        var layout = JsonUtility.FromJson<SakuraLayout>(File.ReadAllText(layoutPath));
        var root = new GameObject("Room_sakura");
        var warmLights = new List<Light>();

        int placed = 0;
        if (layout != null && layout.instances != null)
        {
            foreach (var inst in layout.instances)
            {
                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>($"{modelsDir}/{inst.asset}.glb");
                if (prefab == null) continue;
                var node = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
                node.name = inst.id;
                node.transform.SetParent(root.transform, false);
                node.transform.localPosition = new Vector3(-inst.px, inst.py, inst.pz);
                node.transform.localRotation = Quaternion.Euler(0f, -inst.rotation_y_deg, 0f);
                float sc = inst.scale > 0.0001f ? inst.scale : 1f;
                node.transform.localScale = Vector3.one * sc;

                if (inst.asset == "base_ground" || inst.asset == "paving") AddFloorMeshColliders(node);
                if (inst.asset == "lantern_wall" || inst.asset == "lantern_gate")
                    warmLights.Add(AddWarmLight(node.transform, "LanternGlow", new Vector3(0, 0.28f, 0), new Color(1f, 0.80f, 0.48f), 6.5f, 0.15f));
                placed++;
            }
        }

        // 飘落樱花粒子
        CreateSakuraPetals(root.transform);
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get("sakura").bounds);
        Debug.Log($"[PurrMewRoomBuilder] sakura: placed {placed} instances");
        return SaveRoomPrefab("sakura", root, null, warmLights);
    }

    static void CreateSakuraPetals(Transform parent)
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
        main.startColor = new ParticleSystem.MinMaxGradient(new Color(1f, 0.78f, 0.85f, 0.92f), new Color(1f, 0.90f, 0.94f, 0.88f));
        main.gravityModifier = 0.045f;
        main.maxParticles = 120;
        var em = ps.emission; em.rateOverTime = 12f;
        var shape = ps.shape; shape.shapeType = ParticleSystemShapeType.Box; shape.scale = new Vector3(9f, 1.5f, 8.5f);
        var rend = go.GetComponent<ParticleSystemRenderer>();
        var pMat = AssetDatabase.LoadAssetAtPath<Material>("Assets/PurrMew/Sakura/SakuraPetalMat.mat");
        if (pMat == null)
        {
            pMat = new Material(Shader.Find("Sprites/Default") ?? Shader.Find("Particles/Standard Unlit"));
            pMat.color = new Color(1f, 0.82f, 0.88f, 0.92f);
            AssetDatabase.CreateAsset(pMat, "Assets/PurrMew/Sakura/SakuraPetalMat.mat");
        }
        rend.sharedMaterial = pMat;
    }

    // ---------- 4. Bruno 赛博暖光房 ----------
    static bool BuildBrunoRoom()
    {
        const string id = "bruno";
        var root = new GameObject("Room_" + id);
        var inner = new GameObject("InnerScaled");
        inner.transform.SetParent(root.transform, false);
        inner.transform.localScale = Vector3.one * 3.12f; // 1.95 * 1.6

        var bakedMat = CreateBakedMat(id, "BrunoBaked",
            LoadRoomTex(id, "day"), LoadRoomTex(id, "night"), LoadRoomTex(id, "lightMap"),
            new Color(1f, 0.067f, 0.369f), 1.45f,
            new Color(1f, 0.404f, 0f), 1.25f,
            new Color(0f, 0.51f, 1f), 1.35f);

        var elgatoMat = CreateColorMat(id, "Elgato", Color.white);
        var ledMat = CreateColorMat(id, "Leds", new Color(0.10f, 0.42f, 1f));
        var loupeMat = CreateColorMat(id, "Loupe", new Color(1f, 0.33f, 0.67f));
        var pcMat = CreateColorMat(id, "PcScreen", new Color(0.28f, 0.14f, 0.45f));
        var macMat = CreateColorMat(id, "MacScreen", new Color(0.10f, 0.24f, 0.34f));

        InstantiateAndAssign(id, "room", inner.transform, bakedMat);
        var chair = InstantiateAndAssign(id, "chair", inner.transform, bakedMat);
        InstantiateAndAssign(id, "elgato", inner.transform, elgatoMat);
        InstantiateAndAssign(id, "leds", inner.transform, ledMat);
        InstantiateAndAssign(id, "loupedeck", inner.transform, loupeMat);
        InstantiateAndAssign(id, "pcscreen", inner.transform, pcMat);
        InstantiateAndAssign(id, "macscreen", inner.transform, macMat);

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, new List<Material> { bakedMat }, null, chair != null ? chair.transform : null);
    }

    // ---------- 5. AT 暖木互动卧室 ----------
    static bool BuildAtRoom()
    {
        const string id = "at";
        var root = new GameObject("Room_" + id);
        var outer = new GameObject("OuterScaled");
        outer.transform.SetParent(root.transform, false);
        outer.transform.localScale = Vector3.one * 3.12f; // 1.95 * 1.6

        var holder = new GameObject("Holder");
        holder.transform.SetParent(outer.transform, false);
        holder.transform.localRotation = Quaternion.Euler(0f, 90f, 0f); // RH -90deg -> LH +90deg
        holder.transform.localPosition = new Vector3(0f, -0.148f, 0f);

        var roomMat = CreateBakedMat(id, "AtBaked",
            LoadRoomTex(id, "day"), LoadRoomTex(id, "night"), LoadRoomTex(id, "lightMap"),
            new Color(1f, 0.467f, 0.20f), 1.0f,
            new Color(1f, 0.867f, 0.40f), 0.9f,
            new Color(0.533f, 0.40f, 1f), 1.0f);
        var winMat = CreateColorMat(id, "Window", new Color(1f, 0.953f, 0.80f));
        var orbMat = CreateColorMat(id, "Orb", Color.white);
        var tvMat = CreateColorMat(id, "Tv", new Color(0.18f, 0.14f, 0.30f));

        var hideSet = new HashSet<string> { "frame", "dispItem", "rope", "home", "desktop", "music", "smartphone", "tv" };
        var roomGo = InstantiateAndAssign(id, "room", holder.transform, null);
        if (roomGo != null)
        {
            foreach (var r in roomGo.GetComponentsInChildren<Renderer>(true))
            {
                string n = r.gameObject.name;
                if (hideSet.Contains(n)) { r.gameObject.SetActive(false); continue; }
                if (n == "window") r.sharedMaterial = winMat;
                else if (n == "Sphere") r.sharedMaterial = orbMat;
                else if (n == "tvdisplay" || n == "monitor" || n == "laptop" || n == "smartphoneDisp") r.sharedMaterial = tvMat;
                else r.sharedMaterial = roomMat;
            }
        }
        var chair = InstantiateAndAssign(id, "chair", holder.transform, roomMat);

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, new List<Material> { roomMat }, null, chair != null ? chair.transform : null);
    }

    // ---------- 6. Sooah 粉紫治愈书房 ----------
    static bool BuildSooahRoom()
    {
        const string id = "sooah";
        var root = new GameObject("Room_" + id);

        var mFirst = CreateBakedMat(id, "SooahFirst", LoadRoomTex(id, "first_day"), LoadRoomTex(id, "first_night"));
        var mSecond = CreateBakedMat(id, "SooahSecond", LoadRoomTex(id, "second_day"), LoadRoomTex(id, "second_night"));
        var mThird = CreateBakedMat(id, "SooahThird", LoadRoomTex(id, "third_day"), LoadRoomTex(id, "third_night"));
        var mFourth = CreateBakedMat(id, "SooahFourth", LoadRoomTex(id, "fourth_day"), LoadRoomTex(id, "fourth_night"));
        var screenMat = CreateColorMat(id, "Screen", new Color(0.78f, 0.56f, 0.96f));

        var roomGo = InstantiateAndAssign(id, "room", root.transform, null);
        if (roomGo != null)
        {
            roomGo.transform.localPosition = new Vector3(0f, -0.526f, 0f);
            roomGo.transform.localScale = Vector3.one * 1.3f;
            foreach (var r in roomGo.GetComponentsInChildren<Renderer>(true))
            {
                string ln = r.gameObject.name.ToLowerInvariant();
                if (ln.Contains("screen")) r.sharedMaterial = screenMat;
                else if (ln.Contains("second")) r.sharedMaterial = mSecond;
                else if (ln.Contains("third")) r.sharedMaterial = mThird;
                else if (ln.Contains("fourth")) r.sharedMaterial = mFourth;
                else r.sharedMaterial = mFirst;
            }
        }

        // 温柔暖木托底板，确保扩展边界内猫猫脚下视觉干净完整
        var floorMat = CreateColorMat(id, "SooahFloor", new Color(0.90f, 0.72f, 0.60f), false);
        var floorBox = GameObject.CreatePrimitive(PrimitiveType.Cube);
        floorBox.name = "SooahExpandedFloor";
        floorBox.layer = 8;
        floorBox.transform.SetParent(root.transform, false);
        floorBox.transform.localPosition = new Vector3(0f, -0.11f, 0f);
        floorBox.transform.localScale = new Vector3(14.8f, 0.20f, 14.8f);
        floorBox.GetComponent<Renderer>().sharedMaterial = floorMat;

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, new List<Material> { mFirst, mSecond, mThird, mFourth }, null);
    }

    // ---------- 7. Ivan 紫夜代码屋 ----------
    static bool BuildIvanRoom()
    {
        const string id = "ivan";
        var root = new GameObject("Room_" + id);
        var inner = new GameObject("InnerScaled");
        inner.transform.SetParent(root.transform, false);
        const float S = 3.2f;
        const float FLOOR_Y = 0.123f;
        inner.transform.localScale = Vector3.one * S;
        inner.transform.localPosition = new Vector3(0f, -FLOOR_Y * S, 0f);

        // 1.5x 扩展房壳（地板 + 背墙 + 右墙）
        var shellFloorMat = CreateColorMat(id, "ShellFloor", new Color(0.24f, 0.19f, 0.32f), false);
        var shellWallMat = CreateColorMat(id, "ShellWall", new Color(0.29f, 0.22f, 0.42f), false);
        var floorMesh = GameObject.CreatePrimitive(PrimitiveType.Cube);
        floorMesh.name = "IvanFloor";
        floorMesh.layer = 8;
        floorMesh.transform.SetParent(inner.transform, false);
        floorMesh.transform.localPosition = new Vector3(0f, (FLOOR_Y - 0.04f) * 0.5f, 0f);
        floorMesh.transform.localScale = new Vector3(4.64f, FLOOR_Y + 0.04f, 4.64f);
        floorMesh.GetComponent<Renderer>().sharedMaterial = shellFloorMat;

        var backWall = GameObject.CreatePrimitive(PrimitiveType.Cube);
        backWall.name = "IvanBackWall";
        backWall.transform.SetParent(inner.transform, false);
        backWall.transform.localPosition = new Vector3(0f, 1.31f, -2.32f);
        backWall.transform.localScale = new Vector3(4.64f, 2.625f, 0.14f);
        backWall.GetComponent<Renderer>().sharedMaterial = shellWallMat;

        var sideWall = GameObject.CreatePrimitive(PrimitiveType.Cube);
        sideWall.name = "IvanSideWall";
        sideWall.transform.SetParent(inner.transform, false);
        // RH +X (right wall) -> LH -X
        sideWall.transform.localPosition = new Vector3(-2.32f, 1.31f, 0f);
        sideWall.transform.localScale = new Vector3(0.14f, 2.625f, 4.64f);
        sideWall.GetComponent<Renderer>().sharedMaterial = shellWallMat;

        string[] parts = { "room", "bed", "chair", "furniture", "props1", "props2", "tech" };
        Vector3[] shiftsWeb =
        {
            new Vector3( 0.75f, 0f,  0.00f),
            new Vector3( 0.75f, 0f,  0.52f),
            new Vector3(-0.50f, 0f, -0.68f),
            new Vector3(-0.50f, 0f, -0.82f),
            new Vector3(-0.50f, 0f, -0.82f),
            new Vector3(-0.50f, 0f, -0.82f),
            new Vector3(-0.50f, 0f, -0.82f)
        };

        var bakedMats = new List<Material>();
        var screenMat = CreateColorMat(id, "Screen", new Color(0.32f, 0.22f, 0.62f));
        var kbMat = CreateColorMat(id, "KbLight", new Color(0.80f, 0.87f, 0.75f));
        var danaTex = LoadRoomTex(id, "dana");
        var danaMat = danaTex != null ? CreateTexUnlitMat(id, "Dana", danaTex, new Color(0.72f, 0.60f, 0.84f)) : screenMat;

        Transform chairPivot = null;
        for (int i = 0; i < parts.Length; i++)
        {
            string p = parts[i];
            var colTex = LoadRoomTex(id, "color_" + p);
            var lmTex = LoadRoomTex(id, "lightmap_" + p);
            var mat = CreateBakedMat(id, "Ivan_" + p, colTex, null, lmTex, useUv2: true, ivanMode: true);
            bakedMats.Add(mat);

            var partGo = InstantiateAndAssign(id, p, inner.transform, null);
            if (partGo == null) continue;
            // RH -> LH shift: x' = -x
            partGo.transform.localPosition = new Vector3(-shiftsWeb[i].x, shiftsWeb[i].y, shiftsWeb[i].z);
            if (p == "chair") chairPivot = partGo.transform;

            foreach (var r in partGo.GetComponentsInChildren<Renderer>(true))
            {
                string norm = r.gameObject.name.Replace("_", " ").Trim();
                if (p == "room" && (norm == "Walls" || norm == "World Floor"))
                {
                    r.gameObject.SetActive(false);
                    continue;
                }
                if (norm == "Keyboard Light") r.sharedMaterial = kbMat;
                else if (norm.Contains("Screen")) r.sharedMaterial = screenMat;
                else if (norm == "Dana") r.sharedMaterial = danaMat;
                else r.sharedMaterial = mat;
            }
        }

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, bakedMats, null, chairPivot);
    }

    // ---------- 8. Anuj 暖橘治愈屋 ----------
    static bool BuildAnujRoom()
    {
        const string id = "anuj";
        var root = new GameObject("Room_" + id);

        var firstMat = CreateBakedMat(id, "AnujFirst", LoadRoomTex(id, "firstDay"), LoadRoomTex(id, "firstNight"));
        var secondMat = CreateBakedMat(id, "AnujSecond", LoadRoomTex(id, "secondDay"), LoadRoomTex(id, "secondNight"));
        var screenMat = CreateColorMat(id, "AnujScreen", new Color(0.32f, 0.18f, 0.16f));
        var glassMat = CreateColorMat(id, "AnujGlass", new Color(0.87f, 0.95f, 1f, 0.25f));

        var posterMats = new Dictionary<string, Material>();
        for (int p = 1; p <= 4; p++)
        {
            var pt = LoadRoomTex(id, "poster" + p);
            if (pt != null) posterMats[$"poster{p}_photo"] = CreateTexUnlitMat(id, $"Poster{p}", pt, Color.white);
        }

        var model = InstantiateAndAssign(id, "room", root.transform, null);
        if (model != null)
        {
            const float S = 0.68f;
            model.transform.localScale = Vector3.one * S;
            // RH (-3.398*S, -1.170*S, -3.280*S) -> LH (+3.398*S, -1.170*S, -3.280*S)
            model.transform.localPosition = new Vector3(3.398f * S, -1.170f * S, -3.280f * S);

            foreach (var r in model.GetComponentsInChildren<Renderer>(true))
            {
                string raw = r.gameObject.name;
                string ln = raw.ToLowerInvariant();
                if (ln.Contains("background") || ln.Contains("hologram_screen")) { r.gameObject.SetActive(false); continue; }
                if (ln.Contains("showcase_glass") || ln.Contains("screen_glass")) { r.sharedMaterial = glassMat; continue; }
                if (posterMats.TryGetValue(raw, out Material pm)) { r.sharedMaterial = pm; continue; }
                if (ln == "imac_screen" || ln == "mac_screen" || ln == "tv_screen_raycast") { r.sharedMaterial = screenMat; continue; }
                r.sharedMaterial = ln.Contains("first") ? firstMat : secondMat;
            }
        }

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, new List<Material> { firstMat, secondMat }, null);
    }

    // ---------- 9. GPT-6 软陶治愈屋 ----------
    static bool BuildGpt6Room()
    {
        const string id = "gpt6";
        var root = new GameObject("Room_" + id);
        var model = InstantiateAndAssign(id, "room", root.transform, null);
        if (model != null)
        {
            float fXz = 1.95f * 1.3f; // 2.535
            model.transform.localScale = Vector3.one * (1.65f * fXz);
            model.transform.localPosition = new Vector3(0.6f * fXz, -0.10f, -0.6f * fXz);
        }

        var oakFloor = CreateColorMat(id, "Gpt6OakFloor", new Color(0.86f, 0.72f, 0.58f), false);
        var floorBox = GameObject.CreatePrimitive(PrimitiveType.Cube);
        floorBox.name = "Gpt6ExtendedFloor";
        floorBox.layer = 8;
        floorBox.transform.SetParent(root.transform, false);
        floorBox.transform.localPosition = new Vector3(0f, -0.11f, 0f);
        floorBox.transform.localScale = new Vector3(17.5f, 0.20f, 17.5f);
        floorBox.GetComponent<Renderer>().sharedMaterial = oakFloor;

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null, null);
    }

    // ---------- 10 & 11. 阳光公寓客厅 / 厨房 ----------
    static bool BuildAptRoom(string id)
    {
        var root = new GameObject("Room_" + id);
        var model = InstantiateAndAssign(id, "room", root.transform, null);
        if (model != null)
        {
            model.transform.localScale = Vector3.one * 1.95f;
            if (id == "apt_living")
            {
                foreach (var r in model.GetComponentsInChildren<Renderer>(true))
                {
                    if (r.gameObject.name == "living_living_root_clay") r.gameObject.SetActive(false);
                }
            }
        }
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null, null);
    }

    static GameObject InstantiateAndAssign(string roomId, string stem, Transform parent, Material overrideMat)
    {
        var prefab = LoadRoomModel(roomId, stem);
        if (prefab == null)
        {
            Debug.LogWarning($"[PurrMewRoomBuilder] Missing model {roomId}/{stem}");
            return null;
        }
        var go = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
        go.name = stem;
        go.transform.SetParent(parent, false);
        if (overrideMat != null)
        {
            foreach (var r in go.GetComponentsInChildren<Renderer>(true))
                r.sharedMaterial = overrideMat;
        }
        return go;
    }
}
