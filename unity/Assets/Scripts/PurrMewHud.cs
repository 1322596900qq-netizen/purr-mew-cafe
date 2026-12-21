using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

// 1:1 复刻 Web 呼噜喵语馆全套 UGUI（桌面横屏 1280x720 + 手机竖屏 390x844 自适应）：
// - 顶部三行：11 房间横向滚动胶囊 / 四猫+全览等宽切换条 / 右侧 6 枚功能按钮（换装、装修、绒毛、画质、碰撞、昼夜）
// - 左上角 Mood HUD 卡片（圆头像+MBTI+5色渐变条+可收起为「状态」按钮）+ 性格档案面板（含展开全部四猫）
// - 右下角悬浮音乐胶囊（播放/暂停、歌名/歌单进度、切歌、设置）+ 音量设置浮窗（总/音乐/猫叫 3 滑杆）
// - 底栏状态提示胶囊 + 严格 4 键互动条（倒猫粮 / 铲屎 / 摸头 / 拍照）
// - 右侧猫咪衣橱（32 套 2 列网格 + 四猫混搭试穿 + 全部脱下）
// - 底部奶油色装修抽屉（分类切换 + 23 件家具）+ 右侧竖向工具栏 + 3D 物体悬浮 ✓/↻/✕ 操作条
// - 两步互动提示条 + 绿色环形 0.65s 提猫进度圈 + 五指摸头卡通小手 + 猫猫头顶气泡 + 开场卡片 + 3D 碰撞体可视化
public class PurrMewHud : MonoBehaviour
{
    public static PurrMewHud Instance { get; private set; }

    public bool IsBlockingModalOpen =>
        (overlays != null && overlays.IsBlockingOverlayOpen) ||
        (roomIntroRoot != null && roomIntroRoot.activeSelf);

    public bool IsModalOpen => IsBlockingModalOpen || outfitOpen || personalityOpen || musicSettingsOpen ||
        (DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode);

    Canvas canvas;
    CanvasScaler scaler;
    RectTransform hudRoot;
    PurrMewOverlays overlays;

    bool lastPortrait;
    string selectedCatKey = "all"; // "all" or catKey
    string hudFocusCatKey = "mashu";
    bool colliderDebugOn;
    bool moodHudCollapsed;
    bool personalityOpen;
    bool personalityExpandedAll;
    bool outfitOpen;
    bool musicSettingsOpen;
    string decorCatFilter = "all";

    // Top bar refs
    GameObject normalHudRoot;
    readonly List<Image> roomBtnBgs = new List<Image>();
    readonly List<Text> roomBtnTxts = new List<Text>();
    readonly List<string> roomBtnIds = new List<string>();
    readonly List<Image> catTabBgs = new List<Image>();
    readonly List<Text> catTabTxts = new List<Text>();
    readonly List<string> catTabKeys = new List<string>();
    GameObject mashuTabGo;

    Image utilHomeBg, utilOutfitBg, utilDecorBg, utilQualityBg, utilColliderBg, utilDayNightBg;
    Image utilDayNightIcon;
    Text utilQualityTxt;
    Text outfitMixBtnTxt;
    RectTransform utilRowRt;

    // Mood HUD refs
    GameObject moodCardObj, moodReopenObj;
    RawImage moodAvatarRaw;
    Text moodNameTxt, moodMbtiTxt, moodTraitTxt;
    readonly Image[] moodBarIcons = new Image[5];
    readonly Image[] moodBarFills = new Image[5];
    readonly Text[] moodBarVals = new Text[5];

    // Personality panel refs
    GameObject personalityRoot;
    Text persHeaderTxt;
    RectTransform persBodyContent;
    Text persExpandBtnTxt;
    string lastPersRenderKey = "";

    // Outfit panel refs
    GameObject outfitRoot;
    Text outfitTargetBadgeTxt;
    readonly List<Image> outfitCardBgs = new List<Image>();
    readonly List<string> outfitCardIds = new List<string>();

    // Decor UI refs
    GameObject decorUiRoot;
    RectTransform decorDrawerRt;
    RectTransform decorItemContent;
    readonly List<Image> decorCatBgs = new List<Image>();
    readonly List<Text> decorCatTxts = new List<Text>();
    readonly List<string> decorCatIds = new List<string>();
    RectTransform decorWorldBar;

    // Music pill + settings refs
    RectTransform musicPillRt;
    RectTransform musicSettingsRt;
    Image musicPlayBtnBg, musicPlayIconImg, musicProgressFill;
    Text musicTitleTxt, musicSubTxt;
    GameObject musicSettingsRoot;
    Slider sliderMaster, sliderMusic, sliderCat;
    Text valMasterTxt, valMusicTxt, valCatTxt;
    bool syncingSliders;

    // Bottom status & 4-button dock
    GameObject bottomDockRoot;
    RectTransform statusPillRt;
    Text statusPillTxt;
    Image dockPourBg, dockScoopBg, dockPetBg, dockSnapBg;

    // Mode banner (Pet / Pour / Scoop / Follow)
    GameObject modeBannerObj;
    Text modeBannerTxt;

    // Hold ring, pet hand, bubbles, room intro, flash
    RectTransform holdRingRt;
    Image holdRingFill;
    RectTransform petHandRt;
    Image flashOverlay;
    float flashAlpha;
    GameObject roomIntroRoot;
    Text roomIntroTitleTxt, roomIntroSubTxt;

    readonly Dictionary<string, Texture2D> catAvatars = new Dictionary<string, Texture2D>();
    readonly List<RectTransform> bubbleSlots = new List<RectTransform>();
    readonly List<Image> bubbleIcons = new List<Image>();
    readonly List<Text> bubbleTexts = new List<Text>();

    GameObject colliderDebugRoot;
    string colliderDebugRoomId = "";
    int colliderDebugObsCount = -1;

    string toastText = "";
    float toastTimer;

    static readonly Color ColDarkBar = UiSpriteFactory.Hex("#241c2e", 0.88f);
    static readonly Color ColDarkCard = UiSpriteFactory.Hex("#20182a", 0.94f);
    static readonly Color ColDarkBtn = UiSpriteFactory.Hex("#362b44", 0.90f);
    static readonly Color ColCoralActive = UiSpriteFactory.Hex("#ff6662", 0.98f);
    static readonly Color ColAmberActive = UiSpriteFactory.Hex("#ee8d32", 0.98f);
    static readonly Color ColEmeraldOn = UiSpriteFactory.Hex("#149f77", 0.96f);

    static readonly Color[] BarLeftCols =
    {
        UiSpriteFactory.Hex("#f5c84c"),
        UiSpriteFactory.Hex("#4ad2ff"),
        UiSpriteFactory.Hex("#4da6ff"),
        UiSpriteFactory.Hex("#7b8dff"),
        UiSpriteFactory.Hex("#39d98a")
    };
    static readonly Color[] BarRightCols =
    {
        UiSpriteFactory.Hex("#ff965a"),
        UiSpriteFactory.Hex("#ff7a6b"),
        UiSpriteFactory.Hex("#ffb84d"),
        UiSpriteFactory.Hex("#ab6eff"),
        UiSpriteFactory.Hex("#ff77aa")
    };
    static readonly string[] BarLabels = { "心情", "馋度", "如厕", "困困", "想玩" };
    static readonly string[] BarEmojis = { "😊", "😋", "🚽", "😴", "🧶" };
    static readonly string[] RoomEmojis = { "🎅", "🎄", "🔥", "🛏️", "🌸", "💜", "🌌", "🛋️", "🧸", "🍳", "🍑", "🚉", "⛩️" };

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        UiSpriteFactory.EnsureEventSystem();
        CatOutfitSystem.Ensure();

        string[] keys = { "qiqi", "naiyou", "coco", "mashu" };
        for (int i = 0; i < keys.Length; i++)
        {
            var av = Resources.Load<Texture2D>("UI/avatar_" + keys[i]);
            if (av != null) catAvatars[keys[i]] = av;
        }

        BuildCanvasAndAllUI();
        UpdateResponsiveScale(force: true);
    }

    public static bool IsPointerOverHud(Vector2 screenPos)
    {
        return Instance != null && Instance.IsBlockingModalOpen;
    }

    public static void SelectAndPetCat(RiggedCatController cat)
    {
        if (cat == null) return;
        if (Instance != null) Instance.OnCatTappedNormal(cat);
    }

    public void SelectCatOnly(RiggedCatController cat)
    {
        if (cat == null) return;
        hudFocusCatKey = cat.catKey;
    }

    public void OnCatTappedNormal(RiggedCatController cat)
    {
        if (cat == null) return;
        hudFocusCatKey = cat.catKey;
        personalityOpen = true;
        outfitOpen = false;
        musicSettingsOpen = false;
        cat.ShowBubble("👀", 2.6f);
        CatAiCoordinator.Instance?.SetStatusMessage($"👀 你点了一下「{cat.displayName}」，它好奇地看了你一眼～（已弹出性格面板，点底栏「摸头」可伸手撸猫）");
        RebuildPersonalityBody();
    }

    public void OnPhotoWallNoteStripClicked()
    {
        overlays?.OpenNoteEditor(true, -1);
    }

    public void OpenAlbumDirectly()
    {
        overlays?.OpenSnapshotAlbum();
    }

    public void ShowToast(string msg, float sec = 2.8f)
    {
        toastText = msg ?? "";
        toastTimer = sec;
    }

    public void QaShowPanel(string name)
    {
        personalityOpen = false;
        outfitOpen = false;
        musicSettingsOpen = false;
        if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode)
            PhotoWallSystem.Instance.ExitPhotoWallMode();
        overlays?.CloseSnapshotAlbum();

        switch (name)
        {
            case "personality":
                personalityOpen = true;
                personalityExpandedAll = false;
                UpdatePersonalityPanelSize();
                RebuildPersonalityBody();
                break;
            case "personality_all":
                personalityOpen = true;
                personalityExpandedAll = true;
                UpdatePersonalityPanelSize();
                RebuildPersonalityBody();
                break;
            case "outfit":
                outfitOpen = true;
                RefreshOutfitCards();
                break;
            case "decor":
                if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = true;
                RebuildDecorItems();
                break;
            case "music":
                musicSettingsOpen = true;
                SyncMusicSliders();
                break;
            case "photowall":
                if (PhotoWallSystem.Instance != null) PhotoWallSystem.Instance.EnterPhotoWallMode(true);
                break;
        }
    }

    // =========================================================================
    // Canvas & UI Hierarchy Construction
    // =========================================================================
    void BuildCanvasAndAllUI()
    {
        var cGo = new GameObject("PurrMewHudCanvas");
        cGo.transform.SetParent(transform, false);
        canvas = cGo.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder = 100;

        scaler = cGo.AddComponent<CanvasScaler>();
        scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = new Vector2(1280f, 720f);
        scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
        scaler.matchWidthOrHeight = 0.5f;

        cGo.AddComponent<GraphicRaycaster>();

        hudRoot = UiSpriteFactory.CreateRect("HudRoot", canvas.transform);
        UiSpriteFactory.StretchFill(hudRoot);

        // 0. World-space overlays (below panels): Cat bubbles, Hold ring, Pet hand, Decor floating bar
        BuildCatBubbles(hudRoot);
        BuildHoldRing(hudRoot);
        BuildPetHand(hudRoot);

        // 1. Normal HUD root (hidden in Photo Wall / Farewell)
        var normRt = UiSpriteFactory.CreateRect("NormalHudRoot", hudRoot);
        UiSpriteFactory.StretchFill(normRt);
        normalHudRoot = normRt.gameObject;

        BuildTopBars(normRt);
        BuildMoodHud(normRt);
        BuildModeBanner(normRt);
        BuildBottomDock(normRt);
        BuildPersonalityPanel(normRt);
        BuildOutfitPanel(normRt);
        BuildDecorUI(normRt);

        // 2. Music Player Pill + Settings Popover (stays visible in Photo Wall too!)
        BuildMusicPlayer(hudRoot);

        // 3. Fullscreen overlays (Photo Wall HUD, Lightbox, Note Editor, Snapshots, Farewell)
        overlays = gameObject.AddComponent<PurrMewOverlays>();
        overlays.Init(hudRoot, msg => ShowToast(msg));

        // 4. Room Intro Veil (topmost in gameplay)
        BuildRoomIntro(hudRoot);

        // 5. Camera flash overlay
        flashOverlay = UiSpriteFactory.CreateImage("FlashOverlay", hudRoot, null, new Color(1f, 1f, 1f, 0f), false, Image.Type.Simple);
        UiSpriteFactory.StretchFill(flashOverlay.rectTransform);
    }

    // ---------- Top 3 Rows (11 Rooms, 5 Cat Tabs, 6 Right Utility Pills) ----------
    void BuildTopBars(Transform parent)
    {
        // Row 1: 11 房间横向滚动胶囊条
        var row1Bg = UiSpriteFactory.CreateImage("RoomStripBg", parent, UiSpriteFactory.PillSprite, ColDarkBar, true);
        row1Bg.rectTransform.anchorMin = new Vector2(0f, 1f);
        row1Bg.rectTransform.anchorMax = new Vector2(1f, 1f);
        row1Bg.rectTransform.pivot = new Vector2(0.5f, 1f);
        row1Bg.rectTransform.offsetMin = new Vector2(10f, -42f);
        row1Bg.rectTransform.offsetMax = new Vector2(-10f, -8f);

        var rScroll = UiSpriteFactory.CreateScrollView("RoomScroll", row1Bg.transform, true, false, out var rContent);
        UiSpriteFactory.StretchFill(rScroll.GetComponent<RectTransform>(), 6f, 2f, 6f, 2f);
        var rHlg = rContent.gameObject.AddComponent<HorizontalLayoutGroup>();
        rHlg.spacing = 6f;
        rHlg.padding = new RectOffset(2, 2, 2, 2);
        rHlg.childAlignment = TextAnchor.MiddleLeft;
        rHlg.childControlWidth = false;
        rHlg.childControlHeight = false;
        var rCsf = rContent.gameObject.AddComponent<ContentSizeFitter>();
        rCsf.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;

        var catalog = RoomDefinitions.Catalog;
        for (int i = 0; i < catalog.Length; i++)
        {
            var spec = catalog[i];
            string rid = spec.id;
            string em = RoomEmojis[i % RoomEmojis.Length];
            UiSpriteFactory.CreateEmojiPillButton("Room_" + rid, rContent, em, 14f, spec.shortLabel, 12, ColDarkBtn, Color.white, () =>
            {
                GameManager.Instance?.SwitchRoom(rid, true);
            }, out var bg, out _, out var tx);
            float w = Mathf.Max(88f, spec.shortLabel.Length * 13.5f + 34f);
            bg.rectTransform.sizeDelta = new Vector2(w, 26f);

            roomBtnBgs.Add(bg);
            roomBtnTxts.Add(tx);
            roomBtnIds.Add(rid);
        }

        // Row 2: 四猫 + 四猫总览等宽切换条（带真彩色 Emoji 图标！）
        var row2Bg = UiSpriteFactory.CreateImage("CatTabsBg", parent, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#2d2438", 0.86f), true);
        row2Bg.rectTransform.anchorMin = new Vector2(0f, 1f);
        row2Bg.rectTransform.anchorMax = new Vector2(1f, 1f);
        row2Bg.rectTransform.pivot = new Vector2(0.5f, 1f);
        row2Bg.rectTransform.offsetMin = new Vector2(10f, -78f);
        row2Bg.rectTransform.offsetMax = new Vector2(-10f, -48f);

        var cHlg = row2Bg.gameObject.AddComponent<HorizontalLayoutGroup>();
        cHlg.spacing = 6f;
        cHlg.padding = new RectOffset(4, 4, 3, 3);
        cHlg.childControlWidth = true;
        cHlg.childControlHeight = true;
        cHlg.childForceExpandWidth = true;
        cHlg.childForceExpandHeight = true;

        string[] keys = { "qiqi", "naiyou", "coco", "mashu", "all" };
        string[] names = { "七七", "奶油", "coco", "麻薯", "四猫" };
        string[] catEmojis = { "🟠", "🤍", "🔵", "🤎", "🐾" };

        for (int i = 0; i < keys.Length; i++)
        {
            string k = keys[i];
            UiSpriteFactory.CreateEmojiPillButton("CatTab_" + k, row2Bg.transform, catEmojis[i], 13f, names[i], 13, Color.clear, Color.white, () => OnCatTabClicked(k), out var bg, out _, out var tx);

            if (k == "mashu") mashuTabGo = bg.gameObject;
            catTabBgs.Add(bg);
            catTabTxts.Add(tx);
            catTabKeys.Add(k);
        }

        // Row 3: 右侧 6 枚紧凑工具胶囊（主页 / 换装 / 装修 / 画质 / 碰撞 / 昼夜 — 已按需求彻底移除绒毛开关！）
        var row3 = UiSpriteFactory.CreateRect("UtilRow", parent);
        utilRowRt = row3;
        row3.anchorMin = new Vector2(1f, 1f);
        row3.anchorMax = new Vector2(1f, 1f);
        row3.pivot = new Vector2(1f, 1f);
        row3.anchoredPosition = new Vector2(-10f, -84f);
        row3.sizeDelta = new Vector2(460f, 32f);
        var uHlg = row3.gameObject.AddComponent<HorizontalLayoutGroup>();
        uHlg.spacing = 5f;
        uHlg.childAlignment = TextAnchor.MiddleRight;
        uHlg.childControlWidth = false;
        uHlg.childControlHeight = false;

        UiSpriteFactory.CreateEmojiPillButton("BtnHome", row3, "🏠", 13f, "主页", 12, ColDarkBar, Color.white, () =>
        {
            outfitOpen = false;
            personalityOpen = false;
            musicSettingsOpen = false;
            GameManager.Instance?.ReturnToHomeCover();
        }, out utilHomeBg, out _, out _);
        utilHomeBg.rectTransform.sizeDelta = new Vector2(64f, 28f);

        UiSpriteFactory.CreateEmojiPillButton("BtnOutfit", row3, "👕", 14f, "换装", 12, ColDarkBar, Color.white, () =>
        {
            outfitOpen = !outfitOpen;
            if (outfitOpen)
            {
                personalityOpen = false;
                musicSettingsOpen = false;
                if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
                RefreshOutfitCards();
            }
        }, out utilOutfitBg, out _, out _);
        utilOutfitBg.rectTransform.sizeDelta = new Vector2(66f, 28f);

        UiSpriteFactory.CreateEmojiPillButton("BtnDecor", row3, "🛋️", 14f, "装修", 12, ColDarkBar, Color.white, () =>
        {
            if (DecorSystem.Instance == null) return;
            bool next = !DecorSystem.Instance.IsDecorMode;
            DecorSystem.Instance.IsDecorMode = next;
            if (next)
            {
                outfitOpen = false;
                personalityOpen = false;
                CatAiCoordinator.Instance?.ExitAllInteractiveModes(false);
                RebuildDecorItems();
            }
        }, out utilDecorBg, out _, out _);
        utilDecorBg.rectTransform.sizeDelta = new Vector2(66f, 28f);

        UiSpriteFactory.CreatePillButton("BtnQuality", row3, "画质:高", 11, ColDarkBar, Color.white, () =>
        {
            if (QualityManager.Instance != null)
            {
                QualityManager.Instance.CycleTier();
                ShowToast("已切换至画质：" + QualityManager.TierLabel(QualityManager.Instance.CurrentTier));
            }
        }, out utilQualityBg, out utilQualityTxt);
        utilQualityBg.rectTransform.sizeDelta = new Vector2(62f, 28f);

        UiSpriteFactory.CreateEmojiPillButton("BtnCollider", row3, "🛡️", 14f, "", 12, ColDarkBar, Color.white, () =>
        {
            colliderDebugOn = !colliderDebugOn;
            RefreshColliderDebugVisual(force: true);
            ShowToast(colliderDebugOn ? "已开启碰撞体轮廓可视化" : "已隐藏碰撞体轮廓");
        }, out utilColliderBg, out _, out _);
        utilColliderBg.rectTransform.sizeDelta = new Vector2(30f, 28f);

        UiSpriteFactory.CreateEmojiPillButton("BtnDayNight", row3, "☀️", 15f, "", 12, ColDarkBar, Color.white, () =>
        {
            RoomManager.Instance?.ToggleNight();
        }, out utilDayNightBg, out utilDayNightIcon, out _);
        utilDayNightBg.rectTransform.sizeDelta = new Vector2(30f, 28f);
    }

    bool IsMochiGone()
    {
        return FarewellFlow.Instance != null && FarewellFlow.Instance.IsDone && FarewellFlow.Instance.State.deleteMochi;
    }

    void OnCatTabClicked(string key)
    {
        selectedCatKey = key;
        if (key == "all")
        {
            OrbitCameraTouch.Instance?.ApplyDefaultOverview(false);
            CatAiCoordinator.Instance?.SetStatusMessage(IsMochiGone() ? "已切回三猫全览视角～" : "已切回四猫全览视角～");
        }
        else
        {
            hudFocusCatKey = key;
            var cat = CatAiCoordinator.Instance?.FindCatByKey(key);
            if (cat != null && cat.gameObject.activeInHierarchy)
            {
                OrbitCameraTouch.Instance?.FocusCat(cat, false);
                CatAiCoordinator.Instance?.SetStatusMessage($"正在跟随「{cat.displayName}」视角（拖动画面可自由环绕）");
            }
        }
        if (outfitOpen) RefreshOutfitCards();
        if (personalityOpen) RebuildPersonalityBody();
    }

    // ---------- Top-Left Mood HUD Card ----------
    void BuildMoodHud(Transform parent)
    {
        var card = UiSpriteFactory.CreateImage("MoodHudCard", parent, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#251c30", 0.88f), true);
        card.rectTransform.anchorMin = new Vector2(0f, 1f);
        card.rectTransform.anchorMax = new Vector2(0f, 1f);
        card.rectTransform.pivot = new Vector2(0f, 1f);
        card.rectTransform.anchoredPosition = new Vector2(10f, -86f);
        card.rectTransform.sizeDelta = new Vector2(252f, 134f);
        moodCardObj = card.gameObject;

        // 整张卡片可点开性格面板
        var cardBtn = card.gameObject.AddComponent<Button>();
        cardBtn.transition = Selectable.Transition.None;
        cardBtn.onClick.AddListener(() =>
        {
            personalityOpen = !personalityOpen;
            if (personalityOpen) { outfitOpen = false; RebuildPersonalityBody(); }
        });

        // 圆形金色外框头像
        var ring = UiSpriteFactory.CreateImage("AvatarRing", card.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#eab854"), false, Image.Type.Simple);
        ring.rectTransform.anchorMin = new Vector2(0f, 0.5f);
        ring.rectTransform.anchorMax = new Vector2(0f, 0.5f);
        ring.rectTransform.anchoredPosition = new Vector2(31f, -2f);
        ring.rectTransform.sizeDelta = new Vector2(46f, 46f);

        var maskImg = UiSpriteFactory.CreateImage("AvatarMask", ring.transform, UiSpriteFactory.CircleSprite, Color.white, false, Image.Type.Simple);
        UiSpriteFactory.StretchFill(maskImg.rectTransform, 2.5f, 2.5f, 2.5f, 2.5f);
        var mask = maskImg.gameObject.AddComponent<Mask>();
        mask.showMaskGraphic = false;

        var avGo = UiSpriteFactory.CreateRect("AvatarRaw", maskImg.transform);
        UiSpriteFactory.StretchFill(avGo);
        moodAvatarRaw = avGo.gameObject.AddComponent<RawImage>();
        moodAvatarRaw.raycastTarget = false;

        // 头部：猫名 + MBTI + 性格标签 + ✕
        moodNameTxt = UiSpriteFactory.CreateText("Name", card.transform, "麻薯", 13, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
        moodNameTxt.rectTransform.anchorMin = new Vector2(0f, 1f);
        moodNameTxt.rectTransform.anchorMax = new Vector2(0f, 1f);
        moodNameTxt.rectTransform.pivot = new Vector2(0f, 1f);
        moodNameTxt.rectTransform.anchoredPosition = new Vector2(62f, -9f);
        moodNameTxt.rectTransform.sizeDelta = new Vector2(42f, 20f);

        var mbtiBg = UiSpriteFactory.CreateImage("MbtiBadge", card.transform, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#7c62db"), false);
        mbtiBg.rectTransform.anchorMin = new Vector2(0f, 1f);
        mbtiBg.rectTransform.anchorMax = new Vector2(0f, 1f);
        mbtiBg.rectTransform.pivot = new Vector2(0f, 1f);
        mbtiBg.rectTransform.anchoredPosition = new Vector2(102f, -10f);
        mbtiBg.rectTransform.sizeDelta = new Vector2(40f, 17f);
        moodMbtiTxt = UiSpriteFactory.CreateText("Mbti", mbtiBg.transform, "ENTP", 10, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        UiSpriteFactory.StretchFill(moodMbtiTxt.rectTransform);

        moodTraitTxt = UiSpriteFactory.CreateText("Trait", card.transform, "活泼好动 ▾", 10, UiSpriteFactory.Hex("#f4c76b"), TextAnchor.MiddleLeft);
        moodTraitTxt.rectTransform.anchorMin = new Vector2(0f, 1f);
        moodTraitTxt.rectTransform.anchorMax = new Vector2(0f, 1f);
        moodTraitTxt.rectTransform.pivot = new Vector2(0f, 1f);
        moodTraitTxt.rectTransform.anchoredPosition = new Vector2(146f, -9f);
        moodTraitTxt.rectTransform.sizeDelta = new Vector2(64f, 20f);

        UiSpriteFactory.CreateIconButton("BtnCollapseMood", card.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#433554", 0.85f), UiSpriteFactory.CloseIconSprite, Color.white, 11f, () =>
        {
            moodHudCollapsed = true;
            personalityOpen = false;
        }, out var xBg, out _);
        xBg.rectTransform.anchorMin = new Vector2(1f, 1f);
        xBg.rectTransform.anchorMax = new Vector2(1f, 1f);
        xBg.rectTransform.pivot = new Vector2(1f, 1f);
        xBg.rectTransform.anchoredPosition = new Vector2(-6f, -7f);
        xBg.rectTransform.sizeDelta = new Vector2(20f, 20f);

        // 5 维彩色渐变进度条（带彩色 Emoji 图标 + 遮罩圆角轨道，零椭圆拉伸！）
        for (int i = 0; i < 5; i++)
        {
            float y = -35f - i * 19f;
            var emImg = EmojiAtlas.CreateEmojiImage(card.transform, BarEmojis[i], 13f, "BarEm_" + i);
            emImg.rectTransform.anchorMin = new Vector2(0f, 1f);
            emImg.rectTransform.anchorMax = new Vector2(0f, 1f);
            emImg.rectTransform.pivot = new Vector2(0f, 1f);
            emImg.rectTransform.anchoredPosition = new Vector2(60f, y - 1f);
            moodBarIcons[i] = emImg;

            var lbl = UiSpriteFactory.CreateText("BarLbl_" + i, card.transform, BarLabels[i], 10, new Color(0.92f, 0.88f, 0.96f), TextAnchor.MiddleLeft);
            lbl.rectTransform.anchorMin = new Vector2(0f, 1f);
            lbl.rectTransform.anchorMax = new Vector2(0f, 1f);
            lbl.rectTransform.pivot = new Vector2(0f, 1f);
            lbl.rectTransform.anchoredPosition = new Vector2(76f, y);
            lbl.rectTransform.sizeDelta = new Vector2(28f, 16f);

            var fill = UiSpriteFactory.CreateMaskedBar("Track_" + i, card.transform, new Color(1f, 1f, 1f, 0.14f),
                UiSpriteFactory.GetGradientBarSprite(BarLeftCols[i], BarRightCols[i]), Color.white, out var track);
            track.rectTransform.anchorMin = new Vector2(0f, 1f);
            track.rectTransform.anchorMax = new Vector2(0f, 1f);
            track.rectTransform.pivot = new Vector2(0f, 1f);
            track.rectTransform.anchoredPosition = new Vector2(108f, y - 4f);
            track.rectTransform.sizeDelta = new Vector2(106f, 7f);
            moodBarFills[i] = fill;

            var val = UiSpriteFactory.CreateText("Val_" + i, card.transform, "50", 10, new Color(0.95f, 0.92f, 0.98f), TextAnchor.MiddleRight);
            val.rectTransform.anchorMin = new Vector2(1f, 1f);
            val.rectTransform.anchorMax = new Vector2(1f, 1f);
            val.rectTransform.pivot = new Vector2(1f, 1f);
            val.rectTransform.anchoredPosition = new Vector2(-8f, y);
            val.rectTransform.sizeDelta = new Vector2(26f, 16f);
            moodBarVals[i] = val;
        }

        // 收起后显示的「🐾 状态」圆角胶囊
        UiSpriteFactory.CreateEmojiPillButton("BtnReopenMood", parent, "🐾", 14f, "状态", 12, ColDarkBar, Color.white, () =>
        {
            moodHudCollapsed = false;
        }, out var reBg, out _, out _);
        reBg.rectTransform.anchorMin = new Vector2(0f, 1f);
        reBg.rectTransform.anchorMax = new Vector2(0f, 1f);
        reBg.rectTransform.pivot = new Vector2(0f, 1f);
        reBg.rectTransform.anchoredPosition = new Vector2(10f, -86f);
        reBg.rectTransform.sizeDelta = new Vector2(74f, 28f);
        moodReopenObj = reBg.gameObject;
        moodReopenObj.SetActive(false);
    }

    // ---------- Mode Banner (摸头 / 倒猫粮 / 铲屎 / 跟随 — 1:1 Web 位于底栏上方居中，绝不遮挡顶部工具栏与状态卡！) ----------
    void BuildModeBanner(Transform parent)
    {
        var bg = UiSpriteFactory.CreateImage("ModeBanner", parent, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#2e213d", 0.94f), true);
        bg.rectTransform.anchorMin = new Vector2(0.5f, 0f);
        bg.rectTransform.anchorMax = new Vector2(0.5f, 0f);
        bg.rectTransform.pivot = new Vector2(0.5f, 0f);
        bg.rectTransform.anchoredPosition = new Vector2(0f, 96f);
        bg.rectTransform.sizeDelta = new Vector2(420f, 34f);
        modeBannerObj = bg.gameObject;

        modeBannerTxt = UiSpriteFactory.CreateText("BannerTxt", bg.transform, "", 12, UiSpriteFactory.Hex("#ffe7c2"), TextAnchor.MiddleLeft, FontStyle.Bold);
        modeBannerTxt.rectTransform.anchorMin = Vector2.zero;
        modeBannerTxt.rectTransform.anchorMax = Vector2.one;
        modeBannerTxt.rectTransform.offsetMin = new Vector2(14f, 0f);
        modeBannerTxt.rectTransform.offsetMax = new Vector2(-78f, 0f);

        UiSpriteFactory.CreatePillButton("BtnExitMode", bg.transform, "✕ 退出", 11, UiSpriteFactory.Hex("#c95854"), Color.white, () =>
        {
            var ai = CatAiCoordinator.Instance;
            if (ai != null)
            {
                if (ai.IsPetMode) { ai.ExitPetMode(); ai.SetStatusMessage("已退出抚摸模式"); }
                else if (ai.IsPourMode) { ai.ExitPourMode(true); ai.SetStatusMessage("已退出倒猫粮模式"); }
                else if (ai.IsScoopMode) { ai.ExitScoopMode(true); ai.SetStatusMessage("已退出铲屎模式"); }
            }
            if (OrbitCameraTouch.Instance != null && OrbitCameraTouch.Instance.followCat != null)
            {
                OrbitCameraTouch.Instance.ApplyDefaultOverview(false);
                selectedCatKey = "all";
            }
        }, out var exBg, out _);
        exBg.rectTransform.anchorMin = new Vector2(1f, 0.5f);
        exBg.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        exBg.rectTransform.pivot = new Vector2(1f, 0.5f);
        exBg.rectTransform.anchoredPosition = new Vector2(-6f, 0f);
        exBg.rectTransform.sizeDelta = new Vector2(64f, 24f);

        modeBannerObj.SetActive(false);
    }

    // ---------- Bottom-Center Status Pill + Exact 4-Button Play Dock ----------
    void BuildBottomDock(Transform parent)
    {
        var root = UiSpriteFactory.CreateRect("BottomDockRoot", parent);
        root.anchorMin = new Vector2(0.5f, 0f);
        root.anchorMax = new Vector2(0.5f, 0f);
        root.pivot = new Vector2(0.5f, 0f);
        root.anchoredPosition = new Vector2(0f, 10f);
        root.sizeDelta = new Vector2(460f, 84f);
        bottomDockRoot = root.gameObject;

        // 上方状态提示胶囊
        var statusBg = UiSpriteFactory.CreateImage("StatusPill", root, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#281e34", 0.88f), false);
        statusPillRt = statusBg.rectTransform;
        statusPillRt.anchorMin = new Vector2(0.5f, 1f);
        statusPillRt.anchorMax = new Vector2(0.5f, 1f);
        statusPillRt.pivot = new Vector2(0.5f, 1f);
        statusPillRt.anchoredPosition = new Vector2(0f, 0f);
        statusPillRt.sizeDelta = new Vector2(440f, 28f);

        statusPillTxt = UiSpriteFactory.CreateText("StatusTxt", statusBg.transform, "轻点猫猫看面板 / 摸头伸手撸猫 / 长按提猫放高处！", 11, new Color(0.98f, 0.94f, 0.90f), TextAnchor.MiddleCenter);
        statusPillTxt.horizontalOverflow = HorizontalWrapMode.Overflow;
        statusPillTxt.verticalOverflow = VerticalWrapMode.Truncate;
        UiSpriteFactory.StretchFill(statusPillTxt.rectTransform, 14f, 2f, 14f, 2f);

        // 下方 4 键紧凑互动胶囊条（严格对齐 Web 仅 4 键 + 全彩 Emoji：🥣 倒猫粮 / 🧹 铲屎 / 🖐️ 摸头 / 📷 拍照）
        var dockBg = UiSpriteFactory.CreateImage("PlayDockBg", root, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#261e32", 0.90f), true);
        dockBg.rectTransform.anchorMin = new Vector2(0.5f, 0f);
        dockBg.rectTransform.anchorMax = new Vector2(0.5f, 0f);
        dockBg.rectTransform.pivot = new Vector2(0.5f, 0f);
        dockBg.rectTransform.anchoredPosition = new Vector2(0f, 2f);
        dockBg.rectTransform.sizeDelta = new Vector2(368f, 44f);

        var hlg = dockBg.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = 6f;
        hlg.padding = new RectOffset(6, 6, 5, 5);
        hlg.childControlWidth = true;
        hlg.childControlHeight = true;
        hlg.childForceExpandWidth = true;
        hlg.childForceExpandHeight = true;

        UiSpriteFactory.CreateEmojiPillButton("BtnPour", dockBg.transform, "🥣", 15f, "倒猫粮", 12, ColDarkBtn, Color.white, () =>
        {
            var ai = CatAiCoordinator.Instance;
            if (ai == null) return;
            if (ai.IsPourMode) ai.ExitPourMode(true);
            else ai.EnterPourMode();
        }, out dockPourBg, out _, out _);

        UiSpriteFactory.CreateEmojiPillButton("BtnScoop", dockBg.transform, "🧹", 15f, "铲屎", 12, ColDarkBtn, Color.white, () =>
        {
            var ai = CatAiCoordinator.Instance;
            if (ai == null) return;
            if (ai.IsScoopMode) ai.ExitScoopMode(true);
            else ai.EnterScoopMode();
        }, out dockScoopBg, out _, out _);

        UiSpriteFactory.CreateEmojiPillButton("BtnPet", dockBg.transform, "🖐️", 15f, "摸头", 12, ColDarkBtn, Color.white, () =>
        {
            var ai = CatAiCoordinator.Instance;
            if (ai == null) return;
            if (ai.IsPetMode) { ai.ExitPetMode(); ai.SetStatusMessage("已退出抚摸模式"); }
            else ai.EnterPetMode();
        }, out dockPetBg, out _, out _);

        UiSpriteFactory.CreateEmojiPillButton("BtnSnap", dockBg.transform, "📷", 15f, "拍照", 12, ColDarkBtn, Color.white, () =>
        {
            flashAlpha = 0.85f;
            var tex = SnapshotAlbum.Instance?.CapturePreviewTexture(Camera.main);
            if (tex != null) overlays?.OpenSnapshotSavePreview(tex);
            else ShowToast("拍照失败，请再试一次～");
        }, out dockSnapBg, out _, out _);
    }

    // ---------- Bottom-Right Music Player Pill + Floating Settings Card ----------
    void BuildMusicPlayer(Transform parent)
    {
        var pill = UiSpriteFactory.CreateImage("MusicPlayerPill", parent, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#281f34", 0.90f), true);
        musicPillRt = pill.rectTransform;
        musicPillRt.anchorMin = new Vector2(1f, 0f);
        musicPillRt.anchorMax = new Vector2(1f, 0f);
        musicPillRt.pivot = new Vector2(1f, 0f);
        musicPillRt.anchoredPosition = new Vector2(-12f, 14f);
        musicPillRt.sizeDelta = new Vector2(298f, 48f);

        // 左：播放/暂停圆按钮（高清矢量图标）
        UiSpriteFactory.CreateIconButton("BtnMusicPlay", pill.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#665896"), UiSpriteFactory.PauseIconSprite, Color.white, 17f, () =>
        {
            MusicManager.Instance?.TogglePlayPause();
        }, out musicPlayBtnBg, out musicPlayIconImg);
        musicPlayBtnBg.rectTransform.anchorMin = new Vector2(0f, 0.5f);
        musicPlayBtnBg.rectTransform.anchorMax = new Vector2(0f, 0.5f);
        musicPlayBtnBg.rectTransform.anchoredPosition = new Vector2(24f, 1f);
        musicPlayBtnBg.rectTransform.sizeDelta = new Vector2(34f, 34f);

        // 中：歌名 + 歌单序号（防超长遮挡右侧按钮）
        musicTitleTxt = UiSpriteFactory.CreateText("TrackTitle", pill.transform, "All I Want for Christmas Is You", 11, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
        musicTitleTxt.horizontalOverflow = HorizontalWrapMode.Wrap;
        musicTitleTxt.verticalOverflow = VerticalWrapMode.Truncate;
        musicTitleTxt.rectTransform.anchorMin = new Vector2(0f, 0.5f);
        musicTitleTxt.rectTransform.anchorMax = new Vector2(1f, 1f);
        musicTitleTxt.rectTransform.offsetMin = new Vector2(46f, -2f);
        musicTitleTxt.rectTransform.offsetMax = new Vector2(-66f, -4f);

        musicSubTxt = UiSpriteFactory.CreateText("TrackSub", pill.transform, "圣诞歌单 · 1/3", 10, UiSpriteFactory.Hex("#e8c382"), TextAnchor.MiddleLeft);
        musicSubTxt.rectTransform.anchorMin = new Vector2(0f, 0f);
        musicSubTxt.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        musicSubTxt.rectTransform.offsetMin = new Vector2(48f, 6f);
        musicSubTxt.rectTransform.offsetMax = new Vector2(-68f, 0f);

        // 右：下一首 + 设置（高清矢量图标）
        UiSpriteFactory.CreateIconButton("BtnMusicNext", pill.transform, UiSpriteFactory.CircleSprite, new Color(1, 1, 1, 0.08f), UiSpriteFactory.NextIconSprite, Color.white, 15f, () =>
        {
            MusicManager.Instance?.NextTrack();
        }, out var nextBg, out _);
        nextBg.rectTransform.anchorMin = new Vector2(1f, 0.5f);
        nextBg.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        nextBg.rectTransform.anchoredPosition = new Vector2(-46f, 1f);
        nextBg.rectTransform.sizeDelta = new Vector2(26f, 26f);

        UiSpriteFactory.CreateIconButton("BtnMusicGear", pill.transform, UiSpriteFactory.CircleSprite, new Color(1, 1, 1, 0.08f), UiSpriteFactory.GearIconSprite, Color.white, 16f, () =>
        {
            musicSettingsOpen = !musicSettingsOpen;
            if (musicSettingsOpen) { outfitOpen = false; SyncMusicSliders(); }
        }, out var gearBg, out _);
        gearBg.rectTransform.anchorMin = new Vector2(1f, 0.5f);
        gearBg.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        gearBg.rectTransform.anchoredPosition = new Vector2(-18f, 1f);
        gearBg.rectTransform.sizeDelta = new Vector2(26f, 26f);

        // 底部进度细条
        var pTrack = UiSpriteFactory.CreateImage("ProgTrack", pill.transform, null, new Color(1f, 1f, 1f, 0.12f), false, Image.Type.Simple);
        pTrack.rectTransform.anchorMin = new Vector2(0f, 0f);
        pTrack.rectTransform.anchorMax = new Vector2(1f, 0f);
        pTrack.rectTransform.offsetMin = new Vector2(18f, 2f);
        pTrack.rectTransform.offsetMax = new Vector2(-18f, 4.5f);

        musicProgressFill = UiSpriteFactory.CreateImage("ProgFill", pTrack.transform, null, UiSpriteFactory.Hex("#b57aff"), false, Image.Type.Simple);
        musicProgressFill.rectTransform.anchorMin = Vector2.zero;
        musicProgressFill.rectTransform.anchorMax = new Vector2(0f, 1f);
        musicProgressFill.rectTransform.offsetMin = Vector2.zero;
        musicProgressFill.rectTransform.offsetMax = Vector2.zero;

        // 悬浮音量设置卡（位于音乐胶囊正上方，1:1 对齐 15_ui_music_settings.png）
        var setCard = UiSpriteFactory.CreateImage("MusicSettingsCard", parent, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#241b30", 0.95f), true);
        musicSettingsRt = setCard.rectTransform;
        musicSettingsRt.anchorMin = new Vector2(1f, 0f);
        musicSettingsRt.anchorMax = new Vector2(1f, 0f);
        musicSettingsRt.pivot = new Vector2(1f, 0f);
        musicSettingsRt.anchoredPosition = new Vector2(-12f, 70f);
        musicSettingsRt.sizeDelta = new Vector2(246f, 152f);
        musicSettingsRoot = setCard.gameObject;

        var sTitle = UiSpriteFactory.CreateText("SetTitle", setCard.transform, "音量设置", 13, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
        sTitle.rectTransform.anchorMin = new Vector2(0f, 1f);
        sTitle.rectTransform.anchorMax = new Vector2(1f, 1f);
        sTitle.rectTransform.offsetMin = new Vector2(14f, -34f);
        sTitle.rectTransform.offsetMax = new Vector2(-40f, -8f);

        UiSpriteFactory.CreateIconButton("BtnCloseMusicSet", setCard.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#433554"), UiSpriteFactory.CloseIconSprite, Color.white, 12f, () => musicSettingsOpen = false, out var sxBg, out _);
        sxBg.rectTransform.anchorMin = new Vector2(1f, 1f);
        sxBg.rectTransform.anchorMax = new Vector2(1f, 1f);
        sxBg.rectTransform.pivot = new Vector2(1f, 1f);
        sxBg.rectTransform.anchoredPosition = new Vector2(-10f, -8f);
        sxBg.rectTransform.sizeDelta = new Vector2(22f, 22f);

        sliderMaster = AddVolumeRow(setCard.transform, "总音量", -48f, out valMasterTxt, v =>
        {
            if (syncingSliders || MusicManager.Instance == null) return;
            MusicManager.Instance.SetVolumes(Mathf.RoundToInt(v * 100f), MusicManager.Instance.MusicVol, MusicManager.Instance.CatVol);
        });
        sliderMusic = AddVolumeRow(setCard.transform, "音乐", -82f, out valMusicTxt, v =>
        {
            if (syncingSliders || MusicManager.Instance == null) return;
            MusicManager.Instance.SetVolumes(MusicManager.Instance.MasterVol, Mathf.RoundToInt(v * 100f), MusicManager.Instance.CatVol);
        });
        sliderCat = AddVolumeRow(setCard.transform, "猫叫", -116f, out valCatTxt, v =>
        {
            if (syncingSliders || MusicManager.Instance == null) return;
            MusicManager.Instance.SetVolumes(MusicManager.Instance.MasterVol, MusicManager.Instance.MusicVol, Mathf.RoundToInt(v * 100f));
        });

        musicSettingsRoot.SetActive(false);
    }

    Slider AddVolumeRow(Transform parent, string label, float y, out Text valTxt, UnityEngine.Events.UnityAction<float> onChanged)
    {
        var l = UiSpriteFactory.CreateText("Lbl_" + label, parent, label, 12, new Color(0.92f, 0.88f, 0.96f), TextAnchor.MiddleLeft);
        l.rectTransform.anchorMin = new Vector2(0f, 1f);
        l.rectTransform.anchorMax = new Vector2(0f, 1f);
        l.rectTransform.pivot = new Vector2(0f, 1f);
        l.rectTransform.anchoredPosition = new Vector2(14f, y);
        l.rectTransform.sizeDelta = new Vector2(44f, 22f);

        var sl = UiSpriteFactory.CreateStyledSlider("Slider_" + label, parent, 0f, 1f, 0.8f, UiSpriteFactory.Hex("#f1a24e"), onChanged);
        var srt = sl.GetComponent<RectTransform>();
        srt.anchorMin = new Vector2(0f, 1f);
        srt.anchorMax = new Vector2(1f, 1f);
        srt.pivot = new Vector2(0.5f, 1f);
        srt.offsetMin = new Vector2(62f, y - 22f);
        srt.offsetMax = new Vector2(-42f, y);

        valTxt = UiSpriteFactory.CreateText("Val_" + label, parent, "80", 12, Color.white, TextAnchor.MiddleRight);
        valTxt.rectTransform.anchorMin = new Vector2(1f, 1f);
        valTxt.rectTransform.anchorMax = new Vector2(1f, 1f);
        valTxt.rectTransform.pivot = new Vector2(1f, 1f);
        valTxt.rectTransform.anchoredPosition = new Vector2(-12f, y);
        valTxt.rectTransform.sizeDelta = new Vector2(28f, 22f);
        return sl;
    }

    void SyncMusicSliders()
    {
        if (MusicManager.Instance == null) return;
        syncingSliders = true;
        sliderMaster.value = MusicManager.Instance.MasterVol / 100f;
        sliderMusic.value = MusicManager.Instance.MusicVol / 100f;
        sliderCat.value = MusicManager.Instance.CatVol / 100f;
        valMasterTxt.text = MusicManager.Instance.MasterVol.ToString();
        valMusicTxt.text = MusicManager.Instance.MusicVol.ToString();
        valCatTxt.text = MusicManager.Instance.CatVol.ToString();
        syncingSliders = false;
    }

    // ---------- Personality Panel (1:1 复刻 Web .personality-panel + .pp-card：圆形彩框头像 + MBTI + 性格 + 实时状态徽章 + 完整简介 + 5维动态 Emoji 渐变条，零重叠！) ----------
    void BuildPersonalityPanel(Transform parent)
    {
        var card = UiSpriteFactory.CreateImage("PersonalityPanel", parent, UiSpriteFactory.CardSprite, ColDarkCard, true);
        card.rectTransform.anchorMin = new Vector2(0f, 1f);
        card.rectTransform.anchorMax = new Vector2(0f, 1f);
        card.rectTransform.pivot = new Vector2(0f, 1f);
        card.rectTransform.anchoredPosition = new Vector2(10f, -226f);
        card.rectTransform.sizeDelta = new Vector2(322f, 258f);
        personalityRoot = card.gameObject;

        var headEm = EmojiAtlas.CreateEmojiImage(card.transform, "🐾", 14f, "PersHeadEm");
        headEm.rectTransform.anchorMin = new Vector2(0f, 1f);
        headEm.rectTransform.anchorMax = new Vector2(0f, 1f);
        headEm.rectTransform.pivot = new Vector2(0f, 1f);
        headEm.rectTransform.anchoredPosition = new Vector2(12f, -13f);

        persHeaderTxt = UiSpriteFactory.CreateText("PersHeader", card.transform, "猫咪档案 · 麻薯", 13, UiSpriteFactory.Hex("#ffebd2"), TextAnchor.MiddleLeft, FontStyle.Bold);
        persHeaderTxt.rectTransform.anchorMin = new Vector2(0f, 1f);
        persHeaderTxt.rectTransform.anchorMax = new Vector2(1f, 1f);
        persHeaderTxt.rectTransform.offsetMin = new Vector2(30f, -34f);
        persHeaderTxt.rectTransform.offsetMax = new Vector2(-38f, -6f);

        UiSpriteFactory.CreateIconButton("BtnClosePers", card.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#433554"), UiSpriteFactory.CloseIconSprite, Color.white, 12f, () => personalityOpen = false, out var pxBg, out _);
        pxBg.rectTransform.anchorMin = new Vector2(1f, 1f);
        pxBg.rectTransform.anchorMax = new Vector2(1f, 1f);
        pxBg.rectTransform.pivot = new Vector2(1f, 1f);
        pxBg.rectTransform.anchoredPosition = new Vector2(-8f, -7f);
        pxBg.rectTransform.sizeDelta = new Vector2(22f, 22f);

        var scroll = UiSpriteFactory.CreateScrollView("PersScroll", card.transform, false, true, out persBodyContent);
        var sRt = scroll.GetComponent<RectTransform>();
        sRt.anchorMin = Vector2.zero;
        sRt.anchorMax = Vector2.one;
        sRt.offsetMin = new Vector2(8f, 40f);
        sRt.offsetMax = new Vector2(-8f, -36f);

        // 关键修复：childControlHeight = true + childForceExpandHeight = false，确保每张卡按 preferredHeight 精确排布，彻底杜绝卡片重叠！
        var vlg = persBodyContent.gameObject.AddComponent<VerticalLayoutGroup>();
        vlg.spacing = 8f;
        vlg.padding = new RectOffset(2, 2, 4, 6);
        vlg.childControlWidth = true;
        vlg.childControlHeight = true;
        vlg.childForceExpandWidth = true;
        vlg.childForceExpandHeight = false;
        var csf = persBodyContent.gameObject.AddComponent<ContentSizeFitter>();
        csf.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
        csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

        UiSpriteFactory.CreatePillButton("BtnExpandAll", card.transform, "展开全部四猫 ▼", 12, UiSpriteFactory.Hex("#443354"), UiSpriteFactory.Hex("#ffebd2"), () =>
        {
            personalityExpandedAll = !personalityExpandedAll;
            UpdatePersonalityPanelSize();
            RebuildPersonalityBody();
        }, out var exBg, out persExpandBtnTxt, UiSpriteFactory.SmallCardSprite);
        exBg.rectTransform.anchorMin = new Vector2(0f, 0f);
        exBg.rectTransform.anchorMax = new Vector2(1f, 0f);
        exBg.rectTransform.offsetMin = new Vector2(10f, 6f);
        exBg.rectTransform.offsetMax = new Vector2(-10f, 34f);

        personalityRoot.SetActive(false);
    }

    void UpdatePersonalityPanelSize()
    {
        if (personalityRoot == null) return;
        var rt = personalityRoot.GetComponent<RectTransform>();
        float w = lastPortrait ? 356f : 322f;
        float h = personalityExpandedAll ? (lastPortrait ? 430f : 426f) : 258f;
        rt.sizeDelta = new Vector2(w, h);
    }

    void RebuildPersonalityBody()
    {
        if (persBodyContent == null) return;
        for (int i = persBodyContent.childCount - 1; i >= 0; i--)
            Destroy(persBodyContent.GetChild(i).gameObject);

        bool mochiGone = IsMochiGone();
        var active = GetFocusCat();
        persHeaderTxt.text = personalityExpandedAll
            ? (mochiGone ? "三猫性格档案" : "四猫性格档案")
            : ("猫咪档案 · " + (active != null ? active.displayName : "七七"));
        persExpandBtnTxt.text = personalityExpandedAll
            ? "收起只看当前 ▲"
            : (mochiGone ? "展开全部三猫 ▼" : "展开全部四猫 ▼");

        var list = new List<RiggedCatController>();
        if (personalityExpandedAll)
        {
            var all = RiggedCatController.AllCats;
            for (int i = 0; i < all.Count; i++)
                if (all[i] != null && all[i].gameObject.activeInHierarchy) list.Add(all[i]);
        }
        else if (active != null) list.Add(active);

        var ai = CatAiCoordinator.Instance;
        for (int idx = 0; idx < list.Count; idx++)
        {
            var cat = list[idx];
            var prof = CatPersonality.Get(cat.catKey);
            bool isSel = active == cat;
            Color cardBorderCol = isSel ? new Color(1.0f, 0.776f, 0.478f, 0.62f) : new Color(1f, 1f, 1f, 0.14f);
            Color cardBgCol = isSel ? UiSpriteFactory.Hex("#47302a", 0.94f) : UiSpriteFactory.Hex("#2c223b", 0.92f);

            var borderImg = UiSpriteFactory.CreateImage("CatCard_" + cat.catKey, persBodyContent, UiSpriteFactory.SmallCardSprite, cardBorderCol, true);
            var le = borderImg.gameObject.AddComponent<LayoutElement>();
            le.minHeight = 164f;
            le.preferredHeight = 164f;
            borderImg.rectTransform.sizeDelta = new Vector2(0f, 164f);

            var item = UiSpriteFactory.CreateImage("Inner", borderImg.transform, UiSpriteFactory.SmallCardSprite, cardBgCol, false);
            UiSpriteFactory.StretchFill(item.rectTransform, 1.2f, 1.2f, 1.2f, 1.2f);

            // 点击整张猫卡即可选中并聚焦到该猫（1:1 Web .pp-card click）
            var capturedCat = cat;
            var cardBtn = borderImg.gameObject.AddComponent<Button>();
            cardBtn.transition = Selectable.Transition.None;
            cardBtn.onClick.AddListener(() =>
            {
                selectedCatKey = capturedCat.catKey;
                hudFocusCatKey = capturedCat.catKey;
                OrbitCameraTouch.Instance?.FocusCat(capturedCat, false);
                RebuildPersonalityBody();
            });

            // 左侧：圆形彩色外框猫咪头像（1:1 Web .pp-avatar）
            var ring = UiSpriteFactory.CreateImage("AvatarRing", item.transform, UiSpriteFactory.CircleSprite, prof.accent, false, Image.Type.Simple);
            ring.rectTransform.anchorMin = new Vector2(0f, 1f);
            ring.rectTransform.anchorMax = new Vector2(0f, 1f);
            ring.rectTransform.pivot = new Vector2(0f, 1f);
            ring.rectTransform.anchoredPosition = new Vector2(8f, -12f);
            ring.rectTransform.sizeDelta = new Vector2(46f, 46f);

            var avMaskImg = UiSpriteFactory.CreateImage("AvatarMask", ring.transform, UiSpriteFactory.CircleSprite, Color.white, false, Image.Type.Simple);
            UiSpriteFactory.StretchFill(avMaskImg.rectTransform, 2.2f, 2.2f, 2.2f, 2.2f);
            var avMask = avMaskImg.gameObject.AddComponent<Mask>();
            avMask.showMaskGraphic = false;

            var avRawGo = UiSpriteFactory.CreateRect("AvatarRaw", avMaskImg.transform);
            UiSpriteFactory.StretchFill(avRawGo);
            var avRaw = avRawGo.gameObject.AddComponent<RawImage>();
            avRaw.raycastTarget = false;
            if (catAvatars.TryGetValue(cat.catKey, out var avTex) && avTex != null) avRaw.texture = avTex;

            // 头像下方：紧凑招手按钮
            UiSpriteFactory.CreatePillButton("BtnCallCat", item.transform, "招手", 10, UiSpriteFactory.Hex("#4778b8"), Color.white, () =>
            {
                CatAiCoordinator.Instance?.DirectCatsToAction("call", capturedCat);
                OrbitCameraTouch.Instance?.FocusCat(capturedCat, false);
                selectedCatKey = capturedCat.catKey;
                hudFocusCatKey = capturedCat.catKey;
            }, out var cBg, out _);
            cBg.rectTransform.anchorMin = new Vector2(0f, 1f);
            cBg.rectTransform.anchorMax = new Vector2(0f, 1f);
            cBg.rectTransform.pivot = new Vector2(0f, 1f);
            cBg.rectTransform.anchoredPosition = new Vector2(8f, -64f);
            cBg.rectTransform.sizeDelta = new Vector2(46f, 20f);

            // 右侧顶部行：猫名 + MBTI 紫胶囊 + 性格金字 + 实时状态胶囊
            var nm = UiSpriteFactory.CreateText("Nm", item.transform, cat.displayName, 13, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
            nm.rectTransform.anchorMin = new Vector2(0f, 1f);
            nm.rectTransform.anchorMax = new Vector2(0f, 1f);
            nm.rectTransform.pivot = new Vector2(0f, 1f);
            nm.rectTransform.anchoredPosition = new Vector2(60f, -8f);
            nm.rectTransform.sizeDelta = new Vector2(40f, 20f);

            var mbtiBg = UiSpriteFactory.CreateImage("MbtiBg", item.transform, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#7c62db"), false);
            mbtiBg.rectTransform.anchorMin = new Vector2(0f, 1f);
            mbtiBg.rectTransform.anchorMax = new Vector2(0f, 1f);
            mbtiBg.rectTransform.pivot = new Vector2(0f, 1f);
            mbtiBg.rectTransform.anchoredPosition = new Vector2(100f, -9f);
            mbtiBg.rectTransform.sizeDelta = new Vector2(38f, 17f);
            var mbtiT = UiSpriteFactory.CreateText("MbtiT", mbtiBg.transform, prof.mbti, 9, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
            UiSpriteFactory.StretchFill(mbtiT.rectTransform);

            var traitT = UiSpriteFactory.CreateText("TraitT", item.transform, prof.trait, 10, UiSpriteFactory.Hex("#f4c76b"), TextAnchor.MiddleLeft, FontStyle.Bold);
            traitT.rectTransform.anchorMin = new Vector2(0f, 1f);
            traitT.rectTransform.anchorMax = new Vector2(0f, 1f);
            traitT.rectTransform.pivot = new Vector2(0f, 1f);
            traitT.rectTransform.anchoredPosition = new Vector2(142f, -8f);
            traitT.rectTransform.sizeDelta = new Vector2(54f, 20f);

            string actLbl = ai != null ? ai.GetCatActivityLabel(cat) : "静止发呆";
            string actEm = ai != null ? ai.GetCatActivityEmoji(cat) : "💭";
            var actPill = UiSpriteFactory.CreateImage("ActPill", item.transform, UiSpriteFactory.PillSprite, new Color(1f, 1f, 1f, 0.12f), false);
            actPill.rectTransform.anchorMin = new Vector2(1f, 1f);
            actPill.rectTransform.anchorMax = new Vector2(1f, 1f);
            actPill.rectTransform.pivot = new Vector2(1f, 1f);
            actPill.rectTransform.anchoredPosition = new Vector2(-6f, -8f);
            actPill.rectTransform.sizeDelta = new Vector2(82f, 19f);
            var aEmImg = EmojiAtlas.CreateEmojiImage(actPill.transform, actEm, 11f, "ActEm");
            aEmImg.rectTransform.anchorMin = new Vector2(0f, 0.5f);
            aEmImg.rectTransform.anchorMax = new Vector2(0f, 0.5f);
            aEmImg.rectTransform.anchoredPosition = new Vector2(10f, 0f);
            var actTxt = UiSpriteFactory.CreateText("ActTxt", actPill.transform, actLbl, 9, UiSpriteFactory.Hex("#ffe7c4"), TextAnchor.MiddleLeft, FontStyle.Bold);
            actTxt.rectTransform.anchorMin = Vector2.zero;
            actTxt.rectTransform.anchorMax = Vector2.one;
            actTxt.rectTransform.offsetMin = new Vector2(19f, 0f);
            actTxt.rectTransform.offsetMax = new Vector2(-4f, 0f);

            // 完整性格简介（清晰 2 行显示，不裁切）
            var bio = UiSpriteFactory.CreateText("Bio", item.transform, prof.desc, 10, new Color(0.94f, 0.90f, 0.98f, 0.78f), TextAnchor.UpperLeft);
            bio.lineSpacing = 1.15f;
            bio.rectTransform.anchorMin = new Vector2(0f, 1f);
            bio.rectTransform.anchorMax = new Vector2(1f, 1f);
            bio.rectTransform.offsetMin = new Vector2(60f, -60f);
            bio.rectTransform.offsetMax = new Vector2(-8f, -30f);

            // 5 维动态 Emoji 彩色渐变进度条 + 精确数值（1:1 Web .pp-bars）
            float[] vals = { cat.mood, cat.craving, cat.toilet, cat.sleepy, cat.play };
            string[] dynEms =
            {
                CatPersonality.GetMoodEmoji(cat.mood),
                CatPersonality.GetCravingEmoji(cat.craving),
                CatPersonality.GetToiletEmoji(cat.toilet),
                CatPersonality.GetSleepyEmoji(cat.sleepy),
                CatPersonality.GetPlayEmoji(cat.play)
            };
            for (int b = 0; b < 5; b++)
            {
                float y = -66f - b * 18.5f;
                var bem = EmojiAtlas.CreateEmojiImage(item.transform, dynEms[b], 12f, "BEm");
                bem.rectTransform.anchorMin = new Vector2(0f, 1f);
                bem.rectTransform.anchorMax = new Vector2(0f, 1f);
                bem.rectTransform.pivot = new Vector2(0f, 1f);
                bem.rectTransform.anchoredPosition = new Vector2(60f, y - 1f);

                var bl = UiSpriteFactory.CreateText("BL", item.transform, BarLabels[b], 10, new Color(0.94f, 0.90f, 0.98f), TextAnchor.MiddleLeft);
                bl.rectTransform.anchorMin = new Vector2(0f, 1f);
                bl.rectTransform.anchorMax = new Vector2(0f, 1f);
                bl.rectTransform.pivot = new Vector2(0f, 1f);
                bl.rectTransform.anchoredPosition = new Vector2(75f, y);
                bl.rectTransform.sizeDelta = new Vector2(26f, 15f);

                var fl = UiSpriteFactory.CreateMaskedBar("Tr", item.transform, new Color(1, 1, 1, 0.14f),
                    UiSpriteFactory.GetGradientBarSprite(BarLeftCols[b], BarRightCols[b]), Color.white, out var tr);
                tr.rectTransform.anchorMin = new Vector2(0f, 1f);
                tr.rectTransform.anchorMax = new Vector2(1f, 1f);
                tr.rectTransform.offsetMin = new Vector2(104f, y - 10.5f);
                tr.rectTransform.offsetMax = new Vector2(-34f, y - 3.5f);
                fl.rectTransform.anchorMax = new Vector2(Mathf.Clamp01(vals[b] / 100f), 1f);

                var bv = UiSpriteFactory.CreateText("BV", item.transform, Mathf.RoundToInt(vals[b]).ToString(), 10, Color.white, TextAnchor.MiddleRight, FontStyle.Bold);
                bv.rectTransform.anchorMin = new Vector2(1f, 1f);
                bv.rectTransform.anchorMax = new Vector2(1f, 1f);
                bv.rectTransform.pivot = new Vector2(1f, 1f);
                bv.rectTransform.anchoredPosition = new Vector2(-6f, y);
                bv.rectTransform.sizeDelta = new Vector2(24f, 15f);
            }
        }
        Canvas.ForceUpdateCanvases();
        LayoutRebuilder.ForceRebuildLayoutImmediate(persBodyContent);
    }

    // ---------- Outfit Panel (1:1 对齐 13_ui_outfit.png) ----------
    void BuildOutfitPanel(Transform parent)
    {
        var card = UiSpriteFactory.CreateImage("OutfitPanel", parent, UiSpriteFactory.CardSprite, ColDarkCard, true);
        card.rectTransform.anchorMin = new Vector2(1f, 0f);
        card.rectTransform.anchorMax = new Vector2(1f, 1f);
        card.rectTransform.pivot = new Vector2(1f, 0.5f);
        card.rectTransform.offsetMin = new Vector2(-356f, 70f);
        card.rectTransform.offsetMax = new Vector2(-10f, -120f);
        outfitRoot = card.gameObject;

        var oHeadIco = EmojiAtlas.CreateEmojiImage(card.transform, "👕", 16f, "OutfitHeadIco");
        oHeadIco.rectTransform.anchorMin = new Vector2(0f, 1f);
        oHeadIco.rectTransform.anchorMax = new Vector2(0f, 1f);
        oHeadIco.rectTransform.pivot = new Vector2(0f, 1f);
        oHeadIco.rectTransform.anchoredPosition = new Vector2(12f, -14f);

        var title = UiSpriteFactory.CreateText("OutfitTitle", card.transform, "猫咪衣橱", 14, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
        title.rectTransform.anchorMin = new Vector2(0f, 1f);
        title.rectTransform.anchorMax = new Vector2(0f, 1f);
        title.rectTransform.pivot = new Vector2(0f, 1f);
        title.rectTransform.anchoredPosition = new Vector2(32f, -10f);
        title.rectTransform.sizeDelta = new Vector2(72f, 24f);

        var badgeBg = UiSpriteFactory.CreateImage("TargetBadge", card.transform, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#4d3826"), false);
        badgeBg.rectTransform.anchorMin = new Vector2(0f, 1f);
        badgeBg.rectTransform.anchorMax = new Vector2(0f, 1f);
        badgeBg.rectTransform.pivot = new Vector2(0f, 1f);
        badgeBg.rectTransform.anchoredPosition = new Vector2(106f, -11f);
        badgeBg.rectTransform.sizeDelta = new Vector2(118f, 22f);
        outfitTargetBadgeTxt = UiSpriteFactory.CreateText("Txt", badgeBg.transform, "当前：全部4只猫", 10, UiSpriteFactory.Hex("#f5be6b"), TextAnchor.MiddleCenter, FontStyle.Bold);
        UiSpriteFactory.StretchFill(outfitTargetBadgeTxt.rectTransform);

        UiSpriteFactory.CreateIconButton("BtnCloseOutfit", card.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#433554"), UiSpriteFactory.CloseIconSprite, Color.white, 12f, () => outfitOpen = false, out var oxBg, out _);
        oxBg.rectTransform.anchorMin = new Vector2(1f, 1f);
        oxBg.rectTransform.anchorMax = new Vector2(1f, 1f);
        oxBg.rectTransform.pivot = new Vector2(1f, 1f);
        oxBg.rectTransform.anchoredPosition = new Vector2(-10f, -10f);
        oxBg.rectTransform.sizeDelta = new Vector2(24f, 24f);

        var scroll = UiSpriteFactory.CreateScrollView("OutfitScroll", card.transform, false, true, out var oContent);
        var sRt = scroll.GetComponent<RectTransform>();
        sRt.anchorMin = Vector2.zero;
        sRt.anchorMax = Vector2.one;
        sRt.offsetMin = new Vector2(10f, 48f);
        sRt.offsetMax = new Vector2(-10f, -42f);

        var glg = oContent.gameObject.AddComponent<GridLayoutGroup>();
        glg.cellSize = new Vector2(154f, 68f);
        glg.spacing = new Vector2(8f, 8f);
        glg.padding = new RectOffset(4, 4, 4, 4);
        var csf = oContent.gameObject.AddComponent<ContentSizeFitter>();
        csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

        var allOutfits = CatOutfitCatalog.All;
        for (int i = 0; i < allOutfits.Length; i++)
        {
            var meta = allOutfits[i];
            string oid = meta.id;
            var btnImg = UiSpriteFactory.CreateImage("Outfit_" + oid, oContent, UiSpriteFactory.SmallCardSprite, UiSpriteFactory.Hex("#2e253d"), true);
            var btn = btnImg.gameObject.AddComponent<Button>();
            btn.targetGraphic = btnImg;
            btn.onClick.AddListener(() => ApplyOutfitToSelection(oid));

            var ico = EmojiAtlas.CreateEmojiImage(btnImg.transform, meta.icon, 24f, "Ico");
            ico.rectTransform.anchorMin = new Vector2(0f, 1f);
            ico.rectTransform.anchorMax = new Vector2(0f, 1f);
            ico.rectTransform.pivot = new Vector2(0f, 1f);
            ico.rectTransform.anchoredPosition = new Vector2(8f, -7f);

            var nm = UiSpriteFactory.CreateText("Name", btnImg.transform, meta.name, 12, Color.white, TextAnchor.UpperLeft, FontStyle.Bold);
            nm.rectTransform.anchorMin = new Vector2(0f, 0.54f);
            nm.rectTransform.anchorMax = new Vector2(1f, 1f);
            nm.rectTransform.offsetMin = new Vector2(36f, 0f);
            nm.rectTransform.offsetMax = new Vector2(-6f, -8f);

            var ds = UiSpriteFactory.CreateText("Desc", btnImg.transform, meta.desc, 10, new Color(0.78f, 0.74f, 0.84f), TextAnchor.UpperLeft);
            ds.rectTransform.anchorMin = new Vector2(0f, 0f);
            ds.rectTransform.anchorMax = new Vector2(1f, 0.56f);
            ds.rectTransform.offsetMin = new Vector2(8f, 4f);
            ds.rectTransform.offsetMax = new Vector2(-6f, 0f);

            outfitCardBgs.Add(btnImg);
            outfitCardIds.Add(oid);
        }

        // 底部两按钮：✨ 四/三猫混搭试穿 | 全部脱下
        UiSpriteFactory.CreateEmojiPillButton("BtnMixOutfits", card.transform, "✨", 14f, "四猫混搭试穿", 12, UiSpriteFactory.Hex("#5c4428"), UiSpriteFactory.Hex("#ffd085"), () =>
        {
            string[] picks = { "bee", "mcd", "star_wizard", "santa", "green_dino", "royal_king", "purple_witch", "mushroom", "toothless", "floral_dress", "reindeer" };
            var cats = RiggedCatController.AllCats;
            for (int i = 0; i < cats.Count; i++)
                if (cats[i] != null && cats[i].gameObject.activeInHierarchy)
                    CatOutfitSystem.Instance?.SetOutfit(cats[i], picks[UnityEngine.Random.Range(0, picks.Length)]);
            RefreshOutfitCards();
            ShowToast(IsMochiGone() ? "已为三只小猫随机混搭新衣服～" : "已为四只小猫随机混搭新衣服～");
        }, out var mixBg, out _, out outfitMixBtnTxt);
        mixBg.rectTransform.anchorMin = new Vector2(0f, 0f);
        mixBg.rectTransform.anchorMax = new Vector2(0.5f, 0f);
        mixBg.rectTransform.offsetMin = new Vector2(10f, 8f);
        mixBg.rectTransform.offsetMax = new Vector2(-4f, 40f);

        UiSpriteFactory.CreatePillButton("BtnClearOutfits", card.transform, "全部脱下", 12, UiSpriteFactory.Hex("#362b44"), Color.white, () =>
        {
            var cats = RiggedCatController.AllCats;
            for (int i = 0; i < cats.Count; i++)
                if (cats[i] != null) CatOutfitSystem.Instance?.ClearOutfit(cats[i]);
            RefreshOutfitCards();
            ShowToast("小猫们已恢复原装毛茸茸模样～");
        }, out var clrBg, out _);
        clrBg.rectTransform.anchorMin = new Vector2(0.5f, 0f);
        clrBg.rectTransform.anchorMax = new Vector2(1f, 0f);
        clrBg.rectTransform.offsetMin = new Vector2(4f, 8f);
        clrBg.rectTransform.offsetMax = new Vector2(-10f, 40f);

        outfitRoot.SetActive(false);
    }

    void ApplyOutfitToSelection(string outfitId)
    {
        var sys = CatOutfitSystem.Ensure();
        if (selectedCatKey == "all")
        {
            var cats = RiggedCatController.AllCats;
            for (int i = 0; i < cats.Count; i++)
                if (cats[i] != null && cats[i].gameObject.activeInHierarchy)
                    sys.SetOutfit(cats[i], outfitId);
        }
        else
        {
            var c = CatAiCoordinator.Instance?.FindCatByKey(selectedCatKey);
            if (c != null) sys.SetOutfit(c, outfitId);
        }
        RefreshOutfitCards();
    }

    void RefreshOutfitCards()
    {
        bool mochiGone = IsMochiGone();
        var activeCat = selectedCatKey == "all" ? GetFocusCat() : CatAiCoordinator.Instance?.FindCatByKey(selectedCatKey);
        outfitTargetBadgeTxt.text = selectedCatKey == "all" ? (mochiGone ? "当前：三猫" : "当前：四猫") : ("当前：" + (activeCat != null ? activeCat.displayName : selectedCatKey));
        if (outfitMixBtnTxt != null) outfitMixBtnTxt.text = mochiGone ? "三猫混搭试穿" : "四猫混搭试穿";
        string wornId = activeCat != null && CatOutfitSystem.Instance != null ? CatOutfitSystem.Instance.GetOutfit(activeCat) : "none";
        for (int i = 0; i < outfitCardIds.Count; i++)
        {
            bool sel = outfitCardIds[i] == wornId;
            outfitCardBgs[i].color = sel ? UiSpriteFactory.Hex("#583f2c") : UiSpriteFactory.Hex("#2e253d");
        }
    }

    // ---------- Decor Mode UI (1:1 复刻 Web .decor-drawer + .decor-side-rail + .item-float-bar) ----------
    void BuildDecorUI(Transform parent)
    {
        var rt = UiSpriteFactory.CreateRect("DecorUIRoot", parent);
        UiSpriteFactory.StretchFill(rt);
        decorUiRoot = rt.gameObject;

        // 底部奶油色玻璃圆角抽屉（外边框 #be9c7a + 内底 #fcf4e9）
        var drawerBorder = UiSpriteFactory.CreateImage("DecorDrawer", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#be9c7a", 0.55f), true);
        decorDrawerRt = drawerBorder.rectTransform;
        decorDrawerRt.anchorMin = new Vector2(0.5f, 0f);
        decorDrawerRt.anchorMax = new Vector2(0.5f, 0f);
        decorDrawerRt.pivot = new Vector2(0.5f, 0f);
        decorDrawerRt.anchoredPosition = new Vector2(0f, 10f);
        decorDrawerRt.sizeDelta = new Vector2(680f, 154f);

        var drawer = UiSpriteFactory.CreateImage("Inner", drawerBorder.transform, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#fcf4e9", 0.96f), false);
        UiSpriteFactory.StretchFill(drawer.rectTransform, 1.5f, 1.5f, 1.5f, 1.5f);

        // 顶部类目胶囊行 + 右上渐变绿「✓ 完成」
        var tabRow = UiSpriteFactory.CreateRect("DecorTabs", drawer.transform);
        tabRow.anchorMin = new Vector2(0f, 1f);
        tabRow.anchorMax = new Vector2(1f, 1f);
        tabRow.offsetMin = new Vector2(8f, -38f);
        tabRow.offsetMax = new Vector2(-74f, -8f);
        var thlg = tabRow.gameObject.AddComponent<HorizontalLayoutGroup>();
        thlg.spacing = 4f;
        thlg.childAlignment = TextAnchor.MiddleLeft;
        thlg.childControlWidth = false;
        thlg.childControlHeight = false;
        thlg.childForceExpandWidth = false;
        thlg.childForceExpandHeight = false;

        string[] cIds = { "all", "cat", "furn", "light", "plant" };
        string[] cNames = { "全部", "猫咪", "家具", "灯光", "植物" };
        string[] cEmojis = { "", "🐾", "🛋️", "💡", "🪴" };
        for (int i = 0; i < cIds.Length; i++)
        {
            string cid = cIds[i];
            Image bg;
            Text tx;
            if (string.IsNullOrEmpty(cEmojis[i]))
            {
                UiSpriteFactory.CreatePillButton("DCat_" + cid, tabRow, cNames[i], 11, Color.white, UiSpriteFactory.Hex("#422e1f"), () =>
                {
                    decorCatFilter = cid;
                    RebuildDecorItems();
                }, out bg, out tx);
                bg.rectTransform.sizeDelta = new Vector2(40f, 25f);
            }
            else
            {
                UiSpriteFactory.CreateEmojiPillButton("DCat_" + cid, tabRow, cEmojis[i], 11f, cNames[i], 11, UiSpriteFactory.Hex("#eadfcc"), UiSpriteFactory.Hex("#654b36"), () =>
                {
                    decorCatFilter = cid;
                    RebuildDecorItems();
                }, out bg, out _, out tx);
                bg.rectTransform.sizeDelta = new Vector2(54f, 25f);
            }
            decorCatBgs.Add(bg);
            decorCatTxts.Add(tx);
            decorCatIds.Add(cid);
        }

        UiSpriteFactory.CreatePillButton("BtnDecorDone", drawer.transform, "✓ 完成", 11, UiSpriteFactory.Hex("#5aa54e"), Color.white, () =>
        {
            if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
        }, out var doneBg, out _);
        doneBg.rectTransform.anchorMin = new Vector2(1f, 1f);
        doneBg.rectTransform.anchorMax = new Vector2(1f, 1f);
        doneBg.rectTransform.pivot = new Vector2(1f, 1f);
        doneBg.rectTransform.anchoredPosition = new Vector2(-8f, -8f);
        doneBg.rectTransform.sizeDelta = new Vector2(60f, 26f);

        // 下方横向家具卡片滚动列表
        var dScroll = UiSpriteFactory.CreateScrollView("DecorScroll", drawer.transform, true, false, out decorItemContent);
        var dsRt = dScroll.GetComponent<RectTransform>();
        dsRt.anchorMin = Vector2.zero;
        dsRt.anchorMax = Vector2.one;
        dsRt.offsetMin = new Vector2(10f, 10f);
        dsRt.offsetMax = new Vector2(-10f, -44f);

        var dhlg = decorItemContent.gameObject.AddComponent<HorizontalLayoutGroup>();
        dhlg.spacing = 8f;
        dhlg.padding = new RectOffset(2, 2, 2, 2);
        dhlg.childAlignment = TextAnchor.MiddleLeft;
        dhlg.childControlWidth = false;
        dhlg.childControlHeight = false;
        var dcsf = decorItemContent.gameObject.AddComponent<ContentSizeFitter>();
        dcsf.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;

        // 右侧竖向奶油工具栏（1:1 Web .decor-side-rail：每按钮上图标下小字！）
        var railBorder = UiSpriteFactory.CreateImage("DecorSideRail", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#b49270", 0.45f), true);
        railBorder.rectTransform.anchorMin = new Vector2(1f, 0.5f);
        railBorder.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        railBorder.rectTransform.pivot = new Vector2(1f, 0.5f);
        railBorder.rectTransform.anchoredPosition = new Vector2(-10f, 18f);
        railBorder.rectTransform.sizeDelta = new Vector2(54f, 294f);

        var rail = UiSpriteFactory.CreateImage("Inner", railBorder.transform, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#fff9f0", 0.95f), false);
        UiSpriteFactory.StretchFill(rail.rectTransform, 1.2f, 1.2f, 1.2f, 1.2f);

        var rvlg = rail.gameObject.AddComponent<VerticalLayoutGroup>();
        rvlg.spacing = 4f;
        rvlg.padding = new RectOffset(5, 5, 6, 6);
        rvlg.childAlignment = TextAnchor.MiddleCenter;
        rvlg.childControlWidth = true;
        rvlg.childControlHeight = true;

        AddDecorRailButton(rail.transform, "↻", "", "旋转", new Color(0, 0, 0, 0), UiSpriteFactory.Hex("#523b29"), () => DecorSystem.Instance?.RotateSelected(45f));
        AddDecorRailButton(rail.transform, "↩", "", "撤销", new Color(0, 0, 0, 0), UiSpriteFactory.Hex("#523b29"), () => DecorSystem.Instance?.Undo());
        AddDecorRailButton(rail.transform, "", "🌙", "昼夜", new Color(0, 0, 0, 0), UiSpriteFactory.Hex("#523b29"), () => RoomManager.Instance?.ToggleNight());
        AddDecorRailButton(rail.transform, "", "🧹", "清空", new Color(0.95f, 0.85f, 0.84f, 0.55f), UiSpriteFactory.Hex("#8f3535"), () => DecorSystem.Instance?.ClearAllItems(true));
        AddDecorRailButton(rail.transform, "", "🏠", "原屋", new Color(0, 0, 0, 0), UiSpriteFactory.Hex("#523b29"), () => DecorSystem.Instance?.ResetToDefaultForCurrentRoom());
        AddDecorRailButton(rail.transform, "", "💾", "保存", UiSpriteFactory.Hex("#5aa54e"), Color.white, () =>
        {
            if (DecorSystem.Instance != null) DecorSystem.Instance.IsDecorMode = false;
            ShowToast("已保存当前房间装修布局");
        });

        // 选中家具时的 3D 世界投影浮动条（✓ / ↻ / ✕）
        var wb = UiSpriteFactory.CreateImage("DecorWorldBar", rt, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#fffaf2", 0.96f), true);
        decorWorldBar = wb.rectTransform;
        decorWorldBar.sizeDelta = new Vector2(118f, 36f);
        var whlg = wb.gameObject.AddComponent<HorizontalLayoutGroup>();
        whlg.spacing = 6f;
        whlg.padding = new RectOffset(6, 6, 4, 4);
        whlg.childControlWidth = true;
        whlg.childControlHeight = true;

        UiSpriteFactory.CreateIconButton("WOk", wb.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#4ea352"), UiSpriteFactory.CheckIconSprite, Color.white, 16f, () => DecorSystem.Instance?.SelectItem(null), out _, out _);
        UiSpriteFactory.CreateIconButton("WRot", wb.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#e09848"), UiSpriteFactory.RotateIconSprite, Color.white, 16f, () => DecorSystem.Instance?.RotateSelected(45f), out _, out _);
        UiSpriteFactory.CreateIconButton("WDel", wb.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#d9534f"), UiSpriteFactory.CloseIconSprite, Color.white, 14f, () => DecorSystem.Instance?.DeleteSelected(), out _, out _);
        decorWorldBar.gameObject.SetActive(false);

        decorUiRoot.SetActive(false);
    }

    static void AddDecorRailButton(Transform parent, string symbolText, string emojiKey, string label, Color bg, Color fg, UnityEngine.Events.UnityAction cb)
    {
        var btnImg = UiSpriteFactory.CreateImage("Rail_" + label, parent, UiSpriteFactory.SmallCardSprite, bg, true);
        var btn = btnImg.gameObject.AddComponent<Button>();
        btn.targetGraphic = btnImg;
        btn.onClick.AddListener(cb);

        if (!string.IsNullOrEmpty(emojiKey))
        {
            var em = EmojiAtlas.CreateEmojiImage(btnImg.transform, emojiKey, 16f, "Ico");
            em.rectTransform.anchorMin = new Vector2(0.5f, 1f);
            em.rectTransform.anchorMax = new Vector2(0.5f, 1f);
            em.rectTransform.pivot = new Vector2(0.5f, 1f);
            em.rectTransform.anchoredPosition = new Vector2(0f, -5f);
        }
        else
        {
            var sym = UiSpriteFactory.CreateText("Sym", btnImg.transform, symbolText, 16, fg, TextAnchor.MiddleCenter, FontStyle.Bold);
            sym.rectTransform.anchorMin = new Vector2(0f, 0.42f);
            sym.rectTransform.anchorMax = new Vector2(1f, 1f);
            sym.rectTransform.offsetMin = Vector2.zero;
            sym.rectTransform.offsetMax = Vector2.zero;
        }

        var lbl = UiSpriteFactory.CreateText("Lbl", btnImg.transform, label, 10, fg, TextAnchor.MiddleCenter, FontStyle.Bold);
        lbl.rectTransform.anchorMin = new Vector2(0f, 0f);
        lbl.rectTransform.anchorMax = new Vector2(1f, 0.46f);
        lbl.rectTransform.offsetMin = Vector2.zero;
        lbl.rectTransform.offsetMax = Vector2.zero;
    }

    void RebuildDecorItems()
    {
        if (decorItemContent == null) return;
        for (int i = 0; i < decorCatIds.Count; i++)
        {
            bool sel = decorCatIds[i] == decorCatFilter;
            decorCatBgs[i].color = sel ? Color.white : UiSpriteFactory.Hex("#eadfcc");
            decorCatTxts[i].color = sel ? UiSpriteFactory.Hex("#422e1f") : UiSpriteFactory.Hex("#654b36");
        }
        for (int i = decorItemContent.childCount - 1; i >= 0; i--)
            Destroy(decorItemContent.GetChild(i).gameObject);

        for (int i = 0; i < DecorSystem.Catalog.Length; i++)
        {
            var meta = DecorSystem.Catalog[i];
            if (decorCatFilter != "all" && meta.category != decorCatFilter) continue;
            string tid = meta.id;

            // 1:1 Web .decor-card：暖棕色细边 #cdb294 + 奶白卡片 #fffcf7
            var tileBorder = UiSpriteFactory.CreateImage("DItem_" + tid, decorItemContent, UiSpriteFactory.SmallCardSprite, UiSpriteFactory.Hex("#cdb294", 0.65f), true);
            tileBorder.rectTransform.sizeDelta = new Vector2(82f, 88f);
            var tile = UiSpriteFactory.CreateImage("Inner", tileBorder.transform, UiSpriteFactory.SmallCardSprite, UiSpriteFactory.Hex("#fffcf7"), false);
            UiSpriteFactory.StretchFill(tile.rectTransform, 1.5f, 1.5f, 1.5f, 1.5f);

            var btn = tileBorder.gameObject.AddComponent<Button>();
            btn.targetGraphic = tile;
            btn.onClick.AddListener(() =>
            {
                var spec = RoomManager.Instance?.ActiveSpec;
                float cx = spec != null ? (spec.bounds.minX + spec.bounds.maxX) * 0.5f : 0f;
                float cz = spec != null ? (spec.bounds.minZ + spec.bounds.maxZ) * 0.5f : 0f;
                DecorSystem.Instance?.AddItem(tid, cx, cz, 0f, true);
                ShowToast($"已摆放「{meta.name}」，拖拽可调整位置");
            });

            var em = EmojiAtlas.CreateEmojiImage(tile.transform, meta.icon, 30f, "EmojiIco");
            em.rectTransform.anchoredPosition = new Vector2(0f, 15f);

            var nm = UiSpriteFactory.CreateText("Name", tile.transform, meta.name, 10, UiSpriteFactory.Hex("#4d3726"), TextAnchor.MiddleCenter, FontStyle.Bold);
            nm.rectTransform.anchorMin = new Vector2(0f, 0f);
            nm.rectTransform.anchorMax = new Vector2(1f, 0.44f);
            nm.rectTransform.offsetMin = new Vector2(3f, 3f);
            nm.rectTransform.offsetMax = new Vector2(-3f, 0f);
        }
    }

    // ---------- World Overlays: Hold Ring, Pet Hand, Cat Bubbles, Room Intro ----------
    void BuildHoldRing(Transform parent)
    {
        var ringBg = UiSpriteFactory.CreateImage("HoldRingBg", parent, UiSpriteFactory.RingSprite, new Color(0.15f, 0.25f, 0.20f, 0.45f), false, Image.Type.Simple);
        holdRingRt = ringBg.rectTransform;
        holdRingRt.anchorMin = Vector2.zero;
        holdRingRt.anchorMax = Vector2.zero;
        holdRingRt.sizeDelta = new Vector2(68f, 68f);

        holdRingFill = UiSpriteFactory.CreateImage("HoldRingFill", ringBg.transform, UiSpriteFactory.RingSprite, UiSpriteFactory.Hex("#3ce882"), false, Image.Type.Filled);
        UiSpriteFactory.StretchFill(holdRingFill.rectTransform);
        holdRingFill.type = Image.Type.Filled;
        holdRingFill.fillMethod = Image.FillMethod.Radial360;
        holdRingFill.fillOrigin = (int)Image.Origin360.Top;
        holdRingFill.fillClockwise = true;
        holdRingFill.fillAmount = 0f;
        holdRingRt.gameObject.SetActive(false);
    }

    void BuildPetHand(Transform parent)
    {
        var img = UiSpriteFactory.CreateImage("PetHandOverlay", parent, UiSpriteFactory.PetHandSprite, Color.white, false, Image.Type.Simple);
        petHandRt = img.rectTransform;
        petHandRt.anchorMin = Vector2.zero;
        petHandRt.anchorMax = Vector2.zero;
        petHandRt.sizeDelta = new Vector2(74f, 74f);
        petHandRt.gameObject.SetActive(false);
    }

    void BuildCatBubbles(Transform parent)
    {
        for (int i = 0; i < 4; i++)
        {
            var bg = UiSpriteFactory.CreateImage("CatBubble_" + i, parent, UiSpriteFactory.PillSprite, new Color(1f, 0.99f, 0.97f, 0.95f), false);
            var rt = bg.rectTransform;
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.zero;
            rt.sizeDelta = new Vector2(40f, 32f);
            var ico = EmojiAtlas.CreateEmojiImage(bg.transform, "👀", 22f, "Ico");
            ico.rectTransform.anchorMin = new Vector2(0.5f, 0.5f);
            ico.rectTransform.anchorMax = new Vector2(0.5f, 0.5f);
            ico.rectTransform.anchoredPosition = Vector2.zero;
            var tx = UiSpriteFactory.CreateText("Txt", bg.transform, "", 13, UiSpriteFactory.Hex("#3a2820"), TextAnchor.MiddleCenter, FontStyle.Bold);
            UiSpriteFactory.StretchFill(tx.rectTransform, 4f, 2f, 4f, 2f);
            rt.gameObject.SetActive(false);
            bubbleSlots.Add(rt);
            bubbleIcons.Add(ico);
            bubbleTexts.Add(tx);
        }
    }

    void BuildRoomIntro(Transform parent)
    {
        var veil = UiSpriteFactory.CreateImage("RoomIntroVeil", parent, null, new Color(0.06f, 0.04f, 0.09f, 0.56f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(veil.rectTransform);
        roomIntroRoot = veil.gameObject;

        var btn = veil.gameObject.AddComponent<Button>();
        btn.transition = Selectable.Transition.None;
        btn.onClick.AddListener(() => GameManager.Instance?.DismissRoomIntro());

        roomIntroTitleTxt = UiSpriteFactory.CreateText("IntroTitle", veil.transform, "圣诞双层小屋", 36, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        roomIntroTitleTxt.rectTransform.anchoredPosition = new Vector2(0f, 38f);
        roomIntroTitleTxt.rectTransform.sizeDelta = new Vector2(760f, 54f);
        var sh = roomIntroTitleTxt.gameObject.AddComponent<Shadow>();
        sh.effectColor = new Color(0, 0, 0, 0.65f);
        sh.effectDistance = new Vector2(0f, -2f);

        var line = UiSpriteFactory.CreateImage("GoldLine", veil.transform, null, UiSpriteFactory.Hex("#e8be74", 0.85f), false, Image.Type.Simple);
        line.rectTransform.anchoredPosition = new Vector2(0f, 2f);
        line.rectTransform.sizeDelta = new Vector2(48f, 2f);

        roomIntroSubTxt = UiSpriteFactory.CreateText("IntroSub", veil.transform, "", 16, new Color(0.98f, 0.95f, 0.92f, 0.96f), TextAnchor.MiddleCenter);
        roomIntroSubTxt.rectTransform.anchoredPosition = new Vector2(0f, -34f);
        roomIntroSubTxt.rectTransform.sizeDelta = new Vector2(760f, 48f);

        var hint = UiSpriteFactory.CreateText("IntroHint", veil.transform, "轻点任意处继续", 12, new Color(0.85f, 0.80f, 0.78f, 0.78f), TextAnchor.MiddleCenter);
        hint.rectTransform.anchoredPosition = new Vector2(0f, -84f);
        hint.rectTransform.sizeDelta = new Vector2(260f, 24f);

        roomIntroRoot.SetActive(false);
    }

    // =========================================================================
    // Per-Frame Update & Sync
    // =========================================================================
    void Update()
    {
        if (canvas == null) return;
        UpdateResponsiveScale(force: false);

        if (toastTimer > 0f) toastTimer = Mathf.Max(0f, toastTimer - Time.unscaledDeltaTime);
        if (flashAlpha > 0f)
        {
            flashAlpha = Mathf.Max(0f, flashAlpha - Time.unscaledDeltaTime * 2.8f);
            flashOverlay.color = new Color(1f, 1f, 1f, flashAlpha);
        }

        bool coverUp = CoverScreen.Instance != null && CoverScreen.Instance.IsCoverVisible;
        hudRoot.gameObject.SetActive(!coverUp);
        if (coverUp) return;

        overlays?.Tick();

        bool inPw = PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsPhotoWallMode;
        bool inFw = FarewellFlow.Instance != null && FarewellFlow.Instance.IsRunning;
        bool inDecor = DecorSystem.Instance != null && DecorSystem.Instance.IsDecorMode;

        normalHudRoot.SetActive(!inPw && !inFw);

        // 音乐胶囊在照片墙模式自动移到右上角，在竖屏模式自动上移至状态条正上方（1:1 对齐 Web 22_mobile_main_port.png）
        if (musicPillRt != null)
        {
            musicPillRt.gameObject.SetActive(!inFw && (overlays == null || !overlays.IsLightboxOpen));
            if (inPw)
            {
                musicPillRt.anchorMin = new Vector2(1f, 1f);
                musicPillRt.anchorMax = new Vector2(1f, 1f);
                musicPillRt.pivot = new Vector2(1f, 1f);
                musicPillRt.anchoredPosition = new Vector2(-14f, -74f);
            }
            else if (lastPortrait)
            {
                musicPillRt.anchorMin = new Vector2(1f, 0f);
                musicPillRt.anchorMax = new Vector2(1f, 0f);
                musicPillRt.pivot = new Vector2(1f, 0f);
                musicPillRt.anchoredPosition = new Vector2(-10f, inDecor ? 168f : 100f);
            }
            else
            {
                musicPillRt.anchorMin = new Vector2(1f, 0f);
                musicPillRt.anchorMax = new Vector2(1f, 0f);
                musicPillRt.pivot = new Vector2(1f, 0f);
                musicPillRt.anchoredPosition = new Vector2(-12f, 14f);
            }
            if (musicSettingsRt != null)
                musicSettingsRt.anchoredPosition = new Vector2(-12f, lastPortrait ? 156f : 70f);
        }
        UpdateMusicPlayerVisuals();

        // 开场房间介绍
        bool showIntro = !inPw && !inFw && GameManager.Instance != null && GameManager.Instance.RoomIntroTimer > 0f;
        roomIntroRoot.SetActive(showIntro);
        if (showIntro)
        {
            roomIntroTitleTxt.text = GameManager.Instance.RoomIntroTitle;
            roomIntroSubTxt.text = GameManager.Instance.RoomIntroSub;
        }

        if (!normalHudRoot.activeSelf)
        {
            holdRingRt.gameObject.SetActive(false);
            petHandRt.gameObject.SetActive(false);
            for (int i = 0; i < bubbleSlots.Count; i++) bubbleSlots[i].gameObject.SetActive(false);
            return;
        }

        UpdateTopBarsVisuals(inDecor);
        UpdateMoodHudVisuals();
        UpdateModeBannerAndDock(inDecor);
        UpdatePanelsAndDecor(inDecor);
        UpdateWorldOverlays();
        if (colliderDebugOn) RefreshColliderDebugVisual(force: false);
    }

    void UpdateResponsiveScale(bool force)
    {
        bool portrait = Screen.height >= Screen.width;
        if (!force && portrait == lastPortrait) return;
        lastPortrait = portrait;
        scaler.referenceResolution = portrait ? new Vector2(390f, 844f) : new Vector2(1280f, 720f);
        scaler.matchWidthOrHeight = portrait ? 0f : 0.5f;

        if (moodCardObj != null)
            moodCardObj.GetComponent<RectTransform>().anchoredPosition = new Vector2(10f, portrait ? -118f : -86f);
        if (moodReopenObj != null)
            moodReopenObj.GetComponent<RectTransform>().anchoredPosition = new Vector2(10f, portrait ? -118f : -86f);
        if (modeBannerObj != null)
        {
            var mRt = modeBannerObj.GetComponent<RectTransform>();
            mRt.anchoredPosition = new Vector2(0f, portrait ? 154f : 96f);
            mRt.sizeDelta = new Vector2(portrait ? 366f : 420f, 34f);
        }
        if (personalityRoot != null)
        {
            personalityRoot.GetComponent<RectTransform>().anchoredPosition = new Vector2(10f, portrait ? -274f : -226f);
            UpdatePersonalityPanelSize();
        }
        if (utilRowRt != null)
            utilRowRt.sizeDelta = new Vector2(portrait ? 370f : 460f, 32f);
        if (statusPillRt != null)
            statusPillRt.sizeDelta = new Vector2(portrait ? 368f : 480f, 28f);
        if (decorDrawerRt != null)
            decorDrawerRt.sizeDelta = new Vector2(portrait ? 366f : 680f, 154f);
    }

    void UpdateTopBarsVisuals(bool inDecor)
    {
        string activeRoom = RoomManager.Instance != null ? RoomManager.Instance.ActiveRoomId : "xmas_duplex";
        for (int i = 0; i < roomBtnIds.Count; i++)
        {
            bool active = roomBtnIds[i] == activeRoom;
            roomBtnBgs[i].color = active ? ColCoralActive : ColDarkBtn;
        }

        bool mochiGone = IsMochiGone();
        if (mashuTabGo != null) mashuTabGo.SetActive(!mochiGone);
        if (mochiGone)
        {
            if (selectedCatKey == "mashu") selectedCatKey = "all";
            if (hudFocusCatKey == "mashu") hudFocusCatKey = "qiqi";
        }

        for (int i = 0; i < catTabKeys.Count; i++)
        {
            if (catTabKeys[i] == "all")
                catTabTxts[i].text = mochiGone ? "三猫" : "四猫";
            bool active = catTabKeys[i] == selectedCatKey;
            catTabBgs[i].color = active ? ColAmberActive : Color.clear;
            catTabTxts[i].color = active ? UiSpriteFactory.Hex("#261608") : new Color(0.95f, 0.92f, 0.98f);
        }

        utilOutfitBg.color = outfitOpen ? ColAmberActive : ColDarkBar;
        utilDecorBg.color = inDecor ? ColAmberActive : ColDarkBar;
        utilColliderBg.color = colliderDebugOn ? ColEmeraldOn : ColDarkBar;
        if (QualityManager.Instance != null) utilQualityTxt.text = "画质:" + QualityManager.TierLabel(QualityManager.Instance.CurrentTier);
        bool isNight = RoomManager.Instance != null && RoomManager.Instance.IsNight;
        if (utilDayNightIcon != null)
            utilDayNightIcon.sprite = EmojiAtlas.GetSprite(isNight ? "🌙" : "☀️");
    }

    RiggedCatController GetFocusCat()
    {
        var c = CatAiCoordinator.Instance?.FindCatByKey(hudFocusCatKey);
        if (c != null && c.gameObject.activeInHierarchy) return c;
        var all = RiggedCatController.AllCats;
        for (int i = 0; i < all.Count; i++)
            if (all[i] != null && all[i].gameObject.activeInHierarchy) return all[i];
        return null;
    }

    void UpdateMoodHudVisuals()
    {
        moodCardObj.SetActive(!moodHudCollapsed);
        moodReopenObj.SetActive(moodHudCollapsed);
        if (moodHudCollapsed) return;

        var cat = GetFocusCat();
        if (cat == null) return;
        var prof = CatPersonality.Get(cat.catKey);
        moodNameTxt.text = cat.displayName;
        moodMbtiTxt.text = prof.mbti;
        moodTraitTxt.text = prof.trait + " ▾";
        if (catAvatars.TryGetValue(cat.catKey, out var av) && av != null) moodAvatarRaw.texture = av;

        string[] dynMoodEm =
        {
            CatPersonality.GetMoodEmoji(cat.mood),
            CatPersonality.GetCravingEmoji(cat.craving),
            CatPersonality.GetToiletEmoji(cat.toilet),
            CatPersonality.GetSleepyEmoji(cat.sleepy),
            CatPersonality.GetPlayEmoji(cat.play)
        };
        for (int i = 0; i < 5; i++)
        {
            if (moodBarIcons[i] != null) moodBarIcons[i].sprite = EmojiAtlas.GetSprite(dynMoodEm[i]);
        }
        float[] vals = { cat.mood, cat.craving, cat.toilet, cat.sleepy, cat.play };
        for (int i = 0; i < 5; i++)
        {
            moodBarFills[i].rectTransform.anchorMax = new Vector2(Mathf.Clamp01(vals[i] / 100f), 1f);
            moodBarVals[i].text = Mathf.RoundToInt(vals[i]).ToString();
        }
    }

    void UpdateMusicPlayerVisuals()
    {
        var mm = MusicManager.Instance;
        if (mm == null) return;
        bool playing = mm.IsActuallyPlaying;
        if (musicPlayIconImg != null) musicPlayIconImg.sprite = playing ? UiSpriteFactory.PauseIconSprite : UiSpriteFactory.PlayIconSprite;
        musicPlayBtnBg.color = playing ? UiSpriteFactory.Hex("#665896") : UiSpriteFactory.Hex("#e58e40");
        string rawTitle = string.IsNullOrEmpty(mm.CurrentTrackTitle) ? "呼噜喵语馆音乐" : mm.CurrentTrackTitle;
        if (rawTitle.Length > 26) rawTitle = rawTitle.Substring(0, 24) + "...";
        musicTitleTxt.text = rawTitle;
        musicSubTxt.text = mm.TrackCount > 0 ? $"{mm.PlaylistLabel} · {mm.CurrentTrackIndex}/{mm.TrackCount}" : mm.PlaylistLabel;
        musicProgressFill.rectTransform.anchorMax = new Vector2(mm.TrackProgress01, 1f);

        musicSettingsRoot.SetActive(musicSettingsOpen && musicPillRt.gameObject.activeSelf);
        if (musicSettingsOpen)
        {
            valMasterTxt.text = mm.MasterVol.ToString();
            valMusicTxt.text = mm.MusicVol.ToString();
            valCatTxt.text = mm.CatVol.ToString();
        }
    }

    void UpdateModeBannerAndDock(bool inDecor)
    {
        bottomDockRoot.SetActive(!inDecor);
        var ai = CatAiCoordinator.Instance;
        string statusMsg = toastTimer > 0f ? toastText : (ai != null ? ai.LastStatusMessage : "");
        if (lastPortrait && statusMsg.Length > 26) statusMsg = statusMsg.Substring(0, 25) + "...";
        statusPillTxt.text = statusMsg;

        bool isPour = ai != null && ai.IsPourMode;
        bool isScoop = ai != null && ai.IsScoopMode;
        bool isPet = ai != null && ai.IsPetMode;
        dockPourBg.color = isPour ? ColAmberActive : ColDarkBtn;
        dockScoopBg.color = isScoop ? ColAmberActive : ColDarkBtn;
        dockPetBg.color = isPet ? ColAmberActive : ColDarkBtn;

        string banner = null;
        if (isPet) banner = "抚摸模式：轻点任意一只猫猫伸手慢慢撸它";
        else if (isPour) banner = "倒猫粮模式：点击房间里的猫粮盆倒满粮";
        else if (isScoop)
        {
            int left = DecorSystem.Instance != null ? DecorSystem.Instance.GetTotalLitterClumps() : 0;
            banner = $"铲屎模式：点击猫砂盆里的结块清理（剩余 {left} 坨）";
        }
        else if (OrbitCameraTouch.Instance != null && OrbitCameraTouch.Instance.followCat != null)
            banner = $"跟随视角：{OrbitCameraTouch.Instance.followCat.displayName}";

        modeBannerObj.SetActive(!string.IsNullOrEmpty(banner) && !inDecor);
        if (modeBannerObj.activeSelf) modeBannerTxt.text = banner;

        // MoodCard keeps clean fixed vertical position below UtilRow in portrait (ModeBanner now sits cleanly above BottomDock!)
        if (moodCardObj != null)
        {
            var mRt = moodCardObj.GetComponent<RectTransform>();
            if (mRt != null)
            {
                float targetY = lastPortrait ? -122f : -86f;
                var p = mRt.anchoredPosition;
                if (Mathf.Abs(p.y - targetY) > 0.5f) mRt.anchoredPosition = new Vector2(p.x, targetY);
            }
        }
    }

    void UpdatePanelsAndDecor(bool inDecor)
    {
        personalityRoot.SetActive(personalityOpen && !inDecor);
        if (personalityOpen && !inDecor)
        {
            var fc = GetFocusCat();
            string rKey = $"{personalityExpandedAll}_{(fc != null ? fc.catKey : "")}_{Mathf.FloorToInt(Time.unscaledTime * 2f)}";
            if (rKey != lastPersRenderKey)
            {
                lastPersRenderKey = rKey;
                RebuildPersonalityBody();
            }
        }

        outfitRoot.SetActive(outfitOpen && !inDecor);
        decorUiRoot.SetActive(inDecor);

        if (inDecor && DecorSystem.Instance != null && DecorSystem.Instance.SelectedItem != null &&
            DecorSystem.Instance.SelectedItem.root != null && Camera.main != null)
        {
            Vector3 wp = DecorSystem.Instance.SelectedItem.root.transform.position + Vector3.up * 0.9f;
            Vector3 sp = Camera.main.WorldToScreenPoint(wp);
            if (sp.z > 0.1f)
            {
                decorWorldBar.gameObject.SetActive(true);
                RectTransformUtility.ScreenPointToLocalPointInRectangle(hudRoot, sp, null, out Vector2 lp);
                float minY = -hudRoot.rect.height * 0.5f + 188f;
                decorWorldBar.anchoredPosition = new Vector2(lp.x, Mathf.Max(lp.y + 24f, minY));
            }
            else decorWorldBar.gameObject.SetActive(false);
        }
        else if (decorWorldBar != null) decorWorldBar.gameObject.SetActive(false);
    }

    void UpdateWorldOverlays()
    {
        var cam = Camera.main;
        // 1. 0.65s 绿色环形长按提猫进度条
        var orb = OrbitCameraTouch.Instance;
        if (orb != null && orb.IsShowingHoldRing)
        {
            holdRingRt.gameObject.SetActive(true);
            holdRingFill.fillAmount = orb.HoldRingProgress01;
            RectTransformUtility.ScreenPointToLocalPointInRectangle(hudRoot, orb.HoldRingScreenPos, null, out Vector2 lp);
            holdRingRt.anchoredPosition = lp + hudRoot.rect.size * 0.5f;
        }
        else holdRingRt.gameObject.SetActive(false);

        // 2. 五指摸头卡通小手（悬停在猫头上方左右轻轻抚摸）
        var ai = CatAiCoordinator.Instance;
        if (ai != null && ai.ActivePetHandCat != null && ai.PetHandTimer > 0f && cam != null)
        {
            Vector3 sp = cam.WorldToScreenPoint(ai.ActivePetHandCat.GetHeadPoint() + Vector3.up * 0.25f);
            if (sp.z > 0.1f)
            {
                petHandRt.gameObject.SetActive(true);
                RectTransformUtility.ScreenPointToLocalPointInRectangle(hudRoot, sp, null, out Vector2 lp);
                float strokeX = Mathf.Sin(Time.unscaledTime * 7.5f) * 20f;
                float strokeY = Mathf.Abs(Mathf.Cos(Time.unscaledTime * 7.5f)) * 8f;
                petHandRt.anchoredPosition = lp + hudRoot.rect.size * 0.5f + new Vector2(strokeX, 24f + strokeY);
                petHandRt.localRotation = Quaternion.Euler(0f, 0f, -strokeX * 0.5f);
            }
            else petHandRt.gameObject.SetActive(false);
        }
        else petHandRt.gameObject.SetActive(false);

        // 3. 猫猫头顶漫画气泡
        var cats = RiggedCatController.AllCats;
        int slot = 0;
        for (int i = 0; i < cats.Count && slot < bubbleSlots.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy || c.bubbleTimer <= 0f || string.IsNullOrEmpty(c.currentBubbleEmoji) || cam == null) continue;
            Vector3 sp = cam.WorldToScreenPoint(c.GetHeadPoint() + Vector3.up * (0.28f * c.ScaleRatio));
            if (sp.z <= 0.1f) continue;
            var rt = bubbleSlots[slot];
            rt.gameObject.SetActive(true);
            RectTransformUtility.ScreenPointToLocalPointInRectangle(hudRoot, sp, null, out Vector2 lp);
            rt.anchoredPosition = lp + hudRoot.rect.size * 0.5f + new Vector2(0f, 18f);
            var emSp = EmojiAtlas.GetSprite(c.currentBubbleEmoji);
            if (emSp != null)
            {
                bubbleIcons[slot].sprite = emSp;
                bubbleIcons[slot].enabled = true;
                bubbleTexts[slot].text = "";
            }
            else
            {
                bubbleIcons[slot].enabled = false;
                bubbleTexts[slot].text = MapBubbleLabel(c.currentBubbleEmoji);
            }
            slot++;
        }
        for (int i = slot; i < bubbleSlots.Count; i++) bubbleSlots[i].gameObject.SetActive(false);
    }

    static string MapBubbleLabel(string raw)
    {
        switch (raw)
        {
            case "👀": return "看!";
            case "😋": return "香~";
            case "🐟": return "饿!";
            case "🚽": return "厕!";
            case "😴": return "Zzz";
            case "🧶": return "玩!";
            case "💖": return "♥";
            case "✨": return "★";
            case "😵": return "晕~";
            case "😏": return "溜~";
            case "💨": return "嗝~";
            case "🎵": return "喵♪";
            case "🐾": return "拎~";
            default: return raw;
        }
    }

    // ---------- 3D Collider Debug Visualizer ----------
    void RefreshColliderDebugVisual(bool force)
    {
        if (!colliderDebugOn)
        {
            if (colliderDebugRoot != null) { Destroy(colliderDebugRoot); colliderDebugRoot = null; }
            return;
        }
        string rid = RoomManager.Instance != null ? RoomManager.Instance.ActiveRoomId : "";
        var obs = HpaPathfinder.Instance != null ? HpaPathfinder.Instance.ActiveObstacles : null;
        int cnt = obs != null ? obs.Count : 0;
        if (!force && colliderDebugRoot != null && colliderDebugRoomId == rid && colliderDebugObsCount == cnt) return;

        if (colliderDebugRoot != null) Destroy(colliderDebugRoot);
        colliderDebugRoomId = rid;
        colliderDebugObsCount = cnt;
        if (obs == null || cnt == 0) return;

        colliderDebugRoot = new GameObject("ColliderDebugOverlays");
        var mat = new Material(Shader.Find("Sprites/Default") ?? Shader.Find("Unlit/Color"));
        mat.color = new Color(0.18f, 0.96f, 0.52f, 0.24f);
        for (int i = 0; i < obs.Count; i++)
        {
            var o = obs[i];
            float h = Mathf.Max(0.15f, o.maxY);
            var go = GameObject.CreatePrimitive(o.isCircle ? PrimitiveType.Cylinder : PrimitiveType.Cube);
            go.transform.SetParent(colliderDebugRoot.transform, false);
            var col = go.GetComponent<Collider>();
            if (col != null) Destroy(col);
            if (o.isCircle)
            {
                go.transform.position = new Vector3(o.x, h * 0.5f, o.z);
                go.transform.localScale = new Vector3(o.r * 2f, h * 0.5f, o.r * 2f);
            }
            else
            {
                go.transform.position = new Vector3((o.minX + o.maxX) * 0.5f, h * 0.5f, (o.minZ + o.maxZ) * 0.5f);
                go.transform.localScale = new Vector3(Mathf.Max(0.1f, o.maxX - o.minX), h, Mathf.Max(0.1f, o.maxZ - o.minZ));
            }
            go.GetComponent<Renderer>().sharedMaterial = mat;
        }
    }

    void OnDestroy()
    {
        if (colliderDebugRoot != null) Destroy(colliderDebugRoot);
    }
}
