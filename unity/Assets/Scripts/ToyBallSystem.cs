using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 web/js/toy_ball.js（含任务 2 全部修复：真实距离判拍、2.2s 防死追、8.5s 硬超时、墙角放弃、状态复位）
public class ToyBallSystem : MonoBehaviour
{
    public static ToyBallSystem Instance { get; private set; }

    public Transform BallTransform { get; private set; }
    public float BallRadius { get; private set; } = 0.28f;
    public Vector3 Velocity { get; private set; }
    public bool IsHeld { get; private set; }

    class CatBallState
    {
        public bool chasing;
        public float timer;
        public float cool;
        public float think;
        public int plays;
        public float stallTimer;
        public Vector2 lastPos;
        public readonly List<Vector2> path = new List<Vector2>(32);
        public int wpIdx;
        public float repathTimer;
    }

    readonly Dictionary<RiggedCatController, CatBallState> states = new Dictionary<RiggedCatController, CatBallState>();
    readonly HashSet<RiggedCatController> busyCats = new HashSet<RiggedCatController>();
    float lastMoveTime;
    float simClock;
    RoomDefinitions.RoomSpec currentSpec;
    Material ballMat;
    Texture2D ballTex;

    public bool IsCatChasing(RiggedCatController c) => c != null && busyCats.Contains(c);

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        BuildBallVisual();
    }

    void BuildBallVisual()
    {
        var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        go.name = "ToyBeachBall";
        go.transform.SetParent(transform, false);
        BallTransform = go.transform;

        // 彩色六瓣沙滩球贴图（一次性创建）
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

    public void SetRoom(RoomDefinitions.RoomSpec spec)
    {
        currentSpec = spec;
        ResetState();
        if (spec == null || BallTransform == null) return;
        BallRadius = Mathf.Clamp(0.21f * (spec.bigCatScale / 1.25f), 0.18f, 0.42f);
        BallTransform.localScale = Vector3.one * (BallRadius * 2f);

        Vector2 spawn = new Vector2((spec.bounds.minX + spec.bounds.maxX) * 0.5f, (spec.bounds.minZ + spec.bounds.maxZ) * 0.5f);
        if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.FindNearestWalkable(spawn.x, spawn.y, 12, out Vector2 ok))
            spawn = ok;
        float y = (HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(spawn.x, spawn.y) : 0f) + BallRadius;
        BallTransform.position = new Vector3(spawn.x, y, spawn.y);
        Velocity = Vector3.zero;
    }

    public void ResetState()
    {
        IsHeld = false;
        Velocity = Vector3.zero;
        foreach (var kv in states)
        {
            kv.Value.chasing = false;
            kv.Value.timer = 0f;
            kv.Value.stallTimer = 0f;
            kv.Value.cool = 1.0f;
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
        float pad = BallRadius * 0.9f;
        wx = Mathf.Clamp(wx, b.minX + pad, b.maxX - pad);
        wz = Mathf.Clamp(wz, b.minZ + pad, b.maxZ - pad);
        float y = (HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(wx, wz) : 0f) + BallRadius + 0.35f;
        BallTransform.position = new Vector3(wx, y, wz);
    }

    public void ReleaseThrow(Vector3 throwVel)
    {
        IsHeld = false;
        Velocity = Vector3.zero;
        GiveImpulse(throwVel);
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

    public void Step(float dt, List<RiggedCatController> cats, CatAiCoordinator ai)
    {
        if (BallTransform == null || currentSpec == null) return;
        dt = Mathf.Min(dt, 0.05f);
        simClock += dt;

        if (!IsHeld) IntegrateBall(dt);
        UpdateCatChasing(dt, cats, ai);
    }

    void IntegrateBall(float dt)
    {
        Vector3 pos = BallTransform.position;
        Vector3 vel = Velocity;
        vel.y -= 13.5f * dt;
        pos += vel * dt;

        var b = currentSpec.bounds;
        float pad = BallRadius * 0.9f;
        if (pos.x < b.minX + pad) { pos.x = b.minX + pad; vel.x = Mathf.Abs(vel.x) * 0.35f; }
        if (pos.x > b.maxX - pad) { pos.x = b.maxX - pad; vel.x = -Mathf.Abs(vel.x) * 0.35f; }
        if (pos.z < b.minZ + pad) { pos.z = b.minZ + pad; vel.z = Mathf.Abs(vel.z) * 0.35f; }
        if (pos.z > b.maxZ - pad) { pos.z = b.maxZ - pad; vel.z = -Mathf.Abs(vel.z) * 0.35f; }

        float floorY = (HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(pos.x, pos.z) : 0f) + BallRadius;
        if (pos.y <= floorY)
        {
            pos.y = floorY;
            vel.y = Mathf.Abs(vel.y) > 2.8f ? -vel.y * 0.24f : 0f;
            float damp = Mathf.Exp(-2.8f * dt);
            vel.x *= damp; vel.z *= damp;
            if (Mathf.Sqrt(vel.x * vel.x + vel.z * vel.z) < 0.24f && Mathf.Abs(vel.y) < 0.35f) vel = Vector3.zero;
        }
        else
        {
            float damp = Mathf.Exp(-0.5f * dt);
            vel.x *= damp; vel.z *= damp;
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
                st = new CatBallState { think = 0.5f };
                states[c] = st;
            }
            if (st.cool > 0f) st.cool = Mathf.Max(0f, st.cool - dt);

            if (st.chasing)
            {
                if (IsHeld || ai.IsCatBusy(c)) { EndChase(c, st, 4f); continue; }
                st.timer -= dt;
                if (st.timer <= 0f) { EndChase(c, st, 7f); continue; }

                // 2.2s 防原地死追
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
                        EndChase(c, st, 8f);
                        continue;
                    }
                }

                st.repathTimer -= dt;
                if (st.repathTimer <= 0f || st.path.Count == 0)
                {
                    st.repathTimer = 0.7f;
                    st.wpIdx = 0;
                    if (HpaPathfinder.Instance == null ||
                        !HpaPathfinder.Instance.FindPath(c.transform.position.x, c.transform.position.z, bp.x, bp.z, st.path, 4))
                    {
                        EndChase(c, st, 8f);
                        continue;
                    }
                }

                float speed = 0.95f * c.ScaleRatio;
                if (st.wpIdx < st.path.Count)
                {
                    Vector2 wp = st.path[st.wpIdx];
                    Vector3 cp = c.transform.position;
                    float dx = wp.x - cp.x, dz = wp.y - cp.z;
                    float dWp = Mathf.Sqrt(dx * dx + dz * dz);
                    if (dWp < 0.25f * c.ScaleRatio) st.wpIdx++;
                    else
                    {
                        float step = Mathf.Min(dWp, speed * dt);
                        c.transform.position = new Vector3(cp.x + (dx / dWp) * step, cp.y, cp.z + (dz / dWp) * step);
                        float yaw = Mathf.Atan2(dx, dz) * Mathf.Rad2Deg;
                        c.transform.rotation = Quaternion.RotateTowards(c.transform.rotation, Quaternion.Euler(0, yaw, 0), 240f * dt);
                    }
                }

                float realDist = Vector2.Distance(new Vector2(bp.x, bp.z), new Vector2(c.transform.position.x, c.transform.position.z));
                float hitDist = BallRadius * 2.2f + 0.38f;
                if (realDist < hitDist)
                {
                    Vector2 dir = new Vector2(bp.x - c.transform.position.x, bp.z - c.transform.position.z);
                    if (dir.sqrMagnitude < 0.0001f) dir = Vector2.right;
                    dir.Normalize();
                    float power = 1.45f * c.ScaleRatio;
                    GiveImpulse(new Vector3(dir.x * power, 0.85f, dir.y * power));
                    if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);
                    var prof = CatPersonality.Get(c.catKey);
                    if (prof.ballPlayLimit > 0) st.plays++;
                    float cd = (c.catKey == "mashu") ? Random.Range(2.2f, 4.2f) : Random.Range(5f, 10f);
                    EndChase(c, st, cd);
                    continue;
                }
                if (st.wpIdx >= st.path.Count && realDist >= hitDist + 0.15f)
                {
                    EndChase(c, st, 10f);
                    continue;
                }
                continue;
            }

            st.think -= dt;
            if (st.think > 0f || st.cool > 0f) continue;
            st.think = 0.6f;

            var pInfo = CatPersonality.Get(c.catKey);
            if (pInfo.ballInterest <= 0f) continue; // coco 不理球
            if (ai.IsCatBusy(c) || !ai.IsCatFree(c)) continue;

            bool movedRecently = (simClock - lastMoveTime) < 2.5f;
            float dist = Vector2.Distance(new Vector2(bp.x, bp.z), new Vector2(c.transform.position.x, c.transform.position.z));
            if ((!movedRecently && dist >= 3.2f) || dist > 10f) continue;

            if (!movedRecently && HpaPathfinder.Instance != null && !HpaPathfinder.Instance.IsWalkable(bp.x, bp.z))
            {
                if (!HpaPathfinder.Instance.FindNearestWalkable(bp.x, bp.z, 3, out Vector2 nw) ||
                    Vector2.Distance(nw, new Vector2(bp.x, bp.z)) > BallRadius * 2.2f + 0.45f)
                    continue;
            }

            if (Random.value < (movedRecently ? pInfo.ballInterest * 0.8f : pInfo.ballInterest * 0.55f))
            {
                st.chasing = true;
                st.timer = 8.5f;
                st.stallTimer = 0f;
                st.repathTimer = 0f;
                st.lastPos = new Vector2(c.transform.position.x, c.transform.position.z);
                st.path.Clear();
                busyCats.Add(c);
                c.externalWalk = true;
                if (c.mode != RiggedCatController.CatMode.Walk) c.SetMode(RiggedCatController.CatMode.Walk, 8.5f);
            }
        }
    }

    void EndChase(RiggedCatController c, CatBallState st, float cool)
    {
        st.chasing = false;
        st.timer = 0f;
        st.stallTimer = 0f;
        st.path.Clear();
        var prof = CatPersonality.Get(c.catKey);
        if (prof.ballPlayLimit > 0 && st.plays >= prof.ballPlayLimit)
        {
            st.plays = 0;
            cool = 90f;
        }
        st.cool = cool;
        busyCats.Remove(c);
        c.externalWalk = false;
        if (c.mode == RiggedCatController.CatMode.Walk) c.SetMode(RiggedCatController.CatMode.Idle);
    }

    void OnDestroy()
    {
        if (ballMat != null) Destroy(ballMat);
        if (ballTex != null) Destroy(ballTex);
    }
}
