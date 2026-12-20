using System;
using UnityEngine;

// 1:1 移植 web/js/music_manager.js
// 三独立歌单（猫咖日常 / 圣诞小屋专属 / 分手告别与回忆相册）
// 支持 2s 淡入淡出、1.5s 曲间留白、3s 等功率交叉淡化、4.5s 回标题渐弱、三路音量持久化
public class MusicManager : MonoBehaviour
{
    public static MusicManager Instance { get; private set; }

    public enum PlaylistMode { Boot, Cafe, Christmas, Album, Farewell, Title }

    [Serializable]
    public struct TrackInfo
    {
        public string resourceName;
        public string title;
    }

    static readonly TrackInfo[] CafeTracks =
    {
        new TrackInfo { resourceName = "Audio/Bgm/cat_cafe", title = "猫咖音乐" },
        new TrackInfo { resourceName = "Audio/Bgm/sunlight_windowsill", title = "Sunlight on the Windowsill" },
        new TrackInfo { resourceName = "Audio/Bgm/yidiandian", title = "一点点" },
        new TrackInfo { resourceName = "Audio/Bgm/cat_dance", title = "猫的舞步" }
    };

    static readonly TrackInfo[] ChristmasTracks =
    {
        new TrackInfo { resourceName = "Audio/Bgm/all_i_want_for_christmas", title = "All I Want for Christmas Is You" },
        new TrackInfo { resourceName = "Audio/Bgm/first_snow", title = "初雪" },
        new TrackInfo { resourceName = "Audio/Bgm/last_christmas", title = "Last Christmas" }
    };

    static readonly TrackInfo[] FarewellTracks =
    {
        new TrackInfo { resourceName = "Audio/Bgm/the_fact_you_left", title = "你离开的事实" },
        new TrackInfo { resourceName = "Audio/Bgm/however_far", title = "多远都要在一起" }
    };

    const string PrefMaster = "purr_vol_master";
    const string PrefMusic = "purr_vol_music";
    const string PrefCat = "purr_vol_cat";

    class Deck
    {
        public AudioSource source;
        public TrackInfo[] tracks;
        public int index;
        public float level;
        public float targetLevel;
        public float fadeSpeed;
        public float gapTimer;
        public bool active;
        public bool userPaused;
        public string currentTitle = "";
    }

    Deck cafeDeck;
    Deck xmasDeck;
    Deck farewellDeck;

    public PlaylistMode Mode { get; private set; } = PlaylistMode.Boot;
    public int MasterVol { get; private set; } = 80;
    public int MusicVol { get; private set; } = 80;
    public int CatVol { get; private set; } = 80;
    public bool IsUserPaused => ActiveDeck != null && ActiveDeck.userPaused;
    public string CurrentTrackTitle => ActiveDeck != null && !string.IsNullOrEmpty(ActiveDeck.currentTitle) ? ActiveDeck.currentTitle : "猫咖音乐";
    public bool IsActuallyPlaying => ActiveDeck != null && ActiveDeck.source != null && ActiveDeck.source.isPlaying;
    public float CurrentOutputVolume => ActiveDeck != null && ActiveDeck.source != null ? ActiveDeck.source.volume : 0f;
    public int CurrentTrackIndex => ActiveDeck != null ? (ActiveDeck.index + 1) : 1;
    public int TrackCount => ActiveDeck != null && ActiveDeck.tracks != null ? ActiveDeck.tracks.Length : 1;
    public bool IsLocked => Mode == PlaylistMode.Farewell;
    public string PlaylistLabel
    {
        get
        {
            if (Mode == PlaylistMode.Christmas) return "圣诞歌单";
            if (Mode == PlaylistMode.Album) return "回忆歌单";
            if (Mode == PlaylistMode.Farewell) return "告别歌单";
            return "猫咖歌单";
        }
    }
    public float TrackProgress01
    {
        get
        {
            var d = ActiveDeck;
            if (d == null || d.source == null || d.source.clip == null || d.source.clip.length <= 0.01f) return 0f;
            return Mathf.Clamp01(d.source.time / d.source.clip.length);
        }
    }

    string currentRoomId = "xmas_duplex";
    bool isChristmasRoom = true;

    Deck ActiveDeck
    {
        get
        {
            if (Mode == PlaylistMode.Album || Mode == PlaylistMode.Farewell) return farewellDeck;
            if (Mode == PlaylistMode.Christmas) return xmasDeck;
            if (Mode == PlaylistMode.Cafe) return cafeDeck;
            return null;
        }
    }

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;

        MasterVol = Mathf.Clamp(PlayerPrefs.GetInt(PrefMaster, 80), 0, 100);
        MusicVol = Mathf.Clamp(PlayerPrefs.GetInt(PrefMusic, 80), 0, 100);
        CatVol = Mathf.Clamp(PlayerPrefs.GetInt(PrefCat, 80), 0, 100);

        cafeDeck = CreateDeck("Deck_Cafe", CafeTracks);
        xmasDeck = CreateDeck("Deck_Xmas", ChristmasTracks);
        farewellDeck = CreateDeck("Deck_Farewell", FarewellTracks);
        ApplyVolumes();
    }

    Deck CreateDeck(string name, TrackInfo[] tracks)
    {
        var go = new GameObject(name);
        go.transform.SetParent(transform, false);
        var src = go.AddComponent<AudioSource>();
        src.playOnAwake = false;
        src.loop = false;
        src.spatialBlend = 0f;
        return new Deck { source = src, tracks = tracks, index = 0, fadeSpeed = 0.5f };
    }

    float MusicBusGain => (MasterVol / 100f) * (MusicVol / 100f);
    float CatBusGain => (MasterVol / 100f) * (CatVol / 100f);

    public void SetVolumes(int master, int music, int cat)
    {
        MasterVol = Mathf.Clamp(master, 0, 100);
        MusicVol = Mathf.Clamp(music, 0, 100);
        CatVol = Mathf.Clamp(cat, 0, 100);
        PlayerPrefs.SetInt(PrefMaster, MasterVol);
        PlayerPrefs.SetInt(PrefMusic, MusicVol);
        PlayerPrefs.SetInt(PrefCat, CatVol);
        PlayerPrefs.Save();
        ApplyVolumes();
    }

    void ApplyVolumes()
    {
        float g = MusicBusGain;
        if (cafeDeck != null) cafeDeck.source.volume = cafeDeck.level * g;
        if (xmasDeck != null) xmasDeck.source.volume = xmasDeck.level * g;
        if (farewellDeck != null) farewellDeck.source.volume = farewellDeck.level * g;
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.SetVolume(CatBusGain);
    }

    public void StartForCurrentRoom()
    {
        if (Mode == PlaylistMode.Boot || Mode == PlaylistMode.Title || Mode == PlaylistMode.Farewell)
            Mode = isChristmasRoom ? PlaylistMode.Christmas : PlaylistMode.Cafe;
        SetRoom(currentRoomId, true);
    }

    // 分手完成回到标题后再次进入房间，或从主页返回房间：确保日常/圣诞歌单自动恢复播放
    public void FinishFarewellEnter()
    {
        if (farewellDeck != null)
        {
            farewellDeck.active = false;
            farewellDeck.level = 0f;
            farewellDeck.targetLevel = 0f;
            if (farewellDeck.source != null)
            {
                farewellDeck.source.volume = 0f;
                farewellDeck.source.Stop();
            }
        }
        if (cafeDeck != null) cafeDeck.userPaused = false;
        if (xmasDeck != null) xmasDeck.userPaused = false;
        if (CatAudioManager.Instance != null) CatAudioManager.Instance.SetVolume(CatBusGain);

        Mode = isChristmasRoom ? PlaylistMode.Christmas : PlaylistMode.Cafe;
        if (isChristmasRoom)
        {
            FadeDeck(cafeDeck, 0f, 1.2f);
            EnsurePlaying(xmasDeck, 2.0f);
        }
        else
        {
            FadeDeck(xmasDeck, 0f, 1.2f);
            EnsurePlaying(cafeDeck, 2.0f);
        }
    }

    public void SetRoom(string roomId, bool startNow = true)
    {
        currentRoomId = string.IsNullOrEmpty(roomId) ? "xmas_duplex" : roomId;
        isChristmasRoom = (currentRoomId == "xmas_duplex" || currentRoomId == "christmas");
        if (!startNow || Mode == PlaylistMode.Farewell || Mode == PlaylistMode.Album) return;
        if (Mode == PlaylistMode.Boot || Mode == PlaylistMode.Title)
            Mode = isChristmasRoom ? PlaylistMode.Christmas : PlaylistMode.Cafe;

        if (isChristmasRoom)
        {
            Mode = PlaylistMode.Christmas;
            FadeDeck(cafeDeck, 0f, 1.5f);
            FadeDeck(farewellDeck, 0f, 1.5f);
            EnsurePlaying(xmasDeck, 2.0f);
        }
        else
        {
            Mode = PlaylistMode.Cafe;
            FadeDeck(xmasDeck, 0f, 1.5f);
            FadeDeck(farewellDeck, 0f, 1.5f);
            EnsurePlaying(cafeDeck, 2.0f);
        }
    }

    public void EnterAlbum()
    {
        if (Mode == PlaylistMode.Farewell) return;
        // 分手完成后进入空白相册保持当前房间歌单继续播放（1:1 Web music_manager.js:588）
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsDone) return;
        Mode = PlaylistMode.Album;
        FadeDeck(cafeDeck, 0f, 3.0f);
        FadeDeck(xmasDeck, 0f, 3.0f);
        EnsurePlaying(farewellDeck, 3.0f);
    }

    public void ExitAlbum()
    {
        if (Mode != PlaylistMode.Album) return;
        FadeDeck(farewellDeck, 0f, 3.0f);
        Mode = isChristmasRoom ? PlaylistMode.Christmas : PlaylistMode.Cafe;
        EnsurePlaying(isChristmasRoom ? xmasDeck : cafeDeck, 3.0f);
    }

    public void EnterFarewell()
    {
        Mode = PlaylistMode.Farewell;
        FadeDeck(cafeDeck, 0f, 2.5f);
        FadeDeck(xmasDeck, 0f, 2.5f);
        EnsurePlaying(farewellDeck, 2.5f);
    }

    public void CancelFarewell()
    {
        FadeDeck(farewellDeck, 0f, 2.5f);
        Mode = isChristmasRoom ? PlaylistMode.Christmas : PlaylistMode.Cafe;
        EnsurePlaying(isChristmasRoom ? xmasDeck : cafeDeck, 2.5f);
    }

    public void FadeOutToTitle()
    {
        Mode = PlaylistMode.Title;
        FadeDeck(cafeDeck, 0f, 4.5f);
        FadeDeck(xmasDeck, 0f, 4.5f);
        FadeDeck(farewellDeck, 0f, 4.5f);
    }

    public void TogglePlayPause()
    {
        var d = ActiveDeck;
        if (d == null) return;
        d.userPaused = !d.userPaused;
        if (d.userPaused)
        {
            FadeDeck(d, 0f, 0.6f);
        }
        else
        {
            d.active = true;
            if (d.source.clip == null) PlayTrack(d, d.index, 0.8f);
            else if (d.source.time >= d.source.clip.length - 0.05f) PlayTrack(d, d.index + 1, 0.8f);
            else
            {
                if (!d.source.isPlaying) d.source.UnPause();
                FadeDeck(d, 1f, 0.8f);
            }
        }
    }

    public void NextTrack()
    {
        var d = ActiveDeck;
        if (d == null || d.tracks == null || d.tracks.Length == 0) return;
        d.userPaused = false;
        d.index = (d.index + 1) % d.tracks.Length;
        PlayTrack(d, d.index, 1.5f);
    }

    void EnsurePlaying(Deck d, float fadeSec)
    {
        if (d == null) return;
        d.active = true;
        if (d.userPaused) return;
        if (d.source.clip == null)
        {
            PlayTrack(d, d.index, fadeSec);
        }
        else if (d.source.time >= d.source.clip.length - 0.05f)
        {
            // 上一首已经播完（AudioSource 处于停止而非暂停），UnPause 无效，直接接下一首
            PlayTrack(d, d.index + 1, fadeSec);
        }
        else
        {
            if (!d.source.isPlaying) d.source.UnPause();
            FadeDeck(d, 1f, fadeSec);
        }
    }

    void PlayTrack(Deck d, int idx, float fadeSec)
    {
        if (d == null || d.tracks == null || d.tracks.Length == 0) return;
        d.index = ((idx % d.tracks.Length) + d.tracks.Length) % d.tracks.Length;
        var info = d.tracks[d.index];
        var clip = Resources.Load<AudioClip>(info.resourceName);
        if (clip == null)
        {
            // 找不到则跳下一首
            for (int tries = 1; tries < d.tracks.Length; tries++)
            {
                int alt = (d.index + tries) % d.tracks.Length;
                clip = Resources.Load<AudioClip>(d.tracks[alt].resourceName);
                if (clip != null) { d.index = alt; info = d.tracks[alt]; break; }
            }
        }
        if (clip == null) return;
        d.source.clip = clip;
        d.currentTitle = info.title;
        d.level = 0f;
        d.source.volume = 0f;
        d.source.Play();
        d.active = true;
        d.gapTimer = 0f;
        FadeDeck(d, 1f, fadeSec);
    }

    void FadeDeck(Deck d, float target, float durationSec)
    {
        if (d == null) return;
        d.targetLevel = Mathf.Clamp01(target);
        d.fadeSpeed = durationSec > 0.01f ? (1f / durationSec) : 100f;
        if (target <= 0.001f) d.active = false;
    }

    void Update()
    {
        float dt = Time.unscaledDeltaTime;
        UpdateDeck(cafeDeck, dt);
        UpdateDeck(xmasDeck, dt);
        UpdateDeck(farewellDeck, dt);
    }

    void UpdateDeck(Deck d, float dt)
    {
        if (d == null) return;
        if (Mathf.Abs(d.level - d.targetLevel) > 0.0005f)
        {
            d.level = Mathf.MoveTowards(d.level, d.targetLevel, d.fadeSpeed * dt);
            d.source.volume = d.level * MusicBusGain;
            if (d.level <= 0.001f && d.targetLevel <= 0.001f && d.source.isPlaying)
            {
                d.source.Pause();
            }
        }
        else
        {
            d.source.volume = d.level * MusicBusGain;
        }

        // 自然曲终衔接（尾声 2s 自动淡出，结束后 1.5s 静默再播下一首）
        if (d.active && !d.userPaused && d.source.clip != null)
        {
            if (d.source.isPlaying)
            {
                float rem = d.source.clip.length - d.source.time;
                if (rem <= 2.0f && d.targetLevel > 0.5f)
                {
                    d.targetLevel = 0f;
                    d.fadeSpeed = 0.5f;
                }
            }
            else if (d.gapTimer <= 0f)
            {
                d.gapTimer = 1.5f;
            }
            else
            {
                d.gapTimer -= dt;
                if (d.gapTimer <= 0f)
                {
                    PlayTrack(d, d.index + 1, 2.0f);
                }
            }
        }
    }
}
