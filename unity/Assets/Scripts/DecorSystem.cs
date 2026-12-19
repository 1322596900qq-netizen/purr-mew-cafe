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
        public int litterClumps; // 0..3
        public GameObject[] clumpGos;
        public Transform toySpinNode;
        public float toySpinVel;
        public Light extraLight;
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
            var baseGo = GameObject.CreatePrimitive(PrimitiveType.Cube);
            baseGo.transform.SetParent(item.root.transform, false);
            baseGo.transform.localPosition = new Vector3(0, 0.04f, 0);
            baseGo.transform.localScale = new Vector3(0.56f, 0.08f, 0.30f);
            SetSolidColor(baseGo, new Color(0.78f, 0.61f, 0.42f));

            var bowlL = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            bowlL.transform.SetParent(item.root.transform, false);
            bowlL.transform.localPosition = new Vector3(-0.14f, 0.095f, 0);
            bowlL.transform.localScale = new Vector3(0.22f, 0.035f, 0.22f);
            SetSolidColor(bowlL, new Color(0.98f, 0.97f, 0.94f));

            var bowlR = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            bowlR.transform.SetParent(item.root.transform, false);
            bowlR.transform.localPosition = new Vector3(0.14f, 0.095f, 0);
            bowlR.transform.localScale = new Vector3(0.22f, 0.035f, 0.22f);
            SetSolidColor(bowlR, new Color(0.50f, 0.82f, 0.96f));

            var kibble = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            kibble.transform.SetParent(item.root.transform, false);
            kibble.transform.localPosition = new Vector3(-0.14f, 0.115f, 0);
            kibble.transform.localScale = new Vector3(0.18f, 0.09f, 0.18f);
            SetSolidColor(kibble, new Color(0.54f, 0.34f, 0.16f));
            item.kibbleMound = kibble.transform;
            item.foodLevel = 1.0f;
            AttachHitTags(item);
            return;
        }
        if (item.type == "litter_box")
        {
            var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
            box.transform.SetParent(item.root.transform, false);
            box.transform.localPosition = new Vector3(0, 0.11f, 0);
            box.transform.localScale = new Vector3(0.68f, 0.22f, 0.52f);
            SetSolidColor(box, new Color(0.95f, 0.92f, 0.86f));

            var sand = GameObject.CreatePrimitive(PrimitiveType.Cube);
            sand.transform.SetParent(item.root.transform, false);
            sand.transform.localPosition = new Vector3(0, 0.19f, 0);
            sand.transform.localScale = new Vector3(0.60f, 0.06f, 0.44f);
            SetSolidColor(sand, new Color(0.86f, 0.81f, 0.72f));

            item.clumpGos = new GameObject[3];
            Vector3[] offsets = { new Vector3(-0.15f, 0.24f, 0.06f), new Vector3(0.14f, 0.24f, -0.05f), new Vector3(0.02f, 0.24f, 0.10f) };
            for (int i = 0; i < 3; i++)
            {
                var cl = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                cl.name = "LitterClump_" + i;
                cl.transform.SetParent(item.root.transform, false);
                cl.transform.localPosition = offsets[i];
                cl.transform.localScale = new Vector3(0.14f, 0.09f, 0.12f);
                SetSolidColor(cl, new Color(0.54f, 0.41f, 0.27f));
                var cTag = cl.AddComponent<DecorHitTag>();
                cTag.item = item;
                cTag.clumpIndex = i;
                cl.SetActive(false);
                item.clumpGos[i] = cl;
            }
            AttachHitTags(item);
            return;
        }
        if (item.type == "scratch_ball")
        {
            var stand = GameObject.CreatePrimitive(PrimitiveType.Cube);
            stand.transform.SetParent(item.root.transform, false);
            stand.transform.localPosition = new Vector3(0, 0.03f, 0);
            stand.transform.localScale = new Vector3(0.36f, 0.06f, 0.34f);
            SetSolidColor(stand, new Color(0.78f, 0.61f, 0.42f));

            var ball = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            ball.transform.SetParent(item.root.transform, false);
            ball.transform.localPosition = new Vector3(0, 0.20f, 0);
            ball.transform.localScale = Vector3.one * 0.28f;
            SetSolidColor(ball, new Color(0.85f, 0.75f, 0.58f));
            item.toySpinNode = ball.transform;
            AttachHitTags(item);
            return;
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

    static void RecountClumps(DecorItem box)
    {
        int n = 0;
        if (box.clumpGos != null)
            for (int i = 0; i < box.clumpGos.Length; i++)
                if (box.clumpGos[i] != null && box.clumpGos[i].activeSelf) n++;
        box.litterClumps = n;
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
        if (bowl.kibbleMound == null) return;
        bowl.kibbleMound.gameObject.SetActive(bowl.foodLevel > 0.03f);
        float s = Mathf.Lerp(0.35f, 1.0f, bowl.foodLevel);
        bowl.kibbleMound.localScale = new Vector3(0.18f * s, 0.09f * s, 0.18f * s);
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
        for (int i = 0; i < Items.Count; i++)
        {
            var it = Items[i];
            if (it.toySpinNode != null && it.toySpinVel > 0.05f)
            {
                it.toySpinNode.Rotate(it.toySpinVel * dt * 60f, 0f, 0f);
                it.toySpinVel = Mathf.MoveTowards(it.toySpinVel, 0f, dt * 3.5f);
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
