using System;
using System.IO;
using UnityEngine;

// v10.9.9+ 完整四态封面 + 戴上耳机提示 + 拍照相册入口 + 分手回标题贴照片提示
public class CoverScreen : MonoBehaviour
{
    public const string FarewellKey = "purr_mew_farewell_v1";
    const string BeforeLandscapeRes = "Covers/cover_before_mashu_landscape";
    const string BeforePortraitRes = "Covers/cover_before_mashu_portrait";
    const string AfterLandscapeRes = "Covers/cover_after_no_mashu_landscape";
    const string AfterPortraitRes = "Covers/cover_after_no_mashu_portrait";

    public static CoverScreen Instance => instance;
    static CoverScreen instance;

    enum Stage { Title, HeadphoneTip, PostFarewellAsk }

    Texture2D beforeLandscape;
    Texture2D beforePortrait;
    Texture2D afterLandscape;
    Texture2D afterPortrait;
    bool afterFarewell;
    bool dismissed;
    Stage stage = Stage.Title;
    float fade = 1f;
    bool fading;
    bool enteredOnce;

    Font cjkFont;
    GUIStyle titleStyle;
    GUIStyle subStyle;
    GUIStyle enterStyle;
    GUIStyle secStyle;
    GUIStyle tipBoxStyle;
    GUIStyle tipTitleStyle;
    GUIStyle tipBodyStyle;
    Texture2D btnTex;
    Texture2D btnTexDown;
    Texture2D secBtnTex;
    Texture2D tipCardTex;
    int styleKey = -1;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Bootstrap()
    {
        if (instance != null) return;
        var go = new GameObject("CoverScreen_v1099");
        DontDestroyOnLoad(go);
        instance = go.AddComponent<CoverScreen>();
    }

    public static bool IsAfterFarewell()
    {
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsDone) return true;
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
        if (instance != null && instance != this) { Destroy(gameObject); return; }
        instance = this;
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
            cjkFont = Font.CreateDynamicFontFromOSFont(new[] { "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", "微软雅黑", "SimHei", "Droid Sans Fallback", "Arial" }, 32);
        }
        catch (Exception) { cjkFont = null; }
    }

    public void ShowAfterFarewell()
    {
        afterFarewell = true;
        dismissed = false;
        fading = false;
        fade = 1f;
        stage = (SnapshotAlbum.Instance != null && SnapshotAlbum.Instance.Count > 0)
            ? Stage.PostFarewellAsk
            : Stage.Title;
    }

    void Update()
    {
        if (fading)
        {
            fade -= Time.unscaledDeltaTime / 0.45f;
            if (fade <= 0f)
            {
                fade = 0f;
                dismissed = true;
                fading = false;
                if (GameManager.Instance != null) GameManager.Instance.OnCoverEnteredGame();
            }
        }
    }

    public bool IsCoverVisible => !dismissed;

    void BeginFadeDismiss()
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
        if (secBtnTex == null) secBtnTex = Solid(new Color(0.24f, 0.19f, 0.16f, 0.84f));
        if (tipCardTex == null) tipCardTex = Solid(new Color(0.14f, 0.11f, 0.10f, 0.94f));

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

        secStyle = new GUIStyle(enterStyle);
        secStyle.fontSize = Mathf.RoundToInt(14f * scale);
        secStyle.fontStyle = FontStyle.Normal;
        secStyle.normal.background = secBtnTex;
        secStyle.hover.background = secBtnTex;
        secStyle.active.background = btnTexDown;

        tipBoxStyle = new GUIStyle(GUI.skin.box);
        tipBoxStyle.normal.background = tipCardTex;

        tipTitleStyle = new GUIStyle(titleStyle);
        tipTitleStyle.fontSize = Mathf.RoundToInt(20f * scale);

        tipBodyStyle = new GUIStyle(subStyle);
        tipBodyStyle.wordWrap = true;
        tipBodyStyle.fontSize = Mathf.RoundToInt(14f * scale);
    }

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
        DrawTex(full, cover, ScaleMode.ScaleAndCrop, new Color(1f, 1f, 1f, alpha));

        int bands = 24;
        float gradH = H * (portrait ? 0.48f : 0.36f);
        for (int i = 0; i < bands; i++)
        {
            float t = (i + 0.5f) / bands;
            float a = 0.70f * t * t * alpha;
            float y0 = H - gradH + gradH * i / bands;
            DrawTex(new Rect(0, y0, W, gradH / bands + 1f), Texture2D.whiteTexture, ScaleMode.StretchToFill, new Color(0.12f, 0.07f, 0.04f, a));
        }

        Color oldColor = GUI.color;
        GUI.color = new Color(1f, 1f, 1f, alpha);

        if (stage == Stage.HeadphoneTip)
        {
            DrawTex(full, Texture2D.whiteTexture, ScaleMode.StretchToFill, new Color(0.05f, 0.04f, 0.04f, 0.62f * alpha));
            float cw = Mathf.Min(340f * scale, W * 0.86f);
            float ch = 220f * scale;
            Rect card = new Rect((W - cw) * 0.5f, (H - ch) * 0.5f, cw, ch);
            GUI.Box(card, GUIContent.none, tipBoxStyle);
            GUI.Label(new Rect(card.x + 16f * scale, card.y + 24f * scale, card.width - 32f * scale, 34f * scale), "🎧 戴上耳机体验更佳", tipTitleStyle);
            GUI.Label(new Rect(card.x + 20f * scale, card.y + 66f * scale, card.width - 40f * scale, 64f * scale),
                "静谧轻音乐与猫咪呼噜声\n佩戴耳机可获得更好的沉浸体验", tipBodyStyle);
            float bw = 170f * scale, bh = 44f * scale;
            if (GUI.Button(new Rect(card.x + (card.width - bw) * 0.5f, card.yMax - bh - 22f * scale, bw, bh), "好的，进入", enterStyle))
            {
                enteredOnce = true;
                BeginFadeDismiss();
            }
        }
        else if (stage == Stage.PostFarewellAsk)
        {
            DrawTex(full, Texture2D.whiteTexture, ScaleMode.StretchToFill, new Color(0.05f, 0.04f, 0.04f, 0.58f * alpha));
            float cw = Mathf.Min(356f * scale, W * 0.88f);
            float ch = 220f * scale;
            Rect card = new Rect((W - cw) * 0.5f, (H - ch) * 0.5f, cw, ch);
            GUI.Box(card, GUIContent.none, tipBoxStyle);
            GUI.Label(new Rect(card.x + 16f * scale, card.y + 24f * scale, card.width - 32f * scale, 34f * scale), "新的空白照片墙", tipTitleStyle);
            GUI.Label(new Rect(card.x + 20f * scale, card.y + 64f * scale, card.width - 40f * scale, 58f * scale),
                "要把拍照相册里的照片贴到墙上吗？", tipBodyStyle);
            float bw = (card.width - 46f * scale) * 0.5f, bh = 44f * scale;
            float by = card.yMax - bh - 22f * scale;
            if (GUI.Button(new Rect(card.x + 18f * scale, by, bw, bh), "贴到墙上", enterStyle))
            {
                if (SnapshotAlbum.Instance != null) SnapshotAlbum.Instance.ApplyToWallAlbum();
                if (PhotoWallSystem.Instance != null) PhotoWallSystem.Instance.RefreshCards();
                stage = Stage.Title;
            }
            if (GUI.Button(new Rect(card.x + 28f * scale + bw, by, bw, bh), "先不用", secStyle))
            {
                stage = Stage.Title;
            }
        }
        else
        {
            string title = "呼噜喵语馆";
            string sub = "温暖的小屋与猫咪，一直在这里等你";
            bool enterClicked = false;
            bool albumClicked = false;

            if (portrait)
            {
                float bw = Mathf.Min(196f * scale, W * 0.6f);
                float bh = 48f * scale;
                float abh = 40f * scale;
                float bottom = H - 22f * scale;
                Rect albumR = new Rect((W - bw) * 0.5f, bottom - abh, bw, abh);
                Rect enterR = new Rect((W - bw) * 0.5f, albumR.y - 10f * scale - bh, bw, bh);
                float subH = 22f * scale;
                Rect subR = new Rect(0, enterR.y - 14f * scale - subH, W, subH);
                float titleH = 42f * scale;
                Rect titleR = new Rect(0, subR.y - 10f * scale - titleH, W, titleH);
                GUI.Label(titleR, title, titleStyle);
                GUI.Label(subR, sub, subStyle);
                enterClicked = GUI.Button(enterR, "进入", enterStyle);
                int snaps = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.Count : 0;
                albumClicked = GUI.Button(albumR, snaps > 0 ? $"📷 拍照相册 ({snaps})" : "📷 相册", secStyle);
            }
            else
            {
                float bh = 40f * scale;
                float bw = 112f * scale;
                float abw = 118f * scale;
                GUIContent tc = new GUIContent(title);
                float tw = titleStyle.CalcSize(tc).x + 8f * scale;
                float gap = 12f * scale;
                float total = tw + gap + bw + gap + abw;
                float x = (W - total) * 0.5f;
                float y = H - 14f * scale - bh;
                GUI.Label(new Rect(x, y, tw, bh), title, titleStyle);
                enterClicked = GUI.Button(new Rect(x + tw + gap, y, bw, bh), "进入", enterStyle);
                albumClicked = GUI.Button(new Rect(x + tw + gap + bw + gap, y, abw, bh), "📷 相册", secStyle);
            }

            if (enterClicked)
            {
                if (!enteredOnce) stage = Stage.HeadphoneTip;
                else BeginFadeDismiss();
            }
            if (albumClicked)
            {
                enteredOnce = true;
                BeginFadeDismiss();
                if (PurrMewHud.Instance != null) PurrMewHud.Instance.OpenAlbumDirectly();
            }
        }

        GUI.color = oldColor;

        Event e = Event.current;
        if (e.type == EventType.MouseDown || e.type == EventType.MouseUp || e.type == EventType.ScrollWheel)
        {
            e.Use();
        }
    }
}
