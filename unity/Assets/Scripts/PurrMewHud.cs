using System;
using System.Collections.Generic;
using UnityEngine;

// 呼噜喵语馆完整中文移动端/桌面端 HUD：
// 11 房切换 / 4 猫视角与 5 维性格卡 / 换装 31 套 / 装修 23 件（含 9 件新绿植家具）/
// 三歌单音乐播放器 / 3D+2D 照片墙与拍照相册及等比灯箱 / 完整告别仪式（含 60 挽留标签与行李箱尾声）/
// 图鉴 / 房间欢迎横幅 / 悬浮表情气泡 / 性能与猫咪 AI 诊断浮窗
public class PurrMewHud : MonoBehaviour
{
    public static PurrMewHud Instance { get; private set; }

    enum ModalKind { None, Outfit, Decor, Music, Album, Catalog, Debug }

    ModalKind activeModal = ModalKind.None;
    string selectedKey = "all";
    bool furEnabled = true;
    bool showMoodDetail = false;
    string decorCatFilter = "all";
    bool albumTabSnapshots = false;

    Vector2 roomScroll;
    Vector2 outfitScroll;
    Vector2 decorScroll;
    Vector2 albumScroll;
    Vector2 catalogScroll;
    Vector2 a2Scroll;

    // 拍立得留言编辑缓冲（仅分手后空白相册模式）
    string editWallNoteText = "";
    string editWallNoteAuthor = "我";
    string editPhotoNoteBuf = "";
    int editPhotoNoteIdx = -1;

    // 本地拍照闪光反馈
    float flashAlpha;
    string toastText = "";
    float toastTimer;

    Font cjkFont;
    GUIStyle panelStyle;
    GUIStyle modalStyle;
    GUIStyle btnStyle;
    GUIStyle btnActiveStyle;
    GUIStyle btnWarmStyle;
    GUIStyle btnDangerStyle;
    GUIStyle labelStyle;
    GUIStyle labelCenterStyle;
    GUIStyle labelSmallStyle;
    GUIStyle titleStyle;
    GUIStyle titleCenterStyle;
    GUIStyle bubbleStyle;
    GUIStyle introTitleStyle;
    GUIStyle introSubStyle;
    GUIStyle textFieldStyle;

    Texture2D texDarkBg;
    Texture2D texModalBg;
    Texture2D texBtnBg;
    Texture2D texBtnActive;
    Texture2D texBtnWarm;
    Texture2D texBtnDanger;
    Texture2D texCardBg;
    Texture2D texWhite;
    int styleKey = -1;

    readonly Dictionary<string, Texture2D> catAvatars = new Dictionary<string, Texture2D>();
    static readonly List<Rect> s_hudRects = new List<Rect>(16);

    public bool IsModalOpen => activeModal != ModalKind.None ||
                               (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsLightboxOpen) ||
                               (FarewellFlow.Instance != null && FarewellFlow.Instance.IsRunning);

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        CatOutfitSystem.Ensure();

        try
        {
            cjkFont = Font.CreateDynamicFontFromOSFont(
                new[] { "Noto Sans CJK SC", "PingFang SC", "Microsoft YaHei", "微软雅黑", "SimHei", "Droid Sans Fallback", "Arial" }, 28);
        }
        catch { cjkFont = null; }

        string[] keys = { "qiqi", "naiyou", "coco", "mashu" };
        for (int i = 0; i < keys.Length; i++)
        {
            var av = Resources.Load<Texture2D>("UI/avatar_" + keys[i]);
            if (av != null) catAvatars[keys[i]] = av;
        }
    }

    public static bool IsPointerOverHud(Vector2 screenPos)
    {
        if (Instance != null && Instance.IsModalOpen) return true;
        Vector2 guiPos = new Vector2(screenPos.x, Screen.height - screenPos.y);
        for (int i = 0; i < s_hudRects.Count; i++)
            if (s_hudRects[i].Contains(guiPos)) return true;
        return false;
    }

    public static void SelectAndPetCat(RiggedCatController cat)
    {
        if (cat == null) return;
        if (Instance != null) Instance.selectedKey = cat.catKey;
        if (CatAiCoordinator.Instance != null) CatAiCoordinator.Instance.PetCat(cat);
        else cat.SetMode(RiggedCatController.CatMode.Pet, 4.5f);
        if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.FocusCat(cat);
    }

    public void OpenAlbumDirectly()
    {
        SetModal(ModalKind.Album);
    }

    public void ShowToast(string msg, float dur = 2.6f)
    {
        toastText = msg;
        toastTimer = dur;
    }

    void SetModal(ModalKind m)
    {
        if (activeModal == m) m = ModalKind.None;
        if (activeModal == ModalKind.Album && m != ModalKind.Album && PhotoWallSystem.Instance != null)
            PhotoWallSystem.Instance.ExitPhotoWallMode();
        if (activeModal == ModalKind.Decor && m != ModalKind.Decor && DecorSystem.Instance != null)
            DecorSystem.Instance.IsDecorMode = false;

        activeModal = m;

        if (m == ModalKind.Decor && DecorSystem.Instance != null)
            DecorSystem.Instance.IsDecorMode = true;
        if (m == ModalKind.Album && PhotoWallSystem.Instance != null)
        {
            PhotoWallSystem.Instance.EnterPhotoWallMode();
            if (PhotoAlbumData.Instance != null)
            {
                editWallNoteText = PhotoAlbumData.Instance.GetWallNoteText();
                editWallNoteAuthor = PhotoAlbumData.Instance.GetWallNoteAuthor();
            }
        }
    }

    void Update()
    {
        float dt = Time.unscaledDeltaTime;
        if (flashAlpha > 0f) flashAlpha = Mathf.Max(0f, flashAlpha - dt * 2.4f);
        if (toastTimer > 0f) toastTimer = Mathf.Max(0f, toastTimer - dt);

        if (selectedKey == "mashu" && FarewellFlow.Instance != null && FarewellFlow.Instance.IsDone && FarewellFlow.Instance.State.deleteMochi)
            selectedKey = "all";
    }

    Texture2D MakeTex(Color c)
    {
        var t = new Texture2D(1, 1, TextureFormat.RGBA32, false);
        t.SetPixel(0, 0, c);
        t.Apply();
        return t;
    }

    void EnsureStyles(float scale)
    {
        int key = Mathf.RoundToInt(scale * 100f);
        if (styleKey == key && panelStyle != null) return;
        styleKey = key;

        if (texDarkBg == null)
        {
            texDarkBg = MakeTex(new Color(0.11f, 0.09f, 0.14f, 0.80f));
            texModalBg = MakeTex(new Color(0.12f, 0.10f, 0.14f, 0.94f));
            texBtnBg = MakeTex(new Color(0.22f, 0.19f, 0.27f, 0.90f));
            texBtnActive = MakeTex(new Color(0.90f, 0.48f, 0.58f, 0.96f));
            texBtnWarm = MakeTex(new Color(0.86f, 0.56f, 0.34f, 0.96f));
            texBtnDanger = MakeTex(new Color(0.66f, 0.24f, 0.26f, 0.92f));
            texCardBg = MakeTex(new Color(0.19f, 0.16f, 0.22f, 0.95f));
            texWhite = Texture2D.whiteTexture;
        }

        int fs = Mathf.Max(11, Mathf.RoundToInt(13.5f * scale));
        int smallFs = Mathf.Max(10, Mathf.RoundToInt(11.5f * scale));
        int titleFs = Mathf.Max(12, Mathf.RoundToInt(15f * scale));

        panelStyle = new GUIStyle(GUI.skin.box);
        panelStyle.normal.background = texDarkBg;
        panelStyle.normal.textColor = Color.white;
        panelStyle.padding = new RectOffset(6, 6, 5, 5);
        if (cjkFont != null) panelStyle.font = cjkFont;

        modalStyle = new GUIStyle(panelStyle);
        modalStyle.normal.background = texModalBg;

        btnStyle = new GUIStyle(GUI.skin.button);
        btnStyle.normal.background = texBtnBg;
        btnStyle.hover.background = texBtnBg;
        btnStyle.active.background = texBtnActive;
        btnStyle.normal.textColor = new Color(0.97f, 0.96f, 0.98f, 1f);
        btnStyle.hover.textColor = Color.white;
        btnStyle.active.textColor = Color.white;
        btnStyle.alignment = TextAnchor.MiddleCenter;
        btnStyle.wordWrap = true;
        btnStyle.fontSize = fs;
        btnStyle.padding = new RectOffset(4, 4, 2, 2);
        if (cjkFont != null) btnStyle.font = cjkFont;

        btnActiveStyle = new GUIStyle(btnStyle);
        btnActiveStyle.normal.background = texBtnActive;
        btnActiveStyle.hover.background = texBtnActive;
        btnActiveStyle.fontStyle = FontStyle.Bold;

        btnWarmStyle = new GUIStyle(btnStyle);
        btnWarmStyle.normal.background = texBtnWarm;
        btnWarmStyle.hover.background = texBtnWarm;
        btnWarmStyle.fontStyle = FontStyle.Bold;

        btnDangerStyle = new GUIStyle(btnStyle);
        btnDangerStyle.normal.background = texBtnDanger;
        btnDangerStyle.hover.background = texBtnDanger;

        labelStyle = new GUIStyle(GUI.skin.label);
        labelStyle.normal.textColor = new Color(0.97f, 0.95f, 0.96f, 1f);
        labelStyle.alignment = TextAnchor.MiddleLeft;
        labelStyle.wordWrap = true;
        labelStyle.fontSize = fs;
        if (cjkFont != null) labelStyle.font = cjkFont;

        labelCenterStyle = new GUIStyle(labelStyle);
        labelCenterStyle.alignment = TextAnchor.MiddleCenter;

        labelSmallStyle = new GUIStyle(labelStyle);
        labelSmallStyle.fontSize = smallFs;
        labelSmallStyle.normal.textColor = new Color(0.86f, 0.83f, 0.88f, 0.95f);

        titleStyle = new GUIStyle(labelStyle);
        titleStyle.fontStyle = FontStyle.Bold;
        titleStyle.fontSize = titleFs;

        titleCenterStyle = new GUIStyle(titleStyle);
        titleCenterStyle.alignment = TextAnchor.MiddleCenter;

        bubbleStyle = new GUIStyle(labelCenterStyle);
        bubbleStyle.fontSize = Mathf.RoundToInt(22f * scale);

        introTitleStyle = new GUIStyle(titleCenterStyle);
        introTitleStyle.fontSize = Mathf.RoundToInt(22f * scale);
        introTitleStyle.normal.textColor = new Color(1f, 0.97f, 0.92f, 1f);

        introSubStyle = new GUIStyle(labelCenterStyle);
        introSubStyle.fontSize = Mathf.RoundToInt(13.5f * scale);
        introSubStyle.normal.textColor = new Color(0.95f, 0.90f, 0.85f, 0.95f);

        textFieldStyle = new GUIStyle(GUI.skin.textField);
        textFieldStyle.fontSize = fs;
        if (cjkFont != null) textFieldStyle.font = cjkFont;
    }

    RiggedCatController FindCat(string key)
    {
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
            if (cats[i] != null && cats[i].catKey == key) return cats[i];
        return null;
    }

    void OnGUI()
    {
        s_hudRects.Clear();
        if (CoverScreen.Instance != null && CoverScreen.Instance.IsCoverVisible) return;

        float W = Screen.width;
        float H = Screen.height;
        float scale = Mathf.Clamp(Mathf.Min(W / 460f, H / 820f), 0.78f, 2.15f);
        EnsureStyles(scale);

        // 1. 告别仪式全屏接管
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsRunning)
        {
            DrawFarewellOverlay(W, H, scale);
            return;
        }

        // 2. 猫咪悬浮气泡（在 HUD 面板之下绘制）
        DrawCatBubbles(scale);

        // 3. 拍照白闪
        if (flashAlpha > 0.01f)
        {
            Color old = GUI.color;
            GUI.color = new Color(1f, 1f, 1f, flashAlpha);
            GUI.DrawTexture(new Rect(0, 0, W, H), texWhite);
            GUI.color = old;
        }

        float pad = 8f * scale;
        float topSafe = Screen.height - Screen.safeArea.yMax;
        float botSafe = Screen.safeArea.y;
        float leftSafe = Screen.safeArea.x;
        float usableW = Screen.safeArea.width - pad * 2f;

        // 4. 顶部控制栏（Row 1: 11 房横滑条；Row 2: 猫视角；Row 3: 功能工具栏）
        float btnH = 31f * scale;
        float gap = 4f * scale;
        float topH = btnH * 3f + gap * 2f + 12f * scale;
        Rect topRect = new Rect(leftSafe + pad, topSafe + pad, usableW, topH);
        s_hudRects.Add(topRect);
        GUI.Box(topRect, GUIContent.none, panelStyle);

        float rx = topRect.x + 6f * scale;
        float rw = topRect.width - 12f * scale;
        float y1 = topRect.y + 6f * scale;
        DrawRoomBar(new Rect(rx, y1, rw, btnH), scale, gap);

        float y2 = y1 + btnH + gap;
        DrawCatTabs(new Rect(rx, y2, rw, btnH), scale, gap);

        float y3 = y2 + btnH + gap;
        DrawToolBar(new Rect(rx, y3, rw, btnH), scale, gap);

        // 5. 房间欢迎横幅
        if (GameManager.Instance != null && GameManager.Instance.RoomIntroTimer > 0f)
        {
            DrawRoomIntroBanner(W, topRect.yMax + 8f * scale, scale);
        }

        // 6. 选中猫咪 5 维性格/需求卡
        var selCat = selectedKey == "all" ? null : FindCat(selectedKey);
        if (selCat != null && activeModal == ModalKind.None)
        {
            DrawCatMoodCard(selCat, leftSafe + pad, topRect.yMax + 6f * scale, Mathf.Min(usableW, 330f * scale), scale);
        }

        // 7. 底部交互栏（非模态遮挡时或装修精简条）
        float dockH = (24f + btnH * 2f + 14f) * scale;
        Rect dockRect = new Rect(leftSafe + pad, H - botSafe - pad - dockH, usableW, dockH);
        if (activeModal == ModalKind.None)
        {
            s_hudRects.Add(dockRect);
            DrawBottomDock(dockRect, selCat, scale, btnH, gap);
        }

        // 8. 轻提示 Toast
        if (toastTimer > 0f && !string.IsNullOrEmpty(toastText))
        {
            float tw = Mathf.Min(usableW, 340f * scale);
            float th = 34f * scale;
            Rect tr = new Rect((W - tw) * 0.5f, dockRect.y - th - 8f * scale, tw, th);
            GUI.Box(tr, GUIContent.none, modalStyle);
            GUI.Label(tr, toastText, labelCenterStyle);
        }

        // 9. 当前打开的面板 / 模态框
        float modalTop = topRect.yMax + 6f * scale;
        float modalAvailH = H - botSafe - pad - modalTop;
        switch (activeModal)
        {
            case ModalKind.Outfit: DrawOutfitPanel(leftSafe + pad, modalTop, usableW, modalAvailH, scale); break;
            case ModalKind.Decor: DrawDecorDrawer(leftSafe + pad, modalTop, usableW, modalAvailH, scale); break;
            case ModalKind.Music: DrawMusicModal(W, H, scale); break;
            case ModalKind.Album: DrawAlbumModal(leftSafe + pad, modalTop, usableW, modalAvailH, scale); break;
            case ModalKind.Catalog: DrawCatalogModal(leftSafe + pad, modalTop, usableW, modalAvailH, scale); break;
            case ModalKind.Debug: DrawDebugPanel(leftSafe + pad, modalTop, usableW, modalAvailH, scale); break;
        }

        // 10. 照片全屏等比灯箱（覆盖在相册之上）
        if (PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsLightboxOpen)
        {
            DrawPhotoLightbox(W, H, scale);
        }
    }

    void DrawRoomBar(Rect r, float scale, float gap)
    {
        var catalog = RoomDefinitions.Catalog;
        string curId = RoomManager.Instance != null ? RoomManager.Instance.ActiveRoomId : "xmas_duplex";
        float pillW = 86f * scale;
        float contentW = catalog.Length * (pillW + gap);
        roomScroll = GUI.BeginScrollView(r, roomScroll, new Rect(0, 0, contentW, r.height - 2f), false, false, GUIStyle.none, GUIStyle.none);
        for (int i = 0; i < catalog.Length; i++)
        {
            var sp = catalog[i];
            Rect pr = new Rect(i * (pillW + gap), 0, pillW, r.height);
            bool active = sp.id == curId;
            if (GUI.Button(pr, sp.shortLabel, active ? btnActiveStyle : btnStyle))
            {
                if (GameManager.Instance != null) GameManager.Instance.SwitchRoom(sp.id, true);
                selectedKey = "all";
            }
        }
        GUI.EndScrollView();
    }

    void DrawCatTabs(Rect r, float scale, float gap)
    {
        bool hideMashu = FarewellFlow.Instance != null && FarewellFlow.Instance.IsDone && FarewellFlow.Instance.State.deleteMochi;
        var keys = new List<string>(5) { "all", "qiqi", "naiyou", "coco" };
        var labels = new List<string>(5) { "全景", "七七", "奶油", "coco" };
        if (!hideMashu) { keys.Add("mashu"); labels.Add("麻薯"); }

        float bw = (r.width - gap * (keys.Count - 1)) / keys.Count;
        for (int i = 0; i < keys.Count; i++)
        {
            Rect br = new Rect(r.x + i * (bw + gap), r.y, bw, r.height);
            bool active = selectedKey == keys[i];
            if (GUI.Button(br, labels[i], active ? btnActiveStyle : btnStyle))
            {
                selectedKey = keys[i];
                if (OrbitCameraTouch.Instance != null)
                {
                    if (selectedKey == "all") OrbitCameraTouch.Instance.ApplyDefaultOverview(false);
                    else OrbitCameraTouch.Instance.FocusCat(FindCat(selectedKey), false);
                }
            }
        }
    }

    void DrawToolBar(Rect r, float scale, float gap)
    {
        int count = 8;
        float bw = (r.width - gap * (count - 1)) / count;
        bool isNight = RoomManager.Instance != null && RoomManager.Instance.IsNight;
        string qLabel = QualityManager.Instance != null ? QualityManager.TierLabel(QualityManager.Instance.CurrentTier) : "中";

        int idx = 0;
        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), isNight ? "🌙夜" : "☀️日", isNight ? btnActiveStyle : btnStyle))
            RoomManager.Instance?.ToggleDayNight();

        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), "画质:" + qLabel, btnStyle))
        {
            if (QualityManager.Instance != null)
            {
                var t = QualityManager.Instance.CycleTier();
                ShowToast("画质已切换为：" + QualityManager.TierLabel(t));
            }
        }

        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), "🎵音乐", activeModal == ModalKind.Music ? btnActiveStyle : btnStyle))
            SetModal(ModalKind.Music);

        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), "👕换装", activeModal == ModalKind.Outfit ? btnActiveStyle : btnStyle))
            SetModal(ModalKind.Outfit);

        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), "🛋️装修", activeModal == ModalKind.Decor ? btnActiveStyle : btnStyle))
            SetModal(ModalKind.Decor);

        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), "🖼️相册", activeModal == ModalKind.Album ? btnActiveStyle : btnStyle))
            SetModal(ModalKind.Album);

        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), "📖图鉴", activeModal == ModalKind.Catalog ? btnActiveStyle : btnStyle))
            SetModal(ModalKind.Catalog);

        if (GUI.Button(new Rect(r.x + (bw + gap) * idx++, r.y, bw, r.height), "🔍诊断", activeModal == ModalKind.Debug ? btnActiveStyle : btnStyle))
            SetModal(ModalKind.Debug);
    }

    void DrawRoomIntroBanner(float W, float y, float scale)
    {
        float t = GameManager.Instance.RoomIntroTimer;
        float a = Mathf.Clamp01(Mathf.Min(t, (4.6f - t) * 2.5f));
        float bw = Mathf.Min(W - 36f * scale, 360f * scale);
        float bh = 74f * scale;
        Rect r = new Rect((W - bw) * 0.5f, y, bw, bh);
        Color old = GUI.color;
        GUI.color = new Color(1f, 1f, 1f, a);
        GUI.Box(r, GUIContent.none, modalStyle);
        GUI.Label(new Rect(r.x + 10f, r.y + 10f * scale, r.width - 20f, 30f * scale), GameManager.Instance.RoomIntroTitle, introTitleStyle);
        GUI.Label(new Rect(r.x + 10f, r.y + 42f * scale, r.width - 20f, 24f * scale), GameManager.Instance.RoomIntroSub, introSubStyle);
        if (GUI.Button(r, GUIContent.none, GUIStyle.none)) GameManager.Instance.DismissRoomIntro();
        GUI.color = old;
    }

    void DrawCatBubbles(float scale)
    {
        var cam = Camera.main;
        if (cam == null) return;
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            var c = cats[i];
            if (c == null || !c.gameObject.activeInHierarchy || c.bubbleTimer <= 0f || string.IsNullOrEmpty(c.currentBubbleEmoji)) continue;
            Vector3 sp = cam.WorldToScreenPoint(c.transform.position + Vector3.up * (0.95f * c.ScaleRatio));
            if (sp.z < 0.1f) continue;
            float sz = 36f * scale;
            Rect br = new Rect(sp.x - sz * 0.5f, Screen.height - sp.y - sz, sz, sz);
            GUI.Label(br, c.currentBubbleEmoji, bubbleStyle);
        }
    }

    void DrawCatMoodCard(RiggedCatController cat, float x, float y, float w, float scale)
    {
        var prof = CatPersonality.Get(cat.catKey);
        float h = showMoodDetail ? 204f * scale : 62f * scale;
        Rect r = new Rect(x, y, w, h);
        s_hudRects.Add(r);
        GUI.Box(r, GUIContent.none, panelStyle);

        float avSz = 44f * scale;
        if (catAvatars.TryGetValue(cat.catKey, out Texture2D av) && av != null)
            GUI.DrawTexture(new Rect(r.x + 8f * scale, r.y + 8f * scale, avSz, avSz), av, ScaleMode.ScaleToFit);

        float tx = r.x + avSz + 16f * scale;
        float tw = r.width - avSz - 74f * scale;
        GUI.Label(new Rect(tx, r.y + 6f * scale, tw, 22f * scale), $"{cat.displayName}  [{prof.mbti} · {prof.trait}]", titleStyle);
        GUI.Label(new Rect(tx, r.y + 28f * scale, tw, 24f * scale), $"状态: {cat.GetActivityText()}  |  心情 {Mathf.RoundToInt(cat.mood)}", labelSmallStyle);

        if (GUI.Button(new Rect(r.xMax - 54f * scale, r.y + 12f * scale, 46f * scale, 32f * scale), showMoodDetail ? "收起" : "详情", btnStyle))
            showMoodDetail = !showMoodDetail;

        if (!showMoodDetail) return;

        float by = r.y + 58f * scale;
        GUI.Label(new Rect(r.x + 8f * scale, by, r.width - 16f * scale, 30f * scale), prof.desc, labelSmallStyle);
        by += 32f * scale;
        DrawNeedBar(r.x + 8f * scale, by, r.width - 16f * scale, 20f * scale, "💖 心情", cat.mood, new Color(0.95f, 0.48f, 0.62f), $"{Mathf.RoundToInt(cat.mood)}/100");
        by += 22f * scale;
        DrawNeedBar(r.x + 8f * scale, by, r.width - 16f * scale, 20f * scale, "🥣 馋意", cat.craving, new Color(0.96f, 0.68f, 0.30f), CatPersonality.CravingLabel(cat.craving));
        by += 22f * scale;
        DrawNeedBar(r.x + 8f * scale, by, r.width - 16f * scale, 20f * scale, "🚽 便意", cat.toilet, new Color(0.54f, 0.78f, 0.56f), CatPersonality.ToiletLabel(cat.toilet));
        by += 22f * scale;
        DrawNeedBar(r.x + 8f * scale, by, r.width - 16f * scale, 20f * scale, "😴 困意", cat.sleepy, new Color(0.56f, 0.66f, 0.94f), CatPersonality.SleepyLabel(cat.sleepy));
        by += 22f * scale;
        DrawNeedBar(r.x + 8f * scale, by, r.width - 16f * scale, 20f * scale, "🧶 玩心", cat.play, new Color(0.84f, 0.56f, 0.92f), CatPersonality.PlayLabel(cat.play));
    }

    void DrawNeedBar(float x, float y, float w, float h, string name, float val, Color fill, string desc)
    {
        float nw = w * 0.24f;
        float bw = w * 0.30f;
        GUI.Label(new Rect(x, y, nw, h), name, labelSmallStyle);
        Rect bg = new Rect(x + nw, y + h * 0.28f, bw, h * 0.44f);
        Color old = GUI.color;
        GUI.color = new Color(1, 1, 1, 0.16f);
        GUI.DrawTexture(bg, texWhite);
        GUI.color = fill;
        GUI.DrawTexture(new Rect(bg.x, bg.y, bg.width * Mathf.Clamp01(val / 100f), bg.height), texWhite);
        GUI.color = old;
        GUI.Label(new Rect(bg.xMax + 6f, y, w - nw - bw - 6f, h), desc, labelSmallStyle);
    }

    void DrawBottomDock(Rect dockRect, RiggedCatController selCat, float scale, float btnH, float gap)
    {
        GUI.Box(dockRect, GUIContent.none, panelStyle);

        string roomName = RoomManager.Instance?.ActiveSpec?.label ?? "呼噜喵语馆";
        string status = CatAiCoordinator.Instance != null ? CatAiCoordinator.Instance.LastStatusMessage : (roomName + " · 轻点小猫摸头，长按拎起放高处");
        GUI.Label(new Rect(dockRect.x + 8f * scale, dockRect.y + 4f * scale, dockRect.width - 16f * scale, 22f * scale), status, labelSmallStyle);

        float bw = (dockRect.width - 12f * scale - gap * 3f) / 4f;
        float r1y = dockRect.y + 28f * scale;
        float r2y = r1y + btnH + gap;
        float bx = dockRect.x + 6f * scale;

        if (GUI.Button(new Rect(bx, r1y, bw, btnH), "🥣 倒猫粮", btnWarmStyle))
            CatAiCoordinator.Instance?.PourFoodAndCallCats();

        if (GUI.Button(new Rect(bx + (bw + gap), r1y, bw, btnH), "🧹 铲屎", btnStyle))
            CatAiCoordinator.Instance?.ScoopLitterAndReward();

        if (GUI.Button(new Rect(bx + (bw + gap) * 2f, r1y, bw, btnH), "🖐️ 摸头", btnStyle))
        {
            var target = selCat ?? FindFirstActiveCat();
            if (target != null) SelectAndPetCat(target);
        }

        if (GUI.Button(new Rect(bx + (bw + gap) * 3f, r1y, bw, btnH), "🏐 踢球", btnStyle))
        {
            if (ToyBallSystem.Instance != null)
            {
                float ang = UnityEngine.Random.Range(0f, Mathf.PI * 2f);
                ToyBallSystem.Instance.GiveImpulse(new Vector3(Mathf.Cos(ang) * 4.2f, 1.5f, Mathf.Sin(ang) * 4.2f));
                ShowToast("🏐 沙滩球滚起来啦！看看哪只猫会冲过去追球～");
            }
        }

        if (GUI.Button(new Rect(bx, r2y, bw, btnH), "📷 拍照", btnStyle))
        {
            if (SnapshotAlbum.Instance != null)
            {
                var sh = SnapshotAlbum.Instance.CaptureCamera(Camera.main, roomName);
                flashAlpha = 0.85f;
                ShowToast(sh != null ? $"📸 已保存至拍照相册（共 {SnapshotAlbum.Instance.Count} 张）" : "拍照失败，请重试");
            }
        }

        if (GUI.Button(new Rect(bx + (bw + gap), r2y, bw, btnH), "🛏️ 睡觉", btnStyle))
            CatAiCoordinator.Instance?.DirectCatsToAction("sleep", selCat);

        if (GUI.Button(new Rect(bx + (bw + gap) * 2f, r2y, bw, btnH), "🧶 玩耍", btnStyle))
            CatAiCoordinator.Instance?.DirectCatsToAction("play", selCat);

        if (GUI.Button(new Rect(bx + (bw + gap) * 3f, r2y, bw, btnH), selCat != null ? "🔊 呼唤" : "🏠 全景", btnStyle))
        {
            if (selCat != null) CatAiCoordinator.Instance?.DirectCatsToAction("call", selCat);
            else OrbitCameraTouch.Instance?.ApplyDefaultOverview(false);
        }
    }

    RiggedCatController FindFirstActiveCat()
    {
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
            if (cats[i] != null && cats[i].gameObject.activeInHierarchy) return cats[i];
        return null;
    }

    // ==================== 1. 衣橱 31 套换装 ====================
    void DrawOutfitPanel(float x, float y, float w, float h, float scale)
    {
        CatOutfitSystem.Ensure();
        float pw = Mathf.Min(380f * scale, w);
        float ph = Mathf.Min(h, 460f * scale);
        Rect panel = new Rect(x + (w - pw) * 0.5f, y, pw, ph);
        s_hudRects.Add(panel);
        GUI.Box(panel, GUIContent.none, modalStyle);

        string targetLabel = selectedKey == "all" ? "当前：四猫" : ("当前：" + (FindCat(selectedKey)?.displayName ?? selectedKey));
        GUI.Label(new Rect(panel.x + 10f * scale, panel.y + 8f * scale, panel.width - 96f * scale, 26f * scale), "👕 猫咪衣橱 (31套) · " + targetLabel, titleStyle);
        if (GUI.Button(new Rect(panel.xMax - 82f * scale, panel.y + 6f * scale, 44f * scale, 26f * scale), furEnabled ? "毛ON" : "毛OFF", furEnabled ? btnActiveStyle : btnStyle))
        {
            furEnabled = !furEnabled;
            for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
                RiggedCatController.AllCats[i]?.SetFurEnabled(furEnabled);
        }
        if (GUI.Button(new Rect(panel.xMax - 34f * scale, panel.y + 6f * scale, 28f * scale, 26f * scale), "✕", btnStyle))
            SetModal(ModalKind.None);

        float gridTop = panel.y + 38f * scale;
        float footH = 42f * scale;
        Rect gridView = new Rect(panel.x + 8f * scale, gridTop, panel.width - 16f * scale, panel.height - 46f * scale - footH);

        var entries = CatOutfitCatalog.All;
        int cols = 3;
        float gap = 6f * scale;
        float cardW = (gridView.width - 14f * scale - gap * (cols - 1)) / cols;
        float cardH = 48f * scale;
        int rows = (entries.Length + cols - 1) / cols;
        outfitScroll = GUI.BeginScrollView(gridView, outfitScroll, new Rect(0, 0, gridView.width - 14f * scale, rows * (cardH + gap)), false, true);

        string curId = null;
        if (selectedKey != "all")
        {
            var c = FindCat(selectedKey);
            if (c != null && CatOutfitSystem.Instance != null) curId = CatOutfitSystem.Instance.GetOutfit(c);
        }

        for (int i = 0; i < entries.Length; i++)
        {
            int col = i % cols, row = i / cols;
            Rect card = new Rect(col * (cardW + gap), row * (cardH + gap), cardW, cardH);
            bool active = curId != null && curId == entries[i].id;
            if (GUI.Button(card, entries[i].icon + "\n" + entries[i].name, active ? btnActiveStyle : btnStyle))
                ApplyOutfit(entries[i].id);
        }
        GUI.EndScrollView();

        float fy = panel.yMax - footH + 4f * scale;
        float halfW = (panel.width - 22f * scale) * 0.5f;
        if (GUI.Button(new Rect(panel.x + 8f * scale, fy, halfW, 32f * scale), "✨ 四猫混搭试穿", btnWarmStyle)) MixOutfits();
        if (GUI.Button(new Rect(panel.x + 14f * scale + halfW, fy, halfW, 32f * scale), "全部脱下", btnStyle)) ApplyOutfit("none");
    }

    void ApplyOutfit(string outfitId)
    {
        var sys = CatOutfitSystem.Ensure();
        if (selectedKey == "all")
        {
            for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
            {
                var c = RiggedCatController.AllCats[i];
                if (c == null) continue;
                sys.SetOutfit(c, outfitId);
                c.currentOutfitId = outfitId;
            }
        }
        else
        {
            var c = FindCat(selectedKey);
            if (c != null) { sys.SetOutfit(c, outfitId); c.currentOutfitId = outfitId; }
        }
    }

    void MixOutfits()
    {
        var sys = CatOutfitSystem.Ensure();
        var all = CatOutfitCatalog.All;
        for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
        {
            var c = RiggedCatController.AllCats[i];
            if (c == null) continue;
            int idx = 1 + ((i * 7) % (all.Length - 1));
            sys.SetOutfit(c, all[idx].id);
            c.currentOutfitId = all[idx].id;
        }
    }

    // ==================== 2. 装修系统抽屉（含全部 9 件新植物/家具） ====================
    void DrawDecorDrawer(float x, float y, float w, float h, float scale)
    {
        if (DecorSystem.Instance == null) return;
        float ph = Mathf.Min(280f * scale, h * 0.55f);
        Rect panel = new Rect(x, y + h - ph, w, ph);
        s_hudRects.Add(panel);
        GUI.Box(panel, GUIContent.none, modalStyle);

        GUI.Label(new Rect(panel.x + 10f * scale, panel.y + 6f * scale, panel.width - 140f * scale, 24f * scale),
            $"🛋️ 房间装修（已放 {DecorSystem.Instance.Items.Count} 件 · 轻点地面移动选中物品）", titleStyle);
        if (GUI.Button(new Rect(panel.xMax - 122f * scale, panel.y + 5f * scale, 42f * scale, 26f * scale), "撤销", btnStyle))
            DecorSystem.Instance.Undo();
        if (GUI.Button(new Rect(panel.xMax - 76f * scale, panel.y + 5f * scale, 42f * scale, 26f * scale), "清空", btnDangerStyle))
            DecorSystem.Instance.ClearAllItems(true);
        if (GUI.Button(new Rect(panel.xMax - 30f * scale, panel.y + 5f * scale, 24f * scale, 26f * scale), "✕", btnStyle))
            SetModal(ModalKind.None);

        // 选中物体浮动操作栏
        var sel = DecorSystem.Instance.SelectedItem;
        if (sel != null && sel.root != null)
        {
            float barH = 34f * scale;
            Rect bar = new Rect(panel.x, panel.y - barH - 6f * scale, panel.width, barH);
            s_hudRects.Add(bar);
            GUI.Box(bar, GUIContent.none, modalStyle);
            GUI.Label(new Rect(bar.x + 8f * scale, bar.y + 4f * scale, bar.width * 0.34f, 26f * scale),
                "选中: " + sel.meta.icon + sel.meta.name, labelSmallStyle);
            float obw = (bar.width * 0.62f - 16f * scale) / 4f;
            float ox = bar.x + bar.width * 0.36f;
            if (GUI.Button(new Rect(ox, bar.y + 3f * scale, obw, 28f * scale), "↻ 旋转", btnWarmStyle))
                DecorSystem.Instance.RotateSelected(45f);
            if (GUI.Button(new Rect(ox + (obw + 4f * scale), bar.y + 3f * scale, obw, 28f * scale), "◀ 移", btnStyle))
            {
                var p = sel.root.transform.position;
                DecorSystem.Instance.MoveSelected(p.x - 0.3f, p.z);
            }
            if (GUI.Button(new Rect(ox + (obw + 4f * scale) * 2f, bar.y + 3f * scale, obw, 28f * scale), "移 ▶", btnStyle))
            {
                var p = sel.root.transform.position;
                DecorSystem.Instance.MoveSelected(p.x + 0.3f, p.z);
            }
            if (GUI.Button(new Rect(ox + (obw + 4f * scale) * 3f, bar.y + 3f * scale, obw, 28f * scale), "🗑️删", btnDangerStyle))
                DecorSystem.Instance.DeleteSelected();
        }

        // 分类标签
        string[] cats = { "all", "cat", "furn", "light", "plant" };
        string[] cNames = { "全部(23)", "猫咪", "家具", "灯光", "绿植(7)" };
        float cy = panel.y + 34f * scale;
        float cbw = (panel.width - 16f * scale - 4f * scale * 4f) / 5f;
        for (int i = 0; i < cats.Length; i++)
        {
            Rect cr = new Rect(panel.x + 8f * scale + i * (cbw + 4f * scale), cy, cbw, 26f * scale);
            if (GUI.Button(cr, cNames[i], decorCatFilter == cats[i] ? btnActiveStyle : btnStyle))
                decorCatFilter = cats[i];
        }

        // 物品网格
        var filtered = new List<DecorSystem.CatalogMeta>();
        for (int i = 0; i < DecorSystem.Catalog.Length; i++)
            if (decorCatFilter == "all" || DecorSystem.Catalog[i].category == decorCatFilter)
                filtered.Add(DecorSystem.Catalog[i]);

        Rect view = new Rect(panel.x + 8f * scale, cy + 32f * scale, panel.width - 16f * scale, panel.yMax - (cy + 38f * scale));
        int cols = Screen.width >= Screen.height ? 5 : 3;
        float gap = 5f * scale;
        float cw = (view.width - 14f * scale - gap * (cols - 1)) / cols;
        float ch = 46f * scale;
        int rows = (filtered.Count + cols - 1) / cols;
        decorScroll = GUI.BeginScrollView(view, decorScroll, new Rect(0, 0, view.width - 14f * scale, rows * (ch + gap)), false, true);
        for (int i = 0; i < filtered.Count; i++)
        {
            var m = filtered[i];
            int col = i % cols, row = i / cols;
            Rect cr = new Rect(col * (cw + gap), row * (ch + gap), cw, ch);
            if (GUI.Button(cr, m.icon + "\n" + m.name, btnStyle))
            {
                var spec = RoomManager.Instance?.ActiveSpec;
                float cx = spec != null ? (spec.bounds.minX + spec.bounds.maxX) * 0.5f : 0f;
                float cz = spec != null ? (spec.bounds.minZ + spec.bounds.maxZ) * 0.5f : 0f;
                if (HpaPathfinder.Instance != null && HpaPathfinder.Instance.GetRandomWalkablePoint(cx, cz, 0.3f, out Vector2 spot))
                {
                    cx = spot.x; cz = spot.y;
                }
                DecorSystem.Instance.AddItem(m.id, cx, cz, 0f, true);
                ShowToast($"已放置 {m.icon} {m.name}（可轻点地板移动位置）");
            }
        }
        GUI.EndScrollView();
    }

    // ==================== 3. 音乐播放器 ====================
    void DrawMusicModal(float W, float H, float scale)
    {
        if (MusicManager.Instance == null) return;
        float pw = Mathf.Min(360f * scale, W - 28f * scale);
        float ph = 290f * scale;
        Rect panel = new Rect((W - pw) * 0.5f, (H - ph) * 0.5f, pw, ph);
        s_hudRects.Add(panel);
        GUI.Box(panel, GUIContent.none, modalStyle);

        GUI.Label(new Rect(panel.x + 12f * scale, panel.y + 10f * scale, panel.width - 52f * scale, 26f * scale), "🎵 音乐与音量设置", titleStyle);
        if (GUI.Button(new Rect(panel.xMax - 36f * scale, panel.y + 8f * scale, 28f * scale, 26f * scale), "✕", btnStyle))
            SetModal(ModalKind.None);

        var mm = MusicManager.Instance;
        string modeLabel = mm.Mode == MusicManager.PlaylistMode.Christmas ? "🎄 圣诞小屋歌单"
            : (mm.Mode == MusicManager.PlaylistMode.Album || mm.Mode == MusicManager.PlaylistMode.Farewell ? "🎞️ 回忆歌单" : "☕ 猫咖日常歌单");
        GUI.Label(new Rect(panel.x + 12f * scale, panel.y + 44f * scale, panel.width - 24f * scale, 22f * scale), modeLabel, labelSmallStyle);
        GUI.Label(new Rect(panel.x + 12f * scale, panel.y + 66f * scale, panel.width - 24f * scale, 26f * scale), "♪ " + mm.CurrentTrackTitle, titleStyle);

        float bw = (panel.width - 32f * scale) * 0.5f;
        if (GUI.Button(new Rect(panel.x + 12f * scale, panel.y + 98f * scale, bw, 34f * scale), mm.IsUserPaused ? "▶ 继续播放" : "⏸ 暂停音乐", btnWarmStyle))
            mm.TogglePlayPause();
        if (GUI.Button(new Rect(panel.x + 20f * scale + bw, panel.y + 98f * scale, bw, 34f * scale), "⏭ 下一首", btnStyle))
            mm.NextTrack();

        float sy = panel.y + 146f * scale;
        int mVol = mm.MasterVol, muVol = mm.MusicVol, cVol = mm.CatVol;
        int nm = DrawVolumeSlider(panel.x + 12f * scale, sy, panel.width - 24f * scale, 36f * scale, "总音量", mVol);
        int nmu = DrawVolumeSlider(panel.x + 12f * scale, sy + 42f * scale, panel.width - 24f * scale, 36f * scale, "背景音乐", muVol);
        int nc = DrawVolumeSlider(panel.x + 12f * scale, sy + 84f * scale, panel.width - 24f * scale, 36f * scale, "猫咪叫声", cVol);
        if (nm != mVol || nmu != muVol || nc != cVol)
            mm.SetVolumes(nm, nmu, nc);
    }

    int DrawVolumeSlider(float x, float y, float w, float h, string label, int val)
    {
        GUI.Label(new Rect(x, y, w * 0.30f, h), label, labelStyle);
        float nv = GUI.HorizontalSlider(new Rect(x + w * 0.30f, y + h * 0.32f, w * 0.52f, h * 0.5f), val, 0f, 100f);
        GUI.Label(new Rect(x + w * 0.84f, y, w * 0.16f, h), Mathf.RoundToInt(nv) + "%", labelSmallStyle);
        return Mathf.RoundToInt(nv);
    }

    // ==================== 4. 照片墙与拍照相册（188 回忆 + 157 留言 + 告别入口） ====================
    void DrawAlbumModal(float x, float y, float w, float h, float scale)
    {
        if (PhotoAlbumData.Instance == null || PhotoWallSystem.Instance == null) return;
        var padData = PhotoAlbumData.Instance;
        var wall = PhotoWallSystem.Instance;

        Rect panel = new Rect(x, y, w, h);
        s_hudRects.Add(panel);
        GUI.Box(panel, GUIContent.none, modalStyle);

        // 标题与页签切换
        float tabW = 112f * scale;
        if (GUI.Button(new Rect(panel.x + 8f * scale, panel.y + 6f * scale, tabW, 28f * scale),
            padData.IsMemoryMode ? "🖼️ 我们的回忆" : "🖼️ 照片墙", !albumTabSnapshots ? btnActiveStyle : btnStyle))
            albumTabSnapshots = false;

        int snapCount = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.Count : 0;
        if (GUI.Button(new Rect(panel.x + 14f * scale + tabW, panel.y + 6f * scale, tabW + 18f * scale, 28f * scale),
            $"📷 拍照相册 ({snapCount})", albumTabSnapshots ? btnActiveStyle : btnStyle))
            albumTabSnapshots = true;

        if (GUI.Button(new Rect(panel.xMax - 36f * scale, panel.y + 6f * scale, 28f * scale, 28f * scale), "✕", btnStyle))
            SetModal(ModalKind.None);

        float bodyTop = panel.y + 40f * scale;
        float footH = 44f * scale;

        if (albumTabSnapshots)
        {
            DrawSnapshotList(new Rect(panel.x + 8f * scale, bodyTop, panel.width - 16f * scale, panel.height - 46f * scale - footH), scale);
            float fy = panel.yMax - footH + 4f * scale;
            if (!padData.IsMemoryMode && snapCount > 0)
            {
                if (GUI.Button(new Rect(panel.x + 10f * scale, fy, panel.width - 20f * scale, 34f * scale), "📌 把拍照相册贴到照片墙上", btnWarmStyle))
                {
                    int added = SnapshotAlbum.Instance.ApplyToWallAlbum();
                    wall.RefreshCards();
                    ShowToast($"已贴上 {added} 张照片到空白相框～");
                }
            }
            else
            {
                GUI.Label(new Rect(panel.x + 10f * scale, fy, panel.width - 20f * scale, 34f * scale),
                    "在主界面点击「📷 拍照」即可随时记录猫咪可爱瞬间", labelCenterStyle);
            }
            return;
        }

        // 照片墙头部留言便签
        float noteH = padData.IsMemoryMode ? 36f * scale : 42f * scale;
        Rect noteRect = new Rect(panel.x + 8f * scale, bodyTop, panel.width - 16f * scale, noteH);
        if (padData.IsMemoryMode)
        {
            GUI.Label(noteRect, $"💌 {padData.GetWallNoteText()}  —— {padData.GetWallNoteAuthor()}", labelCenterStyle);
        }
        else
        {
            editWallNoteText = GUI.TextField(new Rect(noteRect.x, noteRect.y + 4f, noteRect.width - 74f * scale, 30f * scale), editWallNoteText, textFieldStyle);
            if (GUI.Button(new Rect(noteRect.xMax - 68f * scale, noteRect.y + 4f, 68f * scale, 30f * scale), "保存便签", btnWarmStyle))
            {
                padData.SetWallNote(editWallNoteText, editWallNoteAuthor);
                ShowToast("已保存新的照片墙便签");
            }
        }

        // 10 张拍立得卡片网格
        float gridY = noteRect.yMax + 4f * scale;
        float farewellBtnH = padData.IsMemoryMode ? 30f * scale : 0f;
        Rect gridView = new Rect(panel.x + 8f * scale, gridY, panel.width - 16f * scale, panel.yMax - footH - farewellBtnH - 8f * scale - gridY);

        int cols = Screen.width >= Screen.height ? 5 : 2;
        float gap = 8f * scale;
        float cw = (gridView.width - 16f * scale - gap * (cols - 1)) / cols;
        float ch = cw * 1.15f;
        int rows = (PhotoAlbumData.PerPage + cols - 1) / cols;
        albumScroll = GUI.BeginScrollView(gridView, albumScroll, new Rect(0, 0, gridView.width - 16f * scale, rows * (ch + gap)), false, true);

        int total = Mathf.Max(1, padData.GetAlbumTotal());
        for (int i = 0; i < PhotoAlbumData.PerPage; i++)
        {
            int gi = (wall.BaseIndex + wall.CurrentPage * PhotoAlbumData.PerPage + i) % total;
            var pv = padData.GetPhoto(gi);
            int col = i % cols, row = i / cols;
            Rect cr = new Rect(col * (cw + gap), row * (ch + gap), cw, ch);

            GUI.Box(cr, GUIContent.none, panelStyle);
            Rect imgR = new Rect(cr.x + 5f * scale, cr.y + 5f * scale, cr.width - 10f * scale, cr.height - 38f * scale);
            if (!pv.isBlank)
            {
                var tex = padData.GetCachedTexture(pv);
                if (tex != null) GUI.DrawTexture(imgR, tex, ScaleMode.ScaleAndCrop);
                else
                {
                    padData.RequestTexture(pv, null);
                    GUI.Label(imgR, "加载中…", labelCenterStyle);
                }
            }
            else
            {
                GUI.Label(imgR, "🫧 留白相框", labelCenterStyle);
            }

            GUI.Label(new Rect(cr.x + 5f * scale, imgR.yMax + 2f, cr.width - 10f * scale, 18f * scale), pv.title, labelSmallStyle);
            if (!string.IsNullOrEmpty(pv.date))
                GUI.Label(new Rect(cr.x + 5f * scale, imgR.yMax + 18f * scale, cr.width - 10f * scale, 15f * scale), pv.date, labelSmallStyle);

            if (GUI.Button(cr, GUIContent.none, GUIStyle.none))
            {
                wall.OpenLightbox(gi);
                editPhotoNoteIdx = -1;
            }
        }
        GUI.EndScrollView();

        // 记忆模式下的温柔告别入口按钮（文案与 Web 版一致）
        if (padData.IsMemoryMode && FarewellFlow.Instance != null && !FarewellFlow.Instance.IsDone)
        {
            Rect fwR = new Rect(panel.x + 12f * scale, panel.yMax - footH - farewellBtnH - 2f * scale, panel.width - 24f * scale, farewellBtnH);
            if (GUI.Button(fwR, "只想要猫咖？不想要与小陈的回忆？", btnStyle))
            {
                SetModal(ModalKind.None);
                FarewellFlow.Instance.StartFarewell();
            }
        }

        // 翻页底栏
        float py = panel.yMax - footH + 4f * scale;
        float pbw = 96f * scale;
        if (GUI.Button(new Rect(panel.x + 10f * scale, py, pbw, 34f * scale), "◀ 上一页", btnStyle))
            wall.PrevPage();
        GUI.Label(new Rect(panel.x + 12f * scale + pbw, py, panel.width - pbw * 2f - 24f * scale, 34f * scale),
            $"第 {wall.CurrentPage + 1} / {padData.GetPageCount()} 页（共 {padData.GetAlbumTotal()} 张）", labelCenterStyle);
        if (GUI.Button(new Rect(panel.xMax - 10f * scale - pbw, py, pbw, 34f * scale), "下一页 ▶", btnStyle))
            wall.NextPage();
    }

    void DrawSnapshotList(Rect area, float scale)
    {
        var list = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.NewestFirst : null;
        if (list == null || list.Count == 0)
        {
            GUI.Label(area, "还没有拍照记录哦～\n点击主界面底部的「📷 拍照」来留下第一张合影吧！", labelCenterStyle);
            return;
        }
        int cols = Screen.width >= Screen.height ? 4 : 2;
        float gap = 8f * scale;
        float cw = (area.width - 16f * scale - gap * (cols - 1)) / cols;
        float ch = cw * 1.1f;
        int rows = (list.Count + cols - 1) / cols;
        albumScroll = GUI.BeginScrollView(area, albumScroll, new Rect(0, 0, area.width - 16f * scale, rows * (ch + gap)), false, true);
        for (int i = 0; i < list.Count; i++)
        {
            var sh = list[i];
            int col = i % cols, row = i / cols;
            Rect cr = new Rect(col * (cw + gap), row * (ch + gap), cw, ch);
            GUI.Box(cr, GUIContent.none, panelStyle);
            var pv = new PhotoAlbumData.PhotoView { localFilePath = sh.filePath, title = sh.title, date = sh.date, note = sh.note, isSnapshot = true };
            var tex = PhotoAlbumData.Instance.GetCachedTexture(pv);
            Rect imgR = new Rect(cr.x + 5f * scale, cr.y + 5f * scale, cr.width - 10f * scale, cr.height - 34f * scale);
            if (tex != null) GUI.DrawTexture(imgR, tex, ScaleMode.ScaleAndCrop);
            else { PhotoAlbumData.Instance.RequestTexture(pv, null); GUI.Label(imgR, "加载中…", labelCenterStyle); }
            GUI.Label(new Rect(cr.x + 6f * scale, imgR.yMax + 3f, cr.width - 42f * scale, 22f * scale), sh.title, labelSmallStyle);
            if (GUI.Button(new Rect(cr.xMax - 30f * scale, imgR.yMax + 2f, 26f * scale, 22f * scale), "删", btnDangerStyle))
            {
                SnapshotAlbum.Instance.Remove(sh.id);
                break;
            }
        }
        GUI.EndScrollView();
    }

    // ==================== 5. 照片全屏等比灯箱 ====================
    void DrawPhotoLightbox(float W, float H, float scale)
    {
        var wall = PhotoWallSystem.Instance;
        var padData = PhotoAlbumData.Instance;
        if (wall == null || padData == null) return;

        GUI.depth = -100;
        Color old = GUI.color;
        GUI.color = new Color(0.05f, 0.04f, 0.06f, 0.94f);
        GUI.DrawTexture(new Rect(0, 0, W, H), texWhite);
        GUI.color = old;

        var pv = padData.GetPhoto(wall.LightboxGlobalIndex);
        float topSafe = Screen.height - Screen.safeArea.yMax;
        float pad = 16f * scale;

        GUI.Label(new Rect(pad, topSafe + 8f * scale, W - 70f * scale, 32f * scale),
            $"{pv.title}   {pv.date}   (#{wall.LightboxGlobalIndex + 1}/{padData.GetAlbumTotal()})", titleStyle);
        if (GUI.Button(new Rect(W - 48f * scale, topSafe + 8f * scale, 36f * scale, 32f * scale), "✕", btnStyle))
        {
            wall.CloseLightbox();
            return;
        }

        // 等比展示原图（绝不拉伸裁切）
        float noteBoxH = 112f * scale;
        Rect imgBox = new Rect(pad + 42f * scale, topSafe + 48f * scale, W - (pad + 42f * scale) * 2f, H - topSafe - 48f * scale - noteBoxH - 24f * scale);
        if (!pv.isBlank)
        {
            var tex = padData.GetCachedTexture(pv);
            if (tex != null) GUI.DrawTexture(imgBox, tex, ScaleMode.ScaleToFit);
            else { padData.RequestTexture(pv, null); GUI.Label(imgBox, "正在加载回忆照片…", labelCenterStyle); }
        }
        else
        {
            GUI.Label(imgBox, "🫧 空白相框", introTitleStyle);
        }

        // 左右切换按钮
        float navY = imgBox.y + imgBox.height * 0.5f - 24f * scale;
        if (GUI.Button(new Rect(8f * scale, navY, 38f * scale, 48f * scale), "◀", btnStyle))
        {
            wall.StepLightbox(-1);
            editPhotoNoteIdx = -1;
        }
        if (GUI.Button(new Rect(W - 46f * scale, navY, 38f * scale, 48f * scale), "▶", btnStyle))
        {
            wall.StepLightbox(1);
            editPhotoNoteIdx = -1;
        }

        // 照片下方留言（严格按原样呈现，留白 "" 时保持干净）
        Rect noteR = new Rect(pad, H - noteBoxH - 12f * scale, W - pad * 2f, noteBoxH);
        GUI.Box(noteR, GUIContent.none, panelStyle);
        if (padData.IsMemoryMode)
        {
            if (!string.IsNullOrEmpty(pv.note))
                GUI.Label(new Rect(noteR.x + 14f * scale, noteR.y + 10f * scale, noteR.width - 28f * scale, noteR.height - 20f * scale), pv.note, labelCenterStyle);
        }
        else
        {
            if (editPhotoNoteIdx != wall.LightboxGlobalIndex)
            {
                editPhotoNoteIdx = wall.LightboxGlobalIndex;
                editPhotoNoteBuf = pv.note ?? "";
            }
            editPhotoNoteBuf = GUI.TextArea(new Rect(noteR.x + 10f * scale, noteR.y + 8f * scale, noteR.width - 94f * scale, noteR.height - 16f * scale), editPhotoNoteBuf, textFieldStyle);
            if (GUI.Button(new Rect(noteR.xMax - 78f * scale, noteR.y + 18f * scale, 68f * scale, 36f * scale), "保存", btnWarmStyle))
            {
                padData.UpdateUserSlotNote(wall.LightboxGlobalIndex, editPhotoNoteBuf);
                ShowToast("已保存这张照片的留言");
            }
        }
    }

    // ==================== 6. 告别仪式全屏流（完整中文文案 + 60 挽留标签 + 行李箱尾声） ====================
    void DrawFarewellOverlay(float W, float H, float scale)
    {
        var ff = FarewellFlow.Instance;
        if (ff == null) return;
        GUI.depth = -500;

        Color old = GUI.color;
        GUI.color = new Color(0.05f, 0.04f, 0.06f, 0.92f);
        GUI.DrawTexture(new Rect(0, 0, W, H), texWhite);
        GUI.color = old;

        float pad = 18f * scale;
        float topSafe = Screen.height - Screen.safeArea.yMax;
        var step = ff.CurrentStep;

        if (step == FarewellFlow.Step.Progress)
        {
            float cw = Mathf.Min(380f * scale, W - pad * 2f);
            float ch = 170f * scale;
            Rect card = new Rect((W - cw) * 0.5f, (H - ch) * 0.5f, cw, ch);
            GUI.Box(card, GUIContent.none, modalStyle);
            GUI.Label(new Rect(card.x + 14f, card.y + 24f * scale, card.width - 28f, 34f * scale), ff.ProgressCaption, titleCenterStyle);
            Rect barBg = new Rect(card.x + 22f * scale, card.y + 82f * scale, card.width - 44f * scale, 18f * scale);
            GUI.color = new Color(1, 1, 1, 0.16f);
            GUI.DrawTexture(barBg, texWhite);
            GUI.color = new Color(0.92f, 0.65f, 0.42f, 0.96f);
            GUI.DrawTexture(new Rect(barBg.x, barBg.y, barBg.width * (ff.ProgressPct / 100f), barBg.height), texWhite);
            GUI.color = old;
            GUI.Label(new Rect(card.x, barBg.yMax + 12f * scale, card.width, 28f * scale), $"{Mathf.RoundToInt(ff.ProgressPct)}%", labelCenterStyle);
            return;
        }

        if (step == FarewellFlow.Step.SuitcaseEpilogue)
        {
            float cw = Mathf.Min(420f * scale, W - pad * 2f);
            float imgH = Mathf.Min(H * 0.44f, 300f * scale);
            float topY = Mathf.Max(topSafe + 24f * scale, (H - imgH - 170f * scale) * 0.5f);
            if (ff.SuitcaseTexture != null)
            {
                GUI.DrawTexture(new Rect((W - cw) * 0.5f, topY, cw, imgH), ff.SuitcaseTexture, ScaleMode.ScaleToFit);
            }
            GUI.Label(new Rect((W - cw) * 0.5f, topY + imgH + 18f * scale, cw, 74f * scale), ff.GetVisibleStepText(), introSubStyle);
            float bw = 190f * scale, bh = 44f * scale;
            if (GUI.Button(new Rect((W - bw) * 0.5f, topY + imgH + 102f * scale, bw, bh), "回到猫咖封面", btnWarmStyle))
                ff.FinishSuitcaseEpilogue();
            return;
        }

        if (step == FarewellFlow.Step.A2)
        {
            float topY = topSafe + 16f * scale;
            GUI.Label(new Rect(pad, topY, W - pad * 2f, 52f * scale), ff.GetVisibleStepText(), introTitleStyle);
            GUI.Label(new Rect(pad, topY + 52f * scale, W - pad * 2f, 24f * scale),
                $"逐条点去这些舍不得的话（{ff.ClickedTagCount} / {FarewellFlow.A2Tags.Length}）", labelCenterStyle);

            float footH = 66f * scale;
            Rect view = new Rect(pad, topY + 80f * scale, W - pad * 2f, H - topY - 86f * scale - footH);
            int cols = W >= H ? 4 : 2;
            float gap = 6f * scale;
            float tw = (view.width - 16f * scale - gap * (cols - 1)) / cols;
            float th = 38f * scale;
            int rows = (FarewellFlow.A2Tags.Length + cols - 1) / cols;
            a2Scroll = GUI.BeginScrollView(view, a2Scroll, new Rect(0, 0, view.width - 16f * scale, rows * (th + gap)), false, true);
            for (int i = 0; i < FarewellFlow.A2Tags.Length; i++)
            {
                int col = i % cols, row = i / cols;
                Rect tr = new Rect(col * (tw + gap), row * (th + gap), tw, th);
                if (ff.TagClicked[i])
                {
                    GUI.color = new Color(1f, 1f, 1f, 0.20f);
                    GUI.Label(tr, FarewellFlow.A2Tags[i], labelCenterStyle);
                    GUI.color = old;
                }
                else if (GUI.Button(tr, FarewellFlow.A2Tags[i], btnStyle))
                {
                    ff.ClickA2Tag(i);
                }
            }
            GUI.EndScrollView();

            // 底部按钮：取消按钮随点击进度渐亮温暖高光！
            float glow = ff.CancelGlowProgress;
            float bw = Mathf.Min(170f * scale, (W - pad * 2f - 16f * scale) * 0.5f);
            float by = H - footH + 10f * scale;
            GUI.color = Color.Lerp(new Color(0.85f, 0.72f, 0.62f, 1f), new Color(1f, 0.86f, 0.58f, 1f), glow);
            if (GUI.Button(new Rect(W * 0.5f - bw - 8f * scale, by, bw, 44f * scale), glow > 0.35f ? "✨ 取消，留下回忆" : "取消", btnWarmStyle))
                ff.CancelFarewell();
            GUI.color = old;

            GUI.enabled = ff.AreAllTagsClicked;
            if (GUI.Button(new Rect(W * 0.5f + 8f * scale, by, bw, 44f * scale), ff.AreAllTagsClicked ? "继续离开" : $"还剩 {FarewellFlow.A2Tags.Length - ff.ClickedTagCount} 条", btnDangerStyle))
                ff.GoStep(FarewellFlow.Step.A3);
            GUI.enabled = true;
            return;
        }

        // 标准对话步骤卡片
        float cardW = Mathf.Min(420f * scale, W - pad * 2f);
        float cardH = 270f * scale;
        Rect cR = new Rect((W - cardW) * 0.5f, (H - cardH) * 0.5f, cardW, cardH);
        GUI.Box(cR, GUIContent.none, modalStyle);
        GUI.Label(new Rect(cR.x + 20f * scale, cR.y + 24f * scale, cR.width - 40f * scale, 118f * scale), ff.GetVisibleStepText(), introSubStyle);

        float btnY = cR.yMax - 98f * scale;
        float bh2 = 40f * scale;
        float half = (cR.width - 48f * scale) * 0.5f;

        if (step == FarewellFlow.Step.Confirm)
        {
            if (GUI.Button(new Rect(cR.x + 18f * scale, btnY + 34f * scale, half, bh2), "取消", btnWarmStyle)) ff.CancelFarewell();
            if (GUI.Button(new Rect(cR.x + 30f * scale + half, btnY + 34f * scale, half, bh2), "确定", btnDangerStyle)) ff.GoStep(FarewellFlow.Step.Reason);
        }
        else if (step == FarewellFlow.Step.Reason)
        {
            if (GUI.Button(new Rect(cR.x + 18f * scale, btnY - 8f * scale, cR.width - 36f * scale, 36f * scale), "太累了，想忘掉这段关系", btnStyle)) ff.GoStep(FarewellFlow.Step.A1);
            if (GUI.Button(new Rect(cR.x + 18f * scale, btnY + 34f * scale, cR.width - 36f * scale, 36f * scale), "我遇到新的人了", btnStyle)) ff.GoStep(FarewellFlow.Step.B1);
            if (GUI.Button(new Rect(cR.x + (cR.width - 120f * scale) * 0.5f, cR.yMax - 28f * scale, 120f * scale, 24f * scale), "取消", btnWarmStyle)) ff.CancelFarewell();
        }
        else if (step == FarewellFlow.Step.A1 || step == FarewellFlow.Step.A3 || step == FarewellFlow.Step.B1 || step == FarewellFlow.Step.B2 || step == FarewellFlow.Step.B3)
        {
            if (GUI.Button(new Rect(cR.x + 18f * scale, btnY + 34f * scale, half, bh2), "取消", btnWarmStyle)) ff.CancelFarewell();
            FarewellFlow.Step next = step == FarewellFlow.Step.A1 ? FarewellFlow.Step.A2
                : (step == FarewellFlow.Step.A3 ? FarewellFlow.Step.FinalConfirm
                : (step == FarewellFlow.Step.B1 ? FarewellFlow.Step.B2
                : (step == FarewellFlow.Step.B2 ? FarewellFlow.Step.B3 : FarewellFlow.Step.FinalConfirm)));
            if (GUI.Button(new Rect(cR.x + 30f * scale + half, btnY + 34f * scale, half, bh2), "继续", btnStyle)) ff.GoStep(next);
        }
        else if (step == FarewellFlow.Step.FinalConfirm)
        {
            if (GUI.Button(new Rect(cR.x + 18f * scale, btnY + 34f * scale, half, bh2), "再想想，取消", btnWarmStyle)) ff.CancelFarewell();
            if (GUI.Button(new Rect(cR.x + 30f * scale + half, btnY + 34f * scale, half, bh2), "确定，清空一切", btnDangerStyle)) ff.GoStep(FarewellFlow.Step.Progress);
        }
    }

    // ==================== 7. 图鉴（4 猫 + 11 房） ====================
    void DrawCatalogModal(float x, float y, float w, float h, float scale)
    {
        Rect panel = new Rect(x, y, w, h);
        s_hudRects.Add(panel);
        GUI.Box(panel, GUIContent.none, modalStyle);

        GUI.Label(new Rect(panel.x + 10f * scale, panel.y + 8f * scale, panel.width - 52f * scale, 26f * scale), "📖 猫咖图鉴（4 只小猫 · 11 套房间）", titleStyle);
        if (GUI.Button(new Rect(panel.xMax - 36f * scale, panel.y + 6f * scale, 28f * scale, 26f * scale), "✕", btnStyle))
            SetModal(ModalKind.None);

        Rect view = new Rect(panel.x + 8f * scale, panel.y + 40f * scale, panel.width - 16f * scale, panel.height - 48f * scale);
        float rowH = 74f * scale;
        float contentH = CatPersonality.Profiles.Length * (rowH + 6f * scale) + 34f * scale + RoomDefinitions.Catalog.Length * 36f * scale;
        catalogScroll = GUI.BeginScrollView(view, catalogScroll, new Rect(0, 0, view.width - 16f * scale, contentH), false, true);

        float cy = 0f;
        for (int i = 0; i < CatPersonality.Profiles.Length; i++)
        {
            var p = CatPersonality.Profiles[i];
            Rect cr = new Rect(0, cy, view.width - 18f * scale, rowH);
            GUI.Box(cr, GUIContent.none, panelStyle);
            if (catAvatars.TryGetValue(p.key, out Texture2D av) && av != null)
                GUI.DrawTexture(new Rect(cr.x + 8f * scale, cr.y + 9f * scale, 56f * scale, 56f * scale), av, ScaleMode.ScaleToFit);
            GUI.Label(new Rect(cr.x + 72f * scale, cr.y + 6f * scale, cr.width - 80f * scale, 22f * scale), $"{p.name}  [{p.mbti} · {p.trait}]", titleStyle);
            GUI.Label(new Rect(cr.x + 72f * scale, cr.y + 28f * scale, cr.width - 80f * scale, 42f * scale), p.desc, labelSmallStyle);
            cy += rowH + 6f * scale;
        }

        GUI.Label(new Rect(0, cy + 6f * scale, view.width - 18f * scale, 24f * scale), "🏠 全部 11 套房间（点击直达）", titleStyle);
        cy += 34f * scale;
        for (int i = 0; i < RoomDefinitions.Catalog.Length; i++)
        {
            var sp = RoomDefinitions.Catalog[i];
            if (GUI.Button(new Rect(0, cy, view.width - 18f * scale, 30f * scale), $"{sp.label} — {sp.introSub}", btnStyle))
            {
                GameManager.Instance?.SwitchRoom(sp.id, true);
                SetModal(ModalKind.None);
            }
            cy += 34f * scale;
        }
        GUI.EndScrollView();
    }

    // ==================== 8. 性能与猫咪 AI 诊断浮窗 ====================
    void DrawDebugPanel(float x, float y, float w, float h, float scale)
    {
        float pw = Mathf.Min(420f * scale, w);
        float ph = Mathf.Min(360f * scale, h);
        Rect panel = new Rect(x, y, pw, ph);
        s_hudRects.Add(panel);
        GUI.Box(panel, GUIContent.none, modalStyle);

        GUI.Label(new Rect(panel.x + 10f * scale, panel.y + 6f * scale, panel.width - 50f * scale, 24f * scale), "🔍 性能 & 猫咪 AI 诊断面板", titleStyle);
        if (GUI.Button(new Rect(panel.xMax - 34f * scale, panel.y + 4f * scale, 26f * scale, 24f * scale), "✕", btnStyle))
            SetModal(ModalKind.None);

        var qm = QualityManager.Instance;
        var rm = RoomManager.Instance;
        var ai = CatAiCoordinator.Instance;
        var padData = PhotoAlbumData.Instance;

        string perf =
            $"FPS: {qm?.AvgFps:F1}  |  P95: {qm?.P95FrameMs:F1}ms  |  画质: {(qm != null ? QualityManager.TierLabel(qm.CurrentTier) : "-")}\n" +
            $"内存: Managed {qm?.ManagedMemMB:F1}MB / Total {qm?.TotalAllocatedMB:F1}MB\n" +
            $"房间: {rm?.ActiveRoomId} (LRU缓存 {rm?.CachedRoomCount})  |  相册纹理LRU: {padData?.CachedTextureCount}\n" +
            $"任务完成: 吃{ai?.CompletedEat} 厕{ai?.CompletedLitter} 睡{ai?.CompletedSleep} 玩{ai?.CompletedPlay}  |  越界断言:{ai?.InvalidPosAssertions} 超时兜底:{ai?.PendingTimeoutRecoveries}";

        GUI.Label(new Rect(panel.x + 10f * scale, panel.y + 34f * scale, panel.width - 20f * scale, 92f * scale), perf, labelSmallStyle);

        float cy = panel.y + 130f * scale;
        var cats = RiggedCatController.AllCats;
        for (int i = 0; i < cats.Count; i++)
        {
            if (cats[i] == null) continue;
            string line = ai != null ? ai.GetCatDebugLine(cats[i]) : cats[i].displayName;
            GUI.Label(new Rect(panel.x + 10f * scale, cy, panel.width - 20f * scale, 34f * scale), line, labelSmallStyle);
            cy += 36f * scale;
        }

        float by = panel.yMax - 38f * scale;
        float bw = (panel.width - 28f * scale) * 0.5f;
        if (GUI.Button(new Rect(panel.x + 10f * scale, by, bw, 30f * scale), "重置猫咪 AI", btnStyle))
        {
            ai?.ResetAllCatAI();
            ShowToast("已重置全部猫咪 AI 状态");
        }
        if (GUI.Button(new Rect(panel.x + 18f * scale + bw, by, bw, 30f * scale), "重置告别存档", btnDangerStyle))
        {
            FarewellFlow.Instance?.DebugReset();
            ShowToast("已重置告别状态（调试用）");
        }
    }
}
