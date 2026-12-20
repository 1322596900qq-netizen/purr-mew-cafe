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
    public RiggedCatController ActivePetHandCat { get; private set; }
    public float PetHandTimer { get; private set; }
    public float PetHandDuration { get; private set; } = 3.6f;

    public bool IsPetMode { get; private set; }
    public bool IsPourMode { get; private set; }
    public bool IsScoopMode { get; private set; }
    public DecorSystem.DecorItem ScoopTargetBox { get; private set; }

    bool heldDropIsPerch;
    Vector3 heldDropPos;
    string heldDropPerchName = "";
    Vector2 heldLastValidXZ;
    GameObject dropRingGo;
    Material dropRingMat;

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

    public string GetCatActivityLabel(RiggedCatController cat)
    {
        if (cat == null) return "静止发呆";
        if (HeldCat == cat) return "被提起来啦";
        if (jumps.ContainsKey(cat)) return "跳来跳去";
        bool perched = perches.ContainsKey(cat);
        if (ToyBallSystem.Instance != null && ToyBallSystem.Instance.IsCatChasing(cat)) return "追球玩耍";
        if (tasks.TryGetValue(cat, out var task) && task != null)
        {
            if (task.kind == TaskKind.Eat) return task.phase == TaskPhase.Active ? "正在干饭" : "奔向猫粮盆";
            if (task.kind == TaskKind.Litter) return task.phase == TaskPhase.Active ? "上厕所中" : "奔向猫砂盆";
            if (task.kind == TaskKind.Sleep) return "窝着打盹";
            if (task.kind == TaskKind.Play) return "玩猫玩具";
        }
        switch (cat.mode)
        {
            case RiggedCatController.CatMode.Eat: return "正在干饭";
            case RiggedCatController.CatMode.Pet: return "蹭手手撸猫";
            case RiggedCatController.CatMode.Burp: return "吃饱打嗝";
            case RiggedCatController.CatMode.Loaf: return perched ? "高处揣手手" : "乖乖揣手手";
            case RiggedCatController.CatMode.Call: return "跑来蹭蹭";
            case RiggedCatController.CatMode.Groom: return perched ? "高处舔毛" : "仔细舔毛";
            case RiggedCatController.CatMode.Sleep: return perched ? "窝在高处睡" : "蜷缩打盹";
            case RiggedCatController.CatMode.Scratch: return "磨爪抓抓";
            case RiggedCatController.CatMode.Walk: return "悠闲巡逻";
            case RiggedCatController.CatMode.Stretch: return "伸个大懒腰";
            default: return perched ? "高处发呆" : "静止发呆";
        }
    }

    public string GetCatActivityEmoji(RiggedCatController cat)
    {
        if (cat == null) return "💭";
        if (HeldCat == cat) return "😳";
        if (jumps.ContainsKey(cat)) return "🐾";
        if (ToyBallSystem.Instance != null && ToyBallSystem.Instance.IsCatChasing(cat)) return "🧶";
        if (tasks.TryGetValue(cat, out var task) && task != null)
        {
            if (task.kind == TaskKind.Eat) return task.phase == TaskPhase.Active ? "🥣" : "🐟";
            if (task.kind == TaskKind.Litter) return "🚽";
            if (task.kind == TaskKind.Sleep) return "😴";
            if (task.kind == TaskKind.Play) return "🧶";
        }
        switch (cat.mode)
        {
            case RiggedCatController.CatMode.Eat: return "🥣";
            case RiggedCatController.CatMode.Pet: return "💕";
            case RiggedCatController.CatMode.Burp: return "💨";
            case RiggedCatController.CatMode.Loaf: return "🐾";
            case RiggedCatController.CatMode.Call: return "💕";
            case RiggedCatController.CatMode.Groom: return "✨";
            case RiggedCatController.CatMode.Sleep: return "😴";
            case RiggedCatController.CatMode.Scratch: return "🐾";
            case RiggedCatController.CatMode.Walk: return "🐾";
            case RiggedCatController.CatMode.Stretch: return "🐱";
            default: return perches.ContainsKey(cat) ? "👀" : "💭";
        }
    }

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

    public void SetStatusMessage(string msg) => SetStatus(msg);

    public void ExitAllInteractiveModes(bool glideBack = false)
    {
        ExitPetMode();
        ExitPourMode(glideBack);
        ExitScoopMode(glideBack);
    }

    public void ResetAllCatAI()
    {
        ExitAllInteractiveModes(false);
        HeldCat = null;
        PettingCat = null;
        ActivePetHandCat = null;
        PetHandTimer = 0f;
        petTimer = 0f;
        SetDropRingVisible(false);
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
            // 若告别删除了猫猫，保持隐藏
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

    // ---------- 玩家交互指令（1:1 Web 两步互动：摸头 / 倒猫粮 / 手动铲屎） ----------
    Vector2 GetOpenCornerDir()
    {
        var orb = OrbitCameraTouch.Instance;
        var spec = RoomManager.Instance?.ActiveSpec;
        if (spec != null)
        {
            Vector3 c = (Screen.height >= Screen.width ? spec.camPortrait : spec.camLandscape) - spec.camTarget;
            Vector2 d = new Vector2(c.x, c.z);
            if (d.sqrMagnitude > 0.01f) return d.normalized;
        }
        if (orb != null)
        {
            Vector3 f = -orb.transform.forward;
            Vector2 d = new Vector2(f.x, f.z);
            if (d.sqrMagnitude > 0.01f) return d.normalized;
        }
        return new Vector2(0.707f, 0.707f);
    }

    public void EnterPetMode()
    {
        if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
        ExitScoopMode(false);
        ExitPourMode(false);
        if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.StopFollowCat();
        IsPetMode = true;
        SetStatus("🖐️ 已进入抚摸模式！轻点任意一只猫猫，伸手慢慢撸它（会蹭手手哦～）");
    }

    public void ExitPetMode()
    {
        IsPetMode = false;
        ActivePetHandCat = null;
        PetHandTimer = 0f;
    }

    public void StartSingleCatHandPet(RiggedCatController target)
    {
        if (target == null || !target.gameObject.activeInHierarchy) return;
        PetCat(target);
        ActivePetHandCat = target;
        PetHandDuration = 3.6f;
        PetHandTimer = PetHandDuration;
        if (PurrMewHud.Instance != null) PurrMewHud.Instance.SelectCatOnly(target);
    }

    public bool EnterPourMode()
    {
        if (DecorSystem.Instance == null) return false;
        DecorSystem.Instance.IsDecorMode = false;
        ExitScoopMode(false);
        ExitPetMode();
        if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.StopFollowCat();
        var bowls = DecorSystem.Instance.FindItemsByType("food_bowl");
        if (bowls.Count == 0)
        {
            SetStatus("🥣 房间里还没有猫粮盆哦！点右上角「装修 → 猫咪」摆一个再倒猫粮～");
            return false;
        }
        IsPourMode = true;
        DecorSystem.DecorItem prefer = bowls[0];
        for (int i = 0; i < bowls.Count; i++)
            if (bowls[i].foodLevel <= 0.05f) { prefer = bowls[i]; break; }
        GlideCameraToFacility(prefer.root.transform.position, 2.9f, 1.9f);
        SetStatus("🥣 已进入倒猫粮模式！点击猫粮盆倒满粮，点「退出」推回镜头～");
        return true;
    }

    public void ExitPourMode(bool glideBack = true)
    {
        if (!IsPourMode) return;
        IsPourMode = false;
        if (glideBack && OrbitCameraTouch.Instance != null)
            OrbitCameraTouch.Instance.ApplyDefaultOverview(false);
    }

    public bool PourIntoBowl(DecorSystem.DecorItem bowl)
    {
        if (bowl == null || bowl.type != "food_bowl" || DecorSystem.Instance == null) return false;
        DecorSystem.Instance.PourSingleBowl(bowl);
        GlideCameraToFacility(bowl.root.transform.position, 2.9f, 1.9f);
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlaySfx("munch");

        RiggedCatController best = null;
        float bestCrav = 9.9f;
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy || HeldCat == c || jumps.ContainsKey(c)) continue;
            if (!IsCatRoaming(c) && c.craving < 50f) continue;
            if (c.craving > bestCrav) { bestCrav = c.craving; best = c; }
        }
        if (best != null && !IsItemOccupied(bowl))
        {
            ClearTask(best);
            if (TryAssignFacilityTask(best, TaskKind.Eat, bowl))
            {
                best.ShowBubble("😋", 2.6f);
                SetStatus($"🥣 倒满啦！「{best.displayName}」跑来干饭～ 再点其他盆可继续倒，或点「退出」");
                return true;
            }
        }
        SetStatus("🥣 已倒满这个猫粮盆～ 再点其他盆可继续倒，或点「退出」推回镜头");
        return true;
    }

    public bool EnterScoopMode()
    {
        if (DecorSystem.Instance == null) return false;
        DecorSystem.Instance.IsDecorMode = false;
        ExitPourMode(false);
        ExitPetMode();
        if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.StopFollowCat();
        var dirty = DecorSystem.Instance.FindDirtyLitterBox();
        if (dirty == null)
        {
            SetStatus("✨ 猫砂盆现在很干净，暂时不用铲屎～");
            return false;
        }
        IsScoopMode = true;
        ScoopTargetBox = dirty;
        DecorSystem.Instance.SetScoopHighlight(true);
        GlideCameraToFacility(dirty.root.transform.position, 2.6f, 2.0f);
        SetStatus($"🧹 已进入铲屎模式！点击猫砂盆里的猫屎结块清理（剩余 {dirty.litterClumps} 坨）");
        return true;
    }

    public void ExitScoopMode(bool glideBack = true)
    {
        if (!IsScoopMode) return;
        IsScoopMode = false;
        ScoopTargetBox = null;
        if (DecorSystem.Instance != null) DecorSystem.Instance.SetScoopHighlight(false);
        if (glideBack && OrbitCameraTouch.Instance != null)
            OrbitCameraTouch.Instance.ApplyDefaultOverview(false);
    }

    public bool ScoopSingleClump(DecorSystem.DecorItem box, int clumpIndex)
    {
        if (DecorSystem.Instance == null || box == null) return false;
        if (!DecorSystem.Instance.ScoopSingleClump(box, clumpIndex, remainingInBox =>
        {
            int leftTotal = DecorSystem.Instance != null ? DecorSystem.Instance.GetTotalLitterClumps() : 0;
            if (leftTotal <= 0)
            {
                bool mochiGone = FarewellFlow.Instance != null && FarewellFlow.Instance.IsDone && FarewellFlow.Instance.State.deleteMochi;
                var cats = RiggedCatController.AllCats;
                for (int i = 0; i < cats.Count; i++)
                {
                    var c = cats[i];
                    if (c == null || !c.gameObject.activeInHierarchy) continue;
                    c.mood = Mathf.Clamp(c.mood + 12f, 0f, 100f);
                    c.ShowBubble("✨", 2.8f);
                }
                SetStatus(mochiGone ? "✨ 猫砂盆全部铲干净啦！三只小猫开心心情 +12～" : "✨ 猫砂盆全部铲干净啦！四只小猫开心心情 +12～");
                ExitScoopMode(true);
            }
            else
            {
                ScoopTargetBox = DecorSystem.Instance.FindDirtyLitterBox();
                SetStatus($"🧹 铲掉一坨啦！还剩 {leftTotal} 坨猫屎结块，继续点击清理～");
            }
        })) return false;
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlaySfx("scratch");
        SetStatus("🧹 正在用猫砂铲清理结块…");
        return true;
    }

    void GlideCameraToFacility(Vector3 itemPos, float distMul, float heightMul)
    {
        if (OrbitCameraTouch.Instance == null) return;
        float sr = 1.0f;
        var spec = RoomManager.Instance?.ActiveSpec;
        if (spec != null) sr = Mathf.Max(1.0f, spec.bigCatScale / 1.25f);
        Vector2 vd = GetOpenCornerDir();
        Vector3 camPos = new Vector3(itemPos.x + vd.x * distMul * sr, itemPos.y + heightMul * sr, itemPos.z + vd.y * distMul * sr);
        Vector3 tgt = new Vector3(itemPos.x, itemPos.y + 0.25f * sr, itemPos.z);
        OrbitCameraTouch.Instance.GlideToExact(camPos, tgt, 0.62f);
    }

    public void PourFoodAndCallCats()
    {
        if (DecorSystem.Instance == null) return;
        int n = DecorSystem.Instance.PourAllFood();
        if (n == 0)
        {
            SetStatus("🥣 房间里还没有猫粮盆，打开「装修」摆一个吧～");
            return;
        }
        SetStatus("🥣 倒满香喷喷的猫粮啦！最馋的小猫正跑过来干饭～");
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

    // ---------- 3D 落点指示光环（1:1 Web dropRingGroup） ----------
    void EnsureDropRing()
    {
        if (dropRingGo != null) return;
        dropRingGo = new GameObject("CatDropRing3D");
        dropRingGo.transform.SetParent(transform, false);

        var mesh = new Mesh { name = "DropRingMesh" };
        const int segs = 40;
        const float rIn = 0.34f, rOut = 0.48f;
        var verts = new Vector3[segs * 2];
        var tris = new int[segs * 6];
        for (int i = 0; i < segs; i++)
        {
            float a = (i / (float)segs) * Mathf.PI * 2f;
            float ca = Mathf.Cos(a), sa = Mathf.Sin(a);
            verts[i * 2] = new Vector3(ca * rIn, 0f, sa * rIn);
            verts[i * 2 + 1] = new Vector3(ca * rOut, 0f, sa * rOut);
            int n = (i + 1) % segs;
            int t = i * 6;
            tris[t] = i * 2; tris[t + 1] = n * 2 + 1; tris[t + 2] = i * 2 + 1;
            tris[t + 3] = i * 2; tris[t + 4] = n * 2; tris[t + 5] = n * 2 + 1;
        }
        mesh.vertices = verts;
        mesh.triangles = tris;
        mesh.RecalculateNormals();

        var mf = dropRingGo.AddComponent<MeshFilter>();
        mf.sharedMesh = mesh;
        var mr = dropRingGo.AddComponent<MeshRenderer>();
        Shader sh = Shader.Find("Sprites/Default") ?? Shader.Find("Unlit/Color");
        dropRingMat = new Material(sh);
        dropRingMat.color = new Color(0.24f, 0.91f, 0.51f, 0.88f);
        mr.sharedMaterial = dropRingMat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        dropRingGo.SetActive(false);
    }

    void SetDropRingVisible(bool vis)
    {
        if (dropRingGo != null) dropRingGo.SetActive(vis);
    }

    void UpdateDropRing(Vector3 pos, float scale, Color col)
    {
        EnsureDropRing();
        dropRingGo.SetActive(true);
        dropRingGo.transform.position = new Vector3(pos.x, pos.y + 0.025f, pos.z);
        dropRingGo.transform.localScale = Vector3.one * scale;
        if (dropRingMat != null) dropRingMat.color = col;
    }

    // 长按提猫与拖拽放高处/地面（1:1 对齐 Web main.js）
    public void BeginHoldCat(RiggedCatController c)
    {
        if (c == null || !c.gameObject.activeInHierarchy) return;
        ClearTask(c);
        jumps.Remove(c);
        perches.Remove(c);
        if (ToyBallSystem.Instance != null) ToyBallSystem.Instance.ReleaseCat(c, 4f);
        HeldCat = c;
        c.SetMode(RiggedCatController.CatMode.Held, 99f);
        c.ShowBubble("🐾", 2.4f);
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlayMeow(c.catKey);

        Vector3 p = c.transform.position;
        float baseY = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleHeight(p.x, p.z) : 0f;
        baseY = Mathf.Max(baseY, p.y - 0.1f);
        heldDropIsPerch = false;
        heldDropPos = new Vector3(p.x, baseY, p.z);
        heldLastValidXZ = new Vector2(p.x, p.z);
        c.transform.position = new Vector3(p.x, baseY + 0.68f * c.ScaleRatio, p.z);
        UpdateDropRing(heldDropPos, c.ScaleRatio, new Color(0.24f, 0.91f, 0.51f, 0.88f));
        SetStatus($"🙌 已轻轻拎起「{c.displayName}」，拖动到任意地板或家具台面松手放下～");
    }

    public void DragHeldCatWithRay(Ray ray)
    {
        if (HeldCat == null || HpaPathfinder.Instance == null) return;
        var c = HeldCat;
        float sr = c.ScaleRatio;

        // 1. 优先射线命中家具高台 / 二层楼板 (Layer 9)
        if (HpaPathfinder.Instance.RaycastPerchSurface(ray, out Vector3 perchPt, out string meshName))
        {
            bool perchFree = true;
            var cats = RiggedCatController.AllCats;
            for (int i = 0; i < cats.Count; i++)
            {
                if (cats[i] == null || cats[i] == c || !cats[i].gameObject.activeInHierarchy) continue;
                if (Vector2.Distance(new Vector2(perchPt.x, perchPt.z), new Vector2(cats[i].transform.position.x, cats[i].transform.position.z)) < 0.42f * sr)
                { perchFree = false; break; }
            }
            if (perchFree)
            {
                heldDropIsPerch = true;
                heldDropPos = perchPt;
                heldDropPerchName = meshName;
                c.transform.position = new Vector3(perchPt.x, perchPt.y + 0.56f * sr, perchPt.z);
                UpdateDropRing(perchPt, sr * 0.92f, new Color(0.22f, 0.85f, 1.0f, 0.90f));
                return;
            }
        }

        // 2. 落点回退到地面 + 障碍物顶面高度采样
        Vector3 hitPt = Vector3.zero;
        bool hasPt = false;
        if (Physics.Raycast(ray, out RaycastHit fHit, 140f, 1 << 8)) { hitPt = fHit.point; hasPt = true; }
        else
        {
            Plane floor = new Plane(Vector3.up, Vector3.zero);
            if (floor.Raycast(ray, out float enter)) { hitPt = ray.GetPoint(enter); hasPt = true; }
        }
        if (hasPt) DragHeldCatTo(hitPt.x, hitPt.z);
    }

    public void DragHeldCatTo(float wx, float wz)
    {
        if (HeldCat == null || HpaPathfinder.Instance == null) return;
        var spec = RoomManager.Instance?.ActiveSpec;
        if (spec != null)
        {
            wx = Mathf.Clamp(wx, spec.bounds.minX + 0.35f, spec.bounds.maxX - 0.35f);
            wz = Mathf.Clamp(wz, spec.bounds.minZ + 0.35f, spec.bounds.maxZ - 0.35f);
        }
        float sr = HeldCat.ScaleRatio;
        var sup = HpaPathfinder.Instance.SampleSupportAt(wx, wz);
        heldDropIsPerch = sup.onTop;
        heldDropPos = new Vector3(wx, sup.y, wz);
        heldDropPerchName = sup.name;
        HeldCat.transform.position = new Vector3(wx, sup.y + 0.55f * sr, wz);

        bool validFloor = sup.onTop || HpaPathfinder.Instance.IsWalkable(wx, wz);
        if (validFloor) heldLastValidXZ = new Vector2(wx, wz);
        Color ringCol = sup.onTop
            ? new Color(0.22f, 0.85f, 1.0f, 0.90f)
            : (validFloor ? new Color(0.24f, 0.91f, 0.51f, 0.88f) : new Color(1.0f, 0.35f, 0.43f, 0.90f));
        UpdateDropRing(heldDropPos, sr, ringCol);
    }

    public void ReleaseHeldCat()
    {
        if (HeldCat == null) return;
        var c = HeldCat;
        HeldCat = null;
        SetDropRingVisible(false);

        float rawX = heldDropIsPerch ? heldDropPos.x : c.transform.position.x;
        float rawZ = heldDropIsPerch ? heldDropPos.z : c.transform.position.z;

        // 优先检测是否放在了猫粮盆/猫砂盆/猫窝/抓球附近 1.3m 吸附半径
        bool nearFacility = FindDroppedNearFacility(c, rawX, rawZ, out var nearItem, out var nearKind, out float edgeDist);
        if (heldDropIsPerch && !nearFacility)
        {
            c.transform.position = new Vector3(heldDropPos.x, heldDropPos.y + 0.008f, heldDropPos.z);
            perches[c] = new PerchState { pos = heldDropPos, timer = UnityEngine.Random.Range(10f, 30f) };
            c.SetMode(c.catKey == "coco" ? RiggedCatController.CatMode.Loaf : RiggedCatController.CatMode.Idle);
            if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlaySfx("purr");
            string pname = string.IsNullOrEmpty(heldDropPerchName) ? "高处台面" : heldDropPerchName;
            SetStatus($"🛋️ 已把「{c.displayName}」放到 {pname} 上啦～它待会儿会自己决定跳下来还是继续躺着");
            return;
        }

        float dx = rawX, dz = rawZ;
        var sup = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.SampleSupportAt(dx, dz) : default;
        if (!sup.onTop && HpaPathfinder.Instance != null && !HpaPathfinder.Instance.IsWalkable(dx, dz))
        {
            if (HpaPathfinder.Instance.FindNearestWalkable(dx, dz, 14, out Vector2 snap)) { dx = snap.x; dz = snap.y; }
            else { dx = heldLastValidXZ.x; dz = heldLastValidXZ.y; }
            sup = HpaPathfinder.Instance.SampleSupportAt(dx, dz);
        }
        c.transform.position = new Vector3(dx, sup.y + 0.008f, dz);
        if (sup.onTop) perches[c] = new PerchState { pos = new Vector3(dx, sup.y, dz), timer = UnityEngine.Random.Range(10f, 30f) };
        else perches.Remove(c);
        c.SetMode(RiggedCatController.CatMode.Idle);

        if (nearFacility && HandleCatDroppedNearFurniture(c, nearItem, nearKind, edgeDist))
            return;

        if (CatAudioManager.Instance != null) CatAudioManager.Instance.PlaySfx("purr");
        SetStatus(sup.onTop
            ? $"🛋️ 已把「{c.displayName}」放到 {(string.IsNullOrEmpty(sup.name) ? "台面" : sup.name)} 上啦～它待会儿会自己跳下来"
            : $"🐾 已把「{c.displayName}」轻轻放到新位置啦～");
    }

    bool FindDroppedNearFacility(RiggedCatController c, float dx, float dz, out DecorSystem.DecorItem bestItem, out TaskKind bestKind, out float bestEdgeDist)
    {
        bestItem = null;
        bestKind = TaskKind.Eat;
        bestEdgeDist = float.MaxValue;
        if (DecorSystem.Instance == null) return false;
        float sr = Mathf.Max(0.85f, c.ScaleRatio);
        float snapR = 1.30f * sr;

        var items = DecorSystem.Instance.Items;
        for (int i = 0; i < items.Count; i++)
        {
            var it = items[i];
            if (it == null || it.root == null) continue;
            TaskKind kind;
            if (it.type == "food_bowl") kind = TaskKind.Eat;
            else if (it.type == "litter_box") kind = TaskKind.Litter;
            else if (it.type == "cat_bed") kind = TaskKind.Sleep;
            else if (it.type == "scratch_ball" || it.type == "scratch_board" || it.type == "cat_tree") kind = TaskKind.Play;
            else continue;

            Vector3 ip = it.root.transform.position;
            float furnR = it.meta.isCircle ? it.meta.r : Mathf.Max(it.meta.hx, it.meta.hz);
            float dist = Vector2.Distance(new Vector2(dx, dz), new Vector2(ip.x, ip.z));
            float edge = Mathf.Max(0f, dist - furnR);
            if (edge <= snapR && edge < bestEdgeDist)
            {
                bestEdgeDist = edge;
                bestItem = it;
                bestKind = kind;
            }
        }
        return bestItem != null;
    }

    bool HandleCatDroppedNearFurniture(RiggedCatController c, DecorSystem.DecorItem item, TaskKind kind, float edgeDist)
    {
        if (c == null || item == null || item.root == null) return false;
        float sr = Mathf.Max(0.85f, c.ScaleRatio);
        Vector3 ip = item.root.transform.position;

        // 1) 已被其他猫占用或挤占 -> 晕乎乎溜走
        bool occupied = IsItemOccupied(item, c);
        if (!occupied)
        {
            var cats = RiggedCatController.AllCats;
            for (int i = 0; i < cats.Count; i++)
            {
                var o = cats[i];
                if (o == null || o == c || !o.gameObject.activeInHierarchy || HeldCat == o) continue;
                if (Vector2.Distance(new Vector2(o.transform.position.x, o.transform.position.z), new Vector2(ip.x, ip.z)) < 0.72f * sr)
                { occupied = true; break; }
            }
        }
        if (occupied)
        {
            c.ShowBubble("😵", 3.0f);
            FleeAwayFrom(c, ip.x, ip.z);
            SetStatus($"😵 {item.meta.name} 旁边已经有其他猫猫啦，「{c.displayName}」晕乎乎地跑走啦～");
            return true;
        }

        // 2) 检查需求是否 >= 50
        float needVal = kind == TaskKind.Eat ? c.craving : (kind == TaskKind.Litter ? c.toilet : (kind == TaskKind.Sleep ? c.sleepy : c.play));
        string needName = kind == TaskKind.Eat ? "馋度" : (kind == TaskKind.Litter ? "如厕" : (kind == TaskKind.Sleep ? "困困" : "想玩"));
        if (needVal < 50f)
        {
            c.ShowBubble("😏", 2.6f);
            FleeAwayFrom(c, ip.x, ip.z);
            SetStatus($"😏 「{c.displayName}」{needName}仅 {needVal:F0}%（需≥50%），摇摇尾巴溜走啦～");
            return true;
        }

        // 3) 设施前置条件
        if (kind == TaskKind.Eat && item.foodLevel <= 0.05f)
        {
            c.ShowBubble("🐟", 3.0f);
            SetStatus($"🐟 「{c.displayName}」凑近一看猫粮盆空啦！快点底栏「倒猫粮」吧～");
            return true;
        }
        if (kind == TaskKind.Litter && item.litterClumps >= 3)
        {
            c.ShowBubble("🚽", 3.0f);
            SetStatus($"🚽 猫砂盆已经满啦（3/3 坨），快点底栏「铲屎」清理后再让「{c.displayName}」上厕所吧～");
            return true;
        }

        // 4) 立刻执行
        perches.Remove(c);
        if (TryAssignFacilityTask(c, kind, item))
        {
            string emoji = kind == TaskKind.Eat ? "🐟" : (kind == TaskKind.Litter ? "🚽" : (kind == TaskKind.Sleep ? "😴" : "🧶"));
            c.ShowBubble(emoji, 2.6f);
            SetStatus($"🐾 「{c.displayName}」正好{needName}（{needVal:F0}%），乖乖去用 {item.meta.name} 啦～");
            return true;
        }
        return false;
    }

    void FleeAwayFrom(RiggedCatController c, float fx, float fz)
    {
        Vector2 dir = new Vector2(c.transform.position.x - fx, c.transform.position.z - fz);
        if (dir.sqrMagnitude < 0.01f) dir = new Vector2(1f, 0.5f);
        dir.Normalize();
        Vector2 dst = new Vector2(c.transform.position.x + dir.x * 2.4f, c.transform.position.z + dir.y * 2.4f);
        if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.FindNearestWalkable(dst.x, dst.y, 10, out Vector2 ok))
            StartWanderTo(c, ok.x, ok.y);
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

        if (PetHandTimer > 0f)
        {
            PetHandTimer -= dt;
            if (PetHandTimer <= 0f)
            {
                PetHandTimer = 0f;
                ActivePetHandCat = null;
            }
        }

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
            if (c.play >= 60f)
            {
                // v12.1: 想玩较高(>=60)时，非 coco 猫咪 50/50 选择去玩滚动玩具球或去抓固定猫抓球/猫抓板
                bool isCoco = c.catKey == "coco";
                bool tryBallFirst = !isCoco && ToyBallSystem.Instance != null && UnityEngine.Random.value < 0.5f;
                if (tryBallFirst && ToyBallSystem.Instance.StartPlaySession(c, UnityEngine.Random.Range(5, 7)))
                    continue;
                var toy = DecorSystem.Instance?.FindByTypes("scratch_ball", "scratch_board", "cat_tree");
                if (toy != null && TryAssignFacilityTask(c, TaskKind.Play, toy)) continue;
                if (!isCoco && !tryBallFirst && ToyBallSystem.Instance != null && ToyBallSystem.Instance.StartPlaySession(c, UnityEngine.Random.Range(5, 7)))
                    continue;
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
        // v12.1: 先原地顺滑转向对准前进方向，再严格沿猫身 forward 迈步（彻底杜绝平移与倒退走路！）
        float targetYaw = Mathf.Atan2(dx, dz) * Mathf.Rad2Deg;
        c.transform.rotation = Quaternion.RotateTowards(c.transform.rotation, Quaternion.Euler(0f, targetYaw, 0f), 460f * dt);
        float yawErrDeg = Mathf.Abs(Mathf.DeltaAngle(c.transform.eulerAngles.y, targetYaw));
        float align = yawErrDeg > 45f ? 0f : Mathf.Cos(yawErrDeg * Mathf.Deg2Rad);
        if (align > 0.01f)
        {
            float step = Mathf.Min(dist, speed * dt) * align;
            Vector3 fwd = c.transform.forward;
            c.transform.position = new Vector3(p.x + fwd.x * step, p.y, p.z + fwd.z * step);
        }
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
