using System;
using System.IO;
using UnityEngine;
using UnityEngine.UI;

// 1:1 复刻 Web 封面页与耳机提示卡（UGUI 高清圆角矢量风，自适应桌面横屏 & 手机竖屏，四态封面 + 耳机提示 + 拍照相册 + 分手后贴照片提示）
public class CoverScreen : MonoBehaviour
{
    public const string FarewellKey = "purr_mew_farewell_v1";
    // 对外分支：统一使用新猫咖插画（分手前后同一张，横屏用同一张裁切）
    const string BeforeLandscapeRes = "Covers/cover_new_landscape";
    const string BeforePortraitRes = "Covers/cover_new_portrait";
    const string AfterLandscapeRes = "Covers/cover_new_landscape";
    const string AfterPortraitRes = "Covers/cover_new_portrait";
    const string AppLogoRes = "UI/app_logo";

    public static CoverScreen Instance => instance;
    static CoverScreen instance;

    enum Stage { BootSplash, Title, HeadphoneTip, PostFarewellAsk }

    Texture2D beforeLandscape, beforePortrait, afterLandscape, afterPortrait, appLogoTex;
    bool afterFarewell;
    bool dismissed;
    Stage stage = Stage.BootSplash;
    float fade = 1f;
    bool fading;
    bool enteredOnce;
    bool lastPortrait;
    float bootElapsed;
    float bootProgress;

    Canvas canvas;
    CanvasScaler scaler;
    CanvasGroup rootGroup;

    GameObject bootSplashPanel;
    CanvasGroup bootSplashCg;
    RectTransform bootLogoRt;
    Image bootBarFill;
    Text bootPctTxt;
    Text bootSubTxt;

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
        appLogoTex = Resources.Load<Texture2D>(AppLogoRes);
        if (beforeLandscape == null || beforePortrait == null || afterLandscape == null || afterPortrait == null)
        {
            Debug.LogWarning("[CoverScreen] cover texture missing, skip cover");
            dismissed = true;
            return;
        }

        stage = Stage.BootSplash;
        bootElapsed = 0f;
        bootProgress = 0f;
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

        // 1a. 横屏底部单行（新圆徽 Logo + 呼噜喵语馆 + 进入 + 相册）
        landBar = UiSpriteFactory.CreateRect("LandBar", titleRt);
        landBar.anchorMin = new Vector2(0.5f, 0f);
        landBar.anchorMax = new Vector2(0.5f, 0f);
        landBar.pivot = new Vector2(0.5f, 0f);
        landBar.anchoredPosition = new Vector2(0f, 22f);
        landBar.sizeDelta = new Vector2(520f, 52f);
        var hlg = landBar.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = 14f;
        hlg.childAlignment = TextAnchor.MiddleCenter;
        hlg.childControlWidth = false;
        hlg.childControlHeight = false;

        if (appLogoTex != null)
        {
            var lLogoRt = UiSpriteFactory.CreateRect("TitleLogoLand", landBar);
            lLogoRt.sizeDelta = new Vector2(46f, 46f);
            var lLogoRaw = lLogoRt.gameObject.AddComponent<RawImage>();
            lLogoRaw.texture = appLogoTex;
            lLogoRaw.raycastTarget = false;
        }

        var lTitle = UiSpriteFactory.CreateText("Title", landBar, "呼噜喵语馆", 28, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        lTitle.rectTransform.sizeDelta = new Vector2(158f, 44f);
        var sh = lTitle.gameObject.AddComponent<Shadow>();
        sh.effectColor = new Color(0.10f, 0.05f, 0.02f, 0.85f);
        sh.effectDistance = new Vector2(0f, -2f);

        UiSpriteFactory.CreatePillButton("BtnEnter", landBar, "进入", 16, UiSpriteFactory.Hex("#df8752"), Color.white, OnEnterClicked, out var enterBg, out _);
        enterBg.rectTransform.sizeDelta = new Vector2(118f, 42f);

        UiSpriteFactory.CreateEmojiPillButton("BtnAlbum", landBar, "📷", 17f, "相册", 15, new Color(0.96f, 0.93f, 0.89f, 0.88f), UiSpriteFactory.Hex("#3c2b22"), OnAlbumClicked, out var albumBg, out _, out albumLandLabel);
        albumBg.rectTransform.sizeDelta = new Vector2(124f, 42f);

        // 1b. 竖屏底部叠放布局（新圆徽 Logo + 呼噜喵语馆 + 副标题 + 进入 + 相册）
        portBar = UiSpriteFactory.CreateRect("PortBar", titleRt);
        portBar.anchorMin = new Vector2(0.5f, 0f);
        portBar.anchorMax = new Vector2(0.5f, 0f);
        portBar.pivot = new Vector2(0.5f, 0f);
        portBar.anchoredPosition = new Vector2(0f, 34f);
        portBar.sizeDelta = new Vector2(320f, 268f);
        var vlg = portBar.gameObject.AddComponent<VerticalLayoutGroup>();
        vlg.spacing = 10f;
        vlg.childAlignment = TextAnchor.LowerCenter;
        vlg.childControlWidth = false;
        vlg.childControlHeight = false;

        if (appLogoTex != null)
        {
            var pLogoRt = UiSpriteFactory.CreateRect("TitleLogoPort", portBar);
            pLogoRt.sizeDelta = new Vector2(68f, 68f);
            var pLogoRaw = pLogoRt.gameObject.AddComponent<RawImage>();
            pLogoRaw.texture = appLogoTex;
            pLogoRaw.raycastTarget = false;
        }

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

        // ========== 4. 品牌启动加载页（自定义 Logo + 中文名 + 圆角渐变进度条） ==========
        var bootRt = UiSpriteFactory.CreateRect("BootSplashPanel", canvas.transform);
        UiSpriteFactory.StretchFill(bootRt);
        bootSplashPanel = bootRt.gameObject;
        bootSplashCg = bootRt.gameObject.AddComponent<CanvasGroup>();

        var bootBg = UiSpriteFactory.CreateImage("CreamBg", bootRt, null, UiSpriteFactory.Hex("#f3dec4"), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(bootBg.rectTransform);

        var bootStack = UiSpriteFactory.CreateRect("BootStack", bootRt);
        bootStack.anchorMin = new Vector2(0.5f, 0.5f);
        bootStack.anchorMax = new Vector2(0.5f, 0.5f);
        bootStack.pivot = new Vector2(0.5f, 0.5f);
        bootStack.sizeDelta = new Vector2(340f, 340f);
        var bVlg = bootStack.gameObject.AddComponent<VerticalLayoutGroup>();
        bVlg.spacing = 14f;
        bVlg.childAlignment = TextAnchor.MiddleCenter;
        bVlg.childControlWidth = false;
        bVlg.childControlHeight = false;

        bootLogoRt = UiSpriteFactory.CreateRect("BootLogo", bootStack);
        bootLogoRt.sizeDelta = new Vector2(176f, 176f);
        var bootLogoRaw = bootLogoRt.gameObject.AddComponent<RawImage>();
        bootLogoRaw.texture = appLogoTex;
        bootLogoRaw.raycastTarget = false;

        var bTitle = UiSpriteFactory.CreateText("BootTitle", bootStack, "呼噜喵语馆", 30, UiSpriteFactory.Hex("#4a2d1a"), TextAnchor.MiddleCenter, FontStyle.Bold);
        bTitle.rectTransform.sizeDelta = new Vector2(300f, 42f);

        bootSubTxt = UiSpriteFactory.CreateText("BootSub", bootStack, "正在布置温暖的小屋与小猫…", 13, UiSpriteFactory.Hex("#826149"), TextAnchor.MiddleCenter);
        bootSubTxt.rectTransform.sizeDelta = new Vector2(300f, 22f);

        var gradBarSp = UiSpriteFactory.GetGradientBarSprite(UiSpriteFactory.Hex("#f2aa5a"), UiSpriteFactory.Hex("#dc743c"));
        bootBarFill = UiSpriteFactory.CreateMaskedBar("BootProgress", bootStack, new Color(0.45f, 0.28f, 0.16f, 0.16f), gradBarSp, Color.white, out var bootTrack);
        bootTrack.rectTransform.sizeDelta = new Vector2(248f, 10f);
        bootBarFill.rectTransform.anchorMax = new Vector2(0f, 1f);

        bootPctTxt = UiSpriteFactory.CreateText("BootPct", bootStack, "0%", 12, UiSpriteFactory.Hex("#8a6448"), TextAnchor.MiddleCenter, FontStyle.Bold);
        bootPctTxt.rectTransform.sizeDelta = new Vector2(120f, 20f);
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
        enteredOnce = false; // 分手回主页后再点进入会平滑过渡耳机提示并自动恢复音乐与进房提示！
        dismissed = false;
        fading = false;
        fade = 1f;
        stage = (SnapshotAlbum.Instance != null && SnapshotAlbum.Instance.Count > 0)
            ? Stage.PostFarewellAsk
            : Stage.Title;
        RefreshVisuals(force: true);
    }

    // 游戏内点击「🏠 主页」按钮返回标题封面（进入页面）
    public void ShowTitleManual()
    {
        afterFarewell = IsAfterFarewell();
        dismissed = false;
        fading = false;
        fade = 1f;
        stage = Stage.Title;
        RefreshVisuals(force: true);
    }

    public void QaShowBootSplash(float progress01 = 0.68f)
    {
        dismissed = false;
        fading = false;
        fade = 1f;
        stage = Stage.BootSplash;
        bootProgress = Mathf.Clamp01(progress01);
        bootElapsed = 0.5f;
        if (bootSplashCg != null) bootSplashCg.alpha = 1f;
        if (bootBarFill != null) bootBarFill.rectTransform.anchorMax = new Vector2(bootProgress, 1f);
        if (bootPctTxt != null) bootPctTxt.text = Mathf.RoundToInt(bootProgress * 100f) + "%";
        RefreshVisuals(force: true);
    }

    public void QaShowTitleCover(bool forceAfterFarewell = false)
    {
        afterFarewell = forceAfterFarewell || IsAfterFarewell();
        dismissed = false;
        fading = false;
        fade = 1f;
        stage = Stage.Title;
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

        if (stage == Stage.BootSplash)
        {
            float dt = Mathf.Min(Time.unscaledDeltaTime, 0.08f);
            bootElapsed += dt;
            bool sceneReady = RoomManager.Instance != null && RoomManager.Instance.ActiveRoomGo != null;
            float targetP = sceneReady ? Mathf.Clamp01(bootElapsed / 1.15f) : Mathf.Min(0.82f, bootElapsed / 1.4f);
            bootProgress = Mathf.MoveTowards(bootProgress, targetP, dt * 1.15f);
            if (bootBarFill != null) bootBarFill.rectTransform.anchorMax = new Vector2(bootProgress, 1f);
            if (bootPctTxt != null) bootPctTxt.text = Mathf.RoundToInt(bootProgress * 100f) + "%";
            if (bootLogoRt != null)
            {
                float sc = 0.96f + 0.04f * Mathf.Sin(bootElapsed * 2.8f);
                bootLogoRt.localScale = Vector3.one * sc;
            }
            if (bootSubTxt != null)
            {
                bootSubTxt.text = bootProgress < 0.45f ? "正在布置温暖的小屋…" : (bootProgress < 0.90f ? "正在唤醒睡懒觉的小猫们…" : "准备就绪，欢迎回来～");
            }
            if (bootProgress >= 0.999f && bootElapsed >= 1.35f)
            {
                if (bootSplashCg != null)
                {
                    bootSplashCg.alpha = Mathf.MoveTowards(bootSplashCg.alpha, 0f, dt * 3.2f);
                    if (bootSplashCg.alpha <= 0.01f)
                    {
                        stage = Stage.Title;
                        RefreshVisuals(force: true);
                    }
                }
                else
                {
                    stage = Stage.Title;
                    RefreshVisuals(force: true);
                }
            }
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

        if (titlePanel != null) titlePanel.SetActive(stage == Stage.BootSplash || stage == Stage.Title || stage == Stage.PostFarewellAsk);
        if (bootSplashPanel != null) bootSplashPanel.SetActive(stage == Stage.BootSplash);
        if (headphonePanel != null) headphonePanel.SetActive(stage == Stage.HeadphoneTip);
        if (postFarewellPanel != null) postFarewellPanel.SetActive(stage == Stage.PostFarewellAsk);
        if (rootGroup != null) rootGroup.alpha = Mathf.Clamp01(fade);
    }
}
