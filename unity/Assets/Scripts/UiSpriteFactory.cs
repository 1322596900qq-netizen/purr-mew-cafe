using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

// 程序化高质量抗锯齿 UGUI 9-Slice 精灵、图标与控件工厂（Windows / Android 完全一致，零模糊锯齿、零 emoji 缺字方框）
public static class UiSpriteFactory
{
    static Font s_font;
    static Sprite s_pill;
    static Sprite s_tinyPill;
    static Sprite s_card;
    static Sprite s_smallCard;
    static Sprite s_outlinePill;
    static Sprite s_circle;
    static Sprite s_ring;
    static Sprite s_bottomGrad;
    static Sprite s_headphoneIcon;
    static Sprite s_petHand;
    static Sprite s_playIcon;
    static Sprite s_pauseIcon;
    static Sprite s_nextIcon;
    static Sprite s_gearIcon;
    static Sprite s_closeIcon;
    static Sprite s_checkIcon;
    static Sprite s_rotateIcon;
    static readonly Dictionary<string, Sprite> s_gradBars = new Dictionary<string, Sprite>();

    public static Font CjkFont
    {
        get
        {
            if (s_font == null)
            {
                try
                {
                    s_font = Font.CreateDynamicFontFromOSFont(
                        new[] { "Microsoft YaHei", "微软雅黑", "PingFang SC", "Noto Sans CJK SC", "SimHei", "Droid Sans Fallback", "Arial" }, 28);
                }
                catch { s_font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); }
                if (s_font == null) s_font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            }
            return s_font;
        }
    }

    public static void EnsureEventSystem()
    {
        if (EventSystem.current != null) return;
        var existing = Object.FindObjectOfType<EventSystem>();
        if (existing != null) return;
        var go = new GameObject("PurrMewEventSystem");
        Object.DontDestroyOnLoad(go);
        go.AddComponent<EventSystem>();
        go.AddComponent<StandaloneInputModule>();
    }

    // v12.1: 精确比例 9-Slice 圆角半径，彻底解决细长胶囊/进度条拉伸成椭圆的问题！
    public static Sprite PillSprite => s_pill ?? (s_pill = MakeRoundedRectSprite(32, 32, 13, Color.white, Color.clear, 0f));
    public static Sprite TinyPillSprite => s_tinyPill ?? (s_tinyPill = MakeRoundedRectSprite(16, 16, 6, Color.white, Color.clear, 0f));
    public static Sprite CardSprite => s_card ?? (s_card = MakeRoundedRectSprite(48, 48, 14, Color.white, Color.clear, 0f));
    public static Sprite SmallCardSprite => s_smallCard ?? (s_smallCard = MakeRoundedRectSprite(36, 36, 9, Color.white, Color.clear, 0f));
    public static Sprite OutlinePillSprite => s_outlinePill ?? (s_outlinePill = MakeRoundedRectSprite(32, 32, 13, new Color(1, 1, 1, 0.14f), new Color(1, 1, 1, 0.55f), 1.6f));
    public static Sprite CircleSprite => s_circle ?? (s_circle = MakeCircleSprite(64, 0f));
    public static Sprite RingSprite => s_ring ?? (s_ring = MakeCircleSprite(96, 0.74f));
    public static Sprite BottomGradSprite => s_bottomGrad ?? (s_bottomGrad = MakeBottomGradientSprite());
    public static Sprite HeadphoneIconSprite => s_headphoneIcon ?? (s_headphoneIcon = MakeHeadphoneIconSprite());
    public static Sprite PetHandSprite
    {
        get
        {
            if (s_petHand == null)
            {
                var tex = Resources.Load<Texture2D>("UI/pet_hand");
                if (tex != null)
                {
                    s_petHand = Sprite.Create(tex, new Rect(0, 0, tex.width, tex.height), new Vector2(0.5f, 0.5f), 100f);
                }
                else
                {
                    s_petHand = MakePetHandSprite();
                }
            }
            return s_petHand;
        }
    }
    public static Sprite PlayIconSprite => s_playIcon ?? (s_playIcon = MakePlayIconSprite());
    public static Sprite PauseIconSprite => s_pauseIcon ?? (s_pauseIcon = MakePauseIconSprite());
    public static Sprite NextIconSprite => s_nextIcon ?? (s_nextIcon = MakeNextIconSprite());
    public static Sprite GearIconSprite => s_gearIcon ?? (s_gearIcon = MakeGearIconSprite());
    public static Sprite CloseIconSprite => s_closeIcon ?? (s_closeIcon = MakeCloseIconSprite());
    public static Sprite CheckIconSprite => s_checkIcon ?? (s_checkIcon = MakeCheckIconSprite());
    public static Sprite RotateIconSprite => s_rotateIcon ?? (s_rotateIcon = MakeRotateIconSprite());

    public static Sprite GetGradientBarSprite(Color left, Color right)
    {
        string key = ColorUtility.ToHtmlStringRGBA(left) + "_" + ColorUtility.ToHtmlStringRGBA(right);
        if (s_gradBars.TryGetValue(key, out Sprite sp) && sp != null) return sp;
        var tex = new Texture2D(64, 8, TextureFormat.RGBA32, false);
        for (int x = 0; x < 64; x++)
        {
            Color c = Color.Lerp(left, right, x / 63f);
            for (int y = 0; y < 8; y++) tex.SetPixel(x, y, c);
        }
        tex.wrapMode = TextureWrapMode.Clamp;
        tex.Apply();
        sp = Sprite.Create(tex, new Rect(0, 0, 64, 8), new Vector2(0.5f, 0.5f), 100f);
        s_gradBars[key] = sp;
        return sp;
    }

    static Sprite MakeRoundedRectSprite(int w, int h, float radius, Color fill, Color border, float borderPx)
    {
        var tex = new Texture2D(w, h, TextureFormat.RGBA32, false);
        float hw = w * 0.5f, hh = h * 0.5f;
        float r = Mathf.Min(radius, Mathf.Min(hw, hh) - 1f);
        float bx = hw - r - 0.5f, by = hh - r - 0.5f;

        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                float px = Mathf.Abs(x + 0.5f - hw);
                float py = Mathf.Abs(y + 0.5f - hh);
                float qx = Mathf.Max(px - bx, 0f);
                float qy = Mathf.Max(py - by, 0f);
                float sdf = Mathf.Sqrt(qx * qx + qy * qy) - r; // <= 0 inside
                float outerA = Mathf.Clamp01(0.5f - sdf);
                if (outerA <= 0.001f)
                {
                    tex.SetPixel(x, y, Color.clear);
                }
                else if (borderPx > 0.1f && border.a > 0.01f)
                {
                    float innerA = Mathf.Clamp01(0.5f - (sdf + borderPx));
                    Color col = Color.Lerp(border, fill, innerA);
                    col.a *= outerA;
                    tex.SetPixel(x, y, col);
                }
                else
                {
                    tex.SetPixel(x, y, new Color(fill.r, fill.g, fill.b, fill.a * outerA));
                }
            }
        }
        tex.wrapMode = TextureWrapMode.Clamp;
        tex.filterMode = FilterMode.Bilinear;
        tex.Apply();
        float b = Mathf.Ceil(r + 1f);
        return Sprite.Create(tex, new Rect(0, 0, w, h), new Vector2(0.5f, 0.5f), 100f, 0, SpriteMeshType.FullRect, new Vector4(b, b, b, b));
    }

    static Sprite MakeCircleSprite(int size, float innerRatio)
    {
        var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
        float c = size * 0.5f;
        float rOut = c - 1.5f;
        float rIn = rOut * innerRatio;
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                float dx = x + 0.5f - c, dy = y + 0.5f - c;
                float d = Mathf.Sqrt(dx * dx + dy * dy);
                float a = Mathf.Clamp01(rOut - d + 0.5f);
                if (innerRatio > 0.01f) a *= Mathf.Clamp01(d - rIn + 0.5f);
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
            }
        }
        tex.wrapMode = TextureWrapMode.Clamp;
        tex.filterMode = FilterMode.Bilinear;
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakeBottomGradientSprite()
    {
        var tex = new Texture2D(4, 128, TextureFormat.RGBA32, false);
        for (int y = 0; y < 128; y++)
        {
            float t = 1f - (y / 127f); // 1 at bottom, 0 at top
            float a = 0.72f * t * t;
            Color c = new Color(0.10f, 0.06f, 0.03f, a);
            for (int x = 0; x < 4; x++) tex.SetPixel(x, y, c);
        }
        tex.wrapMode = TextureWrapMode.Clamp;
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, 4, 128), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakeHeadphoneIconSprite()
    {
        const int S = 96;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        Color fg = new Color(0.54f, 0.34f, 0.22f, 1f);
        float cx = S * 0.5f, cy = S * 0.48f;
        for (int y = 0; y < S; y++)
        {
            for (int x = 0; x < S; x++)
            {
                float px = x + 0.5f - cx, py = y + 0.5f - cy;
                float d = Mathf.Sqrt(px * px + py * py);
                // Top headband arc (y >= -2)
                float arcA = 0f;
                if (py >= -3f)
                {
                    float distArc = Mathf.Abs(d - 24f);
                    arcA = Mathf.Clamp01(3.2f - distArc);
                }
                // Left & right earcups (rounded vertical pills)
                float cupA = 0f;
                for (int side = -1; side <= 1; side += 2)
                {
                    float ex = px - side * 22.5f;
                    float ey = py + 11f;
                    float qx = Mathf.Max(Mathf.Abs(ex) - 4.2f, 0f);
                    float qy = Mathf.Max(Mathf.Abs(ey) - 8.5f, 0f);
                    float sd = Mathf.Sqrt(qx * qx + qy * qy) - 3.5f;
                    cupA = Mathf.Max(cupA, Mathf.Clamp01(0.6f - sd));
                }
                float a = Mathf.Clamp01(Mathf.Max(arcA, cupA));
                tex.SetPixel(x, y, new Color(fg.r, fg.g, fg.b, a));
            }
        }
        tex.wrapMode = TextureWrapMode.Clamp;
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakePetHandSprite()
    {
        // 可爱暖肤色卡通五指摸头小手（带暖棕色轮廓，1:1 呼应 Web pet-hand-overlay）
        const int S = 128;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        Color skin = new Color(1.0f, 0.855f, 0.753f, 1f);
        Color outline = new Color(0.52f, 0.32f, 0.22f, 1f);
        Color blush = new Color(1.0f, 0.68f, 0.68f, 0.6f);

        Vector4[] capsules =
        {
            new Vector4(64, 72, 24, 20), // palm
            new Vector4(38, 42, 7, 20),  // finger 1
            new Vector4(53, 34, 7, 24),  // finger 2
            new Vector4(69, 34, 7, 24),  // finger 3
            new Vector4(85, 42, 7, 20),  // finger 4
            new Vector4(96, 68, 12, 8)   // thumb
        };

        for (int y = 0; y < S; y++)
        {
            for (int x = 0; x < S; x++)
            {
                float minSd = 999f;
                for (int i = 0; i < capsules.Length; i++)
                {
                    float dx = (x - capsules[i].x) / capsules[i].z;
                    float dy = ((S - 1 - y) - capsules[i].y) / capsules[i].w;
                    float sd = (Mathf.Sqrt(dx * dx + dy * dy) - 1f) * Mathf.Min(capsules[i].z, capsules[i].w);
                    if (sd < minSd) minSd = sd;
                }
                float outer = Mathf.Clamp01(1.5f - minSd);
                if (outer <= 0.01f) { tex.SetPixel(x, y, Color.clear); continue; }
                float inner = Mathf.Clamp01(-1.4f - minSd);
                Color col = Color.Lerp(outline, skin, inner);
                float pd = Mathf.Sqrt((x - 64) * (x - 64) + ((S - 1 - y) - 74) * ((S - 1 - y) - 74));
                if (pd < 11f && inner > 0.5f) col = Color.Lerp(col, blush, (1f - pd / 11f) * 0.4f);
                col.a = outer;
                tex.SetPixel(x, y, col);
            }
        }
        tex.wrapMode = TextureWrapMode.Clamp;
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static float SegDist(float px, float py, float ax, float ay, float bx, float by)
    {
        float pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
        float h = Mathf.Clamp01((pax * bax + pay * bay) / Mathf.Max(0.0001f, bax * bax + bay * bay));
        float dx = pax - bax * h, dy = pay - bay * h;
        return Mathf.Sqrt(dx * dx + dy * dy);
    }

    static Sprite MakePlayIconSprite()
    {
        const int S = 64;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float u = (x + 0.5f) / S, v = (y + 0.5f) / S;
                float t = Mathf.Clamp01((u - 0.30f) / 0.46f);
                float halfH = 0.28f * (1f - t);
                bool insideX = u >= 0.30f && u <= 0.76f;
                float dy = Mathf.Abs(v - 0.5f);
                float a = insideX ? Mathf.Clamp01((halfH - dy) * S + 0.5f) : 0f;
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
            }
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakePauseIconSprite()
    {
        const int S = 64;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float d1 = SegDist(x, y, 24f, 19f, 24f, 45f);
                float d2 = SegDist(x, y, 40f, 19f, 40f, 45f);
                float a = Mathf.Clamp01(4.2f - Mathf.Min(d1, d2));
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
            }
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakeNextIconSprite()
    {
        const int S = 64;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float u = (x + 0.5f) / S, v = (y + 0.5f) / S;
                float t = Mathf.Clamp01((u - 0.22f) / 0.38f);
                float halfH = 0.24f * (1f - t);
                float triA = (u >= 0.22f && u <= 0.60f) ? Mathf.Clamp01((halfH - Mathf.Abs(v - 0.5f)) * S + 0.5f) : 0f;
                float barA = Mathf.Clamp01(3.4f - SegDist(x, y, 45f, 19f, 45f, 45f));
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, Mathf.Max(triA, barA)));
            }
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakeGearIconSprite()
    {
        const int S = 64;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        float c = S * 0.5f;
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float dx = x + 0.5f - c, dy = y + 0.5f - c;
                float r = Mathf.Sqrt(dx * dx + dy * dy);
                float ang = Mathf.Atan2(dy, dx);
                float tooth = Mathf.Cos(ang * 8f) > 0.28f ? 4.4f : 0f;
                float outer = 16.5f + tooth;
                float a = Mathf.Clamp01(outer - r + 0.5f) * Mathf.Clamp01(r - 7.5f + 0.5f);
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
            }
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakeCloseIconSprite()
    {
        const int S = 64;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float d1 = SegDist(x, y, 19f, 19f, 45f, 45f);
                float d2 = SegDist(x, y, 45f, 19f, 19f, 45f);
                float a = Mathf.Clamp01(4.2f - Mathf.Min(d1, d2));
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
            }
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakeCheckIconSprite()
    {
        const int S = 64;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float d1 = SegDist(x, y, 15f, 31f, 27f, 19f);
                float d2 = SegDist(x, y, 27f, 19f, 49f, 44f);
                float a = Mathf.Clamp01(4.4f - Mathf.Min(d1, d2));
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
            }
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    static Sprite MakeRotateIconSprite()
    {
        const int S = 64;
        var tex = new Texture2D(S, S, TextureFormat.RGBA32, false);
        float c = S * 0.5f;
        for (int y = 0; y < S; y++)
            for (int x = 0; x < S; x++)
            {
                float dx = x + 0.5f - c, dy = y + 0.5f - c;
                float r = Mathf.Sqrt(dx * dx + dy * dy);
                float ang = Mathf.Atan2(dy, dx) * Mathf.Rad2Deg; // -180..180
                bool inArc = !(ang > 18f && ang < 95f);
                float ringA = inArc ? Mathf.Clamp01(3.6f - Mathf.Abs(r - 17f)) : 0f;
                float arrow1 = Mathf.Clamp01(3.5f - SegDist(x, y, 36f, 47f, 47f, 38f));
                float arrow2 = Mathf.Clamp01(3.5f - SegDist(x, y, 47f, 38f, 36f, 33f));
                tex.SetPixel(x, y, new Color(1f, 1f, 1f, Mathf.Max(ringA, Mathf.Max(arrow1, arrow2))));
            }
        tex.Apply();
        return Sprite.Create(tex, new Rect(0, 0, S, S), new Vector2(0.5f, 0.5f), 100f);
    }

    // ---------- UGUI 快捷构建器 ----------
    public static RectTransform CreateRect(string name, Transform parent)
    {
        var go = new GameObject(name, typeof(RectTransform));
        go.transform.SetParent(parent, false);
        return go.GetComponent<RectTransform>();
    }

    public static Image CreateImage(string name, Transform parent, Sprite sprite, Color color, bool raycast = true, Image.Type imgType = Image.Type.Sliced)
    {
        var rt = CreateRect(name, parent);
        var img = rt.gameObject.AddComponent<Image>();
        img.sprite = sprite;
        img.type = sprite != null && sprite.border.sqrMagnitude > 0.1f ? imgType : Image.Type.Simple;
        img.color = color;
        img.raycastTarget = raycast;
        return img;
    }

    public static Text CreateText(string name, Transform parent, string text, int fontSize, Color color, TextAnchor align = TextAnchor.MiddleCenter, FontStyle style = FontStyle.Normal, bool raycast = false)
    {
        var rt = CreateRect(name, parent);
        var tx = rt.gameObject.AddComponent<Text>();
        tx.font = CjkFont;
        tx.text = text ?? "";
        tx.fontSize = fontSize;
        tx.fontStyle = style;
        tx.color = color;
        tx.alignment = align;
        tx.horizontalOverflow = HorizontalWrapMode.Wrap;
        tx.verticalOverflow = VerticalWrapMode.Overflow;
        tx.raycastTarget = raycast;
        return tx;
    }

    public static Button CreatePillButton(string name, Transform parent, string label, int fontSize, Color bgColor, Color textColor, UnityEngine.Events.UnityAction onClick, out Image bgImg, out Text txt, Sprite sprite = null)
    {
        bgImg = CreateImage(name, parent, sprite ?? PillSprite, bgColor, true);
        var btn = bgImg.gameObject.AddComponent<Button>();
        btn.targetGraphic = bgImg;
        var cb = btn.colors;
        cb.normalColor = Color.white;
        cb.highlightedColor = new Color(1.06f, 1.06f, 1.06f, 1f);
        cb.pressedColor = new Color(0.88f, 0.88f, 0.88f, 1f);
        cb.fadeDuration = 0.08f;
        btn.colors = cb;
        if (onClick != null) btn.onClick.AddListener(onClick);

        txt = CreateText("Label", bgImg.transform, label, fontSize, textColor, TextAnchor.MiddleCenter, FontStyle.Bold, false);
        txt.horizontalOverflow = HorizontalWrapMode.Overflow;
        float padX = (label != null && label.Length <= 2) ? 1f : 6f;
        StretchFill(txt.rectTransform, padX, 0f, padX, 0f);
        return btn;
    }

    // 带彩色 Emoji 精灵图标的圆角胶囊按钮（1:1 对标 Web emoji + 文字胶囊，零缺字方框）
    public static Button CreateEmojiPillButton(string name, Transform parent, string emoji, float emojiSize, string label, int fontSize, Color bgColor, Color textColor, UnityEngine.Events.UnityAction onClick, out Image bgImg, out Image emojiImg, out Text txt, Sprite sprite = null)
    {
        bgImg = CreateImage(name, parent, sprite ?? PillSprite, bgColor, true);
        var btn = bgImg.gameObject.AddComponent<Button>();
        btn.targetGraphic = bgImg;
        var cb = btn.colors;
        cb.normalColor = Color.white;
        cb.highlightedColor = new Color(1.06f, 1.06f, 1.06f, 1f);
        cb.pressedColor = new Color(0.88f, 0.88f, 0.88f, 1f);
        cb.fadeDuration = 0.08f;
        btn.colors = cb;
        if (onClick != null) btn.onClick.AddListener(onClick);

        var row = CreateRect("ContentRow", bgImg.transform);
        StretchFill(row, 8f, 0f, 8f, 0f);
        var hlg = row.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = string.IsNullOrEmpty(label) ? 0f : 5f;
        hlg.childAlignment = TextAnchor.MiddleCenter;
        hlg.childControlWidth = false;
        hlg.childControlHeight = false;
        hlg.childForceExpandWidth = false;
        hlg.childForceExpandHeight = false;

        emojiImg = EmojiAtlas.CreateEmojiImage(row, emoji, emojiSize, "Emoji");
        if (!string.IsNullOrEmpty(label))
        {
            txt = CreateText("Label", row, label, fontSize, textColor, TextAnchor.MiddleLeft, FontStyle.Bold, false);
            txt.horizontalOverflow = HorizontalWrapMode.Overflow;
            txt.rectTransform.sizeDelta = new Vector2(Mathf.Max(20f, label.Length * fontSize * 0.92f), fontSize + 8f);
            var csf = txt.gameObject.AddComponent<ContentSizeFitter>();
            csf.horizontalFit = ContentSizeFitter.FitMode.PreferredSize;
            csf.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
        }
        else
        {
            txt = null;
        }
        return btn;
    }

    // 圆角遮罩进度条（圆角轨道带 Mask，内部渐变填充条永不变形为椭圆！）
    public static Image CreateMaskedBar(string name, Transform parent, Color trackColor, Sprite fillSprite, Color fillTint, out Image trackImg)
    {
        trackImg = CreateImage(name, parent, TinyPillSprite, trackColor, false, Image.Type.Sliced);
        var mask = trackImg.gameObject.AddComponent<Mask>();
        mask.showMaskGraphic = true;
        var fill = CreateImage("Fill", trackImg.transform, fillSprite, fillTint, false, Image.Type.Simple);
        fill.rectTransform.anchorMin = new Vector2(0f, 0f);
        fill.rectTransform.anchorMax = new Vector2(0.5f, 1f);
        fill.rectTransform.offsetMin = Vector2.zero;
        fill.rectTransform.offsetMax = Vector2.zero;
        return fill;
    }

    public static Button CreateIconButton(string name, Transform parent, Sprite bgSprite, Color bgColor, Sprite iconSprite, Color iconColor, float iconSize, UnityEngine.Events.UnityAction onClick, out Image bgImg, out Image iconImg)
    {
        bgImg = CreateImage(name, parent, bgSprite ?? CircleSprite, bgColor, true);
        var btn = bgImg.gameObject.AddComponent<Button>();
        btn.targetGraphic = bgImg;
        var cb = btn.colors;
        cb.normalColor = Color.white;
        cb.highlightedColor = new Color(1.08f, 1.08f, 1.08f, 1f);
        cb.pressedColor = new Color(0.86f, 0.86f, 0.86f, 1f);
        cb.fadeDuration = 0.08f;
        btn.colors = cb;
        if (onClick != null) btn.onClick.AddListener(onClick);

        iconImg = CreateImage("Icon", bgImg.transform, iconSprite, iconColor, false, Image.Type.Simple);
        iconImg.rectTransform.anchorMin = new Vector2(0.5f, 0.5f);
        iconImg.rectTransform.anchorMax = new Vector2(0.5f, 0.5f);
        iconImg.rectTransform.sizeDelta = new Vector2(iconSize, iconSize);
        return btn;
    }

    public static Slider CreateStyledSlider(string name, Transform parent, float min, float max, float val, Color fillColor, UnityEngine.Events.UnityAction<float> onChanged)
    {
        var root = CreateRect(name, parent);
        var slider = root.gameObject.AddComponent<Slider>();
        slider.minValue = min;
        slider.maxValue = max;
        slider.value = val;

        var bg = CreateImage("Bg", root, TinyPillSprite, new Color(1f, 1f, 1f, 0.16f), true);
        bg.rectTransform.anchorMin = new Vector2(0f, 0.5f);
        bg.rectTransform.anchorMax = new Vector2(1f, 0.5f);
        bg.rectTransform.sizeDelta = new Vector2(0f, 6f);

        var fillArea = CreateRect("FillArea", root);
        fillArea.anchorMin = new Vector2(0f, 0.5f);
        fillArea.anchorMax = new Vector2(1f, 0.5f);
        fillArea.sizeDelta = new Vector2(0f, 6f);

        var fill = CreateImage("Fill", fillArea, TinyPillSprite, fillColor, false);
        fill.rectTransform.anchorMin = Vector2.zero;
        fill.rectTransform.anchorMax = Vector2.one;
        fill.rectTransform.sizeDelta = Vector2.zero;

        var handleArea = CreateRect("HandleArea", root);
        handleArea.anchorMin = new Vector2(0f, 0.5f);
        handleArea.anchorMax = new Vector2(1f, 0.5f);
        handleArea.sizeDelta = new Vector2(-14f, 0f);
        var handle = CreateImage("Handle", handleArea, CircleSprite, fillColor, true, Image.Type.Simple);
        handle.rectTransform.anchorMin = new Vector2(0.5f, 0.5f);
        handle.rectTransform.anchorMax = new Vector2(0.5f, 0.5f);
        handle.rectTransform.sizeDelta = new Vector2(14f, 14f);

        slider.fillRect = fill.rectTransform;
        slider.handleRect = handle.rectTransform;
        slider.targetGraphic = handle;
        if (onChanged != null) slider.onValueChanged.AddListener(onChanged);
        return slider;
    }

    public static ScrollRect CreateScrollView(string name, Transform parent, bool horizontal, bool vertical, out RectTransform content)
    {
        var root = CreateRect(name, parent);
        var sr = root.gameObject.AddComponent<ScrollRect>();
        sr.horizontal = horizontal;
        sr.vertical = vertical;
        sr.movementType = ScrollRect.MovementType.Elastic;
        sr.scrollSensitivity = 24f;

        var viewport = CreateImage("Viewport", root, null, new Color(1, 1, 1, 0.005f), true, Image.Type.Simple);
        StretchFill(viewport.rectTransform);
        var mask = viewport.gameObject.AddComponent<Mask>();
        mask.showMaskGraphic = false;

        content = CreateRect("Content", viewport.transform);
        if (horizontal && !vertical)
        {
            content.anchorMin = new Vector2(0f, 0f);
            content.anchorMax = new Vector2(0f, 1f);
            content.pivot = new Vector2(0f, 0.5f);
            content.sizeDelta = new Vector2(0f, 0f);
        }
        else
        {
            content.anchorMin = new Vector2(0f, 1f);
            content.anchorMax = new Vector2(1f, 1f);
            content.pivot = new Vector2(0.5f, 1f);
            content.sizeDelta = new Vector2(0f, 0f);
        }

        sr.viewport = viewport.rectTransform;
        sr.content = content;
        return sr;
    }

    public static void StretchFill(RectTransform rt, float left = 0f, float bottom = 0f, float right = 0f, float top = 0f)
    {
        rt.anchorMin = Vector2.zero;
        rt.anchorMax = Vector2.one;
        rt.offsetMin = new Vector2(left, bottom);
        rt.offsetMax = new Vector2(-right, -top);
    }

    public static Color Hex(string hex, float alpha = 1f)
    {
        ColorUtility.TryParseHtmlString(hex, out Color c);
        c.a = alpha;
        return c;
    }
}
