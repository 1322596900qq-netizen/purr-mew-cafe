using System;
using System.IO;
using UnityEngine;

// v10.9.9 封面（启动标题画面）
// 共四张封面，按屏幕方向 + 分手状态选一张，cover 铺满（ScaleAndCrop），不拉伸：
// - 横屏分手前：Covers/cover_before_mashu_landscape（横版有麻薯）
// - 横屏分手后：Covers/cover_after_no_mashu_landscape（横版没有麻薯）
// - 竖屏分手前：Covers/cover_before_mashu_portrait（竖版有麻薯）
// - 竖屏分手后：Covers/cover_after_no_mashu_portrait（竖版没有麻薯）
// 横屏只用横图，竖屏只用竖图。标题和「进入」按钮放在底部。
// 通过 RuntimeInitializeOnLoadMethod 自动创建，不需要改场景文件。
public class CoverScreen : MonoBehaviour
{
    public const string FarewellKey = "purr_mew_farewell_v1";
    const string BeforeLandscapeRes = "Covers/cover_before_mashu_landscape";
    const string BeforePortraitRes = "Covers/cover_before_mashu_portrait";
    const string AfterLandscapeRes = "Covers/cover_after_no_mashu_landscape";
    const string AfterPortraitRes = "Covers/cover_after_no_mashu_portrait";

    static CoverScreen instance;

    Texture2D beforeLandscape;
    Texture2D beforePortrait;
    Texture2D afterLandscape;
    Texture2D afterPortrait;
    bool afterFarewell;
    bool dismissed;
    float fade = 1f;
    bool fading;
    Font cjkFont;
    GUIStyle titleStyle;
    GUIStyle subStyle;
    GUIStyle enterStyle;
    Texture2D btnTex;
    Texture2D btnTexDown;
    int styleKey = -1;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (instance != null) return;
        var go = new GameObject("CoverScreen_v1099");
        DontDestroyOnLoad(go);
        instance = go.AddComponent<CoverScreen>();
    }

    // 分手状态：优先读 persistentDataPath/farewell_state.json（网页版 farewell_flow 注释里约定的 Unity 存档），
    // 其次读 PlayerPrefs 里与网页版同名的 purr_mew_farewell_v1（JSON，done=true 表示已分手）。
    public static bool IsAfterFarewell()
    {
        try
        {
            string p = Path.Combine(Application.persistentDataPath, "farewell_state.json");
            if (File.Exists(p) && JsonDone(File.ReadAllText(p))) return true;
        }
        catch (Exception) { }
        try
        {
            if (PlayerPrefs.HasKey(FarewellKey) && JsonDone(PlayerPrefs.GetString(FarewellKey, ""))) return true;
        }
        catch (Exception) { }
        return false;
    }

    static bool JsonDone(string json)
    {
        if (string.IsNullOrEmpty(json)) return false;
        string s = json.Replace(" ", "").Replace("\n", "").Replace("\r", "").Replace("\t", "");
        return s.Contains("\"done\":true");
    }

    void Awake()
    {
        afterFarewell = IsAfterFarewell();
        beforeLandscape = Resources.Load<Texture2D>(BeforeLandscapeRes);
        beforePortrait = Resources.Load<Texture2D>(BeforePortraitRes);
        afterLandscape = Resources.Load<Texture2D>(AfterLandscapeRes);
        afterPortrait = Resources.Load<Texture2D>(AfterPortraitRes);
        if (beforeLandscape == null || beforePortrait == null || afterLandscape == null || afterPortrait == null)
        {
            Debug.LogWarning("[CoverScreen] cover texture missing, skip cover");
            dismissed = true;
        }
        try
        {
            cjkFont = Font.CreateDynamicFontFromOSFont(new string[] { "Microsoft YaHei", "微软雅黑", "PingFang SC", "Noto Sans CJK SC", "SimHei", "Arial" }, 32);
        }
        catch (Exception) { cjkFont = null; }
    }

    void Update()
    {
        if (fading)
        {
            fade -= Time.unscaledDeltaTime / 0.45f;
            if (fade <= 0f) { fade = 0f; dismissed = true; fading = false; }
        }
    }

    public bool IsCoverVisible { get { return !dismissed; } }

    void Dismiss()
    {
        if (!fading) fading = true;
    }

    static void DrawTex(Rect r, Texture t, ScaleMode mode, Color tint)
    {
        Color old = GUI.color;
        GUI.color = tint;
        GUI.DrawTexture(r, t, mode, false);
        GUI.color = old;
    }

    Texture2D Solid(Color c)
    {
        var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        t.SetPixel(0, 0, c);
        t.Apply();
        return t;
    }

    void EnsureStyles(float scale)
    {
        int key = Mathf.RoundToInt(scale * 100f);
        if (styleKey == key && titleStyle != null) return;
        styleKey = key;
        if (btnTex == null) btnTex = Solid(new Color(0.86f, 0.55f, 0.33f, 0.96f));
        if (btnTexDown == null) btnTexDown = Solid(new Color(0.78f, 0.46f, 0.26f, 0.98f));

        titleStyle = new GUIStyle(GUI.skin.label);
        titleStyle.alignment = TextAnchor.MiddleCenter;
        titleStyle.fontStyle = FontStyle.Bold;
        titleStyle.fontSize = Mathf.RoundToInt(30f * scale);
        titleStyle.normal.textColor = new Color(1f, 0.98f, 0.95f, 1f);
        if (cjkFont != null) titleStyle.font = cjkFont;

        subStyle = new GUIStyle(titleStyle);
        subStyle.fontStyle = FontStyle.Normal;
        subStyle.fontSize = Mathf.RoundToInt(14.5f * scale);
        subStyle.normal.textColor = new Color(1f, 0.965f, 0.925f, 0.95f);

        enterStyle = new GUIStyle(GUI.skin.button);
        enterStyle.fontSize = Mathf.RoundToInt(16f * scale);
        enterStyle.fontStyle = FontStyle.Bold;
        enterStyle.normal.textColor = Color.white;
        enterStyle.hover.textColor = Color.white;
        enterStyle.active.textColor = Color.white;
        enterStyle.normal.background = btnTex;
        enterStyle.hover.background = btnTex;
        enterStyle.active.background = btnTexDown;
        enterStyle.border = new RectOffset(0, 0, 0, 0);
        if (cjkFont != null) enterStyle.font = cjkFont;
    }

    // 竖屏（高 >= 宽）只用竖图，横屏只用横图；再按分手状态区分有无麻薯
    Texture2D PickCover(bool portrait)
    {
        if (portrait) return afterFarewell ? afterPortrait : beforePortrait;
        return afterFarewell ? afterLandscape : beforeLandscape;
    }

    void OnGUI()
    {
        if (dismissed) return;
        float W = Screen.width;
        float H = Screen.height;
        bool portrait = H >= W;
        Texture2D cover = PickCover(portrait);
        if (cover == null) return;
        GUI.depth = -1000;

        float scale = Mathf.Clamp(Mathf.Min(W, H) / 430f, 0.75f, 2.2f);
        EnsureStyles(scale);

        float alpha = Mathf.Clamp01(fade);
        Rect full = new Rect(0, 0, W, H);
        DrawTex(full, Texture2D.whiteTexture, ScaleMode.StretchToFill, new Color(0.23f, 0.165f, 0.125f, alpha));

        // cover 铺满：等比放大后裁掉边缘，不拉伸
        DrawTex(full, cover, ScaleMode.ScaleAndCrop, new Color(1f, 1f, 1f, alpha));

        // 底部渐暗
        int bands = 24;
        float gradH = H * (portrait ? 0.46f : 0.34f);
        for (int i = 0; i < bands; i++)
        {
            float t = (i + 0.5f) / bands;
            float a = 0.66f * t * t * alpha;
            float y0 = H - gradH + gradH * i / bands;
            DrawTex(new Rect(0, y0, W, gradH / bands + 1f), Texture2D.whiteTexture, ScaleMode.StretchToFill, new Color(0.12f, 0.07f, 0.04f, a));
        }

        string title = "呼噜喵语馆";
        string sub = "温暖的小屋与猫咪，一直在这里等你";
        Color oldColor = GUI.color;
        GUI.color = new Color(1f, 1f, 1f, alpha);

        bool clicked = false;
        if (portrait)
        {
            float bw = Mathf.Min(196f * scale, W * 0.6f);
            float bh = 50f * scale;
            float abh = 44f * scale;
            float bottom = H - 22f * scale;
            float albumTop = bottom - abh; // 与网页版按钮位置对齐（网页版此处还有「拍照相册」）
            float enterBottom = albumTop - 12f * scale;
            Rect enterR = new Rect((W - bw) * 0.5f, enterBottom - bh, bw, bh);
            float subH = 22f * scale;
            Rect subR = new Rect(0, enterR.y - 18f * scale - subH, W, subH);
            float titleH = 44f * scale;
            Rect titleR = new Rect(0, subR.y - 12f * scale - titleH, W, titleH);
            GUI.Label(titleR, title, titleStyle);
            GUI.Label(subR, sub, subStyle);
            clicked = GUI.Button(enterR, "进入", enterStyle);
        }
        else
        {
            float bh = 40f * scale;
            float bw = 120f * scale;
            GUIContent tc = new GUIContent(title);
            float tw = titleStyle.CalcSize(tc).x + 8f * scale;
            float gap = 14f * scale;
            float total = tw + gap + bw;
            float x = (W - total) * 0.5f;
            float y = H - 8f * scale - bh;
            GUI.Label(new Rect(x, y, tw, bh), title, titleStyle);
            clicked = GUI.Button(new Rect(x + tw + gap, y, bw, bh), "进入", enterStyle);
        }
        GUI.color = oldColor;

        // 封面显示期间吞掉所有点击，避免点到后面的 HUD / 相机
        Event e = Event.current;
        if (clicked) Dismiss();
        if (e.type == EventType.MouseDown || e.type == EventType.MouseUp || e.type == EventType.ScrollWheel)
        {
            e.Use();
        }
    }
}
