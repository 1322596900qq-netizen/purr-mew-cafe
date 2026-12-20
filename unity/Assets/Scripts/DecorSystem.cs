using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

// 1:1 移植 web/js/decor_system.js（含全部家具/猫用品/9 件新绿植家具 + 静态合批 1 DC + 增删完整 Destroy + 存档）
public class DecorSystem : MonoBehaviour
{
    public static DecorSystem Instance { get; private set; }

    public struct CatalogMeta
    {
        public string id, name, icon, category; // cat / furn / light / plant
        public bool isCircle;
        public float hx, hz, r, height;
        public bool walkableFloor;
    }

    public static readonly CatalogMeta[] Catalog =
    {
        // 猫咪用品
        new CatalogMeta { id = "food_bowl",     name = "双碗猫粮盆", icon = "🥣", category = "cat",   isCircle = false, hx = 0.30f, hz = 0.18f, height = 0.20f },
        new CatalogMeta { id = "litter_box",    name = "双层猫砂盆", icon = "🚽", category = "cat",   isCircle = false, hx = 0.36f, hz = 0.28f, height = 0.26f },
        new CatalogMeta { id = "cat_tree",      name = "原木猫爬架", icon = "🪵", category = "cat",   isCircle = false, hx = 0.44f, hz = 0.44f, height = 0.95f },
        new CatalogMeta { id = "cat_bed",       name = "奶油软猫窝", icon = "🛏️", category = "cat",   isCircle = true,  r = 0.36f, height = 0.18f },
        new CatalogMeta { id = "scratch_ball",  name = "剑麻猫抓球", icon = "🧶", category = "cat",   isCircle = true,  r = 0.20f, height = 0.32f },
        new CatalogMeta { id = "scratch_board", name = "瓦楞猫抓板", icon = "📦", category = "cat",   isCircle = false, hx = 0.34f, hz = 0.18f, height = 0.08f, walkableFloor = true },
        // 家具（含 3 件新增）
        new CatalogMeta { id = "sofa_cream",    name = "奶油布艺沙发", icon = "🛋️", category = "furn", isCircle = false, hx = 0.98f, hz = 0.44f, height = 0.78f },
        new CatalogMeta { id = "coffee_walnut", name = "胡桃木矮茶几", icon = "🪵", category = "furn", isCircle = false, hx = 0.55f, hz = 0.30f, height = 0.40f },
        new CatalogMeta { id = "bookshelf_oak", name = "原木落地书架", icon = "📚", category = "furn", isCircle = false, hx = 0.48f, hz = 0.18f, height = 1.46f },
        new CatalogMeta { id = "sofa_walnut",   name = "中古皮沙发",   icon = "🛋️", category = "furn", isCircle = false, hx = 1.24f, hz = 0.50f, height = 0.85f },
        new CatalogMeta { id = "tv_cabinet",    name = "黑胶电视柜",   icon = "📺", category = "furn", isCircle = false, hx = 1.15f, hz = 0.32f, height = 0.50f },
        new CatalogMeta { id = "coffee_table",  name = "中古圆茶几",   icon = "☕", category = "furn", isCircle = true,  r = 0.52f, height = 0.42f },
        new CatalogMeta { id = "armchair",      name = "碎花单人椅",   icon = "🪑", category = "furn", isCircle = true,  r = 0.46f, height = 0.75f },
        new CatalogMeta { id = "pastel_desk",   name = "紫粉电脑桌",   icon = "💻", category = "furn", isCircle = false, hx = 0.66f, hz = 0.36f, height = 1.05f },
        // 灯光
        new CatalogMeta { id = "floor_lamp",    name = "暖光落地灯",   icon = "💡", category = "light", isCircle = true, r = 0.24f, height = 1.55f },
        new CatalogMeta { id = "neon_cat_lamp", name = "猫耳紫氛灯",   icon = "💜", category = "light", isCircle = true, r = 0.24f, height = 0.48f },
        // 植物（含 6 件新增）
        new CatalogMeta { id = "plant_monstera",  name = "龟背竹盆栽", icon = "🪴", category = "plant", isCircle = true, r = 0.32f, height = 0.95f },
        new CatalogMeta { id = "plant_pothos",    name = "垂吊绿萝",   icon = "🌿", category = "plant", isCircle = true, r = 0.24f, height = 0.45f },
        new CatalogMeta { id = "plant_succulent", name = "多肉组合盆", icon = "🌵", category = "plant", isCircle = true, r = 0.20f, height = 0.26f },
        new CatalogMeta { id = "plant_osmanthus", name = "盆栽金桂",   icon = "🌼", category = "plant", isCircle = true, r = 0.32f, height = 1.05f },
        new CatalogMeta { id = "plant_narcissus", name = "水培水仙",   icon = "💐", category = "plant", isCircle = true, r = 0.22f, height = 0.48f },
        new CatalogMeta { id = "plant_stand",     name = "双层原木花架", icon = "🪵", category = "plant", isCircle = false, hx = 0.28f, hz = 0.20f, height = 1.05f },
        new CatalogMeta { id = "plant_fiddle",    name = "复古盆绿植", icon = "🪴", category = "plant", isCircle = true, r = 0.30f, height = 0.92f }
    };

    public class DecorHitTag : MonoBehaviour
    {
        public DecorItem item;
        public int clumpIndex = -1; // >= 0 仅用于猫砂盆内的单个结块
    }

    public class DecorItem
    {
        public int uid;
        public string type;
        public CatalogMeta meta;
        public GameObject root;
        public Mesh runtimeMesh; // 删除时必须 Destroy，防显存泄漏
        public float foodLevel = 1.0f;
        public Transform kibbleMound;
        public Transform emptyBadge;
        public int litterClumps; // 0..3
        public GameObject[] clumpGos;
        public GameObject[] clumpRingGos;
        public Transform dirtyBadge;
        public Transform toySpinNode;
        public float toySpinVel;
        public Light extraLight;
    }

    static readonly Dictionary<string, GameObject> s_propPrefabCache = new Dictionary<string, GameObject>();
    static Material s_scoopRingMat;
    static Mesh s_ringMesh;
    bool scoopHighlight;

    static GameObject LoadScultaProp(string type)
    {
        if (!s_propPrefabCache.TryGetValue(type, out GameObject pref))
        {
            pref = Resources.Load<GameObject>("Props/" + type);
            s_propPrefabCache[type] = pref;
        }
        return pref != null ? Instantiate(pref) : null;
    }

    static Mesh GetFlatRingMesh(float rInner, float rOuter, int segs = 28)
    {
        if (s_ringMesh != null) return s_ringMesh;
        var m = new Mesh { name = "ScoopRingMesh" };
        var verts = new Vector3[segs * 2];
        var tris = new int[segs * 6];
        for (int i = 0; i < segs; i++)
        {
            float a = (i / (float)segs) * Mathf.PI * 2f;
            float c = Mathf.Cos(a), s = Mathf.Sin(a);
            verts[i * 2] = new Vector3(c * rInner, 0f, s * rInner);
            verts[i * 2 + 1] = new Vector3(c * rOuter, 0f, s * rOuter);
            int next = (i + 1) % segs;
            int ti = i * 6;
            tris[ti] = i * 2; tris[ti + 1] = i * 2 + 1; tris[ti + 2] = next * 2 + 1;
            tris[ti + 3] = i * 2; tris[ti + 4] = next * 2 + 1; tris[ti + 5] = next * 2;
        }
        m.vertices = verts;
        m.triangles = tris;
        m.RecalculateNormals();
        s_ringMesh = m;
        return m;
    }

    static Material GetScoopRingMat()
    {
        if (s_scoopRingMat == null)
        {
            Shader sh = Shader.Find("Sprites/Default") ?? Shader.Find("Unlit/Color");
            s_scoopRingMat = new Material(sh);
            s_scoopRingMat.color = new Color(0.23f, 0.94f, 0.54f, 0.92f);
        }
        return s_scoopRingMat;
    }

    static Transform CreateFloatingPromptBadge(Transform parent, Vector3 localPos, string iconKey, Color ringColor)
    {
        var go = new GameObject("FloatingBadge_" + iconKey);
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        // Build a crisp circular badge billboard quad (uses EmojiAtlas texture when available, or soft colored disc)
        var disc = GameObject.CreatePrimitive(PrimitiveType.Quad);
        disc.name = "BadgeDisc";
        Destroy(disc.GetComponent<Collider>());
        disc.transform.SetParent(go.transform, false);
        disc.transform.localScale = Vector3.one * 0.30f;
        var mr = disc.GetComponent<Renderer>();
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        Shader sh = Shader.Find("Sprites/Default") ?? Shader.Find("Unlit/Transparent");
        var mat = new Material(sh);
        mat.mainTexture = BuildBadgeTexture(iconKey, ringColor);
        mr.sharedMaterial = mat;
        go.SetActive(false);
        return go.transform;
    }

    static readonly Dictionary<string, Texture2D> s_badgeTexCache = new Dictionary<string, Texture2D>();
    static Texture2D BuildBadgeTexture(string iconKey, Color borderCol)
    {
        if (s_badgeTexCache.TryGetValue(iconKey, out var cached) && cached != null) return cached;
        const int S = 128;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        var px = new Color[S * S];
        Color bgCol = new Color(1f, 0.965f, 0.918f, 0.95f);
        float c = (S - 1) * 0.5f;
        for (int y = 0; y < S; y++)
        {
            for (int x = 0; x < S; x++)
            {
                float d = Mathf.Sqrt((x - c) * (x - c) + (y - c) * (y - c));
                if (d > 58f) px[y * S + x] = Color.clear;
                else if (d > 51f) px[y * S + x] = borderCol;
                else px[y * S + x] = bgCol;
            }
        }
        tex.SetPixels(px);
        // Blit crisp color emoji glyph from EmojiAtlas if present
        Sprite emSp = EmojiAtlas.GetSprite(iconKey);
        if (emSp != null && emSp.texture != null && emSp.texture.isReadable)
        {
            Rect r = emSp.textureRect;
            int pad = 24;
            int dstSz = S - pad * 2;
            for (int dy = 0; dy < dstSz; dy++)
            {
                int sy = Mathf.Clamp((int)(r.y + (dy / (float)dstSz) * r.height), 0, emSp.texture.height - 1);
                for (int dx = 0; dx < dstSz; dx++)
                {
                    int sx = Mathf.Clamp((int)(r.x + (dx / (float)dstSz) * r.width), 0, emSp.texture.width - 1);
                    Color sc = emSp.texture.GetPixel(sx, sy);
                    if (sc.a > 0.02f)
                    {
                        int tx = pad + dx, ty = pad + dy;
                        Color dst = tex.GetPixel(tx, ty);
                        tex.SetPixel(tx, ty, Color.Lerp(dst, new Color(sc.r, sc.g, sc.b, 1f), sc.a));
                    }
                }
            }
        }
        tex.Apply();
        s_badgeTexCache[iconKey] = tex;
        return tex;
    }

    [Serializable]
    class SavedItem { public string type; public float x, z, rotY; }
    [Serializable]
    class SavedLayout { public List<SavedItem> items = new List<SavedItem>(); }

    public readonly List<DecorItem> Items = new List<DecorItem>();
    public DecorItem SelectedItem { get; private set; }
    public void SelectItem(DecorItem it) => SelectedItem = it;
    public bool IsDecorMode { get; set; }

    int nextUid = 1;
    string currentRoomId = "xmas_duplex";
    float currentDecorScale = 1.25f;
    readonly Stack<string> undoStack = new Stack<string>();
    readonly List<RoomDefinitions.ObstacleDef> cachedObs = new List<RoomDefinitions.ObstacleDef>();

    public event Action OnLayoutChanged;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
    }

    public static CatalogMeta GetMeta(string typeId)
    {
        for (int i = 0; i < Catalog.Length; i++)
            if (Catalog[i].id == typeId) return Catalog[i];
        return Catalog[0];
    }

    public void SwitchRoom(RoomDefinitions.RoomSpec spec)
    {
        ClearAllItems(false);
        undoStack.Clear();
        currentRoomId = spec.id;
        currentDecorScale = Mathf.Clamp(spec.bigCatScale * 0.85f, 1.0f, 2.2f);

        if (!LoadFromDisk(spec.id))
        {
            if (spec.defaultDecor != null)
            {
                for (int i = 0; i < spec.defaultDecor.Length; i++)
                {
                    var d = spec.defaultDecor[i];
                    AddItem(d.type, d.x, d.z, d.rotYDeg, false);
                }
            }
        }
        SelectedItem = null;
        SyncHpaObstacles();
    }

    public DecorItem AddItem(string typeId, float x, float z, float rotYDeg = 0f, bool recordUndo = true)
    {
        if (recordUndo) PushUndo();
        var meta = GetMeta(typeId);
        var go = new GameObject("Decor_" + typeId + "_" + nextUid);
        go.transform.SetParent(transform, false);
        float y = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(x, z) : 0f;
        go.transform.position = new Vector3(Mathf.Round(x * 10f) * 0.1f, y, Mathf.Round(z * 10f) * 0.1f);
        go.transform.rotation = Quaternion.Euler(0f, rotYDeg, 0f);
        go.transform.localScale = Vector3.one * currentDecorScale;

        var item = new DecorItem { uid = nextUid++, type = typeId, meta = meta, root = go };
        BuildVisualForItem(item);
        Items.Add(item);
        SelectedItem = item;
        if (recordUndo)
        {
            SyncHpaObstacles();
            SaveToDisk();
            OnLayoutChanged?.Invoke();
        }
        return item;
    }

    void BuildVisualForItem(DecorItem item)
    {
        var sharedMat = DecorMeshBuilder.GetSharedVertexColorMaterial();
        if (item.type == "food_bowl")
        {
            var glb = LoadScultaProp("food_bowl");
            Vector3 kibbleLocalPos = new Vector3(0.14f, 0.105f, 0f); // Sculta left bowl (-0.14) mirrors to +0.14 in Unity LH
            if (glb != null)
            {
                glb.transform.SetParent(item.root.transform, false);
                foreach (var mrG in glb.GetComponentsInChildren<Renderer>(true))
                {
                    if (mrG.gameObject.name.ToLowerInvariant().Contains("bowl_food"))
                    {
                        Vector3 localC = item.root.transform.InverseTransformPoint(mrG.bounds.center);
                        kibbleLocalPos = new Vector3(localC.x, 0.106f, localC.z);
                        break;
                    }
                }
                AddBoxColliderToRoot(item.root, new Vector3(0f, 0.08f, 0f), new Vector3(0.58f, 0.16f, 0.30f));
            }
            else
            {
                var baseGo = GameObject.CreatePrimitive(PrimitiveType.Cube);
                baseGo.transform.SetParent(item.root.transform, false);
                baseGo.transform.localPosition = new Vector3(0, 0.04f, 0);
                baseGo.transform.localScale = new Vector3(0.56f, 0.08f, 0.30f);
                SetSolidColor(baseGo, new Color(0.78f, 0.61f, 0.42f));
            }

            var kibble = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            kibble.name = "KibbleMound";
            kibble.transform.SetParent(item.root.transform, false);
            kibble.transform.localPosition = kibbleLocalPos;
            kibble.transform.localScale = new Vector3(0.165f, 0.072f, 0.165f);
            SetSolidColor(kibble, new Color(0.54f, 0.34f, 0.16f));
            item.kibbleMound = kibble.transform;
            item.emptyBadge = CreateFloatingPromptBadge(item.root.transform, new Vector3(kibbleLocalPos.x, 0.44f, kibbleLocalPos.z), "🥣", new Color(1f, 0.42f, 0.29f, 0.95f));
            item.foodLevel = 1.0f;
            SyncFoodVisual(item);
            AttachHitTags(item);
            return;
        }
        if (item.type == "litter_box")
        {
            var glb = LoadScultaProp("litter_box");
            if (glb != null)
            {
                glb.transform.SetParent(item.root.transform, false);
                AddBoxColliderToRoot(item.root, new Vector3(0f, 0.135f, 0f), new Vector3(0.70f, 0.27f, 0.54f));
            }
            else
            {
                var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
                box.transform.SetParent(item.root.transform, false);
                box.transform.localPosition = new Vector3(0, 0.04f, 0);
                box.transform.localScale = new Vector3(0.68f, 0.08f, 0.52f);
                SetSolidColor(box, new Color(0.95f, 0.92f, 0.86f));
            }

            // 3 independent litter clumps sitting cleanly on top of recessed sand bed (y=0.084 -> clump at y=0.098, ZERO Z-fighting!)
            item.clumpGos = new GameObject[3];
            item.clumpRingGos = new GameObject[3];
            Vector3[] offsets = { new Vector3(-0.15f, 0.098f, -0.04f), new Vector3(0.02f, 0.098f, 0.06f), new Vector3(0.16f, 0.098f, -0.04f) };
            for (int i = 0; i < 3; i++)
            {
                var clRoot = new GameObject("LitterClump_" + i);
                clRoot.transform.SetParent(item.root.transform, false);
                clRoot.transform.localPosition = offsets[i];

                var mound = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                mound.name = "ClumpSand";
                mound.transform.SetParent(clRoot.transform, false);
                mound.transform.localScale = new Vector3(0.135f, 0.055f, 0.125f);
                SetSolidColor(mound, new Color(0.73f, 0.64f, 0.50f));
                Destroy(mound.GetComponent<Collider>());

                var poop = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                poop.name = "ClumpCore";
                poop.transform.SetParent(clRoot.transform, false);
                poop.transform.localPosition = new Vector3(0f, 0.018f, 0f);
                poop.transform.localScale = new Vector3(0.072f, 0.052f, 0.062f);
                SetSolidColor(poop, new Color(0.45f, 0.30f, 0.18f));
                Destroy(poop.GetComponent<Collider>());

                // Generous clickable SphereCollider for easy touch/mouse scooping
                var hitCol = clRoot.AddComponent<SphereCollider>();
                hitCol.radius = 0.115f;
                hitCol.center = new Vector3(0f, 0.03f, 0f);
                var cTag = clRoot.AddComponent<DecorHitTag>();
                cTag.item = item;
                cTag.clumpIndex = i;

                // Bright emerald green selection ring (visible during Scoop Mode, matching Web 图6!)
                var ringGo = new GameObject("ScoopRing_" + i);
                ringGo.transform.SetParent(clRoot.transform, false);
                ringGo.transform.localPosition = new Vector3(0f, 0.046f, 0f);
                var rmf = ringGo.AddComponent<MeshFilter>();
                rmf.sharedMesh = GetFlatRingMesh(0.066f, 0.096f, 28);
                var rmr = ringGo.AddComponent<MeshRenderer>();
                rmr.sharedMaterial = GetScoopRingMat();
                rmr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                ringGo.SetActive(false);

                clRoot.SetActive(false);
                item.clumpGos[i] = clRoot;
                item.clumpRingGos[i] = ringGo;
            }
            item.dirtyBadge = CreateFloatingPromptBadge(item.root.transform, new Vector3(0f, 0.52f, 0f), "💩", new Color(0.86f, 0.72f, 0.52f, 0.92f));
            AttachHitTags(item);
            return;
        }
        if (item.type == "scratch_ball")
        {
            var glb = LoadScultaProp("scratch_ball");
            if (glb != null)
            {
                glb.transform.SetParent(item.root.transform, false);
                // Wrap sisal_ball + sisal_accent under a center pivot so batting spins the sculpted sisal rope ball smoothly!
                var spinList = new List<Transform>();
                Bounds sbBounds = new Bounds();
                bool hasSb = false;
                foreach (var mrG in glb.GetComponentsInChildren<Renderer>(true))
                {
                    string nm = mrG.gameObject.name.ToLowerInvariant();
                    if (nm.Contains("sisal_ball") || nm.Contains("sisal_accent"))
                    {
                        spinList.Add(mrG.transform);
                        if (!hasSb) { sbBounds = mrG.bounds; hasSb = true; }
                        else sbBounds.Encapsulate(mrG.bounds);
                    }
                }
                if (hasSb && spinList.Count > 0)
                {
                    var piv = new GameObject("SisalSpinPivot");
                    piv.transform.SetParent(glb.transform, false);
                    piv.transform.position = sbBounds.center;
                    for (int k = 0; k < spinList.Count; k++)
                        spinList[k].SetParent(piv.transform, true);
                    item.toySpinNode = piv.transform;
                }
                AddBoxColliderToRoot(item.root, new Vector3(0f, 0.17f, 0f), new Vector3(0.40f, 0.34f, 0.32f));
            }
            else
            {
                var ball = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                ball.transform.SetParent(item.root.transform, false);
                ball.transform.localPosition = new Vector3(0, 0.20f, 0);
                ball.transform.localScale = Vector3.one * 0.26f;
                SetSolidColor(ball, new Color(0.85f, 0.75f, 0.58f));
                item.toySpinNode = ball.transform;
            }
            AttachHitTags(item);
            return;
        }
        if (item.type == "scratch_board" || item.type == "cat_bed")
        {
            var glb = LoadScultaProp(item.type);
            if (glb != null)
            {
                glb.transform.SetParent(item.root.transform, false);
                if (item.type == "scratch_board")
                    AddBoxColliderToRoot(item.root, new Vector3(0f, 0.065f, 0f), new Vector3(0.66f, 0.13f, 0.34f));
                else
                    AddBoxColliderToRoot(item.root, new Vector3(0f, 0.11f, 0f), new Vector3(0.72f, 0.22f, 0.66f));
                AttachHitTags(item);
                return;
            }
        }

        // 所有静态家具与 9 件新增绿植家具：单 Mesh 单 DrawCall 合并 + BoxCollider 供装修点击与高台落猫！
        Mesh merged = DecorMeshBuilder.BuildMergedStaticMesh(item.type);
        item.runtimeMesh = merged;
        var mf = item.root.AddComponent<MeshFilter>();
        mf.sharedMesh = merged;
        var mr = item.root.AddComponent<MeshRenderer>();
        mr.sharedMaterial = sharedMat;
        var bc = item.root.AddComponent<BoxCollider>();
        if (merged != null && merged.bounds.size.sqrMagnitude > 0.0001f)
        {
            bc.center = merged.bounds.center;
            bc.size = merged.bounds.size;
        }
        else
        {
            float sx = item.meta.isCircle ? item.meta.r * 2f : item.meta.hx * 2f;
            float sz = item.meta.isCircle ? item.meta.r * 2f : item.meta.hz * 2f;
            bc.center = new Vector3(0f, item.meta.height * 0.5f, 0f);
            bc.size = new Vector3(Mathf.Max(0.25f, sx), Mathf.Max(0.15f, item.meta.height), Mathf.Max(0.25f, sz));
        }
        AttachHitTags(item);

        if (item.type == "floor_lamp" || item.type == "neon_cat_lamp")
        {
            var lgo = new GameObject("DecorLight");
            lgo.transform.SetParent(item.root.transform, false);
            lgo.transform.localPosition = new Vector3(0, item.type == "floor_lamp" ? 1.45f : 0.35f, 0);
            var lt = lgo.AddComponent<Light>();
            lt.type = LightType.Point;
            lt.color = item.type == "floor_lamp" ? new Color(1.0f, 0.85f, 0.62f) : new Color(0.83f, 0.55f, 1.0f);
            lt.intensity = 0.65f;
            lt.range = 6.0f;
            lt.shadows = LightShadows.None;
            item.extraLight = lt;
        }
    }

    static void AddBoxColliderToRoot(GameObject root, Vector3 center, Vector3 size)
    {
        var bc = root.GetComponent<BoxCollider>();
        if (bc == null) bc = root.AddComponent<BoxCollider>();
        bc.center = center;
        bc.size = size;
    }

    public void SetScoopHighlight(bool on)
    {
        scoopHighlight = on;
        for (int i = 0; i < Items.Count; i++)
        {
            var it = Items[i];
            if (it.type != "litter_box" || it.clumpGos == null || it.clumpRingGos == null) continue;
            for (int k = 0; k < it.clumpRingGos.Length; k++)
            {
                if (it.clumpRingGos[k] != null && it.clumpGos[k] != null)
                    it.clumpRingGos[k].SetActive(scoopHighlight && it.clumpGos[k].activeSelf);
            }
        }
    }

    static MaterialPropertyBlock s_mpb;
    static void SetSolidColor(GameObject go, Color c)
    {
        var r = go.GetComponent<Renderer>();
        if (r == null) return;
        r.sharedMaterial = DecorMeshBuilder.GetSharedVertexColorMaterial();
        if (s_mpb == null) s_mpb = new MaterialPropertyBlock();
        s_mpb.Clear();
        s_mpb.SetColor("_Color", c);
        s_mpb.SetFloat("_UseVertexColor", 0f);
        r.SetPropertyBlock(s_mpb);
    }

    public void DisposeItem(DecorItem item)
    {
        if (item == null) return;
        if (item.runtimeMesh != null)
        {
            if (Application.isPlaying) Destroy(item.runtimeMesh);
            else DestroyImmediate(item.runtimeMesh);
            item.runtimeMesh = null;
        }
        if (item.root != null)
        {
            if (Application.isPlaying) Destroy(item.root);
            else DestroyImmediate(item.root);
            item.root = null;
        }
    }

    public bool DeleteSelected()
    {
        if (SelectedItem == null) return false;
        return DeleteItem(SelectedItem, true);
    }

    public bool DeleteItem(DecorItem it, bool recordUndo = true)
    {
        if (it == null) return false;
        if (recordUndo) PushUndo();
        Items.Remove(it);
        if (SelectedItem == it) SelectedItem = null;
        DisposeItem(it);
        if (recordUndo)
        {
            SyncHpaObstacles();
            SaveToDisk();
            OnLayoutChanged?.Invoke();
        }
        return true;
    }

    public void RotateSelected(float deltaDeg = 45f)
    {
        if (SelectedItem == null || SelectedItem.root == null) return;
        PushUndo();
        SelectedItem.root.transform.Rotate(0f, deltaDeg, 0f);
        SaveToDisk();
    }

    public void MoveSelected(float wx, float wz)
    {
        if (SelectedItem == null || SelectedItem.root == null) return;
        float gx = Mathf.Round(wx * 10f) * 0.1f;
        float gz = Mathf.Round(wz * 10f) * 0.1f;
        float gy = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(gx, gz) : 0f;
        SelectedItem.root.transform.position = new Vector3(gx, gy, gz);
        SyncHpaObstacles();
        SaveToDisk();
    }

    public void ClearAllItems(bool recordUndo = true)
    {
        if (recordUndo) PushUndo();
        for (int i = 0; i < Items.Count; i++) DisposeItem(Items[i]);
        Items.Clear();
        SelectedItem = null;
        if (recordUndo)
        {
            SyncHpaObstacles();
            SaveToDisk();
            OnLayoutChanged?.Invoke();
        }
    }

    public bool Undo()
    {
        if (undoStack.Count == 0) return false;
        string json = undoStack.Pop();
        RestoreFromJson(json);
        SyncHpaObstacles();
        SaveToDisk();
        OnLayoutChanged?.Invoke();
        return true;
    }

    void PushUndo()
    {
        undoStack.Push(SerializeLayout());
        if (undoStack.Count > 24) { /* bounded stack */ }
    }

    static void AttachHitTags(DecorItem item)
    {
        if (item == null || item.root == null) return;
        foreach (var col in item.root.GetComponentsInChildren<Collider>(true))
        {
            if (col.GetComponent<DecorHitTag>() == null)
            {
                var t = col.gameObject.AddComponent<DecorHitTag>();
                t.item = item;
                t.clumpIndex = -1;
            }
        }
    }

    public List<DecorItem> FindItemsByType(string typeId)
    {
        var list = new List<DecorItem>();
        for (int i = 0; i < Items.Count; i++)
            if (Items[i].type == typeId && Items[i].root != null) list.Add(Items[i]);
        return list;
    }

    public DecorItem FindItemByTransform(Transform tr)
    {
        if (tr == null) return null;
        var tag = tr.GetComponentInParent<DecorHitTag>();
        if (tag != null && tag.item != null) return tag.item;
        for (int i = 0; i < Items.Count; i++)
            if (Items[i].root != null && tr.IsChildOf(Items[i].root.transform)) return Items[i];
        return null;
    }

    public void PourSingleBowl(DecorItem bowl)
    {
        if (bowl == null || bowl.type != "food_bowl") return;
        bowl.foodLevel = 1.0f;
        SyncFoodVisual(bowl);
    }

    public int GetTotalLitterClumps()
    {
        int sum = 0;
        for (int i = 0; i < Items.Count; i++)
            if (Items[i].type == "litter_box") sum += Items[i].litterClumps;
        return sum;
    }

    public DecorItem FindDirtyLitterBox()
    {
        for (int i = 0; i < Items.Count; i++)
            if (Items[i].type == "litter_box" && Items[i].litterClumps > 0) return Items[i];
        return null;
    }

    public bool ScoopSingleClump(DecorItem box, int clumpIndex)
    {
        if (box == null || box.type != "litter_box" || box.clumpGos == null) return false;
        if (clumpIndex >= 0 && clumpIndex < box.clumpGos.Length && box.clumpGos[clumpIndex] != null && box.clumpGos[clumpIndex].activeSelf)
        {
            box.clumpGos[clumpIndex].SetActive(false);
            RecountClumps(box);
            return true;
        }
        // Fallback: remove first active clump if user clicked the litter box itself
        for (int i = box.clumpGos.Length - 1; i >= 0; i--)
        {
            if (box.clumpGos[i] != null && box.clumpGos[i].activeSelf)
            {
                box.clumpGos[i].SetActive(false);
                RecountClumps(box);
                return true;
            }
        }
        return false;
    }

    void RecountClumps(DecorItem box)
    {
        int n = 0;
        if (box.clumpGos != null)
        {
            for (int i = 0; i < box.clumpGos.Length; i++)
            {
                bool active = box.clumpGos[i] != null && box.clumpGos[i].activeSelf;
                if (active) n++;
                if (box.clumpRingGos != null && i < box.clumpRingGos.Length && box.clumpRingGos[i] != null)
                    box.clumpRingGos[i].SetActive(scoopHighlight && active);
            }
        }
        box.litterClumps = n;
        if (box.dirtyBadge != null) box.dirtyBadge.gameObject.SetActive(n > 0);
    }

    public void ResetToDefaultForCurrentRoom()
    {
        var spec = RoomManager.Instance != null ? RoomManager.Instance.ActiveSpec : null;
        if (spec == null) return;
        PushUndo();
        ClearAllItems(false);
        if (spec.defaultDecor != null)
        {
            for (int i = 0; i < spec.defaultDecor.Length; i++)
            {
                var d = spec.defaultDecor[i];
                AddItem(d.type, d.x, d.z, d.rotYDeg, false);
            }
        }
        SyncHpaObstacles();
        SaveToDisk();
        OnLayoutChanged?.Invoke();
    }

    // ---------- 猫咪交互设施查询 ----------
    public DecorItem FindFoodBowl(bool requireFood)
    {
        for (int i = 0; i < Items.Count; i++)
            if (Items[i].type == "food_bowl" && (!requireFood || Items[i].foodLevel > 0.05f))
                return Items[i];
        return null;
    }

    public DecorItem FindLitterBox(bool requireSpace)
    {
        for (int i = 0; i < Items.Count; i++)
            if (Items[i].type == "litter_box" && (!requireSpace || Items[i].litterClumps < 3))
                return Items[i];
        return null;
    }

    public DecorItem FindByTypes(params string[] types)
    {
        for (int i = 0; i < Items.Count; i++)
            for (int t = 0; t < types.Length; t++)
                if (Items[i].type == types[t]) return Items[i];
        return null;
    }

    public int PourAllFood()
    {
        int cnt = 0;
        for (int i = 0; i < Items.Count; i++)
        {
            if (Items[i].type == "food_bowl")
            {
                Items[i].foodLevel = 1.0f;
                SyncFoodVisual(Items[i]);
                cnt++;
            }
        }
        return cnt;
    }

    public void ConsumeFood(DecorItem bowl, float amt = 0.32f)
    {
        if (bowl == null) return;
        bowl.foodLevel = Mathf.Clamp01(bowl.foodLevel - amt);
        SyncFoodVisual(bowl);
    }

    void SyncFoodVisual(DecorItem bowl)
    {
        if (bowl.kibbleMound != null)
        {
            bowl.kibbleMound.gameObject.SetActive(bowl.foodLevel > 0.04f);
            float s = Mathf.Lerp(0.45f, 1.0f, bowl.foodLevel);
            bowl.kibbleMound.localScale = new Vector3(0.165f * s, 0.032f + 0.044f * bowl.foodLevel, 0.165f * s);
        }
        if (bowl.emptyBadge != null)
            bowl.emptyBadge.gameObject.SetActive(bowl.foodLevel <= 0.05f);
    }

    public void AddLitterClump(DecorItem box)
    {
        if (box == null || box.clumpGos == null || box.litterClumps >= 3) return;
        for (int i = 0; i < box.clumpGos.Length; i++)
        {
            if (box.clumpGos[i] != null && !box.clumpGos[i].activeSelf)
            {
                box.clumpGos[i].SetActive(true);
                break;
            }
        }
        RecountClumps(box);
    }

    public int ScoopAllLitter()
    {
        int cleaned = 0;
        for (int i = 0; i < Items.Count; i++)
        {
            if (Items[i].type == "litter_box" && Items[i].litterClumps > 0)
            {
                cleaned += Items[i].litterClumps;
                Items[i].litterClumps = 0;
                if (Items[i].clumpGos != null)
                    for (int k = 0; k < Items[i].clumpGos.Length; k++)
                        if (Items[i].clumpGos[k] != null) Items[i].clumpGos[k].SetActive(false);
                RecountClumps(Items[i]);
            }
        }
        return cleaned;
    }

    public void SyncHpaObstacles()
    {
        cachedObs.Clear();
        for (int i = 0; i < Items.Count; i++)
        {
            var it = Items[i];
            if (it.root == null || it.meta.walkableFloor) continue;
            var p = it.root.transform.position;
            float sc = currentDecorScale;
            if (it.meta.isCircle)
            {
                float r = it.meta.r * sc;
                cachedObs.Add(new RoomDefinitions.ObstacleDef
                {
                    name = it.meta.name, isCircle = true, x = p.x, z = p.z, r = r,
                    minX = p.x - r, maxX = p.x + r, minZ = p.z - r, maxZ = p.z + r,
                    minY = 0f, maxY = it.meta.height * sc, topY = it.meta.height * sc
                });
            }
            else
            {
                float hx = it.meta.hx * sc, hz = it.meta.hz * sc;
                cachedObs.Add(new RoomDefinitions.ObstacleDef
                {
                    name = it.meta.name, isCircle = false, x = p.x, z = p.z,
                    minX = p.x - hx, maxX = p.x + hx, minZ = p.z - hz, maxZ = p.z + hz,
                    minY = 0f, maxY = it.meta.height * sc, topY = it.meta.height * sc
                });
            }
        }
        if (HpaPathfinder.Instance != null && RoomManager.Instance != null && RoomManager.Instance.ActiveSpec != null)
        {
            HpaPathfinder.Instance.BakeRoom(RoomManager.Instance.ActiveSpec, cachedObs);
        }
    }

    void Update()
    {
        float dt = Time.deltaTime;
        float t = Time.time;
        Camera cam = Camera.main;
        float pulse = 0.92f + Mathf.Sin(t * 6.0f) * 0.12f;
        for (int i = 0; i < Items.Count; i++)
        {
            var it = Items[i];
            if (it.toySpinNode != null && it.toySpinVel > 0.05f)
            {
                it.toySpinNode.Rotate(it.toySpinVel * dt * 60f, 0f, 0f, Space.Self);
                it.toySpinVel = Mathf.MoveTowards(it.toySpinVel, 0f, dt * 3.2f);
            }
            if (scoopHighlight && it.clumpRingGos != null)
            {
                for (int k = 0; k < it.clumpRingGos.Length; k++)
                    if (it.clumpRingGos[k] != null && it.clumpRingGos[k].activeSelf)
                        it.clumpRingGos[k].transform.localScale = new Vector3(pulse, 1f, pulse);
            }
            if (cam != null)
            {
                if (it.dirtyBadge != null && it.dirtyBadge.gameObject.activeSelf)
                {
                    var lp = it.dirtyBadge.localPosition;
                    lp.y = 0.52f + Mathf.Sin(t * 4.2f) * 0.035f;
                    it.dirtyBadge.localPosition = lp;
                    it.dirtyBadge.rotation = Quaternion.LookRotation(it.dirtyBadge.position - cam.transform.position);
                }
                if (it.emptyBadge != null && it.emptyBadge.gameObject.activeSelf)
                {
                    var lp = it.emptyBadge.localPosition;
                    lp.y = 0.44f + Mathf.Sin(t * 4.5f) * 0.035f;
                    it.emptyBadge.localPosition = lp;
                    it.emptyBadge.rotation = Quaternion.LookRotation(it.emptyBadge.position - cam.transform.position);
                }
            }
        }
    }

    string LayoutPath(string roomId) => Path.Combine(Application.persistentDataPath, "decor_" + roomId + ".json");

    string SerializeLayout()
    {
        var sl = new SavedLayout();
        for (int i = 0; i < Items.Count; i++)
        {
            if (Items[i].root == null) continue;
            var p = Items[i].root.transform.position;
            sl.items.Add(new SavedItem { type = Items[i].type, x = p.x, z = p.z, rotY = Items[i].root.transform.eulerAngles.y });
        }
        return JsonUtility.ToJson(sl);
    }

    void SaveToDisk()
    {
        try { File.WriteAllText(LayoutPath(currentRoomId), SerializeLayout()); }
        catch { /* ignore IO errors on read-only environments */ }
    }

    bool LoadFromDisk(string roomId)
    {
        try
        {
            string p = LayoutPath(roomId);
            if (!File.Exists(p)) return false;
            RestoreFromJson(File.ReadAllText(p));
            return Items.Count > 0;
        }
        catch { return false; }
    }

    void RestoreFromJson(string json)
    {
        ClearAllItems(false);
        var sl = JsonUtility.FromJson<SavedLayout>(json);
        if (sl == null || sl.items == null) return;
        for (int i = 0; i < sl.items.Count; i++)
        {
            var si = sl.items[i];
            AddItem(si.type, si.x, si.z, si.rotY, false);
        }
    }
}
