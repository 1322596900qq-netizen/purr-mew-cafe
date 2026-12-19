using System.Collections.Generic;
using UnityEngine;

// 挂在每个房间预制体根节点上：统一驱动日夜平滑渐变、烘焙材质 _NightMix、转椅摇摆与夜灯呼吸
public class RoomRuntimeController : MonoBehaviour
{
    public string roomId;
    public Transform swayChairPivot;
    public float swaySpeed = 1.0f;
    public float swayAngleDeg = 18f;
    public Light[] warmLights;

    readonly List<Material> bakedDayNightMats = new List<Material>();
    float targetNight;
    float currentNight = -1f;
    static readonly int PropNightMix = Shader.PropertyToID("_NightMix");
    static readonly int PropRStr = Shader.PropertyToID("_LightRStrength");
    static readonly int PropGStr = Shader.PropertyToID("_LightGStrength");
    static readonly int PropBStr = Shader.PropertyToID("_LightBStrength");

    void Awake()
    {
        CollectMaterials();
    }

    public void CollectMaterials()
    {
        bakedDayNightMats.Clear();
        var seen = new HashSet<Material>();
        var renderers = GetComponentsInChildren<Renderer>(true);
        for (int i = 0; i < renderers.Length; i++)
        {
            var mats = renderers[i].materials; // 实例材质，切房 Destroy 时自动回收
            for (int j = 0; j < mats.Length; j++)
            {
                var m = mats[j];
                if (m != null && m.HasProperty(PropNightMix) && seen.Add(m))
                {
                    bakedDayNightMats.Add(m);
                }
            }
        }
    }

    public void SetNight(bool isNight, bool instant = false)
    {
        targetNight = isNight ? 1f : 0f;
        if (instant)
        {
            currentNight = targetNight;
            ApplyNightMix(currentNight);
        }
    }

    void ApplyNightMix(float t)
    {
        for (int i = 0; i < bakedDayNightMats.Count; i++)
        {
            var m = bakedDayNightMats[i];
            if (m == null) continue;
            m.SetFloat(PropNightMix, t);
            if (roomId == "bruno")
            {
                m.SetFloat(PropRStr, 1.15f + 0.65f * t);
                m.SetFloat(PropGStr, 1.05f + 0.55f * t);
                m.SetFloat(PropBStr, 1.10f + 0.65f * t);
            }
        }
        if (warmLights != null)
        {
            for (int i = 0; i < warmLights.Length; i++)
            {
                if (warmLights[i] == null) continue;
                float baseI = 0.35f + (i % 3) * 0.10f;
                warmLights[i].intensity = baseI + 0.75f * t;
            }
        }
    }

    void Update()
    {
        if (currentNight < 0f || Mathf.Abs(currentNight - targetNight) > 0.002f)
        {
            currentNight = currentNight < 0f
                ? targetNight
                : Mathf.MoveTowards(currentNight, targetNight, Time.deltaTime * 3.5f);
            ApplyNightMix(currentNight);
        }
        if (swayChairPivot != null)
        {
            float ang = Mathf.Sin(Time.time * swaySpeed) * swayAngleDeg;
            var e = swayChairPivot.localEulerAngles;
            swayChairPivot.localEulerAngles = new Vector3(e.x, ang, e.z);
        }
    }

    void OnDestroy()
    {
        for (int i = 0; i < bakedDayNightMats.Count; i++)
        {
            if (bakedDayNightMats[i] != null) Destroy(bakedDayNightMats[i]);
        }
        bakedDayNightMats.Clear();
    }
}
