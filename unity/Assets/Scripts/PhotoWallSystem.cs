using System;
using UnityEngine;

// 1:1 移植 web/js/photo_wall_system.js：3D 挂墙拍立得相册（每页 10 张，翻页/聚焦/大图查看 + 显存安全释放）
public class PhotoWallSystem : MonoBehaviour
{
    public static PhotoWallSystem Instance { get; private set; }

    public bool IsPhotoWallMode { get; private set; }
    public int CurrentPage { get; private set; }
    public int BaseIndex { get; private set; }
    public int FocusedCard { get; private set; } = -1;
    public int LightboxGlobalIndex { get; private set; } = -1;
    public bool IsLightboxOpen => LightboxGlobalIndex >= 0;

    GameObject wallRoot;
    readonly Renderer[] cardPhotoRenderers = new Renderer[10];
    readonly Material[] cardMats = new Material[10];
    Texture2D blankTex;

    Vector3 prevCamPos;
    Vector3 prevCamTarget;

    public int GlobalIndexOfSlot(int slot) => BaseIndex + CurrentPage * PhotoAlbumData.PerPage + slot;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        BuildBlankTexture();
    }

    void BuildBlankTexture()
    {
        blankTex = new Texture2D(32, 32, TextureFormat.RGBA32, false);
        var bg = new Color(0.96f, 0.91f, 0.87f, 1f);
        var pixels = new Color[32 * 32];
        for (int i = 0; i < pixels.Length; i++) pixels[i] = bg;
        blankTex.SetPixels(pixels);
        blankTex.Apply();
    }

    public void RebuildForRoom(RoomDefinitions.RoomSpec spec)
    {
        DisposeWall();
        if (spec == null || spec.id == "apt_kitchen") return;

        wallRoot = new GameObject("PhotoWall3D_" + spec.id);
        wallRoot.transform.SetParent(transform, false);

        // 挂在房间后墙中上方（确保不遮挡猫猫行走）
        float wallZ = spec.bounds.minZ + 0.12f;
        float centerX = (spec.bounds.minX + spec.bounds.maxX) * 0.5f;
        float scale = Mathf.Clamp((spec.bounds.maxX - spec.bounds.minX) * 0.18f, 1.0f, 2.2f);
        wallRoot.transform.position = new Vector3(centerX, 2.2f * Mathf.Clamp(spec.bigCatScale / 1.7f, 0.9f, 1.6f), wallZ);
        wallRoot.transform.localScale = Vector3.one * scale;

        // 暖木背板
        var board = GameObject.CreatePrimitive(PrimitiveType.Cube);
        board.name = "PhotoWallBoard";
        board.transform.SetParent(wallRoot.transform, false);
        board.transform.localScale = new Vector3(3.15f, 1.55f, 0.05f);
        var bRend = board.GetComponent<Renderer>();
        var bMat = new Material(Shader.Find("Unlit/Color") ?? Shader.Find("Standard"));
        bMat.color = new Color(0.24f, 0.17f, 0.15f, 1f);
        bRend.sharedMaterial = bMat;

        // 2 行 × 5 列 = 10 张拍立得相框
        Shader unlitTex = Shader.Find("Unlit/Texture") ?? Shader.Find("Standard");
        for (int i = 0; i < 10; i++)
        {
            int row = i / 5;
            int col = i % 5;
            float cx = (col - 2f) * 0.58f;
            float cy = (row == 0 ? 0.34f : -0.34f);

            var frame = GameObject.CreatePrimitive(PrimitiveType.Cube);
            frame.name = "PolaroidFrame_" + i;
            frame.transform.SetParent(wallRoot.transform, false);
            frame.transform.localPosition = new Vector3(cx, cy, 0.035f);
            frame.transform.localScale = new Vector3(0.48f, 0.58f, 0.015f);
            var fMat = new Material(Shader.Find("Unlit/Color") ?? Shader.Find("Standard"));
            fMat.color = new Color(0.98f, 0.96f, 0.93f, 1f);
            frame.GetComponent<Renderer>().sharedMaterial = fMat;

            var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            quad.name = "PolaroidPhoto_" + i;
            quad.transform.SetParent(wallRoot.transform, false);
            quad.transform.localPosition = new Vector3(cx, cy + 0.035f, 0.048f);
            quad.transform.localRotation = Quaternion.Euler(0, 180f, 0);
            quad.transform.localScale = new Vector3(0.41f, 0.43f, 1f);
            var mat = new Material(unlitTex);
            mat.mainTexture = blankTex;
            var r = quad.GetComponent<Renderer>();
            r.sharedMaterial = mat;
            cardPhotoRenderers[i] = r;
            cardMats[i] = mat;
        }

        BaseIndex = PhotoAlbumData.Instance != null ? PhotoAlbumData.Instance.GetRoomStartIndex(spec.id) : 0;
        CurrentPage = 0;
        FocusedCard = -1;
        RefreshCards();
    }

    public void EnterPhotoWallMode()
    {
        if (IsPhotoWallMode) return;
        IsPhotoWallMode = true;
        FocusedCard = -1;
        if (PhotoAlbumData.Instance != null && RoomManager.Instance != null)
        {
            BaseIndex = PhotoAlbumData.Instance.GetRoomStartIndex(RoomManager.Instance.ActiveRoomId);
        }
        CurrentPage = 0;
        RefreshCards();
        if (MusicManager.Instance != null && PhotoAlbumData.Instance != null && PhotoAlbumData.Instance.IsMemoryMode)
        {
            MusicManager.Instance.EnterAlbum();
        }
    }

    public void ExitPhotoWallMode()
    {
        if (!IsPhotoWallMode) return;
        IsPhotoWallMode = false;
        FocusedCard = -1;
        LightboxGlobalIndex = -1;
        if (MusicManager.Instance != null) MusicManager.Instance.ExitAlbum();
    }

    public void SetPage(int page)
    {
        int totalPages = PhotoAlbumData.Instance != null ? PhotoAlbumData.Instance.GetPageCount() : 1;
        CurrentPage = ((page % totalPages) + totalPages) % totalPages;
        FocusedCard = -1;
        RefreshCards();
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
        int total = Mathf.Max(1, PhotoAlbumData.Instance.GetAlbumTotal());
        for (int i = 0; i < 10; i++)
        {
            int slot = i;
            int gi = (BaseIndex + CurrentPage * PhotoAlbumData.PerPage + slot) % total;
            var pv = PhotoAlbumData.Instance.GetPhoto(gi);
            if (cardMats[slot] != null) cardMats[slot].mainTexture = blankTex;
            if (!pv.isBlank)
            {
                PhotoAlbumData.Instance.RequestTexture(pv, tex =>
                {
                    if (tex != null && cardMats[slot] != null) cardMats[slot].mainTexture = tex;
                });
            }
        }
    }

    public void DisposeWall()
    {
        for (int i = 0; i < 10; i++)
        {
            if (cardMats[i] != null)
            {
                if (Application.isPlaying) Destroy(cardMats[i]);
                else DestroyImmediate(cardMats[i]);
                cardMats[i] = null;
            }
            cardPhotoRenderers[i] = null;
        }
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
        if (blankTex != null) Destroy(blankTex);
    }
}
