using System;
using System.IO;
using UnityEngine;
using UnityEngine.UI;

// 1:1 复刻 Web 封面页与耳机提示卡（UGUI 高清圆角矢量风，自适应桌面横屏 & 手机竖屏，四态封面 + 耳机提示 + 拍照相册 + 分手后贴照片提示）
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

    Texture2D beforeLandscape, beforePortrait, afterLandscape, afterPortrait;
    bool afterFarewell;
    bool dismissed;
    Stage stage = Stage.Title;
    float fade = 1f;
    bool fading;
    bool enteredOnce;
    bool lastPortrait;

    Canvas canvas;
    CanvasScaler scaler;
    CanvasGroup rootGroup;

    GameObject titlePanel;
    RawImage coverRaw;
    AspectRatioFitter coverFitter;
    RectTransform landBar;
    RectTransform portBar;
    Text albumLandLabel;
    Text albumPortLabel;

    GameObject headphonePanel;
    GameObject postFarewellPanel;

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
        catch { }
        try
        {
            if (PlayerPrefs.HasKey(FarewellKey) && JsonDone(PlayerPrefs.GetString(FarewellKey, ""))) return true;
        }
        catch { }
        return false;
    }

    static bool JsonDone(string json)
    {
        if (string.IsNullOrEmpty(json)) return false;
        string s = json.Replace(" ", "").Replace("\n", "").Replace("\r", "").Replace("\t", "");
        return s.Contains("\"done\":true");
    }

    public bool IsCoverVisible => !dismissed;

    void Awake()
    {
        if (instance != null && instance != this) { Destroy(gameObject); return; }
        instance = this;
        UiSpriteFactory.EnsureEventSystem();

        afterFarewell = IsAfterFarewell();
        beforeLandscape = Resources.Load<Texture2D>(BeforeLandscapeRes);
        beforePortrait = Resources.Load<Texture2D>(BeforePortraitRes);
        afterLandscape = Resources.Load<Texture2D>(AfterLandscapeRes);
        afterPortrait = Resources.Load<Texture2D>(AfterPortraitRes);
        if (beforeLandscape == null || beforePortrait == null || afterLandscape == null || afterPortrait == null)
        {
            Debug.LogWarning("[CoverScreen] cover texture missing, skip cover");
            dismissed = true;
            return;
        }

        BuildUI();
        RefreshVisuals(force: true);
    }

    void BuildUI()
    {
        var canvasGo = new GameObject("CoverCanvas");
        canvasGo.transform.SetParent(transform, false);
        canvas = canvasGo.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder = 1000;

        scaler = canvasGo.AddComponent<CanvasScaler>();
        scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = new Vector2(1280f, 720f);
        scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
        scaler.matchWidthOrHeight = 0.5f;

        canvasGo.AddComponent<GraphicRaycaster>();
        rootGroup = canvasGo.AddComponent<CanvasGroup>();

        // ========== 1. 封面页 ==========
        var titleRt = UiSpriteFactory.CreateRect("TitlePanel", canvas.transform);
        UiSpriteFactory.StretchFill(titleRt);
        titlePanel = titleRt.gameObject;

        var bgFill = UiSpriteFactory.CreateImage("WarmBack", titleRt, null, UiSpriteFactory.Hex("#3b2a20"), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(bgFill.rectTransform);

        var imgRt = UiSpriteFactory.CreateRect("CoverPhoto", titleRt);
        UiSpriteFactory.StretchFill(imgRt);
        coverRaw = imgRt.gameObject.AddComponent<RawImage>();
        coverRaw.raycastTarget = false;
        coverFitter = imgRt.gameObject.AddComponent<AspectRatioFitter>();
        coverFitter.aspectMode = AspectRatioFitter.AspectMode.EnvelopeParent;

        var grad = UiSpriteFactory.CreateImage("BottomGrad", titleRt, UiSpriteFactory.BottomGradSprite, Color.white, false, Image.Type.Simple);
        grad.rectTransform.anchorMin = new Vector2(0f, 0f);
        grad.rectTransform.anchorMax = new Vector2(1f, 0.36f);
        grad.rectTransform.offsetMin = Vector2.zero;
        grad.rectTransform.offsetMax = Vector2.zero;

        // 1a. 横屏底部单行（与 00_cover_land.png 1:1 一致）
        landBar = UiSpriteFactory.CreateRect("LandBar", titleRt);
        landBar.anchorMin = new Vector2(0.5f, 0f);
        landBar.anchorMax = new Vector2(0.5f, 0f);
        landBar.pivot = new Vector2(0.5f, 0f);
        landBar.anchoredPosition = new Vector2(0f, 22f);
        landBar.sizeDelta = new Vector2(460f, 48f);
        var hlg = landBar.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = 16f;
        hlg.childAlignment = TextAnchor.MiddleCenter;
        hlg.childControlWidth = false;
        hlg.childControlHeight = false;

        var lTitle = UiSpriteFactory.CreateText("Title", landBar, "呼噜喵语馆", 28, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        lTitle.rectTransform.sizeDelta = new Vector2(162f, 44f);
        var sh = lTitle.gameObject.AddComponent<Shadow>();
        sh.effectColor = new Color(0.10f, 0.05f, 0.02f, 0.85f);
        sh.effectDistance = new Vector2(0f, -2f);

        UiSpriteFactory.CreatePillButton("BtnEnter", landBar, "进入", 16, UiSpriteFactory.Hex("#df8752"), Color.white, OnEnterClicked, out var enterBg, out _);
        enterBg.rectTransform.sizeDelta = new Vector2(118f, 42f);

        UiSpriteFactory.CreateEmojiPillButton("BtnAlbum", landBar, "📷", 17f, "相册", 15, new Color(0.96f, 0.93f, 0.89f, 0.88f), UiSpriteFactory.Hex("#3c2b22"), OnAlbumClicked, out var albumBg, out _, out albumLandLabel);
        albumBg.rectTransform.sizeDelta = new Vector2(124f, 42f);

        // 1b. 竖屏底部叠放布局（与 00_cover_port.png 1:1 一致）
        portBar = UiSpriteFactory.CreateRect("PortBar", titleRt);
        portBar.anchorMin = new Vector2(0.5f, 0f);
        portBar.anchorMax = new Vector2(0.5f, 0f);
        portBar.pivot = new Vector2(0.5f, 0f);
        portBar.anchoredPosition = new Vector2(0f, 34f);
        portBar.sizeDelta = new Vector2(320f, 190f);
        var vlg = portBar.gameObject.AddComponent<VerticalLayoutGroup>();
        vlg.spacing = 10f;
        vlg.childAlignment = TextAnchor.LowerCenter;
        vlg.childControlWidth = false;
        vlg.childControlHeight = false;

        var pTitle = UiSpriteFactory.CreateText("Title", portBar, "呼噜喵语馆", 30, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        pTitle.rectTransform.sizeDelta = new Vector2(300f, 42f);
        var sh2 = pTitle.gameObject.AddComponent<Shadow>();
        sh2.effectColor = new Color(0.10f, 0.05f, 0.02f, 0.85f);
        sh2.effectDistance = new Vector2(0f, -2f);

        var pSub = UiSpriteFactory.CreateText("Sub", portBar, "温暖的小屋与猫咪，一直在这里等你", 13, new Color(1f, 0.97f, 0.93f, 0.94f), TextAnchor.MiddleCenter);
        pSub.rectTransform.sizeDelta = new Vector2(300f, 22f);

        UiSpriteFactory.CreatePillButton("BtnEnterPort", portBar, "进入", 16, UiSpriteFactory.Hex("#df8752"), Color.white, OnEnterClicked, out var peBg, out _);
        peBg.rectTransform.sizeDelta = new Vector2(204f, 44f);

        UiSpriteFactory.CreateEmojiPillButton("BtnAlbumPort", portBar, "📷", 16f, "相册", 14, new Color(0.96f, 0.93f, 0.89f, 0.88f), UiSpriteFactory.Hex("#3c2b22"), OnAlbumClicked, out var paBg, out _, out albumPortLabel);
        paBg.rectTransform.sizeDelta = new Vector2(204f, 40f);

        // ========== 2. 戴上耳机提示（与 00b_headphone_tip.png 1:1 一致：奶白底 #fdfaf6 + 柔光卡片 + 耳机圆徽章） ==========
        var hpRt = UiSpriteFactory.CreateRect("HeadphonePanel", canvas.transform);
        UiSpriteFactory.StretchFill(hpRt);
        headphonePanel = hpRt.gameObject;

        var hpBg = UiSpriteFactory.CreateImage("IvoryBackdrop", hpRt, null, UiSpriteFactory.Hex("#fdfaf6"), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(hpBg.rectTransform);

        var hpShadow = UiSpriteFactory.CreateImage("CardShadow", hpRt, UiSpriteFactory.CardSprite, new Color(0.60f, 0.46f, 0.34f, 0.12f), false);
        hpShadow.rectTransform.sizeDelta = new Vector2(348f, 280f);
        hpShadow.rectTransform.anchoredPosition = new Vector2(0f, -6f);

        var hpCardBorder = UiSpriteFactory.CreateImage("CardBorder", hpRt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#efe0cf"), true);
        hpCardBorder.rectTransform.sizeDelta = new Vector2(336f, 268f);

        var hpCard = UiSpriteFactory.CreateImage("CardInner", hpCardBorder.transform, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#fffdf9"), true);
        UiSpriteFactory.StretchFill(hpCard.rectTransform, 1.5f, 1.5f, 1.5f, 1.5f);

        var circleBadge = UiSpriteFactory.CreateImage("HpCircle", hpCard.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#f5e3d3"), false, Image.Type.Simple);
        circleBadge.rectTransform.anchorMin = new Vector2(0.5f, 1f);
        circleBadge.rectTransform.anchorMax = new Vector2(0.5f, 1f);
        circleBadge.rectTransform.pivot = new Vector2(0.5f, 1f);
        circleBadge.rectTransform.anchoredPosition = new Vector2(0f, -28f);
        circleBadge.rectTransform.sizeDelta = new Vector2(62f, 62f);

        var hpIcon = UiSpriteFactory.CreateImage("HpIcon", circleBadge.transform, UiSpriteFactory.HeadphoneIconSprite, Color.white, false, Image.Type.Simple);
        hpIcon.rectTransform.sizeDelta = new Vector2(44f, 44f);

        var hpTitle = UiSpriteFactory.CreateText("HpTitle", hpCard.transform, "戴上耳机体验更佳", 18, UiSpriteFactory.Hex("#3a281e"), TextAnchor.MiddleCenter, FontStyle.Bold);
        hpTitle.rectTransform.anchorMin = new Vector2(0f, 1f);
        hpTitle.rectTransform.anchorMax = new Vector2(1f, 1f);
        hpTitle.rectTransform.pivot = new Vector2(0.5f, 1f);
        hpTitle.rectTransform.anchoredPosition = new Vector2(0f, -104f);
        hpTitle.rectTransform.sizeDelta = new Vector2(-32f, 28f);

        var hpSub = UiSpriteFactory.CreateText("HpSub", hpCard.transform, "静谧轻音乐与猫咪呼噜声\n佩戴耳机可获得更好的沉浸体验", 13, UiSpriteFactory.Hex("#8a7468"), TextAnchor.MiddleCenter);
        hpSub.lineSpacing = 1.25f;
        hpSub.rectTransform.anchorMin = new Vector2(0f, 1f);
        hpSub.rectTransform.anchorMax = new Vector2(1f, 1f);
        hpSub.rectTransform.pivot = new Vector2(0.5f, 1f);
        hpSub.rectTransform.anchoredPosition = new Vector2(0f, -138f);
        hpSub.rectTransform.sizeDelta = new Vector2(-40f, 44f);

        UiSpriteFactory.CreatePillButton("BtnHpOk", hpCard.transform, "好的，进入", 15, UiSpriteFactory.Hex("#df8752"), Color.white, () =>
        {
            enteredOnce = true;
            BeginFadeDismiss();
        }, out var hpBtnBg, out _);
        hpBtnBg.rectTransform.anchorMin = new Vector2(0.5f, 0f);
        hpBtnBg.rectTransform.anchorMax = new Vector2(0.5f, 0f);
        hpBtnBg.rectTransform.pivot = new Vector2(0.5f, 0f);
        hpBtnBg.rectTransform.anchoredPosition = new Vector2(0f, 22f);
        hpBtnBg.rectTransform.sizeDelta = new Vector2(284f, 44f);

        // ========== 3. 分手回标题贴照片询问弹窗 ==========
        var pfRt = UiSpriteFactory.CreateRect("PostFarewellPanel", canvas.transform);
        UiSpriteFactory.StretchFill(pfRt);
        postFarewellPanel = pfRt.gameObject;

        var pfScrim = UiSpriteFactory.CreateImage("Scrim", pfRt, null, new Color(0.08f, 0.06f, 0.05f, 0.62f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(pfScrim.rectTransform);

        var pfCard = UiSpriteFactory.CreateImage("Card", pfRt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#fffdf9"), true);
        pfCard.rectTransform.sizeDelta = new Vector2(348f, 214f);

        var pfTitle = UiSpriteFactory.CreateText("Title", pfCard.transform, "新的空白照片墙", 18, UiSpriteFactory.Hex("#3a281e"), TextAnchor.MiddleCenter, FontStyle.Bold);
        pfTitle.rectTransform.anchoredPosition = new Vector2(0f, 56f);
        pfTitle.rectTransform.sizeDelta = new Vector2(300f, 30f);

        var pfBody = UiSpriteFactory.CreateText("Body", pfCard.transform, "要把拍照相册里的照片贴到墙上吗？", 14, UiSpriteFactory.Hex("#7c6558"), TextAnchor.MiddleCenter);
        pfBody.rectTransform.anchoredPosition = new Vector2(0f, 12f);
        pfBody.rectTransform.sizeDelta = new Vector2(300f, 42f);

        UiSpriteFactory.CreatePillButton("BtnApply", pfCard.transform, "贴到墙上", 15, UiSpriteFactory.Hex("#df8752"), Color.white, () =>
        {
            if (SnapshotAlbum.Instance != null) SnapshotAlbum.Instance.ApplyToWallAlbum();
            if (PhotoWallSystem.Instance != null) PhotoWallSystem.Instance.RefreshCards();
            stage = Stage.Title;
            RefreshVisuals(force: true);
        }, out var appBg, out _);
        appBg.rectTransform.anchoredPosition = new Vector2(-74f, -54f);
        appBg.rectTransform.sizeDelta = new Vector2(132f, 42f);

        UiSpriteFactory.CreatePillButton("BtnSkip", pfCard.transform, "先不用", 14, UiSpriteFactory.Hex("#ede5dc"), UiSpriteFactory.Hex("#5a473c"), () =>
        {
            stage = Stage.Title;
            RefreshVisuals(force: true);
        }, out var skipBg, out _);
        skipBg.rectTransform.anchoredPosition = new Vector2(74f, -54f);
        skipBg.rectTransform.sizeDelta = new Vector2(132f, 42f);
    }

    void OnEnterClicked()
    {
        if (!enteredOnce)
        {
            stage = Stage.HeadphoneTip;
            RefreshVisuals(force: true);
        }
        else
        {
            BeginFadeDismiss();
        }
    }

    void OnAlbumClicked()
    {
        enteredOnce = true;
        BeginFadeDismiss();
        if (PurrMewHud.Instance != null) PurrMewHud.Instance.OpenAlbumDirectly();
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
        RefreshVisuals(force: true);
    }

    public void QaAdvanceToHeadphoneTip()
    {
        dismissed = false;
        fading = false;
        fade = 1f;
        stage = Stage.HeadphoneTip;
        RefreshVisuals(force: true);
    }

    public void QaDismissInstant()
    {
        dismissed = true;
        fading = false;
        fade = 0f;
        enteredOnce = true;
        if (canvas != null) canvas.gameObject.SetActive(false);
        if (GameManager.Instance != null) GameManager.Instance.OnCoverEnteredGame();
    }

    void BeginFadeDismiss()
    {
        if (!fading) fading = true;
    }

    void Update()
    {
        if (canvas == null) return;
        if (dismissed)
        {
            if (canvas.gameObject.activeSelf) canvas.gameObject.SetActive(false);
            return;
        }

        if (fading)
        {
            fade -= Time.unscaledDeltaTime / 0.42f;
            if (fade <= 0f)
            {
                fade = 0f;
                dismissed = true;
                fading = false;
                canvas.gameObject.SetActive(false);
                if (GameManager.Instance != null) GameManager.Instance.OnCoverEnteredGame();
                return;
            }
        }
        if (rootGroup != null) rootGroup.alpha = Mathf.Clamp01(fade);

        bool portrait = Screen.height >= Screen.width;
        if (portrait != lastPortrait) RefreshVisuals(force: true);
    }

    void RefreshVisuals(bool force)
    {
        if (canvas == null) return;
        canvas.gameObject.SetActive(!dismissed);
        if (dismissed) return;

        bool portrait = Screen.height >= Screen.width;
        lastPortrait = portrait;
        scaler.referenceResolution = portrait ? new Vector2(390f, 844f) : new Vector2(1280f, 720f);
        scaler.matchWidthOrHeight = portrait ? 0f : 0.5f;

        Texture2D tex = portrait
            ? (afterFarewell ? afterPortrait : beforePortrait)
            : (afterFarewell ? afterLandscape : beforeLandscape);
        if (tex != null && coverRaw != null)
        {
            coverRaw.texture = tex;
            coverFitter.aspectRatio = tex.width / (float)Mathf.Max(1, tex.height);
        }

        int snaps = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.Count : 0;
        if (albumLandLabel != null) albumLandLabel.text = snaps > 0 ? $"相册 ({snaps})" : "相册";
        if (albumPortLabel != null) albumPortLabel.text = snaps > 0 ? $"拍照相册 ({snaps})" : "相册";

        if (landBar != null) landBar.gameObject.SetActive(!portrait);
        if (portBar != null) portBar.gameObject.SetActive(portrait);

        if (titlePanel != null) titlePanel.SetActive(stage == Stage.Title || stage == Stage.PostFarewellAsk);
        if (headphonePanel != null) headphonePanel.SetActive(stage == Stage.HeadphoneTip);
        if (postFarewellPanel != null) postFarewellPanel.SetActive(stage == Stage.PostFarewellAsk);
        if (rootGroup != null) rootGroup.alpha = Mathf.Clamp01(fade);
    }
}
