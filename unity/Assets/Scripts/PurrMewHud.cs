using System.Collections.Generic;
using UnityEngine;

// Mobile & Desktop HUD for Purr Mew Cafe (Tuanjie) — Sakura Courtyard + 4 Real Rigged Cats.
// Allows switching/following each cat, triggering feline actions, toggling 12,000 velvet fur blades,
// toggling Day/Night lighting, and viewing FPS/stats.
public class PurrMewHud : MonoBehaviour
{
    public static PurrMewHud Instance { get; private set; }

    string selectedKey = "all";
    bool furEnabled = true;
    bool showStats = false;
    bool showOutfitPanel = false;
    Vector2 outfitScroll;
    string outfitFilter = "";

    float fps;
    float fpsTimer;
    int fpsFrames;

    GUIStyle panelStyle;
    GUIStyle btnStyle;
    GUIStyle btnActiveStyle;
    GUIStyle labelStyle;
    GUIStyle titleStyle;
    Texture2D texDarkBg;
    Texture2D texBtnBg;
    Texture2D texBtnActive;

    static readonly List<Rect> s_hudRects = new List<Rect>();

    void Awake()
    {
        Instance = this;
        CatOutfitSystem.Ensure();
    }

    public static bool IsPointerOverHud(Vector2 screenPos)
    {
        // Convert Unity screen coords (bottom-left origin) to GUI coords (top-left origin)
        Vector2 guiPos = new Vector2(screenPos.x, Screen.height - screenPos.y);
        for (int i = 0; i < s_hudRects.Count; i++)
        {
            if (s_hudRects[i].Contains(guiPos)) return true;
        }
        return false;
    }

    public static void SelectAndPetCat(RiggedCatController cat)
    {
        if (cat == null) return;
        if (Instance != null) Instance.selectedKey = cat.catKey;
        cat.SetMode(RiggedCatController.CatMode.Pet, 5.0f);
        if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.FocusCat(cat);
    }

    void Update()
    {
        fpsFrames++;
        fpsTimer += Time.unscaledDeltaTime;
        if (fpsTimer >= 0.5f)
        {
            fps = fpsFrames / fpsTimer;
            fpsFrames = 0;
            fpsTimer = 0f;
        }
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
        if (texDarkBg == null)
        {
            texDarkBg = MakeTex(new Color(0.11f, 0.10f, 0.16f, 0.78f));
            texBtnBg = MakeTex(new Color(0.20f, 0.19f, 0.28f, 0.88f));
            texBtnActive = MakeTex(new Color(0.92f, 0.48f, 0.62f, 0.96f));
        }

        int fs = Mathf.RoundToInt(14f * scale);
        int titleFs = Mathf.RoundToInt(15f * scale);

        if (panelStyle == null)
        {
            panelStyle = new GUIStyle(GUI.skin.box);
            panelStyle.normal.background = texDarkBg;
            panelStyle.normal.textColor = Color.white;
            panelStyle.padding = new RectOffset(8, 8, 6, 6);
        }

        if (btnStyle == null)
        {
            btnStyle = new GUIStyle(GUI.skin.button);
            btnStyle.normal.background = texBtnBg;
            btnStyle.hover.background = texBtnBg;
            btnStyle.active.background = texBtnActive;
            btnStyle.normal.textColor = new Color(0.96f, 0.96f, 0.99f, 1f);
            btnStyle.hover.textColor = Color.white;
            btnStyle.active.textColor = Color.white;
            btnStyle.alignment = TextAnchor.MiddleCenter;
        }
        btnStyle.fontSize = fs;

        if (btnActiveStyle == null)
        {
            btnActiveStyle = new GUIStyle(btnStyle);
            btnActiveStyle.normal.background = texBtnActive;
            btnActiveStyle.hover.background = texBtnActive;
            btnActiveStyle.fontStyle = FontStyle.Bold;
        }
        btnActiveStyle.fontSize = fs;

        if (labelStyle == null)
        {
            labelStyle = new GUIStyle(GUI.skin.label);
            labelStyle.normal.textColor = new Color(0.97f, 0.95f, 0.98f, 1f);
            labelStyle.alignment = TextAnchor.MiddleLeft;
        }
        labelStyle.fontSize = fs;

        if (titleStyle == null)
        {
            titleStyle = new GUIStyle(labelStyle);
            titleStyle.fontStyle = FontStyle.Bold;
        }
        titleStyle.fontSize = titleFs;
    }

    RiggedCatController FindCat(string key)
    {
        for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
        {
            if (RiggedCatController.AllCats[i].catKey == key) return RiggedCatController.AllCats[i];
        }
        return null;
    }

    void ApplyAction(RiggedCatController.CatMode mode)
    {
        if (selectedKey == "all")
        {
            for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
            {
                RiggedCatController.AllCats[i].SetMode(mode);
            }
        }
        else
        {
            var c = FindCat(selectedKey);
            if (c != null) c.SetMode(mode);
        }
    }

    void OnGUI()
    {
        s_hudRects.Clear();
        float scale = Mathf.Clamp(Mathf.Min(Screen.width / 520f, Screen.height / 860f), 0.85f, 2.2f);
        EnsureStyles(scale);

        float pad = 10f * scale;
        float topSafe = Screen.height - Screen.safeArea.yMax;
        float botSafe = Screen.safeArea.y;
        float leftSafe = Screen.safeArea.x;
        float usableW = Screen.safeArea.width - pad * 2f;

        // 1. Top Bar: Cat Switcher + Scene Tools
        float btnH = 34f * scale;
        float topH = btnH * 2f + 16f * scale;
        Rect topRect = new Rect(leftSafe + pad, topSafe + pad, usableW, topH);
        s_hudRects.Add(topRect);
        GUI.Box(topRect, GUIContent.none, panelStyle);

        // Row 1: Cat Tabs
        string[] catKeys = { "all", "qiqi", "naiyou", "coco", "mashu" };
        string[] catLabels = { "全景 All", "七七", "奶油", "coco", "麻薯" };
        float gap = 5f * scale;
        float innerW = topRect.width - 12f * scale;
        float catBtnW = (innerW - gap * (catKeys.Length - 1)) / catKeys.Length;
        float r1y = topRect.y + 6f * scale;

        for (int i = 0; i < catKeys.Length; i++)
        {
            Rect r = new Rect(topRect.x + 6f * scale + i * (catBtnW + gap), r1y, catBtnW, btnH);
            bool active = selectedKey == catKeys[i];
            if (GUI.Button(r, catLabels[i], active ? btnActiveStyle : btnStyle))
            {
                selectedKey = catKeys[i];
                if (OrbitCameraTouch.Instance != null)
                {
                    if (selectedKey == "all") OrbitCameraTouch.Instance.ApplyDefaultOverview(false);
                    else OrbitCameraTouch.Instance.FocusCat(FindCat(selectedKey), false);
                }
            }
        }

        // Row 2: Scene Toggles (Fur / Day-Night / Outfit / Reset / Info)
        float r2y = r1y + btnH + 4f * scale;
        float toolBtnW = (innerW - gap * 4f) / 5f;
        var courtyard = SakuraCourtyardController.Instance;
        bool isNight = courtyard != null && courtyard.isNight;

        if (GUI.Button(new Rect(topRect.x + 6f * scale, r2y, toolBtnW, btnH), furEnabled ? "绒毛 ON" : "绒毛 OFF", furEnabled ? btnActiveStyle : btnStyle))
        {
            furEnabled = !furEnabled;
            for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
                RiggedCatController.AllCats[i].SetFurEnabled(furEnabled);
        }

        if (GUI.Button(new Rect(topRect.x + 6f * scale + (toolBtnW + gap), r2y, toolBtnW, btnH), isNight ? "夜晚 Night" : "白天 Day", isNight ? btnActiveStyle : btnStyle))
        {
            if (courtyard != null) courtyard.ToggleDayNight();
        }

        if (GUI.Button(new Rect(topRect.x + 6f * scale + (toolBtnW + gap) * 2f, r2y, toolBtnW, btnH), showOutfitPanel ? "衣橱 ON" : "👕 换装", showOutfitPanel ? btnActiveStyle : btnStyle))
        {
            showOutfitPanel = !showOutfitPanel;
        }

        if (GUI.Button(new Rect(topRect.x + 6f * scale + (toolBtnW + gap) * 3f, r2y, toolBtnW, btnH), "重置视角", btnStyle))
        {
            selectedKey = "all";
            if (OrbitCameraTouch.Instance != null) OrbitCameraTouch.Instance.ApplyDefaultOverview(false);
        }

        if (GUI.Button(new Rect(topRect.x + 6f * scale + (toolBtnW + gap) * 4f, r2y, toolBtnW, btnH), showStats ? "信息 ON" : "FPS " + Mathf.RoundToInt(fps), showStats ? btnActiveStyle : btnStyle))
        {
            showStats = !showStats;
        }

        if (showOutfitPanel) DrawOutfitPanel(scale, leftSafe, topSafe, pad, topRect.yMax);

        // Optional compact info card
        if (showStats)
        {
            float infoH = 72f * scale;
            Rect infoRect = new Rect(topRect.x, topRect.yMax + 6f * scale, Mathf.Min(topRect.width, 360f * scale), infoH);
            s_hudRects.Add(infoRect);
            GUI.Box(infoRect, GUIContent.none, panelStyle);
            string infoTxt =
                "Purr Mew Cafe · 樱花庭院 (63 GLB / 4 高模骨骼猫)\n" +
                $"FPS: {fps:F1}  |  {Screen.width}x{Screen.height}  |  {Application.platform}\n" +
                "拖动旋转 · 滚轮/双指缩放 · 点击小猫摸头互动";
            GUI.Label(new Rect(infoRect.x + 8f * scale, infoRect.y + 4f * scale, infoRect.width - 16f * scale, infoRect.height - 8f * scale), infoTxt, labelStyle);
        }

        // 2. Bottom Action Dock
        float dockH = (26f + btnH * 2f + 16f) * scale;
        Rect dockRect = new Rect(leftSafe + pad, Screen.height - botSafe - pad - dockH, usableW, dockH);
        s_hudRects.Add(dockRect);
        GUI.Box(dockRect, GUIContent.none, panelStyle);

        // Status line
        string statusLine;
        var selCat = selectedKey == "all" ? null : FindCat(selectedKey);
        if (selCat != null)
        {
            statusLine = $"{selCat.displayName} [{selCat.mbti} · {selCat.trait}]  状态: {selCat.GetActivityText()}  心情: {Mathf.RoundToInt(selCat.mood)}";
        }
        else
        {
            statusLine = "樱花庭院 · 四只小猫自由互动中 (轻点任意小猫可近景撸猫)";
        }
        GUI.Label(new Rect(dockRect.x + 10f * scale, dockRect.y + 4f * scale, dockRect.width - 20f * scale, 24f * scale), statusLine, titleStyle);

        // 2 rows of 4 action buttons
        string[] actLabels = { "摸头 Pet", "呼唤 Call", "揣手 Loaf", "睡觉 Sleep", "舔毛 Groom", "干饭 Eat", "玩耍 Play", "伸懒腰" };
        RiggedCatController.CatMode[] actModes =
        {
            RiggedCatController.CatMode.Pet,
            RiggedCatController.CatMode.Call,
            RiggedCatController.CatMode.Loaf,
            RiggedCatController.CatMode.Sleep,
            RiggedCatController.CatMode.Groom,
            RiggedCatController.CatMode.Eat,
            RiggedCatController.CatMode.Scratch,
            RiggedCatController.CatMode.Stretch
        };

        float actBtnW = (dockRect.width - 12f * scale - gap * 3f) / 4f;
        float a1y = dockRect.y + 30f * scale;
        for (int i = 0; i < 8; i++)
        {
            int row = i / 4;
            int col = i % 4;
            Rect r = new Rect(dockRect.x + 6f * scale + col * (actBtnW + gap), a1y + row * (btnH + 4f * scale), actBtnW, btnH);
            bool isCur = selCat != null && selCat.mode == actModes[i];
            if (GUI.Button(r, actLabels[i], isCur ? btnActiveStyle : btnStyle))
            {
                ApplyAction(actModes[i]);
            }
        }
    }

    void DrawOutfitPanel(float scale, float leftSafe, float topSafe, float pad, float belowTop)
    {
        CatOutfitSystem.Ensure();
        float panelW = Mathf.Min(352f * scale, Screen.safeArea.width - pad * 2f);
        float panelH = Mathf.Min(Screen.height * 0.55f, Screen.height - belowTop - 160f * scale);
        Rect panel = new Rect(Screen.width - leftSafe - pad - panelW, belowTop + 8f * scale, panelW, panelH);
        s_hudRects.Add(panel);
        GUI.Box(panel, GUIContent.none, panelStyle);

        string targetLabel = selectedKey == "all" ? "当前：四猫" : ("当前：" + (FindCat(selectedKey) != null ? FindCat(selectedKey).displayName : selectedKey));
        GUI.Label(new Rect(panel.x + 10f * scale, panel.y + 6f * scale, panel.width - 70f * scale, 24f * scale), "👕 猫咪衣橱  " + targetLabel, titleStyle);
        if (GUI.Button(new Rect(panel.xMax - 36f * scale, panel.y + 6f * scale, 28f * scale, 24f * scale), "✕", btnStyle))
            showOutfitPanel = false;

        float gridTop = panel.y + 34f * scale;
        float footH = 40f * scale;
        float gridH = panel.height - 34f * scale - footH - 8f * scale;
        Rect gridView = new Rect(panel.x + 8f * scale, gridTop, panel.width - 16f * scale, gridH);

        var entries = CatOutfitCatalog.All;
        int cols = 2;
        float gap = 7f * scale;
        float cardW = (gridView.width - gap) / cols;
        float cardH = 52f * scale;
        int rows = (entries.Length + cols - 1) / cols;
        float contentH = rows * (cardH + gap);
        Rect content = new Rect(0f, 0f, gridView.width - 12f * scale, contentH);

        outfitScroll = GUI.BeginScrollView(gridView, outfitScroll, content, false, true);
        string curId = null;
        if (selectedKey != "all")
        {
            var c = FindCat(selectedKey);
            if (c != null && CatOutfitSystem.Instance != null) curId = CatOutfitSystem.Instance.GetOutfit(c);
        }

        for (int i = 0; i < entries.Length; i++)
        {
            int col = i % cols;
            int row = i / cols;
            Rect card = new Rect(col * (cardW + gap), row * (cardH + gap), cardW, cardH);
            bool active = curId != null && curId == entries[i].id;
            string label = entries[i].icon + "\n" + entries[i].name;
            if (GUI.Button(card, label, active ? btnActiveStyle : btnStyle))
            {
                ApplyOutfit(entries[i].id);
            }
        }
        GUI.EndScrollView();

        float fy = panel.yMax - footH;
        if (GUI.Button(new Rect(panel.x + 8f * scale, fy, (panel.width - 24f * scale) * 0.55f, 32f * scale), "✨ 四猫混搭试穿", btnStyle))
            MixOutfits();
        if (GUI.Button(new Rect(panel.x + 8f * scale + (panel.width - 24f * scale) * 0.55f + 8f * scale, fy, (panel.width - 24f * scale) * 0.4f, 32f * scale), "全部脱下", btnStyle))
            ApplyOutfit("none");
    }

    void ApplyOutfit(string outfitId)
    {
        var sys = CatOutfitSystem.Ensure();
        if (selectedKey == "all")
        {
            for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
            {
                sys.SetOutfit(RiggedCatController.AllCats[i], outfitId);
                RiggedCatController.AllCats[i].currentOutfitId = outfitId;
            }
        }
        else
        {
            var c = FindCat(selectedKey);
            if (c != null)
            {
                sys.SetOutfit(c, outfitId);
                c.currentOutfitId = outfitId;
            }
        }
    }

    void MixOutfits()
    {
        var sys = CatOutfitSystem.Ensure();
        var all = CatOutfitCatalog.All;
        for (int i = 0; i < RiggedCatController.AllCats.Count; i++)
        {
            // skip "none"
            int idx = 1 + ((i * 7) % (all.Length - 1));
            string id = all[idx].id;
            sys.SetOutfit(RiggedCatController.AllCats[i], id);
            RiggedCatController.AllCats[i].currentOutfitId = id;
        }
    }

}
