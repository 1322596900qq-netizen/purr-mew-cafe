using System.Collections.Generic;
using UnityEngine;

// Incremental C# port of web/js/cat_outfits.js (+ packs 1-4).
// Unity base from 反重力 already has 22-bone rigged cats; this layer attaches
// procedural bone-parented outfit proxies (not a full Three.js skinned-shell clone).
// Catalog IDs match JS. Mushroom limbs use the replacement-zip thicker sleeve/bootie params.
public class CatOutfitSystem : MonoBehaviour
{
    public static CatOutfitSystem Instance { get; private set; }

    class WearState
    {
        public string outfitId = "none";
        public readonly List<GameObject> roots = new List<GameObject>();
        public readonly List<WingAnim> wings = new List<WingAnim>();
        public readonly List<SwingAnim> swingers = new List<SwingAnim>();
        public float dizzyTimer;
        public float dizzyDuration;
    }

    struct WingAnim
    {
        public Transform pivot;
        public float side;
        public float baseRotZ;
    }

    struct SwingAnim
    {
        public Transform pivot;
        public float baseZ;
        public float phase;
    }

    readonly Dictionary<RiggedCatController, WearState> worn = new Dictionary<RiggedCatController, WearState>();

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
        DestroyRoots(st);
        st.outfitId = outfitId;
        st.wings.Clear();
        st.swingers.Clear();
        if (outfitId == "none") return;
        BuildOutfit(cat, st, outfitId);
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
            for (int i = 0; i < st.wings.Count; i++)
            {
                var w = st.wings[i];
                if (w.pivot == null) continue;
                float amp = moving ? 0.16f : 0.06f;
                float freq = moving ? 10.5f : 3.2f;
                float flap = Mathf.Sin(t * freq) * amp;
                var e = w.pivot.localEulerAngles;
                w.pivot.localRotation = Quaternion.Euler(e.x, e.y, (w.baseRotZ + w.side * flap) * Mathf.Rad2Deg);
            }
            for (int i = 0; i < st.swingers.Count; i++)
            {
                var s = st.swingers[i];
                if (s.pivot == null) continue;
                float ampS = moving ? 0.22f : 0.08f;
                float freqS = moving ? 7.5f : 2.6f;
                s.pivot.localRotation = Quaternion.Euler(0f, 0f, (s.baseZ + Mathf.Sin(t * freqS + s.phase) * ampS) * Mathf.Rad2Deg);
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

    void DestroyRoots(WearState st)
    {
        for (int i = 0; i < st.roots.Count; i++)
        {
            if (st.roots[i] != null) Destroy(st.roots[i]);
        }
        st.roots.Clear();
    }

    void BuildOutfit(RiggedCatController cat, WearState st, string id)
    {
        switch (id)
        {
            case "bee": BuildBee(cat, st); break;
            case "mcd": BuildMcd(cat, st); break;
            case "mushroom": BuildMushroom(cat, st); break;
            case "toothless": BuildDragon(cat, st, id, new Color(0.07f, 0.07f, 0.09f), new Color(0.56f, 0.84f, 0.16f), true); break;
            case "light_fury": BuildDragon(cat, st, id, new Color(0.96f, 0.93f, 0.89f), new Color(0.49f, 0.75f, 0.93f), false); break;
            case "santa": BuildSanta(cat, st); break;
            case "green_dino": BuildGreenDino(cat, st); break;
            case "bat_spider": BuildBatSpider(cat, st); break;
            case "royal_king": BuildRoyalKing(cat, st); break;
            case "xmas_tree_hoodie": BuildXmasTreeHoodie(cat, st); break;
            case "vampire": BuildVampire(cat, st); break;
            case "nun": BuildNun(cat, st); break;
            case "purple_witch":
            case "pumpkin_witch":
            case "star_moon_witch":
            case "slytherin":
            case "star_wizard":
                BuildWitchFamily(cat, st, id); break;
            default:
                BuildGenericCostume(cat, st, id); break;
        }
    }

    // ---------- helpers ----------
    static Material Mat(Color c, float roughness = 0.7f)
    {
        var sh = Shader.Find("Standard");
        if (sh == null) sh = Shader.Find("Universal Render Pipeline/Lit");
        if (sh == null) sh = Shader.Find("Diffuse");
        var m = new Material(sh);
        m.color = c;
        if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", 1f - roughness);
        if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0.05f);
        return m;
    }

    static GameObject Prim(PrimitiveType type, string name, Transform parent, Vector3 localPos, Vector3 localScale, Material mat, Vector3? localEuler = null)
    {
        var go = GameObject.CreatePrimitive(type);
        go.name = name;
        Object.Destroy(go.GetComponent<Collider>());
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        go.transform.localScale = localScale;
        if (localEuler.HasValue) go.transform.localEulerAngles = localEuler.Value;
        var mr = go.GetComponent<MeshRenderer>();
        mr.sharedMaterial = mat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
        return go;
    }

    void Track(WearState st, GameObject go)
    {
        if (go != null) st.roots.Add(go);
    }

    Transform Bone(RiggedCatController cat, string name)
    {
        return cat != null ? cat.GetBone(name) : null;
    }

    // ---------- builders ----------
    void BuildBee(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var chest = Bone(cat, "spine_chest");
        var yellow = Mat(new Color(1f, 0.85f, 0.15f));
        var black = Mat(new Color(0.12f, 0.1f, 0.08f));
        var wingMat = Mat(new Color(0.85f, 0.95f, 1f, 0.55f), 0.3f);

        if (head != null)
        {
            var hood = new GameObject("outfit_bee_hood");
            hood.transform.SetParent(head, false);
            Track(st, hood);
            Prim(PrimitiveType.Sphere, "hood", hood.transform, new Vector3(0f, 0.06f, 0.02f), new Vector3(0.22f, 0.18f, 0.22f), yellow);
            for (int s = -1; s <= 1; s += 2)
            {
                var pivot = new GameObject("antenna_" + s);
                pivot.transform.SetParent(hood.transform, false);
                pivot.transform.localPosition = new Vector3(s * 0.05f, 0.14f, 0.02f);
                Prim(PrimitiveType.Cylinder, "stick", pivot.transform, new Vector3(0f, 0.05f, 0f), new Vector3(0.012f, 0.05f, 0.012f), black);
                Prim(PrimitiveType.Sphere, "tip", pivot.transform, new Vector3(0f, 0.11f, 0f), Vector3.one * 0.035f, black);
            }
        }
        if (chest != null)
        {
            var vest = Prim(PrimitiveType.Capsule, "outfit_bee_vest", chest, new Vector3(0f, 0.02f, 0.02f), new Vector3(0.2f, 0.12f, 0.16f), yellow);
            Track(st, vest);
            Prim(PrimitiveType.Cube, "stripe1", vest.transform, new Vector3(0f, 0.02f, 0.09f), new Vector3(0.18f, 0.03f, 0.02f), black);
            Prim(PrimitiveType.Cube, "stripe2", vest.transform, new Vector3(0f, -0.03f, 0.09f), new Vector3(0.18f, 0.03f, 0.02f), black);

            var wings = new GameObject("outfit_bee_wings");
            wings.transform.SetParent(chest, false);
            wings.transform.localPosition = new Vector3(0f, 0.06f, -0.06f);
            Track(st, wings);
            for (int s = -1; s <= 1; s += 2)
            {
                var pivot = new GameObject("wingPivot_" + s);
                pivot.transform.SetParent(wings.transform, false);
                pivot.transform.localPosition = new Vector3(s * 0.06f, 0f, 0f);
                Prim(PrimitiveType.Sphere, "wing", pivot.transform, new Vector3(s * 0.05f, 0.02f, 0f), new Vector3(0.1f, 0.02f, 0.14f), wingMat);
                st.wings.Add(new WingAnim { pivot = pivot.transform, side = s, baseRotZ = s * 0.2f });
            }
        }
    }

    void BuildMcd(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var chest = Bone(cat, "spine_chest");
        var red = Mat(new Color(0.86f, 0.12f, 0.14f));
        var white = Mat(Color.white);
        var yellow = Mat(new Color(1f, 0.78f, 0.1f));
        if (head != null)
        {
            var hat = new GameObject("outfit_mcd_hat");
            hat.transform.SetParent(head, false);
            Track(st, hat);
            Prim(PrimitiveType.Cylinder, "cap", hat.transform, new Vector3(0f, 0.12f, 0f), new Vector3(0.16f, 0.04f, 0.16f), red);
            Prim(PrimitiveType.Cube, "visor", hat.transform, new Vector3(0f, 0.09f, 0.08f), new Vector3(0.14f, 0.01f, 0.06f), red);
            Prim(PrimitiveType.Cube, "M", hat.transform, new Vector3(0f, 0.13f, 0.09f), new Vector3(0.07f, 0.05f, 0.01f), yellow);
        }
        if (chest != null)
        {
            var body = Prim(PrimitiveType.Capsule, "outfit_mcd_body", chest, new Vector3(0f, 0.0f, 0.02f), new Vector3(0.18f, 0.14f, 0.14f), white);
            Track(st, body);
            Prim(PrimitiveType.Cube, "bib", body.transform, new Vector3(0f, 0.05f, 0.08f), new Vector3(0.1f, 0.08f, 0.02f), white);
            Prim(PrimitiveType.Cube, "strapL", body.transform, new Vector3(-0.06f, -0.02f, 0.07f), new Vector3(0.03f, 0.14f, 0.02f), red);
            Prim(PrimitiveType.Cube, "strapR", body.transform, new Vector3(0.06f, -0.02f, 0.07f), new Vector3(0.03f, 0.14f, 0.02f), red);
        }
    }

    // Replacement-zip mushroom: thicker plush limbs (offset ~0.058+) and larger booties (~0.038).
    void BuildMushroom(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var chest = Bone(cat, "spine_chest");
        var mid = Bone(cat, "spine_mid");
        var cream = Mat(new Color(0.96f, 0.92f, 0.82f), 0.92f);
        var brown = Mat(new Color(0.45f, 0.24f, 0.12f), 0.9f);
        var spot = Mat(new Color(0.92f, 0.88f, 0.78f), 0.85f);

        if (head != null)
        {
            var cap = new GameObject("outfit_mushroom_cap");
            cap.transform.SetParent(head, false);
            Track(st, cap);
            Prim(PrimitiveType.Sphere, "umbrella", cap.transform, new Vector3(0f, 0.14f, 0.01f), new Vector3(0.42f, 0.18f, 0.42f), brown);
            Prim(PrimitiveType.Sphere, "spot1", cap.transform, new Vector3(0.1f, 0.18f, 0.08f), Vector3.one * 0.08f, spot);
            Prim(PrimitiveType.Sphere, "spot2", cap.transform, new Vector3(-0.12f, 0.16f, -0.05f), Vector3.one * 0.07f, spot);
            Prim(PrimitiveType.Sphere, "spot3", cap.transform, new Vector3(0.02f, 0.2f, -0.1f), Vector3.one * 0.06f, spot);
        }

        Transform bodyParent = mid != null ? mid : chest;
        if (bodyParent != null)
        {
            // Fat creamy stem/onesie — plump torso
            var stem = Prim(PrimitiveType.Capsule, "outfit_mushroom_stem", bodyParent, new Vector3(0f, 0.02f, 0.02f), new Vector3(0.28f, 0.16f, 0.24f), cream);
            Track(st, stem);

            // Thicker plush limb sleeves (replacement zip): scale ~0.058 base vs older ~0.034
            string[] limbBones = { "FL_upper", "FR_upper", "BL_upper", "BR_upper", "FL_lower", "FR_lower", "BL_lower", "BR_lower" };
            for (int i = 0; i < limbBones.Length; i++)
            {
                var b = Bone(cat, limbBones[i]);
                if (b == null) continue;
                float thick = limbBones[i].Contains("upper") ? 0.058f * 2.2f : 0.058f * 1.8f;
                var sleeve = Prim(PrimitiveType.Capsule, "outfit_mushroom_sleeve_" + limbBones[i], b,
                    new Vector3(0f, -0.03f, 0f), new Vector3(thick, 0.07f, thick), cream);
                Track(st, sleeve);
            }

            // Larger round chestnut booties (replacement zip offset ~0.038, bigger contact)
            string[] paws = { "FL_paw", "FR_paw", "BL_paw", "BR_paw" };
            for (int i = 0; i < paws.Length; i++)
            {
                var b = Bone(cat, paws[i]);
                if (b == null) continue;
                var boot = Prim(PrimitiveType.Sphere, "outfit_mushroom_bootie_" + paws[i], b,
                    new Vector3(0f, -0.02f, 0.01f), new Vector3(0.076f, 0.055f, 0.09f), brown);
                Track(st, boot);
            }
        }
    }

    void BuildDragon(RiggedCatController cat, WearState st, string id, Color body, Color eye, bool extraFins)
    {
        var head = Bone(cat, "head");
        var mid = Bone(cat, "spine_mid");
        var bodyMat = Mat(body, 0.75f);
        var eyeMat = Mat(eye, 0.35f);
        if (head != null)
        {
            var hood = new GameObject("outfit_" + id + "_hood");
            hood.transform.SetParent(head, false);
            Track(st, hood);
            Prim(PrimitiveType.Sphere, "hood", hood.transform, new Vector3(0f, 0.05f, 0.02f), new Vector3(0.24f, 0.2f, 0.24f), bodyMat);
            Prim(PrimitiveType.Sphere, "eyeL", hood.transform, new Vector3(-0.06f, 0.07f, 0.1f), new Vector3(0.05f, 0.06f, 0.02f), eyeMat);
            Prim(PrimitiveType.Sphere, "eyeR", hood.transform, new Vector3(0.06f, 0.07f, 0.1f), new Vector3(0.05f, 0.06f, 0.02f), eyeMat);
            for (int s = -1; s <= 1; s += 2)
            {
                Prim(PrimitiveType.Cube, "ear_" + s, hood.transform, new Vector3(s * 0.1f, 0.14f, -0.02f), new Vector3(0.04f, 0.1f, 0.02f), bodyMat, new Vector3(0f, 0f, s * -18f));
                if (extraFins)
                    Prim(PrimitiveType.Cube, "fin_" + s, hood.transform, new Vector3(s * 0.12f, 0.04f, 0f), new Vector3(0.02f, 0.06f, 0.08f), bodyMat);
            }
        }
        if (mid != null)
        {
            var wings = new GameObject("outfit_" + id + "_wings");
            wings.transform.SetParent(mid, false);
            wings.transform.localPosition = new Vector3(0f, 0.08f, -0.04f);
            Track(st, wings);
            for (int s = -1; s <= 1; s += 2)
            {
                var pivot = new GameObject("wingPivot_" + s);
                pivot.transform.SetParent(wings.transform, false);
                pivot.transform.localPosition = new Vector3(s * 0.07f, 0.02f, 0f);
                Prim(PrimitiveType.Cube, "wing", pivot.transform, new Vector3(s * 0.1f, 0f, 0f), new Vector3(0.18f, 0.02f, 0.14f), bodyMat);
                st.wings.Add(new WingAnim { pivot = pivot.transform, side = s, baseRotZ = s * 0.18f });
            }
        }
    }

    void BuildSanta(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var chest = Bone(cat, "spine_chest");
        var pelvis = Bone(cat, "root_pelvis");
        var red = Mat(new Color(0.75f, 0.1f, 0.12f));
        var white = Mat(new Color(0.95f, 0.95f, 0.95f), 0.95f);
        var black = Mat(new Color(0.08f, 0.08f, 0.08f));
        var gold = Mat(new Color(0.9f, 0.75f, 0.2f), 0.25f);
        if (head != null)
        {
            var hat = new GameObject("outfit_santa_hat");
            hat.transform.SetParent(head, false);
            Track(st, hat);
            Prim(PrimitiveType.Cylinder, "cone", hat.transform, new Vector3(0f, 0.14f, -0.02f), new Vector3(0.14f, 0.1f, 0.14f), red, new Vector3(15f, 0f, 0f));
            Prim(PrimitiveType.Sphere, "pom", hat.transform, new Vector3(0f, 0.26f, -0.06f), Vector3.one * 0.05f, white);
            Prim(PrimitiveType.Cylinder, "trim", hat.transform, new Vector3(0f, 0.08f, 0f), new Vector3(0.16f, 0.025f, 0.16f), white);
        }
        if (chest != null)
        {
            var coat = Prim(PrimitiveType.Capsule, "outfit_santa_coat", chest, new Vector3(0f, 0f, 0.02f), new Vector3(0.22f, 0.15f, 0.18f), red);
            Track(st, coat);
            Prim(PrimitiveType.Cube, "belt", coat.transform, new Vector3(0f, -0.02f, 0.1f), new Vector3(0.2f, 0.03f, 0.02f), black);
            Prim(PrimitiveType.Cube, "buckle", coat.transform, new Vector3(0f, -0.02f, 0.12f), new Vector3(0.04f, 0.035f, 0.02f), gold);
            Prim(PrimitiveType.Cube, "furTrim", coat.transform, new Vector3(0f, 0.08f, 0.1f), new Vector3(0.18f, 0.03f, 0.02f), white);
        }
        AddXmasTailBell(cat, st, pelvis);
    }

    void BuildGreenDino(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var mid = Bone(cat, "spine_mid");
        var green = Mat(new Color(0.45f, 0.72f, 0.28f), 0.88f);
        var cream = Mat(new Color(0.95f, 0.9f, 0.7f));
        if (mid != null)
        {
            var suit = Prim(PrimitiveType.Capsule, "outfit_green_dino", mid, new Vector3(0f, 0.02f, 0.02f), new Vector3(0.24f, 0.16f, 0.2f), green);
            Track(st, suit);
            for (int i = 0; i < 4; i++)
                Prim(PrimitiveType.Cube, "spike" + i, suit.transform, new Vector3(0f, 0.1f + i * 0.03f, -0.08f - i * 0.01f), new Vector3(0.03f, 0.05f, 0.03f), cream, new Vector3(-30f, 0f, 0f));
        }
        if (head != null)
        {
            var hood = Prim(PrimitiveType.Sphere, "outfit_dino_hood", head, new Vector3(0f, 0.05f, 0.02f), new Vector3(0.22f, 0.18f, 0.22f), green);
            Track(st, hood);
            Prim(PrimitiveType.Sphere, "eyeL", hood.transform, new Vector3(-0.05f, 0.05f, 0.1f), new Vector3(0.05f, 0.035f, 0.02f), Mat(new Color(0.1f, 0.1f, 0.1f)));
            Prim(PrimitiveType.Sphere, "eyeR", hood.transform, new Vector3(0.05f, 0.05f, 0.1f), new Vector3(0.05f, 0.035f, 0.02f), Mat(new Color(0.1f, 0.1f, 0.1f)));
        }
    }

    void BuildBatSpider(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var mid = Bone(cat, "spine_mid");
        var black = Mat(new Color(0.06f, 0.06f, 0.08f));
        var orange = Mat(new Color(0.94f, 0.41f, 0.07f));
        if (head != null)
        {
            var hat = new GameObject("outfit_bat_spider_hat");
            hat.transform.SetParent(head, false);
            Track(st, hat);
            Prim(PrimitiveType.Cylinder, "cone", hat.transform, new Vector3(0f, 0.16f, 0f), new Vector3(0.12f, 0.12f, 0.12f), black);
            Prim(PrimitiveType.Sphere, "pumpkin", hat.transform, new Vector3(0f, 0.1f, 0.08f), Vector3.one * 0.06f, orange);
            Prim(PrimitiveType.Sphere, "spider", hat.transform, new Vector3(0f, 0.28f, 0f), Vector3.one * 0.04f, orange);
        }
        if (mid != null)
        {
            var wings = new GameObject("outfit_bat_wings");
            wings.transform.SetParent(mid, false);
            Track(st, wings);
            for (int s = -1; s <= 1; s += 2)
            {
                var pivot = new GameObject("wing_" + s);
                pivot.transform.SetParent(wings.transform, false);
                pivot.transform.localPosition = new Vector3(s * 0.06f, 0.06f, -0.02f);
                Prim(PrimitiveType.Cube, "membrane", pivot.transform, new Vector3(s * 0.12f, 0f, 0f), new Vector3(0.22f, 0.015f, 0.16f), black);
                st.wings.Add(new WingAnim { pivot = pivot.transform, side = s, baseRotZ = s * 0.22f });
            }
            var collar = Prim(PrimitiveType.Cylinder, "collar", mid, new Vector3(0f, 0.1f, 0.04f), new Vector3(0.14f, 0.02f, 0.14f), black);
            Track(st, collar);
            Prim(PrimitiveType.Sphere, "pomL", collar.transform, new Vector3(-0.08f, 0f, 0.05f), Vector3.one * 0.04f, orange);
            Prim(PrimitiveType.Sphere, "pomR", collar.transform, new Vector3(0.08f, 0f, 0.05f), Vector3.one * 0.04f, orange);
        }
    }

    void BuildRoyalKing(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var chest = Bone(cat, "spine_chest");
        var gold = Mat(new Color(0.92f, 0.75f, 0.22f), 0.25f);
        var blue = Mat(new Color(0.15f, 0.35f, 0.85f));
        var red = Mat(new Color(0.65f, 0.08f, 0.12f));
        var ermine = Mat(new Color(0.95f, 0.95f, 0.93f));
        if (head != null)
        {
            var crown = new GameObject("outfit_royal_crown");
            crown.transform.SetParent(head, false);
            Track(st, crown);
            Prim(PrimitiveType.Cylinder, "band", crown.transform, new Vector3(0f, 0.12f, 0f), new Vector3(0.14f, 0.03f, 0.14f), gold);
            for (int i = 0; i < 5; i++)
            {
                float a = i * 72f * Mathf.Deg2Rad;
                Prim(PrimitiveType.Cube, "point" + i, crown.transform,
                    new Vector3(Mathf.Sin(a) * 0.07f, 0.18f, Mathf.Cos(a) * 0.07f),
                    new Vector3(0.025f, 0.06f, 0.025f), gold);
            }
            Prim(PrimitiveType.Sphere, "jewel", crown.transform, new Vector3(0f, 0.15f, 0.08f), Vector3.one * 0.035f, blue);
        }
        if (chest != null)
        {
            var robe = Prim(PrimitiveType.Capsule, "outfit_royal_robe", chest, new Vector3(0f, 0f, 0.02f), new Vector3(0.24f, 0.16f, 0.2f), red);
            Track(st, robe);
            Prim(PrimitiveType.Cube, "stoat", robe.transform, new Vector3(0f, 0.08f, 0.1f), new Vector3(0.22f, 0.05f, 0.04f), ermine);
            Prim(PrimitiveType.Sphere, "dot1", robe.transform, new Vector3(-0.06f, 0.08f, 0.12f), Vector3.one * 0.02f, Mat(Color.black));
            Prim(PrimitiveType.Sphere, "dot2", robe.transform, new Vector3(0.06f, 0.08f, 0.12f), Vector3.one * 0.02f, Mat(Color.black));
        }
    }

    void BuildXmasTreeHoodie(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var mid = Bone(cat, "spine_mid");
        var pelvis = Bone(cat, "root_pelvis");
        var red = Mat(new Color(0.78f, 0.12f, 0.14f));
        var brown = Mat(new Color(0.35f, 0.2f, 0.1f));
        var green = Mat(new Color(0.12f, 0.45f, 0.18f));
        var white = Mat(Color.white, 0.95f);
        if (head != null)
        {
            var hood = new GameObject("outfit_xmas_hoodie_hood");
            hood.transform.SetParent(head, false);
            Track(st, hood);
            Prim(PrimitiveType.Sphere, "hood", hood.transform, new Vector3(0f, 0.05f, 0.01f), new Vector3(0.22f, 0.18f, 0.22f), red);
            Prim(PrimitiveType.Cylinder, "trim", hood.transform, new Vector3(0f, 0.02f, 0.08f), new Vector3(0.18f, 0.02f, 0.18f), white);
            for (int s = -1; s <= 1; s += 2)
                Prim(PrimitiveType.Cylinder, "antler" + s, hood.transform, new Vector3(s * 0.07f, 0.16f, -0.02f), new Vector3(0.02f, 0.08f, 0.02f), brown, new Vector3(0f, 0f, s * -12f));
        }
        if (mid != null)
        {
            var body = Prim(PrimitiveType.Capsule, "outfit_xmas_hoodie", mid, new Vector3(0f, 0.02f, 0.02f), new Vector3(0.22f, 0.14f, 0.18f), red);
            Track(st, body);
            // Back Christmas tree
            Prim(PrimitiveType.Cylinder, "tree1", body.transform, new Vector3(0f, 0.04f, -0.1f), new Vector3(0.12f, 0.04f, 0.12f), green);
            Prim(PrimitiveType.Cylinder, "tree2", body.transform, new Vector3(0f, 0.08f, -0.1f), new Vector3(0.09f, 0.04f, 0.09f), green);
            Prim(PrimitiveType.Cylinder, "tree3", body.transform, new Vector3(0f, 0.12f, -0.1f), new Vector3(0.06f, 0.035f, 0.06f), green);
        }
        AddXmasTailBell(cat, st, pelvis);
    }

    void BuildVampire(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var chest = Bone(cat, "spine_chest");
        var black = Mat(new Color(0.08f, 0.08f, 0.1f));
        var red = Mat(new Color(0.7f, 0.08f, 0.12f));
        if (chest != null)
        {
            var cape = Prim(PrimitiveType.Cube, "outfit_vampire_cape", chest, new Vector3(0f, 0.02f, -0.08f), new Vector3(0.28f, 0.22f, 0.04f), black);
            Track(st, cape);
            Prim(PrimitiveType.Cube, "lining", cape.transform, new Vector3(0f, 0f, 0.3f), new Vector3(0.95f, 0.95f, 0.2f), red);
            Prim(PrimitiveType.Cube, "collarL", cape.transform, new Vector3(-0.08f, 0.12f, 0.5f), new Vector3(0.08f, 0.12f, 0.04f), black, new Vector3(0f, 0f, 25f));
            Prim(PrimitiveType.Cube, "collarR", cape.transform, new Vector3(0.08f, 0.12f, 0.5f), new Vector3(0.08f, 0.12f, 0.04f), black, new Vector3(0f, 0f, -25f));
            Prim(PrimitiveType.Cube, "bow", chest, new Vector3(0f, 0.08f, 0.1f), new Vector3(0.06f, 0.04f, 0.02f), red);
        }
        if (head != null)
        {
            var hair = Prim(PrimitiveType.Sphere, "outfit_vampire_hair", head, new Vector3(0f, 0.08f, -0.02f), new Vector3(0.2f, 0.12f, 0.18f), black);
            Track(st, hair);
        }
    }

    void BuildNun(RiggedCatController cat, WearState st)
    {
        var head = Bone(cat, "head");
        var mid = Bone(cat, "spine_mid");
        var black = Mat(new Color(0.08f, 0.08f, 0.08f), 0.9f);
        var white = Mat(Color.white);
        if (head != null)
        {
            var veil = new GameObject("outfit_nun_veil");
            veil.transform.SetParent(head, false);
            Track(st, veil);
            Prim(PrimitiveType.Cube, "coif", veil.transform, new Vector3(0f, 0.08f, 0.04f), new Vector3(0.18f, 0.04f, 0.12f), white);
            Prim(PrimitiveType.Cube, "veil", veil.transform, new Vector3(0f, 0.1f, -0.02f), new Vector3(0.22f, 0.16f, 0.08f), black);
        }
        if (mid != null)
        {
            var robe = Prim(PrimitiveType.Capsule, "outfit_nun_robe", mid, new Vector3(0f, 0f, 0.02f), new Vector3(0.22f, 0.16f, 0.18f), black);
            Track(st, robe);
            Prim(PrimitiveType.Cube, "cross", robe.transform, new Vector3(0f, 0.06f, 0.1f), new Vector3(0.08f, 0.1f, 0.015f), white);
            Prim(PrimitiveType.Cube, "crossbar", robe.transform, new Vector3(0f, 0.08f, 0.1f), new Vector3(0.12f, 0.03f, 0.015f), white);
        }
    }

    void BuildWitchFamily(RiggedCatController cat, WearState st, string id)
    {
        Color hatColor, cloakColor, accent;
        switch (id)
        {
            case "purple_witch":
                hatColor = new Color(0.35f, 0.15f, 0.55f); cloakColor = new Color(0.28f, 0.1f, 0.45f); accent = new Color(0.75f, 0.75f, 0.85f); break;
            case "pumpkin_witch":
                hatColor = new Color(0.08f, 0.08f, 0.08f); cloakColor = new Color(0.12f, 0.1f, 0.1f); accent = new Color(0.95f, 0.45f, 0.08f); break;
            case "star_moon_witch":
                hatColor = new Color(0.15f, 0.12f, 0.35f); cloakColor = new Color(0.18f, 0.14f, 0.4f); accent = new Color(1f, 0.85f, 0.3f); break;
            case "slytherin":
                hatColor = new Color(0.05f, 0.08f, 0.05f); cloakColor = new Color(0.1f, 0.28f, 0.16f); accent = new Color(0.75f, 0.75f, 0.8f); break;
            default: // star_wizard
                hatColor = new Color(0.85f, 0.9f, 1f); cloakColor = new Color(1f, 0.85f, 0.35f); accent = new Color(0.3f, 0.45f, 0.9f); break;
        }
        var head = Bone(cat, "head");
        var mid = Bone(cat, "spine_mid");
        if (head != null)
        {
            var hat = new GameObject("outfit_" + id + "_hat");
            hat.transform.SetParent(head, false);
            Track(st, hat);
            Prim(PrimitiveType.Cylinder, "brim", hat.transform, new Vector3(0f, 0.1f, 0f), new Vector3(0.2f, 0.015f, 0.2f), Mat(hatColor));
            Prim(PrimitiveType.Cylinder, "cone", hat.transform, new Vector3(0f, 0.2f, 0f), new Vector3(0.1f, 0.12f, 0.1f), Mat(hatColor));
            Prim(PrimitiveType.Sphere, "accent", hat.transform, new Vector3(0f, 0.12f, 0.1f), Vector3.one * 0.04f, Mat(accent));
        }
        if (mid != null)
        {
            var cloak = Prim(PrimitiveType.Cube, "outfit_" + id + "_cloak", mid, new Vector3(0f, 0.02f, -0.06f), new Vector3(0.26f, 0.2f, 0.05f), Mat(cloakColor));
            Track(st, cloak);
        }
    }

    void BuildGenericCostume(RiggedCatController cat, WearState st, string id)
    {
        // Colorful hat + torso proxy so every catalog entry is wearable/visible in Unity.
        var entry = CatOutfitCatalog.Find(id);
        int hash = id.GetHashCode();
        Color a = Color.HSVToRGB(((hash >> 8) & 0xFF) / 255f, 0.55f, 0.85f);
        Color b = Color.HSVToRGB(((hash >> 16) & 0xFF) / 255f, 0.45f, 0.7f);
        var head = Bone(cat, "head");
        var chest = Bone(cat, "spine_chest") ?? Bone(cat, "spine_mid");
        if (head != null)
        {
            var hat = Prim(PrimitiveType.Cylinder, "outfit_" + id + "_hat", head, new Vector3(0f, 0.14f, 0f), new Vector3(0.15f, 0.06f, 0.15f), Mat(a));
            Track(st, hat);
        }
        if (chest != null)
        {
            var body = Prim(PrimitiveType.Capsule, "outfit_" + id + "_body", chest, new Vector3(0f, 0.01f, 0.02f), new Vector3(0.2f, 0.13f, 0.16f), Mat(b));
            Track(st, body);
        }
        // silence unused
        _ = entry;
    }

    void AddXmasTailBell(RiggedCatController cat, WearState st, Transform pelvis)
    {
        if (pelvis == null) pelvis = Bone(cat, "root_pelvis");
        if (pelvis == null) return;
        var red = Mat(new Color(0.6f, 0.05f, 0.08f));
        var gold = Mat(new Color(0.95f, 0.78f, 0.25f), 0.2f);
        var green = Mat(new Color(0.1f, 0.4f, 0.18f));
        var group = new GameObject("outfit_xmas_butt_bell");
        group.transform.SetParent(pelvis, false);
        group.transform.localPosition = new Vector3(0f, -0.016f, -0.152f);
        group.transform.localEulerAngles = new Vector3(8f, 180f, 0f);
        Track(st, group);
        Prim(PrimitiveType.Sphere, "leaf", group.transform, new Vector3(0f, 0.01f, 0f), new Vector3(0.05f, 0.02f, 0.02f), green);
        Prim(PrimitiveType.Sphere, "bow", group.transform, new Vector3(0f, 0.015f, 0.01f), new Vector3(0.04f, 0.03f, 0.02f), red);
        var pivot = new GameObject("bellPivot");
        pivot.transform.SetParent(group.transform, false);
        pivot.transform.localPosition = new Vector3(0f, 0f, 0.02f);
        Prim(PrimitiveType.Sphere, "bellL", pivot.transform, new Vector3(-0.02f, -0.02f, 0f), Vector3.one * 0.025f, gold);
        Prim(PrimitiveType.Sphere, "bellR", pivot.transform, new Vector3(0.02f, -0.02f, 0f), Vector3.one * 0.025f, gold);
        st.swingers.Add(new SwingAnim { pivot = pivot.transform, baseZ = 0f, phase = 0.8f });
    }
}
