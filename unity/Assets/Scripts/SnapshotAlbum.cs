using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

// 1:1 移植 web/js/snapshot_album.js：游戏内拍照保存 PNG 到 persistentDataPath/Snapshots（上限 100 张）
public class SnapshotAlbum : MonoBehaviour
{
    public static SnapshotAlbum Instance { get; private set; }
    const int MaxShots = 100;

    [Serializable]
    public class ShotMeta
    {
        public string id;
        public string filePath;
        public string title;
        public string date;
        public string room;
        public string note;
    }

    [Serializable]
    class ShotIndex
    {
        public List<ShotMeta> shots = new List<ShotMeta>();
    }

    ShotIndex index = new ShotIndex();
    string SnapDir => Path.Combine(Application.persistentDataPath, "Snapshots");
    string IndexPath => Path.Combine(SnapDir, "index.json");

    public int Count => index.shots != null ? index.shots.Count : 0;
    public List<ShotMeta> NewestFirst => index.shots;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        LoadIndex();
    }

    void LoadIndex()
    {
        index = new ShotIndex();
        try
        {
            if (File.Exists(IndexPath))
            {
                var loaded = JsonUtility.FromJson<ShotIndex>(File.ReadAllText(IndexPath));
                if (loaded != null && loaded.shots != null) index = loaded;
            }
            // 清理已不存在的磁盘文件记录
            index.shots.RemoveAll(s => string.IsNullOrEmpty(s.filePath) || !File.Exists(s.filePath));
        }
        catch { index = new ShotIndex(); }
    }

    void SaveIndex()
    {
        try
        {
            Directory.CreateDirectory(SnapDir);
            File.WriteAllText(IndexPath, JsonUtility.ToJson(index, true));
        }
        catch { }
    }

    public ShotMeta GetOldestFirst(int i)
    {
        int n = index.shots.Count;
        if (i < 0 || i >= n) return null;
        return index.shots[n - 1 - i];
    }

    public Texture2D CapturePreviewTexture(Camera cam)
    {
        if (cam == null) cam = Camera.main;
        if (cam == null) return null;

        int w = Mathf.Min(960, Screen.width > 0 ? Screen.width : 720);
        int h = Mathf.Min(960, Screen.height > 0 ? Screen.height : 1280);
        if (w < 64) w = 480;
        if (h < 64) h = 640;

        var rt = RenderTexture.GetTemporary(w, h, 24, RenderTextureFormat.ARGB32);
        var prevTarget = cam.targetTexture;
        var prevActive = RenderTexture.active;
        try
        {
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
            tex.Apply();
            return tex;
        }
        catch { return null; }
        finally
        {
            cam.targetTexture = prevTarget;
            RenderTexture.active = prevActive;
            RenderTexture.ReleaseTemporary(rt);
        }
    }

    public ShotMeta SavePreviewTexture(Texture2D tex, string roomName)
    {
        if (tex == null) return null;
        try
        {
            Directory.CreateDirectory(SnapDir);
            string id = "shot_" + DateTime.Now.ToString("yyyyMMdd_HHmmss_fff");
            string file = Path.Combine(SnapDir, id + ".png");
            File.WriteAllBytes(file, tex.EncodeToPNG());
            var meta = new ShotMeta
            {
                id = id,
                filePath = file,
                title = (string.IsNullOrEmpty(roomName) ? "呼噜喵语馆" : roomName) + " 留影",
                date = DateTime.Now.ToString("yyyy.MM.dd"),
                room = RoomManager.Instance != null ? RoomManager.Instance.ActiveRoomId : "",
                note = ""
            };
            index.shots.Insert(0, meta);
            while (index.shots.Count > MaxShots)
            {
                var last = index.shots[index.shots.Count - 1];
                index.shots.RemoveAt(index.shots.Count - 1);
                try { if (File.Exists(last.filePath)) File.Delete(last.filePath); } catch { }
            }
            SaveIndex();
            return meta;
        }
        catch { return null; }
    }

    public ShotMeta CaptureCamera(Camera cam, string roomName)
    {
        if (cam == null) cam = Camera.main;
        if (cam == null) return null;

        int w = Mathf.Min(960, Screen.width > 0 ? Screen.width : 720);
        int h = Mathf.Min(960, Screen.height > 0 ? Screen.height : 1280);
        if (w < 64) w = 480;
        if (h < 64) h = 640;

        var rt = RenderTexture.GetTemporary(w, h, 24, RenderTextureFormat.ARGB32);
        var prevTarget = cam.targetTexture;
        var prevActive = RenderTexture.active;
        Texture2D tex = null;
        try
        {
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
            tex.Apply();

            Directory.CreateDirectory(SnapDir);
            string id = "shot_" + DateTime.Now.ToString("yyyyMMdd_HHmmss_fff");
            string file = Path.Combine(SnapDir, id + ".png");
            File.WriteAllBytes(file, tex.EncodeToPNG());

            var meta = new ShotMeta
            {
                id = id,
                filePath = file,
                title = (string.IsNullOrEmpty(roomName) ? "呼噜喵语馆" : roomName) + " 留影",
                date = DateTime.Now.ToString("yyyy.MM.dd"),
                room = RoomManager.Instance != null ? RoomManager.Instance.ActiveRoomId : "",
                note = ""
            };
            index.shots.Insert(0, meta);
            while (index.shots.Count > MaxShots)
            {
                var last = index.shots[index.shots.Count - 1];
                index.shots.RemoveAt(index.shots.Count - 1);
                try { if (File.Exists(last.filePath)) File.Delete(last.filePath); } catch { }
            }
            SaveIndex();
            return meta;
        }
        catch
        {
            return null;
        }
        finally
        {
            cam.targetTexture = prevTarget;
            RenderTexture.active = prevActive;
            RenderTexture.ReleaseTemporary(rt);
            if (tex != null) Destroy(tex);
        }
    }

    public bool Remove(string shotId)
    {
        int idx = index.shots.FindIndex(s => s.id == shotId);
        if (idx < 0) return false;
        var sh = index.shots[idx];
        index.shots.RemoveAt(idx);
        try { if (File.Exists(sh.filePath)) File.Delete(sh.filePath); } catch { }
        SaveIndex();
        return true;
    }

    public int ApplyToWallAlbum()
    {
        if (PhotoAlbumData.Instance == null) return 0;
        return PhotoAlbumData.Instance.ApplySnapshotsToBlankFrames(index.shots);
    }
}
