using System;
using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 web/js/room_manager.js（含任务 1 的 LRU 淘汰与显存主动卸载）
public class RoomManager : MonoBehaviour
{
    public static RoomManager Instance { get; private set; }

    public Light sunLight;
    public Light fillLight;
    public Camera mainCamera;

    readonly LinkedList<string> lruOrder = new LinkedList<string>();
    readonly Dictionary<string, GameObject> roomCache = new Dictionary<string, GameObject>();

    public RoomDefinitions.RoomSpec ActiveSpec { get; private set; }
    public GameObject ActiveRoomGo { get; private set; }
    public RoomRuntimeController ActiveController { get; private set; }
    public string ActiveRoomId => ActiveSpec != null ? ActiveSpec.id : "";
    public bool IsNight { get; private set; }
    public float FarewellDimFactor { get; private set; } = 1.0f;

    public void ToggleNight() => SetNight(!IsNight);

    public int CachedRoomCount => roomCache.Count;
    public event Action<RoomDefinitions.RoomSpec> OnRoomChanged;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        if (mainCamera == null) mainCamera = Camera.main;
    }

    int GetMaxCache()
    {
        return QualityManager.Instance != null ? QualityManager.Instance.MaxCachedRooms : 1;
    }

    public bool SwitchRoom(string roomId)
    {
        var spec = RoomDefinitions.Get(roomId);
        if (spec == null) return false;

        // 1) 隐藏当前房间
        if (ActiveRoomGo != null)
        {
            ActiveRoomGo.SetActive(false);
            ActiveRoomGo = null;
            ActiveController = null;
        }

        // 2) LRU 淘汰超出上限的旧房间并主动释放贴图/网格
        int maxCache = Mathf.Max(1, GetMaxCache());
        bool evictedAny = false;
        if (!roomCache.ContainsKey(spec.id))
        {
            while (lruOrder.Count >= maxCache)
            {
                string oldest = lruOrder.First.Value;
                lruOrder.RemoveFirst();
                if (roomCache.TryGetValue(oldest, out GameObject oldGo))
                {
                    roomCache.Remove(oldest);
                    if (oldGo != null)
                    {
                        if (Application.isPlaying) Destroy(oldGo);
                        else DestroyImmediate(oldGo);
                    }
                    evictedAny = true;
                }
            }
        }

        // 3) 命中缓存或从 Resources/Rooms/<id> 加载预装配预制体
        GameObject roomGo;
        if (roomCache.TryGetValue(spec.id, out roomGo) && roomGo != null)
        {
            lruOrder.Remove(spec.id);
            lruOrder.AddLast(spec.id);
            roomGo.SetActive(true);
        }
        else
        {
            var prefab = Resources.Load<GameObject>("Rooms/" + spec.id);
            if (prefab != null)
            {
                roomGo = Instantiate(prefab, transform);
                roomGo.name = "Room_" + spec.id;
            }
            else
            {
                // 兜底程序化地板，确保无资源时也不崩溃
                roomGo = BuildFallbackRoom(spec);
            }
            roomCache[spec.id] = roomGo;
            lruOrder.AddLast(spec.id);
        }

        ActiveSpec = spec;
        ActiveRoomGo = roomGo;
        ActiveController = roomGo.GetComponent<RoomRuntimeController>();
        if (ActiveController == null) ActiveController = roomGo.AddComponent<RoomRuntimeController>();
        ActiveController.roomId = spec.id;
        ActiveController.SetNight(IsNight, true);

        ApplyLightingAndBg();

        if (evictedAny)
        {
            Resources.UnloadUnusedAssets();
        }

        if (MusicManager.Instance != null)
        {
            bool started = GameManager.Instance != null && GameManager.Instance.GameEntered;
            MusicManager.Instance.SetRoom(spec.id, started);
        }

        OnRoomChanged?.Invoke(spec);
        return true;
    }

    GameObject BuildFallbackRoom(RoomDefinitions.RoomSpec spec)
    {
        var go = new GameObject("Room_" + spec.id);
        go.transform.SetParent(transform, false);
        var floor = GameObject.CreatePrimitive(PrimitiveType.Cube);
        floor.name = "FallbackFloor";
        floor.transform.SetParent(go.transform, false);
        float w = Mathf.Max(6f, spec.bounds.maxX - spec.bounds.minX + 2f);
        float d = Mathf.Max(6f, spec.bounds.maxZ - spec.bounds.minZ + 2f);
        floor.transform.localScale = new Vector3(w, 0.2f, d);
        floor.transform.localPosition = new Vector3((spec.bounds.minX + spec.bounds.maxX) * 0.5f, -0.1f, (spec.bounds.minZ + spec.bounds.maxZ) * 0.5f);
        floor.layer = 8;
        return go;
    }

    public void SetNight(bool night)
    {
        IsNight = night;
        if (ActiveController != null) ActiveController.SetNight(IsNight, false);
        ApplyLightingAndBg();
    }

    public void ToggleDayNight() => SetNight(!IsNight);

    public void SetFarewellDim(float factor)
    {
        FarewellDimFactor = Mathf.Clamp(factor, 0.05f, 1.0f);
        ApplyLightingAndBg();
    }

    void ApplyLightingAndBg()
    {
        if (ActiveSpec == null) return;
        Color bg = IsNight ? ActiveSpec.bgNight : ActiveSpec.bgDay;
        if (mainCamera != null)
        {
            mainCamera.clearFlags = CameraClearFlags.SolidColor;
            mainCamera.backgroundColor = bg * Mathf.Lerp(0.35f, 1.0f, FarewellDimFactor);
        }
        if (sunLight != null)
        {
            sunLight.intensity = (IsNight ? ActiveSpec.sunNightIntensity : ActiveSpec.sunDayIntensity) * FarewellDimFactor;
            sunLight.color = IsNight ? new Color(0.75f, 0.78f, 1.0f) : new Color(1.0f, 0.95f, 0.88f);
        }
        if (fillLight != null)
        {
            fillLight.intensity = (IsNight ? ActiveSpec.fillNightIntensity : ActiveSpec.fillDayIntensity) * FarewellDimFactor;
            fillLight.color = IsNight ? ActiveSpec.fillNightColor : new Color(0.83f, 0.55f, 1.0f);
        }
        float h = (IsNight ? ActiveSpec.hemiNightIntensity : ActiveSpec.hemiDayIntensity) * FarewellDimFactor;
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(1.0f, 0.956f, 0.918f) * h;
        RenderSettings.ambientEquatorColor = new Color(0.76f, 0.70f, 0.78f) * h;
        RenderSettings.ambientGroundColor = new Color(0.478f, 0.408f, 0.510f) * h;
    }

    public void ClearCacheForTest()
    {
        foreach (var kv in roomCache)
        {
            if (kv.Value != null) DestroyImmediate(kv.Value);
        }
        roomCache.Clear();
        lruOrder.Clear();
        ActiveRoomGo = null;
        ActiveController = null;
    }
}
