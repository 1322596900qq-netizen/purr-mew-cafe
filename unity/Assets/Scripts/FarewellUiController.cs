using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

// 100% Web-parity 告别流程 UGUI 渲染器（严格对照 web/js/farewell_flow.js + web/css/farewell.css）：
// - #fw-dim 径向暗角遮罩 + .fw-backdrop 柔和背景暗幕
// - .fw-card 紧凑自适应高度弹窗（暖白 / 暮色羊皮纸 / 深夜炭黑，绝不纵向拉满遮挡标签）
// - 彩色 EmojiAtlas 顶部表情行（B3 放大 🥺 + 虚线分隔）
// - A2/A3 哭泣节拍微颤 + 赛博拉伸 + 青(#9ac4e0)/粉(#e29eb8) 电视花屏重影 + 扫描线
// - A2 60 个周边漂浮标签：横屏散布在卡片四周四条环带，竖屏卡片置顶、标签在下方换行滚动；
//   点击后 变黑(#070509) → 晶亮金闪 + 8 粒星芒迸射 → 淡出消失；每点一个底部「取消」金光渐亮直至满点耀眼金白！
// - A2 主按钮「好的，分开吧...」未点完 60/60 保持灰显不可点；满 60 后首点进入二次确认「再点一次，真的要分开吗…」
// - 全屏暗夜 5 阶段进度页（居中 🧳🌙/💐🐾 + 大号百分比 + 圆角渐进条 + 阶段文字）+ 2.2s 全屏渐白幕布
// - 全屏暖白行李箱尾声页（居中行李箱图 + 慢速打字 + 自动渐白回标题封面，无返回按钮）
public class FarewellUiController
{
    struct TagAnimState
    {
        public GameObject go;
        public RectTransform rt;
        public CanvasGroup cg;
        public Image bg;
        public Image border;
        public Text txt;
        public float rotDeg;
        public bool clicked;
        public float clickAge;
        public bool gone;
        public bool sparksSpawned;
    }

    struct SparkParticle
    {
        public RectTransform rt;
        public Image img;
        public Vector2 startPos;
        public Vector2 delta;
        public float age;
        public float dur;
    }

    struct StepBtnVisual
    {
        public Button btn;
        public Image bg;
        public RectTransform rt;
        public Text mainTxt;
        public Text g1Txt;
        public Text g2Txt;
        public FarewellFlow.BtnKind kind;
        public string baseLabel;
        public bool primedApplied;
    }

    GameObject rootObj;
    RectTransform rootRt;
    Image dimVignetteImg;
    Image backdropImg;

    // A2 60 peripheral tags
    GameObject tagCloudObj;
    RectTransform tagCloudRt;
    GameObject mobileTagScrollObj;
    RectTransform mobileTagContent;
    readonly List<TagAnimState> landTags = new List<TagAnimState>();
    readonly List<TagAnimState> portTags = new List<TagAnimState>();
    readonly List<SparkParticle> sparks = new List<SparkParticle>();
    bool tagsLaidOutForPortrait;
    Vector2 lastLayoutCanvasSize;

    // Compact auto-height center card
    GameObject cardHolderObj;
    RectTransform cardRt;
    CanvasGroup cardCg;
    Image cardBorderImg;
    Image cardBgImg;
    RectTransform emojiRowRt;
    Image blessDividerImg;

    // Text stage + sobbing cyber-glitch layers
    RectTransform textStageRt;
    Text layoutSizerTxt;
    Text mainTxt;
    Text glitch1Txt;
    Text glitch2Txt;
    RawImage scanlineImg;
    RectTransform scanlineRt;

    // Buttons + Cancel
    RectTransform btnsWrapRt;
    CanvasGroup btnsCg;
    readonly List<StepBtnVisual> stepBtns = new List<StepBtnVisual>();
    GameObject cancelWrapObj;
    RectTransform cancelBtnRt;
    Image cancelGlowHalo;
    Image cancelBorderImg;
    Image cancelBgImg;
    Text cancelTxt;

    // Full-screen Progress screen
    GameObject progressScreenObj;
    CanvasGroup progressCg;
    RectTransform progEmojiRow;
    Text progTitleTxt;
    Text progPctTxt;
    Image progFillImg;
    Text progStepTxt;
    string lastProgCaption = "";

    // Full-screen Warm-White Suitcase Epilogue screen
    GameObject epilogueScreenObj;
    CanvasGroup epilogueStageCg;
    RawImage epilogueSuitcaseRaw;
    AspectRatioFitter epilogueFitter;
    Text epilogueCaptionTxt;

    // Full-screen White Curtain transition
    Image whiteCurtainImg;

    // Floating Toast inside Farewell overlay (e.g. "请先看完留言吧....")
    GameObject fwToastObj;
    CanvasGroup fwToastCg;
    Text fwToastTxt;
    float fwToastTimer;
    bool subscribedTagHint;

    // Cached procedural textures
    static Sprite s_vignetteSprite;
    static Texture2D s_scanlineTex;
    static Sprite s_progGradSprite;

    FarewellFlow.Step lastStep = FarewellFlow.Step.None;
    float curDimAlpha;
    Color curBackdropCol = new Color(0.07f, 0.043f, 0.039f, 0f);
    bool wasPortrait;

    public void Init(Transform canvasRoot)
    {
        EnsureProceduralAssets();

        rootRt = UiSpriteFactory.CreateRect("FarewellRoot", canvasRoot);
        UiSpriteFactory.StretchFill(rootRt);
        rootObj = rootRt.gameObject;

        // 0. #fw-dim radial vignette overlay
        dimVignetteImg = UiSpriteFactory.CreateImage("FwDimVignette", rootRt, s_vignetteSprite, new Color(0.03f, 0.015f, 0.035f, 0f), false, Image.Type.Simple);
        UiSpriteFactory.StretchFill(dimVignetteImg.rectTransform);

        // 1. .fw-backdrop full-screen dark translucent wash (blocks raycasts to 3D scene!)
        backdropImg = UiSpriteFactory.CreateImage("FwBackdrop", rootRt, null, new Color(0.07f, 0.043f, 0.039f, 0f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(backdropImg.rectTransform);

        // 2. A2 60 peripheral tags (BEHIND compact card, z=3 vs card z=5!)
        BuildTagClouds(rootRt);

        // 3. Compact auto-height centered dialog card
        BuildDialogCard(rootRt);

        // 4. Full-screen Progress screen
        BuildProgressScreen(rootRt);

        // 5. Full-screen Suitcase Epilogue screen
        BuildEpilogueScreen(rootRt);

        // 6. Full-screen White Curtain transition (topmost)
        whiteCurtainImg = UiSpriteFactory.CreateImage("FwWhiteCurtain", rootRt, null, new Color(0.988f, 0.984f, 0.976f, 0f), false, Image.Type.Simple);
        UiSpriteFactory.StretchFill(whiteCurtainImg.rectTransform);
        whiteCurtainImg.gameObject.SetActive(false);

        // 7. Topmost Farewell Toast (shown when clicking A2 breakup button before finishing all 60 tags)
        var tBg = UiSpriteFactory.CreateImage("FwToast", rootRt, UiSpriteFactory.PillSprite, new Color(0.11f, 0.08f, 0.14f, 0.94f), false);
        tBg.rectTransform.anchorMin = new Vector2(0.5f, 0f);
        tBg.rectTransform.anchorMax = new Vector2(0.5f, 0f);
        tBg.rectTransform.pivot = new Vector2(0.5f, 0f);
        tBg.rectTransform.anchoredPosition = new Vector2(0f, 54f);
        tBg.rectTransform.sizeDelta = new Vector2(248f, 38f);
        fwToastCg = tBg.gameObject.AddComponent<CanvasGroup>();
        fwToastCg.alpha = 0f;
        fwToastCg.blocksRaycasts = false;
        fwToastTxt = UiSpriteFactory.CreateText("Txt", tBg.transform, "请先看完留言吧....", 14, UiSpriteFactory.Hex("#ffebd2"), TextAnchor.MiddleCenter, FontStyle.Bold);
        UiSpriteFactory.StretchFill(fwToastTxt.rectTransform, 16f, 4f, 16f, 4f);
        fwToastObj = tBg.gameObject;
        fwToastObj.SetActive(false);

        rootObj.SetActive(false);
    }

    void ShowFwToast(string msg)
    {
        if (fwToastObj == null || fwToastTxt == null) return;
        fwToastTxt.text = string.IsNullOrEmpty(msg) ? "请先看完留言吧...." : msg;
        fwToastTimer = 2.4f;
        fwToastObj.SetActive(true);
        if (fwToastCg != null) fwToastCg.alpha = 1f;
    }

    static void EnsureProceduralAssets()
    {
        if (s_vignetteSprite == null)
        {
            const int S = 128;
            var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
            for (int y = 0; y < S; y++)
            {
                float ny = (y / (float)(S - 1)) * 2f - 1f;
                for (int x = 0; x < S; x++)
                {
                    float nx = (x / (float)(S - 1)) * 2f - 1f;
                    float d = Mathf.Sqrt(nx * nx * 0.85f + (ny + 0.08f) * (ny + 0.08f));
                    float a = Mathf.Lerp(0.45f, 1.0f, Mathf.SmoothStep(0f, 1.25f, d));
                    tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
                }
            }
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.Apply();
            s_vignetteSprite = Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f));
        }

        if (s_scanlineTex == null)
        {
            var tex = new Texture2D(4, 4, TextureFormat.RGBA32, false);
            for (int y = 0; y < 4; y++)
            {
                Color c = (y == 0) ? new Color(1f, 1f, 1f, 0.14f) : new Color(0f, 0f, 0f, 0.28f);
                for (int x = 0; x < 4; x++) tex.SetPixel(x, y, c);
            }
            tex.wrapMode = TextureWrapMode.Repeat;
            tex.filterMode = FilterMode.Point;
            tex.Apply();
            s_scanlineTex = tex;
        }

        if (s_progGradSprite == null)
        {
            const int W = 128;
            var tex = new Texture2D(W, 4, TextureFormat.RGBA32, false);
            Color c0 = UiSpriteFactory.Hex("#9d7f96");
            Color c1 = UiSpriteFactory.Hex("#d8b59a");
            for (int x = 0; x < W; x++)
            {
                Color c = Color.Lerp(c0, c1, x / (float)(W - 1));
                for (int y = 0; y < 4; y++) tex.SetPixel(x, y, c);
            }
            tex.wrapMode = TextureWrapMode.Clamp;
            tex.Apply();
            s_progGradSprite = Sprite.Create(tex, new Rect(0, 0, W, 4), new Vector2(0.5f, 0.5f));
        }
    }

    void BuildTagClouds(RectTransform parent)
    {
        // Landscape free-floating 4-band peripheral cloud
        tagCloudRt = UiSpriteFactory.CreateRect("FwTagCloudLand", parent);
        UiSpriteFactory.StretchFill(tagCloudRt);
        tagCloudObj = tagCloudRt.gameObject;

        for (int i = 0; i < FarewellFlow.A2Tags.Length; i++)
        {
            landTags.Add(CreateTagItem(tagCloudRt, i, false));
        }
        tagCloudObj.SetActive(false);

        // Portrait mobile scrollable bottom wrap area (never covers top-pinned card!)
        var scroll = UiSpriteFactory.CreateScrollView("FwTagCloudMobile", parent, false, true, out mobileTagContent);
        mobileTagScrollObj = scroll.gameObject;
        var srRt = scroll.GetComponent<RectTransform>();
        srRt.anchorMin = new Vector2(0f, 0f);
        srRt.anchorMax = new Vector2(1f, 1f);
        srRt.offsetMin = new Vector2(8f, 10f);
        srRt.offsetMax = new Vector2(-8f, -260f);

        var glg = mobileTagContent.gameObject.AddComponent<GridLayoutGroup>();
        glg.cellSize = new Vector2(114f, 34f);
        glg.spacing = new Vector2(5f, 5f);
        glg.padding = new RectOffset(4, 4, 4, 12);
        glg.childAlignment = TextAnchor.UpperCenter;
        var csf = mobileTagContent.gameObject.AddComponent<ContentSizeFitter>();
        csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

        for (int i = 0; i < FarewellFlow.A2Tags.Length; i++)
        {
            portTags.Add(CreateTagItem(mobileTagContent, i, true));
        }
        mobileTagScrollObj.SetActive(false);
    }

    TagAnimState CreateTagItem(Transform parent, int idx, bool portrait)
    {
        var border = UiSpriteFactory.CreateImage("FwTag_" + idx, parent, UiSpriteFactory.SmallCardSprite, new Color(0.80f, 0.74f, 0.78f, 0.24f), true);
        var rt = border.rectTransform;
        if (!portrait)
        {
            rt.anchorMin = new Vector2(0f, 1f);
            rt.anchorMax = new Vector2(0f, 1f);
            rt.pivot = new Vector2(0f, 1f);
            string s = FarewellFlow.A2Tags[idx];
            float estW = Mathf.Clamp(s.Length * 13.5f + 26f, 118f, 246f);
            rt.sizeDelta = new Vector2(estW, 34f);
        }

        var inner = UiSpriteFactory.CreateImage("Bg", rt, UiSpriteFactory.SmallCardSprite, new Color(0.133f, 0.110f, 0.149f, 0.78f), false);
        UiSpriteFactory.StretchFill(inner.rectTransform, 1f, 1f, 1f, 1f);

        var txt = UiSpriteFactory.CreateText("Txt", inner.transform, FarewellFlow.A2Tags[idx], portrait ? 10 : 12,
            new Color(0.79f, 0.745f, 0.784f, 0.76f), TextAnchor.MiddleCenter);
        UiSpriteFactory.StretchFill(txt.rectTransform, 6f, 2f, 6f, 2f);
        txt.horizontalOverflow = HorizontalWrapMode.Wrap;
        txt.verticalOverflow = VerticalWrapMode.Overflow;

        var cg = border.gameObject.AddComponent<CanvasGroup>();
        cg.alpha = 0f;

        var btn = border.gameObject.AddComponent<Button>();
        btn.transition = Selectable.Transition.None;
        int capturedIdx = idx;
        btn.onClick.AddListener(() => OnTagClicked(capturedIdx));

        float rot = (DeterministicRand(idx, 5f) - 0.5f) * (portrait ? 6f : 16f);
        rt.localEulerAngles = new Vector3(0f, 0f, rot);

        return new TagAnimState
        {
            go = border.gameObject,
            rt = rt,
            cg = cg,
            bg = inner,
            border = border,
            txt = txt,
            rotDeg = rot
        };
    }

    void OnTagClicked(int idx)
    {
        var fw = FarewellFlow.Instance;
        if (fw == null || fw.CurrentStep != FarewellFlow.Step.A2 || fw.IsTransitioning) return;
        if (idx < 0 || idx >= landTags.Count) return;
        if (fw.TagClicked[idx]) return;

        fw.ClickA2Tag(idx);

        var tl = landTags[idx];
        tl.clicked = true;
        tl.clickAge = 0f;
        landTags[idx] = tl;

        var tp = portTags[idx];
        tp.clicked = true;
        tp.clickAge = 0f;
        portTags[idx] = tp;

        // Spawn 8 golden sparkle bursts on the active tag visual
        bool port = Screen.height >= Screen.width;
        var activeRt = port ? tp.rt : tl.rt;
        SpawnTagSparks(activeRt);
    }

    void SpawnTagSparks(RectTransform tagRt)
    {
        if (tagRt == null || rootRt == null) return;
        Vector2 localCenter;
        Vector3 worldCenter = tagRt.TransformPoint(tagRt.rect.center);
        RectTransformUtility.ScreenPointToLocalPointInRectangle(rootRt, RectTransformUtility.WorldToScreenPoint(null, worldCenter), null, out localCenter);

        for (int i = 0; i < 8; i++)
        {
            float ang = (Mathf.PI * 2f * i) / 8f + UnityEngine.Random.Range(-0.2f, 0.2f);
            float dist = UnityEngine.Random.Range(18f, 42f);
            var img = UiSpriteFactory.CreateImage("Spark", rootRt, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#fff6cc"), false, Image.Type.Simple);
            img.rectTransform.anchorMin = new Vector2(0.5f, 0.5f);
            img.rectTransform.anchorMax = new Vector2(0.5f, 0.5f);
            img.rectTransform.anchoredPosition = localCenter;
            img.rectTransform.sizeDelta = new Vector2(6f, 6f);
            sparks.Add(new SparkParticle
            {
                rt = img.rectTransform,
                img = img,
                startPos = localCenter,
                delta = new Vector2(Mathf.Cos(ang) * dist, Mathf.Sin(ang) * dist),
                age = 0f,
                dur = 0.72f
            });
        }
    }

    void BuildDialogCard(RectTransform parent)
    {
        var holder = UiSpriteFactory.CreateRect("FwCardHolder", parent);
        UiSpriteFactory.StretchFill(holder);
        cardHolderObj = holder.gameObject;

        cardBorderImg = UiSpriteFactory.CreateImage("FwCardBorder", holder, UiSpriteFactory.CardSprite, new Color(0.84f, 0.67f, 0.47f, 0.35f), true);
        cardRt = cardBorderImg.rectTransform;
        cardRt.anchorMin = new Vector2(0.5f, 0.5f);
        cardRt.anchorMax = new Vector2(0.5f, 0.5f);
        cardRt.pivot = new Vector2(0.5f, 0.5f);
        cardRt.sizeDelta = new Vector2(396f, 240f);
        cardCg = cardBorderImg.gameObject.AddComponent<CanvasGroup>();

        // Inner card background fills border with 1.5px inset
        cardBgImg = UiSpriteFactory.CreateImage("FwCardInner", cardRt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#fcf3e8"), true);
        UiSpriteFactory.StretchFill(cardBgImg.rectTransform, 1.5f, 1.5f, 1.5f, 1.5f);

        // Content container with VerticalLayoutGroup + ContentSizeFitter so card height fits text compactly!
        var vlg = cardBorderImg.gameObject.AddComponent<VerticalLayoutGroup>();
        vlg.padding = new RectOffset(22, 22, 22, 20);
        vlg.spacing = 12f;
        vlg.childAlignment = TextAnchor.UpperCenter;
        vlg.childControlWidth = true;
        vlg.childControlHeight = true;
        vlg.childForceExpandWidth = true;
        vlg.childForceExpandHeight = false;

        var csf = cardBorderImg.gameObject.AddComponent<ContentSizeFitter>();
        csf.horizontalFit = ContentSizeFitter.FitMode.Unconstrained;
        csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

        // Card inner background ignores layout so it stretches cleanly behind children
        var bgLe = cardBgImg.gameObject.AddComponent<LayoutElement>();
        bgLe.ignoreLayout = true;

        // 1. Emoji Row
        emojiRowRt = UiSpriteFactory.CreateRect("EmojiRow", cardRt);
        var eHlg = emojiRowRt.gameObject.AddComponent<HorizontalLayoutGroup>();
        eHlg.spacing = 8f;
        eHlg.childAlignment = TextAnchor.MiddleCenter;
        eHlg.childControlWidth = false;
        eHlg.childControlHeight = false;
        eHlg.childForceExpandWidth = false;
        eHlg.childForceExpandHeight = false;
        var eLe = emojiRowRt.gameObject.AddComponent<LayoutElement>();
        eLe.preferredHeight = 36f;
        eLe.minHeight = 36f;

        // B3 dashed warm divider (only shown on SoftBless)
        blessDividerImg = UiSpriteFactory.CreateImage("BlessDivider", cardRt, null, new Color(0.82f, 0.67f, 0.51f, 0.38f), false, Image.Type.Simple);
        var divLe = blessDividerImg.gameObject.AddComponent<LayoutElement>();
        divLe.preferredHeight = 1.5f;
        divLe.minHeight = 1.5f;
        blessDividerImg.gameObject.SetActive(false);

        // 2. Text Stage (main text drives layout height; cyber-glitch G1/G2 & scanlines overlay it!)
        textStageRt = UiSpriteFactory.CreateRect("TextStage", cardRt);
        var stageVlg = textStageRt.gameObject.AddComponent<VerticalLayoutGroup>();
        stageVlg.padding = new RectOffset(4, 4, 4, 10);
        stageVlg.childAlignment = TextAnchor.MiddleCenter;
        stageVlg.childControlWidth = true;
        stageVlg.childControlHeight = true;
        stageVlg.childForceExpandWidth = true;
        stageVlg.childForceExpandHeight = false;

        // Invisible sizer text drives VerticalLayoutGroup height cleanly; visible mainTxt & glitch layers stretch-fill inside it!
        layoutSizerTxt = UiSpriteFactory.CreateText("TextLayoutSizer", textStageRt, "", 17, Color.clear, TextAnchor.MiddleCenter);
        layoutSizerTxt.lineSpacing = 1.42f;
        layoutSizerTxt.supportRichText = false;
        var mLe = layoutSizerTxt.gameObject.AddComponent<LayoutElement>();
        mLe.minHeight = 46f;

        mainTxt = UiSpriteFactory.CreateText("MainText", layoutSizerTxt.transform, "", 17, UiSpriteFactory.Hex("#4a3226"), TextAnchor.MiddleCenter);
        mainTxt.lineSpacing = 1.42f;
        mainTxt.supportRichText = true;
        UiSpriteFactory.StretchFill(mainTxt.rectTransform);

        // Cyan & Pink cyber-glitch ghost layers overlaid directly on layoutSizerTxt
        glitch1Txt = UiSpriteFactory.CreateText("GlitchG1", layoutSizerTxt.transform, "", 17, new Color(0.604f, 0.769f, 0.878f, 0f), TextAnchor.MiddleCenter);
        glitch1Txt.lineSpacing = 1.42f;
        glitch1Txt.supportRichText = true;
        UiSpriteFactory.StretchFill(glitch1Txt.rectTransform);
        glitch1Txt.gameObject.SetActive(false);

        glitch2Txt = UiSpriteFactory.CreateText("GlitchG2", layoutSizerTxt.transform, "", 17, new Color(0.886f, 0.620f, 0.722f, 0f), TextAnchor.MiddleCenter);
        glitch2Txt.lineSpacing = 1.42f;
        glitch2Txt.supportRichText = true;
        UiSpriteFactory.StretchFill(glitch2Txt.rectTransform);
        glitch2Txt.gameObject.SetActive(false);

        scanlineRt = UiSpriteFactory.CreateRect("ScanlineVeil", layoutSizerTxt.transform);
        UiSpriteFactory.StretchFill(scanlineRt, -4f, -4f, -4f, -4f);
        scanlineImg = scanlineRt.gameObject.AddComponent<RawImage>();
        scanlineImg.texture = s_scanlineTex;
        scanlineImg.uvRect = new Rect(0f, 0f, 16f, 18f);
        scanlineImg.color = new Color(1f, 1f, 1f, 0f);
        scanlineImg.raycastTarget = false;
        scanlineImg.gameObject.SetActive(false);

        // 3. Step Buttons Container (locked & hidden until text finishes!)
        btnsWrapRt = UiSpriteFactory.CreateRect("BtnsWrap", cardRt);
        var bVlg = btnsWrapRt.gameObject.AddComponent<VerticalLayoutGroup>();
        bVlg.spacing = 10f;
        bVlg.childAlignment = TextAnchor.MiddleCenter;
        bVlg.childControlWidth = false;
        bVlg.childControlHeight = false;
        bVlg.childForceExpandWidth = false;
        bVlg.childForceExpandHeight = false;
        btnsCg = btnsWrapRt.gameObject.AddComponent<CanvasGroup>();
        btnsCg.alpha = 0f;
        btnsCg.interactable = false;
        btnsCg.blocksRaycasts = false;

        // 4. Bottom Cancel Link (plain "取消" — always clickable, illuminates to gold on A2!)
        var cWrap = UiSpriteFactory.CreateRect("CancelWrap", cardRt);
        cancelWrapObj = cWrap.gameObject;
        var cHlg = cWrap.gameObject.AddComponent<HorizontalLayoutGroup>();
        cHlg.childAlignment = TextAnchor.MiddleCenter;
        cHlg.childControlWidth = false;
        cHlg.childControlHeight = false;
        var cwLe = cWrap.gameObject.AddComponent<LayoutElement>();
        cwLe.preferredHeight = 48f;
        cwLe.minHeight = 48f;

        cancelBorderImg = UiSpriteFactory.CreateImage("CancelBtn", cWrap, UiSpriteFactory.SmallCardSprite, new Color(0.81f, 0.66f, 0.50f, 0.42f), true);
        cancelBtnRt = cancelBorderImg.rectTransform;
        cancelBtnRt.sizeDelta = new Vector2(348f, 46f);

        // Outer golden glow aura behind Cancel button (visible on A2 as tags get clicked)
        cancelGlowHalo = UiSpriteFactory.CreateImage("CancelHalo", cancelBtnRt, UiSpriteFactory.CardSprite, new Color(1f, 0.87f, 0.54f, 0f), false);
        UiSpriteFactory.StretchFill(cancelGlowHalo.rectTransform, -8f, -8f, -8f, -8f);
        cancelGlowHalo.transform.SetAsFirstSibling();

        cancelBgImg = UiSpriteFactory.CreateImage("CancelBg", cancelBtnRt, UiSpriteFactory.SmallCardSprite, new Color(1f, 1f, 1f, 0.02f), false);
        UiSpriteFactory.StretchFill(cancelBgImg.rectTransform, 1.2f, 1.2f, 1.2f, 1.2f);

        cancelTxt = UiSpriteFactory.CreateText("CancelTxt", cancelBgImg.transform, "取消", 15, new Color(0.54f, 0.42f, 0.34f, 0.82f), TextAnchor.MiddleCenter, FontStyle.Bold);
        UiSpriteFactory.StretchFill(cancelTxt.rectTransform);

        var cBtn = cancelBorderImg.gameObject.AddComponent<Button>();
        cBtn.transition = Selectable.Transition.None;
        cBtn.onClick.AddListener(() => FarewellFlow.Instance?.RequestSmoothCancel());
    }

    void BuildProgressScreen(RectTransform parent)
    {
        var pBg = UiSpriteFactory.CreateImage("FwProgressScreen", parent, null, UiSpriteFactory.Hex("#0b0810", 1.0f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(pBg.rectTransform);
        progressScreenObj = pBg.gameObject;

        // Subtle radial glow center behind progress text
        var radial = UiSpriteFactory.CreateImage("ProgGlow", pBg.transform, s_vignetteSprite, new Color(0.16f, 0.12f, 0.20f, 0.45f), false, Image.Type.Simple);
        UiSpriteFactory.StretchFill(radial.rectTransform);

        var panel = UiSpriteFactory.CreateRect("ProgPanel", pBg.transform);
        panel.anchorMin = new Vector2(0.5f, 0.5f);
        panel.anchorMax = new Vector2(0.5f, 0.5f);
        panel.pivot = new Vector2(0.5f, 0.5f);
        panel.sizeDelta = new Vector2(360f, 250f);
        progressCg = panel.gameObject.AddComponent<CanvasGroup>();

        var vlg = panel.gameObject.AddComponent<VerticalLayoutGroup>();
        vlg.spacing = 14f;
        vlg.childAlignment = TextAnchor.MiddleCenter;
        vlg.childControlWidth = false;
        vlg.childControlHeight = false;

        progEmojiRow = UiSpriteFactory.CreateRect("ProgEmojiRow", panel);
        var eh = progEmojiRow.gameObject.AddComponent<HorizontalLayoutGroup>();
        eh.spacing = 8f;
        eh.childAlignment = TextAnchor.MiddleCenter;
        eh.childControlWidth = false;
        eh.childControlHeight = false;
        progEmojiRow.sizeDelta = new Vector2(120f, 38f);

        progTitleTxt = UiSpriteFactory.CreateText("ProgTitle", panel, "将 小 陈 归 于 人 海", 20, UiSpriteFactory.Hex("#dfd0d8"), TextAnchor.MiddleCenter);
        progTitleTxt.rectTransform.sizeDelta = new Vector2(340f, 30f);

        progPctTxt = UiSpriteFactory.CreateText("ProgPct", panel, "0%", 46, UiSpriteFactory.Hex("#e8dce2"), TextAnchor.MiddleCenter);
        progPctTxt.rectTransform.sizeDelta = new Vector2(220f, 58f);

        // Rounded masked progress bar matching Web .fw-progress-track / .fw-progress-fill
        progFillImg = UiSpriteFactory.CreateMaskedBar("ProgBar", panel, new Color(1f, 1f, 1f, 0.12f), s_progGradSprite, Color.white, out var barTrackImg);
        barTrackImg.rectTransform.sizeDelta = new Vector2(320f, 10f);
        progFillImg.rectTransform.anchorMax = new Vector2(0f, 1f);

        progStepTxt = UiSpriteFactory.CreateText("ProgStep", panel, "", 16, UiSpriteFactory.Hex("#baa8b2"), TextAnchor.MiddleCenter);
        progStepTxt.rectTransform.sizeDelta = new Vector2(340f, 28f);

        progressScreenObj.SetActive(false);
    }

    void BuildEpilogueScreen(RectTransform parent)
    {
        var eBg = UiSpriteFactory.CreateImage("FwEpilogueScreen", parent, null, Color.white, true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(eBg.rectTransform);
        epilogueScreenObj = eBg.gameObject;

        var stage = UiSpriteFactory.CreateRect("EpilogueStage", eBg.transform);
        stage.anchorMin = new Vector2(0.5f, 0.5f);
        stage.anchorMax = new Vector2(0.5f, 0.5f);
        stage.pivot = new Vector2(0.5f, 0.5f);
        stage.sizeDelta = new Vector2(360f, 380f);
        epilogueStageCg = stage.gameObject.AddComponent<CanvasGroup>();
        epilogueStageCg.alpha = 0f;

        var vlg = stage.gameObject.AddComponent<VerticalLayoutGroup>();
        vlg.spacing = 22f;
        vlg.childAlignment = TextAnchor.MiddleCenter;
        vlg.childControlWidth = false;
        vlg.childControlHeight = false;

        var imgBox = UiSpriteFactory.CreateRect("SuitcaseBox", stage);
        imgBox.sizeDelta = new Vector2(320f, 240f);
        var rawGo = UiSpriteFactory.CreateRect("SuitcaseRaw", imgBox);
        UiSpriteFactory.StretchFill(rawGo);
        epilogueSuitcaseRaw = rawGo.gameObject.AddComponent<RawImage>();
        epilogueSuitcaseRaw.raycastTarget = false;
        epilogueFitter = rawGo.gameObject.AddComponent<AspectRatioFitter>();
        epilogueFitter.aspectMode = AspectRatioFitter.AspectMode.FitInParent;

        epilogueCaptionTxt = UiSpriteFactory.CreateText("EpilogueCaption", stage, "", 16, UiSpriteFactory.Hex("#6b5b54"), TextAnchor.MiddleCenter);
        epilogueCaptionTxt.lineSpacing = 1.55f;
        epilogueCaptionTxt.supportRichText = true;
        epilogueCaptionTxt.rectTransform.sizeDelta = new Vector2(320f, 76f);

        epilogueScreenObj.SetActive(false);
    }

    void ApplyStepSetup(FarewellFlow fw)
    {
        var step = fw.CurrentStep;
        bool isProg = step == FarewellFlow.Step.Progress;
        bool isEpi = step == FarewellFlow.Step.SuitcaseEpilogue;
        bool isDialog = !isProg && !isEpi && step != FarewellFlow.Step.None;

        cardHolderObj.SetActive(isDialog);
        progressScreenObj.SetActive(isProg);
        epilogueScreenObj.SetActive(isEpi);
        tagCloudObj.SetActive(false);
        mobileTagScrollObj.SetActive(false);
        backdropImg.gameObject.SetActive(isDialog);
        dimVignetteImg.gameObject.SetActive(isDialog || isProg);

        if (isProg)
        {
            string em = fw.CurrentBranch == "B" ? "💐🐾" : "🧳🌙";
            EmojiAtlas.PopulateEmojiSequenceRow(progEmojiRow, em, 32f);
            lastProgCaption = "";
            progStepTxt.text = fw.ProgressCaption;
            return;
        }

        if (isEpi)
        {
            if (fw.SuitcaseTexture != null)
            {
                epilogueSuitcaseRaw.texture = fw.SuitcaseTexture;
                epilogueFitter.aspectRatio = fw.SuitcaseTexture.width / (float)Mathf.Max(1, fw.SuitcaseTexture.height);
            }
            epilogueCaptionTxt.text = "";
            return;
        }

        if (!isDialog) return;

        var spec = fw.ActiveSpec;
        bool dark = spec.theme == FarewellFlow.CardTheme.DarkLeave;
        bool dusk = spec.theme == FarewellFlow.CardTheme.Dusk;
        bool bless = spec.theme == FarewellFlow.CardTheme.SoftBless;

        // Card colors & borders verbatim from farewell.css
        if (dark)
        {
            cardBgImg.color = new Color(0.075f, 0.058f, 0.088f, 0.96f);
            cardBorderImg.color = new Color(0.86f, 0.76f, 0.84f, 0.14f);
            mainTxt.color = UiSpriteFactory.Hex("#e6d9de");
        }
        else if (dusk)
        {
            cardBgImg.color = UiSpriteFactory.Hex("#efe2d7");
            cardBorderImg.color = new Color(0.70f, 0.57f, 0.47f, 0.28f);
            mainTxt.color = UiSpriteFactory.Hex("#4a3226");
        }
        else if (bless)
        {
            cardBgImg.color = UiSpriteFactory.Hex("#faf1e6");
            cardBorderImg.color = new Color(0.88f, 0.74f, 0.59f, 0.45f);
            mainTxt.color = UiSpriteFactory.Hex("#5a3d30");
        }
        else
        {
            cardBgImg.color = UiSpriteFactory.Hex("#fcf4e9");
            cardBorderImg.color = new Color(0.84f, 0.67f, 0.47f, 0.34f);
            mainTxt.color = UiSpriteFactory.Hex("#4a3226");
        }

        // Populate Emoji row (special large 🥺 on B3 SoftBless!)
        PopulateCardEmojiRow(spec.emoji, bless, dark);
        blessDividerImg.gameObject.SetActive(bless);
        if (layoutSizerTxt != null) layoutSizerTxt.text = spec.text ?? "";

        // Glitch layers active on A2 (sobGlitch) & A3/FinalConfirm (sobGentle)
        bool hasGlitch = spec.sobGlitch || spec.sobGentle;
        glitch1Txt.gameObject.SetActive(hasGlitch);
        glitch2Txt.gameObject.SetActive(hasGlitch);
        scanlineImg.gameObject.SetActive(hasGlitch);
        mainTxt.rectTransform.localScale = Vector3.one;
        mainTxt.rectTransform.anchoredPosition = Vector2.zero;

        // Rebuild step buttons
        RebuildStepButtons(spec, dark, hasGlitch);

        // Cancel button visibility & theme
        cancelWrapObj.SetActive(spec.showCancel);
        if (spec.showCancel)
        {
            float cardW = ComputeCardWidth();
            float btnW = dark ? Mathf.Round((cardW - 44f) * 0.74f) : (cardW - 44f);
            float btnH = dark ? 44f : 48f;
            cancelBtnRt.sizeDelta = new Vector2(btnW, btnH);
            cancelBtnRt.localScale = Vector3.one;
            cancelGlowHalo.color = new Color(1f, 0.87f, 0.54f, 0f);
            cancelTxt.text = "取消";
            cancelTxt.fontSize = dark ? 14 : 15;
            if (dark)
            {
                cancelBorderImg.color = new Color(0.82f, 0.74f, 0.80f, 0.24f);
                cancelBgImg.color = new Color(1f, 0.84f, 0.50f, 0.03f);
                cancelTxt.color = new Color(0.83f, 0.76f, 0.81f, 0.56f);
            }
            else
            {
                cancelBorderImg.color = new Color(0.81f, 0.66f, 0.50f, 0.42f);
                cancelBgImg.color = new Color(1f, 1f, 1f, 0.02f);
                cancelTxt.color = new Color(0.54f, 0.42f, 0.34f, 0.82f);
            }
        }

        // Reset A2 60 peripheral tags if entering A2
        if (spec.hasTagCloud)
        {
            ResetTagsVisuals();
            UpdateCardLayout(true);
            LayoutTags(true);
        }
        else
        {
            UpdateCardLayout(false);
        }
    }

    void PopulateCardEmojiRow(string emojiSeq, bool softBless, bool dark)
    {
        for (int i = emojiRowRt.childCount - 1; i >= 0; i--)
            UnityEngine.Object.Destroy(emojiRowRt.GetChild(i).gameObject);

        if (string.IsNullOrEmpty(emojiSeq))
        {
            emojiRowRt.gameObject.SetActive(false);
            return;
        }
        emojiRowRt.gameObject.SetActive(true);

        var sprites = EmojiAtlas.GetSpritesForSequence(emojiSeq);
        Sprite bigPlead = EmojiAtlas.GetSprite("🥺");
        Color tint = dark ? new Color(0.90f, 0.87f, 0.90f, 0.84f) : Color.white;
        for (int i = 0; i < sprites.Count; i++)
        {
            float sz = 30f;
            if (softBless) sz = (sprites[i] == bigPlead) ? 40f : 26f;
            var rt = UiSpriteFactory.CreateRect("Em_" + i, emojiRowRt);
            rt.sizeDelta = new Vector2(sz, sz);
            var img = rt.gameObject.AddComponent<Image>();
            img.sprite = sprites[i];
            img.preserveAspect = true;
            img.raycastTarget = false;
            img.color = tint;
        }
    }

    void RebuildStepButtons(FarewellFlow.StepSpec spec, bool dark, bool hasGlitch)
    {
        for (int i = btnsWrapRt.childCount - 1; i >= 0; i--)
            UnityEngine.Object.Destroy(btnsWrapRt.GetChild(i).gameObject);
        stepBtns.Clear();

        if (spec.buttons == null || spec.buttons.Length == 0) return;

        float cardW = ComputeCardWidth();
        float innerW = cardW - 44f;

        for (int i = 0; i < spec.buttons.Length; i++)
        {
            var b = spec.buttons[i];
            float w = innerW;
            float h = 50f;
            int fs = 16;
            if (dark)
            {
                w = b.kind == FarewellFlow.BtnKind.Final ? Mathf.Round(innerW * 0.84f) : Mathf.Round(innerW * 0.74f);
                h = b.kind == FarewellFlow.BtnKind.Final ? 48f : 44f;
                fs = b.kind == FarewellFlow.BtnKind.Final ? 15 : 14;
            }

            Color bgCol, txtCol, borderCol;
            GetButtonColors(b.kind, false, false, out bgCol, out txtCol, out borderCol);

            var borderImg = UiSpriteFactory.CreateImage("FwStepBtn_" + i, btnsWrapRt, UiSpriteFactory.SmallCardSprite, borderCol, true);
            var rt = borderImg.rectTransform;
            rt.sizeDelta = new Vector2(w, h);

            var innerBg = UiSpriteFactory.CreateImage("Bg", rt, UiSpriteFactory.SmallCardSprite, bgCol, false);
            UiSpriteFactory.StretchFill(innerBg.rectTransform, 1.2f, 1.2f, 1.2f, 1.2f);

            var mainT = UiSpriteFactory.CreateText("MainLbl", innerBg.transform, b.label, fs, txtCol, TextAnchor.MiddleCenter, FontStyle.Bold);
            UiSpriteFactory.StretchFill(mainT.rectTransform, 10f, 2f, 10f, 2f);

            Text g1 = null, g2 = null;
            if (hasGlitch)
            {
                g1 = UiSpriteFactory.CreateText("G1", innerBg.transform, b.label, fs, new Color(0.604f, 0.769f, 0.878f, 0f), TextAnchor.MiddleCenter, FontStyle.Bold);
                UiSpriteFactory.StretchFill(g1.rectTransform, 10f, 2f, 10f, 2f);
                g2 = UiSpriteFactory.CreateText("G2", innerBg.transform, b.label, fs, new Color(0.886f, 0.620f, 0.722f, 0f), TextAnchor.MiddleCenter, FontStyle.Bold);
                UiSpriteFactory.StretchFill(g2.rectTransform, 10f, 2f, 10f, 2f);
            }

            var btn = borderImg.gameObject.AddComponent<Button>();
            btn.transition = Selectable.Transition.None;
            int idx = i;
            btn.onClick.AddListener(() => FarewellFlow.Instance?.HandleStepButtonClick(idx));

            stepBtns.Add(new StepBtnVisual
            {
                btn = btn,
                bg = innerBg,
                rt = rt,
                mainTxt = mainT,
                g1Txt = g1,
                g2Txt = g2,
                kind = b.kind,
                baseLabel = b.label,
                primedApplied = false
            });
        }
    }

    static void GetButtonColors(FarewellFlow.BtnKind kind, bool waitBlocked, bool primed, out Color bg, out Color txt, out Color border)
    {
        if (waitBlocked)
        {
            bg = new Color(0.376f, 0.353f, 0.408f, 0.40f);
            txt = new Color(0.894f, 0.847f, 0.894f, 0.40f);
            border = new Color(0.86f, 0.80f, 0.86f, 0.12f);
            return;
        }
        if (primed)
        {
            bg = UiSpriteFactory.Hex("#120d14", 0.98f);
            txt = UiSpriteFactory.Hex("#f3dce4");
            border = new Color(0.92f, 0.74f, 0.80f, 0.34f);
            return;
        }
        switch (kind)
        {
            case FarewellFlow.BtnKind.Primary:
                bg = UiSpriteFactory.Hex("#e39057");
                txt = Color.white;
                border = UiSpriteFactory.Hex("#c46d38", 0.6f);
                break;
            case FarewellFlow.BtnKind.Ghost:
                bg = new Color(1f, 0.98f, 0.95f, 0.04f);
                txt = UiSpriteFactory.Hex("#9a7a62");
                border = new Color(0.604f, 0.478f, 0.384f, 0.50f);
                break;
            case FarewellFlow.BtnKind.Soft:
                bg = UiSpriteFactory.Hex("#fbe8dc");
                txt = UiSpriteFactory.Hex("#7a4a32");
                border = new Color(0.75f, 0.51f, 0.37f, 0.35f);
                break;
            case FarewellFlow.BtnKind.Sad:
                bg = new Color(0.149f, 0.118f, 0.149f, 0.94f);
                txt = UiSpriteFactory.Hex("#e4d5da");
                border = new Color(0.86f, 0.76f, 0.82f, 0.18f);
                break;
            default: // Final
                bg = UiSpriteFactory.Hex("#4c425d", 0.95f);
                txt = UiSpriteFactory.Hex("#efe8f4");
                border = new Color(0.84f, 0.78f, 0.92f, 0.22f);
                break;
        }
    }

    float ComputeCardWidth()
    {
        float cw = rootRt != null ? rootRt.rect.width : 1280f;
        if (cw < 100f) cw = Screen.height >= Screen.width ? 390f : 1280f;
        return Mathf.Min(cw * 0.90f, 396f);
    }

    void UpdateCardLayout(bool hasTagCloud)
    {
        bool port = Screen.height >= Screen.width;
        float w = ComputeCardWidth();
        cardRt.sizeDelta = new Vector2(w, cardRt.sizeDelta.y);
        if (hasTagCloud && port)
        {
            // Mobile portrait A2: pin compact card near top so all 60 tags sit cleanly below!
            cardRt.anchorMin = new Vector2(0.5f, 1f);
            cardRt.anchorMax = new Vector2(0.5f, 1f);
            cardRt.pivot = new Vector2(0.5f, 1f);
            cardRt.anchoredPosition = new Vector2(0f, -18f);
        }
        else
        {
            cardRt.anchorMin = new Vector2(0.5f, 0.5f);
            cardRt.anchorMax = new Vector2(0.5f, 0.5f);
            cardRt.pivot = new Vector2(0.5f, 0.5f);
            cardRt.anchoredPosition = Vector2.zero;
        }
    }

    void ResetTagsVisuals()
    {
        for (int i = 0; i < landTags.Count; i++)
        {
            ResetSingleTag(landTags, i);
            ResetSingleTag(portTags, i);
        }
    }

    void ResetSingleTag(List<TagAnimState> list, int i)
    {
        var t = list[i];
        t.clicked = false;
        t.clickAge = 0f;
        t.gone = false;
        t.sparksSpawned = false;
        t.go.SetActive(true);
        t.cg.alpha = 0f;
        t.cg.blocksRaycasts = false;
        t.bg.color = new Color(0.133f, 0.110f, 0.149f, 0.76f);
        t.border.color = new Color(0.80f, 0.74f, 0.78f, 0.24f);
        t.txt.color = new Color(0.79f, 0.745f, 0.784f, 0.72f);
        t.rt.localScale = Vector3.one;
        t.rt.localEulerAngles = new Vector3(0f, 0f, t.rotDeg);
        list[i] = t;
    }

    static float DeterministicRand(int idx, float salt)
    {
        double v = Math.Sin(idx * 12.9898 + salt * 78.233) * 43758.5453;
        return (float)(v - Math.Floor(v));
    }

    void LayoutTags(bool force)
    {
        bool port = Screen.height >= Screen.width;
        Vector2 canvasSize = rootRt.rect.size;
        if (canvasSize.x < 100f || canvasSize.y < 100f)
            canvasSize = port ? new Vector2(390f, 844f) : new Vector2(1280f, 720f);

        if (!force && tagsLaidOutForPortrait == port && Vector2.SqrMagnitude(canvasSize - lastLayoutCanvasSize) < 4f)
            return;

        tagsLaidOutForPortrait = port;
        lastLayoutCanvasSize = canvasSize;

        tagCloudObj.SetActive(!port);
        mobileTagScrollObj.SetActive(port);

        Canvas.ForceUpdateCanvases();
        LayoutRebuilder.ForceRebuildLayoutImmediate(cardRt);

        if (port)
        {
            float cardH = Mathf.Max(220f, cardRt.rect.height);
            var srRt = mobileTagScrollObj.GetComponent<RectTransform>();
            srRt.offsetMax = new Vector2(-8f, -(cardH + 28f));
            return;
        }

        // Exact port of Web layoutTags() 4-band peripheral distribution around centered card!
        float vw = canvasSize.x;
        float vh = canvasSize.y;
        float cw = cardRt.rect.width > 50f ? cardRt.rect.width : 396f;
        float ch = cardRt.rect.height > 50f ? cardRt.rect.height : 280f;

        float pad = 10f;
        float cx1 = Mathf.Max(pad, (vw - cw) * 0.5f - 18f);
        float cx2 = Mathf.Min(vw - pad, (vw + cw) * 0.5f + 18f);
        float cy1 = Mathf.Max(pad, (vh - ch) * 0.5f - 16f);
        float cy2 = Mathf.Min(vh - pad, (vh + ch) * 0.5f + 16f);

        var bands = new List<Rect>();
        if (cx1 - pad >= 60f) bands.Add(new Rect(pad, pad, cx1 - pad, vh - pad * 2f));
        if (vw - pad - cx2 >= 60f) bands.Add(new Rect(cx2, pad, vw - pad - cx2, vh - pad * 2f));
        if (cy1 - pad >= 40f) bands.Add(new Rect(cx1, pad, Mathf.Max(0f, cx2 - cx1), cy1 - pad));
        if (vh - pad - cy2 >= 40f) bands.Add(new Rect(cx1, cy2, Mathf.Max(0f, cx2 - cx1), vh - pad - cy2));
        if (bands.Count == 0) return;

        float weightSum = 0f;
        var weights = new float[bands.Count];
        for (int b = 0; b < bands.Count; b++)
        {
            weights[b] = Mathf.Max(1f, bands[b].width * bands[b].height);
            weightSum += weights[b];
        }

        for (int i = 0; i < landTags.Count; i++)
        {
            var t = landTags[i];
            float pick = DeterministicRand(i, 1f) * weightSum;
            Rect band = bands[0];
            for (int b = 0; b < bands.Count; b++)
            {
                pick -= weights[b];
                if (pick <= 0f) { band = bands[b]; break; }
            }
            float maxW = Mathf.Clamp(band.width - 8f, 136f, 248f);
            float w = Mathf.Min(maxW, t.rt.sizeDelta.x);
            float h = t.rt.sizeDelta.y;
            t.rt.sizeDelta = new Vector2(w, h);
            float spanX = Mathf.Max(0f, band.width - w - 6f);
            float spanY = Mathf.Max(0f, band.height - h - 6f);
            float px = band.x + 3f + DeterministicRand(i, 2f) * spanX;
            float py = band.y + 3f + DeterministicRand(i, 3f) * spanY;
            t.rt.anchoredPosition = new Vector2(Mathf.Round(px), -Mathf.Round(py));
        }
    }

    public void Tick()
    {
        var fw = FarewellFlow.Instance;
        bool running = fw != null && fw.IsRunning;
        if (rootObj == null) return;

        if (!subscribedTagHint && fw != null)
        {
            fw.OnTagBlockedHint += ShowFwToast;
            subscribedTagHint = true;
        }

        if (!running)
        {
            if (rootObj.activeSelf) rootObj.SetActive(false);
            if (fwToastObj != null) fwToastObj.SetActive(false);
            fwToastTimer = 0f;
            lastStep = FarewellFlow.Step.None;
            return;
        }

        if (!rootObj.activeSelf) rootObj.SetActive(true);

        float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
        bool port = Screen.height >= Screen.width;

        if (fw.CurrentStep != lastStep)
        {
            lastStep = fw.CurrentStep;
            wasPortrait = port;
            ApplyStepSetup(fw);
        }
        else if (port != wasPortrait)
        {
            wasPortrait = port;
            if (fw.CurrentStep != FarewellFlow.Step.Progress && fw.CurrentStep != FarewellFlow.Step.SuitcaseEpilogue)
            {
                UpdateCardLayout(fw.ActiveSpec.hasTagCloud);
                if (fw.ActiveSpec.hasTagCloud) LayoutTags(true);
            }
        }

        // White transition curtain
        if (whiteCurtainImg != null)
        {
            bool showCurtain = fw.WhiteCurtainAlpha > 0.002f;
            if (whiteCurtainImg.gameObject.activeSelf != showCurtain) whiteCurtainImg.gameObject.SetActive(showCurtain);
            if (showCurtain)
            {
                whiteCurtainImg.color = new Color(0.988f, 0.984f, 0.976f, fw.WhiteCurtainAlpha);
                whiteCurtainImg.raycastTarget = fw.WhiteCurtainAlpha > 0.1f;
            }
        }

        // Smooth #fw-dim radial vignette & backdrop alpha
        UpdateDimAndBackdrop(fw, dt);

        if (fw.CurrentStep == FarewellFlow.Step.Progress)
        {
            TickProgressScreen(fw);
            return;
        }

        if (fw.CurrentStep == FarewellFlow.Step.SuitcaseEpilogue)
        {
            TickEpilogueScreen(fw);
            return;
        }

        TickDialogCard(fw, dt, port);
        TickSparks(dt);
        if (fwToastTimer > 0f && fwToastObj != null && fwToastCg != null)
        {
            fwToastTimer -= dt;
            if (fwToastTimer <= 0f)
            {
                fwToastTimer = 0f;
                fwToastCg.alpha = 0f;
                fwToastObj.SetActive(false);
            }
            else
            {
                fwToastCg.alpha = fwToastTimer < 0.35f ? Mathf.Clamp01(fwToastTimer / 0.35f) : 1f;
            }
        }
    }

    void UpdateDimAndBackdrop(FarewellFlow fw, float dt)
    {
        float targetDim;
        switch (fw.CurrentDimLevel)
        {
            case FarewellFlow.DimLevel.Soft: targetDim = 0.60f; break;
            case FarewellFlow.DimLevel.Medium: targetDim = 0.84f; break;
            case FarewellFlow.DimLevel.Deep: targetDim = 0.95f; break;
            case FarewellFlow.DimLevel.Abyss: targetDim = 0.985f; break;
            default: targetDim = 0f; break;
        }
        curDimAlpha = Mathf.MoveTowards(curDimAlpha, targetDim, dt * 0.95f);
        if (dimVignetteImg != null)
            dimVignetteImg.color = new Color(0.02f, 0.008f, 0.03f, curDimAlpha);

        Color targetBack = new Color(0.07f, 0.043f, 0.039f, 0.44f);
        if (fw.ActiveSpec.theme == FarewellFlow.CardTheme.Dusk)
            targetBack = new Color(0.031f, 0.020f, 0.031f, 0.62f);
        else if (fw.ActiveSpec.theme == FarewellFlow.CardTheme.DarkLeave)
            targetBack = fw.CurrentStep == FarewellFlow.Step.A3
                ? new Color(0.004f, 0f, 0.012f, 0.88f)
                : new Color(0.008f, 0.004f, 0.020f, 0.82f);

        curBackdropCol = Color.Lerp(curBackdropCol, targetBack, Mathf.Clamp01(dt * 3.5f));
        if (backdropImg != null) backdropImg.color = curBackdropCol;
    }

    void TickDialogCard(FarewellFlow fw, float dt, bool port)
    {
        var spec = fw.ActiveSpec;
        cardCg.alpha = fw.CardVisibilityAlpha;
        cardCg.interactable = !fw.IsTransitioning;
        cardCg.blocksRaycasts = !fw.IsTransitioning;

        // Typewriter rich text (zero-reflow fixed layout via invisible layoutSizerTxt!)
        if (layoutSizerTxt != null) layoutSizerTxt.text = fw.GetCurrentStepText();
        string rich = fw.GetFixedLayoutRichText();
        mainTxt.text = rich;

        // Sobbing cyber-glitch animation (A2: 3.2s intense sob; A3/FinalConfirm: 4.2s gentle sob)
        if (spec.sobGlitch || spec.sobGentle)
        {
            glitch1Txt.text = rich;
            glitch2Txt.text = rich;
            TickSobGlitch(spec.sobGlitch, Time.unscaledTime);
        }

        // Buttons fade-in + interactability + A2 tag wait gray-out (still clickable to trigger "请先看完留言吧...." toast!) + double-confirm label
        bool btnsVis = fw.AreButtonsVisible();
        bool waitBlocked = spec.hasTagCloud && !fw.AreAllTagsClicked;
        bool canReceiveClick = btnsVis && !fw.IsTransitioning;
        btnsCg.alpha = btnsVis ? fw.ButtonsFadeAlpha : 0f;
        btnsCg.interactable = canReceiveClick;
        btnsCg.blocksRaycasts = canReceiveClick;

        for (int i = 0; i < stepBtns.Count; i++)
        {
            var sb = stepBtns[i];
            bool primed = spec.requireDoubleConfirm && fw.PrimedButtonIndex == i;
            if (primed && !sb.primedApplied)
            {
                sb.primedApplied = true;
                sb.mainTxt.text = "再点一次，真的要分开吗…";
                if (sb.g1Txt != null) sb.g1Txt.text = "再点一次，真的要分开吗…";
                if (sb.g2Txt != null) sb.g2Txt.text = "再点一次，真的要分开吗…";
                stepBtns[i] = sb;
            }
            Color bgCol, txtCol, borderCol;
            GetButtonColors(sb.kind, waitBlocked, primed, out bgCol, out txtCol, out borderCol);
            sb.bg.color = bgCol;
            sb.mainTxt.color = txtCol;
            if (sb.rt.GetComponent<Image>() != null) sb.rt.GetComponent<Image>().color = borderCol;
            sb.btn.interactable = canReceiveClick;
        }

        // A2 60 peripheral tags + progressively glowing gold Cancel button
        if (spec.hasTagCloud)
        {
            LayoutTags(false);
            TickTags(fw, dt, port);
            TickCancelGoldGlow(fw.CancelGlowProgress);
        }
    }

    void TickSobGlitch(bool intense, float t)
    {
        float period = intense ? 3.2f : 4.2f;
        float ph = (t % period) / period; // 0..1

        float scaleX = 1f;
        float mainX = 0f, mainY = 0f, mainAlpha = 0.94f;
        float g1Alpha = 0f, g1X = 0f, g1Y = 0f, g1ScaleX = 1f;
        float g2Alpha = 0f, g2X = 0f, g2Y = 0f, g2ScaleX = 1f;
        float scanAlpha = 0f, scanY = 0f;

        if (intense)
        {
            // Exact Web @keyframes fw-sob-main / fw-sob-g1 / fw-sob-g2 / fw-sob-scan
            if (ph >= 0.45f && ph < 0.61f)
            {
                float sub = (ph - 0.45f) / 0.16f;
                int seg = Mathf.FloorToInt(sub * 4f);
                float env = 1f - Mathf.Abs(sub - 0.35f) * 0.9f;
                float dir = (seg % 2 == 0) ? 1f : -1f;
                scaleX = 1f + (seg == 1 ? 0.14f : 0.09f) * env;
                mainX = dir * 1.1f * env;
                mainY = -dir * 0.6f * env;
                mainAlpha = (seg % 2 == 0) ? 0.66f : 0.88f;
                g1Alpha = 0.82f * env; g1X = dir * 7.5f * env; g1Y = -0.6f * dir; g1ScaleX = 1.18f;
                g2Alpha = 0.78f * env; g2X = -dir * 7.5f * env; g2Y = 0.6f * dir; g2ScaleX = 1.16f;
                scanAlpha = (seg % 2 == 0) ? 0.52f : 0.24f;
                scanY = dir * 1.8f;
            }
            else if (ph >= 0.71f && ph < 0.79f)
            {
                float sub = (ph - 0.71f) / 0.08f;
                float dir = sub < 0.5f ? -1f : 1f;
                scaleX = 1.07f;
                mainX = dir * 0.65f; mainY = 0.35f; mainAlpha = 0.76f;
                g1Alpha = 0.52f; g1X = -dir * 5.2f; g1ScaleX = 1.12f;
                g2Alpha = 0.48f; g2X = dir * 5.2f; g2ScaleX = 1.11f;
                scanAlpha = 0.34f; scanY = 1.2f;
            }
        }
        else
        {
            // Gentle A3 / FinalConfirm sob rhythm
            if (ph >= 0.54f && ph < 0.62f)
            {
                float sub = (ph - 0.54f) / 0.08f;
                float dir = sub < 0.5f ? 1f : -1f;
                scaleX = 1.05f;
                mainX = dir * 0.45f; mainY = -0.35f * dir; mainAlpha = 0.80f;
                g1Alpha = 0.45f; g1X = dir * 4.5f; g1ScaleX = 1.09f;
                g2Alpha = 0.42f; g2X = -dir * 4.5f; g2ScaleX = 1.08f;
                scanAlpha = 0.24f;
            }
            else if (ph >= 0.73f && ph < 0.78f)
            {
                scaleX = 1.03f; mainAlpha = 0.84f;
                g1Alpha = 0.26f; g1X = 3.0f;
                g2Alpha = 0.24f; g2X = -3.0f;
            }
        }

        mainTxt.rectTransform.localScale = new Vector3(scaleX, 1f, 1f);
        mainTxt.rectTransform.anchoredPosition = new Vector2(mainX, mainY);
        var mc = mainTxt.color; mc.a = mainAlpha; mainTxt.color = mc;

        glitch1Txt.color = new Color(0.604f, 0.769f, 0.878f, g1Alpha);
        glitch1Txt.rectTransform.anchoredPosition = new Vector2(g1X, g1Y);
        glitch1Txt.rectTransform.localScale = new Vector3(g1ScaleX, 1f, 1f);

        glitch2Txt.color = new Color(0.886f, 0.620f, 0.722f, g2Alpha);
        glitch2Txt.rectTransform.anchoredPosition = new Vector2(g2X, g2Y);
        glitch2Txt.rectTransform.localScale = new Vector3(g2ScaleX, 1f, 1f);

        scanlineImg.color = new Color(1f, 1f, 1f, scanAlpha);
        scanlineRt.anchoredPosition = new Vector2(0f, scanY);

        // Synchronized subtle button cyber-glitch
        for (int i = 0; i < stepBtns.Count; i++)
        {
            var sb = stepBtns[i];
            sb.rt.localScale = new Vector3(1f + (scaleX - 1f) * 0.28f, 1f, 1f);
            if (sb.g1Txt != null)
            {
                sb.g1Txt.color = new Color(0.604f, 0.769f, 0.878f, g1Alpha * 0.85f);
                sb.g1Txt.rectTransform.anchoredPosition = new Vector2(g1X * 0.65f, g1Y * 0.5f);
            }
            if (sb.g2Txt != null)
            {
                sb.g2Txt.color = new Color(0.886f, 0.620f, 0.722f, g2Alpha * 0.85f);
                sb.g2Txt.rectTransform.anchoredPosition = new Vector2(g2X * 0.65f, g2Y * 0.5f);
            }
        }
    }

    void TickTags(FarewellFlow fw, float dt, bool port)
    {
        var list = port ? portTags : landTags;
        float cardLeave = fw.IsTransitioning ? fw.CardVisibilityAlpha : 1f;

        for (int i = 0; i < list.Count; i++)
        {
            var t = list[i];
            if (t.gone) continue;

            // Sync if clicked externally (e.g. QA / tests)
            if (!t.clicked && fw.TagClicked[i])
            {
                t.clicked = true;
                t.clickAge = 1.2f; // immediately disappear for QA snapshots
            }

            if (!t.clicked)
            {
                float showTime = fw.GetTagRevealTime(i, port);
                float reveal = Mathf.Clamp01((fw.StepElapsed - showTime) / 0.55f);
                t.cg.alpha = reveal * 0.84f * cardLeave;
                t.cg.blocksRaycasts = reveal > 0.25f && !fw.IsTransitioning;
            }
            else
            {
                t.clickAge += dt;
                t.cg.blocksRaycasts = false;
                if (t.clickAge < 0.12f)
                {
                    // Stage 1 (fw-tag-hit): snap dark black + crisp white text
                    t.cg.alpha = 1f;
                    t.bg.color = UiSpriteFactory.Hex("#070509", 0.98f);
                    t.border.color = new Color(1f, 0.93f, 0.82f, 0.60f);
                    t.txt.color = UiSpriteFactory.Hex("#fff6ee");
                    t.rt.localScale = Vector3.one * 1.04f;
                }
                else if (t.clickAge < 0.43f)
                {
                    // Stage 2 (fw-tag-glint): crystal gold flash!
                    t.cg.alpha = 1f;
                    t.bg.color = UiSpriteFactory.Hex("#ffe4a0", 0.98f);
                    t.border.color = UiSpriteFactory.Hex("#fff6da");
                    t.txt.color = UiSpriteFactory.Hex("#2a1a10");
                    t.rt.localScale = Vector3.one * 1.08f;
                }
                else if (t.clickAge < 1.05f)
                {
                    // Stage 3 (fw-tag-gone): fade out & drift slightly smaller
                    float k = (t.clickAge - 0.43f) / 0.62f;
                    t.cg.alpha = 1f - k;
                    t.rt.localScale = Vector3.one * Mathf.Lerp(1.08f, 0.88f, k);
                }
                else
                {
                    t.gone = true;
                    t.go.SetActive(false);
                }
            }
            list[i] = t;
        }
    }

    void TickCancelGoldGlow(float progress)
    {
        float t = Mathf.Clamp01(progress);
        float e = Mathf.Pow(t, 0.72f);

        if (t >= 0.999f)
        {
            // Full 60/60: radiant crystal cream-gold pulsing button!
            float pulse = 0.5f + 0.5f * Mathf.Sin(Time.unscaledTime * 4.2f);
            cancelBgImg.color = Color.Lerp(UiSpriteFactory.Hex("#ffe9ad"), UiSpriteFactory.Hex("#fff9dc"), pulse);
            cancelBorderImg.color = UiSpriteFactory.Hex("#fffbe6");
            cancelTxt.color = UiSpriteFactory.Hex("#a86f06");
            cancelGlowHalo.color = new Color(1f, 0.90f, 0.58f, 0.45f + 0.25f * pulse);
            cancelBtnRt.localScale = Vector3.one * (1.07f + 0.02f * pulse);
            return;
        }

        // Smooth gold glow ramp with crisp readable contrast at every progress percentage!
        Color dimTxt = new Color(0.76f, 0.70f, 0.76f, 0.54f);
        Color midGlowTxt = new Color(1.0f, 0.97f, 0.85f, 0.96f);
        Color highGoldTxt = UiSpriteFactory.Hex("#7a4a04");
        cancelTxt.color = e < 0.42f
            ? Color.Lerp(dimTxt, midGlowTxt, e / 0.42f)
            : Color.Lerp(midGlowTxt, highGoldTxt, (e - 0.42f) / 0.58f);
        cancelBgImg.color = new Color(1f, 0.845f, 0.52f, 0.04f + 0.72f * e);
        cancelBorderImg.color = Color.Lerp(new Color(0.82f, 0.74f, 0.80f, 0.24f), new Color(1f, 0.94f, 0.72f, 0.95f), e);
        cancelGlowHalo.color = new Color(1f, 0.87f, 0.54f, 0.48f * e);
        cancelBtnRt.localScale = Vector3.one * (1f + 0.08f * e);
    }

    void TickProgressScreen(FarewellFlow fw)
    {
        progressCg.alpha = Mathf.Clamp01(fw.StepElapsed / 1.1f);
        progPctTxt.text = fw.ProgressDisplayPct + "%";
        progFillImg.rectTransform.anchorMax = new Vector2(Mathf.Clamp01(fw.ProgressPct / 100f), 1f);
        if (fw.ProgressCaption != lastProgCaption)
        {
            lastProgCaption = fw.ProgressCaption;
            progStepTxt.text = lastProgCaption;
        }
    }

    void TickEpilogueScreen(FarewellFlow fw)
    {
        epilogueStageCg.alpha = fw.EpilogueStageAlpha;
        epilogueCaptionTxt.text = fw.GetFixedLayoutRichText();
    }

    void TickSparks(float dt)
    {
        for (int i = sparks.Count - 1; i >= 0; i--)
        {
            var sp = sparks[i];
            sp.age += dt;
            if (sp.age >= sp.dur || sp.rt == null)
            {
                if (sp.rt != null) UnityEngine.Object.Destroy(sp.rt.gameObject);
                sparks.RemoveAt(i);
                continue;
            }
            float u = sp.age / sp.dur;
            float ease = 1f - (1f - u) * (1f - u);
            sp.rt.anchoredPosition = sp.startPos + sp.delta * ease;
            sp.rt.localScale = Vector3.one * Mathf.Lerp(1f, 0.2f, u);
            var c = sp.img.color;
            c.a = 1f - u;
            sp.img.color = c;
            sparks[i] = sp;
        }
    }
}
