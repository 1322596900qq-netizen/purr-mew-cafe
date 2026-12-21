using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEngine;

// 将全部 11 套 Web 3D 房间 1:1 预装配为 Assets/Resources/Rooms/<roomId>.prefab
// 完整复刻 Web 版各房间适配器：
// - xmas_duplex: 91 GLB + layout 暖光 + 黑材质兜底 + 发光增益
// - christmas:   73 GLB + fixMat() 替换纯黑木/砖/织物贴图为程序化木纹/红砖/奶油织物
// - bruno:       修复 _LightMap + PC/Mac 动态屏幕贴图 + 转椅中心轴
// - at:          修复 _LightMap + 剔除红墙黑相框三角面 + 羽化红墙补丁 + 屏幕贴图
// - sakura:      77 实例 + 灯笼暖光 + 樱花飘落粒子
// - sooah:       1:1 Union-Find 连通块拆散 First/Third/Fourth 网格 + 隐藏 Second/旧墙/水池 + 14.75m 洁净粉紫房壳
// - ivan:        修复 _IvanMode (_DayTex + _NightTex=lightmap) + 4 块留窗洞右墙 + 星空弯月背板 + 紫木板地板与渐变墙
// - anuj:        透明 PBRGlass 玻璃柜 + 清晰 4 张海报 + 3 块动态屏幕
// - gpt6:        隐藏旧小地板/底座 + 原木高度归零 + 扩容橡木拼花地板/洁白底座 + 无缝延伸左右墙与顶线踢脚线
// - apt_living:  剔除左白墙红色画框留出照片墙位
// - apt_kitchen: 1.95x 整洁厨房
public static class PurrMewRoomBuilder
{
    const string RoomsResDir = "Assets/Resources/Rooms";
    const string RoomsSrcDir = "Assets/PurrMew/Rooms";

    [Serializable]
    class SplitLight
    {
        public string name;
        public string type;
        public float[] position_gltf_yup;
        public float energy_W;
        public float[] color;
    }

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
        public SplitLight[] lights_in_blend;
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

    [MenuItem("PurrMew/Build All 13 Room Prefabs")]
    public static int BuildAllRooms()
    {
        Directory.CreateDirectory(RoomsResDir);
        int built = 0;

        built += BuildXmasDuplexRoom() ? 1 : 0;
        built += BuildChristmasRoom() ? 1 : 0;
        built += BuildSakuraRoom() ? 1 : 0;
        built += BuildBrunoRoom() ? 1 : 0;
        built += BuildAtRoom() ? 1 : 0;
        built += BuildSooahRoom() ? 1 : 0;
        built += BuildIvanRoom() ? 1 : 0;
        built += BuildAnujRoom() ? 1 : 0;
        built += BuildGpt6Room() ? 1 : 0;
        built += BuildAptRoom("apt_living") ? 1 : 0;
        built += BuildAptRoom("apt_kitchen") ? 1 : 0;
        built += PurrMewFujiRoomsBuilder.BuildAllFujiRooms();

        AssetDatabase.SaveAssets();
        AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
        Debug.Log($"[PurrMewRoomBuilder] Built {built}/{RoomDefinitions.Catalog.Length} room prefabs into {RoomsResDir}");
        return built;
    }

    // ==================== 通用资产与贴图生成辅助 ====================
    static GameObject LoadRoomModel(string roomId, string stem)
    {
        var go = AssetDatabase.LoadAssetAtPath<GameObject>($"{RoomsSrcDir}/{roomId}/Models/{stem}.glb");
        if (go != null) return go;
        return AssetDatabase.LoadAssetAtPath<GameObject>($"{RoomsSrcDir}/{roomId}/Models/{stem}.glbgz");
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

    static Texture2D SavePngTex(string roomId, string name, Texture2D tex, TextureWrapMode wrap = TextureWrapMode.Repeat)
    {
        string dir = $"{RoomsSrcDir}/{roomId}/Materials";
        Directory.CreateDirectory(dir);
        string path = $"{dir}/{name}.png";
        File.WriteAllBytes(path, tex.EncodeToPNG());
        UnityEngine.Object.DestroyImmediate(tex);
        AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
        var ti = AssetImporter.GetAtPath(path) as TextureImporter;
        if (ti != null)
        {
            ti.textureType = TextureImporterType.Default;
            ti.sRGBTexture = true;
            ti.wrapMode = wrap;
            ti.mipmapEnabled = true;
            ti.maxTextureSize = 512;
            ti.SaveAndReimport();
        }
        return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
    }

    static Mesh SaveMeshAsset(string roomId, string name, Mesh mesh)
    {
        string dir = $"{RoomsSrcDir}/{roomId}/Meshes";
        Directory.CreateDirectory(dir);
        string path = $"{dir}/{name}.asset";
        var existing = AssetDatabase.LoadAssetAtPath<Mesh>(path);
        if (existing != null)
        {
            EditorUtility.CopySerialized(mesh, existing);
            EditorUtility.SetDirty(existing);
            UnityEngine.Object.DestroyImmediate(mesh);
            return existing;
        }
        AssetDatabase.CreateAsset(mesh, path);
        return mesh;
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
        Shader sh = Shader.Find("PurrMew/BakedDayNight") ?? Shader.Find("Unlit/Texture");
        var mat = new Material(sh);
        if (day != null) mat.SetTexture("_DayTex", day);
        if (night != null) mat.SetTexture("_NightTex", night);
        if (lm != null) mat.SetTexture("_LightMap", lm); // 修复：严格匹配 Shader 属性名 _LightMap！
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

    static Material CreatePbrMat(string roomId, string matName, Color col, Texture2D tex = null, float smooth = 0.25f, float metallic = 0f, Vector2? tiling = null)
    {
        Shader sh = Shader.Find("PurrMew/PBRVertexColor") ?? Shader.Find("Unlit/Texture");
        var mat = new Material(sh);
        mat.SetColor("_Color", col);
        if (tex != null) mat.SetTexture("_MainTex", tex);
        if (tiling.HasValue) mat.SetTextureScale("_MainTex", tiling.Value);
        mat.SetFloat("_Glossiness", smooth);
        mat.SetFloat("_Metallic", metallic);
        mat.SetFloat("_UseVertexColor", 0f);
        mat.SetFloat("_Cull", 0f);
        return SaveMat(roomId, matName, mat);
    }

    static Material CreateGlassMat(string roomId, string matName, Color col)
    {
        Shader sh = Shader.Find("PurrMew/PBRGlass") ?? Shader.Find("Sprites/Default");
        var mat = new Material(sh);
        mat.SetColor("_Color", col);
        if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", 0.90f);
        if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", 0.08f);
        if (mat.HasProperty("_Cull")) mat.SetFloat("_Cull", 0f);
        return SaveMat(roomId, matName, mat);
    }

    static Material CreateColorMat(string roomId, string matName, Color col)
    {
        Shader sh = Shader.Find("Unlit/Color");
        var mat = new Material(sh);
        mat.color = col;
        return SaveMat(roomId, matName, mat);
    }

    static Material CreateTexUnlitMat(string roomId, string matName, Texture2D tex, Color tint, Vector2? tiling = null)
    {
        Shader sh = Shader.Find("Unlit/Texture");
        var mat = new Material(sh);
        mat.mainTexture = tex;
        mat.color = tint;
        if (tiling.HasValue) mat.mainTextureScale = tiling.Value;
        return SaveMat(roomId, matName, mat);
    }

    static Texture2D MakeScreenTex(string roomId, string name, Color c1, Color c2, Color panelCol)
    {
        const int W = 256, H = 160;
        var tex = new Texture2D(W, H, TextureFormat.RGBA32, false);
        for (int y = 0; y < H; y++)
        {
            float v = y / (float)(H - 1);
            for (int x = 0; x < W; x++)
            {
                float u = x / (float)(W - 1);
                Color c = Color.Lerp(c1, c2, (u + v) * 0.5f);
                if (x >= 18 && x < W - 18 && y >= 22 && y < H - 22)
                    c = Color.Lerp(c, panelCol, 0.22f);
                // 简洁装饰代码/波形横线
                if (x >= 44 && x < W - 44 && ((y >= 96 && y <= 104) || (y >= 72 && y <= 78 && x < W - 76) || (y >= 52 && y <= 57 && x < W - 96)))
                    c = Color.Lerp(c, Color.white, 0.85f);
                tex.SetPixel(x, y, c);
            }
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Clamp);
    }

    static Texture2D MakeWoodTex(string roomId, string name, Color baseCol, Color darkCol, Color lightCol, int planks = 8)
    {
        const int S = 256;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        int pw = Mathf.Max(8, S / planks);
        for (int y = 0; y < S; y++)
        {
            for (int x = 0; x < S; x++)
            {
                int plank = x / pw;
                bool seam = (x % pw) < 2 || ((y + (plank * 97)) % 128) < 2;
                float n = Mathf.PerlinNoise(x * 0.08f, y * 0.018f);
                Color c = Color.Lerp(baseCol, lightCol, (plank % 2 == 0) ? 0.12f : 0f);
                if (n > 0.66f) c = Color.Lerp(c, darkCol, 0.35f);
                else if (n < 0.32f) c = Color.Lerp(c, lightCol, 0.28f);
                if (seam) c = Color.Lerp(c, darkCol, 0.68f);
                tex.SetPixel(x, y, c);
            }
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Repeat);
    }

    static Texture2D MakeBrickTex(string roomId, string name)
    {
        const int S = 256;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        Color mortar = new Color(0.82f, 0.78f, 0.72f);
        int bh = 22, bw = 48;
        for (int y = 0; y < S; y++)
        {
            int row = y / bh;
            int ry = y % bh;
            int xoff = (row % 2 == 1) ? bw / 2 : 0;
            for (int x = 0; x < S; x++)
            {
                int bx = (x + xoff) % bw;
                int colIdx = (x + xoff) / bw;
                if (ry < 2 || bx < 2) { tex.SetPixel(x, y, mortar); continue; }
                float hash = Mathf.Sin((colIdx * 17 + row * 31) * 1.7f) * 0.5f + 0.5f;
                tex.SetPixel(x, y, new Color(0.46f + hash * 0.16f, 0.17f + hash * 0.08f, 0.14f + hash * 0.06f));
            }
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Repeat);
    }

    static Texture2D MakeCreamTex(string roomId, string name)
    {
        const int S = 128;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float n = (Mathf.PerlinNoise(x * 0.3f, y * 0.3f) - 0.5f) * 0.06f;
                tex.SetPixel(x, y, new Color(0.90f + n, 0.86f + n, 0.78f + n));
            }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Repeat);
    }

    static Texture2D MakeStarSkyTex(string roomId, string name)
    {
        const int S = 256;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        Color top = new Color(0.055f, 0.063f, 0.157f);
        Color mid = new Color(0.122f, 0.114f, 0.282f);
        Color bot = new Color(0.231f, 0.157f, 0.408f);
        for (int y = 0; y < S; y++)
        {
            float v = y / (float)(S - 1);
            Color bg = v > 0.4f ? Color.Lerp(mid, top, (v - 0.4f) / 0.6f) : Color.Lerp(bot, mid, v / 0.4f);
            for (int x = 0; x < S; x++) tex.SetPixel(x, y, bg);
        }
        // 弯月
        Vector2 mc = new Vector2(185, 194), mc2 = new Vector2(192, 199);
        for (int y = 170; y < 220; y++)
            for (int x = 160; x < 215; x++)
            {
                if (Vector2.Distance(new Vector2(x, y), mc) <= 16f && Vector2.Distance(new Vector2(x, y), mc2) > 14f)
                    tex.SetPixel(x, y, new Color(1f, 0.96f, 0.84f));
            }
        // 星光
        for (int i = 0; i < 64; i++)
        {
            int sx = (i * 53 + 17) % 240 + 8;
            int sy = (i * 89 + 41) % 210 + 36;
            float b = 0.55f + (i % 4) * 0.14f;
            tex.SetPixel(sx, sy, new Color(b, b * 0.96f, 1f));
            if (i % 3 == 0 && sx + 1 < S && sy + 1 < S)
            {
                tex.SetPixel(sx + 1, sy, new Color(b * 0.7f, b * 0.7f, 0.9f));
                tex.SetPixel(sx, sy + 1, new Color(b * 0.7f, b * 0.7f, 0.9f));
            }
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Clamp);
    }

    static Texture2D MakeSooahWallTex(string roomId, string name, bool isBackWall)
    {
        const int S = 256;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        // 严格对齐 web/js/sooah_room.js: 柔奶油粉紫墙面 (#eadcf5) + 轻柔墙角 AO + 午后暖阳光晕
        Color baseC = new Color(0.922f, 0.863f, 0.965f);
        Color aoC = new Color(0.58f, 0.45f, 0.72f);
        Color sunC = new Color(1f, 0.95f, 0.90f);
        for (int y = 0; y < S; y++)
        {
            float vy = y / (float)(S - 1);
            for (int x = 0; x < S; x++)
            {
                float vx = x / (float)(S - 1);
                Color c = baseC;
                float cornerDist = isBackWall ? (1f - vx) : vx; // Unity LH mirrored X corner
                float cornerAo = Mathf.Clamp01(1f - cornerDist / 0.44f) * 0.18f;
                float topAo = Mathf.Clamp01((vy - 0.76f) / 0.24f) * 0.16f;
                float botAo = Mathf.Clamp01((0.16f - vy) / 0.16f) * 0.10f;
                c = Color.Lerp(c, aoC, Mathf.Clamp01(cornerAo + topAo + botAo));
                Vector2 sunPos = isBackWall ? new Vector2(0.32f, 0.62f) : new Vector2(0.62f, 0.60f);
                float sunW = Mathf.Clamp01(1f - Vector2.Distance(new Vector2(vx, vy), sunPos) / 0.58f) * 0.34f;
                c = Color.Lerp(c, sunC, sunW);
                tex.SetPixel(x, y, c);
            }
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Clamp);
    }

    static Texture2D MakeSooahDeckTex(string roomId, string name)
    {
        // 严格对齐 web/js/sooah_room.js:createPlankDeckTexture — 6 条温和浅桃杏木地板 (#e6b898)，轻柔缝线不过度加深
        const int S = 256;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        Color baseC = new Color(0.918f, 0.765f, 0.648f);
        Color lightBand = Color.Lerp(baseC, Color.white, 0.08f);
        Color darkBand = Color.Lerp(baseC, new Color(0.68f, 0.48f, 0.38f), 0.08f);
        Color seamC = Color.Lerp(baseC, new Color(0.58f, 0.36f, 0.27f), 0.30f);
        int planks = 6;
        float ph = S / (float)planks;
        for (int y = 0; y < S; y++)
        {
            int pIdx = Mathf.FloorToInt(y / ph);
            float inP = y - pIdx * ph;
            bool seam = inP < 1.8f;
            Color row = seam ? seamC : ((pIdx % 2 == 0) ? lightBand : darkBand);
            for (int x = 0; x < S; x++) tex.SetPixel(x, y, row);
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Repeat);
    }

    static Texture2D MakeIvanWallTex(string roomId, string name)
    {
        // 严格对齐 web/js/rooms_extra.js:createIvanWallTexture — 丝滑渐变柔紫墙 + 中心微光（零白横条！）
        const int S = 256;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        Color topC = new Color(0.486f, 0.427f, 0.600f); // #7c6d99
        Color midC = new Color(0.588f, 0.529f, 0.710f); // #9687b5
        Color botC = new Color(0.416f, 0.357f, 0.533f); // #6a5b88
        Color glowC = new Color(0.922f, 0.871f, 1.0f);
        for (int y = 0; y < S; y++)
        {
            float v = 1f - (y / (float)(S - 1)); // 0=top, 1=bottom
            Color grad = v < 0.55f ? Color.Lerp(topC, midC, v / 0.55f) : Color.Lerp(midC, botC, (v - 0.55f) / 0.45f);
            for (int x = 0; x < S; x++)
            {
                float d = Vector2.Distance(new Vector2(x, y), new Vector2(128f, 128f));
                float g = Mathf.Clamp01(1f - d / 145f) * 0.16f;
                tex.SetPixel(x, y, Color.Lerp(grad, glowC, g));
            }
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Clamp);
    }

    static Texture2D MakeIvanFloorTex(string roomId, string name)
    {
        // 严格对齐 web/js/rooms_extra.js:createIvanWoodFloorTexture — 10 条柔和紫调细纹木板 + 中心柔光 + 墙角 AO
        const int S = 256;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        int planks = 10;
        float pw = S / (float)planks;
        Color grainC = new Color(0.165f, 0.118f, 0.243f);
        Color glowC = new Color(0.855f, 0.776f, 0.961f);
        Color aoC = new Color(0.137f, 0.094f, 0.220f);
        for (int y = 0; y < S; y++)
        {
            for (int x = 0; x < S; x++)
            {
                int i = Mathf.Clamp(Mathf.FloorToInt(x / pw), 0, planks - 1);
                float inX = x - i * pw;
                float shade = (((i * 37) % 15) - 7) / 255f;
                Color c = new Color(102f / 255f + shade, 88f / 255f + shade, 124f / 255f + shade);
                if (inX < 1.2f || inX > pw - 1.0f) c = Color.Lerp(c, grainC, 0.34f);
                else
                {
                    float gWave = Mathf.Sin((inX * 0.9f) + Mathf.Sin(y * 0.03f + i) * 1.4f);
                    if (gWave > 0.85f) c = Color.Lerp(c, grainC, 0.14f);
                }
                int seamY = ((i * 173 + 90) % 210) + 22;
                if (Mathf.Abs(y - seamY) <= 1) c = Color.Lerp(c, grainC, 0.28f);

                float dist = Vector2.Distance(new Vector2(x, y), new Vector2(130f, 120f)) / 180f;
                if (dist < 0.65f) c = Color.Lerp(c, glowC, (1f - dist / 0.65f) * 0.18f);
                else c = Color.Lerp(c, aoC, Mathf.Clamp01((dist - 0.65f) / 0.65f) * 0.26f);
                tex.SetPixel(x, y, c);
            }
        }
        tex.Apply();
        return SavePngTex(roomId, name, tex, TextureWrapMode.Clamp);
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

    // 为家具/台面添加 Layer 9 (FurniturePerch) Collider，支持长按拎猫直接放到沙发/床/桌子/阁楼二层
    static void AddFurniturePerchColliders(GameObject root)
    {
        foreach (var mf in root.GetComponentsInChildren<MeshFilter>(true))
        {
            if (mf.sharedMesh == null || !mf.gameObject.activeSelf) continue;
            if (mf.gameObject.layer == 8) continue;
            if (mf.gameObject.GetComponent<Collider>() != null) continue;
            if (mf.sharedMesh.vertexCount > 25000 || mf.sharedMesh.vertexCount < 3) continue;
            mf.gameObject.layer = 9;
            var mc = mf.gameObject.AddComponent<MeshCollider>();
            mc.sharedMesh = mf.sharedMesh;
        }
    }

    static void SetLayerRecursive(GameObject go, int layer)
    {
        go.layer = layer;
        foreach (Transform c in go.transform) SetLayerRecursive(c.gameObject, layer);
    }

    static Light AddWarmLight(Transform parent, string name, Vector3 localPos, Color col, float range, float baseInt = 0.35f)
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

    static Transform CreateCenterPivotY(GameObject target)
    {
        if (target == null || target.transform.parent == null) return null;
        var rends = target.GetComponentsInChildren<Renderer>(true);
        if (rends.Length == 0) return target.transform;
        Bounds b = rends[0].bounds;
        for (int i = 1; i < rends.Length; i++) b.Encapsulate(rends[i].bounds);
        var parent = target.transform.parent;
        var pivot = new GameObject(target.name + "_Pivot");
        pivot.transform.SetParent(parent, false);
        pivot.transform.position = b.center;
        target.transform.SetParent(pivot.transform, true);
        return pivot.transform;
    }

    static bool SaveRoomPrefab(string roomId, GameObject root, List<Light> warmLights, Transform swayPivot = null)
    {
        AddFurniturePerchColliders(root);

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

    // ==================== 1. xmas_duplex ====================
    static bool BuildXmasDuplexRoom()
    {
        const string id = "xmas_duplex";
        string layoutPath = $"{RoomsSrcDir}/{id}/layout.json";
        if (!File.Exists(layoutPath)) return false;
        var layout = JsonUtility.FromJson<SplitLayout>(File.ReadAllText(layoutPath));
        var root = new GameObject("Room_" + id);
        var floorSet = new HashSet<string> { "Struct_Floor", "Struct_Base", "Struct_Loft" };
        var warmLights = new List<Light>();

        var brownFallback = CreatePbrMat(id, "BrownFallback", new Color(0.42f, 0.29f, 0.20f), null, 0.28f);

        int placed = 0;
        if (layout != null && layout.instances != null)
        {
            foreach (var inst in layout.instances)
            {
                var prefab = LoadRoomModel(id, inst.asset);
                if (prefab == null) continue;
                var node = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
                node.name = string.IsNullOrEmpty(inst.id) ? inst.asset : inst.id;
                node.transform.SetParent(root.transform, false);
                float px = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[0] : 0f;
                float py = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[1] : 0f;
                float pz = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[2] : 0f;
                node.transform.localPosition = new Vector3(-px, py, pz);
                node.transform.localRotation = Quaternion.Euler(0f, -inst.rotation_y_deg, 0f);
                node.transform.localScale = Vector3.one * (inst.scale > 0.0001f ? inst.scale : 1f);

                // 防纯黑材质（对齐 xmas_duplex_room.js prepareMaterials）
                foreach (var r in node.GetComponentsInChildren<Renderer>(true))
                {
                    var mats = r.sharedMaterials;
                    bool changed = false;
                    for (int mi = 0; mi < mats.Length; mi++)
                    {
                        var m = mats[mi];
                        if (m != null && m.HasProperty("_Color") && m.GetColor("_Color").maxColorComponent < 0.02f &&
                            (!m.HasProperty("_EmissionColor") || m.GetColor("_EmissionColor").maxColorComponent < 0.02f))
                        {
                            mats[mi] = brownFallback;
                            changed = true;
                        }
                    }
                    if (changed) r.sharedMaterials = mats;
                }

                if (floorSet.Contains(inst.asset)) AddFloorMeshColliders(node);
                placed++;
            }
        }

        // 从 layout.lights_in_blend 提取精简暖光点光源
        if (layout != null && layout.lights_in_blend != null)
        {
            int added = 0;
            foreach (var L in layout.lights_in_blend)
            {
                if (added >= 6) break;
                string ln = L.name ?? "";
                if (!ln.Contains("Tree") && !ln.Contains("RoomFill") && !ln.Contains("Lantern") && !ln.Contains("Sconce") && !ln.Contains("Candle"))
                    continue;
                if (L.position_gltf_yup == null || L.position_gltf_yup.Length < 3) continue;
                Color col = (L.color != null && L.color.Length >= 3) ? new Color(L.color[0], L.color[1], L.color[2]) : new Color(1f, 0.78f, 0.45f);
                float inten = Mathf.Clamp((L.energy_W > 0 ? L.energy_W : 60f) / 140f, 0.35f, 1.4f);
                warmLights.Add(AddWarmLight(root.transform, "Warm_" + ln,
                    new Vector3(-L.position_gltf_yup[0], L.position_gltf_yup[1], L.position_gltf_yup[2]), col, 12f, inten));
                added++;
            }
        }
        if (warmLights.Count == 0)
        {
            warmLights.Add(AddWarmLight(root.transform, "WarmCenter", new Vector3(0, 3.8f, 0), new Color(1f, 0.80f, 0.50f), 14f, 0.65f));
        }

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        Debug.Log($"[PurrMewRoomBuilder] xmas_duplex: placed {placed} instances, {warmLights.Count} lights");
        return SaveRoomPrefab(id, root, warmLights);
    }

    // ==================== 2. christmas（修复纯黑木地板/楼梯/床/栏杆！） ====================
    static bool BuildChristmasRoom()
    {
        const string id = "christmas";
        string layoutPath = $"{RoomsSrcDir}/{id}/layout.json";
        if (!File.Exists(layoutPath)) return false;
        var layout = JsonUtility.FromJson<SplitLayout>(File.ReadAllText(layoutPath));
        var root = new GameObject("Room_" + id);
        var floorSet = new HashSet<string> { "Floor", "Platform_Base", "Loft_Deck" };
        var warmLights = new List<Light>();

        // 1:1 复刻 christmas_loft_room.js fixMat()：生成程序化木纹/红砖/奶油织物材质替换掉原 GLB 的纯黑 PNG！
        var texWoodLight = MakeWoodTex(id, "xmas_wood_light", new Color(0.824f, 0.667f, 0.451f), new Color(0.667f, 0.490f, 0.294f), new Color(0.922f, 0.804f, 0.608f), 6);
        var texWoodHoney = MakeWoodTex(id, "xmas_wood_honey", new Color(0.769f, 0.588f, 0.361f), new Color(0.588f, 0.412f, 0.227f), new Color(0.863f, 0.725f, 0.510f), 6);
        var texWoodDark  = MakeWoodTex(id, "xmas_wood_dark",  new Color(0.361f, 0.227f, 0.133f), new Color(0.227f, 0.133f, 0.078f), new Color(0.471f, 0.314f, 0.196f), 6);
        var texBrick     = MakeBrickTex(id, "xmas_brick");
        var texCream     = MakeCreamTex(id, "xmas_cream");

        var matWoodLight = CreatePbrMat(id, "Mat_WoodLight", Color.white, texWoodLight, 0.28f, 0f, new Vector2(2f, 2f));
        var matWoodHoney = CreatePbrMat(id, "Mat_WoodHoney", Color.white, texWoodHoney, 0.28f, 0f, new Vector2(2f, 2f));
        var matWoodDark  = CreatePbrMat(id, "Mat_WoodDark",  Color.white, texWoodDark,  0.26f, 0f, new Vector2(2f, 2f));
        var matBrick     = CreatePbrMat(id, "Mat_Brick",     Color.white, texBrick,     0.18f, 0f, new Vector2(2f, 2f));
        var matCream     = CreatePbrMat(id, "Mat_Cream",     Color.white, texCream,     0.15f);
        var matPlaid     = CreatePbrMat(id, "Mat_Plaid",     new Color(0.25f, 0.45f, 0.28f), texCream, 0.15f);

        int placed = 0;
        if (layout != null && layout.instances != null)
        {
            foreach (var inst in layout.instances)
            {
                var prefab = LoadRoomModel(id, inst.asset);
                if (prefab == null) continue;
                var node = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
                node.name = string.IsNullOrEmpty(inst.id) ? inst.asset : inst.id;
                node.transform.SetParent(root.transform, false);
                float px = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[0] : 0f;
                float py = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[1] : 0f;
                float pz = inst.position_gltf_yup != null && inst.position_gltf_yup.Length >= 3 ? inst.position_gltf_yup[2] : 0f;
                node.transform.localPosition = new Vector3(-px, py, pz);
                node.transform.localRotation = Quaternion.Euler(0f, -inst.rotation_y_deg, 0f);
                node.transform.localScale = Vector3.one * (inst.scale > 0.0001f ? inst.scale : 1f);

                // 替换所有纯黑木/砖/织物材质（与 christmas_loft_room.js fixMat 100% 一致）
                foreach (var r in node.GetComponentsInChildren<Renderer>(true))
                {
                    var mats = r.sharedMaterials;
                    bool swapped = false;
                    for (int mi = 0; mi < mats.Length; mi++)
                    {
                        var m = mats[mi];
                        if (m == null) continue;
                        string n = (m.name ?? "").ToLowerInvariant();
                        bool hasMap = m.HasProperty("_MainTex") && m.GetTexture("_MainTex") != null;
                        bool isBlackColor = m.HasProperty("_Color") && m.GetColor("_Color").maxColorComponent < 0.04f;
                        bool nameHit = n.Contains("wood") || n.Contains("plank") || n.Contains("floor") ||
                                       n.Contains("brick") || n.Contains("knit") || n.Contains("plaid") ||
                                       n.Contains("sculta") || n.Contains("candy") || n.Contains("stair") || n.Contains("rail");
                        if ((hasMap && nameHit) || (isBlackColor && nameHit))
                        {
                            if (n.Contains("brick")) mats[mi] = matBrick;
                            else if (n.Contains("knit") || n.Contains("cream")) mats[mi] = matCream;
                            else if (n.Contains("plaid")) mats[mi] = matPlaid;
                            else if (n.Contains("dark")) mats[mi] = matWoodDark;
                            else if (n.Contains("light") || n.Contains("plank") || n.Contains("floor") || n.Contains("stair") || n.Contains("rail")) mats[mi] = matWoodLight;
                            else mats[mi] = matWoodHoney;
                            swapped = true;
                        }
                    }
                    if (swapped) r.sharedMaterials = mats;
                }

                if (floorSet.Contains(inst.asset)) AddFloorMeshColliders(node);
                placed++;
            }
        }

        warmLights.Add(AddWarmLight(root.transform, "FireGlow", new Vector3(1.5f, 1.3f, -2.0f), new Color(1f, 0.65f, 0.30f), 11f, 0.75f));
        warmLights.Add(AddWarmLight(root.transform, "LoftGlow", new Vector3(-0.5f, 4.2f, -1.2f), new Color(1f, 0.84f, 0.56f), 12f, 0.55f));
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        Debug.Log($"[PurrMewRoomBuilder] christmas: placed {placed} instances with wood/brick/cream fix");
        return SaveRoomPrefab(id, root, warmLights);
    }

    // ==================== 3. sakura ====================
    static bool BuildSakuraRoom()
    {
        const string layoutPath = "Assets/PurrMew/Sakura/sakura_layout.json";
        const string modelsDir = "Assets/PurrMew/Sakura/Models";
        if (!File.Exists(layoutPath)) return false;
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
                node.transform.localScale = Vector3.one * (inst.scale > 0.0001f ? inst.scale : 1f);

                if (inst.asset == "base_ground" || inst.asset == "paving") AddFloorMeshColliders(node);
                if (inst.asset == "lantern_wall" || inst.asset == "lantern_gate")
                    warmLights.Add(AddWarmLight(node.transform, "LanternGlow", new Vector3(0, 0.28f, 0), new Color(1f, 0.80f, 0.48f), 6.5f, 0.20f));
                placed++;
            }
        }

        CreateSakuraPetals(root.transform);
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get("sakura").bounds);
        Debug.Log($"[PurrMewRoomBuilder] sakura: placed {placed} instances");
        return SaveRoomPrefab("sakura", root, warmLights);
    }

    static void CreateSakuraPetals(Transform parent)
    {
        var go = new GameObject("SakuraPetalsFX");
        go.transform.SetParent(parent, false);
        go.transform.localPosition = new Vector3(1.8f, 5.2f, -3.5f);
        var ps = go.AddComponent<ParticleSystem>();
        var main = ps.main;
        main.duration = 10f; main.loop = true;
        main.startLifetime = new ParticleSystem.MinMaxCurve(6.5f, 11.0f);
        main.startSpeed = new ParticleSystem.MinMaxCurve(0.25f, 0.65f);
        main.startSize = new ParticleSystem.MinMaxCurve(0.06f, 0.13f);
        main.startColor = new ParticleSystem.MinMaxGradient(new Color(1f, 0.78f, 0.85f, 0.92f), new Color(1f, 0.90f, 0.94f, 0.88f));
        main.gravityModifier = 0.045f; main.maxParticles = 120;
        var em = ps.emission; em.rateOverTime = 12f;
        var shape = ps.shape; shape.shapeType = ParticleSystemShapeType.Box; shape.scale = new Vector3(9f, 1.5f, 8.5f);
        var rend = go.GetComponent<ParticleSystemRenderer>();
        var pMat = AssetDatabase.LoadAssetAtPath<Material>("Assets/PurrMew/Sakura/SakuraPetalMat.mat");
        if (pMat == null)
        {
            pMat = new Material(Shader.Find("Sprites/Default"));
            pMat.color = new Color(1f, 0.82f, 0.88f, 0.92f);
            AssetDatabase.CreateAsset(pMat, "Assets/PurrMew/Sakura/SakuraPetalMat.mat");
        }
        rend.sharedMaterial = pMat;
    }

    // ==================== 4. bruno（修复 _LightMap + PC/Mac 屏幕 + 居中转椅） ====================
    static bool BuildBrunoRoom()
    {
        const string id = "bruno";
        var root = new GameObject("Room_" + id);
        var inner = new GameObject("InnerScaled");
        inner.transform.SetParent(root.transform, false);
        inner.transform.localScale = Vector3.one * 3.12f;

        var bakedMat = CreateBakedMat(id, "BrunoBaked",
            LoadRoomTex(id, "day"), LoadRoomTex(id, "night"), LoadRoomTex(id, "lightMap"),
            new Color(1f, 0.067f, 0.369f), 1.45f,
            new Color(1f, 0.404f, 0f), 1.25f,
            new Color(0f, 0.51f, 1f), 1.35f);

        var elgatoMat = CreateColorMat(id, "Elgato", Color.white);
        var ledMat = CreateColorMat(id, "Leds", new Color(0.10f, 0.42f, 1f));
        var loupeMat = CreateColorMat(id, "Loupe", new Color(1f, 0.33f, 0.67f));
        var pcTex = MakeScreenTex(id, "bruno_pc_screen", new Color(0.169f, 0.063f, 0.333f), new Color(1f, 0.067f, 0.369f), new Color(1f, 0.6f, 0.8f));
        var macTex = MakeScreenTex(id, "bruno_mac_screen", new Color(0.059f, 0.125f, 0.153f), new Color(0.173f, 0.325f, 0.392f), new Color(0.6f, 0.9f, 1f));
        var pcMat = CreateTexUnlitMat(id, "PcScreen", pcTex, Color.white);
        var macMat = CreateTexUnlitMat(id, "MacScreen", macTex, Color.white);

        InstantiateAndAssign(id, "room", inner.transform, bakedMat);
        var chair = InstantiateAndAssign(id, "chair", inner.transform, bakedMat);
        InstantiateAndAssign(id, "elgato", inner.transform, elgatoMat);
        InstantiateAndAssign(id, "leds", inner.transform, ledMat);
        InstantiateAndAssign(id, "loupedeck", inner.transform, loupeMat);
        InstantiateAndAssign(id, "pcscreen", inner.transform, pcMat);
        InstantiateAndAssign(id, "macscreen", inner.transform, macMat);

        var chairPivot = CreateCenterPivotY(chair);
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null, chairPivot);
    }

    // ==================== 5. at（修复 _LightMap + 剔除红墙黑框 + 红墙补丁） ====================
    static bool BuildAtRoom()
    {
        const string id = "at";
        var root = new GameObject("Room_" + id);
        var outer = new GameObject("OuterScaled");
        outer.transform.SetParent(root.transform, false);
        outer.transform.localScale = Vector3.one * 3.12f;

        var holder = new GameObject("Holder");
        holder.transform.SetParent(outer.transform, false);
        holder.transform.localRotation = Quaternion.Euler(0f, 90f, 0f);
        holder.transform.localPosition = new Vector3(0f, -0.148f, 0f);

        var roomMat = CreateBakedMat(id, "AtBaked",
            LoadRoomTex(id, "day"), LoadRoomTex(id, "night"), LoadRoomTex(id, "lightMap"),
            new Color(1f, 0.467f, 0.20f), 1.0f,
            new Color(1f, 0.867f, 0.40f), 0.9f,
            new Color(0.533f, 0.40f, 1f), 1.0f);
        var winMat = CreateColorMat(id, "Window", new Color(1f, 0.953f, 0.80f));
        var orbMat = CreateColorMat(id, "Orb", Color.white);
        var tvTex = MakeScreenTex(id, "at_tv_screen", new Color(0.102f, 0.102f, 0.180f), new Color(0.914f, 0.271f, 0.376f), new Color(1f, 0.8f, 0.8f));
        var tvMat = CreateTexUnlitMat(id, "Tv", tvTex, Color.white);

        var hideSet = new HashSet<string> { "frame", "dispItem", "rope", "home", "desktop", "music", "smartphone", "tv" };
        var roomGo = InstantiateAndAssign(id, "room", holder.transform, null);
        Bounds? dispWorldBounds = null;

        if (roomGo != null)
        {
            foreach (var r in roomGo.GetComponentsInChildren<Renderer>(true))
            {
                string n = r.gameObject.name;
                if (hideSet.Contains(n))
                {
                    if (n == "dispItem") dispWorldBounds = r.bounds;
                    r.gameObject.SetActive(false);
                    continue;
                }
                if (n == "window") r.sharedMaterial = winMat;
                else if (n == "Sphere") r.sharedMaterial = orbMat;
                else if (n == "tvdisplay" || n == "monitor" || n == "laptop" || n == "smartphoneDisp") r.sharedMaterial = tvMat;
                else r.sharedMaterial = roomMat;
            }

            // 1:1 剔除 roomFurniture 中粘在红墙上的黑色照片画框板，并用红墙补丁平滑遮盖烘焙暗影
            if (dispWorldBounds.HasValue)
            {
                var db = dispWorldBounds.Value;
                float xMin = db.min.x - 0.55f * 3.12f, xMax = db.max.x + 0.55f * 3.12f;
                float yMin = db.min.y - 0.45f * 3.12f, yMax = db.max.y + 0.45f * 3.12f;
                float zMin = db.min.z - 0.04f * 3.12f, zMax = db.max.z + 0.35f * 3.12f;
                foreach (var mf in roomGo.GetComponentsInChildren<MeshFilter>(true))
                {
                    if (mf.gameObject.name != "roomFurniture" || mf.sharedMesh == null) continue;
                    var stripped = StripTrianglesInWorldBox(mf.sharedMesh, mf.transform.localToWorldMatrix, xMin, xMax, yMin, yMax, zMin, zMax);
                    mf.sharedMesh = SaveMeshAsset(id, "at_roomFurniture_clean", stripped);
                }

                // 干净红墙补丁贴片（紧贴红墙内面，照片墙正好挂在它上面）
                var patchMat = CreateColorMat(id, "AtRedWallPatch", new Color(0.616f, 0.133f, 0.231f)); // #9d223b
                var patch = GameObject.CreatePrimitive(PrimitiveType.Quad);
                patch.name = "AtRedWallPatch";
                patch.transform.SetParent(root.transform, false);
                patch.transform.position = new Vector3(db.center.x, db.center.y, db.min.z + 0.05f);
                patch.transform.rotation = Quaternion.Euler(0f, 180f, 0f);
                patch.transform.localScale = new Vector3(db.size.x + 4.8f, db.size.y + 3.6f, 1f);
                UnityEngine.Object.DestroyImmediate(patch.GetComponent<Collider>());
                patch.GetComponent<Renderer>().sharedMaterial = patchMat;
            }
        }

        var chair = InstantiateAndAssign(id, "chair", holder.transform, roomMat);
        var chairPivot = CreateCenterPivotY(chair);
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null, chairPivot);
    }

    // ==================== 6. sooah（1:1 Union-Find 拆散家具 + 14.75m 洁净粉紫房壳！） ====================
    static bool BuildSooahRoom()
    {
        const string id = "sooah";
        var root = new GameObject("Room_" + id);

        // 1) 新建干净通透的 14.75 × 14.75 粉紫房壳（严格按 sooah_room.js:165-214 并转换 X -> -X）
        var deckDayTex = MakeSooahDeckTex(id, "sooah_deck_day");
        var corniceTex = MakeWoodTex(id, "sooah_cornice", new Color(0.863f, 0.635f, 0.510f), new Color(0.65f, 0.40f, 0.30f), new Color(0.94f, 0.76f, 0.64f), 4);
        var leftWallTex = MakeSooahWallTex(id, "sooah_wall_left", false);
        var backWallTex = MakeSooahWallTex(id, "sooah_wall_back", true);

        var deckMat = CreatePbrMat(id, "SooahDeck", Color.white, deckDayTex, 0.22f, 0f, new Vector2(4f, 4f));
        var leftWallMat = CreatePbrMat(id, "SooahLeftWall", Color.white, leftWallTex, 0.12f);
        var backWallMat = CreatePbrMat(id, "SooahBackWall", Color.white, backWallTex, 0.12f);
        var trimMat = CreatePbrMat(id, "SooahTrim", new Color(0.957f, 0.894f, 0.847f), corniceTex, 0.32f);
        var plinthMat = CreatePbrMat(id, "SooahPlinth", new Color(0.910f, 0.851f, 0.937f), null, 0.14f);
        var winSkyMat = CreateColorMat(id, "SooahWinSky", new Color(0.525f, 0.584f, 0.788f));

        var shell = new GameObject("SooahCleanShell");
        shell.transform.SetParent(root.transform, false);

        // 主地板 (Web center (0.10, -0.15, -0.15) -> Unity (-0.10, -0.15, -0.15))
        var mainFloor = CreateBox(shell.transform, "MainFloor", new Vector3(-0.10f, -0.15f, -0.15f), new Vector3(14.75f, 0.30f, 14.75f), deckMat);
        mainFloor.layer = 8;
        CreateBox(shell.transform, "BasePlinth", new Vector3(-0.05f, -0.68f, -0.20f), new Vector3(15.85f, 0.78f, 15.85f), plinthMat);

        // 左墙 (Web X = -7.28 -> Unity X = +7.28)
        const float WALL_H = 7.65f, WALL_T = 0.56f;
        CreateBox(shell.transform, "LeftWall", new Vector3(7.28f, WALL_H * 0.5f - 0.16f, -0.18f), new Vector3(WALL_T, WALL_H, 15.30f), leftWallMat);
        CreateBox(shell.transform, "LeftCornice", new Vector3(7.28f, WALL_H + 0.08f, -0.18f), new Vector3(0.92f, 0.72f, 15.70f), trimMat);
        CreateBox(shell.transform, "LeftBaseboard", new Vector3(6.96f, 0.18f, -0.15f), new Vector3(0.10f, 0.36f, 14.65f), plinthMat);

        // 后墙 (Web Z = -7.58 -> Unity Z = -7.58, center X = -0.12)
        CreateBox(shell.transform, "BackWall", new Vector3(-0.12f, WALL_H * 0.5f - 0.16f, -7.58f), new Vector3(15.30f, WALL_H, WALL_T), backWallMat);
        CreateBox(shell.transform, "BackCornice", new Vector3(-0.12f, WALL_H + 0.08f, -7.58f), new Vector3(15.70f, 0.72f, 0.92f), trimMat);
        CreateBox(shell.transform, "BackBaseboard", new Vector3(-0.10f, 0.18f, -7.26f), new Vector3(14.65f, 0.36f, 0.10f), plinthMat);

        // 窗户背后天空衬板 (Web (3.07, 4.35, -7.292) -> Unity (-3.07, 4.35, -7.292))
        var winBack = GameObject.CreatePrimitive(PrimitiveType.Quad);
        winBack.name = "WinSkyBacking";
        winBack.transform.SetParent(shell.transform, false);
        winBack.transform.localPosition = new Vector3(-3.07f, 4.35f, -7.292f);
        winBack.transform.localRotation = Quaternion.Euler(0f, 180f, 0f);
        winBack.transform.localScale = new Vector3(2.48f, 2.96f, 1f);
        UnityEngine.Object.DestroyImmediate(winBack.GetComponent<Collider>());
        winBack.GetComponent<Renderer>().sharedMaterial = winSkyMat;

        // 2) 加载原版 Sooah GLB，隐藏 Second/海草/石块，并按 Union-Find 拆散 First/Third/Fourth 移开家具簇
        var mFirst  = CreateBakedMat(id, "SooahFirst",  LoadRoomTex(id, "first_day"),  LoadRoomTex(id, "first_night"));
        var mSecond = CreateBakedMat(id, "SooahSecond", LoadRoomTex(id, "second_day"), LoadRoomTex(id, "second_night"));
        var mThird  = CreateBakedMat(id, "SooahThird",  LoadRoomTex(id, "third_day"),  LoadRoomTex(id, "third_night"));
        var mFourth = CreateBakedMat(id, "SooahFourth", LoadRoomTex(id, "fourth_day"), LoadRoomTex(id, "fourth_night"));
        var screenTex = MakeScreenTex(id, "sooah_screen", new Color(0.78f, 0.549f, 1f), new Color(1f, 0.667f, 0.847f), Color.white);
        var screenMat = CreateTexUnlitMat(id, "SooahScreen", screenTex, Color.white);
        var waterMat = CreateGlassMat(id, "SooahWater", new Color(0.333f, 0.545f, 0.784f, 0.42f));
        var glassMat = CreateGlassMat(id, "SooahGlass", new Color(1f, 1f, 1f, 0.22f));
        var whiteMat = CreateColorMat(id, "SooahBubble", Color.white);

        // 5 组移位向量（严格按 sooah_room.js:148-153，X 取负转入 Unity LH）
        Vector3 SHIFT_LEFT  = new Vector3( 3.60f, 0f,  0.30f);
        Vector3 SHIFT_FISH  = new Vector3( 1.10f, 0f,  3.00f);
        Vector3 SHIFT_PIANO = new Vector3(-2.10f, 0f, -2.80f);
        Vector3 SHIFT_RUG   = new Vector3(-0.50f, 0f,  2.90f);
        Vector3 SHIFT_SIGN  = new Vector3( 3.31f, 0f,  1.60f);

        Transform chairPivot = null;
        var roomGo = InstantiateAndAssign(id, "room", root.transform, null);
        if (roomGo != null)
        {
            roomGo.transform.localPosition = new Vector3(0f, -0.526f, 0f);
            roomGo.transform.localScale = Vector3.one;

            var rends = roomGo.GetComponentsInChildren<Renderer>(true);
            GameObject chairTopObj = null;

            foreach (var r in rends)
            {
                string n = r.gameObject.name;
                if (n == "Second" || n.Contains("Seaweed") || n.Contains("Rock") || n.Contains("Stone"))
                {
                    r.gameObject.SetActive(false);
                    continue;
                }

                // 材质分配
                if (n.Contains("Water")) r.sharedMaterial = waterMat;
                else if (n.Contains("Glass")) r.sharedMaterial = glassMat;
                else if (n.Contains("Bubble")) r.sharedMaterial = whiteMat;
                else if (n.Contains("Screen")) r.sharedMaterial = screenMat;
                else if (n.Contains("Fourth")) r.sharedMaterial = mFourth;
                else if (n.Contains("Third")) r.sharedMaterial = mThird;
                else if (n.Contains("Second")) r.sharedMaterial = mSecond;
                else r.sharedMaterial = mFirst;

                // Union-Find 拆散合并大网格（First / Third / Fourth）
                if (n == "First" || n == "Third" || n == "Fourth")
                {
                    var mf = r.GetComponent<MeshFilter>();
                    if (mf != null && mf.sharedMesh != null)
                    {
                        var split = SplitSooahCombinedMesh(mf.sharedMesh, mf.transform.localToWorldMatrix, n,
                            SHIFT_LEFT, SHIFT_FISH, SHIFT_PIANO, SHIFT_RUG);
                        mf.sharedMesh = SaveMeshAsset(id, "sooah_split_" + n, split);
                    }
                }
                else if (n.Contains("Hanging_Plank") || n.Contains("About_Button") || n.Contains("Contact_Button") || n.Contains("My_Work_Button"))
                {
                    r.transform.position += SHIFT_SIGN;
                }
                else if (n.Contains("Fish_") || n.Contains("Bubble"))
                {
                    r.transform.position += SHIFT_FISH;
                }
                else
                {
                    // 用世界包围盒中心判定左右簇（注意 Web wc.x = -Unity wc.x！）
                    Vector3 wc = r.bounds.center;
                    float webX = -wc.x;
                    float webZ = wc.z;
                    bool isDeskKb = n.Contains("Keyboard") || (n.Contains("Key") && webX < -0.5f);
                    bool isBack = !isDeskKb && (
                        n.Contains("Kirby") || n.Contains("Piano") || n.Contains("Microphone") ||
                        n.Contains("Name_Letter") || n.Contains("Curtain") || n.Contains("Blind") ||
                        (webX > -0.75f && webZ < -2.65f && !n.Contains("Chair"))
                    );
                    r.transform.position += isBack ? SHIFT_PIANO : SHIFT_LEFT;
                }

                if (n.Contains("Chair_Top")) chairTopObj = r.gameObject;
            }

            if (chairTopObj != null) chairPivot = CreateCenterPivotY(chairTopObj);
        }

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null, chairPivot);
    }

    static Mesh SplitSooahCombinedMesh(Mesh src, Matrix4x4 l2w, string meshName,
        Vector3 shiftLeft, Vector3 shiftFish, Vector3 shiftPiano, Vector3 shiftRug)
    {
        var verts = src.vertices;
        int vCount = verts.Length;
        var wPos = new Vector3[vCount];
        var keyMap = new Dictionary<long, int>(vCount);
        var vToNode = new int[vCount];
        int nodeCount = 0;

        for (int i = 0; i < vCount; i++)
        {
            var v = verts[i];
            int qx = Mathf.RoundToInt(v.x * 100f);
            int qy = Mathf.RoundToInt(v.y * 100f);
            int qz = Mathf.RoundToInt(v.z * 100f);
            long key = ((long)(qx + 500000) << 40) | ((long)(qy + 500000) << 20) | (long)(qz + 500000);
            if (!keyMap.TryGetValue(key, out int nid))
            {
                nid = nodeCount++;
                keyMap[key] = nid;
            }
            vToNode[i] = nid;
            wPos[i] = l2w.MultiplyPoint3x4(v);
        }

        var parent = new int[nodeCount];
        for (int i = 0; i < nodeCount; i++) parent[i] = i;
        int Find(int x)
        {
            while (parent[x] != x) { parent[x] = parent[parent[x]]; x = parent[x]; }
            return x;
        }
        void Union(int a, int b)
        {
            int ra = Find(a), rb = Find(b);
            if (ra != rb) parent[rb] = ra;
        }

        var tris = src.triangles;
        for (int t = 0; t + 2 < tris.Length; t += 3)
        {
            int a = vToNode[tris[t]], b = vToNode[tris[t + 1]], c = vToNode[tris[t + 2]];
            Union(a, b); Union(a, c);
        }

        // 计算每个连通块在 Web 世界系下的包围盒 (webX = -unityX)
        var compBox = new Dictionary<int, Bounds>();
        var vRoot = new int[vCount];
        for (int i = 0; i < vCount; i++)
        {
            int r = Find(vToNode[i]);
            vRoot[i] = r;
            var wp = new Vector3(-wPos[i].x, wPos[i].y, wPos[i].z); // 转回 Web 坐标系对齐判定阈值
            if (!compBox.TryGetValue(r, out Bounds bb))
                compBox[r] = new Bounds(wp, Vector3.zero);
            else { bb.Encapsulate(wp); compBox[r] = bb; }
        }

        Matrix4x4 w2l = l2w.inverse;
        Vector3 WorldDeltaToLocal(Vector3 wd) => w2l.MultiplyVector(wd);

        Vector3 locLeft = WorldDeltaToLocal(shiftLeft);
        Vector3 locFish = WorldDeltaToLocal(shiftFish);
        Vector3 locPiano = WorldDeltaToLocal(shiftPiano);
        Vector3 locRug = WorldDeltaToLocal(shiftRug);

        bool isFirst = meshName == "First";
        bool isThird = meshName == "Third";
        var compAction = new Dictionary<int, Vector3?>();

        foreach (var kv in compBox)
        {
            int r = kv.Key;
            Bounds b = kv.Value;
            float sx = b.size.x, sz = b.size.z;
            float cx = b.center.x, cy = b.center.y, cz = b.center.z;

            // 隐藏狭小原版建筑壳与旧水池圆盘（完全对齐 sooah_room.js:320-339）
            if (isFirst && sx > 5.2f && sz > 5.2f) { compAction[r] = null; continue; }
            if (isFirst && b.max.y < 0.12f && b.min.y > -0.45f && (sx > 0.8f || sz > 0.8f)) { compAction[r] = null; continue; }
            if (isThird && sx > 8.0f && sz > 8.0f) { compAction[r] = null; continue; }

            if (isThird && cy < 0.85f && cz > -1.50f && cx > 0.20f) { compAction[r] = locRug; continue; }
            if (cx > -1.45f && cx < 0.05f && cz > 0.45f && cz < 1.95f && cy < 2.20f) { compAction[r] = locFish; continue; }
            if (isThird || (isFirst && cx > -0.55f && cz < -3.0f)) { compAction[r] = locPiano; continue; }
            compAction[r] = locLeft;
        }

        var newVerts = (Vector3[])verts.Clone();
        for (int i = 0; i < vCount; i++)
        {
            if (compAction.TryGetValue(vRoot[i], out Vector3? d) && d.HasValue)
                newVerts[i] += d.Value;
        }

        var keptTris = new List<int>(tris.Length);
        for (int t = 0; t + 2 < tris.Length; t += 3)
        {
            if (compAction.TryGetValue(vRoot[tris[t]], out Vector3? d) && d.HasValue)
            {
                keptTris.Add(tris[t]); keptTris.Add(tris[t + 1]); keptTris.Add(tris[t + 2]);
            }
        }

        var outMesh = UnityEngine.Object.Instantiate(src);
        outMesh.name = "sooah_split_" + meshName;
        outMesh.vertices = newVerts;
        outMesh.SetTriangles(keptTris, 0);
        outMesh.RecalculateBounds();
        return outMesh;
    }

    // ==================== 7. ivan（修复 _NightTex=lightmap + 4 块留窗洞右墙 + 星空窗） ====================
    static bool BuildIvanRoom()
    {
        const string id = "ivan";
        var root = new GameObject("Room_" + id);
        var inner = new GameObject("InnerScaled");
        inner.transform.SetParent(root.transform, false);
        const float S = 3.2f;
        const float FLOOR_Y = 0.123f;
        const float HALF = 2.25f;
        const float WALL_H = 2.625f;
        const float THICK = 0.14f;
        inner.transform.localScale = Vector3.one * S;
        inner.transform.localPosition = new Vector3(0f, -FLOOR_Y * S, 0f);

        // 程序化紫调木板地板 + 丝滑渐变紫墙（严禁用 MakeScreenTex，彻底消除白横条！）+ 弯月星空窗
        var floorTex = MakeIvanFloorTex(id, "ivan_floor_wood");
        var wallTex = MakeIvanWallTex(id, "ivan_wall_grad");
        var skyTex = MakeStarSkyTex(id, "ivan_night_sky");

        var shellFloorMat = CreateTexUnlitMat(id, "ShellFloor", floorTex, Color.white);
        var shellWallMat = CreateTexUnlitMat(id, "ShellWall", wallTex, Color.white);
        var trimMat = CreateColorMat(id, "ShellTrim", new Color(0.294f, 0.227f, 0.400f));
        var skyMat = CreateTexUnlitMat(id, "IvanStarSky", skyTex, Color.white);

        var floorGo = CreateBox(inner.transform, "IvanFloor", new Vector3(-THICK * 0.5f, (FLOOR_Y - 0.04f) * 0.5f, -THICK * 0.5f),
            new Vector3(HALF * 2f + THICK, FLOOR_Y + 0.04f, HALF * 2f + THICK), shellFloorMat);
        floorGo.layer = 8;

        // 背墙 (z = -HALF)
        CreateBox(inner.transform, "IvanBackWall", new Vector3(-THICK * 0.5f, WALL_H * 0.5f, -HALF - THICK * 0.5f),
            new Vector3(HALF * 2f + THICK, WALL_H, THICK), shellWallMat);

        // 带真实窗洞的右墙 (Web x = +HALF -> Unity x = -HALF！分 4 块墙柱/墙裙/过梁留出窗洞)
        const float winZ0 = -0.715f, winZ1 = 0.640f, winY0 = 0.985f, winY1 = 2.480f;
        float rightX = -(HALF + THICK * 0.5f);
        void AddRightPanel(string pn, float z0, float z1, float y0, float y1)
        {
            CreateBox(inner.transform, pn, new Vector3(rightX, (y0 + y1) * 0.5f, (z0 + z1) * 0.5f),
                new Vector3(THICK, y1 - y0, z1 - z0), shellWallMat);
        }
        AddRightPanel("RightWall_North", -HALF, winZ0, 0f, WALL_H);
        AddRightPanel("RightWall_South", winZ1, HALF, 0f, WALL_H);
        AddRightPanel("RightWall_Sill", winZ0, winZ1, 0f, winY0);
        AddRightPanel("RightWall_Lintel", winZ0, winZ1, winY1, WALL_H);

        // 窗外星空弯月背板（面向室内 +X）
        var skyPane = GameObject.CreatePrimitive(PrimitiveType.Quad);
        skyPane.name = "IvanSkyPane";
        skyPane.transform.SetParent(inner.transform, false);
        skyPane.transform.localPosition = new Vector3(-(HALF + THICK - 0.01f), (winY0 + winY1) * 0.5f, (winZ0 + winZ1) * 0.5f);
        skyPane.transform.localRotation = Quaternion.Euler(0f, -90f, 0f);
        skyPane.transform.localScale = new Vector3(winZ1 - winZ0 + 0.06f, winY1 - winY0 + 0.06f, 1f);
        UnityEngine.Object.DestroyImmediate(skyPane.GetComponent<Collider>());
        skyPane.GetComponent<Renderer>().sharedMaterial = skyMat;

        // 踢脚线
        CreateBox(inner.transform, "BaseBack", new Vector3(0f, FLOOR_Y + 0.045f, -HALF + 0.012f), new Vector3(HALF * 2f, 0.09f, 0.025f), trimMat);
        CreateBox(inner.transform, "BaseRight", new Vector3(-HALF + 0.012f, FLOOR_Y + 0.045f, 0f), new Vector3(0.025f, 0.09f, HALF * 2f), trimMat);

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

        var mainScrTex = MakeScreenTex(id, "ivan_main_scr", new Color(0.110f, 0.082f, 0.220f), new Color(0.490f, 0.298f, 0.859f), Color.white);
        var auxScrTex  = MakeScreenTex(id, "ivan_aux_scr",  new Color(0.137f, 0.098f, 0.259f), new Color(0.624f, 0.408f, 0.910f), Color.white);
        var phScrTex   = MakeScreenTex(id, "ivan_ph_scr",   new Color(0.086f, 0.141f, 0.212f), new Color(0.275f, 0.820f, 0.643f), Color.white);
        var mainScrMat = CreateTexUnlitMat(id, "MainScreen", mainScrTex, Color.white);
        var auxScrMat  = CreateTexUnlitMat(id, "AuxScreen",  auxScrTex,  Color.white);
        var phScrMat   = CreateTexUnlitMat(id, "PhoneScreen", phScrTex,  Color.white);
        var kbMat = CreateColorMat(id, "KbLight", new Color(0.80f, 0.87f, 0.75f));
        var danaTex = LoadRoomTex(id, "dana");
        var danaMat = danaTex != null ? CreateTexUnlitMat(id, "Dana", danaTex, new Color(0.72f, 0.60f, 0.84f)) : mainScrMat;

        Transform chairPivot = null;
        for (int i = 0; i < parts.Length; i++)
        {
            string p = parts[i];
            var colTex = LoadRoomTex(id, "color_" + p);
            var lmTex = LoadRoomTex(id, "lightmap_" + p);
            // 修复关键点：IvanMode 采样 _DayTex=color_<p>, _NightTex=lightmap_<p>！
            var mat = CreateBakedMat(id, "Ivan_" + p, colTex, lmTex, null, useUv2: true, ivanMode: true);

            var partGo = InstantiateAndAssign(id, p, inner.transform, null);
            if (partGo == null) continue;
            partGo.transform.localPosition = new Vector3(-shiftsWeb[i].x, shiftsWeb[i].y, shiftsWeb[i].z);

            GameObject chairSeat = null;
            foreach (var r in partGo.GetComponentsInChildren<Renderer>(true))
            {
                string norm = r.gameObject.name.Replace("_", " ").Trim();
                if (p == "room" && (norm == "Walls" || norm == "World Floor"))
                {
                    r.gameObject.SetActive(false);
                    continue;
                }
                if (norm == "Keyboard Light") r.sharedMaterial = kbMat;
                else if (norm == "Main Monitor Screen") r.sharedMaterial = mainScrMat;
                else if (norm == "Auxiliary Monitor Screen") r.sharedMaterial = auxScrMat;
                else if (norm == "Phone Screen") r.sharedMaterial = phScrMat;
                else if (norm == "Dana") r.sharedMaterial = danaMat;
                else r.sharedMaterial = mat;

                if (p == "chair" && norm.ToLowerInvariant().Contains("chair seat")) chairSeat = r.gameObject;
            }
            if (chairSeat != null) chairPivot = CreateCenterPivotY(chairSeat);
        }

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null, chairPivot);
    }

    // ==================== 8. anuj（透明玻璃柜 + 4 张清晰海报 + 3 块彩屏） ====================
    static bool BuildAnujRoom()
    {
        const string id = "anuj";
        var root = new GameObject("Room_" + id);

        var firstMat  = CreateBakedMat(id, "AnujFirst",  LoadRoomTex(id, "firstDay"),  LoadRoomTex(id, "firstNight"));
        var secondMat = CreateBakedMat(id, "AnujSecond", LoadRoomTex(id, "secondDay"), LoadRoomTex(id, "secondNight"));
        var glassMat  = CreateGlassMat(id, "AnujGlass", new Color(0.87f, 0.95f, 1.0f, 0.16f));
        var posterGlassMat = CreateGlassMat(id, "AnujPosterGlass", new Color(1f, 1f, 1f, 0.05f));

        var imacTex = MakeScreenTex(id, "anuj_imac", new Color(0.302f, 0.165f, 0.133f), new Color(0.878f, 0.478f, 0.373f), Color.white);
        var macTex  = MakeScreenTex(id, "anuj_mac",  new Color(0.239f, 0.141f, 0.231f), new Color(0.949f, 0.639f, 0.396f), Color.white);
        var tvTex   = MakeScreenTex(id, "anuj_tv",   new Color(0.118f, 0.208f, 0.184f), new Color(0.322f, 0.718f, 0.533f), Color.white);
        var imacMat = CreateTexUnlitMat(id, "AnujImac", imacTex, Color.white);
        var macMat  = CreateTexUnlitMat(id, "AnujMac",  macTex,  Color.white);
        var tvMat   = CreateTexUnlitMat(id, "AnujTv",   tvTex,   Color.white);

        var posterMats = new Material[4];
        for (int p = 0; p < 4; p++)
        {
            var pt = LoadRoomTex(id, "poster" + (p + 1));
            if (pt != null) posterMats[p] = CreateTexUnlitMat(id, $"Poster{p + 1}", pt, Color.white);
        }

        Transform chairPivot = null;
        var model = InstantiateAndAssign(id, "room", root.transform, null);
        if (model != null)
        {
            const float S = 0.68f;
            model.transform.localScale = Vector3.one * S;
            model.transform.localPosition = new Vector3(3.398f * S, -1.170f * S, -3.280f * S);

            GameObject chairTopObj = null;
            foreach (var r in model.GetComponentsInChildren<Renderer>(true))
            {
                string raw = r.gameObject.name;
                string ln = raw.ToLowerInvariant();
                if (ln.Contains("background") || ln.Contains("hologram_screen")) { r.gameObject.SetActive(false); continue; }
                if (ln.Contains("showcase_glass")) { r.sharedMaterial = glassMat; continue; }
                if (ln.Contains("screen_glass")) { r.gameObject.SetActive(false); continue; } // 避免盖住海报
                if (ln.Contains("poster1") && posterMats[0] != null) { r.sharedMaterial = posterMats[0]; continue; }
                if (ln.Contains("poster2") && posterMats[1] != null) { r.sharedMaterial = posterMats[1]; continue; }
                if (ln.Contains("poster3") && posterMats[2] != null) { r.sharedMaterial = posterMats[2]; continue; }
                if (ln.Contains("poster4") && posterMats[3] != null) { r.sharedMaterial = posterMats[3]; continue; }
                if (ln == "imac_screen") { r.sharedMaterial = imacMat; continue; }
                if (ln == "mac_screen") { r.sharedMaterial = macMat; continue; }
                if (ln == "tv_screen_raycast") { r.sharedMaterial = tvMat; continue; }
                r.sharedMaterial = ln.Contains("first") ? firstMat : secondMat;
                if (ln.Contains("chair_top")) chairTopObj = r.gameObject;
            }
            if (chairTopObj != null) chairPivot = CreateCenterPivotY(chairTopObj);
        }

        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null, chairPivot);
    }

    // ==================== 9. gpt6（隐藏旧地板/底座 + 扩容橡木拼花地板 + 延伸双墙！） ====================
    static bool BuildGpt6Room()
    {
        const string id = "gpt6";
        var root = new GameObject("Room_" + id);
        var inner = new GameObject("InnerScaled");
        inner.transform.SetParent(root.transform, false);
        const float F_XZ = 2.535f; // 1.95 * 1.3
        inner.transform.localScale = Vector3.one * F_XZ;

        var oakTex = MakeWoodTex(id, "gpt6_oak_plank", new Color(0.918f, 0.831f, 0.737f), new Color(0.76f, 0.62f, 0.49f), new Color(0.96f, 0.89f, 0.80f), 8);
        var oakFloorMat = CreatePbrMat(id, "Gpt6OakFloor", Color.white, oakTex, 0.24f, 0f, new Vector2(4f, 4f));
        var ivoryBaseMat = CreatePbrMat(id, "Gpt6IvoryBase", new Color(0.922f, 0.890f, 0.855f), null, 0.12f);

        var model = InstantiateAndAssign(id, "room", inner.transform, null);
        if (model != null)
        {
            model.transform.localScale = Vector3.one * 1.65f;
            // Web position (-0.6, 0.02, -0.6) -> Unity (+0.6, 0.02, -0.6)
            model.transform.localPosition = new Vector3(0.6f, 0.02f, -0.6f);

            // 隐藏旧白底座与旧小木地板，并测出旧地板顶面对齐到 y = 0（v12.1: 统一规范化空格/下划线，并用真实网格顶点算 inner 局部包围盒！）
            float origPlankTopY = 0f;
            var oldFloors = new List<GameObject>();
            MeshFilter backWallMF = null, leftWallMF = null, backCrownMF = null, leftCrownMF = null, backSkirtMF = null, leftSkirtMF = null;
            Renderer backWallR = null, leftWallR = null, backCrownR = null, leftCrownR = null, backSkirtR = null, leftSkirtR = null;

            Bounds CalcBoundsInInner(MeshFilter mf)
            {
                Matrix4x4 m = inner.transform.worldToLocalMatrix * mf.transform.localToWorldMatrix;
                var verts = mf.sharedMesh.vertices;
                Vector3 mn = new Vector3(float.MaxValue, float.MaxValue, float.MaxValue);
                Vector3 mx = new Vector3(float.MinValue, float.MinValue, float.MinValue);
                for (int vi = 0; vi < verts.Length; vi++)
                {
                    Vector3 p = m.MultiplyPoint3x4(verts[vi]);
                    mn = Vector3.Min(mn, p);
                    mx = Vector3.Max(mx, p);
                }
                Bounds b = new Bounds();
                b.SetMinMax(mn, mx);
                return b;
            }

            foreach (var r in model.GetComponentsInChildren<Renderer>(true))
            {
                string norm = r.gameObject.name.Replace("_", " ").Trim();
                var mf = r.GetComponent<MeshFilter>();
                if (norm == "Back plaster wall") { backWallR = r; backWallMF = mf; }
                else if (norm == "Left wall lower") { leftWallR = r; leftWallMF = mf; }
                else if (norm == "Back oak crown") { backCrownR = r; backCrownMF = mf; }
                else if (norm == "Left oak crown") { leftCrownR = r; leftCrownMF = mf; }
                else if (norm == "Back skirting") { backSkirtR = r; backSkirtMF = mf; }
                else if (norm == "Left skirting") { leftSkirtR = r; leftSkirtMF = mf; }

                if (norm == "Floating ivory foundation" || norm.StartsWith("Oak plank"))
                {
                    if (norm.StartsWith("Oak plank") && mf != null && mf.sharedMesh != null)
                    {
                        Bounds b = CalcBoundsInInner(mf);
                        if (b.max.y > origPlankTopY) origPlankTopY = b.max.y;
                    }
                    oldFloors.Add(r.gameObject);
                    continue;
                }
            }
            if (origPlankTopY > 0.01f)
            {
                var lp = model.transform.localPosition;
                model.transform.localPosition = new Vector3(lp.x, lp.y - origPlankTopY, lp.z);
            }
            foreach (var go in oldFloors) go.SetActive(false);

            // 扩容橡木拼花大地板 + 洁白底座（Web X ∈ [-4.42, 5.02] -> Unity X ∈ [-5.02, 4.42]）
            const float flMinX = -5.02f, flMaxX = 4.42f, flMinZ = -4.12f, flMaxZ = 5.02f;
            float flW = flMaxX - flMinX, flD = flMaxZ - flMinZ;
            float flCX = (flMinX + flMaxX) * 0.5f, flCZ = (flMinZ + flMaxZ) * 0.5f;
            var extFloor = CreateBox(inner.transform, "Gpt6ExtFloor", new Vector3(flCX, -0.14f, flCZ), new Vector3(flW, 0.28f, flD), oakFloorMat);
            extFloor.layer = 8;
            CreateBox(inner.transform, "Gpt6ExtBase", new Vector3(flCX, -0.46f, flCZ), new Vector3(flW + 0.46f, 0.38f, flD + 0.46f), ivoryBaseMat);

            // 无缝延伸两面墙 + 橡木顶线 + 白色踢脚线到扩容地板外角（Web 后墙向 +X 延到 5.02 -> Unity 向 -X 延到 -5.02；左墙向 +Z 延到 5.02）
            void AddLocalBox(string bn, float x0, float x1, float y0, float y1, float z0, float z1, Material mat)
            {
                if (x1 - x0 <= 0.01f || y1 - y0 <= 0.01f || z1 - z0 <= 0.01f || mat == null) return;
                CreateBox(inner.transform, bn, new Vector3((x0 + x1) * 0.5f, (y0 + y1) * 0.5f, (z0 + z1) * 0.5f),
                    new Vector3(x1 - x0, y1 - y0, z1 - z0), mat);
            }

            if (backWallMF != null && backWallMF.sharedMesh != null)
            {
                var bw = CalcBoundsInInner(backWallMF);
                var wMat = backWallR.sharedMaterial;
                Debug.Log($"[BuildGpt6Room] BackWall inner bounds: min={bw.min} max={bw.max}");
                if (bw.min.x > flMinX + 0.02f) AddLocalBox("BackWall_Ext", flMinX, bw.min.x + 0.03f, bw.min.y, bw.max.y, bw.min.z, bw.max.z, wMat);
                if (backCrownMF != null && backCrownMF.sharedMesh != null)
                {
                    var bc = CalcBoundsInInner(backCrownMF);
                    if (bc.min.x > flMinX) AddLocalBox("BackCrown_Ext", flMinX - 0.04f, bc.min.x + 0.03f, bc.min.y, bc.max.y, bc.min.z, bc.max.z, backCrownR.sharedMaterial);
                }
                if (backSkirtMF != null && backSkirtMF.sharedMesh != null)
                {
                    var bs = CalcBoundsInInner(backSkirtMF);
                    if (bs.min.x > flMinX) AddLocalBox("BackSkirt_Ext", flMinX + 0.02f, bs.min.x + 0.03f, bs.min.y, bs.max.y, bs.min.z, bs.max.z, backSkirtR.sharedMaterial);
                }
                if (leftWallMF != null && leftWallMF.sharedMesh != null)
                {
                    var lw = CalcBoundsInInner(leftWallMF);
                    Debug.Log($"[BuildGpt6Room] LeftWall inner bounds: min={lw.min} max={lw.max}");
                    if (lw.max.z < flMaxZ - 0.02f) AddLocalBox("LeftWall_Ext", lw.min.x, lw.max.x, bw.min.y, bw.max.y, lw.max.z - 0.03f, flMaxZ, wMat);
                }
                if (leftCrownMF != null && leftCrownMF.sharedMesh != null)
                {
                    var lc = CalcBoundsInInner(leftCrownMF);
                    if (lc.max.z < flMaxZ) AddLocalBox("LeftCrown_Ext", lc.min.x, lc.max.x, lc.min.y, lc.max.y, lc.max.z - 0.03f, flMaxZ + 0.04f, leftCrownR.sharedMaterial);
                }
                if (leftSkirtMF != null && leftSkirtMF.sharedMesh != null)
                {
                    var ls = CalcBoundsInInner(leftSkirtMF);
                    if (ls.max.z < flMaxZ) AddLocalBox("LeftSkirt_Ext", ls.min.x, ls.max.x, ls.min.y, ls.max.y, ls.max.z - 0.03f, flMaxZ - 0.02f, leftSkirtR.sharedMaterial);
                }
            }
            else
            {
                Debug.LogWarning("[BuildGpt6Room] Back plaster wall mesh not found — wall extension skipped!");
            }
        }

        var warmLights = new List<Light> { AddWarmLight(root.transform, "DeskLed", new Vector3(-0.2f * F_XZ, 1.75f * F_XZ, -2.55f * F_XZ), new Color(1f, 0.58f, 0.40f), 12f, 0.55f) };
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, warmLights);
    }

    // ==================== 10 & 11. apt_living / apt_kitchen ====================
    static bool BuildAptRoom(string id)
    {
        var root = new GameObject("Room_" + id);
        var model = InstantiateAndAssign(id, "room", root.transform, null);
        if (model != null)
        {
            model.transform.localScale = Vector3.one * 1.95f;
            if (id == "apt_living")
            {
                // 剔除左白墙上的红色相框（Web wallMinX ≈ -5.13 -> Unity wallMaxX ≈ +5.13 * 1.95）
                float wallMaxX = 5.0f * 1.95f;
                foreach (var r in model.GetComponentsInChildren<Renderer>(true))
                {
                    if (r.gameObject.name == "living_living_root_wall") wallMaxX = r.bounds.max.x;
                }
                int strippedIdx = 0;
                foreach (var mf in model.GetComponentsInChildren<MeshFilter>(true))
                {
                    string nm = mf.gameObject.name;
                    if (nm == "living_living_root_clay") { mf.gameObject.SetActive(false); continue; }
                    if (mf.sharedMesh != null && (nm.Contains("living_reference_art") || nm.Contains("living_root_oak") || nm.Contains("living_root_trim") || nm.Contains("living_root_brass")))
                    {
                        var stripped = StripTrianglesInWorldBox(mf.sharedMesh, mf.transform.localToWorldMatrix,
                            wallMaxX - 0.55f * 1.95f, wallMaxX + 2f,
                            1.5f * 1.95f, 3.5f * 1.95f,
                            0.55f * 1.95f, 2.25f * 1.95f);
                        mf.sharedMesh = SaveMeshAsset(id, $"apt_clean_{strippedIdx++}_{nm}", stripped);
                    }
                }
            }
        }
        AddInvisibleFloorCollider(root.transform, RoomDefinitions.Get(id).bounds);
        return SaveRoomPrefab(id, root, null);
    }

    static GameObject CreateBox(Transform parent, string name, Vector3 localPos, Vector3 localScale, Material mat)
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name = name;
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        go.transform.localScale = localScale;
        if (mat != null) go.GetComponent<Renderer>().sharedMaterial = mat;
        return go;
    }

    static Mesh StripTrianglesInWorldBox(Mesh src, Matrix4x4 l2w, float xMin, float xMax, float yMin, float yMax, float zMin, float zMax)
    {
        var outMesh = UnityEngine.Object.Instantiate(src);
        var verts = outMesh.vertices;
        for (int sm = 0; sm < outMesh.subMeshCount; sm++)
        {
            var tris = outMesh.GetTriangles(sm);
            var keep = new List<int>(tris.Length);
            for (int i = 0; i + 2 < tris.Length; i += 3)
            {
                Vector3 v0 = l2w.MultiplyPoint3x4(verts[tris[i]]);
                Vector3 v1 = l2w.MultiplyPoint3x4(verts[tris[i + 1]]);
                Vector3 v2 = l2w.MultiplyPoint3x4(verts[tris[i + 2]]);
                Vector3 c = (v0 + v1 + v2) / 3f;
                if (c.x >= xMin && c.x <= xMax && c.y >= yMin && c.y <= yMax && c.z >= zMin && c.z <= zMax) continue;
                keep.Add(tris[i]); keep.Add(tris[i + 1]); keep.Add(tris[i + 2]);
            }
            outMesh.SetTriangles(keep, sm);
        }
        outMesh.RecalculateBounds();
        return outMesh;
    }
}
