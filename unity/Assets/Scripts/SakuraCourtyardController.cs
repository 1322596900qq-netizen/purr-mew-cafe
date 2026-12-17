using System;
using System.Collections.Generic;
using UnityEngine;

// 1:1 Unity C# port of js/sakura_room.js + courtyard obstacle collision, day/night lighting, and falling sakura petals.
public class SakuraCourtyardController : MonoBehaviour
{
    [Serializable]
    public struct Obstacle
    {
        public bool isBox;
        public string id;
        public float x, z;
        public float radius;
        public float minX, maxX, minZ, maxZ;
    }

    [Header("Courtyard Bounds (Unity World Space)")]
    public float minX = -7.2f;
    public float maxX = 7.2f;
    public float minZ = -7.2f;
    public float maxZ = 7.2f;

    [Header("Scene Lighting & Environment")]
    public Camera mainCamera;
    public Light sunLight;
    public Light fillPointLight;
    public Light[] lanternLights;
    public ParticleSystem petalParticles;

    [Header("Obstacles (Populated by PurrMewSetup from sakura_layout.json)")]
    public List<Obstacle> obstacles = new List<Obstacle>();

    public bool isNight;
    float nightCurr;

    static readonly Color DayBg = new Color(0.812f, 0.906f, 1.0f, 1f);     // #cfe7ff
    static readonly Color NightBg = new Color(0.043f, 0.071f, 0.125f, 1f); // #0b1220
    static readonly Color DaySunColor = new Color(1.0f, 0.949f, 0.867f, 1f);   // #fff2dd
    static readonly Color NightSunColor = new Color(0.690f, 0.769f, 1.0f, 1f); // #b0c4ff

    static readonly Color DaySkyAmb = new Color(0.64f, 0.66f, 0.72f, 1f);
    static readonly Color DayEqAmb = new Color(0.52f, 0.50f, 0.54f, 1f);
    static readonly Color DayGndAmb = new Color(0.34f, 0.31f, 0.36f, 1f);

    static readonly Color NightSkyAmb = new Color(0.20f, 0.25f, 0.40f, 1f);
    static readonly Color NightEqAmb = new Color(0.14f, 0.16f, 0.28f, 1f);
    static readonly Color NightGndAmb = new Color(0.08f, 0.08f, 0.14f, 1f);

    public static SakuraCourtyardController Instance { get; private set; }

    void Awake()
    {
        Instance = this;
        if (mainCamera == null) mainCamera = Camera.main;
    }

    void Start()
    {
        nightCurr = isNight ? 1f : 0f;
        ApplyLighting(nightCurr);
    }

    public void SetDayNight(bool night)
    {
        isNight = night;
    }

    public void ToggleDayNight()
    {
        isNight = !isNight;
    }

    void Update()
    {
        float target = isNight ? 1f : 0f;
        if (Mathf.Abs(nightCurr - target) > 0.0005f)
        {
            nightCurr = Mathf.Lerp(nightCurr, target, Mathf.Clamp01(Time.deltaTime * 5f));
            ApplyLighting(nightCurr);
        }
    }

    void ApplyLighting(float n)
    {
        if (mainCamera != null)
        {
            mainCamera.backgroundColor = Color.Lerp(DayBg, NightBg, n);
        }

        RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = Color.Lerp(DaySkyAmb, NightSkyAmb, n);
        RenderSettings.ambientEquatorColor = Color.Lerp(DayEqAmb, NightEqAmb, n);
        RenderSettings.ambientGroundColor = Color.Lerp(DayGndAmb, NightGndAmb, n);

        if (sunLight != null)
        {
            sunLight.intensity = Mathf.Lerp(0.86f, 0.38f, n);
            sunLight.color = Color.Lerp(DaySunColor, NightSunColor, n);
        }

        if (fillPointLight != null)
        {
            fillPointLight.intensity = Mathf.Lerp(0.14f, 0.85f, n);
        }

        if (lanternLights != null)
        {
            for (int i = 0; i < lanternLights.Length; i++)
            {
                if (lanternLights[i] != null)
                {
                    lanternLights[i].intensity = Mathf.Lerp(0.10f, 2.2f, n);
                }
            }
        }
    }

    public bool IsWalkable(float x, float z, float padding = 0.48f)
    {
        if (x < minX + padding || x > maxX - padding || z < minZ + padding || z > maxZ - padding)
            return false;

        for (int i = 0; i < obstacles.Count; i++)
        {
            var o = obstacles[i];
            if (o.isBox)
            {
                if (x > o.minX - padding && x < o.maxX + padding &&
                    z > o.minZ - padding && z < o.maxZ + padding)
                    return false;
            }
            else
            {
                float dx = x - o.x;
                float dz = z - o.z;
                float rr = o.radius + padding;
                if (dx * dx + dz * dz < rr * rr) return false;
            }
        }
        return true;
    }

    public Vector3 PickWalkWaypoint(Vector3 currentPos, float minDist = 1.4f, float padding = 0.55f)
    {
        for (int attempt = 0; attempt < 40; attempt++)
        {
            float tx = UnityEngine.Random.Range(minX + 0.7f, maxX - 0.7f);
            float tz = UnityEngine.Random.Range(minZ + 0.7f, maxZ - 0.7f);
            if (!IsWalkable(tx, tz, padding)) continue;
            float dist = Mathf.Sqrt((tx - currentPos.x) * (tx - currentPos.x) + (tz - currentPos.z) * (tz - currentPos.z));
            if (dist >= minDist)
            {
                return new Vector3(tx, SampleGroundY(tx, tz), tz);
            }
        }
        return new Vector3(0f, SampleGroundY(0f, 1.5f), 1.5f);
    }

    public Vector2 ResolveCollisions(Vector2 pos, float catRadius, RiggedCatController self, List<RiggedCatController> allCats)
    {
        float x = Mathf.Clamp(pos.x, minX + catRadius, maxX - catRadius);
        float z = Mathf.Clamp(pos.y, minZ + catRadius, maxZ - catRadius);

        // Push out of static obstacles
        for (int i = 0; i < obstacles.Count; i++)
        {
            var o = obstacles[i];
            if (o.isBox)
            {
                float cx = Mathf.Clamp(x, o.minX, o.maxX);
                float cz = Mathf.Clamp(z, o.minZ, o.maxZ);
                float dx = x - cx;
                float dz = z - cz;
                float d2 = dx * dx + dz * dz;
                if (d2 < catRadius * catRadius)
                {
                    if (d2 > 1e-6f)
                    {
                        float d = Mathf.Sqrt(d2);
                        float push = catRadius - d;
                        x += (dx / d) * push;
                        z += (dz / d) * push;
                    }
                    else
                    {
                        float dL = Mathf.Abs(x - o.minX);
                        float dR = Mathf.Abs(o.maxX - x);
                        float dB = Mathf.Abs(z - o.minZ);
                        float dT = Mathf.Abs(o.maxZ - z);
                        float m = Mathf.Min(Mathf.Min(dL, dR), Mathf.Min(dB, dT));
                        if (m == dL) x = o.minX - catRadius;
                        else if (m == dR) x = o.maxX + catRadius;
                        else if (m == dB) z = o.minZ - catRadius;
                        else z = o.maxZ + catRadius;
                    }
                }
            }
            else
            {
                float dx = x - o.x;
                float dz = z - o.z;
                float minD = o.radius + catRadius;
                float d2 = dx * dx + dz * dz;
                if (d2 < minD * minD)
                {
                    float d = Mathf.Sqrt(Mathf.Max(1e-6f, d2));
                    float push = minD - d;
                    x += (dx / d) * push;
                    z += (dz / d) * push;
                }
            }
        }

        // Cat-to-cat PBD soft separation
        if (allCats != null)
        {
            for (int i = 0; i < allCats.Count; i++)
            {
                var other = allCats[i];
                if (other == null || other == self) continue;
                float minD = (catRadius + other.CollisionRadius) * 0.95f;
                float dx = x - other.transform.position.x;
                float dz = z - other.transform.position.z;
                float d2 = dx * dx + dz * dz;
                if (d2 < minD * minD && d2 > 1e-6f)
                {
                    float d = Mathf.Sqrt(d2);
                    float push = (minD - d) * 0.5f;
                    x += (dx / d) * push;
                    z += (dz / d) * push;
                }
            }
        }

        return new Vector2(Mathf.Clamp(x, minX + catRadius, maxX - catRadius), Mathf.Clamp(z, minZ + catRadius, maxZ - catRadius));
    }

    public Vector2 ComputeSteering(Vector2 pos, Vector2 desiredDir, float catRadius, RiggedCatController self, List<RiggedCatController> allCats)
    {
        Vector2 steer = desiredDir.normalized;
        float lookAhead = catRadius + 0.55f;

        for (int i = 0; i < obstacles.Count; i++)
        {
            var o = obstacles[i];
            float ox = o.isBox ? Mathf.Clamp(pos.x, o.minX, o.maxX) : o.x;
            float oz = o.isBox ? Mathf.Clamp(pos.y, o.minZ, o.maxZ) : o.z;
            float r = o.isBox ? lookAhead : (o.radius + lookAhead);
            float dx = pos.x - ox;
            float dz = pos.y - oz;
            float d = Mathf.Sqrt(dx * dx + dz * dz);
            if (d < r && d > 1e-4f)
            {
                float weight = ((r - d) / r) * 2.2f;
                Vector2 away = new Vector2(dx / d, dz / d);
                // Add slight tangential slide so cat smoothly goes around obstacles instead of deadlocking
                Vector2 tangent = new Vector2(-away.y, away.x);
                if (Vector2.Dot(tangent, desiredDir) < 0f) tangent = -tangent;
                steer += (away + tangent * 0.65f) * weight;
            }
        }

        if (allCats != null)
        {
            for (int i = 0; i < allCats.Count; i++)
            {
                var other = allCats[i];
                if (other == null || other == self) continue;
                float r = catRadius + other.CollisionRadius + 0.35f;
                float dx = pos.x - other.transform.position.x;
                float dz = pos.y - other.transform.position.z;
                float d = Mathf.Sqrt(dx * dx + dz * dz);
                if (d < r && d > 1e-4f)
                {
                    float weight = ((r - d) / r) * 1.4f;
                    steer += new Vector2(dx / d, dz / d) * weight;
                }
            }
        }

        return steer.sqrMagnitude > 1e-5f ? steer.normalized : desiredDir.normalized;
    }

    public float SampleGroundY(float x, float z)
    {
        int mask = 1 << 8; // Layer 8 = Ground (base_ground + paving)
        if (Physics.Raycast(new Vector3(x, 2.5f, z), Vector3.down, out RaycastHit hit, 5f, mask))
        {
            return hit.point.y + 0.004f;
        }
        return 0.048f;
    }
}
