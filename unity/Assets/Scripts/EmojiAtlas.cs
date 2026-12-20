using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

// 全彩高清 Emoji 图集精灵查询器（Windows / Android 100% 一致，彻底解决 Unity Legacy Font 无法渲染彩色 Emoji 的问题！）
public static class EmojiAtlas
{
    [Serializable]
    class AtlasEntry
    {
        public string glyph;
        public int col;
        public int row;
    }

    [Serializable]
    class AtlasManifest
    {
        public int cell;
        public int cols;
        public int rows;
        public int width;
        public int height;
        public AtlasEntry[] entries;
    }

    static bool s_loaded;
    static Texture2D s_tex;
    static readonly Dictionary<string, Sprite> s_sprites = new Dictionary<string, Sprite>();

    static void EnsureLoaded()
    {
        if (s_loaded) return;
        s_loaded = true;
        s_tex = Resources.Load<Texture2D>("UI/emoji_atlas");
        var ta = Resources.Load<TextAsset>("Data/emoji_atlas");
        if (s_tex == null || ta == null || string.IsNullOrEmpty(ta.text)) return;

        var mf = JsonUtility.FromJson<AtlasManifest>(ta.text);
        if (mf == null || mf.entries == null) return;

        int cell = Mathf.Max(16, mf.cell);
        int texH = s_tex.height;
        int texW = s_tex.width;
        float scaleX = texW / (float)Mathf.Max(1, mf.width);
        float scaleY = texH / (float)Mathf.Max(1, mf.height);

        for (int i = 0; i < mf.entries.Length; i++)
        {
            var e = mf.entries[i];
            if (string.IsNullOrEmpty(e.glyph)) continue;
            float x = e.col * cell * scaleX;
            float w = cell * scaleX;
            float h = cell * scaleY;
            // Unity Texture2D y=0 is bottom, HTML canvas row=0 is top!
            float y = texH - (e.row + 1) * h;
            if (x < 0 || y < 0 || x + w > texW + 0.5f || y + h > texH + 0.5f) continue;
            var sp = Sprite.Create(s_tex, new Rect(x, y, w, h), new Vector2(0.5f, 0.5f), 100f);
            sp.name = "Emoji_" + i;
            s_sprites[e.glyph] = sp;
            // Also register variation-selector-stripped alias (e.g. "🛏" -> "🛏️")
            string bare = e.glyph.Replace("\uFE0F", "");
            if (!string.IsNullOrEmpty(bare) && !s_sprites.ContainsKey(bare))
                s_sprites[bare] = sp;
        }
    }

    public static Sprite GetSprite(string emoji)
    {
        if (string.IsNullOrEmpty(emoji)) return null;
        EnsureLoaded();
        if (s_sprites.TryGetValue(emoji, out Sprite sp)) return sp;
        string bare = emoji.Replace("\uFE0F", "");
        if (s_sprites.TryGetValue(bare, out sp)) return sp;
        return null;
    }

    // Split a multi-emoji string like "🐾🥺" or "🎉💐🥳✨🥺" into individual emoji tokens found in the atlas
    public static List<Sprite> GetSpritesForSequence(string seq)
    {
        EnsureLoaded();
        var list = new List<Sprite>();
        if (string.IsNullOrEmpty(seq)) return list;
        int i = 0;
        while (i < seq.Length)
        {
            Sprite found = null;
            int step = 1;
            // Try longest match first (up to 4 UTF-16 code units for surrogate pair + FE0F)
            for (int len = Mathf.Min(4, seq.Length - i); len >= 1; len--)
            {
                string sub = seq.Substring(i, len);
                var sp = GetSprite(sub);
                if (sp != null)
                {
                    found = sp;
                    step = len;
                    break;
                }
            }
            if (found != null) list.Add(found);
            i += step;
        }
        return list;
    }

    public static Image CreateEmojiImage(Transform parent, string emoji, float size, string name = "EmojiIcon")
    {
        var rt = UiSpriteFactory.CreateRect(name, parent);
        rt.sizeDelta = new Vector2(size, size);
        var img = rt.gameObject.AddComponent<Image>();
        img.sprite = GetSprite(emoji);
        img.preserveAspect = true;
        img.raycastTarget = false;
        img.color = img.sprite != null ? Color.white : Color.clear;
        var le = rt.gameObject.AddComponent<LayoutElement>();
        le.preferredWidth = size;
        le.preferredHeight = size;
        le.minWidth = size;
        le.minHeight = size;
        return img;
    }

    public static RectTransform CreateEmojiSequenceRow(Transform parent, string seq, float iconSize, float spacing = 4f, string name = "EmojiRow")
    {
        var row = UiSpriteFactory.CreateRect(name, parent);
        var hlg = row.gameObject.AddComponent<HorizontalLayoutGroup>();
        hlg.spacing = spacing;
        hlg.childAlignment = TextAnchor.MiddleCenter;
        hlg.childControlWidth = false;
        hlg.childControlHeight = false;
        hlg.childForceExpandWidth = false;
        hlg.childForceExpandHeight = false;

        var sprites = GetSpritesForSequence(seq);
        for (int i = 0; i < sprites.Count; i++)
        {
            var rt = UiSpriteFactory.CreateRect("Em_" + i, row);
            rt.sizeDelta = new Vector2(iconSize, iconSize);
            var img = rt.gameObject.AddComponent<Image>();
            img.sprite = sprites[i];
            img.preserveAspect = true;
            img.raycastTarget = false;
            img.color = Color.white;
        }
        float totalW = sprites.Count * iconSize + Mathf.Max(0, sprites.Count - 1) * spacing;
        row.sizeDelta = new Vector2(Mathf.Max(iconSize, totalW), iconSize);
        return row;
    }

    public static void PopulateEmojiSequenceRow(Transform row, string seq, float iconSize)
    {
        for (int i = row.childCount - 1; i >= 0; i--)
            UnityEngine.Object.Destroy(row.GetChild(i).gameObject);

        var sprites = GetSpritesForSequence(seq);
        for (int i = 0; i < sprites.Count; i++)
        {
            var rt = UiSpriteFactory.CreateRect("Em_" + i, row);
            rt.sizeDelta = new Vector2(iconSize, iconSize);
            var img = rt.gameObject.AddComponent<Image>();
            img.sprite = sprites[i];
            img.preserveAspect = true;
            img.raycastTarget = false;
            img.color = Color.white;
        }
        var rowRt = row as RectTransform;
        if (rowRt != null)
        {
            float spacing = 4f;
            var hlg = row.GetComponent<HorizontalLayoutGroup>();
            if (hlg != null) spacing = hlg.spacing;
            float totalW = sprites.Count * iconSize + Mathf.Max(0, sprites.Count - 1) * spacing;
            rowRt.sizeDelta = new Vector2(Mathf.Max(iconSize, totalW), iconSize);
        }
    }
}
