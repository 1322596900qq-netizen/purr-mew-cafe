using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.UI;

// UGUI 沉浸式覆盖层控制器：
// 1. 3D 照片墙 HUD（顶部标题条 + 底部翻页/逐张浏览/全部翻正面/分手回忆入口，1:1 对齐 16_ui_photo_wall.png）
// 2. 高清无裁切等比大图灯箱（原比例照片 + 标题 + 日期 + 原文留言含留白 "" + 上/下一张）
// 3. 分手后空白相册留言编辑器（背面字 & 墙面留言条）
// 4. 拍照确认保存弹窗（预览图 + 不保存 / 保存到相册）+ 拍照相册浏览器
// 5. 完整告别仪式（逐字文案 + 60 个可点挽留标签 + 渐亮取消按钮 + 5 阶段进度条 + 行李箱尾声）
public class PurrMewOverlays : MonoBehaviour
{
    public bool IsLightboxOpen => PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.IsLightboxOpen;
    public bool IsSnapshotSaveOpen => snapSaveRoot != null && snapSaveRoot.activeSelf;
    public bool IsSnapshotAlbumOpen => snapAlbumRoot != null && snapAlbumRoot.activeSelf;
    public bool IsNoteEditorOpen => noteEditRoot != null && noteEditRoot.activeSelf;
    public bool IsFarewellOpen => FarewellFlow.Instance != null && FarewellFlow.Instance.IsRunning;

    public bool IsBlockingOverlayOpen => IsLightboxOpen || IsSnapshotSaveOpen || IsSnapshotAlbumOpen || IsNoteEditorOpen || IsFarewellOpen;

    // 1. Photo Wall HUD
    GameObject pwHudRoot;
    Text pwTitleTxt, pwSubTxt, pwPageTxt;
    Button pwFarewellBtn, pwEditNoteBtn, pwEditStripBtn, pwClearBtn;

    // 2. Lightbox
    GameObject lightboxRoot;
    RawImage lbPhotoRaw;
    AspectRatioFitter lbFitter;
    Text lbTitleTxt, lbDateTxt, lbNoteTxt, lbIndexTxt;
    int lastLbGlobalIdx = -1;

    // 3. Note Editor (user album only)
    GameObject noteEditRoot;
    Text noteEditHeader;
    InputField noteInput;
    InputField authorInput;
    bool editingWallStrip;
    int editingPhotoSlot = -1;

    // 4. Snapshot Save Modal
    GameObject snapSaveRoot;
    RawImage snapPreviewRaw;
    AspectRatioFitter snapPreviewFitter;
    Texture2D pendingSnapTex;

    // 5. Snapshot Album Browser
    GameObject snapAlbumRoot;
    RectTransform snapGridContent;
    Text snapAlbumCountTxt;
    Button snapApplyWallBtn;
    readonly List<Texture2D> loadedSnapThumbs = new List<Texture2D>();

    // 6. Farewell Flow
    GameObject fwRoot;
    Text fwBodyTxt;
    RectTransform fwBtnRow;
    GameObject fwA2ScrollObj;
    RectTransform fwA2GridContent;
    readonly List<Image> fwTagImgs = new List<Image>();
    readonly List<Text> fwTagTxts = new List<Text>();
    Image fwCancelBtnBg;
    Text fwCancelBtnTxt;
    GameObject fwProgObj;
    Image fwProgFill;
    Text fwProgCaption;
    GameObject fwSuitcaseObj;
    RawImage fwSuitcaseRaw;
    FarewellFlow.Step lastFwStep = FarewellFlow.Step.None;

    Action<string> showToast;

    public void Init(Transform canvasRoot, Action<string> toastCallback)
    {
        showToast = toastCallback;
        BuildPhotoWallHud(canvasRoot);
        BuildLightbox(canvasRoot);
        BuildNoteEditor(canvasRoot);
        BuildSnapshotSaveModal(canvasRoot);
        BuildSnapshotAlbumModal(canvasRoot);
        BuildFarewellOverlay(canvasRoot);
    }

    // =========================================================================
    // 1. 3D 照片墙 HUD（1:1 对齐 16_ui_photo_wall.png）
    // =========================================================================
    void BuildPhotoWallHud(Transform parent)
    {
        var rt = UiSpriteFactory.CreateRect("PhotoWallHud", parent);
        UiSpriteFactory.StretchFill(rt);
        pwHudRoot = rt.gameObject;

        // 顶部栏
        var topBar = UiSpriteFactory.CreateImage("PwTopBar", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#241c2c", 0.90f), true);
        topBar.rectTransform.anchorMin = new Vector2(0f, 1f);
        topBar.rectTransform.anchorMax = new Vector2(1f, 1f);
        topBar.rectTransform.pivot = new Vector2(0.5f, 1f);
        topBar.rectTransform.offsetMin = new Vector2(14f, -66f);
        topBar.rectTransform.offsetMax = new Vector2(-14f, -10f);

        pwTitleTxt = UiSpriteFactory.CreateText("PwTitle", topBar.transform, "我们的回忆（共 190 张 · 每页 10 张）", 15, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
        pwTitleTxt.rectTransform.anchorMin = new Vector2(0f, 0.5f);
        pwTitleTxt.rectTransform.anchorMax = new Vector2(1f, 1f);
        pwTitleTxt.rectTransform.offsetMin = new Vector2(16f, -2f);
        pwTitleTxt.rectTransform.offsetMax = new Vector2(-124f, -4f);

        pwSubTxt = UiSpriteFactory.CreateText("PwSub", topBar.transform, "轻点照片放大 · 再点一下或点「逐张浏览」看原比例全图，留言在照片下方", 11, new Color(0.86f, 0.80f, 0.78f, 0.92f), TextAnchor.MiddleLeft);
        pwSubTxt.rectTransform.anchorMin = new Vector2(0f, 0f);
        pwSubTxt.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        pwSubTxt.rectTransform.offsetMin = new Vector2(16f, 4f);
        pwSubTxt.rectTransform.offsetMax = new Vector2(-124f, 0f);

        UiSpriteFactory.CreatePillButton("BtnReturnRoom", topBar.transform, "✕ 返回房间", 13, UiSpriteFactory.Hex("#6d4644", 0.92f), Color.white, () =>
        {
            PhotoWallSystem.Instance?.ExitPhotoWallMode();
        }, out var retBg, out _);
        retBg.rectTransform.anchorMin = new Vector2(1f, 0.5f);
        retBg.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        retBg.rectTransform.pivot = new Vector2(1f, 0.5f);
        retBg.rectTransform.anchoredPosition = new Vector2(-12f, 0f);
        retBg.rectTransform.sizeDelta = new Vector2(102f, 34f);

        // 底部大面板（精确 3 行居中：翻页行 / 逐张浏览+全部翻正面 / 告别回忆按钮）
        var botBar = UiSpriteFactory.CreateImage("PwBotBar", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#201828", 0.92f), true);
        botBar.rectTransform.anchorMin = new Vector2(0f, 0f);
        botBar.rectTransform.anchorMax = new Vector2(1f, 0f);
        botBar.rectTransform.pivot = new Vector2(0.5f, 0f);
        botBar.rectTransform.offsetMin = new Vector2(14f, 10f);
        botBar.rectTransform.offsetMax = new Vector2(-14f, 142f);

        var vlg = botBar.gameObject.AddComponent<VerticalLayoutGroup>();
        vlg.padding = new RectOffset(16, 16, 8, 8);
        vlg.spacing = 7f;
        vlg.childAlignment = TextAnchor.MiddleCenter;
        vlg.childControlWidth = true;
        vlg.childControlHeight = true;
        vlg.childForceExpandWidth = true;
        vlg.childForceExpandHeight = false;

        // Row 1: 上一页 / X / Y 页 / 下一页
        var row1 = CreateHorizRow("PwRow1", botBar.transform, 32f, 14f);
        UiSpriteFactory.CreatePillButton("BtnPrevPage", row1, "‹ 上一页", 13, UiSpriteFactory.Hex("#3a3146"), Color.white, () => PhotoWallSystem.Instance?.PrevPage(), out var prevBg, out _);
        prevBg.rectTransform.sizeDelta = new Vector2(92f, 30f);

        pwPageTxt = UiSpriteFactory.CreateText("PageLabel", row1, "1 / 19 页", 14, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        pwPageTxt.rectTransform.sizeDelta = new Vector2(88f, 30f);

        UiSpriteFactory.CreatePillButton("BtnNextPage", row1, "下一页 ›", 13, UiSpriteFactory.Hex("#3a3146"), Color.white, () => PhotoWallSystem.Instance?.NextPage(), out var nextBg, out _);
        nextBg.rectTransform.sizeDelta = new Vector2(92f, 30f);

        // Row 2: 逐张浏览 / 全部翻正面 (+ 个人相册编辑按钮)
        var row2 = CreateHorizRow("PwRow2", botBar.transform, 32f, 10f);
        UiSpriteFactory.CreatePillButton("BtnBrowse", row2, "逐张浏览", 13, UiSpriteFactory.Hex("#3a3146"), Color.white, () =>
        {
            if (PhotoWallSystem.Instance != null) PhotoWallSystem.Instance.OpenLightbox(PhotoWallSystem.Instance.GlobalIndexOfSlot(0));
        }, out var brBg, out _);
        brBg.rectTransform.sizeDelta = new Vector2(104f, 30f);

        UiSpriteFactory.CreatePillButton("BtnResetFlip", row2, "全部翻正面", 13, UiSpriteFactory.Hex("#3a3146"), Color.white, () =>
        {
            PhotoWallSystem.Instance?.ResetAllFlips();
        }, out var flBg, out _);
        flBg.rectTransform.sizeDelta = new Vector2(110f, 30f);

        pwEditNoteBtn = UiSpriteFactory.CreatePillButton("BtnEditNote", row2, "写背面字", 13, UiSpriteFactory.Hex("#4d3c5c"), Color.white, () =>
        {
            int slot = PhotoWallSystem.Instance != null && PhotoWallSystem.Instance.FocusedCard >= 0 ? PhotoWallSystem.Instance.FocusedCard : 0;
            OpenNoteEditor(false, PhotoWallSystem.Instance != null ? PhotoWallSystem.Instance.GlobalIndexOfSlot(slot) : 0);
        }, out var enBg, out _);
        enBg.rectTransform.sizeDelta = new Vector2(94f, 30f);

        pwEditStripBtn = UiSpriteFactory.CreatePillButton("BtnEditStrip", row2, "编辑留言条", 13, UiSpriteFactory.Hex("#4d3c5c"), Color.white, () =>
        {
            OpenNoteEditor(true, -1);
        }, out var esBg, out _);
        esBg.rectTransform.sizeDelta = new Vector2(106f, 30f);

        pwClearBtn = UiSpriteFactory.CreatePillButton("BtnClearAlbum", row2, "清空相册", 12, UiSpriteFactory.Hex("#6d3a3f"), Color.white, () =>
        {
            PhotoAlbumData.Instance?.ClearUserAlbum();
            PhotoWallSystem.Instance?.RefreshCards();
            showToast?.Invoke("已清空空白相册");
        }, out var clBg, out _);
        clBg.rectTransform.sizeDelta = new Vector2(88f, 30f);

        // Row 3: 告别回忆入口（仅回忆模式显示）
        pwFarewellBtn = UiSpriteFactory.CreatePillButton("BtnFarewell", botBar.transform, "只想要猫咖？不想要与小陈的回忆？", 13,
            UiSpriteFactory.Hex("#2c2235", 0.90f), new Color(0.95f, 0.90f, 0.88f, 0.94f), () =>
            {
                PhotoWallSystem.Instance?.ExitPhotoWallMode();
                FarewellFlow.Instance?.StartFarewell();
            }, out var fwBg, out _, UiSpriteFactory.OutlinePillSprite);
        var fwLe = fwBg.gameObject.AddComponent<LayoutElement>();
        fwLe.preferredHeight = 36f;
        fwLe.minHeight = 36f;

        pwHudRoot.SetActive(false);
    }

    static RectTransform CreateHorizRow(string name, Transform parent, float height, float spacing)
    {
        var r = UiSpriteFactory.CreateRect(name, parent);
        var le = r.gameObject.AddComponent<LayoutElement>();
        le.preferredHeight = height;
        le.minHeight = height;
        var hlg = r.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = spacing;
        hlg.childAlignment = TextAnchor.MiddleCenter;
        hlg.childControlWidth = false;
        hlg.childControlHeight = false;
        hlg.childForceExpandWidth = false;
        hlg.childForceExpandHeight = false;
        return r;
    }

    // =========================================================================
    // 2. 无裁切高清大图灯箱
    // =========================================================================
    void BuildLightbox(Transform parent)
    {
        var rt = UiSpriteFactory.CreateRect("PhotoLightbox", parent);
        UiSpriteFactory.StretchFill(rt);
        lightboxRoot = rt.gameObject;

        var scrim = UiSpriteFactory.CreateImage("Scrim", rt, null, new Color(0.04f, 0.03f, 0.06f, 0.92f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(scrim.rectTransform);

        var card = UiSpriteFactory.CreateImage("LbCard", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#1e1726", 0.96f), true);
        card.rectTransform.anchorMin = new Vector2(0.08f, 0.06f);
        card.rectTransform.anchorMax = new Vector2(0.92f, 0.94f);
        card.rectTransform.offsetMin = Vector2.zero;
        card.rectTransform.offsetMax = Vector2.zero;

        // 顶部标题与关闭
        lbTitleTxt = UiSpriteFactory.CreateText("LbTitle", card.transform, "", 17, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
        lbTitleTxt.rectTransform.anchorMin = new Vector2(0f, 1f);
        lbTitleTxt.rectTransform.anchorMax = new Vector2(1f, 1f);
        lbTitleTxt.rectTransform.offsetMin = new Vector2(20f, -44f);
        lbTitleTxt.rectTransform.offsetMax = new Vector2(-120f, -10f);

        lbDateTxt = UiSpriteFactory.CreateText("LbDate", card.transform, "", 12, new Color(0.84f, 0.78f, 0.72f), TextAnchor.MiddleRight);
        lbDateTxt.rectTransform.anchorMin = new Vector2(1f, 1f);
        lbDateTxt.rectTransform.anchorMax = new Vector2(1f, 1f);
        lbDateTxt.rectTransform.pivot = new Vector2(1f, 1f);
        lbDateTxt.rectTransform.anchoredPosition = new Vector2(-56f, -12f);
        lbDateTxt.rectTransform.sizeDelta = new Vector2(150f, 28f);

        UiSpriteFactory.CreateIconButton("BtnLbClose", card.transform, UiSpriteFactory.CircleSprite, UiSpriteFactory.Hex("#473957"), UiSpriteFactory.CloseIconSprite, Color.white, 15f, () =>
        {
            PhotoWallSystem.Instance?.CloseLightbox();
        }, out var cBg, out _);
        cBg.rectTransform.anchorMin = new Vector2(1f, 1f);
        cBg.rectTransform.anchorMax = new Vector2(1f, 1f);
        cBg.rectTransform.pivot = new Vector2(1f, 1f);
        cBg.rectTransform.anchoredPosition = new Vector2(-12f, -10f);
        cBg.rectTransform.sizeDelta = new Vector2(34f, 34f);

        // 照片等比容器
        var photoArea = UiSpriteFactory.CreateRect("PhotoArea", card.transform);
        photoArea.anchorMin = new Vector2(0f, 0f);
        photoArea.anchorMax = new Vector2(1f, 1f);
        photoArea.offsetMin = new Vector2(56f, 108f);
        photoArea.offsetMax = new Vector2(-56f, -52f);

        var imgGo = UiSpriteFactory.CreateRect("PhotoRaw", photoArea);
        UiSpriteFactory.StretchFill(imgGo);
        lbPhotoRaw = imgGo.gameObject.AddComponent<RawImage>();
        lbPhotoRaw.raycastTarget = false;
        lbFitter = imgGo.gameObject.AddComponent<AspectRatioFitter>();
        lbFitter.aspectMode = AspectRatioFitter.AspectMode.FitInParent;

        // 左右切图按钮
        UiSpriteFactory.CreatePillButton("BtnLbPrev", card.transform, "‹", 24, UiSpriteFactory.Hex("#362b45", 0.85f), Color.white, () => PhotoWallSystem.Instance?.StepLightbox(-1), out var lpBg, out _);
        lpBg.rectTransform.anchorMin = new Vector2(0f, 0.54f);
        lpBg.rectTransform.anchorMax = new Vector2(0f, 0.54f);
        lpBg.rectTransform.anchoredPosition = new Vector2(28f, 0f);
        lpBg.rectTransform.sizeDelta = new Vector2(40f, 56f);

        UiSpriteFactory.CreatePillButton("BtnLbNext", card.transform, "›", 24, UiSpriteFactory.Hex("#362b45", 0.85f), Color.white, () => PhotoWallSystem.Instance?.StepLightbox(1), out var lnBg, out _);
        lnBg.rectTransform.anchorMin = new Vector2(1f, 0.54f);
        lnBg.rectTransform.anchorMax = new Vector2(1f, 0.54f);
        lnBg.rectTransform.anchoredPosition = new Vector2(-28f, 0f);
        lnBg.rectTransform.sizeDelta = new Vector2(40f, 56f);

        // 底部留言与序号
        lbNoteTxt = UiSpriteFactory.CreateText("LbNote", card.transform, "", 15, UiSpriteFactory.Hex("#fff3e2"), TextAnchor.MiddleCenter);
        lbNoteTxt.rectTransform.anchorMin = new Vector2(0f, 0f);
        lbNoteTxt.rectTransform.anchorMax = new Vector2(1f, 0f);
        lbNoteTxt.rectTransform.offsetMin = new Vector2(28f, 34f);
        lbNoteTxt.rectTransform.offsetMax = new Vector2(-28f, 98f);

        lbIndexTxt = UiSpriteFactory.CreateText("LbIndex", card.transform, "", 12, new Color(0.75f, 0.70f, 0.78f), TextAnchor.MiddleCenter);
        lbIndexTxt.rectTransform.anchorMin = new Vector2(0f, 0f);
        lbIndexTxt.rectTransform.anchorMax = new Vector2(1f, 0f);
        lbIndexTxt.rectTransform.offsetMin = new Vector2(0f, 8f);
        lbIndexTxt.rectTransform.offsetMax = new Vector2(0f, 30f);

        lightboxRoot.SetActive(false);
    }

    // =========================================================================
    // 3. 个人空白相册留言编辑器
    // =========================================================================
    void BuildNoteEditor(Transform parent)
    {
        var rt = UiSpriteFactory.CreateRect("NoteEditorModal", parent);
        UiSpriteFactory.StretchFill(rt);
        noteEditRoot = rt.gameObject;

        var scrim = UiSpriteFactory.CreateImage("Scrim", rt, null, new Color(0, 0, 0, 0.65f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(scrim.rectTransform);

        var card = UiSpriteFactory.CreateImage("Card", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#261e30", 0.97f), true);
        card.rectTransform.sizeDelta = new Vector2(360f, 240f);

        noteEditHeader = UiSpriteFactory.CreateText("Header", card.transform, "编辑留言", 16, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        noteEditHeader.rectTransform.anchoredPosition = new Vector2(0f, 86f);
        noteEditHeader.rectTransform.sizeDelta = new Vector2(320f, 28f);

        noteInput = CreateInput("NoteInput", card.transform, "写下你想说的话...", new Vector2(0f, 24f), new Vector2(316f, 68f), true);
        authorInput = CreateInput("AuthorInput", card.transform, "署名", new Vector2(0f, -34f), new Vector2(316f, 34f), false);

        UiSpriteFactory.CreatePillButton("BtnSaveNote", card.transform, "保存", 14, UiSpriteFactory.Hex("#df8752"), Color.white, SaveNoteEdit, out var sBg, out _);
        sBg.rectTransform.anchoredPosition = new Vector2(-68f, -84f);
        sBg.rectTransform.sizeDelta = new Vector2(120f, 36f);

        UiSpriteFactory.CreatePillButton("BtnCancelNote", card.transform, "取消", 14, UiSpriteFactory.Hex("#463954"), Color.white, () => noteEditRoot.SetActive(false), out var cBg, out _);
        cBg.rectTransform.anchoredPosition = new Vector2(68f, -84f);
        cBg.rectTransform.sizeDelta = new Vector2(120f, 36f);

        noteEditRoot.SetActive(false);
    }

    static InputField CreateInput(string name, Transform parent, string placeholder, Vector2 pos, Vector2 size, bool multiLine)
    {
        var bg = UiSpriteFactory.CreateImage(name, parent, UiSpriteFactory.SmallCardSprite, UiSpriteFactory.Hex("#191320"), true);
        bg.rectTransform.anchoredPosition = pos;
        bg.rectTransform.sizeDelta = size;

        var txt = UiSpriteFactory.CreateText("Text", bg.transform, "", 13, Color.white, TextAnchor.UpperLeft);
        UiSpriteFactory.StretchFill(txt.rectTransform, 10f, 6f, 10f, 6f);
        txt.supportRichText = false;

        var ph = UiSpriteFactory.CreateText("Placeholder", bg.transform, placeholder, 13, new Color(0.62f, 0.58f, 0.66f), TextAnchor.UpperLeft);
        UiSpriteFactory.StretchFill(ph.rectTransform, 10f, 6f, 10f, 6f);

        var input = bg.gameObject.AddComponent<InputField>();
        input.textComponent = txt;
        input.placeholder = ph;
        input.lineType = multiLine ? InputField.LineType.MultiLineNewline : InputField.LineType.SingleLine;
        return input;
    }

    public void OpenNoteEditor(bool wallStrip, int photoSlotIdx)
    {
        if (PhotoAlbumData.Instance == null) return;
        if (PhotoAlbumData.Instance.IsMemoryMode)
        {
            showToast?.Invoke(PhotoAlbumData.Instance.GetWallNoteText() + " — " + PhotoAlbumData.Instance.GetWallNoteAuthor());
            return;
        }
        editingWallStrip = wallStrip;
        editingPhotoSlot = photoSlotIdx;
        noteEditHeader.text = wallStrip ? "编辑墙面留言条" : $"编辑相框 #{photoSlotIdx + 1:D2} 背面字";
        noteInput.text = wallStrip ? PhotoAlbumData.Instance.GetWallNoteText() : PhotoAlbumData.Instance.GetPhoto(photoSlotIdx).note;
        authorInput.gameObject.SetActive(wallStrip);
        if (wallStrip) authorInput.text = PhotoAlbumData.Instance.GetWallNoteAuthor();
        noteEditRoot.SetActive(true);
    }

    void SaveNoteEdit()
    {
        if (PhotoAlbumData.Instance != null)
        {
            if (editingWallStrip) PhotoAlbumData.Instance.SetWallNote(noteInput.text, authorInput.text);
            else PhotoAlbumData.Instance.UpdateUserSlotNote(editingPhotoSlot, noteInput.text);
            PhotoWallSystem.Instance?.RefreshCards();
            showToast?.Invoke("已保存留言");
        }
        noteEditRoot.SetActive(false);
    }

    // =========================================================================
    // 4. 拍照确认保存弹窗（1:1 Web snap-save-modal）
    // =========================================================================
    void BuildSnapshotSaveModal(Transform parent)
    {
        var rt = UiSpriteFactory.CreateRect("SnapSaveModal", parent);
        UiSpriteFactory.StretchFill(rt);
        snapSaveRoot = rt.gameObject;

        var scrim = UiSpriteFactory.CreateImage("Scrim", rt, null, new Color(0.05f, 0.04f, 0.08f, 0.72f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(scrim.rectTransform);

        var card = UiSpriteFactory.CreateImage("Card", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#241c2e", 0.97f), true);
        card.rectTransform.sizeDelta = new Vector2(440f, 360f);

        var title = UiSpriteFactory.CreateText("Title", card.transform, "要保存到拍照相册吗？", 16, Color.white, TextAnchor.MiddleCenter, FontStyle.Bold);
        title.rectTransform.anchoredPosition = new Vector2(0f, 150f);
        title.rectTransform.sizeDelta = new Vector2(380f, 28f);

        var pBox = UiSpriteFactory.CreateRect("PreviewBox", card.transform);
        pBox.anchorMin = new Vector2(0.06f, 0.22f);
        pBox.anchorMax = new Vector2(0.94f, 0.86f);
        pBox.offsetMin = Vector2.zero;
        pBox.offsetMax = Vector2.zero;

        var pRaw = UiSpriteFactory.CreateRect("PreviewRaw", pBox);
        UiSpriteFactory.StretchFill(pRaw);
        snapPreviewRaw = pRaw.gameObject.AddComponent<RawImage>();
        snapPreviewFitter = pRaw.gameObject.AddComponent<AspectRatioFitter>();
        snapPreviewFitter.aspectMode = AspectRatioFitter.AspectMode.FitInParent;

        UiSpriteFactory.CreatePillButton("BtnDiscardSnap", card.transform, "不保存", 14, UiSpriteFactory.Hex("#473b56"), Color.white, () =>
        {
            ClearPendingSnap();
            snapSaveRoot.SetActive(false);
            showToast?.Invoke("已取消保存这张拍照");
        }, out var dBg, out _);
        dBg.rectTransform.anchoredPosition = new Vector2(-84f, -142f);
        dBg.rectTransform.sizeDelta = new Vector2(142f, 38f);

        UiSpriteFactory.CreatePillButton("BtnConfirmSnap", card.transform, "保存到相册", 14, UiSpriteFactory.Hex("#df8752"), Color.white, () =>
        {
            if (pendingSnapTex != null && SnapshotAlbum.Instance != null)
            {
                string rn = RoomManager.Instance?.ActiveSpec?.label ?? "呼噜喵语馆";
                SnapshotAlbum.Instance.SavePreviewTexture(pendingSnapTex, rn);
                showToast?.Invoke($"已保存到拍照相册！（共 {SnapshotAlbum.Instance.Count} 张）");
            }
            ClearPendingSnap();
            snapSaveRoot.SetActive(false);
        }, out var okBg, out _);
        okBg.rectTransform.anchoredPosition = new Vector2(84f, -142f);
        okBg.rectTransform.sizeDelta = new Vector2(142f, 38f);

        snapSaveRoot.SetActive(false);
    }

    public void OpenSnapshotSavePreview(Texture2D previewTex)
    {
        ClearPendingSnap();
        pendingSnapTex = previewTex;
        if (snapPreviewRaw != null && previewTex != null)
        {
            snapPreviewRaw.texture = previewTex;
            snapPreviewFitter.aspectRatio = previewTex.width / (float)Mathf.Max(1, previewTex.height);
        }
        snapSaveRoot.SetActive(true);
    }

    void ClearPendingSnap()
    {
        if (snapPreviewRaw != null) snapPreviewRaw.texture = null;
        if (pendingSnapTex != null) { Destroy(pendingSnapTex); pendingSnapTex = null; }
    }

    // =========================================================================
    // 5. 拍照相册浏览器（从封面「相册」或房间内打开）
    // =========================================================================
    void BuildSnapshotAlbumModal(Transform parent)
    {
        var rt = UiSpriteFactory.CreateRect("SnapAlbumModal", parent);
        UiSpriteFactory.StretchFill(rt);
        snapAlbumRoot = rt.gameObject;

        var scrim = UiSpriteFactory.CreateImage("Scrim", rt, null, new Color(0.05f, 0.04f, 0.08f, 0.76f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(scrim.rectTransform);

        var card = UiSpriteFactory.CreateImage("Card", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#241c2e", 0.97f), true);
        card.rectTransform.anchorMin = new Vector2(0.12f, 0.10f);
        card.rectTransform.anchorMax = new Vector2(0.88f, 0.90f);
        card.rectTransform.offsetMin = Vector2.zero;
        card.rectTransform.offsetMax = Vector2.zero;

        snapAlbumCountTxt = UiSpriteFactory.CreateText("Header", card.transform, "拍照相册", 17, Color.white, TextAnchor.MiddleLeft, FontStyle.Bold);
        snapAlbumCountTxt.rectTransform.anchorMin = new Vector2(0f, 1f);
        snapAlbumCountTxt.rectTransform.anchorMax = new Vector2(1f, 1f);
        snapAlbumCountTxt.rectTransform.offsetMin = new Vector2(20f, -48f);
        snapAlbumCountTxt.rectTransform.offsetMax = new Vector2(-140f, -10f);

        UiSpriteFactory.CreatePillButton("BtnCloseSnapAlbum", card.transform, "✕ 关闭", 13, UiSpriteFactory.Hex("#473b56"), Color.white, CloseSnapshotAlbum, out var cBg, out _);
        cBg.rectTransform.anchorMin = new Vector2(1f, 1f);
        cBg.rectTransform.anchorMax = new Vector2(1f, 1f);
        cBg.rectTransform.pivot = new Vector2(1f, 1f);
        cBg.rectTransform.anchoredPosition = new Vector2(-16f, -12f);
        cBg.rectTransform.sizeDelta = new Vector2(82f, 32f);

        var scroll = UiSpriteFactory.CreateScrollView("SnapScroll", card.transform, false, true, out snapGridContent);
        var srRt = scroll.GetComponent<RectTransform>();
        srRt.anchorMin = Vector2.zero;
        srRt.anchorMax = Vector2.one;
        srRt.offsetMin = new Vector2(16f, 62f);
        srRt.offsetMax = new Vector2(-16f, -56f);

        var grid = snapGridContent.gameObject.AddComponent<GridLayoutGroup>();
        grid.cellSize = new Vector2(180f, 162f);
        grid.spacing = new Vector2(12f, 12f);
        grid.padding = new RectOffset(8, 8, 8, 8);
        var csf = snapGridContent.gameObject.AddComponent<ContentSizeFitter>();
        csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

        // 底部操作按钮
        var botRow = UiSpriteFactory.CreateRect("BotRow", card.transform);
        botRow.anchorMin = new Vector2(0f, 0f);
        botRow.anchorMax = new Vector2(1f, 0f);
        botRow.offsetMin = new Vector2(16f, 12f);
        botRow.offsetMax = new Vector2(-16f, 52f);
        var hlg = botRow.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = 12f;
        hlg.childAlignment = TextAnchor.MiddleCenter;
        hlg.childControlWidth = false;
        hlg.childControlHeight = false;

        UiSpriteFactory.CreatePillButton("BtnOpen3DWall", botRow, "前往房间 3D 照片墙", 13, UiSpriteFactory.Hex("#df8752"), Color.white, () =>
        {
            CloseSnapshotAlbum();
            PhotoWallSystem.Instance?.EnterPhotoWallMode(true);
        }, out var wBg, out _);
        wBg.rectTransform.sizeDelta = new Vector2(174f, 36f);

        snapApplyWallBtn = UiSpriteFactory.CreatePillButton("BtnApplyToWall", botRow, "把拍照贴到空白墙", 13, UiSpriteFactory.Hex("#4d6b56"), Color.white, () =>
        {
            int n = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.ApplyToWallAlbum() : 0;
            PhotoWallSystem.Instance?.RefreshCards();
            showToast?.Invoke(n > 0 ? $"已贴上 {n} 张拍照到空白墙" : "暂无可贴上的新照片");
        }, out var aBg, out _);
        aBg.rectTransform.sizeDelta = new Vector2(160f, 36f);

        snapAlbumRoot.SetActive(false);
    }

    public void OpenSnapshotAlbum()
    {
        RebuildSnapshotAlbumGrid();
        snapAlbumRoot.SetActive(true);
    }

    public void CloseSnapshotAlbum()
    {
        snapAlbumRoot.SetActive(false);
        ClearSnapshotThumbs();
    }

    void ClearSnapshotThumbs()
    {
        for (int i = 0; i < loadedSnapThumbs.Count; i++)
            if (loadedSnapThumbs[i] != null) Destroy(loadedSnapThumbs[i]);
        loadedSnapThumbs.Clear();
    }

    void RebuildSnapshotAlbumGrid()
    {
        ClearSnapshotThumbs();
        for (int i = snapGridContent.childCount - 1; i >= 0; i--)
            Destroy(snapGridContent.GetChild(i).gameObject);

        var shots = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.NewestFirst : null;
        int cnt = shots != null ? shots.Count : 0;
        snapAlbumCountTxt.text = $"拍照相册（共 {cnt} 张）";
        bool memMode = PhotoAlbumData.Instance == null || PhotoAlbumData.Instance.IsMemoryMode;
        if (snapApplyWallBtn != null) snapApplyWallBtn.gameObject.SetActive(!memMode && cnt > 0);

        if (cnt == 0)
        {
            var empty = UiSpriteFactory.CreateText("Empty", snapGridContent, "还没有拍过照片哦，进房间点底栏「拍照」留影吧～", 14, new Color(0.8f, 0.76f, 0.84f), TextAnchor.MiddleCenter);
            return;
        }

        for (int i = 0; i < shots.Count; i++)
        {
            var sh = shots[i];
            var tile = UiSpriteFactory.CreateImage("Shot_" + i, snapGridContent, UiSpriteFactory.SmallCardSprite, UiSpriteFactory.Hex("#322740"), true);
            var rawGo = UiSpriteFactory.CreateRect("Img", tile.transform);
            rawGo.anchorMin = new Vector2(0.05f, 0.28f);
            rawGo.anchorMax = new Vector2(0.95f, 0.94f);
            rawGo.offsetMin = Vector2.zero;
            rawGo.offsetMax = Vector2.zero;
            var raw = rawGo.gameObject.AddComponent<RawImage>();
            if (!string.IsNullOrEmpty(sh.filePath) && File.Exists(sh.filePath))
            {
                try
                {
                    var t = new Texture2D(2, 2, TextureFormat.RGBA32, false);
                    if (t.LoadImage(File.ReadAllBytes(sh.filePath)))
                    {
                        raw.texture = t;
                        loadedSnapThumbs.Add(t);
                    }
                    else Destroy(t);
                }
                catch { }
            }

            var cap = UiSpriteFactory.CreateText("Cap", tile.transform, sh.title, 11, Color.white, TextAnchor.MiddleLeft);
            cap.rectTransform.anchorMin = new Vector2(0.05f, 0.04f);
            cap.rectTransform.anchorMax = new Vector2(0.68f, 0.25f);
            cap.rectTransform.offsetMin = Vector2.zero;
            cap.rectTransform.offsetMax = Vector2.zero;

            string shotId = sh.id;
            UiSpriteFactory.CreatePillButton("BtnDel", tile.transform, "删", 11, UiSpriteFactory.Hex("#7a3740"), Color.white, () =>
            {
                SnapshotAlbum.Instance?.Remove(shotId);
                RebuildSnapshotAlbumGrid();
            }, out var delBg, out _);
            delBg.rectTransform.anchorMin = new Vector2(0.72f, 0.05f);
            delBg.rectTransform.anchorMax = new Vector2(0.95f, 0.24f);
            delBg.rectTransform.offsetMin = Vector2.zero;
            delBg.rectTransform.offsetMax = Vector2.zero;
        }
    }

    // =========================================================================
    // 6. 完整告别仪式（原版文案 + 60 挽留标签 + 渐亮取消 + 5 阶段进度条 + 行李箱尾声）
    // =========================================================================
    void BuildFarewellOverlay(Transform parent)
    {
        var rt = UiSpriteFactory.CreateRect("FarewellOverlay", parent);
        UiSpriteFactory.StretchFill(rt);
        fwRoot = rt.gameObject;

        var scrim = UiSpriteFactory.CreateImage("FwScrim", rt, null, new Color(0.04f, 0.03f, 0.06f, 0.88f), true, Image.Type.Simple);
        UiSpriteFactory.StretchFill(scrim.rectTransform);

        var card = UiSpriteFactory.CreateImage("FwCard", rt, UiSpriteFactory.CardSprite, UiSpriteFactory.Hex("#18131f", 0.96f), true);
        card.rectTransform.anchorMin = new Vector2(0.10f, 0.08f);
        card.rectTransform.anchorMax = new Vector2(0.90f, 0.92f);
        card.rectTransform.offsetMin = Vector2.zero;
        card.rectTransform.offsetMax = Vector2.zero;

        fwBodyTxt = UiSpriteFactory.CreateText("FwBody", card.transform, "", 19, UiSpriteFactory.Hex("#fff6ee"), TextAnchor.MiddleCenter);
        fwBodyTxt.lineSpacing = 1.35f;
        fwBodyTxt.rectTransform.anchorMin = new Vector2(0.06f, 0.72f);
        fwBodyTxt.rectTransform.anchorMax = new Vector2(0.94f, 0.94f);
        fwBodyTxt.rectTransform.offsetMin = Vector2.zero;
        fwBodyTxt.rectTransform.offsetMax = Vector2.zero;

        // A2 60 挽留标签滚动区
        var a2Scroll = UiSpriteFactory.CreateScrollView("A2TagsScroll", card.transform, false, true, out fwA2GridContent);
        fwA2ScrollObj = a2Scroll.gameObject;
        var a2Rt = a2Scroll.GetComponent<RectTransform>();
        a2Rt.anchorMin = new Vector2(0.04f, 0.22f);
        a2Rt.anchorMax = new Vector2(0.96f, 0.70f);
        a2Rt.offsetMin = Vector2.zero;
        a2Rt.offsetMax = Vector2.zero;

        var glg = fwA2GridContent.gameObject.AddComponent<GridLayoutGroup>();
        glg.cellSize = new Vector2(186f, 34f);
        glg.spacing = new Vector2(8f, 8f);
        glg.padding = new RectOffset(8, 8, 8, 8);
        var csf = fwA2GridContent.gameObject.AddComponent<ContentSizeFitter>();
        csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;

        for (int i = 0; i < FarewellFlow.A2Tags.Length; i++)
        {
            int idx = i;
            UiSpriteFactory.CreatePillButton("A2Tag_" + i, fwA2GridContent, FarewellFlow.A2Tags[i], 12,
                UiSpriteFactory.Hex("#2e243a"), UiSpriteFactory.Hex("#e8dce8"), () =>
                {
                    FarewellFlow.Instance?.ClickA2Tag(idx);
                    RefreshFarewellA2Visuals();
                }, out var bg, out var tx);
            fwTagImgs.Add(bg);
            fwTagTxts.Add(tx);
        }

        // 5 阶段进度条区
        var progRt = UiSpriteFactory.CreateRect("FwProgress", card.transform);
        progRt.anchorMin = new Vector2(0.12f, 0.36f);
        progRt.anchorMax = new Vector2(0.88f, 0.62f);
        progRt.offsetMin = Vector2.zero;
        progRt.offsetMax = Vector2.zero;
        fwProgObj = progRt.gameObject;

        fwProgCaption = UiSpriteFactory.CreateText("Caption", progRt, "", 16, UiSpriteFactory.Hex("#f5e6d8"), TextAnchor.MiddleCenter);
        fwProgCaption.rectTransform.anchoredPosition = new Vector2(0f, 34f);
        fwProgCaption.rectTransform.sizeDelta = new Vector2(520f, 34f);

        var pBg = UiSpriteFactory.CreateImage("Track", progRt, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#32293e"), false);
        pBg.rectTransform.anchoredPosition = new Vector2(0f, -12f);
        pBg.rectTransform.sizeDelta = new Vector2(460f, 14f);

        fwProgFill = UiSpriteFactory.CreateImage("Fill", pBg.transform, UiSpriteFactory.PillSprite, UiSpriteFactory.Hex("#df8752"), false);
        fwProgFill.rectTransform.anchorMin = new Vector2(0f, 0f);
        fwProgFill.rectTransform.anchorMax = new Vector2(0f, 1f);
        fwProgFill.rectTransform.offsetMin = Vector2.zero;
        fwProgFill.rectTransform.offsetMax = Vector2.zero;

        // 行李箱尾声图
        var scRt = UiSpriteFactory.CreateRect("FwSuitcase", card.transform);
        scRt.anchorMin = new Vector2(0.18f, 0.22f);
        scRt.anchorMax = new Vector2(0.82f, 0.70f);
        scRt.offsetMin = Vector2.zero;
        scRt.offsetMax = Vector2.zero;
        fwSuitcaseObj = scRt.gameObject;
        fwSuitcaseRaw = scRt.gameObject.AddComponent<RawImage>();
        var sf = scRt.gameObject.AddComponent<AspectRatioFitter>();
        sf.aspectMode = AspectRatioFitter.AspectMode.FitInParent;

        // 底部动态按钮排
        fwBtnRow = UiSpriteFactory.CreateRect("FwBtnRow", card.transform);
        fwBtnRow.anchorMin = new Vector2(0.05f, 0.04f);
        fwBtnRow.anchorMax = new Vector2(0.95f, 0.18f);
        fwBtnRow.offsetMin = Vector2.zero;
        fwBtnRow.offsetMax = Vector2.zero;
        var hlg = fwBtnRow.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = 14f;
        hlg.childAlignment = TextAnchor.MiddleCenter;
        hlg.childControlWidth = false;
        hlg.childControlHeight = false;

        fwRoot.SetActive(false);
    }

    void RebuildFarewellButtons(FarewellFlow fw)
    {
        for (int i = fwBtnRow.childCount - 1; i >= 0; i--)
            Destroy(fwBtnRow.GetChild(i).gameObject);
        fwCancelBtnBg = null;
        fwCancelBtnTxt = null;

        Action<string, Color, float, Action> addBtn = (lbl, col, w, cb) =>
        {
            UiSpriteFactory.CreatePillButton("FwBtn", fwBtnRow, lbl, 14, col, Color.white, () => cb?.Invoke(), out var bg, out var tx);
            bg.rectTransform.sizeDelta = new Vector2(w, 40f);
            if (lbl.Contains("取消") || lbl.Contains("再想想"))
            {
                fwCancelBtnBg = bg;
                fwCancelBtnTxt = tx;
            }
        };

        switch (fw.CurrentStep)
        {
            case FarewellFlow.Step.Confirm:
                addBtn("我再想想", UiSpriteFactory.Hex("#473b56"), 140f, fw.CancelFarewell);
                addBtn("确定清空回忆", UiSpriteFactory.Hex("#8c3e44"), 154f, () => fw.GoStep(FarewellFlow.Step.Reason));
                break;
            case FarewellFlow.Step.Reason:
                addBtn("只是想放下过去了", UiSpriteFactory.Hex("#5a4468"), 196f, () => fw.GoStep(FarewellFlow.Step.A1));
                addBtn("我已经遇到新的人了", UiSpriteFactory.Hex("#5a4468"), 206f, () => fw.GoStep(FarewellFlow.Step.B1));
                addBtn("取消", UiSpriteFactory.Hex("#3d334c"), 100f, fw.CancelFarewell);
                break;
            case FarewellFlow.Step.A1:
                addBtn("继续", UiSpriteFactory.Hex("#78485a"), 130f, () => fw.GoStep(FarewellFlow.Step.A2));
                addBtn("取消", UiSpriteFactory.Hex("#3d334c"), 110f, fw.CancelFarewell);
                break;
            case FarewellFlow.Step.A2:
                addBtn("继续离开", UiSpriteFactory.Hex("#7c3c44"), 144f, () =>
                {
                    if (!fw.AreAllTagsClicked) showToast?.Invoke($"还有 {FarewellFlow.A2Tags.Length - fw.ClickedTagCount} 句心声没点完…");
                    else fw.GoStep(FarewellFlow.Step.A3);
                });
                addBtn("取消（留住回忆）", UiSpriteFactory.Hex("#443754"), 184f, fw.CancelFarewell);
                break;
            case FarewellFlow.Step.A3:
                addBtn("继续", UiSpriteFactory.Hex("#7c3c44"), 130f, () => fw.GoStep(FarewellFlow.Step.FinalConfirm));
                addBtn("取消", UiSpriteFactory.Hex("#3d334c"), 110f, fw.CancelFarewell);
                break;
            case FarewellFlow.Step.B1:
                addBtn("继续", UiSpriteFactory.Hex("#7c3c44"), 130f, () => fw.GoStep(FarewellFlow.Step.B2));
                addBtn("取消", UiSpriteFactory.Hex("#3d334c"), 110f, fw.CancelFarewell);
                break;
            case FarewellFlow.Step.B2:
                addBtn("继续", UiSpriteFactory.Hex("#7c3c44"), 130f, () => fw.GoStep(FarewellFlow.Step.B3));
                addBtn("取消", UiSpriteFactory.Hex("#3d334c"), 110f, fw.CancelFarewell);
                break;
            case FarewellFlow.Step.B3:
                addBtn("继续", UiSpriteFactory.Hex("#7c3c44"), 130f, () => fw.GoStep(FarewellFlow.Step.FinalConfirm));
                addBtn("取消", UiSpriteFactory.Hex("#3d334c"), 110f, fw.CancelFarewell);
                break;
            case FarewellFlow.Step.FinalConfirm:
                addBtn("取消", UiSpriteFactory.Hex("#df8752"), 136f, fw.CancelFarewell);
                addBtn("确认，彻底清空", UiSpriteFactory.Hex("#8c303a"), 166f, () => fw.GoStep(FarewellFlow.Step.Progress));
                break;
            case FarewellFlow.Step.SuitcaseEpilogue:
                addBtn("返回主界面", UiSpriteFactory.Hex("#df8752"), 168f, fw.FinishSuitcaseEpilogue);
                break;
        }
    }

    void RefreshFarewellA2Visuals()
    {
        var fw = FarewellFlow.Instance;
        if (fw == null) return;
        for (int i = 0; i < fwTagImgs.Count && i < fw.TagClicked.Length; i++)
        {
            bool clicked = fw.TagClicked[i];
            fwTagImgs[i].color = clicked ? UiSpriteFactory.Hex("#e08b58", 0.35f) : UiSpriteFactory.Hex("#2e243a", 0.95f);
            fwTagTxts[i].color = clicked ? new Color(1f, 0.85f, 0.72f, 0.50f) : UiSpriteFactory.Hex("#f2e6f2");
        }
        if (fwCancelBtnBg != null)
        {
            float g = fw.CancelGlowProgress;
            fwCancelBtnBg.color = Color.Lerp(UiSpriteFactory.Hex("#443754"), UiSpriteFactory.Hex("#f0944d"), g);
        }
    }

    // =========================================================================
    // Frame Sync
    // =========================================================================
    public void Tick()
    {
        var pw = PhotoWallSystem.Instance;
        var pad = PhotoAlbumData.Instance;
        bool inPw = pw != null && pw.IsPhotoWallMode && !IsFarewellOpen;
        if (pwHudRoot != null)
        {
            pwHudRoot.SetActive(inPw && !IsLightboxOpen);
            if (inPw && pad != null)
            {
                bool mem = pad.IsMemoryMode;
                int total = pad.GetAlbumTotal();
                bool port = Screen.height >= Screen.width;
                pwTitleTxt.fontSize = port ? 13 : 15;
                pwSubTxt.fontSize = port ? 10 : 11;
                pwTitleTxt.text = mem
                    ? (port ? $"我们的回忆（{total} 张）" : $"我们的回忆（共 {total} 张 · 每页 10 张）")
                    : (port ? $"我的照片墙（{total} 张）" : $"我的照片墙（共 {total} 张 · 每页 10 张）");
                pwSubTxt.text = mem
                    ? (port ? "轻点照片看原比例全图，留言在下方" : "轻点照片放大 · 再点一下或点「逐张浏览」看原比例全图，留言在照片下方")
                    : "轻点照片放大/翻面 · 点击底部留言条可编辑墙面留言";
                pwPageTxt.text = $"{pw.CurrentPage + 1} / {pw.GetRoomPageCount()} 页";
                if (pwFarewellBtn != null) pwFarewellBtn.gameObject.SetActive(mem);
                if (pwEditNoteBtn != null) pwEditNoteBtn.gameObject.SetActive(!mem);
                if (pwEditStripBtn != null) pwEditStripBtn.gameObject.SetActive(!mem);
                if (pwClearBtn != null) pwClearBtn.gameObject.SetActive(!mem);
            }
        }

        // Lightbox sync
        bool lbOpen = pw != null && pw.IsLightboxOpen && pad != null;
        if (lightboxRoot != null)
        {
            lightboxRoot.SetActive(lbOpen);
            if (lbOpen)
            {
                int gi = pw.LightboxGlobalIndex;
                if (gi != lastLbGlobalIdx)
                {
                    lastLbGlobalIdx = gi;
                    var pv = pad.GetPhoto(gi);
                    lbTitleTxt.text = pv.title;
                    lbDateTxt.text = pv.date;
                    lbNoteTxt.text = pv.note ?? ""; // 严格保留 "" 留白！
                    lbIndexTxt.text = $"{gi + 1} / {pad.GetAlbumTotal()}";
                    lbPhotoRaw.texture = null;
                    if (!pv.isBlank)
                    {
                        int capturedGi = gi;
                        pad.RequestTexture(pv, tex =>
                        {
                            if (tex != null && pw.LightboxGlobalIndex == capturedGi && lbPhotoRaw != null)
                            {
                                lbPhotoRaw.texture = tex;
                                lbFitter.aspectRatio = tex.width / (float)Mathf.Max(1, tex.height);
                            }
                        });
                    }
                }
            }
            else lastLbGlobalIdx = -1;
        }

        // Farewell sync
        var fw = FarewellFlow.Instance;
        bool fwRun = fw != null && fw.IsRunning;
        if (fwRoot != null)
        {
            fwRoot.SetActive(fwRun);
            if (fwRun)
            {
                if (fw.CurrentStep != lastFwStep)
                {
                    lastFwStep = fw.CurrentStep;
                    RebuildFarewellButtons(fw);
                    fwA2ScrollObj.SetActive(fw.CurrentStep == FarewellFlow.Step.A2);
                    fwProgObj.SetActive(fw.CurrentStep == FarewellFlow.Step.Progress);
                    fwSuitcaseObj.SetActive(fw.CurrentStep == FarewellFlow.Step.SuitcaseEpilogue);
                    if (fw.CurrentStep == FarewellFlow.Step.A2) RefreshFarewellA2Visuals();
                    if (fw.CurrentStep == FarewellFlow.Step.SuitcaseEpilogue && fw.SuitcaseTexture != null)
                    {
                        fwSuitcaseRaw.texture = fw.SuitcaseTexture;
                        var af = fwSuitcaseObj.GetComponent<AspectRatioFitter>();
                        if (af != null) af.aspectRatio = fw.SuitcaseTexture.width / (float)Mathf.Max(1, fw.SuitcaseTexture.height);
                    }
                }
                fwBodyTxt.text = fw.CurrentStep == FarewellFlow.Step.Progress ? "正在告别..." : fw.GetVisibleStepText();
                if (fw.CurrentStep == FarewellFlow.Step.Progress)
                {
                    fwProgCaption.text = $"{fw.ProgressCaption} ({fw.ProgressPct:F0}%)";
                    fwProgFill.rectTransform.anchorMax = new Vector2(Mathf.Clamp01(fw.ProgressPct / 100f), 1f);
                }
            }
            else lastFwStep = FarewellFlow.Step.None;
        }
    }

    void OnDestroy()
    {
        ClearPendingSnap();
        ClearSnapshotThumbs();
    }
}
