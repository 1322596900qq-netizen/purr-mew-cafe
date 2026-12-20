using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 web/js/toy_ball.js + v12.1 升级：
// - 球底交互提示光圈（静止灰色呼吸提示可拖拽；拖拽/滚动/猫猫玩耍时变亮蓝色！）
// - 丢到游离猫猫（发呆/散步/揣手手，除 coco）面前立即触发连续玩 5~6 下
// - 每次拍球消耗 6 点「想玩」，想玩不足 (< 6) 自动停玩；想玩高时可由 CatAiCoordinator 触发
// - 严格先转向再沿 forward 前进，零平移/倒退走路
public class ToyBallSystem : MonoBehaviour
{
    public static ToyBallSystem Instance { get; private set; }

    public Transform BallTransform { get; private set; }
    public float BallRadius { get; private set; } = 0.28f;
    public Vector3 Velocity { get; private set; }
    public bool IsHeld { get; private set; }

    const float PlayCostPerHit = 6f;

    class CatBallState
    {
        public bool chasing;
        public bool pausingHit;
        public float pauseHitTimer;
        public int hitsLeft;
        public float timer;
        public float cool;
        public float think;
        public float stallTimer;
        public Vector2 lastPos;
        public readonly List<Vector2> path = new List<Vector2>(32);
        public int wpIdx;
        public float repathTimer;
    }

    readonly Dictionary<RiggedCatController, CatBallState> states = new Dictionary<RiggedCatController, CatBallState>();
    readonly HashSet<RiggedCatController> busyCats = new HashSet<RiggedCatController>();
    float lastMoveTime;
    float lastTossTime = -100f;
    float simClock;
    RoomDefinitions.RoomSpec currentSpec;

    Material ballMat;
    Texture2D ballTex;
    Transform ringTransform;
    Material ringMat;
    Mesh ringMesh;

    public bool IsCatChasing(RiggedCatController c) => c != null && busyCats.Contains(c);

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        BuildBallVisual();
        BuildGroundRing();
    }

    void BuildBallVisual()
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        go.name = "ToyBeachBall";
        go.transform.SetParent(transform, false);
        BallTransform = go.transform;

        // 彩色六瓣沙滩球贴图
        ballTex = new Texture2D(128, 64, TextureFormat.RGBA32, false);
        Color[] stripes =
        {
            new Color(0.95f, 0.34f, 0.38f), new Color(0.98f, 0.96f, 0.92f),
            new Color(0.98f, 0.78f, 0.26f), new Color(0.98f, 0.96f, 0.92f),
            new Color(0.28f, 0.68f, 0.95f), new Color(0.98f, 0.96f, 0.92f)
        };
        for (int x = 0; x < 128; x++)
        {
            Color col = stripes[(x * 6) / 128];
            for (int y = 0; y < 64; y++)
            {
                bool cap = y < 6 || y >= 58;
                ballTex.SetPixel(x, y, cap ? Color.white : col);
            }
        }
        ballTex.Apply();
        Shader sh = Shader.Find("PurrMew/PBRVertexColor");
        if (sh == null) sh = Shader.Find("Standard");
        ballMat = new Material(sh);
        ballMat.SetTexture("_MainTex", ballTex);
        if (ballMat.HasProperty("_UseVertexColor")) ballMat.SetFloat("_UseVertexColor", 0f);
        if (ballMat.HasProperty("_Glossiness")) ballMat.SetFloat("_Glossiness", 0.65f);
        go.GetComponent<Renderer>().sharedMaterial = ballMat;
    }

    void BuildGroundRing()
    {
        var rGo = new GameObject("ToyBallGroundRing");
        rGo.transform.SetParent(transform, false);
        ringTransform = rGo.transform;

        const int segs = 40;
        const float rIn = 1.18f;
        const float rOut = 1.48f;
        ringMesh = new Mesh { name = "ToyBallRingMesh" };
        var verts = new Vector3[segs * 2];
        var tris = new int[segs * 6];
        for (int i = 0; i < segs; i++)
        {
            float a = (i / (float)segs) * Mathf.PI * 2f;
            float c = Mathf.Cos(a), s = Mathf.Sin(a);
            verts[i * 2] = new Vector3(c * rIn, 0f, s * rIn);
            verts[i * 2 + 1] = new Vector3(c * rOut, 0f, s * rOut);
            int next = (i + 1) % segs;
            int ti = i * 6;
            tris[ti] = i * 2; tris[ti + 1] = i * 2 + 1; tris[ti + 2] = next * 2 + 1;
            tris[ti + 3] = i * 2; tris[ti + 4] = next * 2 + 1; tris[ti + 5] = next * 2;
        }
        ringMesh.vertices = verts;
        ringMesh.triangles = tris;
        ringMesh.RecalculateNormals();

        var mf = rGo.AddComponent<MeshFilter>();
        mf.sharedMesh = ringMesh;
        var mr = rGo.AddComponent<MeshRenderer>();
        Shader sh = Shader.Find("Sprites/Default") ?? Shader.Find("Unlit/Color");
        ringMat = new Material(sh);
        ringMat.color = new Color(0.765f, 0.784f, 0.812f, 0.68f); // #c3c8cf 柔和灰圈
        mr.sharedMaterial = ringMat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;
    }

    public void SetRoom(RoomDefinitions.RoomSpec spec)
    {
        currentSpec = spec;
        ResetState();
        if (spec == null || BallTransform == null) return;
        BallRadius = Mathf.Clamp(0.21f * (spec.bigCatScale / 1.25f), 0.18f, 0.42f);
        BallTransform.localScale = Vector3.one * (BallRadius * 2f);
        if (ringTransform != null) ringTransform.localScale = new Vector3(BallRadius, 1f, BallRadius);

        Vector2 spawn = new Vector2((spec.bounds.minX + spec.bounds.maxX) * 0.5f, (spec.bounds.minZ + spec.bounds.maxZ) * 0.5f);
        if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.FindNearestWalkable(spawn.x, spawn.y, 12, out Vector2 ok))
            spawn = ok;
        float groundY = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(spawn.x, spawn.y) : 0f;
        BallTransform.position = new Vector3(spawn.x, groundY + BallRadius, spawn.y);
        Velocity = Vector3.zero;
        UpdateGroundRing(0f);
    }

    public void ResetState()
    {
        IsHeld = false;
        Velocity = Vector3.zero;
        foreach (var kv in states)
        {
            kv.Value.chasing = false;
            kv.Value.pausingHit = false;
            kv.Value.hitsLeft = 0;
            kv.Value.timer = 0f;
            kv.Value.stallTimer = 0f;
            kv.Value.cool = 0.8f;
            kv.Value.path.Clear();
            if (kv.Key != null) kv.Key.externalWalk = false;
        }
        busyCats.Clear();
    }

    public void ReleaseCat(RiggedCatController c, float cool = 5f)
    {
        if (c == null) return;
        busyCats.Remove(c);
        if (states.TryGetValue(c, out var st))
        {
            st.chasing = false;
            st.pausingHit = false;
            st.hitsLeft = 0;
            st.timer = 0f;
            st.stallTimer = 0f;
            st.cool = Mathf.Max(st.cool, cool);
            st.path.Clear();
        }
        c.externalWalk = false;
    }

    public void BeginGrab()
    {
        IsHeld = true;
        Velocity = Vector3.zero;
    }

    public void DragBallTo(float wx, float wz)
    {
        if (!IsHeld || BallTransform == null || currentSpec == null) return;
        var b = currentSpec.bounds;
        float pad = BallRadius + 0.14f;
        wx = Mathf.Clamp(wx, b.minX + pad, b.maxX - pad);
        wz = Mathf.Clamp(wz, b.minZ + pad, b.maxZ - pad);
        float y = (HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(wx, wz) : 0f) + BallRadius + 0.35f;
        Vector3 p = new Vector3(wx, y, wz);
        Vector3 dummyVel = Vector3.zero;
        ResolveBallObstacles(ref p, ref dummyVel, checkWalkable: false);
        BallTransform.position = p;
    }

    public void ReleaseThrow(Vector3 throwVel)
    {
        IsHeld = false;
        Velocity = Vector3.zero;
        lastTossTime = simClock;
        GiveImpulse(throwVel);
        TriggerNearbyFreeCat(true);
    }

    public void GiveImpulse(Vector3 impulse)
    {
        Velocity += impulse;
        Vector2 xz = new Vector2(Velocity.x, Velocity.z);
        if (xz.magnitude > 6.0f)
        {
            xz = xz.normalized * 6.0f;
            Velocity = new Vector3(xz.x, Velocity.y, xz.y);
        }
        Velocity = new Vector3(Velocity.x, Mathf.Min(Velocity.y, 4.2f), Velocity.z);
        lastMoveTime = simClock;
    }

    public bool CanCatPlayBall(RiggedCatController c, CatAiCoordinator ai)
    {
        if (c == null || !c.gameObject.activeInHierarchy) return false;
        if (c.catKey == "coco") return false; // coco 对滚球不感兴趣
        if (c.play < PlayCostPerHit) return false; // 想玩不足则不玩
        if (ai != null && (ai.IsCatBusy(c) || !ai.IsCatFree(c))) return false;
        return true;
    }

    public bool StartPlaySession(RiggedCatController c, int hits = 5)
    {
        if (BallTransform == null) return false;
        var ai = CatAiCoordinator.Instance;
        if (!CanCatPlayBall(c, ai)) return false;
        if (!states.TryGetValue(c, out var st))
        {
            st = new CatBallState();
            states[c] = st;
        }
        st.cool = 0f;
        st.chasing = true;
        st.pausingHit = false;
        st.hitsLeft = Mathf.Clamp(hits, 5, 6);
        st.timer = 9.0f;
        st.stallTimer = 0f;
        st.repathTimer = 0f;
        st.lastPos = new Vector2(c.transform.position.x, c.transform.position.z);
        st.path.Clear();
        busyCats.Add(c);
        c.externalWalk = true;
        if (c.mode != RiggedCatController.CatMode.Walk) c.SetMode(RiggedCatController.CatMode.Walk, 9.0f, true);
        c.ShowBubble("👀", 1.8f);
        return true;
    }

    void TriggerNearbyFreeCat(bool fromToss)
    {
        if (BallTransform == null) return;
        var ai = CatAiCoordinator.Instance;
        var cats = RiggedCatController.AllCats;
        Vector3 bp = BallTransform.position;
        RiggedCatController best = null;
        float bestD = fromToss ? 5.2f : 3.6f;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (!CanCatPlayBall(c, ai)) continue;
            if (states.TryGetValue(c, out var s) && (s.chasing || s.pausingHit)) continue;
            float d = Vector2.Distance(new Vector2(bp.x, bp.z), new Vector2(c.transform.position.x, c.transform.position.z));
            if (d < bestD) { bestD = d; best = c; }
        }
        if (best != null) StartPlaySession(best, Random.Range(5, 7));
    }

    public void Step(float dt, List<RiggedCatController> cats, CatAiCoordinator ai)
    {
        if (BallTransform == null || currentSpec == null) return;
        dt = Mathf.Min(dt, 0.05f);
        simClock += dt;

        if (!IsHeld) IntegrateBall(dt);
        UpdateGroundRing(dt);
        UpdateCatChasing(dt, cats, ai);
    }

    void UpdateGroundRing(float dt)
    {
        if (ringTransform == null || ringMat == null || BallTransform == null) return;
        Vector3 bp = BallTransform.position;
        float gy = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(bp.x, bp.z) : 0f;
        ringTransform.position = new Vector3(bp.x, gy + 0.022f, bp.z);
        float speed = Mathf.Sqrt(Velocity.x * Velocity.x + Velocity.z * Velocity.z);
        bool hot = IsHeld || speed > 0.35f || busyCats.Count > 0;
        if (hot)
        {
            float a = IsHeld ? 0.95f : 0.84f;
            ringMat.color = new Color(0.220f, 0.741f, 0.973f, a); // #38bdf8 交互蓝圈
        }
        else
        {
            float a = 0.62f + 0.10f * Mathf.Sin(simClock * 2.2f);
            ringMat.color = new Color(0.765f, 0.784f, 0.812f, a); // #c3c8cf 静止灰圈提示可拖拽
        }
    }

    void ResolveBallObstacles(ref Vector3 pos, ref Vector3 vel, bool checkWalkable)
    {
        if (currentSpec != null)
        {
            var b = currentSpec.bounds;
            float pad = BallRadius + 0.14f;
            if (pos.x < b.minX + pad) { pos.x = b.minX + pad; vel.x = Mathf.Abs(vel.x) * 0.45f; }
            if (pos.x > b.maxX - pad) { pos.x = b.maxX - pad; vel.x = -Mathf.Abs(vel.x) * 0.45f; }
            if (pos.z < b.minZ + pad) { pos.z = b.minZ + pad; vel.z = Mathf.Abs(vel.z) * 0.45f; }
            if (pos.z > b.maxZ - pad) { pos.z = b.maxZ - pad; vel.z = -Mathf.Abs(vel.z) * 0.45f; }
        }

        var hpa = HpaPathfinder.Instance;
        if (hpa != null && hpa.ActiveObstacles != null)
        {
            var obs = hpa.ActiveObstacles;
            float rad = BallRadius + 0.03f;
            float bottom = pos.y - BallRadius;
            for (int pass = 0; pass < 2; pass++)
            {
                for (int i = 0; i < obs.Count; i++)
                {
                    var o = obs[i];
                    float blockTop = Mathf.Max(o.maxY, o.topY);
                    if (blockTop < 0.08f) continue; // 忽略薄地毯/猫抓板
                    if (bottom > blockTop + 0.06f) continue;

                    if (o.isCircle)
                    {
                        float dx = pos.x - o.x, dz = pos.z - o.z;
                        float d = Mathf.Sqrt(dx * dx + dz * dz);
                        float need = o.r + rad;
                        if (d < need)
                        {
                            float nx = d > 0.0001f ? dx / d : 1f;
                            float nz = d > 0.0001f ? dz / d : 0f;
                            pos.x = o.x + nx * need;
                            pos.z = o.z + nz * need;
                            float vd = vel.x * nx + vel.z * nz;
                            if (vd < 0f)
                            {
                                vel.x -= 1.45f * vd * nx;
                                vel.z -= 1.45f * vd * nz;
                            }
                        }
                    }
                    else
                    {
                        float cx = Mathf.Clamp(pos.x, o.minX, o.maxX);
                        float cz = Mathf.Clamp(pos.z, o.minZ, o.maxZ);
                        float dx = pos.x - cx, dz = pos.z - cz;
                        float d = Mathf.Sqrt(dx * dx + dz * dz);
                        if (d < rad)
                        {
                            if (d > 0.0001f)
                            {
                                float nx = dx / d, nz = dz / d;
                                pos.x = cx + nx * rad;
                                pos.z = cz + nz * rad;
                                float vd = vel.x * nx + vel.z * nz;
                                if (vd < 0f)
                                {
                                    vel.x -= 1.45f * vd * nx;
                                    vel.z -= 1.45f * vd * nz;
                                }
                            }
                            else
                            {
                                float dl = pos.x - o.minX, dr = o.maxX - pos.x;
                                float dn = pos.z - o.minZ, df = o.maxZ - pos.z;
                                float m = Mathf.Min(Mathf.Min(dl, dr), Mathf.Min(dn, df));
                                if (m == dl) { pos.x = o.minX - rad; vel.x = -Mathf.Abs(vel.x) * 0.55f; }
                                else if (m == dr) { pos.x = o.maxX + rad; vel.x = Mathf.Abs(vel.x) * 0.55f; }
                                else if (m == dn) { pos.z = o.minZ - rad; vel.z = -Mathf.Abs(vel.z) * 0.55f; }
                                else { pos.z = o.maxZ + rad; vel.z = Mathf.Abs(vel.z) * 0.55f; }
                            }
                        }
                    }
                }
            }
        }

        // 额外兜底：确保落地滚动的大皮球永远不会滚进床底/墙外等猫猫无法到达的死角！
        if (checkWalkable && hpa != null)
        {
            float floorY = hpa.SampleHeight(pos.x, pos.z);
            if (pos.y - BallRadius <= floorY + 0.16f && !hpa.IsWalkable(pos.x, pos.z))
            {
                if (hpa.FindNearestWalkable(pos.x, pos.z, 6, out Vector2 ok))
                {
                    float dx = ok.x - pos.x, dz = ok.y - pos.z;
                    float len = Mathf.Sqrt(dx * dx + dz * dz);
                    pos.x = ok.x;
                    pos.z = ok.y;
                    if (len > 0.001f)
                    {
                        float nx = dx / len, nz = dz / len;
                        float vd = vel.x * nx + vel.z * nz;
                        if (vd < 0f)
                        {
                            vel.x -= 1.55f * vd * nx;
                            vel.z -= 1.55f * vd * nz;
                        }
                    }
                }
            }
        }

        if (currentSpec != null)
        {
            var b = currentSpec.bounds;
            float pad = BallRadius + 0.14f;
            pos.x = Mathf.Clamp(pos.x, b.minX + pad, b.maxX - pad);
            pos.z = Mathf.Clamp(pos.z, b.minZ + pad, b.maxZ - pad);
        }
    }

    void IntegrateBall(float dt)
    {
        Vector3 pos = BallTransform.position;
        Vector3 vel = Velocity;
        float horizSp = Mathf.Sqrt(vel.x * vel.x + vel.z * vel.z);
        int subSteps = Mathf.Clamp(Mathf.CeilToInt((horizSp * dt) / Mathf.Max(0.08f, BallRadius * 0.42f)), 1, 6);
        float subDt = dt / subSteps;

        for (int s = 0; s < subSteps; s++)
        {
            vel.y -= 13.5f * subDt;
            pos += vel * subDt;
            ResolveBallObstacles(ref pos, ref vel, checkWalkable: true);

            float floorY = (HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(pos.x, pos.z) : 0f) + BallRadius;
            if (pos.y <= floorY)
            {
                pos.y = floorY;
                vel.y = Mathf.Abs(vel.y) > 2.8f ? -vel.y * 0.24f : 0f;
                float damp = Mathf.Exp(-2.8f * subDt);
                vel.x *= damp; vel.z *= damp;
                if (Mathf.Sqrt(vel.x * vel.x + vel.z * vel.z) < 0.24f && Mathf.Abs(vel.y) < 0.35f) vel = Vector3.zero;
            }
            else
            {
                float damp = Mathf.Exp(-0.5f * subDt);
                vel.x *= damp; vel.z *= damp;
            }
        }

        BallTransform.position = pos;
        Velocity = vel;

        float sp = Mathf.Sqrt(vel.x * vel.x + vel.z * vel.z);
        if (sp > 0.015f)
        {
            Vector3 rollAxis = new Vector3(vel.z, 0f, -vel.x).normalized;
            BallTransform.Rotate(rollAxis, (sp * dt / BallRadius) * Mathf.Rad2Deg, Space.World);
        }
    }

    void UpdateCatChasing(float dt, List<RiggedCatController> cats, CatAiCoordinator ai)
    {
        if (cats == null || ai == null) return;
        Vector3 bp = BallTransform.position;
        float ballSpeed = Mathf.Sqrt(Velocity.x * Velocity.x + Velocity.z * Velocity.z);
        if (ballSpeed > 0.85f) lastMoveTime = simClock;

        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy) continue;
            if (!states.TryGetValue(c, out var st))
            {
                st = new CatBallState { think = 0.45f };
                states[c] = st;
            }
            if (st.cool > 0f) st.cool = Mathf.Max(0f, st.cool - dt);

            if (st.pausingHit)
            {
                if (IsHeld || ai.IsCatBusy(c)) { EndChase(c, st, 2f); continue; }
                st.pauseHitTimer -= dt;
                if (st.pauseHitTimer <= 0f)
                {
                    st.pausingHit = false;
                    if (st.hitsLeft > 0 && c.play >= PlayCostPerHit)
                    {
                        st.chasing = true;
                        st.timer = 9.0f;
                        st.stallTimer = 0f;
                        st.repathTimer = 0f;
                        st.lastPos = new Vector2(c.transform.position.x, c.transform.position.z);
                        c.externalWalk = true;
                        if (c.mode != RiggedCatController.CatMode.Walk) c.SetMode(RiggedCatController.CatMode.Walk, 9.0f, true);
                    }
                    else
                    {
                        EndChase(c, st, Random.Range(12f, 18f));
                    }
                }
                continue;
            }

            if (st.chasing)
            {
                if (IsHeld || ai.IsCatBusy(c)) { EndChase(c, st, 3f); continue; }
                st.timer -= dt;
                if (st.timer <= 0f) { EndChase(c, st, 6f); continue; }

                st.stallTimer += dt;
                if (st.stallTimer >= 0.6f)
                {
                    Vector2 curXZ = new Vector2(c.transform.position.x, c.transform.position.z);
                    if (Vector2.Distance(curXZ, st.lastPos) >= 0.08f)
                    {
                        st.stallTimer = 0f;
                        st.lastPos = curXZ;
                    }
                    else if (st.stallTimer >= 2.2f)
                    {
                        EndChase(c, st, 6f);
                        continue;
                    }
                }

                st.repathTimer -= dt;
                if (st.repathTimer <= 0f || st.path.Count == 0)
                {
                    st.repathTimer = 0.65f;
                    st.wpIdx = 0;
                    if (HpaPathfinder.Instance == null ||
                        !HpaPathfinder.Instance.FindPath(c.transform.position.x, c.transform.position.z, bp.x, bp.z, st.path, 4))
                    {
                        EndChase(c, st, 6f);
                        continue;
                    }
                }

                float speed = 0.98f * c.ScaleRatio;
                if (st.wpIdx < st.path.Count)
                {
                    Vector2 wp = st.path[st.wpIdx];
                    Vector3 cp = c.transform.position;
                    float dx = wp.x - cp.x, dz = wp.y - cp.z;
                    float dWp = Mathf.Sqrt(dx * dx + dz * dz);
                    if (dWp < 0.25f * c.ScaleRatio) st.wpIdx++;
                    else
                    {
                        // 严格先转向再沿 forward 前进，零平移/倒退！
                        float targetYaw = Mathf.Atan2(dx, dz) * Mathf.Rad2Deg;
                        c.transform.rotation = Quaternion.RotateTowards(c.transform.rotation, Quaternion.Euler(0f, targetYaw, 0f), 460f * dt);
                        float yawErrDeg = Mathf.Abs(Mathf.DeltaAngle(c.transform.eulerAngles.y, targetYaw));
                        float align = yawErrDeg > 45f ? 0f : Mathf.Cos(yawErrDeg * Mathf.Deg2Rad);
                        if (align > 0.01f)
                        {
                            float step = Mathf.Min(dWp, speed * dt) * align;
                            Vector3 fwd = c.transform.forward;
                            c.transform.position = new Vector3(cp.x + fwd.x * step, cp.y, cp.z + fwd.z * step);
                        }
                    }
                }

                float realDist = Vector2.Distance(new Vector2(bp.x, bp.z), new Vector2(c.transform.position.x, c.transform.position.z));
                float hitDist = BallRadius * 2.2f + 0.38f;
                if (realDist < hitDist)
                {
                    Vector2 dir = new Vector2(bp.x - c.transform.position.x, bp.z - c.transform.position.z);
                    if (dir.sqrMagnitude < 0.0001f) dir = Vector2.right;
                    dir.Normalize();
                    // 轻微偏角让球在房间空地弹滚，方便连续追拍 5~6 下
                    float ang = Random.Range(-0.35f, 0.35f);
                    float ca = Mathf.Cos(ang), sa = Mathf.Sin(ang);
                    Vector2 kick = new Vector2(dir.x * ca - dir.y * sa, dir.x * sa + dir.y * ca);
                    float power = Random.Range(1.35f, 1.80f) * c.ScaleRatio;
                    GiveImpulse(new Vector3(kick.x * power, 0.85f, kick.y * power));
                    if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);
                    c.ShowBubble("😆", 1.6f);

                    // 每次拍球消耗 6 点想玩，心情提升
                    c.play = Mathf.Max(0f, c.play - PlayCostPerHit);
                    c.mood = Mathf.Min(100f, c.mood + 3.5f);
                    st.hitsLeft = Mathf.Max(0, st.hitsLeft - 1);

                    if (st.hitsLeft > 0 && c.play >= PlayCostPerHit)
                    {
                        st.chasing = false;
                        st.pausingHit = true;
                        // 拍完球先播一段扑球动作（1.2s），停顿要盖住它，避免立刻被下一轮追球打断
                        st.pauseHitTimer = Random.Range(1.05f, 1.30f);
                        c.externalWalk = false;
                        if (c.mode == RiggedCatController.CatMode.Walk) c.SetMode(RiggedCatController.CatMode.Pounce, 1.2f, true);
                    }
                    else
                    {
                        EndChase(c, st, Random.Range(12f, 18f));
                    }
                    continue;
                }
                if (st.wpIdx >= st.path.Count && realDist >= hitDist + 0.15f)
                {
                    EndChase(c, st, 8f);
                    continue;
                }
                continue;
            }

            st.think -= dt;
            if (st.think > 0f || st.cool > 0f) continue;
            st.think = 0.45f;
            if (!CanCatPlayBall(c, ai)) continue;

            bool movedRecently = (simClock - lastMoveTime) < 3.5f;
            bool tossedRecently = (simClock - lastTossTime) < 5.0f;
            float dist = Vector2.Distance(new Vector2(bp.x, bp.z), new Vector2(c.transform.position.x, c.transform.position.z));
            if (!movedRecently && HpaPathfinder.Instance != null && !HpaPathfinder.Instance.IsWalkable(bp.x, bp.z))
            {
                if (!HpaPathfinder.Instance.FindNearestWalkable(bp.x, bp.z, 3, out Vector2 nw) ||
                    Vector2.Distance(nw, new Vector2(bp.x, bp.z)) > BallRadius * 2.2f + 0.45f)
                    continue;
            }

            if ((tossedRecently && dist < 4.4f) || (movedRecently && dist < 3.6f))
            {
                StartPlaySession(c, Random.Range(5, 7));
                continue;
            }
            if (dist < 2.8f && c.play >= 25f && Random.value < 0.55f)
            {
                StartPlaySession(c, Random.Range(5, 7));
            }
        }
    }

    void EndChase(RiggedCatController c, CatBallState st, float cool)
    {
        st.chasing = false;
        st.pausingHit = false;
        st.hitsLeft = 0;
        st.timer = 0f;
        st.stallTimer = 0f;
        st.path.Clear();
        st.cool = cool;
        busyCats.Remove(c);
        c.externalWalk = false;
        if (c.mode == RiggedCatController.CatMode.Walk) c.SetMode(RiggedCatController.CatMode.Idle, 0f, true);
    }

    void OnDestroy()
    {
        if (ballMat != null) Destroy(ballMat);
        if (ballTex != null) Destroy(ballTex);
        if (ringMat != null) Destroy(ringMat);
        if (ringMesh != null) Destroy(ringMesh);
    }
}
