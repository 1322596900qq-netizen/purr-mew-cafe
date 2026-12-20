using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

// 100% Web-parity 3D Cat Outfit System (mirrors web/js/cat_outfits.js + packs 1-4).
// Loads pre-imported native Unity .pmoutfit prefabs from Resources/Outfits/<id>,
// binds SkinnedMeshRenderer shells directly to each cat's 22 bones + 4 pose blendshapes,
// mounts sculpted 3D accessories onto anatomical bones, and animates wings/antennae/swingers.
public class CatOutfitSystem : MonoBehaviour
{
    public static CatOutfitSystem Instance { get; private set; }

    class WearState
    {
        public string outfitId = "none";
        public readonly List<GameObject> roots = new List<GameObject>();
        public readonly List<SkinnedMeshRenderer> shells = new List<SkinnedMeshRenderer>();
        public readonly List<OutfitAnimPivot> pivots = new List<OutfitAnimPivot>();
        public float dizzyTimer;
        public float dizzyDuration;
    }

    readonly Dictionary<RiggedCatController, WearState> worn = new Dictionary<RiggedCatController, WearState>();
    readonly Dictionary<string, GameObject> prefabCache = new Dictionary<string, GameObject>();

    // Left-right shake tracking (JS trackCatShake)
    RiggedCatController shakeCat;
    float shakeLastX;
    int shakeLastDir;
    int shakeSwings;
    float shakeLastSwingTime;
    float shakeCooldown;

    void Awake()
    {
        Instance = this;
    }

    void OnDestroy()
    {
        if (Instance == this) Instance = null;
    }

    public static CatOutfitSystem Ensure()
    {
        if (Instance != null) return Instance;
        var go = new GameObject("CatOutfitSystem");
        return go.AddComponent<CatOutfitSystem>();
    }

    public string GetOutfit(RiggedCatController cat)
    {
        WearState st;
        if (cat != null && worn.TryGetValue(cat, out st)) return st.outfitId;
        return "none";
    }

    public void ClearOutfit(RiggedCatController cat)
    {
        if (cat == null) return;
        WearState st;
        if (worn.TryGetValue(cat, out st))
        {
            DestroyRoots(st);
            st.outfitId = "none";
            st.dizzyTimer = 0f;
            cat.dizzyTimer = 0f;
        }
    }

    public void SetOutfit(RiggedCatController cat, string outfitId)
    {
        if (cat == null) return;
        if (string.IsNullOrEmpty(outfitId)) outfitId = "none";
        if (!CatOutfitCatalog.IndexById.ContainsKey(outfitId)) outfitId = "none";

        WearState st;
        if (!worn.TryGetValue(cat, out st))
        {
            st = new WearState();
            worn[cat] = st;
        }
        if (st.outfitId == outfitId && (outfitId == "none" || st.roots.Count > 0)) return;

        DestroyRoots(st);
        st.outfitId = outfitId;
        if (outfitId == "none") return;

        BuildOutfitFromPrefab(cat, st, outfitId);
    }

    GameObject LoadOutfitPrefab(string outfitId)
    {
        GameObject prefab;
        if (prefabCache.TryGetValue(outfitId, out prefab)) return prefab;
        prefab = Resources.Load<GameObject>("Outfits/" + outfitId);
        prefabCache[outfitId] = prefab;
        return prefab;
    }

    void BuildOutfitFromPrefab(RiggedCatController cat, WearState st, string outfitId)
    {
        var prefab = LoadOutfitPrefab(outfitId);
        if (prefab == null)
        {
            Debug.LogWarning("[CatOutfitSystem] Missing outfit prefab Resources/Outfits/" + outfitId);
            return;
        }

        var bodySmr = cat.bodyRenderer;
        if (bodySmr == null)
        {
            Debug.LogWarning("[CatOutfitSystem] Cat has no bodyRenderer: " + cat.name);
            return;
        }

        var inst = Instantiate(prefab);
        inst.name = "OutfitInstance_" + outfitId;

        // 0. 节点指令解析（本工程脚本序列化不可靠，服装资产改用名字里的指令携带元数据）
        //    SHELL:<matIndex> / MOUNT:<boneName> / ANIM:<kind>,<side>,<axis>,<base>,<phase>,<ex>,<ey>,<ez>
        Transform catMeshParent = bodySmr.transform.parent != null ? bodySmr.transform.parent : cat.transform;

        var allNodes = inst.GetComponentsInChildren<Transform>(true);

        // 1. 服装壳层：由 MeshFilter/MeshRenderer 还原成 SkinnedMeshRenderer 绑到 22 根骨骼
        for (int i = 0; i < allNodes.Length; i++)
        {
            var node = allNodes[i];
            if (GetDirective(node.name, "SHELL:") == null) continue;
            var mf = node.GetComponent<MeshFilter>();
            var mr = node.GetComponent<MeshRenderer>();
            if (mf == null || mf.sharedMesh == null) continue;

            var shellGo = new GameObject(CleanNodeName(node.name));
            shellGo.transform.SetParent(catMeshParent, false);
            shellGo.transform.localPosition = Vector3.zero;
            shellGo.transform.localRotation = Quaternion.identity;
            shellGo.transform.localScale = Vector3.one;

            var smr = shellGo.AddComponent<SkinnedMeshRenderer>();
            smr.sharedMesh = mf.sharedMesh;
            smr.bones = bodySmr.bones;
            smr.rootBone = bodySmr.rootBone;
            if (mr != null && mr.sharedMaterial != null) smr.sharedMaterial = mr.sharedMaterial;
            smr.shadowCastingMode = ShadowCastingMode.On;
            smr.receiveShadows = true;
            smr.updateWhenOffscreen = true;

            st.roots.Add(shellGo);
            st.shells.Add(smr);
        }

        // 2. 骨骼挂件：MOUNT:<boneName> 的节点整体挂到对应骨骼（保留局部 TRS）
        for (int i = 0; i < allNodes.Length; i++)
        {
            var node = allNodes[i];
            var boneName = GetDirective(node.name, "MOUNT:");
            if (boneName == null) continue;
            Transform targetBone = cat.GetBone(boneName.Trim());
            if (targetBone == null) continue;

            Vector3 lp = node.localPosition;
            Quaternion lr = node.localRotation;
            Vector3 ls = node.localScale;
            node.SetParent(targetBone, false);
            node.localPosition = lp;
            node.localRotation = lr;
            node.localScale = ls;

            st.roots.Add(node.gameObject);
        }

        // 3. 摆动枢轴：ANIM: 指令 -> 运行时添加 OutfitAnimPivot（不依赖资产序列化）
        for (int i = 0; i < allNodes.Length; i++)
        {
            var node = allNodes[i];
            var anim = GetDirective(node.name, "ANIM:");
            if (anim == null) continue;
            var f = anim.Split(',');
            if (f.Length < 8) continue;
            var ap = node.gameObject.AddComponent<OutfitAnimPivot>();
            ap.kind = f[0];
            ap.side = ParseF(f[1], 1f);
            ap.axis = f[2];
            ap.baseVal = ParseF(f[3], 0f);
            ap.phase = ParseF(f[4], 0f);
            ap.baseEulerThree = new Vector3(ParseF(f[5], 0f), ParseF(f[6], 0f), ParseF(f[7], 0f));
            st.pivots.Add(ap);
        }

        // 4. 兼容旧资产：仍带 OutfitShellMarker / OutfitBoneMount 的 prefab
        Transform catMeshParentLegacy = catMeshParent;
        var markers = inst.GetComponentsInChildren<OutfitShellMarker>(true);
        for (int i = 0; i < markers.Length; i++)
        {
            var m = markers[i];
            if (m == null || m.shellMesh == null) continue;
            var shellGo = new GameObject(m.gameObject.name);
            shellGo.transform.SetParent(catMeshParentLegacy, false);
            shellGo.transform.localPosition = Vector3.zero;
            shellGo.transform.localRotation = Quaternion.identity;
            shellGo.transform.localScale = Vector3.one;

            var smr = shellGo.AddComponent<SkinnedMeshRenderer>();
            smr.sharedMesh = m.shellMesh;
            smr.bones = bodySmr.bones;
            smr.rootBone = bodySmr.rootBone;
            if (m.shellMaterial != null) smr.sharedMaterial = m.shellMaterial;
            smr.shadowCastingMode = ShadowCastingMode.On;
            smr.receiveShadows = true;
            smr.updateWhenOffscreen = true;

            st.roots.Add(shellGo);
            st.shells.Add(smr);
        }

        var mounts = inst.GetComponentsInChildren<OutfitBoneMount>(true);
        for (int i = 0; i < mounts.Length; i++)
        {
            var mount = mounts[i];
            if (mount == null) continue;
            Transform targetBone = cat.GetBone(mount.boneName);
            if (targetBone == null) continue;
            Vector3 lp = mount.transform.localPosition;
            Quaternion lr = mount.transform.localRotation;
            Vector3 ls = mount.transform.localScale;
            mount.transform.SetParent(targetBone, false);
            mount.transform.localPosition = lp;
            mount.transform.localRotation = lr;
            mount.transform.localScale = ls;
            st.roots.Add(mount.gameObject);
        }

        Destroy(inst);

        // Immediately sync current pose blendshapes so there is no 1-frame pop
        SyncBlendshapes(cat, st);
    }

    // 节点名格式：<显示名>#SHELL:<matIndex>#MOUNT:<bone>#ANIM:...
    static string CleanNodeName(string raw)
    {
        int k = raw.IndexOf('#');
        return k > 0 ? raw.Substring(0, k) : raw;
    }

    static string GetDirective(string raw, string prefix)
    {
        int k = raw.IndexOf('#' + prefix, System.StringComparison.Ordinal);
        if (k < 0) return null;
        int start = k + 1 + prefix.Length;
        int end = raw.IndexOf('#', start);
        return end < 0 ? raw.Substring(start) : raw.Substring(start, end - start);
    }

    static float ParseF(string s, float fallback)
    {
        float v;
        return float.TryParse(s, System.Globalization.NumberStyles.Float,
            System.Globalization.CultureInfo.InvariantCulture, out v) ? v : fallback;
    }

    public void TriggerDizzy(RiggedCatController cat, float durationSec = 4.2f)
    {
        if (cat == null) return;
        WearState st;
        if (!worn.TryGetValue(cat, out st))
        {
            st = new WearState();
            worn[cat] = st;
        }
        st.dizzyDuration = durationSec > 0f ? durationSec : 4.2f;
        st.dizzyTimer = st.dizzyDuration;
        cat.dizzyTimer = st.dizzyTimer;
        cat.SpawnDizzyBubble(st.dizzyDuration);
    }

    public void TrackShake(RiggedCatController cat, float clientX)
    {
        if (cat == null) return;
        float now = Time.unscaledTime;
        if (now < shakeCooldown) return;
        if (shakeCat != cat)
        {
            shakeCat = cat;
            shakeLastX = clientX;
            shakeLastDir = 0;
            shakeSwings = 0;
            shakeLastSwingTime = now;
            return;
        }
        if (now - shakeLastSwingTime > 0.85f)
        {
            shakeSwings = 0;
            shakeLastDir = 0;
        }
        float dx = clientX - shakeLastX;
        if (Mathf.Abs(dx) >= 14f)
        {
            int dir = dx > 0f ? 1 : -1;
            if (shakeLastDir != 0 && dir != shakeLastDir)
            {
                shakeSwings++;
                shakeLastSwingTime = now;
                if (shakeSwings >= 3)
                {
                    TriggerDizzy(cat, 4.2f);
                    shakeSwings = 0;
                    shakeCooldown = now + 2.2f;
                }
            }
            shakeLastDir = dir;
            shakeLastX = clientX;
        }
    }

    // Exact RH Three.js XYZ Euler (radians) -> LH Unity Quaternion under x' = -x
    static Quaternion ThreeEulerToUnity(Vector3 rad)
    {
        return Quaternion.AngleAxis(rad.x * Mathf.Rad2Deg, Vector3.right)
             * Quaternion.AngleAxis(-rad.y * Mathf.Rad2Deg, Vector3.up)
             * Quaternion.AngleAxis(-rad.z * Mathf.Rad2Deg, Vector3.forward);
    }

    void Update()
    {
        float dt = Mathf.Min(Time.deltaTime, 0.1f);
        float t = Time.time;
        foreach (var kv in worn)
        {
            var cat = kv.Key;
            var st = kv.Value;
            if (cat == null) continue;

            bool moving = cat.mode == RiggedCatController.CatMode.Walk || cat.mode == RiggedCatController.CatMode.Call;

            for (int i = 0; i < st.pivots.Count; i++)
            {
                var p = st.pivots[i];
                if (p == null) continue;
                Vector3 e = p.baseEulerThree;
                if (p.kind == "wing")
                {
                    float amp = moving ? 0.16f : 0.06f;
                    float freq = moving ? 10.5f : 3.2f;
                    e.z = p.baseVal + p.side * Mathf.Sin(t * freq) * amp;
                    p.transform.localRotation = ThreeEulerToUnity(e);
                }
                else if (p.kind == "antenna")
                {
                    float ampA = moving ? 0.11f : 0.04f;
                    e.x = Mathf.Sin(t * 5.2f) * ampA;
                    e.z = Mathf.Cos(t * 4.1f) * ampA * 0.7f * p.side;
                    p.transform.localRotation = ThreeEulerToUnity(e);
                }
                else if (p.kind == "swinger")
                {
                    float ampS = moving ? 0.22f : 0.08f;
                    float freqS = moving ? 7.5f : 2.6f;
                    float val = p.baseVal + Mathf.Sin(t * freqS + p.phase) * ampS;
                    if (p.axis == "y") e.y = val;
                    else if (p.axis == "z") e.z = val;
                    else e.x = val;
                    p.transform.localRotation = ThreeEulerToUnity(e);
                }
            }

            if (st.dizzyTimer > 0f)
            {
                st.dizzyTimer -= dt;
                if (st.dizzyTimer <= 0f)
                {
                    st.dizzyTimer = 0f;
                    cat.dizzyTimer = 0f;
                }
                else
                {
                    cat.dizzyTimer = st.dizzyTimer;
                }
            }
        }
    }

    void LateUpdate()
    {
        foreach (var kv in worn)
        {
            if (kv.Key != null && kv.Value != null && kv.Value.shells.Count > 0)
            {
                SyncBlendshapes(kv.Key, kv.Value);
            }
        }
    }

    static void SyncBlendshapes(RiggedCatController cat, WearState st)
    {
        var body = cat.bodyRenderer;
        if (body == null || body.sharedMesh == null) return;
        int bodyCount = body.sharedMesh.blendShapeCount;
        for (int s = 0; s < st.shells.Count; s++)
        {
            var smr = st.shells[s];
            if (smr == null || smr.sharedMesh == null) continue;
            int cnt = Mathf.Min(bodyCount, smr.sharedMesh.blendShapeCount);
            for (int m = 0; m < cnt; m++)
            {
                smr.SetBlendShapeWeight(m, body.GetBlendShapeWeight(m));
            }
        }
    }

    void DestroyRoots(WearState st)
    {
        for (int i = 0; i < st.roots.Count; i++)
        {
            if (st.roots[i] != null) Destroy(st.roots[i]);
        }
        st.roots.Clear();
        st.shells.Clear();
        st.pivots.Clear();
    }
}
