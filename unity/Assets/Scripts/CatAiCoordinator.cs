using System;
using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 web/js/main.js 的猫咪 AI 统一调度器（内置任务 2 全部修复）：
// - 统一优先级仲裁：被抱/摸头/跳跃 > 如厕(>=82) > 饥饿(>=50) > 常规如厕/干饭/睡觉/玩耍 > 玩具球 > 自主巡逻
// - 设施单槽位原子抢占 + 2.5s 失败退避（杜绝“群众上访”死锁与频繁清空任务）
// - 全异步阶段硬超时回退 Idle（approach 11.5s / stall 3.2s / enter 2s / jump 4.5s / exit 1.5s）
// - 高台急需如厕/饥饿自动安全下跳 + 房间边界合法性校验
// - 统一 ResetAllCatAI() 供切房 / 告别暂停 / 装修模式切换调用
public class CatAiCoordinator : MonoBehaviour
{
    public static CatAiCoordinator Instance { get; private set; }

    public enum TaskKind { Eat, Litter, Sleep, Play }
    public enum TaskPhase { Approach, EnterFacility, Active, Exit }

    public class CatTask
    {
        public TaskKind kind;
        public TaskPhase phase;
        public DecorSystem.DecorItem item;
        public readonly List<Vector2> path = new List<Vector2>(32);
        public int wpIdx;
        public float timer;
        public float duration;
        public float totalApproachTimer;
        public float stallTimer;
        public Vector2 lastCheckPos;
        public Vector2 targetXZ;
        public Vector2 itemXZ;
        public Vector2 enterStartXZ;
        public Vector2 exitXZ;
        public bool clumpAdded;
    }

    public class JumpState
    {
        public Vector3 startPos;
        public Vector3 endPos;
        public float apexY;
        public float t;
        public float totalT;
        public float dur;
        public bool landOnPerch;
    }

    public class PerchState
    {
        public Vector3 pos;
        public float timer;
    }

    readonly Dictionary<RiggedCatController, CatTask> tasks = new Dictionary<RiggedCatController, CatTask>();
    readonly Dictionary<RiggedCatController, JumpState> jumps = new Dictionary<RiggedCatController, JumpState>();
    readonly Dictionary<RiggedCatController, PerchState> perches = new Dictionary<RiggedCatController, PerchState>();
    readonly Dictionary<RiggedCatController, List<Vector2>> wanderPaths = new Dictionary<RiggedCatController, List<Vector2>>();
    readonly Dictionary<RiggedCatController, int> wanderIdx = new Dictionary<RiggedCatController, int>();
    readonly Dictionary<RiggedCatController, float> autoCooldown = new Dictionary<RiggedCatController, float>();
    readonly HashSet<RiggedCatController> wantEatAfterJump = new HashSet<RiggedCatController>();
    readonly HashSet<RiggedCatController> wantToiletAfterJump = new HashSet<RiggedCatController>();
    readonly List<RiggedCatController> movableScratch = new List<RiggedCatController>(8);
    readonly List<RiggedCatController> removeScratch = new List<RiggedCatController>(8);

    public RiggedCatController HeldCat { get; private set; }
    public RiggedCatController PettingCat { get; private set; }
    float petTimer;
    float needCheckTimer;

    public string LastStatusMessage { get; private set; } = "🐾 欢迎来到呼噜喵语馆～";
    public int CompletedEat { get; private set; }
    public int CompletedLitter { get; private set; }
    public int CompletedSleep { get; private set; }
    public int CompletedPlay { get; private set; }
    public int InvalidPosAssertions { get; private set; }
    public int PendingTimeoutRecoveries { get; private set; }

    public event Action<string> OnStatusChanged;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
    }

    void SetStatus(string msg)
    {
        LastStatusMessage = msg;
        OnStatusChanged?.Invoke(msg);
    }

    public bool IsCatBusy(RiggedCatController c)
    {
        if (c == null) return true;
        if (HeldCat == c || PettingCat == c) return true;
        if (tasks.ContainsKey(c) || jumps.ContainsKey(c) || perches.ContainsKey(c)) return true;
        if (c.walkCooldown > 0f) return true;
        var m = c.mode;
        return m == RiggedCatController.CatMode.Sleep || m == RiggedCatController.CatMode.Eat ||
               m == RiggedCatController.CatMode.Pet || m == RiggedCatController.CatMode.Held ||
               m == RiggedCatController.CatMode.Jump || m == RiggedCatController.CatMode.Burp ||
               m == RiggedCatController.CatMode.Call || m == RiggedCatController.CatMode.Scratch;
    }

    public bool IsCatFree(RiggedCatController c)
    {
        if (c == null || !c.gameObject.activeInHierarchy) return false;
        if (IsCatBusy(c)) return false;
        var m = c.mode;
        return m == RiggedCatController.CatMode.Idle || m == RiggedCatController.CatMode.Walk ||
               m == RiggedCatController.CatMode.Loaf || m == RiggedCatController.CatMode.Groom ||
               m == RiggedCatController.CatMode.Stretch;
    }

    public bool IsCatRoaming(RiggedCatController c)
    {
        if (ToyBallSystem.Instance != null && ToyBallSystem.Instance.IsCatChasing(c)) return false;
        if (!IsCatFree(c)) return false;
        return c.mode == RiggedCatController.CatMode.Idle || c.mode == RiggedCatController.CatMode.Walk;
    }

    public string GetCatDebugLine(RiggedCatController c)
    {
        string tk = "-";
        if (tasks.TryGetValue(c, out var t)) tk = t.kind + ":" + t.phase;
        else if (jumps.ContainsKey(c)) tk = "jump";
        else if (perches.ContainsKey(c)) tk = "perch";
        else if (ToyBallSystem.Instance != null && ToyBallSystem.Instance.IsCatChasing(c)) tk = "ball:chase";
        var p = c.transform.position;
        return $"{c.displayName}[{c.mode}/{tk}] ({p.x:F1},{p.y:F1},{p.z:F1}) 馋{c.craving:F0} 厕{c.toilet:F0} 困{c.sleepy:F0} 玩{c.play:F0}";
    }

    public void ResetAllCatAI()
    {
        HeldCat = null;
        PettingCat = null;
        petTimer = 0f;
        tasks.Clear();
        jumps.Clear();
        perches.Clear();
        wanderPaths.Clear();
        wanderIdx.Clear();
        autoCooldown.Clear();
        wantEatAfterJump.Clear();
        wantToiletAfterJump.Clear();
        if (ToyBallSystem.Instance != null) ToyBallSystem.Instance.ResetState();

        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null) continue;
            c.autonomousAI = false; // 由 CatAiCoordinator 统一驱动
            c.externalWalk = false;
            c.walkCooldown = 0f;
            c.facilityBackoff = 0f;
            c.SetMode(RiggedCatController.CatMode.Idle, 0f, true);
        }
    }

    public void PlaceCatsForRoom(RoomDefinitions.RoomSpec spec)
    {
        ResetAllCatAI();
        if (spec == null) return;
        var cats = RiggedCatController.AllCats;
        float[] yaws = { 30f, 150f, -45f, 120f };

        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null) continue;
            // 若告别删除了麻薯，保持隐藏
            if (c.catKey == "mashu" && FarewellFlow.Instance != null && FarewellFlow.Instance.IsDone && FarewellFlow.Instance.State.deleteMochi)
            {
                c.gameObject.SetActive(false);
                continue;
            }
            c.gameObject.SetActive(true);
            float sc = (c.catKey == "mashu") ? spec.smallCatScale : spec.bigCatScale;
            c.transform.localScale = Vector3.one * sc;

            Vector2 sp = (spec.spawns != null && i < spec.spawns.Length) ? spec.spawns[i] : Vector2.zero;
            if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.FindNearestWalkable(sp.x, sp.y, 12, out Vector2 ok))
                sp = ok;
            float gy = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(sp.x, sp.y) : 0f;
            c.transform.position = new Vector3(sp.x, gy + 0.008f, sp.y);
            c.transform.rotation = Quaternion.Euler(0f, yaws[i % yaws.Length], 0f);
            autoCooldown[c] = UnityEngine.Random.Range(1.5f, 4.0f) * CatPersonality.Get(c.catKey).idleScale;
        }
    }

    // ---------- 玩家交互指令 ----------
    public void PourFoodAndCallCats()
    {
        if (DecorSystem.Instance == null) return;
        int n = DecorSystem.Instance.PourAllFood();
        if (n == 0)
        {
            SetStatus("🥣 房间里还没有猫粮盆，打开「🛋️ 装修」摆一个吧～");
            return;
        }
        SetStatus("🥣 倒满香喷喷的猫粮啦！最馋的小猫正跑过来干饭～");
        // 立刻触发最馋的空闲猫去吃
        var bowl = DecorSystem.Instance.FindFoodBowl(true);
        if (bowl != null && !IsItemOccupied(bowl))
        {
            RiggedCatController best = null;
            float bestCrav = -1f;
            var cats = RiggedCatController.AllCats;
            for (int i = 0; i < cats.Count; i++)
            {
                var c = cats[i];
                if (c != null && c.gameObject.activeInHierarchy && IsCatFree(c) && c.craving > bestCrav)
                {
                    bestCrav = c.craving; best = c;
                }
            }
            if (best != null) TryAssignFacilityTask(best, TaskKind.Eat, bowl);
        }
    }

    public void ScoopLitterAndReward()
    {
        if (DecorSystem.Instance == null) return;
        int cleaned = DecorSystem.Instance.ScoopAllLitter();
        if (cleaned <= 0)
        {
            SetStatus("✨ 猫砂盆现在很干净，暂时不用铲屎～");
            return;
        }
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy) continue;
            c.mood = Mathf.Clamp(c.mood + 12f, 0f, 100f);
            c.ShowBubble("✨", 2.8f);
        }
        SetStatus($"🧹 已清理 {cleaned} 坨猫砂结块！四只小猫开心心情 +12～");
    }

    public void PetCat(RiggedCatController target)
    {
        if (target == null || !target.gameObject.activeInHierarchy) return;
        if (HeldCat == target || jumps.ContainsKey(target)) return;
        ClearTask(target);
        if (ToyBallSystem.Instance != null) ToyBallSystem.Instance.ReleaseCat(target, 5f);
        PettingCat = target;
        petTimer = 4.2f;
        target.SetMode(RiggedCatController.CatMode.Pet, 4.2f);
        target.mood = Mathf.Clamp(target.mood + 10f, 0f, 100f);
        target.ShowBubble("💖", 3.2f);
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlaySfx("purr");
        SetStatus($"🖐️ 正在温柔抚摸「{target.displayName}」，它呼噜呼噜眯起了眼睛～ (+10)");

        // 七七（INFJ 黏人争宠）：看到摸别的猫，主动小跑过来贴贴
        if (target.catKey != "qiqi")
        {
            var qiqi = FindCatByKey("qiqi");
            if (qiqi != null && qiqi.gameObject.activeInHierarchy && IsCatFree(qiqi))
            {
                qiqi.ShowBubble("👀", 2.6f);
                StartWanderTo(qiqi, target.transform.position.x + 0.65f, target.transform.position.z + 0.45f);
            }
        }
    }

    public void DirectCatsToAction(string action, RiggedCatController singleTarget = null)
    {
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy) continue;
            if (singleTarget != null && c != singleTarget) continue;
            if (action == "sleep")
            {
                var bed = DecorSystem.Instance?.FindByTypes("cat_bed", "sofa_cream", "sofa_walnut");
                if (bed != null && TryAssignFacilityTask(c, TaskKind.Sleep, bed)) continue;
                ClearTask(c); c.SetMode(RiggedCatController.CatMode.Sleep, 12f);
            }
            else if (action == "play")
            {
                var toy = DecorSystem.Instance?.FindByTypes("scratch_ball", "scratch_board", "cat_tree");
                if (toy != null && TryAssignFacilityTask(c, TaskKind.Play, toy)) continue;
                ClearTask(c); c.SetMode(RiggedCatController.CatMode.Scratch, 8f);
            }
            else if (action == "call")
            {
                ClearTask(c);
                c.SetMode(RiggedCatController.CatMode.Call, 5f);
                if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);
                c.ShowBubble("🎵", 2.2f);
            }
        }
    }

    // 长按提猫与拖拽放高处/地面
    public void BeginHoldCat(RiggedCatController c)
    {
        if (c == null || !c.gameObject.activeInHierarchy) return;
        ClearTask(c);
        jumps.Remove(c);
        perches.Remove(c);
        if (ToyBallSystem.Instance != null) ToyBallSystem.Instance.ReleaseCat(c, 4f);
        HeldCat = c;
        c.SetMode(RiggedCatController.CatMode.Held, 99f);
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);
        SetStatus($"🙌 已轻轻拎起「{c.displayName}」，拖动到任意地板或高处松手放下～");
    }

    public void DragHeldCatTo(float wx, float wz)
    {
        if (HeldCat == null || HpaPathfinder.Instance == null) return;
        var spec = RoomManager.Instance?.ActiveSpec;
        if (spec != null)
        {
            wx = Mathf.Clamp(wx, spec.bounds.minX + 0.45f, spec.bounds.maxX - 0.45f);
            wz = Mathf.Clamp(wz, spec.bounds.minZ + 0.45f, spec.bounds.maxZ - 0.45f);
        }
        float y = HpaPathfinder.Instance.SampleHeight(wx, wz);
        if (HpaPathfinder.Instance.SamplePerchAt(wx, wz, out Vector3 perch)) y = perch.y;
        HeldCat.transform.position = new Vector3(wx, y + 0.72f * HeldCat.ScaleRatio, wz);
    }

    public void ReleaseHeldCat()
    {
        if (HeldCat == null) return;
        var c = HeldCat;
        HeldCat = null;
        var p = c.transform.position;
        if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.SamplePerchAt(p.x, p.z, out Vector3 perch) && perch.y > 0.35f)
        {
            c.transform.position = new Vector3(perch.x, perch.y + 0.008f, perch.z);
            perches[c] = new PerchState { pos = perch, timer = UnityEngine.Random.Range(12f, 24f) };
            c.SetMode(c.catKey == "coco" ? RiggedCatController.CatMode.Loaf : RiggedCatController.CatMode.Idle);
            SetStatus($"🐾 把「{c.displayName}」稳稳放到了高处～");
        }
        else
        {
            Vector2 dropXZ = new Vector2(p.x, p.z);
            if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.FindNearestWalkable(p.x, p.z, 8, out Vector2 ok))
                dropXZ = ok;
            float gy = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(dropXZ.x, dropXZ.y) : 0f;
            c.transform.position = new Vector3(dropXZ.x, gy + 0.008f, dropXZ.y);
            c.SetMode(RiggedCatController.CatMode.Idle);
            SetStatus($"🐾 已轻轻放下「{c.displayName}」～");
        }
    }

    public RiggedCatController FindCatByKey(string key)
    {
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
            if (cats[i] != null && cats[i].catKey == key) return cats[i];
        return null;
    }

    // ---------- 模拟主循环（支持实时 Update 与 Batchmode 自动化步进 StepSimulation） ----------
    void Update()
    {
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsCatsPaused) return;
        if (RoomManager.Instance == null || RoomManager.Instance.ActiveSpec == null) return;
        StepSimulation(Mathf.Min(Time.deltaTime, 0.05f));
    }

    public void StepSimulation(float dt)
    {
        var spec = RoomManager.Instance != null ? RoomManager.Instance.ActiveSpec : null;
        if (spec == null) return;
        var cats = RiggedCatController.AllCats;

        if (PettingCat != null)
        {
            petTimer -= dt;
            if (petTimer <= 0f)
            {
                if (PettingCat.mode == RiggedCatController.CatMode.Pet) PettingCat.SetMode(RiggedCatController.CatMode.Idle);
                PettingCat = null;
            }
        }

        UpdatePerchesAndJumps(dt);
        UpdateTasks(dt);
        UpdateNeedsArbitration(dt);
        UpdateAutoLife(dt);
        UpdateWandering(dt);

        if (ToyBallSystem.Instance != null)
            ToyBallSystem.Instance.Step(dt, cats, this);

        // PBD 碰撞分离（排除被抱、跳跃、高台、设施内部猫）
        movableScratch.Clear();
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy) continue;
            if (HeldCat == c || jumps.ContainsKey(c) || perches.ContainsKey(c)) continue;
            if (tasks.TryGetValue(c, out var tk) && tk.phase != TaskPhase.Approach) continue;
            movableScratch.Add(c);
        }
        CatCollision.ResolveAll(movableScratch, HpaPathfinder.Instance?.ActiveObstacles, spec.bounds, 6);

        // 地面高度贴合 + 越界自检
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy) continue;
            if (HeldCat == c || jumps.ContainsKey(c) || perches.ContainsKey(c)) continue;
            var p = c.transform.position;
            if (float.IsNaN(p.x) || float.IsNaN(p.y) || float.IsNaN(p.z) ||
                p.x < spec.bounds.minX - 0.55f || p.x > spec.bounds.maxX + 0.55f ||
                p.z < spec.bounds.minZ - 0.55f || p.z > spec.bounds.maxZ + 0.55f)
            {
                InvalidPosAssertions++;
                p.x = Mathf.Clamp(p.x, spec.bounds.minX + 0.4f, spec.bounds.maxX - 0.4f);
                p.z = Mathf.Clamp(p.z, spec.bounds.minZ + 0.4f, spec.bounds.maxZ - 0.4f);
            }
            float gy = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(p.x, p.z) : 0f;
            float targetY = gy + 0.008f;
            float dy = Mathf.Clamp((targetY - p.y) * Mathf.Min(1f, dt * 16f), -0.12f, 0.12f);
            p.y += dy;
            c.transform.position = p;
        }
    }

    // ---------- 1. 设施占用与原子分配 ----------
    bool IsItemOccupied(DecorSystem.DecorItem item, RiggedCatController exclude = null)
    {
        foreach (var kv in tasks)
            if (kv.Key != exclude && kv.Value.item == item) return true;
        return false;
    }

    bool TryAssignFacilityTask(RiggedCatController c, TaskKind kind, DecorSystem.DecorItem item)
    {
        if (c == null || item == null || item.root == null || HpaPathfinder.Instance == null) return false;
        if (HeldCat == c || jumps.ContainsKey(c) || perches.ContainsKey(c) || c.walkCooldown > 0f) return false;
        if (IsItemOccupied(item, c)) return false;

        Vector3 ip = item.root.transform.position;
        float sr = c.ScaleRatio;
        float entryD = (kind == TaskKind.Litter || kind == TaskKind.Sleep) ? (0.65f * sr) : (0.72f * sr);
        Vector2 approach = new Vector2(ip.x, ip.z);
        bool foundSlot = false;
        for (int a = 0; a < 8; a++)
        {
            float ang = a * Mathf.PI * 0.25f;
            float px = ip.x + Mathf.Sin(ang) * entryD;
            float pz = ip.z + Mathf.Cos(ang) * entryD;
            if (HpaPathfinder.Instance.IsWalkable(px, pz))
            {
                approach = new Vector2(px, pz);
                foundSlot = true;
                break;
            }
        }
        if (!foundSlot && !HpaPathfinder.Instance.FindNearestWalkable(ip.x, ip.z, 8, out approach)) return false;

        var tk = new CatTask
        {
            kind = kind, phase = TaskPhase.Approach, item = item,
            targetXZ = approach, itemXZ = new Vector2(ip.x, ip.z),
            lastCheckPos = new Vector2(c.transform.position.x, c.transform.position.z)
        };
        if (!HpaPathfinder.Instance.FindPath(c.transform.position.x, c.transform.position.z, approach.x, approach.y, tk.path, 3))
            return false;

        // 原子提交：释放球锁与旧游走，仅在寻路成功后才覆写任务
        if (ToyBallSystem.Instance != null) ToyBallSystem.Instance.ReleaseCat(c, 6f);
        wanderPaths.Remove(c);
        tasks[c] = tk;
        c.externalWalk = true;
        c.SetMode(RiggedCatController.CatMode.Walk, 15f, true);
        return true;
    }

    void ClearTask(RiggedCatController c)
    {
        tasks.Remove(c);
        wanderPaths.Remove(c);
        if (c != null) c.externalWalk = false;
    }

    // ---------- 2. 统一生理需求仲裁（如厕 >= 82 > 饥饿 >= 50 > 常规需求） ----------
    void UpdateNeedsArbitration(float dt)
    {
        // 落地后立即衔接如厕 / 吃饭
        if (wantToiletAfterJump.Count > 0)
        {
            removeScratch.Clear();
            foreach (var c in wantToiletAfterJump)
            {
                if (!jumps.ContainsKey(c) && !perches.ContainsKey(c) && HeldCat != c)
                {
                    removeScratch.Add(c);
                    var box = DecorSystem.Instance?.FindLitterBox(true);
                    if (box != null) TryAssignFacilityTask(c, TaskKind.Litter, box);
                }
            }
            for (int i = 0; i < removeScratch.Count; i++) wantToiletAfterJump.Remove(removeScratch[i]);
        }
        if (wantEatAfterJump.Count > 0)
        {
            removeScratch.Clear();
            foreach (var c in wantEatAfterJump)
            {
                if (!jumps.ContainsKey(c) && !perches.ContainsKey(c) && HeldCat != c)
                {
                    removeScratch.Add(c);
                    var bowl = DecorSystem.Instance?.FindFoodBowl(true);
                    if (bowl != null) TryAssignFacilityTask(c, TaskKind.Eat, bowl);
                }
            }
            for (int i = 0; i < removeScratch.Count; i++) wantEatAfterJump.Remove(removeScratch[i]);
        }

        needCheckTimer -= dt;
        if (needCheckTimer > 0f) return;
        needCheckTimer = 0.8f;

        var cats = RiggedCatController.AllCats;

        // 优先级 1：急需如厕（>= 65 游离猫，>= 82 可打断其他低优先级或高台跳下）
        var freeBox = DecorSystem.Instance?.FindLitterBox(true);
        if (freeBox != null && !IsItemOccupied(freeBox))
        {
            RiggedCatController best = null;
            float bestVal = 64.9f;
            for (int i = 0; i < cats.Count; i++)
            {
                var c = cats[i];
                if (c == null || !c.gameObject.activeInHierarchy || c.facilityBackoff > 0f) continue;
                if (HeldCat == c || PettingCat == c || jumps.ContainsKey(c)) continue;
                if (tasks.TryGetValue(c, out var cur) && (cur.kind == TaskKind.Litter || cur.kind == TaskKind.Eat)) continue;
                if (c.toilet < 82f && !IsCatRoaming(c)) continue;
                if (c.toilet > bestVal) { bestVal = c.toilet; best = c; }
            }
            if (best != null)
            {
                if (perches.ContainsKey(best))
                {
                    if (StartJumpDown(best)) wantToiletAfterJump.Add(best);
                }
                else if (!TryAssignFacilityTask(best, TaskKind.Litter, freeBox))
                {
                    best.facilityBackoff = 2.5f;
                }
                else
                {
                    best.ShowBubble("🚽", 2.4f);
                }
            }
        }

        // 优先级 2：饥饿（>= 50 打断睡觉/玩耍去干饭）
        var freeBowl = DecorSystem.Instance?.FindFoodBowl(true);
        if (freeBowl != null && !IsItemOccupied(freeBowl))
        {
            RiggedCatController best = null;
            float bestVal = 49.9f;
            for (int i = 0; i < cats.Count; i++)
            {
                var c = cats[i];
                if (c == null || !c.gameObject.activeInHierarchy || c.facilityBackoff > 0f) continue;
                if (HeldCat == c || PettingCat == c || jumps.ContainsKey(c)) continue;
                if (tasks.TryGetValue(c, out var cur) && (cur.kind == TaskKind.Litter || cur.kind == TaskKind.Eat)) continue;
                if (c.craving > bestVal) { bestVal = c.craving; best = c; }
            }
            if (best != null)
            {
                if (perches.ContainsKey(best))
                {
                    if (StartJumpDown(best)) wantEatAfterJump.Add(best);
                }
                else if (!TryAssignFacilityTask(best, TaskKind.Eat, freeBowl))
                {
                    best.facilityBackoff = 2.5f;
                }
                else
                {
                    best.ShowBubble("🐟", 2.4f);
                }
            }
        }
    }

    // ---------- 3. 任务状态机（全阶段硬超时兜底） ----------
    void UpdateTasks(float dt)
    {
        removeScratch.Clear();
        foreach (var kv in tasks)
        {
            var c = kv.Key;
            var t = kv.Value;
            if (c == null || !c.gameObject.activeInHierarchy || t.item == null || t.item.root == null)
            {
                removeScratch.Add(c);
                continue;
            }
            float sr = c.ScaleRatio;

            if (t.phase == TaskPhase.Approach)
            {
                t.totalApproachTimer += dt;
                t.stallTimer += dt;
                if (t.totalApproachTimer >= 11.5f)
                {
                    PendingTimeoutRecoveries++;
                    c.facilityBackoff = 3.0f;
                    removeScratch.Add(c);
                    continue;
                }
                if (t.stallTimer >= 0.6f)
                {
                    Vector2 cur = new Vector2(c.transform.position.x, c.transform.position.z);
                    if (Vector2.Distance(cur, t.lastCheckPos) >= 0.08f)
                    {
                        t.stallTimer = 0f; t.lastCheckPos = cur;
                    }
                    else if (t.stallTimer >= 3.2f)
                    {
                        c.facilityBackoff = 3.0f;
                        removeScratch.Add(c);
                        continue;
                    }
                }

                if (MoveAlongPath(c, t.path, ref t.wpIdx, 1.05f * sr, dt))
                {
                    c.externalWalk = false;
                    t.timer = 0f;
                    if (t.kind == TaskKind.Litter || t.kind == TaskKind.Sleep)
                    {
                        t.phase = TaskPhase.EnterFacility;
                        t.enterStartXZ = new Vector2(c.transform.position.x, c.transform.position.z);
                        c.externalWalk = true;
                    }
                    else if (t.kind == TaskKind.Eat)
                    {
                        t.phase = TaskPhase.Active;
                        t.duration = 4.4f;
                        FacePoint(c, t.itemXZ);
                        c.SetMode(RiggedCatController.CatMode.Eat, t.duration);
                        c.ShowBubble("😋", 2.8f);
                    }
                    else
                    {
                        t.phase = TaskPhase.Active;
                        t.duration = UnityEngine.Random.Range(8f, 14f);
                        FacePoint(c, t.itemXZ);
                        c.SetMode(RiggedCatController.CatMode.Scratch, t.duration);
                        c.ShowBubble("🧶", 2.6f);
                    }
                }
            }
            else if (t.phase == TaskPhase.EnterFacility)
            {
                t.timer += dt;
                float u = Mathf.Clamp01(t.timer / 0.5f);
                Vector2 p2 = Vector2.Lerp(t.enterStartXZ, t.itemXZ, u * (2f - u));
                c.transform.position = new Vector3(p2.x, c.transform.position.y, p2.y);
                FacePoint(c, t.itemXZ);
                if (u >= 1f || t.timer >= 2.0f)
                {
                    c.externalWalk = false;
                    t.phase = TaskPhase.Active;
                    t.timer = 0f;
                    t.duration = t.kind == TaskKind.Litter ? 4.2f : UnityEngine.Random.Range(10f, 18f);
                    c.SetMode(RiggedCatController.CatMode.Sleep, t.duration);
                    if (t.kind == TaskKind.Sleep) c.ShowBubble("😴", 3.0f);
                }
            }
            else if (t.phase == TaskPhase.Active)
            {
                t.timer += dt;
                if (t.kind == TaskKind.Eat)
                {
                    c.craving = Mathf.Max(0f, c.craving - dt * 14f);
                    c.mood = Mathf.Min(100f, c.mood + dt * 4f);
                    if (t.timer >= t.duration || (c.craving <= 1f && t.timer >= 2.2f))
                    {
                        DecorSystem.Instance?.ConsumeFood(t.item, 0.32f);
                        c.craving = Mathf.Max(0f, c.craving - 25f);
                        c.toilet = Mathf.Min(100f, c.toilet + 26f);
                        c.sleepy = Mathf.Min(100f, c.sleepy + 10f);
                        CompletedEat++;
                        c.SetMode(RiggedCatController.CatMode.Burp, 1.0f);
                        c.ShowBubble("💨", 2.2f);
                        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);
                        removeScratch.Add(c);
                    }
                }
                else if (t.kind == TaskKind.Litter)
                {
                    if (!t.clumpAdded && t.timer >= 1.6f)
                    {
                        t.clumpAdded = true;
                        DecorSystem.Instance?.AddLitterClump(t.item);
                        c.SetMode(RiggedCatController.CatMode.Scratch, 2.2f, true);
                    }
                    if (t.timer >= t.duration)
                    {
                        c.toilet = Mathf.Max(0f, c.toilet - 85f);
                        CompletedLitter++;
                        if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.FindNearestWalkable(t.itemXZ.x, t.itemXZ.y, 6, out Vector2 ex))
                            t.exitXZ = ex;
                        else t.exitXZ = t.itemXZ + new Vector2(0.8f, 0.8f);
                        t.phase = TaskPhase.Exit;
                        t.timer = 0f;
                        c.externalWalk = true;
                        c.SetMode(RiggedCatController.CatMode.Walk, 2.0f, true);
                    }
                }
                else if (t.kind == TaskKind.Sleep)
                {
                    c.sleepy = Mathf.Max(0f, c.sleepy - dt * 5.2f);
                    c.mood = Mathf.Min(100f, c.mood + dt * 2.2f);
                    if (t.timer >= t.duration)
                    {
                        CompletedSleep++;
                        removeScratch.Add(c);
                    }
                }
                else if (t.kind == TaskKind.Play)
                {
                    if (t.item.toySpinNode != null) t.item.toySpinVel = 8f;
                    c.play = Mathf.Max(0f, c.play - dt * 5.8f);
                    c.mood = Mathf.Min(100f, c.mood + dt * 2.5f);
                    if (t.timer >= t.duration)
                    {
                        CompletedPlay++;
                        removeScratch.Add(c);
                    }
                }
            }
            else if (t.phase == TaskPhase.Exit)
            {
                t.timer += dt;
                Vector2 cur = new Vector2(c.transform.position.x, c.transform.position.z);
                float d = Vector2.Distance(cur, t.exitXZ);
                if (d > 0.16f)
                {
                    Vector2 next = Vector2.MoveTowards(cur, t.exitXZ, 0.9f * sr * dt);
                    c.transform.position = new Vector3(next.x, c.transform.position.y, next.y);
                    FacePoint(c, t.exitXZ);
                }
                if (d <= 0.18f || t.timer >= 1.5f)
                {
                    if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);
                    removeScratch.Add(c);
                }
            }
        }

        for (int i = 0; i < removeScratch.Count; i++)
        {
            var c = removeScratch[i];
            ClearTask(c);
            if (c != null && c.mode != RiggedCatController.CatMode.Burp)
                c.SetMode(RiggedCatController.CatMode.Idle, 0f, true);
            if (c != null) autoCooldown[c] = UnityEngine.Random.Range(4f, 10f) * CatPersonality.Get(c.catKey).idleScale;
        }
    }

    // ---------- 4. 性格驱动自主生活 AI ----------
    void UpdateAutoLife(float dt)
    {
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy) continue;
            if (IsCatBusy(c)) continue;
            if (ToyBallSystem.Instance != null && ToyBallSystem.Instance.IsCatChasing(c)) continue;

            if (!autoCooldown.TryGetValue(c, out float cd)) cd = 3f;
            cd -= dt;
            if (cd > 0f) { autoCooldown[c] = cd; continue; }

            var prof = CatPersonality.Get(c.catKey);
            autoCooldown[c] = UnityEngine.Random.Range(6f, 15f) * prof.idleScale;

            if (c.sleepy >= 75f)
            {
                var bed = DecorSystem.Instance?.FindByTypes("cat_bed", "sofa_cream", "sofa_walnut");
                if (bed != null && TryAssignFacilityTask(c, TaskKind.Sleep, bed)) continue;
            }
            if (c.play >= 75f)
            {
                var toy = DecorSystem.Instance?.FindByTypes("scratch_ball", "scratch_board", "cat_tree");
                if (toy != null && TryAssignFacilityTask(c, TaskKind.Play, toy)) continue;
            }

            float roll = UnityEngine.Random.value;
            if (roll < 0.42f)
            {
                if (HpaPathfinder.Instance != null &&
                    HpaPathfinder.Instance.GetRandomWalkablePoint(c.transform.position.x, c.transform.position.z, 1.5f, out Vector2 dst))
                {
                    StartWanderTo(c, dst.x, dst.y);
                }
            }
            else if (roll < 0.65f) c.SetMode(RiggedCatController.CatMode.Loaf, UnityEngine.Random.Range(8f, 14f) * prof.cozyGroomMult, true);
            else if (roll < 0.82f) c.SetMode(RiggedCatController.CatMode.Groom, UnityEngine.Random.Range(5f, 9f), true);
            else c.SetMode(RiggedCatController.CatMode.Stretch, 3.2f, true);
        }
    }

    void StartWanderTo(RiggedCatController c, float gx, float gz)
    {
        if (HpaPathfinder.Instance == null) return;
        if (!wanderPaths.TryGetValue(c, out var list))
        {
            list = new List<Vector2>(32);
            wanderPaths[c] = list;
        }
        if (HpaPathfinder.Instance.FindPath(c.transform.position.x, c.transform.position.z, gx, gz, list, 3))
        {
            wanderIdx[c] = 0;
            c.externalWalk = true;
            c.SetMode(RiggedCatController.CatMode.Walk, 12f, true);
        }
    }

    void UpdateWandering(float dt)
    {
        removeScratch.Clear();
        foreach (var kv in wanderPaths)
        {
            var c = kv.Key;
            var path = kv.Value;
            if (c == null || tasks.ContainsKey(c) || HeldCat == c || jumps.ContainsKey(c) || c.mode != RiggedCatController.CatMode.Walk)
            {
                removeScratch.Add(c);
                continue;
            }
            int idx = wanderIdx.TryGetValue(c, out int w) ? w : 0;
            if (MoveAlongPath(c, path, ref idx, 0.62f * c.ScaleRatio, dt))
            {
                c.externalWalk = false;
                c.SetMode(RiggedCatController.CatMode.Idle, 0f, true);
                removeScratch.Add(c);
            }
            else wanderIdx[c] = idx;
        }
        for (int i = 0; i < removeScratch.Count; i++) wanderPaths.Remove(removeScratch[i]);
    }

    // ---------- 5. 高台停留与安全跳跃 ----------
    bool StartJumpDown(RiggedCatController c)
    {
        if (HpaPathfinder.Instance == null) return false;
        var p = c.transform.position;
        if (!HpaPathfinder.Instance.FindNearestWalkable(p.x, p.z, 12, out Vector2 land)) return false;
        if (!HpaPathfinder.Instance.IsPointInBounds(land.x, land.y, 0.30f)) return false;

        float ly = HpaPathfinder.Instance.SampleHeight(land.x, land.y) + 0.008f;
        perches.Remove(c);
        ClearTask(c);
        if (ToyBallSystem.Instance != null) ToyBallSystem.Instance.ReleaseCat(c, 4f);
        jumps[c] = new JumpState
        {
            startPos = p, endPos = new Vector3(land.x, ly, land.y),
            apexY = Mathf.Max(p.y, ly) + 0.28f * c.ScaleRatio,
            dur = 0.65f, landOnPerch = false
        };
        c.SetMode(RiggedCatController.CatMode.Jump, 1.0f);
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);
        return true;
    }

    void UpdatePerchesAndJumps(float dt)
    {
        removeScratch.Clear();
        foreach (var kv in perches)
        {
            var c = kv.Key;
            var ps = kv.Value;
            if (c == null || HeldCat == c || jumps.ContainsKey(c)) continue;
            c.transform.position = new Vector3(ps.pos.x, ps.pos.y + 0.008f, ps.pos.z);
            ps.timer -= dt;
            if (ps.timer <= 0f) removeScratch.Add(c);
        }
        for (int i = 0; i < removeScratch.Count; i++)
        {
            if (!StartJumpDown(removeScratch[i]))
                if (perches.TryGetValue(removeScratch[i], out var ps)) ps.timer = 8f;
        }

        removeScratch.Clear();
        foreach (var kv in jumps)
        {
            var c = kv.Key;
            var j = kv.Value;
            j.t += dt;
            j.totalT += dt;
            float u = Mathf.Clamp01(j.t / Mathf.Max(0.15f, j.dur));
            float x = Mathf.Lerp(j.startPos.x, j.endPos.x, u);
            float z = Mathf.Lerp(j.startPos.z, j.endPos.z, u);
            float y = (1f - u) * (1f - u) * j.startPos.y + 2f * (1f - u) * u * j.apexY + u * u * j.endPos.y;
            c.transform.position = new Vector3(x, y, z);
            FacePoint(c, new Vector2(j.endPos.x, j.endPos.z));

            if (u >= 1f || j.totalT >= 4.5f)
            {
                c.transform.position = j.endPos;
                c.SetMode(RiggedCatController.CatMode.Idle, 0f, true);
                if (j.landOnPerch) perches[c] = new PerchState { pos = j.endPos, timer = UnityEngine.Random.Range(12f, 22f) };
                removeScratch.Add(c);
            }
        }
        for (int i = 0; i < removeScratch.Count; i++) jumps.Remove(removeScratch[i]);
    }

    bool MoveAlongPath(RiggedCatController c, List<Vector2> path, ref int wpIdx, float speed, float dt)
    {
        if (path == null || wpIdx >= path.Count) return true;
        Vector2 wp = path[wpIdx];
        Vector3 p = c.transform.position;
        float dx = wp.x - p.x, dz = wp.y - p.z;
        float dist = Mathf.Sqrt(dx * dx + dz * dz);
        if (dist < 0.26f * c.ScaleRatio)
        {
            wpIdx++;
            return wpIdx >= path.Count;
        }
        float step = Mathf.Min(dist, speed * dt);
        c.transform.position = new Vector3(p.x + (dx / dist) * step, p.y, p.z + (dz / dist) * step);
        float yaw = Mathf.Atan2(dx, dz) * Mathf.Rad2Deg;
        c.transform.rotation = Quaternion.RotateTowards(c.transform.rotation, Quaternion.Euler(0, yaw, 0), 240f * dt);
        return false;
    }

    static void FacePoint(RiggedCatController c, Vector2 pt)
    {
        Vector3 p = c.transform.position;
        float dx = pt.x - p.x, dz = pt.y - p.z;
        if (dx * dx + dz * dz > 0.0004f)
            c.transform.rotation = Quaternion.Euler(0f, Mathf.Atan2(dx, dz) * Mathf.Rad2Deg, 0f);
    }
}
