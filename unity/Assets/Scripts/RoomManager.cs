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

    GameObject skyDomeGo;
    Material skyDomeMat;
    float skyNightMix;

    public void ToggleNight() => SetNight(!IsNight);

    public int CachedRoomCount => roomCache.Count;
    public event Action<RoomDefinitions.RoomSpec> OnRoomChanged;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        if (mainCamera == null) mainCamera = Camera.main;
        Shader.SetGlobalFloat("_PurrFarewellDim", 1.0f);
        Shader.SetGlobalFloat("_PurrAmbientLift", 0.24f);
        RenderSettings.reflectionIntensity = 0.22f;
        EnsureSkyDome();
    }

    void EnsureSkyDome()
    {
        if (skyDomeGo != null) return;
        Shader sh = Shader.Find("PurrMew/SkyDome");
        if (sh == null) return;
        skyDomeGo = GameObject.CreatePrimitive(PrimitiveType.Sphere);
        skyDomeGo.name = "AtmosphericSkyDome";
        var col = skyDomeGo.GetComponent<Collider>();
        if (col != null) Destroy(col);
        skyDomeGo.transform.SetParent(transform, false);
        skyDomeGo.transform.localScale = Vector3.one * 120f;
        skyDomeMat = new Material(sh);
        skyDomeMat.SetFloat("_NightMix", IsNight ? 1f : 0f);
        var mr = skyDomeGo.GetComponent<MeshRenderer>();
        mr.sharedMaterial = skyDomeMat;
        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
        mr.receiveShadows = false;
        skyDomeGo.SetActive(false);
    }

    void LateUpdate()
    {
        if (skyDomeGo != null && skyDomeGo.activeSelf)
        {
            if (mainCamera == null) mainCamera = Camera.main;
            if (mainCamera != null) skyDomeGo.transform.position = mainCamera.transform.position;
            float target = IsNight ? 1f : 0f;
            // Smooth 1.3s natural sunset/twilight day<->night transition
            skyNightMix = Mathf.MoveTowards(skyNightMix, target, Time.deltaTime * 0.78f);
            if (skyDomeMat != null) skyDomeMat.SetFloat("_NightMix", skyNightMix);
        }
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

    public void SnapSkyNightMix()
    {
        skyNightMix = IsNight ? 1f : 0f;
        if (skyDomeMat != null) skyDomeMat.SetFloat("_NightMix", skyNightMix);
    }

    void ApplyLightingAndBg()
    {
        if (ActiveSpec == null) return;
        bool isOutdoor = ActiveSpec.id == "sakura";
        bool isFujiGarden = ActiveSpec.id == "fuji_station" || ActiveSpec.id == "fuji_shrine";
        // 所有 11 套房间外侧统一使用樱花庭院的大气蓝天白云日月星空穹顶！
        EnsureSkyDome();
        if (skyDomeGo != null)
        {
            skyDomeGo.SetActive(true);
            if (mainCamera == null) mainCamera = Camera.main;
            if (mainCamera != null) skyDomeGo.transform.position = mainCamera.transform.position;
            if (skyDomeMat != null)
            {
                Vector3 fwd = ActiveSpec.camTarget - ActiveSpec.camLandscape;
                fwd.y = 0f;
                if (fwd.sqrMagnitude < 0.001f) fwd = new Vector3(-0.7f, 0f, -0.7f);
                fwd.Normalize();
                Vector3 right = Vector3.Cross(Vector3.up, fwd).normalized;
                Vector3 sunDir = (fwd * 0.80f + right * 0.40f + Vector3.up * 0.44f).normalized;
                Vector3 moonDir = (fwd * 0.80f - right * 0.40f + Vector3.up * 0.44f).normalized;
                skyDomeMat.SetVector("_SunDir", new Vector4(sunDir.x, sunDir.y, sunDir.z, 0f));
                skyDomeMat.SetVector("_MoonDir", new Vector4(moonDir.x, moonDir.y, moonDir.z, 0f));
                if (Time.timeSinceLevelLoad < 0.5f)
                {
                    skyNightMix = IsNight ? 1f : 0f;
                    skyDomeMat.SetFloat("_NightMix", skyNightMix);
                }
            }
        }

        Color bg = IsNight ? new Color(0.075f, 0.106f, 0.220f) : new Color(0.549f, 0.769f, 0.949f);
        if (mainCamera != null)
        {
            mainCamera.clearFlags = CameraClearFlags.SolidColor;
            mainCamera.backgroundColor = bg * Mathf.Lerp(0.18f, 1.0f, FarewellDimFactor);
        }
        // Calibrated vivid daytime lighting paired with ACESFilmic rolloff in PurrMewPBRVertexColor
        bool isBrightPastel = ActiveSpec.id == "sooah" || ActiveSpec.id == "gpt6";
        float dayBoost = isBrightPastel ? 0.88f : (isFujiGarden ? 1.0f : (isOutdoor ? 1.18f : 1.26f));
        if (sunLight != null)
        {
            float baseSun = IsNight ? ActiveSpec.sunNightIntensity : (ActiveSpec.sunDayIntensity * dayBoost);
            sunLight.intensity = baseSun * FarewellDimFactor;
            sunLight.color = IsNight ? new Color(0.72f, 0.80f, 1.0f) : new Color(1.0f, 0.96f, 0.90f);
        }
        if (fillLight != null)
        {
            float fillMul = isBrightPastel ? 0.85f : (isFujiGarden ? 1.0f : 1.30f);
            float fillFloor = isBrightPastel ? 0.28f : (isFujiGarden ? 0.12f : 0.42f);
            float baseFill = IsNight ? ActiveSpec.fillNightIntensity : Mathf.Max(fillFloor, ActiveSpec.fillDayIntensity * fillMul);
            fillLight.intensity = baseFill * FarewellDimFactor;
            fillLight.color = IsNight ? ActiveSpec.fillNightColor : new Color(1.0f, 0.94f, 0.88f);
        }
        float h = (IsNight ? ActiveSpec.hemiNightIntensity : ActiveSpec.hemiDayIntensity) * FarewellDimFactor;
        float hMul = IsNight ? 1.12f : (isBrightPastel ? 0.85f : (isFujiGarden ? 1.0f : 1.24f));
        float hLin = Mathf.Pow(Mathf.Clamp(h * hMul, 0.04f, 1.65f), 0.65f);
        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = new Color(1.0f, 0.975f, 0.945f) * hLin;
        RenderSettings.ambientEquatorColor = new Color(0.88f, 0.85f, 0.90f) * hLin;
        RenderSettings.ambientGroundColor = new Color(0.66f, 0.59f, 0.68f) * hLin;

        // Global PBR vibrancy & warm bounce fill lift (scales cleanly with day/night & Farewell dim!)
        float lift = IsNight ? 0.06f : (isBrightPastel ? 0.05f : (isFujiGarden ? 0.04f : (isOutdoor ? 0.14f : 0.18f)));
        Shader.SetGlobalFloat("_PurrAmbientLift", lift);
        Shader.SetGlobalFloat("_PurrFarewellDim", FarewellDimFactor);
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
