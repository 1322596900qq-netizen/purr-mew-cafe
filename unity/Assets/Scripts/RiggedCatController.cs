using System;
using System.Collections.Generic;
using UnityEngine;

// 1:1 Unity C# port of js/rigged_cat_controller.js + js/cat_personality.js.
// Drives the exact 22-bone anatomical skeleton, 4 pose-space corrective blendshapes
// (sleep/groom/scratch/eat) across both body (42,000 tris) and 12,000 velvet fur blades,
// dynamic HD eye expression textures (open/closed), procedural audio, and autonomous cat AI.
public class RiggedCatController : MonoBehaviour
{
    public enum CatMode
    {
        Idle,
        Walk,
        Pet,
        Sleep,
        Loaf,
        Groom,
        Eat,
        Scratch,
        Stretch,
        Call,
        Tease,
        Burp,
        Jump,
        Held,
        Pounce
    }

    [Header("Identity & Personality")]
    public string catKey = "cat01";
    public string displayName = "猫猫";
    public string mbti = "INFJ";
    public string trait = "黏人争宠";
    public float idleScale = 1.0f;
    public float scratchMult = 1.0f;
    public float cozyMult = 1.0f;
    public bool rubHandDefault = true;

    [Header("Model References")]
    public SkinnedMeshRenderer bodyRenderer;
    public SkinnedMeshRenderer furRenderer;
    public Texture2D faceOpenTexture;
    public Texture2D faceClosedTexture;

    [Header("Stats (0..100)")]
    public float mood = 76f;
    public float craving = 34f;
    public float toilet = 26f;
    public float sleepy = 38f;
    public float play = 42f;

    [System.NonSerialized] public bool externalWalk;
    [System.NonSerialized] public bool furUserEnabled = false;
    [System.NonSerialized] public float walkCooldown;
    [System.NonSerialized] public float facilityBackoff;
    [System.NonSerialized] public string currentBubbleEmoji = "";
    [System.NonSerialized] public float bubbleTimer;

    public void ShowBubble(string emoji, float dur = 2.6f)
    {
        currentBubbleEmoji = emoji;
        bubbleTimer = dur;
    }

    [Header("Outfit / Dizzy")]
    [System.NonSerialized] public float dizzyTimer;
    [System.NonSerialized] public string currentOutfitId = "none";

    [Header("State")]
    public CatMode mode = CatMode.Idle;
    public bool autonomousAI = true;
    public float initialFacingYawUnityDeg = 0f;

    public static readonly List<RiggedCatController> AllCats = new List<RiggedCatController>();

    public float ScaleRatio => Mathf.Max(0.7f, transform.localScale.x / 1.25f);
    public float CollisionRadius => 0.34f * ScaleRatio;

    static readonly string[] BoneNames =
    {
        "root_pelvis", "spine_mid", "spine_chest", "neck", "head",
        "ear_L", "ear_R",
        "FL_upper", "FL_lower", "FL_paw",
        "FR_upper", "FR_lower", "FR_paw",
        "BL_upper", "BL_lower", "BL_paw",
        "BR_upper", "BR_lower", "BR_paw",
        "tail_1", "tail_2", "tail_3"
    };

    const int B_ROOT = 0, B_SPINE_MID = 1, B_SPINE_CHEST = 2, B_NECK = 3, B_HEAD = 4;
    const int B_EAR_L = 5, B_EAR_R = 6;
    const int B_FL_UP = 7, B_FL_LO = 8, B_FL_PAW = 9;
    const int B_FR_UP = 10, B_FR_LO = 11, B_FR_PAW = 12;
    const int B_BL_UP = 13, B_BL_LO = 14, B_BL_PAW = 15;
    const int B_BR_UP = 16, B_BR_LO = 17, B_BR_PAW = 18;
    const int B_TAIL_1 = 19, B_TAIL_2 = 20, B_TAIL_3 = 21;

    Transform[] bones = new Transform[22];
    Vector3[] curEulerThree = new Vector3[22];
    Vector3[] targetEulerThree = new Vector3[22];
    Vector3 rootRestLocalPos;
    float[] morphWeights = new float[4];

    Material faceMatInstance;
    bool eyeClosed;
    AudioSource audioSource;

    // Movement & timers
    float facingYaw; // Unity radians: 0 = +Z, +PI/2 = +X
    float modeTimer;
    float modeDuration;
    float walkPhase;
    float stuckTimer;
    float aiTimer;
    float earTwitchTimer;
    int earTwitchSide = 1;
    float munchCooldown;
    float scratchCooldown;
    float heartCooldown;
    float zzzCooldown;
    bool rubHandMode;
    float petTargetYaw;
    Vector3 walkTarget;
    Vector3 propPos;
    bool isMoving;

    // Floating heart / Zzz sprites
    struct FloatingIcon
    {
        public GameObject go;
        public Renderer rend;
        public float age;
        public float vx;
        public Color baseColor;
    }
    readonly List<FloatingIcon> floatingIcons = new List<FloatingIcon>();
    static Material s_heartMat;
    static Material s_zzzMat;

    void OnEnable()
    {
        if (!AllCats.Contains(this)) AllCats.Add(this);
    }

    void OnDisable()
    {
        AllCats.Remove(this);
    }

    void Awake()
    {
        ResolveReferences();
        audioSource = GetComponent<AudioSource>();
        if (audioSource == null)
        {
            audioSource = gameObject.AddComponent<AudioSource>();
            audioSource.spatialBlend = 0.65f;
            audioSource.minDistance = 2f;
            audioSource.maxDistance = 24f;
            audioSource.playOnAwake = false;
        }
    }

    void ResolveReferences()
    {
        if (bodyRenderer == null)
        {
            Transform bt = transform.Find("BodyMesh");
            if (bt != null) bodyRenderer = bt.GetComponent<SkinnedMeshRenderer>();
        }
        if (furRenderer == null)
        {
            Transform ft = transform.Find("FurMesh");
            if (ft != null) furRenderer = ft.GetComponent<SkinnedMeshRenderer>();
        }
        // v12.1: 永久关闭实体绒毛（取消不可选，避免刺猬观感并提升手机帧率）
        furUserEnabled = false;
        if (furRenderer != null)
        {
            furRenderer.enabled = false;
            furRenderer.gameObject.SetActive(false);
        }

        // Map all 22 bones by name
        var map = new Dictionary<string, Transform>();
        foreach (Transform t in GetComponentsInChildren<Transform>(true))
        {
            if (!map.ContainsKey(t.name)) map[t.name] = t;
        }
        for (int i = 0; i < BoneNames.Length; i++)
        {
            map.TryGetValue(BoneNames[i], out bones[i]);
        }
        if (bones[B_ROOT] != null) rootRestLocalPos = bones[B_ROOT].localPosition;

        // Instance face material so each cat switches open/closed eyes independently
        if (bodyRenderer != null)
        {
            var mats = bodyRenderer.materials;
            if (mats != null && mats.Length > 0)
            {
                faceMatInstance = mats[0];
                if (faceOpenTexture != null) faceMatInstance.SetTexture("_MainTex", faceOpenTexture);
            }
        }
    }

    void Start()
    {
        facingYaw = transform.eulerAngles.y * Mathf.Deg2Rad;
        earTwitchTimer = UnityEngine.Random.Range(1.8f, 4.5f);
        aiTimer = UnityEngine.Random.Range(2.5f, 6.5f) * idleScale;

        // Snap cleanly to courtyard ground
        if (SakuraCourtyardController.Instance != null)
        {
            Vector3 p = transform.position;
            p.y = SakuraCourtyardController.Instance.SampleGroundY(p.x, p.z);
            transform.position = p;
        }
        walkTarget = transform.position;

        // Start cats in lively varied initial poses so the courtyard looks alive immediately
        if (catKey == "qiqi") SetMode(CatMode.Idle, 4.5f, silent: true);
        else if (catKey == "naiyou") SetMode(CatMode.Loaf, 6.0f, silent: true);
        else if (catKey == "coco") SetMode(CatMode.Groom, 5.5f, silent: true);
        else if (catKey == "mashu") SetMode(CatMode.Walk, 7.0f, silent: true);
    }

    public void SetFurEnabled(bool enabled)
    {
        furUserEnabled = false;
        if (furRenderer != null)
        {
            furRenderer.enabled = false;
            if (furRenderer.gameObject.activeSelf) furRenderer.gameObject.SetActive(false);
        }
    }

    public void UpdateFurLod(Camera cam)
    {
        if (furRenderer != null && furRenderer.enabled) furRenderer.enabled = false;
    }

    public Vector3 GetFocusPoint()
    {
        if (bones[B_SPINE_CHEST] != null) return bones[B_SPINE_CHEST].position;
        return transform.position + Vector3.up * (0.30f * transform.localScale.x);
    }

    public Vector3 GetHeadPoint()
    {
        if (bones[B_HEAD] != null) return bones[B_HEAD].position;
        return transform.position + Vector3.up * (0.42f * transform.localScale.x);
    }

    public Transform GetBone(string boneName)
    {
        if (string.IsNullOrEmpty(boneName)) return null;
        for (int i = 0; i < BoneNames.Length; i++)
        {
            if (BoneNames[i] == boneName && bones[i] != null) return bones[i];
        }
        // fallback: search children by name
        var tr = transform.Find(boneName);
        if (tr != null) return tr;
        foreach (Transform c in GetComponentsInChildren<Transform>(true))
        {
            if (c.name == boneName) return c;
        }
        return null;
    }

    public void SpawnDizzyBubble(float durationSec)
    {
        // World-space emoji proxy via floating icon style (dizzy is bubble-only in JS v1.4).
        EnsureIconMaterials();
        var go = GameObject.CreatePrimitive(PrimitiveType.Quad);
        go.name = "DizzyBubble";
        var col = go.GetComponent<Collider>();
        if (col != null) Destroy(col);
        Vector3 hp = GetHeadPoint();
        go.transform.position = hp + Vector3.up * (0.28f * transform.localScale.x);
        go.transform.localScale = Vector3.one * 0.32f;
        var mr = go.GetComponent<MeshRenderer>();
        mr.material = new Material(s_zzzMat != null ? s_zzzMat : EnsureDizzyMat());
        mr.material.color = new Color(1f, 0.92f, 0.55f, 0.95f);
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;
        floatingIcons.Add(new FloatingIcon
        {
            go = go,
            rend = mr,
            age = Mathf.Max(0f, 1.35f - Mathf.Min(durationSec, 1.35f)),
            vx = 0f,
            baseColor = mr.material.color
        });
    }

    static Material EnsureDizzyMat()
    {
        EnsureIconMaterials();
        return s_zzzMat;
    }

    public string GetActivityText()
    {
        switch (mode)
        {
            case CatMode.Walk: return "悠闲散步";
            case CatMode.Pet: return "开心蹭手手";
            case CatMode.Sleep: return "蜷缩打盹";
            case CatMode.Loaf: return "乖乖揣手手";
            case CatMode.Groom: return "仔细舔毛";
            case CatMode.Eat: return "正在干饭";
            case CatMode.Scratch: return "磨爪玩耍";
            case CatMode.Stretch: return "伸大懒腰";
            case CatMode.Call: return "跑来贴贴";
            case CatMode.Tease: return "好奇盯梢";
            case CatMode.Burp: return "吃饱打嗝";
            case CatMode.Jump: return "轻盈跃起";
            case CatMode.Held: return "被稳稳抱起";
            case CatMode.Pounce: return "扑球玩耍";
            default: return "惬意发呆";
        }
    }

    public void SetMode(CatMode newMode, float duration = 0f, bool silent = false)
    {
        mode = newMode;
        modeTimer = 0f;
        modeDuration = duration;
        stuckTimer = 0f;

        if (newMode == CatMode.Pet) mood = Mathf.Clamp(mood + 18f, 15f, 100f);
        else if (newMode == CatMode.Eat) mood = Mathf.Clamp(mood + 16f, 15f, 100f);
        else if (newMode == CatMode.Scratch) mood = Mathf.Clamp(mood + 12f, 15f, 100f);
        else if (newMode == CatMode.Call) mood = Mathf.Clamp(mood + 10f, 15f, 100f);
        else if (newMode == CatMode.Groom) mood = Mathf.Clamp(mood + 6f, 15f, 100f);

        var courtyard = SakuraCourtyardController.Instance;
        Camera cam = Camera.main;

        switch (newMode)
        {
            case CatMode.Walk:
                walkTarget = courtyard != null
                    ? courtyard.PickWalkWaypoint(transform.position, 1.8f, CollisionRadius + 0.15f)
                    : transform.position + new Vector3(UnityEngine.Random.Range(-2f, 2f), 0f, UnityEngine.Random.Range(-2f, 2f));
                if (modeDuration <= 0f) modeDuration = 12f;
                break;

            case CatMode.Call:
                if (!silent) PlayClip(CatAudioSynth.GetMeow(), 0.7f);
                if (cam != null)
                {
                    Vector3 toCat = transform.position - cam.transform.position;
                    toCat.y = 0f;
                    Vector3 desired = cam.transform.position + toCat.normalized * 2.4f;
                    desired.x = Mathf.Clamp(desired.x, -5.8f, 5.8f);
                    desired.z = Mathf.Clamp(desired.z, -5.8f, 5.8f);
                    if (courtyard != null && !courtyard.IsWalkable(desired.x, desired.z, CollisionRadius + 0.1f))
                    {
                        desired = courtyard.PickWalkWaypoint(transform.position, 1.0f, CollisionRadius + 0.1f);
                    }
                    walkTarget = new Vector3(desired.x, courtyard != null ? courtyard.SampleGroundY(desired.x, desired.z) : transform.position.y, desired.z);
                }
                if (modeDuration <= 0f) modeDuration = 7.5f;
                break;

            case CatMode.Pet:
                rubHandMode = rubHandDefault || UnityEngine.Random.value < 0.35f;
                if (cam != null)
                {
                    float toCam = Mathf.Atan2(cam.transform.position.x - transform.position.x, cam.transform.position.z - transform.position.z);
                    petTargetYaw = toCam - 0.32f;
                }
                else petTargetYaw = facingYaw;
                heartCooldown = 0.05f;
                if (!silent) PlayClip(CatAudioSynth.GetPurr(), 0.75f);
                if (modeDuration <= 0f) modeDuration = 4.8f;
                break;

            case CatMode.Sleep:
                zzzCooldown = 0.3f;
                if (!silent) PlayClip(CatAudioSynth.GetPurr(), 0.45f);
                if (modeDuration <= 0f) modeDuration = 10f;
                break;

            case CatMode.Loaf:
                if (!silent) PlayClip(CatAudioSynth.GetPurr(), 0.35f);
                if (modeDuration <= 0f) modeDuration = 9f;
                break;

            case CatMode.Groom:
                if (!silent) PlayClip(CatAudioSynth.GetPurr(), 0.35f);
                if (modeDuration <= 0f) modeDuration = 6.5f;
                break;

            case CatMode.Eat:
                propPos = transform.position + transform.forward * (0.55f * ScaleRatio);
                munchCooldown = 0.2f;
                if (!silent) PlayClip(CatAudioSynth.GetMeow(), 0.55f);
                if (modeDuration <= 0f) modeDuration = 5.2f;
                break;

            case CatMode.Scratch:
                propPos = transform.position + transform.forward * (0.55f * ScaleRatio);
                scratchCooldown = 0.15f;
                if (!silent) PlayClip(CatAudioSynth.GetScratch(), 0.6f);
                if (modeDuration <= 0f) modeDuration = 5.2f;
                break;

            case CatMode.Stretch:
                if (!silent) PlayClip(CatAudioSynth.GetPurr(), 0.45f);
                if (modeDuration <= 0f) modeDuration = 3.2f;
                break;

            case CatMode.Tease:
                if (!silent) PlayClip(CatAudioSynth.GetMeow(), 0.6f);
                if (modeDuration <= 0f) modeDuration = 4.5f;
                break;

            case CatMode.Burp:
                if (!silent) PlayClip(CatAudioSynth.GetBurp(), 0.65f);
                if (modeDuration <= 0f) modeDuration = 1.0f;
                break;

            case CatMode.Pounce:
                if (!silent) PlayClip(CatAudioSynth.GetMeow(), 0.5f);
                if (modeDuration <= 0f) modeDuration = 1.2f;
                break;

            default:
                if (modeDuration <= 0f) modeDuration = UnityEngine.Random.Range(3.2f, 6.5f) * idleScale;
                break;
        }
    }

    void PlayClip(AudioClip clip, float vol)
    {
        if (CatAudioManager.Instance != null)
        {
            if (clip == CatAudioSynth.GetMeow()) { CatAudioManager.Instance.PlayMeow(catKey); return; }
            if (clip == CatAudioSynth.GetPurr()) { CatAudioManager.Instance.PlaySfx("purr"); return; }
            if (clip == CatAudioSynth.GetMunch()) { CatAudioManager.Instance.PlaySfx("munch"); return; }
            if (clip == CatAudioSynth.GetScratch()) { CatAudioManager.Instance.PlaySfx("scratch"); return; }
            if (clip == CatAudioSynth.GetBurp()) { CatAudioManager.Instance.PlaySfx("burp"); return; }
        }
        if (audioSource != null && clip != null)
        {
            audioSource.pitch = catKey == "mashu" ? 1.22f : (catKey == "coco" ? 0.92f : 1.0f);
            audioSource.PlayOneShot(clip, vol);
        }
    }

    void PickNextAutonomousBehavior()
    {
        float r = UnityEngine.Random.value;
        float wWalk = 0.36f / Mathf.Max(0.35f, idleScale);
        float wLoaf = 0.20f * cozyMult;
        float wGroom = 0.14f * cozyMult;
        float wSleep = (sleepy > 60f ? 0.22f : 0.10f) * cozyMult;
        float wScratch = 0.10f * scratchMult;
        float wStretch = 0.08f;
        float sum = wWalk + wLoaf + wGroom + wSleep + wScratch + wStretch;
        r *= sum;

        if (r < wWalk) SetMode(CatMode.Walk, UnityEngine.Random.Range(6f, 11f), silent: true);
        else if ((r -= wWalk) < wLoaf) SetMode(CatMode.Loaf, UnityEngine.Random.Range(6f, 11f), silent: true);
        else if ((r -= wLoaf) < wGroom) SetMode(CatMode.Groom, UnityEngine.Random.Range(5f, 8f), silent: true);
        else if ((r -= wGroom) < wSleep) SetMode(CatMode.Sleep, UnityEngine.Random.Range(7f, 12f), silent: true);
        else if ((r -= wSleep) < wScratch) SetMode(CatMode.Scratch, UnityEngine.Random.Range(4f, 6f), silent: true);
        else SetMode(CatMode.Stretch, 3.2f, silent: true);
    }

    static float Damp(float cur, float target, float lambda, float dt)
    {
        return cur + (target - cur) * (1f - Mathf.Exp(-lambda * dt));
    }

    static float DampAngleRad(float cur, float target, float lambda, float dt)
    {
        float diff = ((target - cur + Mathf.PI) % (Mathf.PI * 2f)) - Mathf.PI;
        if (diff < -Mathf.PI) diff += Mathf.PI * 2f;
        return cur + diff * (1f - Mathf.Exp(-lambda * dt));
    }

    // Exact RH Three.js XYZ Euler (radians) -> LH Unity Quaternion conversion under x' = -x
    static Quaternion ThreeEulerToUnity(Vector3 rad)
    {
        return Quaternion.AngleAxis(rad.x * Mathf.Rad2Deg, Vector3.right)
             * Quaternion.AngleAxis(-rad.y * Mathf.Rad2Deg, Vector3.up)
             * Quaternion.AngleAxis(-rad.z * Mathf.Rad2Deg, Vector3.forward);
    }

    void ApplyMoodTail(float t, float walkP, bool moving)
    {
        float m = mood;
        float t1, t2, t3;
        if (m < 40f)
        {
            float k = Mathf.Max(0f, (m - 15f) / 25f);
            t1 = -0.68f + 0.32f * k;
            t2 = -0.34f + 0.16f * k;
            t3 = -0.10f + 0.06f * k;
        }
        else if (m < 70f)
        {
            float k = (m - 40f) / 30f;
            float ke = k * k * (3f - 2f * k);
            t1 = -0.36f + 0.72f * ke;
            t2 = -0.18f + 0.42f * ke;
            t3 = -0.04f + 0.18f * ke;
        }
        else
        {
            float k = (m - 70f) / 30f;
            t1 = 0.36f + 0.08f * k;
            t2 = 0.24f + 0.04f * k;
            t3 = 0.14f + 0.02f * k;
        }

        float swayPhase = moving ? walkP : t * 1.65f;
        if (m >= 70f)
        {
            float k = Mathf.Min(1f, (m - 70f) / 30f);
            float curlWave = Mathf.Sin(t * 2.35f);
            float tipCurl = Mathf.Sign(curlWave) * Mathf.Pow(Mathf.Abs(curlWave), 0.72f) * (0.48f + 0.14f * k);
            float quiver = m >= 84f ? Mathf.Sin(t * 16f) * 0.055f * ((m - 84f) / 16f) : 0f;
            targetEulerThree[B_TAIL_1] = new Vector3(0.44f + 0.08f * k + (moving ? Mathf.Sin(walkP) * 0.03f : Mathf.Sin(t * 1.3f) * 0.02f), Mathf.Sin(t * 2.35f - 0.25f) * 0.08f, 0f);
            targetEulerThree[B_TAIL_2] = new Vector3(0.28f + 0.06f * k + Mathf.Abs(curlWave) * 0.08f, tipCurl * 0.56f, tipCurl * 0.24f);
            targetEulerThree[B_TAIL_3] = new Vector3(0.26f + Mathf.Abs(curlWave) * 0.22f, tipCurl * 1.42f + quiver, tipCurl * 0.46f);
        }
        else
        {
            const float swayAmp = 0.14f;
            targetEulerThree[B_TAIL_1] = new Vector3(t1 + (moving ? Mathf.Sin(walkP) * 0.035f : Mathf.Sin(t * 1.25f) * 0.025f), Mathf.Sin(swayPhase - 0.3f) * swayAmp, 0f);
            targetEulerThree[B_TAIL_2] = new Vector3(t2 + (moving ? Mathf.Sin(walkP - 0.5f) * 0.03f : 0f), Mathf.Sin(swayPhase - 0.9f) * swayAmp * 1.25f, 0f);
            targetEulerThree[B_TAIL_3] = new Vector3(t3, Mathf.Sin(swayPhase - 1.5f) * swayAmp * 1.45f, 0f);
        }
    }

    static void FelineLegAngles(float uRaw, bool isFront, float ampScale, out float upper, out float lower)
    {
        float uu = ((uRaw % 1f) + 1f) % 1f;
        const float DUTY = 0.70f;
        if (uu < DUTY)
        {
            float s = uu / DUTY;
            float sSmooth = s + 0.04f * Mathf.Sin(Mathf.PI * 2f * s);
            if (isFront)
            {
                upper = (-0.40f + 0.80f * sSmooth) * ampScale;
                lower = 0.06f + 0.11f * Mathf.Sin(Mathf.PI * s);
            }
            else
            {
                upper = (-0.38f + 0.78f * sSmooth) * ampScale;
                lower = 0.08f - 0.16f * sSmooth;
            }
        }
        else
        {
            float sw = (uu - DUTY) / (1f - DUTY);
            float swEase = sw * sw * (3f - 2f * sw);
            float liftBell = Mathf.Sin(Mathf.PI * sw);
            if (isFront)
            {
                upper = (0.40f - 0.80f * swEase - 0.08f * liftBell) * ampScale;
                lower = 0.06f + 0.64f * Mathf.Pow(Mathf.Max(0f, liftBell), 0.85f);
            }
            else
            {
                upper = (0.40f - 0.78f * swEase - 0.09f * liftBell) * ampScale;
                lower = -0.06f + 0.54f * Mathf.Pow(Mathf.Max(0f, liftBell), 0.85f);
            }
        }
    }

    void Update()
    {
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsCatsPaused) return;
        float dt = Mathf.Min(Time.deltaTime, 0.05f);
        float t = Time.time + (catKey.GetHashCode() & 0xFF) * 0.07f;
        modeTimer += dt;
        if (bubbleTimer > 0f) { bubbleTimer -= dt; if (bubbleTimer <= 0f) currentBubbleEmoji = ""; }
        if (walkCooldown > 0f) walkCooldown = Mathf.Max(0f, walkCooldown - dt);
        if (facilityBackoff > 0f) facilityBackoff = Mathf.Max(0f, facilityBackoff - dt);

        var prof = CatPersonality.Get(catKey);
        // Stats evolution (5 needs: mood, craving, toilet, sleepy, play)
        if (mode == CatMode.Pet) mood = Mathf.Clamp(mood + dt * 6.5f, 15f, 100f);
        else mood = Mathf.Clamp(mood - dt * 0.35f, 25f, 100f);

        if (mode == CatMode.Eat) craving = Mathf.Clamp(craving - dt * 12f, 0f, 100f);
        else craving = Mathf.Clamp(craving + dt * 0.55f * prof.cravingRate, 0f, 100f);

        toilet = Mathf.Clamp(toilet + dt * 0.42f * prof.toiletRate, 0f, 100f);

        if (mode == CatMode.Sleep) sleepy = Mathf.Clamp(sleepy - dt * 4.5f, 0f, 100f);
        else sleepy = Mathf.Clamp(sleepy + dt * 0.35f * prof.sleepyRate, 0f, 100f);

        if (mode == CatMode.Scratch) play = Mathf.Clamp(play - dt * 4.8f, 0f, 100f);
        else play = Mathf.Clamp(play + dt * 0.40f * prof.playRate, 0f, 100f);

        UpdateFurLod(Camera.main);

        for (int i = 0; i < 22; i++) targetEulerThree[i] = Vector3.zero;

        // Spontaneous ear twitch
        earTwitchTimer -= dt;
        float earTwitchL = 0f, earTwitchR = 0f;
        if (earTwitchTimer <= 0f)
        {
            if (earTwitchTimer > -0.22f)
            {
                float tw = Mathf.Sin((-earTwitchTimer / 0.22f) * Mathf.PI) * 0.24f;
                if (earTwitchSide > 0) earTwitchL = -tw; else earTwitchR = tw;
            }
            else
            {
                earTwitchTimer = UnityEngine.Random.Range(2.4f, 5.9f);
                earTwitchSide = UnityEngine.Random.value > 0.5f ? 1 : -1;
            }
        }

        isMoving = false;
        float rootYOffset = 0f;
        float rootZOffset = 0f;
        var courtyard = SakuraCourtyardController.Instance;
        Camera cam = Camera.main;

        // Movement for Walk / Call (skipped when externalWalk driven by CatAiCoordinator / HPA*)
        if ((mode == CatMode.Walk || mode == CatMode.Call) && externalWalk)
        {
            isMoving = true;
            facingYaw = transform.eulerAngles.y * Mathf.Deg2Rad;
            walkPhase += dt * 1.25f;
        }
        else if (mode == CatMode.Walk || mode == CatMode.Call)
        {
            Vector2 cur2 = new Vector2(transform.position.x, transform.position.z);
            Vector2 tgt2 = new Vector2(walkTarget.x, walkTarget.z);
            Vector2 delta = tgt2 - cur2;
            float dist = delta.magnitude;

            if (dist > 0.22f)
            {
                isMoving = true;
                Vector2 steer = courtyard != null
                    ? courtyard.ComputeSteering(cur2, delta, CollisionRadius, this, AllCats)
                    : delta.normalized;
                float desiredYaw = Mathf.Atan2(steer.x, steer.y);
                facingYaw = DampAngleRad(facingYaw, desiredYaw, mode == CatMode.Call ? 9.0f : 8.0f, dt);

                float yawErr = Mathf.Abs(Mathf.DeltaAngle(facingYaw * Mathf.Rad2Deg, desiredYaw * Mathf.Rad2Deg) * Mathf.Deg2Rad);
                float turnFactor = yawErr > 0.78f ? 0f : Mathf.Cos(yawErr);
                float speed = (mode == CatMode.Call ? 0.92f : 0.56f) * ScaleRatio * turnFactor;
                float step = Mathf.Min(speed * dt, dist);

                Vector2 next2 = cur2 + new Vector2(Mathf.Sin(facingYaw), Mathf.Cos(facingYaw)) * step;
                if (courtyard != null) next2 = courtyard.ResolveCollisions(next2, CollisionRadius, this, AllCats);

                float moved = (next2 - cur2).magnitude;
                float gy = courtyard != null ? courtyard.SampleGroundY(next2.x, next2.y) : transform.position.y;
                transform.position = new Vector3(next2.x, Damp(transform.position.y, gy, 14f, dt), next2.y);
                transform.rotation = Quaternion.Euler(0f, facingYaw * Mathf.Rad2Deg, 0f);
                walkPhase += dt * (mode == CatMode.Call ? 1.55f : 1.05f);

                if (moved < 0.002f) stuckTimer += dt;
                else stuckTimer = Mathf.Max(0f, stuckTimer - dt * 2f);

                if (stuckTimer > 1.1f)
                {
                    stuckTimer = 0f;
                    if (mode == CatMode.Walk) SetMode(CatMode.Idle, 0f, silent: true);
                    else walkTarget = transform.position;
                }
            }
            else
            {
                if (mode == CatMode.Call)
                {
                    if (cam != null)
                    {
                        float lookYaw = Mathf.Atan2(cam.transform.position.x - transform.position.x, cam.transform.position.z - transform.position.z);
                        facingYaw = DampAngleRad(facingYaw, lookYaw, 5.5f, dt);
                        transform.rotation = Quaternion.Euler(0f, facingYaw * Mathf.Rad2Deg, 0f);
                    }
                    targetEulerThree[B_NECK].x = -0.18f;
                    targetEulerThree[B_HEAD].x = -0.16f;
                    targetEulerThree[B_HEAD].z = Mathf.Sin(t * 2.2f) * 0.08f;
                    ApplyMoodTail(t, t * 2.2f, false);
                    if (modeTimer > modeDuration) SetMode(CatMode.Idle, 0f, silent: true);
                }
                else
                {
                    SetMode(CatMode.Idle, 0f, silent: true);
                }
            }
        }

        // Pose synthesis per mode (exact match to rigged_cat_controller.js)
        if (isMoving)
        {
            float u = walkPhase % 1f;
            float p = u * Mathf.PI * 2f;
            float ampScale = mode == CatMode.Call ? 1.16f : 1.0f;

            FelineLegAngles(u + 0.00f, false, ampScale, out float blU, out float blL);
            FelineLegAngles(u + 0.25f, true, ampScale, out float flU, out float flL);
            FelineLegAngles(u + 0.50f, false, ampScale, out float brU, out float brL);
            FelineLegAngles(u + 0.75f, true, ampScale, out float frU, out float frL);

            targetEulerThree[B_BL_UP].x = blU; targetEulerThree[B_BL_LO].x = blL;
            targetEulerThree[B_FL_UP].x = flU; targetEulerThree[B_FL_LO].x = flL;
            targetEulerThree[B_BR_UP].x = brU; targetEulerThree[B_BR_LO].x = brL;
            targetEulerThree[B_FR_UP].x = frU; targetEulerThree[B_FR_LO].x = frL;

            rootYOffset = Mathf.Sin(p * 2f) * 0.0025f;
            float pelvisRoll = Mathf.Sin(p) * 0.026f;
            float pelvisYaw = Mathf.Cos(p) * 0.030f;
            float spineYaw = -Mathf.Cos(p) * 0.026f;
            float chestYaw = -Mathf.Cos(p) * 0.022f;
            float chestRoll = -Mathf.Sin(p) * 0.020f;

            targetEulerThree[B_ROOT].y = pelvisYaw;
            targetEulerThree[B_ROOT].z = pelvisRoll;
            targetEulerThree[B_SPINE_MID].y = spineYaw;
            targetEulerThree[B_SPINE_CHEST].y = chestYaw;
            targetEulerThree[B_SPINE_CHEST].z = chestRoll;

            // Predator head stabilization
            float totalYaw = pelvisYaw + spineYaw + chestYaw;
            float totalRoll = pelvisRoll + chestRoll;
            targetEulerThree[B_NECK] = new Vector3(0f, -totalYaw * 0.65f, -totalRoll * 0.65f);
            targetEulerThree[B_HEAD] = new Vector3(0f, -totalYaw * 0.35f, -totalRoll * 0.35f);

            ApplyMoodTail(t, p, true);
        }
        else if (mode == CatMode.Eat)
        {
            float chew = Mathf.Sin(t * 11f);
            rootYOffset = -0.015f;
            targetEulerThree[B_ROOT].x = 0.10f;
            targetEulerThree[B_SPINE_MID].x = 0.14f;
            targetEulerThree[B_SPINE_CHEST].x = 0.18f;
            targetEulerThree[B_NECK].x = 0.42f + chew * 0.055f;
            targetEulerThree[B_HEAD].x = 0.18f + chew * 0.075f;
            targetEulerThree[B_HEAD].y = Mathf.Sin(t * 2.5f) * 0.05f;
            targetEulerThree[B_FL_UP] = new Vector3(0.58f, 0f, 0.06f);
            targetEulerThree[B_FL_LO].x = -1.12f; targetEulerThree[B_FL_PAW].x = 0.22f;
            targetEulerThree[B_FR_UP] = new Vector3(0.58f, 0f, -0.06f);
            targetEulerThree[B_FR_LO].x = -1.12f; targetEulerThree[B_FR_PAW].x = 0.22f;
            targetEulerThree[B_BL_UP] = new Vector3(-0.42f, 0f, 0.05f);
            targetEulerThree[B_BL_LO].x = 0.56f; targetEulerThree[B_BL_PAW].x = -0.18f;
            targetEulerThree[B_BR_UP] = new Vector3(-0.42f, 0f, -0.05f);
            targetEulerThree[B_BR_LO].x = 0.56f; targetEulerThree[B_BR_PAW].x = -0.18f;
            ApplyMoodTail(t, t * 2.2f, false);

            munchCooldown -= dt;
            if (munchCooldown <= 0f)
            {
                PlayClip(CatAudioSynth.GetMunch(), 0.45f);
                munchCooldown = 0.38f;
            }
            if (modeDuration > 0f && modeTimer >= modeDuration)
            {
                SpawnFloatingIcon(isHeart: true);
                SetMode(CatMode.Burp, 1.0f);
            }
        }
        else if (mode == CatMode.Sleep)
        {
            float br = Mathf.Sin(t * 1.8f);
            rootYOffset = -0.142f;
            targetEulerThree[B_ROOT].x = 0.02f;
            targetEulerThree[B_SPINE_MID].x = 0.05f + br * 0.022f;
            targetEulerThree[B_SPINE_CHEST].x = 0.06f - br * 0.018f;
            targetEulerThree[B_NECK] = new Vector3(0.20f, 0.08f, 0.02f);
            targetEulerThree[B_HEAD] = new Vector3(0.12f + br * 0.014f, 0.10f, 0.06f);
            targetEulerThree[B_EAR_L].z = -0.12f;
            targetEulerThree[B_EAR_R].z = 0.12f;
            targetEulerThree[B_FL_UP] = new Vector3(0.58f, 0.16f, -0.18f);
            targetEulerThree[B_FL_LO] = new Vector3(1.05f, 0.20f, -0.46f);
            targetEulerThree[B_FL_PAW] = new Vector3(0.42f, 0f, -0.22f);
            targetEulerThree[B_FR_UP] = new Vector3(0.58f, -0.16f, 0.18f);
            targetEulerThree[B_FR_LO] = new Vector3(1.05f, -0.20f, 0.46f);
            targetEulerThree[B_FR_PAW] = new Vector3(0.42f, 0f, 0.22f);
            targetEulerThree[B_BL_UP] = new Vector3(-1.12f, 0f, -0.04f);
            targetEulerThree[B_BL_LO].x = 1.62f; targetEulerThree[B_BL_PAW].x = -0.36f;
            targetEulerThree[B_BR_UP] = new Vector3(-1.12f, 0f, 0.04f);
            targetEulerThree[B_BR_LO].x = 1.62f; targetEulerThree[B_BR_PAW].x = -0.36f;
            targetEulerThree[B_TAIL_1] = new Vector3(-0.56f, 0.52f, 0f);
            targetEulerThree[B_TAIL_2] = new Vector3(-0.16f, 0.66f, 0f);
            targetEulerThree[B_TAIL_3] = new Vector3(-0.04f, 0.54f + br * 0.04f, 0f);

            zzzCooldown -= dt;
            if (zzzCooldown <= 0f)
            {
                SpawnFloatingIcon(isHeart: false);
                zzzCooldown = 1.35f;
            }
            if (autonomousAI && modeDuration > 0f && modeTimer >= modeDuration) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else if (mode == CatMode.Loaf)
        {
            float br = Mathf.Sin(t * 1.9f);
            rootYOffset = -0.148f;
            targetEulerThree[B_ROOT].x = 0.03f;
            targetEulerThree[B_SPINE_MID].x = 0.07f + br * 0.018f;
            targetEulerThree[B_SPINE_CHEST].x = 0.08f - br * 0.015f;
            float loafHeadYaw = ComputeCameraLookYawThree(cam, 0.34f, Mathf.Sin(t * 0.35f) * 0.12f);
            targetEulerThree[B_NECK] = new Vector3(0.04f, loafHeadYaw * 0.40f, 0f);
            targetEulerThree[B_HEAD] = new Vector3(0.02f + br * 0.012f, loafHeadYaw * 0.60f, Mathf.Sin(t * 0.5f) * 0.035f);
            targetEulerThree[B_EAR_L].z = -0.04f;
            targetEulerThree[B_EAR_R].z = 0.04f;
            targetEulerThree[B_FL_UP] = new Vector3(0.68f, 0.24f, -0.26f);
            targetEulerThree[B_FL_LO] = new Vector3(1.22f, 0.26f, -0.58f);
            targetEulerThree[B_FL_PAW] = new Vector3(0.54f, 0.12f, -0.28f);
            targetEulerThree[B_FR_UP] = new Vector3(0.68f, -0.24f, 0.26f);
            targetEulerThree[B_FR_LO] = new Vector3(1.22f, -0.26f, 0.58f);
            targetEulerThree[B_FR_PAW] = new Vector3(0.54f, -0.12f, 0.28f);
            targetEulerThree[B_BL_UP] = new Vector3(-1.18f, 0f, -0.04f);
            targetEulerThree[B_BL_LO].x = 1.68f; targetEulerThree[B_BL_PAW].x = -0.40f;
            targetEulerThree[B_BR_UP] = new Vector3(-1.18f, 0f, 0.04f);
            targetEulerThree[B_BR_LO].x = 1.68f; targetEulerThree[B_BR_PAW].x = -0.40f;
            targetEulerThree[B_TAIL_1] = new Vector3(-0.52f, 0.58f, 0f);
            targetEulerThree[B_TAIL_2] = new Vector3(-0.14f, 0.72f, 0f);
            targetEulerThree[B_TAIL_3] = new Vector3(-0.04f, 0.58f + br * 0.035f, 0f);

            if (autonomousAI && modeDuration > 0f && modeTimer >= modeDuration) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else if (mode == CatMode.Groom)
        {
            float cyc = Mathf.Sin(t * 4.2f);
            float wipe = Mathf.Sin(t * 4.2f - 0.8f);
            rootYOffset = -0.068f;
            rootZOffset = -0.02f;
            targetEulerThree[B_ROOT].x = -0.24f;
            targetEulerThree[B_SPINE_MID].x = -0.06f;
            targetEulerThree[B_SPINE_CHEST] = new Vector3(0.04f, -0.06f, 0f);
            targetEulerThree[B_NECK] = new Vector3(0.58f + cyc * 0.06f, -0.18f, -0.06f);
            targetEulerThree[B_HEAD] = new Vector3(0.46f + wipe * 0.09f, -0.18f, -0.10f + cyc * 0.05f);
            targetEulerThree[B_FL_UP] = new Vector3(0.16f, 0f, 0.04f);
            targetEulerThree[B_FL_LO].x = 0.04f; targetEulerThree[B_FL_PAW].x = 0.06f;
            targetEulerThree[B_FR_UP] = new Vector3(-0.98f + cyc * 0.10f, 0.18f, 0.24f);
            targetEulerThree[B_FR_LO] = new Vector3(-0.52f + wipe * 0.14f, 0.12f, 0.16f);
            targetEulerThree[B_FR_PAW] = new Vector3(-0.26f + wipe * 0.08f, 0f, 0.08f);
            targetEulerThree[B_BL_UP] = new Vector3(-0.52f, 0f, 0.08f);
            targetEulerThree[B_BL_LO].x = 0.84f; targetEulerThree[B_BL_PAW].x = -0.08f;
            targetEulerThree[B_BR_UP] = new Vector3(-0.52f, 0f, -0.08f);
            targetEulerThree[B_BR_LO].x = 0.84f; targetEulerThree[B_BR_PAW].x = -0.08f;
            targetEulerThree[B_TAIL_1] = new Vector3(-0.32f, 0.36f, 0f);
            targetEulerThree[B_TAIL_2] = new Vector3(-0.12f, 0.44f, 0f);
            targetEulerThree[B_TAIL_3] = new Vector3(-0.04f, 0.38f + Mathf.Sin(t * 2f) * 0.08f, 0f);

            if (modeDuration > 0f && modeTimer >= modeDuration) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else if (mode == CatMode.Scratch)
        {
            float swL = Mathf.Sin(t * 9.5f);
            float swR = Mathf.Sin(t * 9.5f + Mathf.PI);
            rootYOffset = -0.015f;
            rootZOffset = 0.045f;
            targetEulerThree[B_ROOT].x = -0.22f;
            targetEulerThree[B_SPINE_MID].x = -0.10f;
            targetEulerThree[B_SPINE_CHEST] = new Vector3(-0.08f, Mathf.Sin(t * 4.75f) * 0.06f, 0f);
            targetEulerThree[B_NECK].x = 0.22f;
            targetEulerThree[B_HEAD] = new Vector3(0.24f, Mathf.Sin(t * 4.75f) * 0.07f, 0f);
            targetEulerThree[B_FL_UP] = new Vector3(-1.12f + swL * 0.24f, 0f, -0.05f);
            targetEulerThree[B_FL_LO].x = 0.34f + Mathf.Max(0f, swL) * 0.26f; targetEulerThree[B_FL_PAW].x = 0.42f;
            targetEulerThree[B_FR_UP] = new Vector3(-1.12f + swR * 0.24f, 0f, 0.05f);
            targetEulerThree[B_FR_LO].x = 0.34f + Mathf.Max(0f, swR) * 0.26f; targetEulerThree[B_FR_PAW].x = 0.42f;
            targetEulerThree[B_BL_UP] = new Vector3(0.18f, 0f, 0.05f);
            targetEulerThree[B_BL_LO].x = -0.14f; targetEulerThree[B_BL_PAW].x = 0.04f;
            targetEulerThree[B_BR_UP] = new Vector3(0.18f, 0f, -0.05f);
            targetEulerThree[B_BR_LO].x = -0.14f; targetEulerThree[B_BR_PAW].x = 0.04f;
            ApplyMoodTail(t, t * 3.5f, false);

            scratchCooldown -= dt;
            if (scratchCooldown <= 0f)
            {
                PlayClip(CatAudioSynth.GetScratch(), 0.38f);
                scratchCooldown = 0.34f;
            }
            if (modeDuration > 0f && modeTimer >= modeDuration)
            {
                SpawnFloatingIcon(isHeart: true);
                SetMode(CatMode.Idle, 0f, silent: true);
            }
        }
        else if (mode == CatMode.Pet)
        {
            facingYaw = DampAngleRad(facingYaw, petTargetYaw, 3.0f, dt);
            transform.rotation = Quaternion.Euler(0f, facingYaw * Mathf.Rad2Deg, 0f);

            float stroke = Mathf.Sin(modeTimer * 2.85f);
            float press = 0.5f + 0.5f * Mathf.Sin(modeTimer * 2.85f - 0.6f);
            if (rubHandMode)
            {
                rootYOffset = 0.008f * press;
                targetEulerThree[B_ROOT].x = -0.04f * press;
                targetEulerThree[B_SPINE_MID].x = -0.08f - 0.05f * press;
                targetEulerThree[B_SPINE_CHEST] = new Vector3(-0.11f - 0.06f * press, stroke * 0.08f, stroke * 0.10f);
                targetEulerThree[B_NECK] = new Vector3(-0.24f - 0.10f * press, stroke * 0.20f, stroke * 0.12f);
                targetEulerThree[B_HEAD] = new Vector3(-0.20f - 0.14f * press, stroke * 0.26f, stroke * 0.34f);
                targetEulerThree[B_EAR_L].z = -0.28f - 0.06f * press;
                targetEulerThree[B_EAR_R].z = 0.28f + 0.06f * press;
            }
            else
            {
                float calm = Mathf.Sin(modeTimer * 2.2f);
                targetEulerThree[B_SPINE_CHEST].x = -0.03f + calm * 0.012f;
                targetEulerThree[B_NECK] = new Vector3(-0.06f + calm * 0.025f, calm * 0.04f, 0f);
                targetEulerThree[B_HEAD] = new Vector3(-0.05f + calm * 0.035f, 0f, calm * 0.07f);
                targetEulerThree[B_EAR_L].z = -0.16f;
                targetEulerThree[B_EAR_R].z = 0.16f;
            }
            ApplyMoodTail(t, t * 2.4f, false);

            heartCooldown -= dt;
            if (heartCooldown <= 0f)
            {
                SpawnFloatingIcon(isHeart: true);
                heartCooldown = 0.65f;
            }
            if (modeDuration > 0f && modeTimer >= modeDuration) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else if (mode == CatMode.Stretch)
        {
            float env = Mathf.Sin(Mathf.Min(modeTimer / 3.2f, 1f) * Mathf.PI);
            float hold = Mathf.Min(1f, env * 1.55f);
            rootYOffset = -0.025f * hold;
            rootZOffset = -0.02f * hold;
            targetEulerThree[B_ROOT].x = -0.16f * hold;
            targetEulerThree[B_SPINE_MID].x = 0.22f * hold;
            targetEulerThree[B_SPINE_CHEST].x = 0.26f * hold;
            targetEulerThree[B_NECK].x = -0.28f * hold;
            targetEulerThree[B_HEAD].x = -0.22f * hold;
            targetEulerThree[B_FL_UP].x = -0.52f * hold; targetEulerThree[B_FL_LO].x = 0.22f * hold;
            targetEulerThree[B_FR_UP].x = -0.52f * hold; targetEulerThree[B_FR_LO].x = 0.22f * hold;
            targetEulerThree[B_BL_UP].x = 0.20f * hold;
            targetEulerThree[B_BR_UP].x = 0.20f * hold;
            targetEulerThree[B_TAIL_1].x = 0.56f * hold;
            targetEulerThree[B_TAIL_2].x = 0.46f * hold;
            targetEulerThree[B_TAIL_3] = new Vector3(0.38f * hold, Mathf.Sin(t * 3.5f) * 0.18f * hold, 0f);
            if (modeTimer >= 3.2f) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else if (mode == CatMode.Tease)
        {
            float side = Mathf.Sin(modeTimer * 1.4f) >= 0f ? 1f : -1f;
            float whip = Mathf.Sin(t * 8.2f);
            targetEulerThree[B_SPINE_MID].y = side * 0.16f;
            targetEulerThree[B_SPINE_CHEST].y = side * 0.18f;
            targetEulerThree[B_NECK].y = side * 0.30f;
            targetEulerThree[B_HEAD] = new Vector3(0.10f, side * 0.36f, -side * 0.12f);
            targetEulerThree[B_TAIL_1] = new Vector3(0.35f + Mathf.Cos(t * 4.1f) * 0.14f, whip * 0.42f, 0f);
            targetEulerThree[B_TAIL_2] = new Vector3(0.26f, Mathf.Sin(t * 8.2f - 0.75f) * 0.55f, 0f);
            targetEulerThree[B_TAIL_3] = new Vector3(0.20f, Mathf.Sin(t * 8.2f - 1.5f) * 0.65f, 0f);
            if (modeTimer >= 4.5f) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else if (mode == CatMode.Burp)
        {
            if (modeTimer < 0.36f)
            {
                float p = modeTimer / 0.36f;
                float pop = Mathf.Sin(p * Mathf.PI);
                float tinyTilt = Mathf.Sin(p * Mathf.PI * 2f) * (1f - p);
                rootYOffset = 0.008f * pop;
                targetEulerThree[B_ROOT].x = -0.015f * pop;
                targetEulerThree[B_SPINE_MID].x = -0.042f * pop;
                targetEulerThree[B_SPINE_CHEST].x = -0.062f * pop;
                targetEulerThree[B_NECK].x = -0.075f * pop;
                targetEulerThree[B_HEAD] = new Vector3(-0.055f * pop, 0f, tinyTilt * 0.035f);
                targetEulerThree[B_EAR_L].z = -0.06f * pop;
                targetEulerThree[B_EAR_R].z = 0.06f * pop;
            }
            ApplyMoodTail(t, t * 2.0f, false);
            if (modeTimer >= 1.0f) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else if (mode == CatMode.Pounce)
        {
            // 扑球：压低蓄力+屁股左右晃 → 前爪扑出 → 落地甩尾
            float dur = modeDuration > 0f ? modeDuration : 1.2f;
            float p = Mathf.Clamp01(modeTimer / dur);
            float crouch = p < 0.48f ? Mathf.Clamp01(p / 0.20f) : Mathf.Clamp01(1f - (p - 0.48f) / 0.12f);
            float strike = (p >= 0.42f && p < 0.84f) ? Mathf.Sin((p - 0.42f) / 0.42f * Mathf.PI) : 0f;
            float sway = Mathf.Sin(modeTimer * 15f) * crouch;
            float land = p >= 0.74f ? Mathf.Sin(Mathf.Clamp01((p - 0.74f) / 0.26f) * Mathf.PI) : 0f;

            rootYOffset = -0.055f * crouch + 0.10f * strike + 0.012f * land;
            rootZOffset = 0.03f * crouch - 0.04f * strike;

            targetEulerThree[B_ROOT] = new Vector3(-0.10f * crouch + 0.18f * strike, sway * 0.06f, sway * 0.10f);
            targetEulerThree[B_SPINE_MID] = new Vector3(0.10f * crouch - 0.06f * strike, sway * 0.05f, sway * 0.08f);
            targetEulerThree[B_SPINE_CHEST] = new Vector3(0.12f * crouch - 0.08f * strike, sway * 0.04f, sway * 0.06f);
            targetEulerThree[B_NECK] = new Vector3(0.10f * crouch - 0.22f * strike, 0f, 0f);
            targetEulerThree[B_HEAD] = new Vector3(0.08f * crouch - 0.28f * strike + 0.06f * land, Mathf.Sin(t * 3f) * 0.10f, 0f);

            // 前腿：蓄力折叠 → 扑出伸直
            targetEulerThree[B_FL_UP] = new Vector3(0.52f * crouch - 1.10f * strike, 0f, 0.06f);
            targetEulerThree[B_FL_LO] = new Vector3(-0.92f * crouch + 0.45f * strike, 0f, 0f);
            targetEulerThree[B_FL_PAW] = new Vector3(0.28f * crouch + 0.20f * strike, 0f, 0f);
            targetEulerThree[B_FR_UP] = new Vector3(0.52f * crouch - 1.10f * strike, 0f, -0.06f);
            targetEulerThree[B_FR_LO] = new Vector3(-0.92f * crouch + 0.45f * strike, 0f, 0f);
            targetEulerThree[B_FR_PAW] = new Vector3(0.28f * crouch + 0.20f * strike, 0f, 0f);

            // 后腿：深蹲蓄力，扑击时略微蹬直
            targetEulerThree[B_BL_UP] = new Vector3(-0.62f * crouch + 0.10f * strike, 0f, 0.06f);
            targetEulerThree[B_BL_LO] = new Vector3(0.92f * crouch, 0f, 0f);
            targetEulerThree[B_BL_PAW] = new Vector3(-0.16f * crouch, 0f, 0f);
            targetEulerThree[B_BR_UP] = new Vector3(-0.62f * crouch + 0.10f * strike, 0f, -0.06f);
            targetEulerThree[B_BR_LO] = new Vector3(0.92f * crouch, 0f, 0f);
            targetEulerThree[B_BR_PAW] = new Vector3(-0.16f * crouch, 0f, 0f);

            // 尾巴甩动（蓄力时抖、扑击时甩）
            targetEulerThree[B_TAIL_1] = new Vector3(-0.10f - 0.40f * strike, Mathf.Sin(t * 9f) * (0.16f + 0.22f * strike), 0f);
            targetEulerThree[B_TAIL_2] = new Vector3(-0.06f - 0.34f * strike, Mathf.Sin(t * 9f - 0.7f) * (0.20f + 0.28f * strike), 0f);
            targetEulerThree[B_TAIL_3] = new Vector3(-0.02f - 0.24f * strike, Mathf.Sin(t * 9f - 1.4f) * (0.24f + 0.34f * strike), 0f);

            if (modeDuration > 0f && modeTimer >= modeDuration) SetMode(CatMode.Idle, 0f, silent: true);
        }
        else // Idle
        {
            float breath = Mathf.Sin(t * 2.1f);
            targetEulerThree[B_SPINE_MID].x = breath * 0.018f;
            targetEulerThree[B_SPINE_CHEST].x = -breath * 0.016f;
            float headYaw = ComputeCameraLookYawThree(cam, 0.35f, Mathf.Sin(t * 0.45f) * 0.16f);
            targetEulerThree[B_NECK].y = headYaw * 0.42f;
            targetEulerThree[B_HEAD] = new Vector3(Mathf.Sin(t * 0.8f) * 0.04f, headYaw * 0.58f, Mathf.Sin(t * 0.62f) * 0.05f);

            if (mood >= 70f) ApplyMoodTail(t, t * 1.6f, false);
            else
            {
                targetEulerThree[B_TAIL_1] = new Vector3(0.08f + Mathf.Sin(t * 0.9f) * 0.04f, Mathf.Sin(t * 1.15f) * 0.15f, 0f);
                targetEulerThree[B_TAIL_2] = new Vector3(0.08f, Mathf.Sin(t * 1.15f - 0.65f) * 0.22f, 0f);
                targetEulerThree[B_TAIL_3] = new Vector3(0.06f, Mathf.Sin(t * 1.15f - 1.30f) * 0.26f, 0f);
            }

            if (autonomousAI && modeTimer >= modeDuration)
            {
                PickNextAutonomousBehavior();
            }
        }

        targetEulerThree[B_EAR_L].z += earTwitchL;
        targetEulerThree[B_EAR_R].z += earTwitchR;

        // Eye state switching (open vs closed HD face atlas)
        bool shouldCloseEyes = (mode == CatMode.Sleep) || (mode == CatMode.Pet) || (mode == CatMode.Loaf && ((t % 4.6f) > 4.18f));
        if (shouldCloseEyes != eyeClosed)
        {
            eyeClosed = shouldCloseEyes;
            if (faceMatInstance != null)
            {
                Texture2D targetTex = (eyeClosed && faceClosedTexture != null) ? faceClosedTexture : faceOpenTexture;
                if (targetTex != null) faceMatInstance.SetTexture("_MainTex", targetTex);
            }
        }

        // Apply smoothed rotations to all 22 bones
        float smoothRate = (isMoving || mode == CatMode.Burp) ? 15.0f : 7.5f;
        for (int i = 0; i < 22; i++)
        {
            curEulerThree[i].x = Damp(curEulerThree[i].x, targetEulerThree[i].x, smoothRate, dt);
            curEulerThree[i].y = Damp(curEulerThree[i].y, targetEulerThree[i].y, smoothRate, dt);
            curEulerThree[i].z = Damp(curEulerThree[i].z, targetEulerThree[i].z, smoothRate, dt);
            if (bones[i] != null)
            {
                bones[i].localRotation = ThreeEulerToUnity(curEulerThree[i]);
            }
        }

        // Outfit dizzy: slight head wobble only (JS v1.4 bubble emoji, no 3D spiral eyes)
        if (dizzyTimer > 0f && bones[B_HEAD] != null)
        {
            float fade = Mathf.Clamp01(dizzyTimer / 0.8f);
            float wobble = Mathf.Sin(Time.time * 9.5f) * 0.12f * fade;
            bones[B_HEAD].localRotation = bones[B_HEAD].localRotation * Quaternion.Euler(0f, 0f, wobble * Mathf.Rad2Deg);
        }

        if (bones[B_ROOT] != null)
        {
            Vector3 lp = bones[B_ROOT].localPosition;
            lp.y = Damp(lp.y, rootRestLocalPos.y + rootYOffset, 10f, dt);
            lp.z = Damp(lp.z, rootRestLocalPos.z + rootZOffset, 10f, dt);
            bones[B_ROOT].localPosition = lp;
        }

        // Drive 4 Pose-Space Corrective BlendShapes (0=sleep, 1=groom, 2=scratch, 3=eat) on Body & Fur
        float tM0 = (mode == CatMode.Sleep) ? 1f : (mode == CatMode.Loaf ? 0.85f : 0f);
        float tM1 = (mode == CatMode.Groom) ? 1f : 0f;
        float tM2 = (mode == CatMode.Scratch) ? 1f : 0f;
        float tM3 = (mode == CatMode.Eat) ? 1f : 0f;
        float[] targets = { tM0, tM1, tM2, tM3 };
        for (int m = 0; m < 4; m++)
        {
            morphWeights[m] = Damp(morphWeights[m], targets[m], 7.5f, dt);
            float w100 = morphWeights[m] * 100f;
            if (bodyRenderer != null && bodyRenderer.sharedMesh != null && m < bodyRenderer.sharedMesh.blendShapeCount)
                bodyRenderer.SetBlendShapeWeight(m, w100);
            if (furRenderer != null && furRenderer.sharedMesh != null && m < furRenderer.sharedMesh.blendShapeCount)
                furRenderer.SetBlendShapeWeight(m, w100);
        }

        UpdateFloatingIcons(dt, cam);
    }

    float ComputeCameraLookYawThree(Camera cam, float clampRad, float fallback)
    {
        if (cam == null) return fallback;
        float toCamUnity = Mathf.Atan2(cam.transform.position.x - transform.position.x, cam.transform.position.z - transform.position.z);
        float relUnity = Mathf.DeltaAngle(facingYaw * Mathf.Rad2Deg, toCamUnity * Mathf.Rad2Deg) * Mathf.Deg2Rad;
        if (Mathf.Abs(relUnity) < 1.2f)
        {
            // Negate because ThreeEulerToUnity negates Y
            return Mathf.Clamp(-relUnity * 0.45f, -clampRad, clampRad);
        }
        return fallback;
    }

    void SpawnFloatingIcon(bool isHeart)
    {
        EnsureIconMaterials();
        var go = GameObject.CreatePrimitive(PrimitiveType.Quad);
        go.name = isHeart ? "HeartFX" : "ZzzFX";
        var col = go.GetComponent<Collider>();
        if (col != null) Destroy(col);

        Vector3 hp = GetHeadPoint();
        go.transform.position = hp + new Vector3(UnityEngine.Random.Range(-0.18f, 0.18f), 0.24f, UnityEngine.Random.Range(-0.15f, 0.15f));
        go.transform.localScale = Vector3.one * (isHeart ? 0.24f : 0.28f);
        var mr = go.GetComponent<MeshRenderer>();
        mr.material = new Material(isHeart ? s_heartMat : s_zzzMat);
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;

        floatingIcons.Add(new FloatingIcon
        {
            go = go,
            rend = mr,
            age = 0f,
            vx = UnityEngine.Random.Range(-0.12f, 0.12f),
            baseColor = mr.material.color
        });
    }

    void UpdateFloatingIcons(float dt, Camera cam)
    {
        for (int i = floatingIcons.Count - 1; i >= 0; i--)
        {
            var f = floatingIcons[i];
            f.age += dt;
            if (f.age >= 1.35f || f.go == null)
            {
                if (f.go != null) Destroy(f.go);
                floatingIcons.RemoveAt(i);
                continue;
            }
            f.go.transform.position += new Vector3(f.vx * dt, 0.42f * dt, 0f);
            if (cam != null) f.go.transform.rotation = cam.transform.rotation;
            Color c = f.baseColor;
            c.a = Mathf.Clamp01(1f - f.age / 1.35f);
            f.rend.material.color = c;
            floatingIcons[i] = f;
        }
    }

    static void EnsureIconMaterials()
    {
        if (s_heartMat != null && s_zzzMat != null) return;
        Shader sh = Shader.Find("Sprites/Default");
        if (sh == null) sh = Shader.Find("Unlit/Transparent");

        // Procedural crisp pink heart texture
        var ht = new Texture2D(64, 64, TextureFormat.RGBA32, false);
        for (int y = 0; y < 64; y++)
        {
            for (int x = 0; x < 64; x++)
            {
                float u = (x - 32f) / 22f;
                float v = (y - 28f) / 22f;
                float eq = Mathf.Pow(u * u + v * v - 1f, 3f) - u * u * v * v * v;
                float a = Mathf.Clamp01(-eq * 12f);
                ht.SetPixel(x, y, new Color(1f, 0.42f, 0.56f, a));
            }
        }
        ht.Apply();
        s_heartMat = new Material(sh) { mainTexture = ht, color = Color.white };

        // Procedural soft sky-blue sleep bubble texture
        var zt = new Texture2D(64, 64, TextureFormat.RGBA32, false);
        for (int y = 0; y < 64; y++)
        {
            for (int x = 0; x < 64; x++)
            {
                float dx = (x - 32f) / 22f;
                float dy = (y - 32f) / 22f;
                float d = Mathf.Sqrt(dx * dx + dy * dy);
                float a = Mathf.Clamp01((1f - d) * 4f) * 0.85f;
                zt.SetPixel(x, y, new Color(0.55f, 0.76f, 1.0f, a));
            }
        }
        zt.Apply();
        s_zzzMat = new Material(sh) { mainTexture = zt, color = Color.white };
    }
}
