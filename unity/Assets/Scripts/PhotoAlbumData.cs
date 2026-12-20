using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Networking;

// 1:1 移植 web/js/photo_album_data.js（完整保留全部 188 张回忆与 157 条留言覆盖含留白 "" + 16 纹理 LRU 缓存）
public class PhotoAlbumData : MonoBehaviour
{
    public static PhotoAlbumData Instance { get; private set; }

    public const int PerPage = 10;
    public const int BlankTotalPhotos = 30;
    public const int SnapPadSlots = 2;

    [Serializable]
    public class MemoryEntry
    {
        public int index;
        public string roomId;
        public string file;
        public string title;
        public string date;
        public string note;
    }

    [Serializable]
    public class RoomStart
    {
        public string roomId;
        public int startIndex;
        public int count;
    }

    [Serializable]
    public class MemoriesManifest
    {
        public int version;
        public int perPage;
        public int totalCount;
        public string defaultWallNoteText;
        public string defaultWallNoteAuthor;
        public RoomStart[] roomStarts;
        public MemoryEntry[] entries;
    }

    [Serializable]
    public class UserPhotoSlot
    {
        public int index;
        public string filePath; // 位于 persistentDataPath
        public string title;
        public string date;
        public string note;
        public bool blank = true;
    }

    [Serializable]
    class UserAlbumSave
    {
        public string wallNoteText = "写下属于猫咖的新故事吧～";
        public string wallNoteAuthor = "我";
        public List<UserPhotoSlot> slots = new List<UserPhotoSlot>();
    }

    public struct PhotoView
    {
        public int globalIndex;
        public string title;
        public string date;
        public string note;
        public string streamRelFile; // StreamingAssets/Memories/<rel>
        public string localFilePath; // persistentDataPath PNG
        public bool isBlank;
        public bool isMemory;
        public bool isSnapshot;
    }

    public MemoriesManifest Manifest { get; private set; }
    UserAlbumSave userAlbum = new UserAlbumSave();

    // LRU 纹理缓存（上限默认 16，避免 Android 显存暴涨）
    readonly LinkedList<string> lruKeys = new LinkedList<string>();
    readonly Dictionary<string, Texture2D> texCache = new Dictionary<string, Texture2D>();
    readonly HashSet<string> loadingKeys = new HashSet<string>();

    public bool IsMemoryMode => FarewellFlow.Instance == null || !FarewellFlow.Instance.IsDone;
    public int CachedTextureCount => texCache.Count;

    string UserAlbumPath => Path.Combine(Application.persistentDataPath, "user_album_v1.json");

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        LoadManifest();
        LoadUserAlbum();
    }

    void LoadManifest()
    {
        var ta = Resources.Load<TextAsset>("Data/memories_manifest");
        if (ta != null && !string.IsNullOrEmpty(ta.text))
        {
            Manifest = JsonUtility.FromJson<MemoriesManifest>(ta.text);
        }
        if (Manifest == null)
        {
            Manifest = new MemoriesManifest
            {
                perPage = 10, totalCount = 0,
                defaultWallNoteText = "这里的每一张，都是这间屋子里发生过的日常。",
                defaultWallNoteAuthor = "",
                roomStarts = Array.Empty<RoomStart>(),
                entries = Array.Empty<MemoryEntry>()
            };
        }
    }

    void LoadUserAlbum()
    {
        userAlbum = new UserAlbumSave();
        try
        {
            if (File.Exists(UserAlbumPath))
            {
                var loaded = JsonUtility.FromJson<UserAlbumSave>(File.ReadAllText(UserAlbumPath));
                if (loaded != null) userAlbum = loaded;
            }
        }
        catch { }

        if (userAlbum.slots == null) userAlbum.slots = new List<UserPhotoSlot>();
        while (userAlbum.slots.Count < BlankTotalPhotos)
        {
            int idx = userAlbum.slots.Count;
            userAlbum.slots.Add(new UserPhotoSlot
            {
                index = idx,
                title = "空白相框 #" + (idx + 1).ToString("D2"),
                date = "",
                note = "",
                blank = true
            });
        }
    }

    public void SaveUserAlbum()
    {
        try { File.WriteAllText(UserAlbumPath, JsonUtility.ToJson(userAlbum, true)); }
        catch { }
    }

    public void ClearUserAlbum()
    {
        userAlbum = new UserAlbumSave();
        for (int i = 0; i < BlankTotalPhotos; i++)
        {
            userAlbum.slots.Add(new UserPhotoSlot
            {
                index = i,
                title = "空白相框 #" + (i + 1).ToString("D2"),
                date = "",
                note = "",
                blank = true
            });
        }
        SaveUserAlbum();
        ClearTextureCache();
    }

    static readonly string[] PhotoWallRoomOrder =
    {
        "xmas_duplex", "christmas", "bruno", "at", "sakura",
        "sooah", "ivan", "apt_living", "gpt6", "anuj"
    };

    // v12.1: 整本相册统一为全局列表，房间 k (1-based) 起始页数组索引 = (k - 1) * 2
    // 房间1 -> 0(第1页), 房间2 -> 2(第3页), 房间3 -> 4(第5页)... 且可自由往回翻页！
    public int GetRoomStartPage(string roomId)
    {
        if (!IsMemoryMode || string.IsNullOrEmpty(roomId)) return 0;
        int idx = Array.IndexOf(PhotoWallRoomOrder, roomId);
        if (idx <= 0) return 0;
        int totalPages = Mathf.Max(1, Mathf.CeilToInt(GetAlbumTotal() / (float)PerPage));
        return Mathf.Clamp(idx * 2, 0, totalPages - 1);
    }

    public int GetRoomStartIndex(string roomId)
    {
        if (!IsMemoryMode || Manifest == null || Manifest.roomStarts == null) return 0;
        for (int i = 0; i < Manifest.roomStarts.Length; i++)
            if (Manifest.roomStarts[i].roomId == roomId) return Manifest.roomStarts[i].startIndex;
        return 0;
    }

    public int GetAlbumTotal()
    {
        int snaps = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.Count : 0;
        if (!IsMemoryMode) return BlankTotalPhotos + snaps;
        int memCount = Manifest != null && Manifest.entries != null ? Manifest.entries.Length : 0;
        // 对外分支：相册为空时不再保留第 19 页的留白格
        int pad = memCount > 0 ? SnapPadSlots : 0;
        return memCount + pad + snaps;
    }

    public int GetPageCount() => Mathf.Max(1, Mathf.CeilToInt(GetAlbumTotal() / (float)PerPage));

    public PhotoView GetPhoto(int globalIdx)
    {
        int snaps = SnapshotAlbum.Instance != null ? SnapshotAlbum.Instance.Count : 0;
        if (!IsMemoryMode)
        {
            if (globalIdx >= 0 && globalIdx < userAlbum.slots.Count)
            {
                var s = userAlbum.slots[globalIdx];
                return new PhotoView
                {
                    globalIndex = globalIdx, title = s.title, date = s.date, note = s.note,
                    localFilePath = s.filePath, isBlank = s.blank, isMemory = false
                };
            }
            int sIdx = globalIdx - BlankTotalPhotos;
            if (SnapshotAlbum.Instance != null && sIdx >= 0 && sIdx < snaps)
            {
                var sh = SnapshotAlbum.Instance.GetOldestFirst(sIdx);
                return new PhotoView
                {
                    globalIndex = globalIdx, title = sh.title, date = sh.date, note = sh.note,
                    localFilePath = sh.filePath, isBlank = false, isSnapshot = true
                };
            }
            return new PhotoView { globalIndex = globalIdx, title = "空白相框", isBlank = true };
        }

        int memLen = Manifest != null && Manifest.entries != null ? Manifest.entries.Length : 0;
        int padSlots = memLen > 0 ? SnapPadSlots : 0;
        if (globalIdx >= 0 && globalIdx < memLen)
        {
            var e = Manifest.entries[globalIdx];
            return new PhotoView
            {
                globalIndex = globalIdx,
                title = string.IsNullOrEmpty(e.title) ? ("回忆 #" + (globalIdx + 1).ToString("D2")) : e.title,
                date = e.date ?? "",
                note = e.note ?? "", // 严格保留 "" 留白
                streamRelFile = e.file,
                isBlank = false,
                isMemory = true
            };
        }
        if (globalIdx < memLen + padSlots)
        {
            return new PhotoView
            {
                globalIndex = globalIdx, title = "这一页的留白",
                note = "这一页留了一点空白，把回忆慢慢放进来。",
                isBlank = true, isMemory = true
            };
        }
        int snapI = globalIdx - memLen - padSlots;
        if (SnapshotAlbum.Instance != null && snapI >= 0 && snapI < snaps)
        {
            var sh = SnapshotAlbum.Instance.GetOldestFirst(snapI);
            return new PhotoView
            {
                globalIndex = globalIdx, title = sh.title, date = sh.date, note = sh.note,
                localFilePath = sh.filePath, isBlank = false, isSnapshot = true
            };
        }
        return new PhotoView { globalIndex = globalIdx, title = "留白", isBlank = true };
    }

    public bool UpdateUserSlotNote(int slotIdx, string note)
    {
        if (IsMemoryMode || slotIdx < 0 || slotIdx >= userAlbum.slots.Count) return false;
        userAlbum.slots[slotIdx].note = note ?? "";
        SaveUserAlbum();
        return true;
    }

    public int ApplySnapshotsToBlankFrames(List<SnapshotAlbum.ShotMeta> shots)
    {
        if (IsMemoryMode || shots == null || shots.Count == 0) return 0;
        int added = 0;
        int sIdx = 0;
        for (int i = 0; i < userAlbum.slots.Count && sIdx < shots.Count; i++)
        {
            if (userAlbum.slots[i].blank)
            {
                var sh = shots[sIdx++];
                userAlbum.slots[i].blank = false;
                userAlbum.slots[i].filePath = sh.filePath;
                userAlbum.slots[i].title = sh.title;
                userAlbum.slots[i].date = sh.date;
                userAlbum.slots[i].note = sh.note ?? "";
                added++;
            }
        }
        if (added > 0) SaveUserAlbum();
        return added;
    }

    public string GetWallNoteText() => IsMemoryMode ? (Manifest?.defaultWallNoteText ?? "") : userAlbum.wallNoteText;
    public string GetWallNoteAuthor() => IsMemoryMode ? (Manifest?.defaultWallNoteAuthor ?? "") : userAlbum.wallNoteAuthor;

    public void SetWallNote(string text, string author)
    {
        if (IsMemoryMode) return;
        userAlbum.wallNoteText = text ?? "";
        userAlbum.wallNoteAuthor = string.IsNullOrEmpty(author) ? "我" : author;
        SaveUserAlbum();
    }

    // ---------- 异步按需加载纹理 + 16 纹理 LRU 淘汰 ----------
    public Texture2D GetCachedTexture(PhotoView pv)
    {
        string key = KeyOf(pv);
        if (string.IsNullOrEmpty(key)) return null;
        if (texCache.TryGetValue(key, out Texture2D tex) && tex != null)
        {
            lruKeys.Remove(key);
            lruKeys.AddLast(key);
            return tex;
        }
        return null;
    }

    public void RequestTexture(PhotoView pv, Action<Texture2D> onReady)
    {
        string key = KeyOf(pv);
        if (string.IsNullOrEmpty(key)) { onReady?.Invoke(null); return; }
        var cached = GetCachedTexture(pv);
        if (cached != null) { onReady?.Invoke(cached); return; }
        if (loadingKeys.Contains(key)) return;
        StartCoroutine(LoadTexRoutine(pv, key, onReady));
    }

    static string KeyOf(PhotoView pv)
    {
        if (!string.IsNullOrEmpty(pv.localFilePath)) return "L:" + pv.localFilePath;
        if (!string.IsNullOrEmpty(pv.streamRelFile)) return "S:" + pv.streamRelFile;
        return null;
    }

    IEnumerator LoadTexRoutine(PhotoView pv, string key, Action<Texture2D> onReady)
    {
        loadingKeys.Add(key);
        Texture2D result = null;
        try
        {
            if (!string.IsNullOrEmpty(pv.localFilePath) && File.Exists(pv.localFilePath))
            {
                byte[] bytes = File.ReadAllBytes(pv.localFilePath);
                var t = new Texture2D(2, 2, TextureFormat.RGBA32, false);
                if (t.LoadImage(bytes, false)) result = t;
                else Destroy(t);
            }
            else if (!string.IsNullOrEmpty(pv.streamRelFile))
            {
                string full = Path.Combine(Application.streamingAssetsPath, "Memories", pv.streamRelFile);
                if (full.Contains("://") || full.Contains("jar:"))
                {
                    using (var req = UnityWebRequestTexture.GetTexture(full))
                    {
                        yield return req.SendWebRequest();
                        if (req.result == UnityWebRequest.Result.Success)
                        {
                            result = DownloadHandlerTexture.GetContent(req);
                        }
                    }
                }
                else if (File.Exists(full))
                {
                    byte[] bytes = File.ReadAllBytes(full);
                    var t = new Texture2D(2, 2, TextureFormat.RGBA32, false);
                    if (t.LoadImage(bytes, false)) result = t;
                    else Destroy(t);
                }
            }
        }
        finally
        {
            loadingKeys.Remove(key);
        }

        if (result != null)
        {
            result.wrapMode = TextureWrapMode.Clamp;
            PutLru(key, result);
        }
        onReady?.Invoke(result);
    }

    void PutLru(string key, Texture2D tex)
    {
        int cap = QualityManager.Instance != null ? QualityManager.Instance.PhotoLruCapacity : 16;
        if (texCache.ContainsKey(key))
        {
            lruKeys.Remove(key);
        }
        else
        {
            while (lruKeys.Count >= cap)
            {
                string oldest = lruKeys.First.Value;
                lruKeys.RemoveFirst();
                if (texCache.TryGetValue(oldest, out Texture2D oldTex))
                {
                    texCache.Remove(oldest);
                    if (oldTex != null) Destroy(oldTex);
                }
            }
        }
        texCache[key] = tex;
        lruKeys.AddLast(key);
    }

    public void ClearTextureCache()
    {
        foreach (var kv in texCache)
        {
            if (kv.Value != null)
            {
                if (Application.isPlaying) Destroy(kv.Value);
                else DestroyImmediate(kv.Value);
            }
        }
        texCache.Clear();
        lruKeys.Clear();
    }

    void OnDestroy() => ClearTextureCache();
}
