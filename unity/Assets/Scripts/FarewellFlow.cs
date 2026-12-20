using System;
using System.IO;
using UnityEngine;

// 100% Web-parity 告别流程状态机（严格对照 web/js/farewell_flow.js v10.9.1 / v11.1）：
// - 四档情绪节奏 PACING (normal / dusk / breakup / abyss) 与标点停顿逐字显现
// - 文字未打完前按钮严格隐藏锁定，A2 60 个周边标签未全部点完前「好的，分开吧...」灰显不可点
// - A2 二次确认（「再点一次，真的要分开吗…」）+ 取消按钮随点击进度金光渐亮
// - 卡片缓出 + 留白静默过渡 + 场景逐层变暗 (#fw-dim + 3D RoomManager.SetFarewellDim)
// - 全屏 5 阶段慢速犹豫进度条 (~10.3s/段) + 2.2s 渐白幕布
// - 全屏行李箱背影尾声 + 慢速打字 + 静静目送 4.5s + 自动渐白回到标题封面（无手动返回按钮）
public class FarewellFlow : MonoBehaviour
{
    public static FarewellFlow Instance { get; private set; }

    public enum Step
    {
        None,
        Confirm,
        Reason,
        A1, A2, A3,
        B1, B2, B3,
        FinalConfirm,
        Progress,
        SuitcaseEpilogue
    }

    public enum PacingKind { Normal, Dusk, Breakup, Abyss }
    public enum DimLevel { None, Soft, Medium, Deep, Abyss }
    public enum CardTheme { Normal, Dusk, DarkLeave, SoftBless }
    public enum BtnKind { Primary, Ghost, Soft, Sad, Final }

    public struct PacingSpec
    {
        public float charSec, commaSec, stopSec, preTypeSec, btnDelaySec, leaveSec, gapSec;
    }

    public struct StepButtonSpec
    {
        public string label;
        public BtnKind kind;
        public Step targetStep;
        public PacingKind transitionPacing;
        public bool isCancel;
        public bool setsDeleteMochi;
    }

    public struct StepSpec
    {
        public Step step;
        public string emoji;
        public string text;
        public PacingKind pacing;
        public DimLevel dim;
        public CardTheme theme;
        public bool showCancel;
        public bool sobGlitch;
        public bool sobGentle;
        public bool softBless;
        public bool finalBreathe;
        public bool requireDoubleConfirm;
        public bool hasTagCloud;
        public StepButtonSpec[] buttons;
    }

    [Serializable]
    public class FarewellState
    {
        public bool done;
        public string branch;
        public bool deleteMochi;
        public string at;
    }

    public static readonly string[] A2Tags =
    {
        "午后的光落在木地板上。", "相册翻开时有点旧了。", "书架上还摆着一排小书。", "窗外的风很轻。", "桌上有一杯温水。",
        "墙角的绿植长高了。", "地毯上留着几个脚印。", "猫窝里还有余温。", "灯一直亮着。", "相框安静地挂着。",
        "臭臭在屋里绕了一圈。", "窗帘被风吹起一点。", "木门开着一条缝。", "走廊尽头是暖光。", "沙发看起来很软。",
        "唱片机停在一首歌上。", "柜子上有半盒茶叶。", "冰箱上贴着便签。", "院子里有细细的水声。", "石阶被磨得发亮。",
        "壁炉里的火还在响。", "圣诞树上挂着旧挂饰。", "雪落在窗台上。", "桌上的电脑没关。", "两个人偶坐在角落。",
        "书页被翻到中间。", "台灯罩着黄色的光。", "厨房飘着饭菜香。", "餐具洗好放在架子上。", "屋里保持着原样。",
        "相册一页一页翻过去。", "照片里都是安静的日常。", "画框边缘有些磨损。", "时间在这里慢了下来。", "房间收拾得很干净。",
        "窗台上有猫的爪印。", "走廊的灯会自动亮。", "柜门关得很轻。", "花架上摆着一排绿植。", "镜子擦得很亮。",
        "摇椅还在轻轻晃。", "阳台外是安静的街。", "屋顶上有几只鸟。", "地毯花纹很旧了。", "书架第三层是空的。",
        "书架上的书按颜色排好。", "抽屉里放着旧票据。", "小夜灯一直是暖色。", "水壶在小声冒气。", "钟摆走得很稳。",
        "门口放着两双拖鞋。", "雨伞挂在门后。", "桌上摊着一本没读完的书。", "窗外的树影在动。", "屋顶的灯串亮着。",
        "屋子被收拾得整整齐齐。", "空气里有一点木头的味道。", "相册已经翻到最后几页。", "一切都还停在原来的位置。", "房间安静得像在等人。"
    };

    static readonly PacingSpec PacingNormal = new PacingSpec
    {
        charSec = 0.078f, commaSec = 0.240f, stopSec = 0.460f,
        preTypeSec = 0.420f, btnDelaySec = 0.380f, leaveSec = 0.720f, gapSec = 0.320f
    };
    static readonly PacingSpec PacingDusk = new PacingSpec
    {
        charSec = 0.096f, commaSec = 0.310f, stopSec = 0.560f,
        preTypeSec = 0.520f, btnDelaySec = 0.500f, leaveSec = 0.900f, gapSec = 0.460f
    };
    static readonly PacingSpec PacingBreakup = new PacingSpec
    {
        charSec = 0.122f, commaSec = 0.380f, stopSec = 0.720f,
        preTypeSec = 0.620f, btnDelaySec = 0.650f, leaveSec = 1.120f, gapSec = 0.680f
    };
    static readonly PacingSpec PacingAbyss = new PacingSpec
    {
        charSec = 0.142f, commaSec = 0.440f, stopSec = 0.820f,
        preTypeSec = 0.720f, btnDelaySec = 0.780f, leaveSec = 1.180f, gapSec = 0.760f
    };

    struct ProgressStage
    {
        public float from, to, sec;
        public string text;
    }

    public FarewellState State { get; private set; } = new FarewellState();
    public bool IsDone => State != null && State.done;
    public bool IsRunning => CurrentStep != Step.None;
    public bool IsCatsPaused => IsRunning;
    public Step CurrentStep { get; private set; } = Step.None;
    public StepSpec ActiveSpec { get; private set; }
    public string CurrentBranch => currentBranch;
    public DimLevel CurrentDimLevel { get; private set; } = DimLevel.None;

    public bool[] TagClicked { get; private set; } = new bool[60];
    public int ClickedTagCount { get; private set; }
    public float CancelGlowProgress => A2Tags.Length > 0 ? (ClickedTagCount / (float)A2Tags.Length) : 0f;
    public bool AreAllTagsClicked => ClickedTagCount >= A2Tags.Length;
    public int PrimedButtonIndex { get; private set; } = -1;

    // Transition & card alpha states
    public bool IsTransitioning { get; private set; }
    public float CardVisibilityAlpha { get; private set; } = 1f;
    public float StepElapsed => stepElapsed;
    public float ButtonsFadeAlpha { get; private set; }

    // Progress screen states
    public float ProgressPct { get; private set; }
    public int ProgressDisplayPct { get; private set; }
    public string ProgressCaption { get; private set; } = "";
    public float WhiteCurtainAlpha { get; private set; }

    // Suitcase epilogue states
    public float EpilogueStageAlpha { get; private set; }
    public Texture2D SuitcaseTexture => suitcaseTex;

    float stepElapsed;
    float[] charRevealTimes = Array.Empty<float>();
    float totalTypeDuration;
    string activeFullText = "";
    string currentBranch = "A";
    bool deleteMochiChoice;

    // Smooth transition timer
    bool pendingCancel;
    Step pendingNextStep = Step.None;
    float transTimer;
    float transLeaveSec;
    float transTotalSec;

    // 5-stage progress state
    ProgressStage[] progStages;
    int progStageIdx;
    float progStageElapsed;
    int progPhase; // 0=stages, 1=finalHold(2.4s), 2=curtainIn(2.25s), 3=curtainOut(2.2s)
    float progPhaseTimer;

    // Epilogue state
    int epiPhase; // 0=typing+fadeIn, 1=hold(4.5s), 2=fadeOut(2.0s)
    float epiPhaseTimer;

    Texture2D suitcaseTex;

    public event Action<FarewellState> OnFarewellCompleted;
    public event Action OnReturnToTitleRequested;
    public event Action<string> OnTagBlockedHint;

    string SavePath => Path.Combine(Application.persistentDataPath, "farewell_state.json");

    public static PacingSpec GetPacing(PacingKind kind)
    {
        switch (kind)
        {
            case PacingKind.Dusk: return PacingDusk;
            case PacingKind.Breakup: return PacingBreakup;
            case PacingKind.Abyss: return PacingAbyss;
            default: return PacingNormal;
        }
    }

    public static float DimToSceneLight(DimLevel level)
    {
        switch (level)
        {
            case DimLevel.Soft: return 0.62f;
            case DimLevel.Medium: return 0.36f;
            case DimLevel.Deep: return 0.08f;
            case DimLevel.Abyss: return 0.05f;
            default: return 1.0f;
        }
    }

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        LoadState();
        suitcaseTex = Resources.Load<Texture2D>("UI/farewell_suitcase");
    }

    void LoadState()
    {
        State = new FarewellState();
        try
        {
            if (File.Exists(SavePath))
            {
                var st = JsonUtility.FromJson<FarewellState>(File.ReadAllText(SavePath));
                if (st != null) State = st;
            }
        }
        catch { State = new FarewellState(); }
    }

    void SaveState()
    {
        try { File.WriteAllText(SavePath, JsonUtility.ToJson(State, true)); }
        catch { }
    }

    public void DebugReset()
    {
        State = new FarewellState();
        try { if (File.Exists(SavePath)) File.Delete(SavePath); } catch { }
        try { PlayerPrefs.DeleteKey(CoverScreen.FarewellKey); PlayerPrefs.Save(); } catch { }
        CurrentStep = Step.None;
        IsTransitioning = false;
        pendingCancel = false;
        pendingNextStep = Step.None;
        WhiteCurtainAlpha = 0f;
        SetDim(DimLevel.None);
    }

    public bool StartFarewell()
    {
        if (IsRunning || IsDone) return false;
        currentBranch = "A";
        deleteMochiChoice = false;
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ResetAllCatAI();
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.StopAll();
        if (MusicManager.Instance != null) MusicManager.Instance.EnterFarewell();
        GoStep(Step.Confirm);
        return true;
    }

    public void CancelFarewell()
    {
        CurrentStep = Step.None;
        IsTransitioning = false;
        pendingCancel = false;
        pendingNextStep = Step.None;
        WhiteCurtainAlpha = 0f;
        SetDim(DimLevel.None);
        if (MusicManager.Instance != null) MusicManager.Instance.CancelFarewell();
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ResetAllCatAI();
    }

    public void RequestSmoothCancel()
    {
        if (IsTransitioning || !IsRunning) return;
        IsTransitioning = true;
        pendingCancel = true;
        pendingNextStep = Step.None;
        transTimer = 0f;
        transLeaveSec = 0.72f;
        transTotalSec = 0.76f;
        SetDim(DimLevel.None);
        if (MusicManager.Instance != null) MusicManager.Instance.CancelFarewell();
    }

    public void RequestTransitionTo(Step next, PacingKind pacingKind)
    {
        if (IsTransitioning || !IsRunning) return;
        var p = GetPacing(pacingKind);
        IsTransitioning = true;
        pendingCancel = false;
        pendingNextStep = next;
        transTimer = 0f;
        transLeaveSec = p.leaveSec;
        transTotalSec = p.leaveSec + p.gapSec;
    }

    // Handles a step button click, enforcing textDone, A2 tag unlock (with toast hint!), and double-confirm!
    public void HandleStepButtonClick(int btnIndex)
    {
        if (!IsRunning || IsTransitioning) return;
        if (!AreButtonsVisible()) return;
        if (ActiveSpec.buttons == null || btnIndex < 0 || btnIndex >= ActiveSpec.buttons.Length) return;

        var b = ActiveSpec.buttons[btnIndex];
        if (b.isCancel)
        {
            RequestSmoothCancel();
            return;
        }
        if (ActiveSpec.hasTagCloud && !AreAllTagsClicked)
        {
            OnTagBlockedHint?.Invoke("请先看完留言吧....");
            return;
        }
        if (ActiveSpec.requireDoubleConfirm)
        {
            if (PrimedButtonIndex != btnIndex)
            {
                PrimedButtonIndex = btnIndex;
                return;
            }
        }
        if (b.setsDeleteMochi) deleteMochiChoice = true;
        RequestTransitionTo(b.targetStep, b.transitionPacing);
    }

    public void GoStep(Step next)
    {
        IsTransitioning = false;
        pendingCancel = false;
        pendingNextStep = Step.None;
        CurrentStep = next;
        stepElapsed = 0f;
        PrimedButtonIndex = -1;
        ButtonsFadeAlpha = 0f;
        CardVisibilityAlpha = 0f;

        if (next == Step.None)
        {
            SetDim(DimLevel.None);
            return;
        }

        if (next == Step.A1) currentBranch = "A";
        else if (next == Step.B1) currentBranch = "B";
        else if (next == Step.B2 || next == Step.A3) deleteMochiChoice = true;

        if (next == Step.A2)
        {
            TagClicked = new bool[A2Tags.Length];
            ClickedTagCount = 0;
        }

        if (next == Step.Progress)
        {
            ActiveSpec = default;
            BeginExecuteProgress();
            return;
        }

        if (next == Step.SuitcaseEpilogue)
        {
            ActiveSpec = default;
            SetDim(DimLevel.None);
            EpilogueStageAlpha = 0f;
            epiPhase = 0;
            epiPhaseTimer = 0f;
            BuildTypeSchedule("猫咖里留下了很多画面，最后都被收进相册里。", PacingBreakup, 1.30f);
            return;
        }

        ActiveSpec = BuildStepSpec(next);
        SetDim(ActiveSpec.dim);
        BuildTypeSchedule(ActiveSpec.text, GetPacing(ActiveSpec.pacing), GetPacing(ActiveSpec.pacing).preTypeSec);
    }

    // QA helper for fast deterministic screenshots (never shown in UI)
    public void QaJumpToStep(Step s, bool finishTyping = true, int clickedTags = 0, float progressPct = 0f)
    {
        if (s == Step.None)
        {
            CancelFarewell();
            return;
        }
        if (!IsRunning)
        {
            if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ResetAllCatAI();
            if (CatAudioManager.Instance != null) CatAudioManager.Instance.StopAll();
        }
        GoStep(s);
        if (s == Step.Progress)
        {
            stepElapsed = 1.5f;
            ProgressPct = Mathf.Clamp(progressPct, 0f, 100f);
            ProgressDisplayPct = Mathf.FloorToInt(ProgressPct);
            int idx = Mathf.Clamp(Mathf.FloorToInt((ProgressPct / 100f) * progStages.Length), 0, progStages.Length - 1);
            progStageIdx = idx;
            ProgressCaption = ProgressPct >= 99.9f ? "已完成清理。" : progStages[idx].text;
            WhiteCurtainAlpha = 0f;
            return;
        }
        if (s == Step.SuitcaseEpilogue)
        {
            WhiteCurtainAlpha = 0f;
            EpilogueStageAlpha = 1f;
            if (finishTyping) stepElapsed = totalTypeDuration + 0.5f;
            return;
        }
        CardVisibilityAlpha = 1f;
        if (finishTyping)
        {
            stepElapsed = Mathf.Max(totalTypeDuration + 1.5f, 8.0f);
            ButtonsFadeAlpha = 1f;
        }
        if (s == Step.A2 && clickedTags > 0)
        {
            int n = Mathf.Min(clickedTags, A2Tags.Length);
            for (int i = 0; i < n; i++) ClickA2Tag(i);
        }
    }

    StepSpec BuildStepSpec(Step s)
    {
        switch (s)
        {
            case Step.Confirm:
                return new StepSpec
                {
                    step = s, emoji = "🐾🥺", pacing = PacingKind.Normal, dim = DimLevel.Soft,
                    theme = CardTheme.Normal, showCancel = false,
                    text = "接下来只会清空相册里的回忆照片，小屋和猫咖都会保留，确定要这么做吗？",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "确定", kind = BtnKind.Primary, targetStep = Step.Reason, transitionPacing = PacingKind.Normal },
                        new StepButtonSpec { label = "取消", kind = BtnKind.Ghost, isCancel = true }
                    }
                };
            case Step.Reason:
                return new StepSpec
                {
                    step = s, emoji = "🥺", pacing = PacingKind.Normal, dim = DimLevel.Soft,
                    theme = CardTheme.Normal, showCancel = true,
                    text = "确定要整理这面相册墙吗？选一个方式继续吧。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "清空回忆照片", kind = BtnKind.Soft, targetStep = Step.A1, transitionPacing = PacingKind.Dusk },
                        new StepButtonSpec { label = "先看看这些照片", kind = BtnKind.Soft, targetStep = Step.B1, transitionPacing = PacingKind.Normal }
                    }
                };
            case Step.A1:
                return new StepSpec
                {
                    step = s, emoji = "🥺💔", pacing = PacingKind.Breakup, dim = DimLevel.Medium,
                    theme = CardTheme.Dusk, showCancel = true,
                    text = "这些照片记录的都是同一间屋子里的日常，清空之后就找不回来了。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "确定", kind = BtnKind.Primary, targetStep = Step.A2, transitionPacing = PacingKind.Breakup }
                    }
                };
            case Step.A2:
                return new StepSpec
                {
                    step = s, emoji = "🌙😢💔", pacing = PacingKind.Abyss, dim = DimLevel.Deep,
                    theme = CardTheme.DarkLeave, showCancel = true,
                    sobGlitch = true, requireDoubleConfirm = true, hasTagCloud = true,
                    text = "这些照片会从相册里取下来，收进抽屉。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "确定，收起来", kind = BtnKind.Sad, targetStep = Step.A3, transitionPacing = PacingKind.Abyss, setsDeleteMochi = true }
                    }
                };
            case Step.A3:
                return new StepSpec
                {
                    step = s, emoji = "🌙🥺✨", pacing = PacingKind.Abyss, dim = DimLevel.Abyss,
                    theme = CardTheme.DarkLeave, showCancel = true,
                    sobGentle = true, finalBreathe = true,
                    text = "相册会恢复成空白，小屋还是原来的样子。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "确认清空", kind = BtnKind.Final, targetStep = Step.FinalConfirm, transitionPacing = PacingKind.Abyss }
                    }
                };
            case Step.B1:
                return new StepSpec
                {
                    step = s, emoji = "🥺😊💐", pacing = PacingKind.Normal, dim = DimLevel.Soft,
                    theme = CardTheme.Normal, showCancel = true,
                    text = "整理完成后，相册会重新开始记录。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "好的谢谢", kind = BtnKind.Primary, targetStep = Step.B2, transitionPacing = PacingKind.Dusk }
                    }
                };
            case Step.B2:
                return new StepSpec
                {
                    step = s, emoji = "🥺🐾", pacing = PacingKind.Dusk, dim = DimLevel.Medium,
                    theme = CardTheme.Dusk, showCancel = true,
                    text = "旧照片会全部清空，臭臭会留在猫咖里。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "确定", kind = BtnKind.Primary, targetStep = Step.B3, transitionPacing = PacingKind.Dusk, setsDeleteMochi = true }
                    }
                };
            case Step.B3:
                return new StepSpec
                {
                    step = s, emoji = "🎉💐🥳✨🥺", pacing = PacingKind.Dusk, dim = DimLevel.Soft,
                    theme = CardTheme.SoftBless, showCancel = true,
                    softBless = true, finalBreathe = true,
                    text = "清空之后，这面墙就空出来了，可以挂上新的照片。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "确认清空", kind = BtnKind.Final, targetStep = Step.FinalConfirm, transitionPacing = PacingKind.Dusk }
                    }
                };
            default: // FinalConfirm
                return new StepSpec
                {
                    step = Step.FinalConfirm, emoji = "🕯️", pacing = PacingKind.Abyss, dim = DimLevel.Abyss,
                    theme = CardTheme.DarkLeave, showCancel = true,
                    sobGentle = true, finalBreathe = true,
                    text = "真的要这么做吗？一旦选择，一切就无法回头了。",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "确定，无法回头", kind = BtnKind.Final, targetStep = Step.Progress, transitionPacing = PacingKind.Abyss }
                    }
                };
        }
    }

    void BuildTypeSchedule(string fullText, PacingSpec pacing, float initialDelay)
    {
        activeFullText = fullText ?? "";
        int n = activeFullText.Length;
        charRevealTimes = new float[n];
        float acc = initialDelay;
        for (int i = 0; i < n; i++)
        {
            charRevealTimes[i] = acc;
            char ch = activeFullText[i];
            if ("。？！…?!".IndexOf(ch) >= 0) acc += pacing.stopSec;
            else if ("，、；,;".IndexOf(ch) >= 0) acc += pacing.commaSec;
            else acc += pacing.charSec;
        }
        totalTypeDuration = acc;
    }

    public int GetVisibleCharCount()
    {
        int n = charRevealTimes.Length;
        if (n == 0) return 0;
        int cnt = 0;
        for (int i = 0; i < n; i++)
        {
            if (stepElapsed >= charRevealTimes[i]) cnt = i + 1;
            else break;
        }
        return cnt;
    }

    public string GetCurrentStepText() => activeFullText;

    public string GetVisibleStepText()
    {
        if (string.IsNullOrEmpty(activeFullText)) return "";
        int cnt = GetVisibleCharCount();
        return activeFullText.Substring(0, Mathf.Clamp(cnt, 0, activeFullText.Length));
    }

    // Zero-reflow RichText string: keeps final multi-line height fixed from frame 0
    public string GetFixedLayoutRichText()
    {
        if (string.IsNullOrEmpty(activeFullText)) return "";
        int cnt = Mathf.Clamp(GetVisibleCharCount(), 0, activeFullText.Length);
        if (cnt >= activeFullText.Length) return activeFullText;
        return activeFullText.Substring(0, cnt) + "<color=#00000000>" + activeFullText.Substring(cnt) + "</color>";
    }

    public bool IsTextRevealComplete() => stepElapsed >= totalTypeDuration;

    public float GetTagRevealTime(int index, bool portrait)
    {
        float stagger = portrait ? 0.068f : 0.055f;
        return PacingAbyss.preTypeSec + 0.18f + index * stagger;
    }

    public bool AreButtonsVisible()
    {
        if (CurrentStep == Step.None || CurrentStep == Step.Progress || CurrentStep == Step.SuitcaseEpilogue) return false;
        var p = GetPacing(ActiveSpec.pacing);
        if (stepElapsed < totalTypeDuration + p.btnDelaySec) return false;
        if (ActiveSpec.hasTagCloud)
        {
            bool portrait = Screen.height >= Screen.width;
            float lastTag = GetTagRevealTime(A2Tags.Length - 1, portrait) + 0.32f;
            if (stepElapsed < lastTag) return false;
        }
        return true;
    }

    public bool AreButtonsInteractable()
    {
        if (!AreButtonsVisible() || IsTransitioning) return false;
        if (ActiveSpec.hasTagCloud && !AreAllTagsClicked) return false;
        return true;
    }

    void SetDim(DimLevel level)
    {
        CurrentDimLevel = level;
        if (RoomManager.Instance != null)
            RoomManager.Instance.SetFarewellDim(DimToSceneLight(level));
    }

    public void ClickA2Tag(int idx)
    {
        if (CurrentStep != Step.A2 || idx < 0 || idx >= TagClicked.Length) return;
        if (TagClicked[idx]) return;
        TagClicked[idx] = true;
        ClickedTagCount++;
    }

    void BeginExecuteProgress()
    {
        SetDim(DimLevel.Abyss);
        progStages = new[]
        {
            new ProgressStage { from = 0f,  to = 20f,  sec = 10.2f, text = "正在把墙上的照片一张张取下…" },
            new ProgressStage { from = 20f, to = 42f,  sec = 10.4f, text = "正在清空回忆…" },
            new ProgressStage { from = 42f, to = 64f,  sec = 10.0f, text = "正在擦去留言…" },
            new ProgressStage { from = 64f, to = 84f,  sec = 10.8f, text = deleteMochiChoice ? "臭臭正在离开这面墙…" : "臭臭会留在猫咖里…" },
            new ProgressStage { from = 84f, to = 100f, sec = 10.2f, text = "正在换上新的空白相框…" }
        };
        progStageIdx = 0;
        progStageElapsed = 0f;
        progPhase = 0;
        progPhaseTimer = 0f;
        ProgressPct = 0f;
        ProgressDisplayPct = 0;
        ProgressCaption = progStages[0].text;
        WhiteCurtainAlpha = 0f;

        State = new FarewellState
        {
            done = true,
            branch = currentBranch,
            deleteMochi = deleteMochiChoice,
            at = DateTime.UtcNow.ToString("o")
        };
        SaveState();

        if (PhotoAlbumData.Instance != null) PhotoAlbumData.Instance.ClearUserAlbum();
        OnFarewellCompleted?.Invoke(State);
    }

    static float HesitantEase(float u)
    {
        float s = u < 0.5f ? 2f * u * u : 1f - Mathf.Pow(-2f * u + 2f, 2f) * 0.5f;
        float pause = 0.045f * Mathf.Sin(u * Mathf.PI * 2f) * (1f - u);
        return Mathf.Clamp01(s + pause);
    }

    void Update()
    {
        if (!IsRunning) return;
        float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
        stepElapsed += dt;

        // Smooth step leave/gap transition
        if (IsTransitioning)
        {
            transTimer += dt;
            CardVisibilityAlpha = 1f - Mathf.Clamp01(transTimer / Mathf.Max(0.1f, transLeaveSec));
            if (transTimer >= transTotalSec)
            {
                if (pendingCancel)
                {
                    CancelFarewell();
                }
                else
                {
                    Step target = pendingNextStep;
                    GoStep(target);
                }
            }
            return;
        }

        // Card gentle enter fade (0.95s normal, 1.25s breakup/abyss)
        if (CurrentStep != Step.Progress && CurrentStep != Step.SuitcaseEpilogue)
        {
            bool slow = ActiveSpec.pacing == PacingKind.Breakup || ActiveSpec.pacing == PacingKind.Abyss;
            float enterDur = slow ? 1.25f : 0.95f;
            CardVisibilityAlpha = Mathf.SmoothStep(0f, 1f, Mathf.Clamp01(stepElapsed / enterDur));

            if (AreButtonsVisible())
            {
                float btnFadeDur = slow ? 1.15f : 0.90f;
                ButtonsFadeAlpha = Mathf.MoveTowards(ButtonsFadeAlpha, 1f, dt / btnFadeDur);
            }
            else
            {
                ButtonsFadeAlpha = 0f;
            }
            return;
        }

        // 5-stage hesitant progress + 2.4s hold + 2.25s white curtain -> SuitcaseEpilogue
        if (CurrentStep == Step.Progress && progStages != null)
        {
            if (progPhase == 0)
            {
                var st = progStages[progStageIdx];
                progStageElapsed += dt;
                float u = Mathf.Clamp01(progStageElapsed / st.sec);
                float raw = st.from + (st.to - st.from) * HesitantEase(u);
                ProgressPct = raw;
                ProgressDisplayPct = Mathf.Max(ProgressDisplayPct, Mathf.Min(Mathf.RoundToInt(st.to), Mathf.FloorToInt(raw)));
                ProgressCaption = st.text;

                if (u >= 1f)
                {
                    ProgressPct = st.to;
                    ProgressDisplayPct = Mathf.RoundToInt(st.to);
                    progStageIdx++;
                    progStageElapsed = 0f;
                    if (progStageIdx >= progStages.Length)
                    {
                        ProgressPct = 100f;
                        ProgressDisplayPct = 100;
                        ProgressCaption = "已完成清理。";
                        progPhase = 1;
                        progPhaseTimer = 0f;
                    }
                    else
                    {
                        ProgressCaption = progStages[progStageIdx].text;
                    }
                }
            }
            else if (progPhase == 1)
            {
                progPhaseTimer += dt;
                if (progPhaseTimer >= 2.4f)
                {
                    progPhase = 2;
                    progPhaseTimer = 0f;
                }
            }
            else if (progPhase == 2)
            {
                progPhaseTimer += dt;
                WhiteCurtainAlpha = Mathf.Clamp01(progPhaseTimer / 2.2f);
                if (progPhaseTimer >= 2.25f)
                {
                    WhiteCurtainAlpha = 1f;
                    GoStep(Step.SuitcaseEpilogue);
                }
            }
            return;
        }

        // Full-screen warm-white Suitcase Epilogue -> automatic return to Title Cover
        if (CurrentStep == Step.SuitcaseEpilogue)
        {
            if (WhiteCurtainAlpha > 0f)
            {
                WhiteCurtainAlpha = Mathf.MoveTowards(WhiteCurtainAlpha, 0f, dt / 2.2f);
            }
            if (epiPhase == 0)
            {
                if (stepElapsed >= 0.18f)
                {
                    EpilogueStageAlpha = Mathf.MoveTowards(EpilogueStageAlpha, 1f, dt / 1.8f);
                }
                if (IsTextRevealComplete())
                {
                    epiPhase = 1;
                    epiPhaseTimer = 0f;
                }
            }
            else if (epiPhase == 1)
            {
                EpilogueStageAlpha = 1f;
                epiPhaseTimer += dt;
                if (epiPhaseTimer >= 4.5f)
                {
                    epiPhase = 2;
                    epiPhaseTimer = 0f;
                }
            }
            else if (epiPhase == 2)
            {
                epiPhaseTimer += dt;
                EpilogueStageAlpha = 1f - Mathf.Clamp01(epiPhaseTimer / 2.0f);
                if (epiPhaseTimer >= 2.2f)
                {
                    FinishSuitcaseEpilogue();
                }
            }
        }
    }

    public void FinishSuitcaseEpilogue()
    {
        CurrentStep = Step.None;
        IsTransitioning = false;
        WhiteCurtainAlpha = 0f;
        SetDim(DimLevel.None);
        if (MusicManager.Instance != null) MusicManager.Instance.FadeOutToTitle();
        OnReturnToTitleRequested?.Invoke();
    }
}
