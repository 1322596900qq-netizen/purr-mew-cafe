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
        "我真的很舍不得你...", "我还是很想你...", "我还是很喜欢你...", "还是放不下你...", "心里一直都有你...",
        "你对我真的很重要...", "还是好想见你...", "想起你还是会心软...", "我一直都没忘...", "坤坤，我好想你...",
        "想再抱抱你...", "还没好好抱够你...", "还想牵你的手...", "想再听听你的声音...", "想再看看你笑...",
        "还想待在你身边...", "再一起吃顿饭好不好...", "想再认真看你一眼...", "好想再见你一面...", "坤坤，再抱一下好不好...",
        "我还是很在意你...", "一直都在牵挂你...", "舍不得看你难过...", "别自己偷偷哭...", "别委屈自己...",
        "记得按时吃饭...", "怕你太累了...", "要好好照顾自己...", "我一直都在...", "别忘了我...",
        "总是不自觉想起你...", "有好多话想跟你说...", "你是我最舍不得的人...", "没有你总觉得少了点什么...", "满脑子都是你...",
        "这份喜欢一直都在...", "关于你的一切我都记得...", "坤坤，我还在想你...", "好怀念有你在的时候...", "心里最念着的还是你...",
        "想再静静陪着你...", "想再牵着你慢慢走...", "想再叫你一声坤坤...", "想再听你跟我分享日常...", "想把温柔都留给你...",
        "还想再陪你吹吹风...", "还想再摸摸你的头...", "还想再看看你的眼睛...", "坤坤公主，我想你了...", "还想再陪你散散步...",
        "怕你一个人难过...", "希望你每天都开心...", "难过的时候记得找我...", "累了就好好休息...", "晚上记得早点睡...",
        "别把委屈憋在心里...", "你真的很好...", "想到你就会觉得很温暖...", "我还是很心疼你...", "随时都可以来找我..."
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
            BuildTypeSchedule("很幸运遇见了你，有了这么多美好的回忆，但是很可惜我们没有走到最后。", PacingBreakup, 1.30f);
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
            ProgressCaption = ProgressPct >= 99.9f ? "已将小陈归于人海。" : progStages[idx].text;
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
                    text = "接下来将会保留猫咖只会清空与小陈的全部回忆，确定要这么做吗？",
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
                    text = "真的要这么做吗？是什么原因呢？",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "想要忘记小陈开始新的生活", kind = BtnKind.Soft, targetStep = Step.A1, transitionPacing = PacingKind.Dusk },
                        new StepButtonSpec { label = "已经遇见对的人了", kind = BtnKind.Soft, targetStep = Step.B1, transitionPacing = PacingKind.Normal }
                    }
                };
            case Step.A1:
                return new StepSpec
                {
                    step = s, emoji = "🥺💔", pacing = PacingKind.Breakup, dim = DimLevel.Medium,
                    theme = CardTheme.Dusk, showCancel = true,
                    text = "一直以来都是你在坚持与承受压力，辛苦了。好吧，那么我尊重你，谢谢你出现在我的生命中，如果你选择忘记，那么我会离开。",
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
                    text = "再见了坤坤公主。晚安，刘宇坤。麻薯我也会带走哦",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "好的，分开吧...", kind = BtnKind.Sad, targetStep = Step.A3, transitionPacing = PacingKind.Abyss, setsDeleteMochi = true }
                    }
                };
            case Step.A3:
                return new StepSpec
                {
                    step = s, emoji = "🌙🥺✨", pacing = PacingKind.Abyss, dim = DimLevel.Abyss,
                    theme = CardTheme.DarkLeave, showCancel = true,
                    sobGentle = true, finalBreathe = true,
                    text = "希望你早早治好病，早日考上编，遇到对的人。愿我们在彼此看不见的岁月熠熠生辉",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "将小陈归于人海", kind = BtnKind.Final, targetStep = Step.FinalConfirm, transitionPacing = PacingKind.Abyss }
                    }
                };
            case Step.B1:
                return new StepSpec
                {
                    step = s, emoji = "🥺😊💐", pacing = PacingKind.Normal, dim = DimLevel.Soft,
                    theme = CardTheme.Normal, showCancel = true,
                    text = "祝你们幸福，希望他对你的好和爱胜过于我。",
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
                    text = "小陈就要永远的从你的记忆中离开啦，麻薯我也要带走哦。",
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
                    text = "希望你早早治好病，早日考上编。恭喜你遇到对的人。愿我们在彼此看不见的岁月熠熠生辉。祝你们幸福",
                    buttons = new[]
                    {
                        new StepButtonSpec { label = "将小陈归于人海", kind = BtnKind.Final, targetStep = Step.FinalConfirm, transitionPacing = PacingKind.Dusk }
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
            new ProgressStage { from = 64f, to = 84f,  sec = 10.8f, text = deleteMochiChoice ? "麻薯正在和大家告别…" : "麻薯会留下来，继续陪着你…" },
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
                        ProgressCaption = "已将小陈归于人海。";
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
