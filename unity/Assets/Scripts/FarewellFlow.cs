using System;
using System.IO;
using UnityEngine;

// 1:1 移植 web/js/farewell_flow.js（完整中文文案 + 60 个挽留标签 + 取消按钮随点击渐亮 + 进度条 + 行李箱尾声 + persistentDataPath 持久化）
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

    static readonly string[] ProgressStageTexts =
    {
        "正在把墙上的照片一张张取下…",
        "正在清空回忆…",
        "正在擦去留言…",
        "麻薯正在和大家告别…",
        "正在换上新的空白相框…"
    };

    public FarewellState State { get; private set; } = new FarewellState();
    public bool IsDone => State != null && State.done;
    public bool IsRunning => CurrentStep != Step.None;
    public bool IsCatsPaused => IsRunning;
    public Step CurrentStep { get; private set; } = Step.None;

    public bool[] TagClicked { get; private set; } = new bool[60];
    public int ClickedTagCount { get; private set; }
    public float CancelGlowProgress => A2Tags.Length > 0 ? (ClickedTagCount / (float)A2Tags.Length) : 0f;

    public float ProgressPct { get; private set; }
    public string ProgressCaption { get; private set; } = "";

    float stepElapsed;
    string currentBranch = "A";
    bool deleteMochiChoice;
    float progressTimer;
    Texture2D suitcaseTex;
    public Texture2D SuitcaseTexture => suitcaseTex;

    public event Action<FarewellState> OnFarewellCompleted;
    public event Action OnReturnToTitleRequested;

    string SavePath => Path.Combine(Application.persistentDataPath, "farewell_state.json");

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
        CurrentStep = Step.None;
        if (RoomManager.Instance != null) RoomManager.Instance.SetFarewellDim(1.0f);
    }

    public bool StartFarewell()
    {
        if (IsRunning || IsDone) return false;
        currentBranch = "A";
        deleteMochiChoice = false;
        CurrentStep = Step.Confirm;
        stepElapsed = 0f;
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ResetAllCatAI();
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.StopAll();
        if (MusicManager.Instance != null) MusicManager.Instance.EnterFarewell();
        if (RoomManager.Instance != null) RoomManager.Instance.SetFarewellDim(0.62f);
        return true;
    }

    public void CancelFarewell()
    {
        CurrentStep = Step.None;
        if (RoomManager.Instance != null) RoomManager.Instance.SetFarewellDim(1.0f);
        if (MusicManager.Instance != null) MusicManager.Instance.CancelFarewell();
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.ResetAllCatAI();
    }

    public void GoStep(Step next)
    {
        CurrentStep = next;
        stepElapsed = 0f;
        if (next == Step.A1) { currentBranch = "A"; SetDim(0.36f); }
        else if (next == Step.A2)
        {
            SetDim(0.10f);
            TagClicked = new bool[A2Tags.Length];
            ClickedTagCount = 0;
        }
        else if (next == Step.A3) { deleteMochiChoice = true; SetDim(0.06f); }
        else if (next == Step.B1) { currentBranch = "B"; SetDim(0.62f); }
        else if (next == Step.B2) { deleteMochiChoice = true; SetDim(0.36f); }
        else if (next == Step.B3) { SetDim(0.62f); }
        else if (next == Step.FinalConfirm) { SetDim(0.06f); }
        else if (next == Step.Progress) { BeginExecuteProgress(); }
        else if (next == Step.SuitcaseEpilogue) { SetDim(1.0f); }
    }

    void SetDim(float k)
    {
        if (RoomManager.Instance != null) RoomManager.Instance.SetFarewellDim(k);
    }

    public void ClickA2Tag(int idx)
    {
        if (CurrentStep != Step.A2 || idx < 0 || idx >= TagClicked.Length) return;
        if (TagClicked[idx]) return;
        TagClicked[idx] = true;
        ClickedTagCount++;
    }

    public bool AreAllTagsClicked => ClickedTagCount >= A2Tags.Length;

    void BeginExecuteProgress()
    {
        SetDim(0.06f);
        progressTimer = 0f;
        ProgressPct = 0f;
        ProgressCaption = ProgressStageTexts[0];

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

    void Update()
    {
        if (!IsRunning) return;
        stepElapsed += Time.unscaledDeltaTime;

        if (CurrentStep == Step.Progress)
        {
            // 移动端紧凑 12 秒五阶段缓慢进度（不死等又保有仪式感）
            const float TotalSec = 12.0f;
            progressTimer += Time.unscaledDeltaTime;
            float u = Mathf.Clamp01(progressTimer / TotalSec);
            ProgressPct = u * 100f;
            int stIdx = Mathf.Clamp(Mathf.FloorToInt(u * ProgressStageTexts.Length), 0, ProgressStageTexts.Length - 1);
            ProgressCaption = u >= 0.99f ? "已将小陈归于人海。" : ProgressStageTexts[stIdx];
            if (progressTimer >= TotalSec + 1.2f)
            {
                GoStep(Step.SuitcaseEpilogue);
            }
        }
    }

    public void FinishSuitcaseEpilogue()
    {
        CurrentStep = Step.None;
        if (MusicManager.Instance != null) MusicManager.Instance.FadeOutToTitle();
        OnReturnToTitleRequested?.Invoke();
    }

    public string GetCurrentStepText()
    {
        switch (CurrentStep)
        {
            case Step.Confirm: return "接下来将会保留猫咖只会清空与小陈的全部回忆，确定要这么做吗？";
            case Step.Reason: return "真的要这么做吗？是什么原因呢？";
            case Step.A1: return "一直以来都是你在坚持与承受压力，辛苦了。好吧，那么我尊重你，谢谢你出现在我的生命中，如果你选择忘记，那么我会离开。";
            case Step.A2: return "再见了坤坤公主。晚安，刘宇坤。麻薯我也会带走哦";
            case Step.A3: return "希望你早早治好病，早日考上编，遇到对的人。愿我们在彼此看不见的岁月熠熠生辉";
            case Step.B1: return "祝你们幸福，希望他对你的好和爱胜过于我。";
            case Step.B2: return "小陈就要永远的从你的记忆中离开啦，麻薯我也要带走哦。";
            case Step.B3: return "希望你早早治好病，早日考上编。恭喜你遇到对的人。愿我们在彼此看不见的岁月熠熠生辉。祝你们幸福";
            case Step.FinalConfirm: return "真的要这么做吗？一旦选择，一切就无法回头了。";
            case Step.SuitcaseEpilogue: return "很幸运遇见了你，有了这么多美好的回忆，但是很可惜我们没有走到最后。";
            default: return "";
        }
    }

    public string GetVisibleStepText()
    {
        string full = GetCurrentStepText();
        int chars = Mathf.Clamp(Mathf.FloorToInt(stepElapsed * 18f), 0, full.Length);
        return full.Substring(0, chars);
    }

    public bool IsTextRevealComplete()
    {
        string full = GetCurrentStepText();
        return stepElapsed * 18f >= full.Length;
    }
}
