using System;
using UnityEngine;
using UnityEngine.Profiling;

// 三档画质管理与运行时性能基线采样（1:1 对应 Web 版 low/medium/high 与 perf_monitor）
public class QualityManager : MonoBehaviour
{
    public enum Tier { Low = 0, Medium = 1, High = 2 }

    const string PrefKey = "purr_mew_quality_tier_v1";

    public static QualityManager Instance { get; private set; }
    public Tier CurrentTier { get; private set; } = Tier.Medium;

    public float FurLodRatio => CurrentTier == Tier.Low ? 0.42f : (CurrentTier == Tier.Medium ? 0.72f : 1.0f);
    public int MaxCachedRooms => CurrentTier == Tier.High && !Application.isMobilePlatform ? 2 : 1;
    public int PhotoLruCapacity => CurrentTier == Tier.Low ? 10 : 16;

    // 实时帧率与内存采样（零 GC 环形缓冲）
    readonly float[] frameRing = new float[120];
    int ringIdx;
    int ringCount;
    public float AvgFps { get; private set; } = 60f;
    public float P95FrameMs { get; private set; } = 16.6f;
    public float ManagedMemMB => GC.GetTotalMemory(false) / (1024f * 1024f);
    public float TotalAllocatedMB => Profiler.GetTotalAllocatedMemoryLong() / (1024f * 1024f);

    public event Action<Tier> OnTierChanged;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        Tier defTier = Application.isMobilePlatform ? Tier.Medium : Tier.High;
        int saved = PlayerPrefs.GetInt(PrefKey, (int)defTier);
        ApplyTier((Tier)Mathf.Clamp(saved, 0, 2), false);
    }

    void Update()
    {
        float ms = Time.unscaledDeltaTime * 1000f;
        if (ms > 0.1f && ms < 1000f)
        {
            frameRing[ringIdx] = ms;
            ringIdx = (ringIdx + 1) % frameRing.Length;
            if (ringCount < frameRing.Length) ringCount++;
        }
        if (Time.frameCount % 30 == 0 && ringCount > 5)
        {
            ComputeStats();
        }
    }

    readonly float[] sortScratch = new float[120];
    void ComputeStats()
    {
        float sum = 0f;
        for (int i = 0; i < ringCount; i++)
        {
            float v = frameRing[i];
            sortScratch[i] = v;
            sum += v;
        }
        Array.Sort(sortScratch, 0, ringCount);
        float avgMs = sum / ringCount;
        AvgFps = avgMs > 0.01f ? (1000f / avgMs) : 60f;
        int p95Idx = Mathf.Clamp(Mathf.FloorToInt(ringCount * 0.95f), 0, ringCount - 1);
        P95FrameMs = sortScratch[p95Idx];
    }

    public void ApplyTier(Tier tier, bool persist = true)
    {
        CurrentTier = tier;
        Application.targetFrameRate = 60;
        QualitySettings.vSyncCount = 0;

        switch (tier)
        {
            case Tier.Low:
                QualitySettings.shadows = ShadowQuality.Disable;
                QualitySettings.shadowDistance = 0f;
                QualitySettings.antiAliasing = 0;
                QualitySettings.pixelLightCount = 1;
                QualitySettings.globalTextureMipmapLimit = 1;
                ScalableBufferManager.ResizeBuffers(0.82f, 0.82f);
                break;
            case Tier.Medium:
                QualitySettings.shadows = ShadowQuality.HardOnly;
                QualitySettings.shadowResolution = ShadowResolution.Low;
                QualitySettings.shadowDistance = 26f;
                QualitySettings.antiAliasing = 2;
                QualitySettings.pixelLightCount = 2;
                QualitySettings.globalTextureMipmapLimit = 0;
                ScalableBufferManager.ResizeBuffers(0.92f, 0.92f);
                break;
            case Tier.High:
                QualitySettings.shadows = ShadowQuality.All;
                QualitySettings.shadowResolution = ShadowResolution.Medium;
                QualitySettings.shadowDistance = 38f;
                QualitySettings.antiAliasing = 4;
                QualitySettings.pixelLightCount = 4;
                QualitySettings.globalTextureMipmapLimit = 0;
                ScalableBufferManager.ResizeBuffers(1.0f, 1.0f);
                break;
        }

        if (persist)
        {
            PlayerPrefs.SetInt(PrefKey, (int)tier);
            PlayerPrefs.Save();
        }
        OnTierChanged?.Invoke(tier);
    }

    public Tier CycleTier()
    {
        Tier next = CurrentTier == Tier.High ? Tier.Medium : (CurrentTier == Tier.Medium ? Tier.Low : Tier.High);
        ApplyTier(next, true);
        return next;
    }

    public static string TierLabel(Tier t)
    {
        switch (t)
        {
            case Tier.Low: return "低";
            case Tier.Medium: return "中";
            default: return "高";
        }
    }
}
