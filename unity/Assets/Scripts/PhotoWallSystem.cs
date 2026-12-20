using System;
using UnityEngine;

// 1:1 移植 web/js/photo_wall_system.js：
// - 胡桃木实木画框 + 软木亚麻纹理底板 + 顶部黄铜画廊暖光射灯 + 2 排麻绳 + 10 枚黄铜夹
// - 2 行 × 5 列独立可翻转 3D 拍立得相框（白边拍立得 + 背面复古明信片 + 平滑前移抬起翻转）
// - 底部暖米色墙面留言条 + 左右黄铜图钉
// - 精确对齐 ROOM_WALL_SPECS 挂墙位姿 + 全墙/单卡自动相机视角计算
public class PhotoWallSystem : MonoBehaviour
{
    public static PhotoWallSystem Instance { get; private set; }

    public const int PerPage = 10;
    const int Rows = 2;
    const int Cols = 5;
    const float BoardW = 2.68f;
    const float BoardH = 1.98f;
    const float BoardD = 0.044f;
    const float CardW = 0.48f;
    const float CardH = 0.66f;
    const float CardT = 0.010f;
    const float StepX = 0.51f;
    const float StepY = 0.74f;
    const float GridTopY = 0.515f;
    const float NoteStripW = 2.44f;
    const float NoteStripH = 0.245f;
    const float NoteStripY = -0.775f;

    public class HitTag : MonoBehaviour
    {
        public bool isBoard;
        public bool isNoteStrip;
        public bool isCard;
        public int slotIndex = -1;
    }

    class CardRec
    {
        public int slot;
        public Transform pivot;
        public Renderer photoRend;
        public Material photoMat;
        public Vector3 restPos;
        public float restTiltDeg;
        public float flipTargetDeg;
        public float flipAngleDeg;
        public bool isFocused;
        public int loadToken;
    }

    public bool IsPhotoWallMode { get; private set; }
    public bool HasActiveWall => wallRoot != null;
    public int CurrentPage { get; private set; }
    public int BaseIndex { get; private set; }
    public int FocusedCard { get; private set; } = -1;
    public int LightboxGlobalIndex { get; private set; } = -1;
    public bool IsLightboxOpen => LightboxGlobalIndex >= 0;

    GameObject wallRoot;
    readonly CardRec[] cards = new CardRec[PerPage];
    Texture2D corkTex;
    Texture2D blankFrontTex;
    Texture2D vintageBackTex;
    Texture2D noteStripTex;
    Material walnutMat, brassMat, corkMat, twineMat, paperMat, lampGlowMat, backCardMat, noteStripMat;
    readonly System.Collections.Generic.List<Material> ownedMaterials = new System.Collections.Generic.List<Material>();

    Vector3 savedCamPos;
    Vector3 savedCamTarget;
    bool hasSavedCam;

    public int GlobalIndexOfSlot(int slot) => BaseIndex + CurrentPage * PerPage + slot;

    public int GetRoomPageCount()
    {
        int total = PhotoAlbumData.Instance != null ? PhotoAlbumData.Instance.GetAlbumTotal() : PerPage;
        int remain = Mathf.Max(1, total - BaseIndex);
        return Mathf.Max(1, Mathf.CeilToInt(remain / (float)PerPage));
    }

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        BuildSharedTextures();
    }

    void BuildSharedTextures()
    {
        // 1. 软木亚麻底板纹理
        corkTex = new Texture2D(128, 128, TextureFormat.RGBA32, false);
        var baseCork = new Color(0.851f, 0.769f, 0.639f, 1f); // #d9c4a3
        var px = new Color[128 * 128];
        for (int i = 0; i < px.Length; i++) px[i] = baseCork;
        for (int i = 0; i < 1600; i++)
        {
            float fx = Mathf.Abs(Mathf.Sin(i * 12.9898f) * 43758.5453f) % 1f;
            float fy = Mathf.Abs(Mathf.Sin(i * 78.233f) * 43758.5453f) % 1f;
            int x = Mathf.Clamp((int)(fx * 126), 0, 125);
            int y = Mathf.Clamp((int)(fy * 127), 0, 126);
            Color tint = (i % 2 == 0) ? new Color(0.51f, 0.376f, 0.243f, 0.14f) : new Color(1f, 0.97f, 0.91f, 0.18f);
            for (int dx = 0; dx < 2; dx++)
            {
                int idx = y * 128 + (x + dx);
                px[idx] = Color.Lerp(px[idx], tint, tint.a);
            }
        }
        corkTex.SetPixels(px);
        corkTex.wrapMode = TextureWrapMode.Repeat;
        corkTex.Apply();

        // 2. 拍立得温柔渐变占位图
        blankFrontTex = new Texture2D(64, 64, TextureFormat.RGBA32, false);
        Color cTop = new Color(0.965f, 0.835f, 0.769f, 1f);
        Color cBot = new Color(0.910f, 0.659f, 0.541f, 1f);
        for (int y = 0; y < 64; y++)
        {
            Color row = Color.Lerp(cBot, cTop, y / 63f);
            for (int x = 0; x < 64; x++)
            {
                float dx = x - 44f, dy = y - 48f;
                Color col = (dx * dx + dy * dy < 64f) ? Color.Lerp(row, Color.white, 0.35f) : row;
                blankFrontTex.SetPixel(x, y, col);
            }
        }
        blankFrontTex.wrapMode = TextureWrapMode.Clamp;
        blankFrontTex.Apply();

        // 3. 复古信纸背面贴图（带暖米色纸底与淡横线）
        vintageBackTex = new Texture2D(128, 176, TextureFormat.RGBA32, false);
        Color paperBg = new Color(0.973f, 0.945f, 0.890f, 1f); // #f8f1e3
        Color lineCol = new Color(0.604f, 0.502f, 0.392f, 0.24f);
        Color borderCol = new Color(0.541f, 0.424f, 0.306f, 0.32f);
        for (int y = 0; y < 176; y++)
        {
            for (int x = 0; x < 128; x++)
            {
                Color c = paperBg;
                bool border = (x == 6 || x == 121 || y == 6 || y == 169) && x >= 6 && x <= 121 && y >= 6 && y <= 169;
                if (border) c = Color.Lerp(c, borderCol, 0.7f);
                else if (x >= 12 && x <= 115 && y >= 24 && y <= 132 && (y - 24) % 12 == 0)
                    c = Color.Lerp(c, lineCol, 0.7f);
                vintageBackTex.SetPixel(x, y, c);
            }
        }
        vintageBackTex.wrapMode = TextureWrapMode.Clamp;
        vintageBackTex.Apply();

        // 4. 底部暖米色留言条贴图（带左右暖橘徽章视觉元素）
        noteStripTex = new Texture2D(256, 36, TextureFormat.RGBA32, false);
        Color stripBg = new Color(1.0f, 0.976f, 0.933f, 1f); // #fff9ee
        Color stripBorder = new Color(0.831f, 0.706f, 0.514f, 1f);
        Color badgeBg = new Color(0.906f, 0.663f, 0.373f, 1f); // #e7a95f
        Color pillBg = new Color(0.965f, 0.894f, 0.784f, 1f);
        Color textBar = new Color(0.35f, 0.26f, 0.19f, 0.45f);
        for (int y = 0; y < 36; y++)
        {
            for (int x = 0; x < 256; x++)
            {
                Color c = stripBg;
                if (x <= 1 || x >= 254 || y <= 1 || y >= 34) c = stripBorder;
                else if (x >= 8 && x <= 52 && y >= 9 && y <= 26) c = badgeBg;
                else if (x >= 204 && x <= 246 && y >= 9 && y <= 26) c = pillBg;
                else if (x >= 64 && x <= 188 && (y == 17 || y == 18)) c = textBar;
                noteStripTex.SetPixel(x, y, c);
            }
        }
        noteStripTex.wrapMode = TextureWrapMode.Clamp;
        noteStripTex.Apply();
    }

    Material MakeLitMat(Color color, Texture2D tex = null, float gloss = 0.28f, float metallic = 0f, Color? emission = null)
    {
        Shader sh = Shader.Find("PurrMew/PBRVertexColor") ?? Shader.Find("Standard") ?? Shader.Find("Unlit/Color");
        var m = new Material(sh);
        m.color = color;
        if (m.HasProperty("_UseVertexColor")) m.SetFloat("_UseVertexColor", 0f);
        if (tex != null && m.HasProperty("_MainTex")) m.SetTexture("_MainTex", tex);
        if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", gloss);
        if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", metallic);
        if (emission.HasValue && m.HasProperty("_EmissionColor"))
        {
            m.EnableKeyword("_EMISSION");
            m.SetColor("_EmissionColor", emission.Value);
        }
        ownedMaterials.Add(m);
        return m;
    }

    public void RebuildForRoom(RoomDefinitions.RoomSpec spec)
    {
        DisposeWall();
        if (spec == null || !spec.hasPhotoWall) return;

        wallRoot = new GameObject("PhotoWall3D_" + spec.id);
        wallRoot.transform.SetParent(transform, false);
        wallRoot.transform.position = spec.photoWallPos;
        wallRoot.transform.rotation = Quaternion.Euler(0f, spec.photoWallRotYDeg, 0f);
        wallRoot.transform.localScale = Vector3.one * Mathf.Max(0.25f, spec.photoWallScale);

        // v12.1: 画廊顶部暖射灯均匀自发光补光（由 PurrMew/PBRVertexColor 的 _PurrFarewellDim 统一随告别变暗），彻底修复 Bruno 暖光等背光墙面发灰问题！
        walnutMat = MakeLitMat(new Color(0.36f, 0.22f, 0.13f), null, 0.45f, 0.06f, new Color(0.14f, 0.08f, 0.04f));
        brassMat = MakeLitMat(new Color(0.90f, 0.72f, 0.38f), null, 0.72f, 0.75f, new Color(0.34f, 0.26f, 0.12f));
        corkMat = MakeLitMat(Color.white, corkTex, 0.08f, 0f, new Color(0.40f, 0.34f, 0.26f));
        corkMat.mainTextureScale = new Vector2(3f, 2f);
        twineMat = MakeLitMat(new Color(0.66f, 0.52f, 0.36f), null, 0.1f, 0f, new Color(0.24f, 0.18f, 0.12f));
        paperMat = MakeLitMat(new Color(0.99f, 0.975f, 0.95f), null, 0.18f, 0f, new Color(0.46f, 0.44f, 0.40f));
        lampGlowMat = MakeLitMat(new Color(1f, 0.96f, 0.85f), null, 0.6f, 0f, new Color(1f, 0.86f, 0.54f) * 1.3f);
        backCardMat = MakeLitMat(Color.white, vintageBackTex, 0.16f, 0f, new Color(0.42f, 0.39f, 0.34f));
        noteStripMat = MakeLitMat(Color.white, noteStripTex, 0.2f, 0f, new Color(0.46f, 0.42f, 0.36f));

        // 1. 软木亚麻背板
        var board = CreatePart(PrimitiveType.Cube, "CorkBoard", wallRoot.transform,
            new Vector3(0f, 0f, BoardD * 0.5f), Vector3.zero, new Vector3(BoardW, BoardH, BoardD), corkMat, true);
        var bTag = board.AddComponent<HitTag>();
        bTag.isBoard = true;

        // 2. 四周胡桃木实木画框
        const float ft = 0.062f;
        const float fd = 0.072f;
        CreateFrameBar("TopBar", new Vector3(0f, BoardH * 0.5f + ft * 0.5f, fd * 0.5f), new Vector3(BoardW + ft * 2f, ft, fd));
        CreateFrameBar("BotBar", new Vector3(0f, -BoardH * 0.5f - ft * 0.5f, fd * 0.5f), new Vector3(BoardW + ft * 2f, ft, fd));
        CreateFrameBar("LeftBar", new Vector3(-BoardW * 0.5f - ft * 0.5f, 0f, fd * 0.5f), new Vector3(ft, BoardH, fd));
        CreateFrameBar("RightBar", new Vector3(BoardW * 0.5f + ft * 0.5f, 0f, fd * 0.5f), new Vector3(ft, BoardH, fd));

        // 3. 顶部黄铜画廊暖光射灯条
        CreatePart(PrimitiveType.Cube, "LampArmL", wallRoot.transform,
            new Vector3(-0.62f, BoardH * 0.5f + ft + 0.02f, 0.10f), Vector3.zero, new Vector3(0.028f, 0.028f, 0.16f), brassMat, false);
        CreatePart(PrimitiveType.Cube, "LampArmR", wallRoot.transform,
            new Vector3(0.62f, BoardH * 0.5f + ft + 0.02f, 0.10f), Vector3.zero, new Vector3(0.028f, 0.028f, 0.16f), brassMat, false);
        CreatePart(PrimitiveType.Cylinder, "LampTube", wallRoot.transform,
            new Vector3(0f, BoardH * 0.5f + ft + 0.02f, 0.18f), new Vector3(0f, 0f, 90f), new Vector3(0.048f, 0.78f, 0.048f), brassMat, false);
        CreatePart(PrimitiveType.Cube, "LampGlow", wallRoot.transform,
            new Vector3(0f, BoardH * 0.5f + ft - 0.002f, 0.18f), Vector3.zero, new Vector3(1.48f, 0.014f, 0.026f), lampGlowMat, false);

        var lightGo = new GameObject("GalleryLight");
        lightGo.transform.SetParent(wallRoot.transform, false);
        lightGo.transform.localPosition = new Vector3(0f, BoardH * 0.5f - 0.06f, 0.48f);
        var pl = lightGo.AddComponent<Light>();
        pl.type = LightType.Point;
        pl.color = new Color(1.0f, 0.90f, 0.74f);
        pl.intensity = 1.15f;
        pl.range = 4.6f * Mathf.Max(0.8f, spec.photoWallScale);
        pl.shadows = LightShadows.None;

        // 4. 2 排横向麻绳挂线
        for (int r = 0; r < Rows; r++)
        {
            float ry = GridTopY - r * StepY + CardH * 0.44f;
            CreatePart(PrimitiveType.Cylinder, "Twine_" + r, wallRoot.transform,
                new Vector3(0f, ry, BoardD + 0.006f), new Vector3(0f, 0f, 90f),
                new Vector3(0.008f, (BoardW - 0.06f) * 0.5f, 0.008f), twineMat, false);
        }

        // 5. 10 张独立可翻转 3D 纯白框拍立得照片卡（2 行 × 5 列）
        Shader photoShader = Shader.Find("Unlit/Texture") ?? Shader.Find("Standard");
        int idx = 0;
        for (int row = 0; row < Rows; row++)
        {
            float rowStartX = -((Cols - 1) * StepX) * 0.5f;
            float cy = GridTopY - row * StepY;
            for (int col = 0; col < Cols && idx < PerPage; col++, idx++)
            {
                // 注意：Unity 下墙面面向 +Z，从正面看左到右是 -X -> +X，与 Web 视觉顺序完全一致
                float cx = -(rowStartX + col * StepX);
                float restTiltDeg = ((((idx * 7) % 5) - 2) * 0.012f) * Mathf.Rad2Deg;

                // 顶部黄铜小夹子（固定在板上）
                CreatePart(PrimitiveType.Cube, "Clip_" + idx, wallRoot.transform,
                    new Vector3(cx, cy + CardH * 0.48f, BoardD + 0.018f), Vector3.zero,
                    new Vector3(0.032f, 0.044f, 0.018f), brassMat, false);

                var pivotGo = new GameObject("PolaroidPivot_" + idx);
                pivotGo.transform.SetParent(wallRoot.transform, false);
                Vector3 restPos = new Vector3(cx, cy, BoardD + 0.016f);
                pivotGo.transform.localPosition = restPos;
                pivotGo.transform.localRotation = Quaternion.Euler(0f, 0f, restTiltDeg);

                // 白纸厚卡主体（带 BoxCollider 供点击命中）
                var body = CreatePart(PrimitiveType.Cube, "PaperBody", pivotGo.transform,
                    Vector3.zero, Vector3.zero, new Vector3(CardW, CardH, CardT), paperMat, true);
                var cTag = body.AddComponent<HitTag>();
                cTag.isCard = true;
                cTag.slotIndex = idx;

                // 正面照片（留出顶部/左右白边与底部拍立得写字边）
                var pMat = new Material(photoShader);
                pMat.mainTexture = blankFrontTex;
                ownedMaterials.Add(pMat);
                float photoW = CardW * 0.88f;
                float photoH = CardH * 0.68f;
                var frontQuad = CreatePart(PrimitiveType.Quad, "PhotoFront", pivotGo.transform,
                    new Vector3(0f, CardH * 0.10f, CardT * 0.5f + 0.002f),
                    new Vector3(0f, 180f, 0f), // Unity Quad 法线默认 -Z，旋转 180° 朝 +Z
                    new Vector3(photoW, photoH, 1f), pMat, false);

                // 背面复古明信片
                CreatePart(PrimitiveType.Quad, "PhotoBack", pivotGo.transform,
                    new Vector3(0f, 0f, -(CardT * 0.5f + 0.002f)),
                    Vector3.zero, // 朝向 -Z，卡片绕 Y 翻转 180° 后面向观察者
                    new Vector3(CardW * 0.96f, CardH * 0.96f, 1f), backCardMat, false);

                cards[idx] = new CardRec
                {
                    slot = idx,
                    pivot = pivotGo.transform,
                    photoRend = frontQuad.GetComponent<Renderer>(),
                    photoMat = pMat,
                    restPos = restPos,
                    restTiltDeg = restTiltDeg
                };
            }
        }

        // 6. 底部暖米色 3D 墙面留言条 + 左右黄铜图钉
        var stripBody = CreatePart(PrimitiveType.Cube, "NoteStripBody", wallRoot.transform,
            new Vector3(0f, NoteStripY, BoardD + 0.012f), Vector3.zero,
            new Vector3(NoteStripW, NoteStripH, 0.012f), paperMat, true);
        var sTag = stripBody.AddComponent<HitTag>();
        sTag.isNoteStrip = true;

        CreatePart(PrimitiveType.Quad, "NoteStripFace", wallRoot.transform,
            new Vector3(0f, NoteStripY, BoardD + 0.020f), new Vector3(0f, 180f, 0f),
            new Vector3(NoteStripW, NoteStripH, 1f), noteStripMat, false);

        CreatePart(PrimitiveType.Sphere, "PinL", wallRoot.transform,
            new Vector3(-NoteStripW * 0.47f, NoteStripY + NoteStripH * 0.34f, BoardD + 0.024f),
            Vector3.zero, Vector3.one * 0.044f, brassMat, false);
        CreatePart(PrimitiveType.Sphere, "PinR", wallRoot.transform,
            new Vector3(NoteStripW * 0.47f, NoteStripY + NoteStripH * 0.34f, BoardD + 0.024f),
            Vector3.zero, Vector3.one * 0.044f, brassMat, false);

        BaseIndex = 0;
        CurrentPage = PhotoAlbumData.Instance != null ? PhotoAlbumData.Instance.GetRoomStartPage(spec.id) : 0;
        FocusedCard = -1;
        RefreshCards();
    }

    void CreateFrameBar(string name, Vector3 pos, Vector3 scale)
    {
        var bar = CreatePart(PrimitiveType.Cube, name, wallRoot.transform, pos, Vector3.zero, scale, walnutMat, true);
        var tag = bar.AddComponent<HitTag>();
        tag.isBoard = true;
    }

    GameObject CreatePart(PrimitiveType prim, string name, Transform parent, Vector3 localPos, Vector3 localEuler, Vector3 localScale, Material mat, bool keepCollider)
    {
        var go = GameObject.CreatePrimitive(prim);
        go.name = name;
        go.transform.SetParent(parent, false);
        go.transform.localPosition = localPos;
        go.transform.localEulerAngles = localEuler;
        go.transform.localScale = localScale;
        var rend = go.GetComponent<Renderer>();
        if (rend != null)
        {
            rend.sharedMaterial = mat;
            rend.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        }
        if (!keepCollider)
        {
            var col = go.GetComponent<Collider>();
            if (col != null)
            {
                if (Application.isPlaying) Destroy(col);
                else DestroyImmediate(col);
            }
        }
        return go;
    }

    void Update()
    {
        if (wallRoot == null) return;
        float k = Mathf.Min(1f, Time.unscaledDeltaTime * 10.5f);
        for (int i = 0; i < cards.Length; i++)
        {
            var c = cards[i];
            if (c == null || c.pivot == null) continue;
            c.flipAngleDeg += (c.flipTargetDeg - c.flipAngleDeg) * k;
            if (Mathf.Abs(c.flipTargetDeg - c.flipAngleDeg) < 0.12f) c.flipAngleDeg = c.flipTargetDeg;

            float rad = Mathf.Clamp(c.flipAngleDeg * Mathf.Deg2Rad, 0f, Mathf.PI);
            float midArc = Mathf.Sin(rad) * 0.14f;
            float focusLift = c.isFocused ? 0.155f : (c.flipTargetDeg > 90f ? 0.085f : 0f);
            float targetZ = c.restPos.z + Mathf.Max(midArc, focusLift);
            var pos = c.pivot.localPosition;
            pos.z += (targetZ - pos.z) * k;
            c.pivot.localPosition = pos;

            float targetScale = c.isFocused ? 1.35f : (c.flipTargetDeg > 90f ? 1.08f : 1.0f);
            float curS = c.pivot.localScale.x + (targetScale - c.pivot.localScale.x) * k;
            c.pivot.localScale = Vector3.one * curS;

            float targetTilt = (c.isFocused || c.flipTargetDeg > 90f) ? 0f : c.restTiltDeg;
            Vector3 eul = c.pivot.localEulerAngles;
            float curZ = Mathf.DeltaAngle(0f, eul.z);
            float nextZ = curZ + (targetTilt - curZ) * k;
            c.pivot.localRotation = Quaternion.Euler(0f, c.flipAngleDeg, nextZ);
        }
    }

    public bool GetWallCameraView(float fovDeg, float aspect, out Vector3 camPos, out Vector3 targetPos)
    {
        camPos = Vector3.zero;
        targetPos = Vector3.zero;
        if (wallRoot == null) return false;
        Transform t = wallRoot.transform;
        targetPos = t.TransformPoint(new Vector3(0f, 0f, BoardD + 0.04f));
        Vector3 normal = t.forward.normalized;
        float s = t.lossyScale.x;
        float worldW = (BoardW + 0.24f) * s;
        float worldH = (BoardH + 0.28f) * s;
        float vFovRad = Mathf.Max(15f, fovDeg) * Mathf.Deg2Rad;
        float hFovRad = 2f * Mathf.Atan(Mathf.Tan(vFovRad * 0.5f) * Mathf.Max(0.35f, aspect));
        float distV = (worldH * 0.5f) / Mathf.Tan(vFovRad * 0.5f);
        float distH = (worldW * 0.5f) / Mathf.Tan(hFovRad * 0.5f);
        float dist = Mathf.Max(distV, distH) * 1.12f;
        camPos = targetPos + normal * dist;
        return true;
    }

    public bool GetCardCameraView(int slot, float fovDeg, float aspect, out Vector3 camPos, out Vector3 targetPos)
    {
        if (wallRoot == null || slot < 0 || slot >= cards.Length || cards[slot] == null)
            return GetWallCameraView(fovDeg, aspect, out camPos, out targetPos);

        Transform t = wallRoot.transform;
        var c = cards[slot];
        targetPos = t.TransformPoint(new Vector3(c.restPos.x, c.restPos.y, c.restPos.z + 0.16f));
        Vector3 normal = t.forward.normalized;
        float s = t.lossyScale.x;
        float worldW = CardW * 1.62f * s;
        float worldH = CardH * 1.72f * s;
        float vFovRad = Mathf.Max(15f, fovDeg) * Mathf.Deg2Rad;
        float hFovRad = 2f * Mathf.Atan(Mathf.Tan(vFovRad * 0.5f) * Mathf.Max(0.35f, aspect));
        float distV = (worldH * 0.5f) / Mathf.Tan(vFovRad * 0.5f);
        float distH = (worldW * 0.5f) / Mathf.Tan(hFovRad * 0.5f);
        float dist = Mathf.Max(distV, distH) * 1.18f;
        camPos = targetPos + normal * dist;
        return true;
    }

    public void EnterPhotoWallMode(bool glideCamera = true)
    {
        if (IsPhotoWallMode) return;
        IsPhotoWallMode = true;
        FocusedCard = -1;
        ResetAllFlips();

        BaseIndex = 0;
        if (PhotoAlbumData.Instance != null && RoomManager.Instance != null)
            CurrentPage = PhotoAlbumData.Instance.GetRoomStartPage(RoomManager.Instance.ActiveRoomId);
        else
            CurrentPage = 0;
        RefreshCards();

        var orb = OrbitCameraTouch.Instance;
        if (orb != null && Camera.main != null)
        {
            savedCamPos = orb.transform.position;
            savedCamTarget = orb.CurrentTarget;
            hasSavedCam = true;
            if (glideCamera && HasActiveWall && GetWallCameraView(Camera.main.fieldOfView, Camera.main.aspect, out Vector3 cp, out Vector3 tp))
            {
                orb.GlideToExact(cp, tp, 0.70f);
            }
        }

        if (MusicManager.Instance != null && PhotoAlbumData.Instance != null && PhotoAlbumData.Instance.IsMemoryMode)
            MusicManager.Instance.EnterAlbum();
    }

    public void ExitPhotoWallMode()
    {
        if (!IsPhotoWallMode) return;
        IsPhotoWallMode = false;
        FocusedCard = -1;
        LightboxGlobalIndex = -1;
        ResetAllFlips();

        if (hasSavedCam && OrbitCameraTouch.Instance != null)
        {
            OrbitCameraTouch.Instance.GlideToExact(savedCamPos, savedCamTarget, 0.65f);
            hasSavedCam = false;
        }
        if (MusicManager.Instance != null) MusicManager.Instance.ExitAlbum();
    }

    public void FocusCard(int slot)
    {
        if (slot < 0 || slot >= cards.Length)
        {
            FocusedCard = -1;
            for (int i = 0; i < cards.Length; i++) if (cards[i] != null) cards[i].isFocused = false;
            if (HasActiveWall && OrbitCameraTouch.Instance != null && Camera.main != null &&
                GetWallCameraView(Camera.main.fieldOfView, Camera.main.aspect, out Vector3 cp, out Vector3 tp))
                OrbitCameraTouch.Instance.GlideToExact(cp, tp, 0.55f);
            return;
        }
        FocusedCard = slot;
        for (int i = 0; i < cards.Length; i++) if (cards[i] != null) cards[i].isFocused = (i == slot);
        if (HasActiveWall && OrbitCameraTouch.Instance != null && Camera.main != null &&
            GetCardCameraView(slot, Camera.main.fieldOfView, Camera.main.aspect, out Vector3 cPos, out Vector3 tPos))
            OrbitCameraTouch.Instance.GlideToExact(cPos, tPos, 0.55f);
    }

    public void ToggleCardFlip(int slot)
    {
        if (slot < 0 || slot >= cards.Length || cards[slot] == null) return;
        cards[slot].flipTargetDeg = cards[slot].flipTargetDeg > 90f ? 0f : 180f;
    }

    public void ResetAllFlips()
    {
        for (int i = 0; i < cards.Length; i++)
        {
            if (cards[i] == null) continue;
            cards[i].flipTargetDeg = 0f;
            cards[i].isFocused = false;
        }
        FocusedCard = -1;
    }

    public void HandleCardClicked(int slot)
    {
        if (slot < 0 || slot >= PerPage) return;
        int gi = GlobalIndexOfSlot(slot);
        bool memMode = PhotoAlbumData.Instance != null && PhotoAlbumData.Instance.IsMemoryMode;
        if (memMode)
        {
            // Web 1:1：回忆模式下点墙上卡片直接打开无裁切高清大图 Lightbox
            OpenLightbox(gi);
        }
        else
        {
            if (FocusedCard == slot) ToggleCardFlip(slot);
            else FocusCard(slot);
        }
    }

    public void SetPage(int page)
    {
        int totalPages = GetRoomPageCount();
        CurrentPage = ((page % totalPages) + totalPages) % totalPages;
        ResetAllFlips();
        RefreshCards();
        if (IsPhotoWallMode && HasActiveWall && OrbitCameraTouch.Instance != null && Camera.main != null &&
            GetWallCameraView(Camera.main.fieldOfView, Camera.main.aspect, out Vector3 cp, out Vector3 tp))
            OrbitCameraTouch.Instance.GlideToExact(cp, tp, 0.45f);
    }

    public void NextPage() => SetPage(CurrentPage + 1);
    public void PrevPage() => SetPage(CurrentPage - 1);

    public void OpenLightbox(int globalIdx)
    {
        int total = PhotoAlbumData.Instance != null ? PhotoAlbumData.Instance.GetAlbumTotal() : 0;
        if (total <= 0) return;
        LightboxGlobalIndex = ((globalIdx % total) + total) % total;
    }

    public void StepLightbox(int delta)
    {
        if (LightboxGlobalIndex < 0) return;
        OpenLightbox(LightboxGlobalIndex + delta);
    }

    public void CloseLightbox() => LightboxGlobalIndex = -1;

    public void RefreshCards()
    {
        if (PhotoAlbumData.Instance == null || wallRoot == null) return;
        int total = PhotoAlbumData.Instance.GetAlbumTotal();
        for (int i = 0; i < PerPage; i++)
        {
            var c = cards[i];
            if (c == null || c.photoMat == null) continue;
            int token = ++c.loadToken;
            int gi = BaseIndex + CurrentPage * PerPage + i;
            c.photoMat.mainTexture = blankFrontTex;
            if (gi >= total) continue;
            var pv = PhotoAlbumData.Instance.GetPhoto(gi);
            if (!pv.isBlank)
            {
                CardRec captured = c;
                PhotoAlbumData.Instance.RequestTexture(pv, tex =>
                {
                    if (tex != null && captured.loadToken == token && captured.photoMat != null)
                        captured.photoMat.mainTexture = tex;
                });
            }
        }
    }

    public void DisposeWall()
    {
        for (int i = 0; i < PerPage; i++) cards[i] = null;
        for (int i = 0; i < ownedMaterials.Count; i++)
        {
            if (ownedMaterials[i] != null)
            {
                if (Application.isPlaying) Destroy(ownedMaterials[i]);
                else DestroyImmediate(ownedMaterials[i]);
            }
        }
        ownedMaterials.Clear();
        if (wallRoot != null)
        {
            if (Application.isPlaying) Destroy(wallRoot);
            else DestroyImmediate(wallRoot);
            wallRoot = null;
        }
    }

    void OnDestroy()
    {
        DisposeWall();
        if (corkTex != null) Destroy(corkTex);
        if (blankFrontTex != null) Destroy(blankFrontTex);
        if (vintageBackTex != null) Destroy(vintageBackTex);
        if (noteStripTex != null) Destroy(noteStripTex);
    }
}
