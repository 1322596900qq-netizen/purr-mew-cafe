using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 Web 版 CatAudio（预加载真实猫叫 WAV + AudioSource 池 + 并发限流策略）
// 规则：
// - coco 独占 coco1.wav；其余三只猫轮播 meow1..4.wav
// - 同猫正在发声时丢弃新请求；全局猫叫并发上限 2，合成 SFX 并发上限 4
// - 零 GC 播放（全部 AudioSource 与合成 AudioClip 启动时预分配）
public class CatAudioManager : MonoBehaviour
{
    public static CatAudioManager Instance { get; private set; }

    const int MaxMeowConcurrent = 2;
    const int MaxSfxConcurrent = 4;

    AudioSource[] meowPool;
    string[] meowOwner;
    float[] meowEndTime;
    AudioSource[] sfxPool;

    AudioClip cocoMeowClip;
    AudioClip[] commonMeowClips;
    int commonMeowIdx;

    // 预生成合成音效 Clip（复用 CatAudioSynth，零运行时 GC）
    AudioClip purrClip;
    AudioClip munchClip;
    AudioClip scratchClip;
    AudioClip burpClip;

    float volume = 0.8f;
    bool muted;

    public int MeowCalls { get; private set; }
    public int MeowPlayed { get; private set; }
    public int MeowDropped { get; private set; }

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        InitPools();
        LoadClips();
    }

    void InitPools()
    {
        meowPool = new AudioSource[MaxMeowConcurrent];
        meowOwner = new string[MaxMeowConcurrent];
        meowEndTime = new float[MaxMeowConcurrent];
        for (int i = 0; i < MaxMeowConcurrent; i++)
        {
            var go = new GameObject("MeowSource_" + i);
            go.transform.SetParent(transform, false);
            var src = go.AddComponent<AudioSource>();
            src.playOnAwake = false;
            src.spatialBlend = 0f;
            meowPool[i] = src;
        }

        sfxPool = new AudioSource[MaxSfxConcurrent];
        for (int i = 0; i < MaxSfxConcurrent; i++)
        {
            var go = new GameObject("SfxSource_" + i);
            go.transform.SetParent(transform, false);
            var src = go.AddComponent<AudioSource>();
            src.playOnAwake = false;
            src.spatialBlend = 0f;
            sfxPool[i] = src;
        }
    }

    void LoadClips()
    {
        cocoMeowClip = Resources.Load<AudioClip>("Audio/Meows/coco1");
        var list = new List<AudioClip>(4);
        for (int i = 1; i <= 4; i++)
        {
            var clip = Resources.Load<AudioClip>("Audio/Meows/meow" + i);
            if (clip != null) list.Add(clip);
        }
        commonMeowClips = list.ToArray();

        purrClip = CatAudioSynth.GetPurr();
        munchClip = CatAudioSynth.GetMunch();
        scratchClip = CatAudioSynth.GetScratch();
        burpClip = CatAudioSynth.GetBurp();
    }

    public void SetVolume(float v)
    {
        volume = Mathf.Clamp01(v);
        if (meowPool != null)
        {
            for (int i = 0; i < meowPool.Length; i++)
                if (meowPool[i] != null) meowPool[i].volume = muted ? 0f : volume;
        }
        if (sfxPool != null)
        {
            for (int i = 0; i < sfxPool.Length; i++)
                if (sfxPool[i] != null) sfxPool[i].volume = muted ? 0f : volume * 0.72f;
        }
    }

    public void SetMuted(bool on)
    {
        muted = on;
        if (muted) StopAll();
        SetVolume(volume);
    }

    public void StopAll()
    {
        if (meowPool != null)
        {
            for (int i = 0; i < meowPool.Length; i++)
            {
                if (meowPool[i] != null) meowPool[i].Stop();
                meowOwner[i] = null;
                meowEndTime[i] = 0f;
            }
        }
        if (sfxPool != null)
        {
            for (int i = 0; i < sfxPool.Length; i++)
                if (sfxPool[i] != null) sfxPool[i].Stop();
        }
    }

    public bool PlayMeow(string catKey)
    {
        MeowCalls++;
        if (muted || volume <= 0.001f) { MeowDropped++; return false; }
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsCatsPaused) { MeowDropped++; return false; }

        string key = string.IsNullOrEmpty(catKey) ? "cat01" : catKey;
        float now = Time.unscaledTime;

        // 1) 同猫防重入 + 寻找空闲槽位
        int freeSlot = -1;
        for (int i = 0; i < meowPool.Length; i++)
        {
            bool busy = meowPool[i].isPlaying || now < meowEndTime[i];
            if (busy && meowOwner[i] == key)
            {
                MeowDropped++;
                return false;
            }
            if (!busy && freeSlot < 0) freeSlot = i;
        }
        if (freeSlot < 0)
        {
            MeowDropped++;
            return false;
        }

        AudioClip clip = null;
        if (key == "coco")
        {
            clip = cocoMeowClip;
        }
        else if (commonMeowClips != null && commonMeowClips.Length > 0)
        {
            clip = commonMeowClips[commonMeowIdx % commonMeowClips.Length];
            commonMeowIdx = (commonMeowIdx + 1) % commonMeowClips.Length;
        }
        if (clip == null) clip = CatAudioSynth.GetMeow();

        var src = meowPool[freeSlot];
        src.clip = clip;
        src.pitch = key == "mashu" ? 1.08f : (key == "coco" ? 0.96f : 1.0f);
        src.volume = volume;
        src.Play();
        meowOwner[freeSlot] = key;
        meowEndTime[freeSlot] = now + Mathf.Min(clip.length + 0.1f, 3.0f);
        MeowPlayed++;
        return true;
    }

    public void PlaySfx(string kind)
    {
        if (muted || volume <= 0.001f) return;
        if (FarewellFlow.Instance != null && FarewellFlow.Instance.IsCatsPaused) return;

        AudioClip clip = null;
        float pitch = 1f;
        switch (kind)
        {
            case "purr": clip = purrClip; pitch = 1.0f; break;
            case "munch": clip = munchClip; pitch = Random.Range(0.92f, 1.1f); break;
            case "scratch": clip = scratchClip; pitch = Random.Range(0.9f, 1.12f); break;
            case "burp": clip = burpClip; pitch = 0.78f; break;
            default: clip = munchClip; break;
        }
        if (clip == null) return;

        for (int i = 0; i < sfxPool.Length; i++)
        {
            if (!sfxPool[i].isPlaying)
            {
                sfxPool[i].clip = clip;
                sfxPool[i].pitch = pitch;
                sfxPool[i].volume = volume * 0.72f;
                sfxPool[i].Play();
                return;
            }
        }
    }
}
