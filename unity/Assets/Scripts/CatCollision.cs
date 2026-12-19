using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 web/js/collision_system.js（含任务 2 穿透死区防抖动修复 + 零 GC PBD 刚体分离）
public static class CatCollision
{
    struct Capsule2D
    {
        public float ax, az, bx, bz, cx, cz, sr, r;
    }

    static Capsule2D GetCapsule(RiggedCatController cat)
    {
        Vector3 pos = cat.transform.position;
        float yaw = cat.transform.eulerAngles.y * Mathf.Deg2Rad;
        float fx = Mathf.Sin(yaw), fz = Mathf.Cos(yaw);
        float sr = cat.ScaleRatio;
        bool sleeping = cat.mode == RiggedCatController.CatMode.Sleep;
        float zRear = (sleeping ? -0.15f : -0.20f) * sr;
        float zFront = (sleeping ? 0.19f : 0.24f) * sr;
        float r = (sleeping ? 0.185f : 0.175f) * sr;
        return new Capsule2D
        {
            ax = pos.x + fx * zRear, az = pos.z + fz * zRear,
            bx = pos.x + fx * zFront, bz = pos.z + fz * zFront,
            cx = pos.x, cz = pos.z, sr = sr, r = r
        };
    }

    static void ClosestSegSeg(
        float ax1, float az1, float bx1, float bz1,
        float ax2, float az2, float bx2, float bz2,
        out float dx, out float dz, out float dist)
    {
        float d1x = bx1 - ax1, d1z = bz1 - az1;
        float d2x = bx2 - ax2, d2z = bz2 - az2;
        float rx = ax1 - ax2, rz = az1 - az2;
        float a = d1x * d1x + d1z * d1z;
        float e = d2x * d2x + d2z * d2z;
        float f = d2x * rx + d2z * rz;
        float s, t;

        if (a <= 1e-8f && e <= 1e-8f) { s = 0f; t = 0f; }
        else if (a <= 1e-8f) { s = 0f; t = Mathf.Clamp01(f / e); }
        else
        {
            float c = d1x * rx + d1z * rz;
            if (e <= 1e-8f) { t = 0f; s = Mathf.Clamp01(-c / a); }
            else
            {
                float b = d1x * d2x + d1z * d2z;
                float denom = a * e - b * b;
                s = Mathf.Abs(denom) > 1e-8f ? Mathf.Clamp01((b * f - c * e) / denom) : 0f;
                t = (b * s + f) / e;
                if (t < 0f) { t = 0f; s = Mathf.Clamp01(-c / a); }
                else if (t > 1f) { t = 1f; s = Mathf.Clamp01((b - c) / a); }
            }
        }
        float p1x = ax1 + d1x * s, p1z = az1 + d1z * s;
        float p2x = ax2 + d2x * t, p2z = az2 + d2z * t;
        dx = p1x - p2x; dz = p1z - p2z;
        dist = Mathf.Sqrt(dx * dx + dz * dz);
    }

    static bool ComputeObstaclePush(Capsule2D cap, RoomDefinitions.ObstacleDef obs, out float pxOut, out float pzOut)
    {
        pxOut = 0f; pzOut = 0f;
        if (obs.maxY < 0.10f) return false;
        if (!obs.isCircle)
        {
            float bestPen = 0f, bestNx = 0f, bestNz = 0f;
            for (int i = 0; i <= 4; i++)
            {
                float u = i * 0.25f;
                float px = cap.ax + (cap.bx - cap.ax) * u;
                float pz = cap.az + (cap.bz - cap.az) * u;
                float qx = Mathf.Clamp(px, obs.minX, obs.maxX);
                float qz = Mathf.Clamp(pz, obs.minZ, obs.maxZ);
                float dx = px - qx, dz = pz - qz;
                float d = Mathf.Sqrt(dx * dx + dz * dz);
                float pen = 0f, nx = 0f, nz = 0f;
                if (d > 1e-5f)
                {
                    if (d < cap.r) { pen = cap.r - d; nx = dx / d; nz = dz / d; }
                }
                else
                {
                    float dl = px - obs.minX, dr = obs.maxX - px, dt = pz - obs.minZ, db = obs.maxZ - pz;
                    float m = Mathf.Min(Mathf.Min(dl, dr), Mathf.Min(dt, db));
                    if (m == dl) { nx = -1f; pen = dl + cap.r; }
                    else if (m == dr) { nx = 1f; pen = dr + cap.r; }
                    else if (m == dt) { nz = -1f; pen = dt + cap.r; }
                    else { nz = 1f; pen = db + cap.r; }
                }
                if (pen > bestPen) { bestPen = pen; bestNx = nx; bestNz = nz; }
            }
            if (bestPen > 0.002f) { pxOut = bestNx * bestPen; pzOut = bestNz * bestPen; return true; }
            return false;
        }
        else
        {
            float abx = cap.bx - cap.ax, abz = cap.bz - cap.az;
            float lenSq = abx * abx + abz * abz;
            float t = lenSq > 1e-8f ? Mathf.Clamp01(((obs.x - cap.ax) * abx + (obs.z - cap.az) * abz) / lenSq) : 0f;
            float cpx = cap.ax + abx * t, cpz = cap.az + abz * t;
            float dx = cpx - obs.x, dz = cpz - obs.z;
            float d = Mathf.Sqrt(dx * dx + dz * dz);
            float minD = cap.r + obs.r;
            if (d < minD - 0.002f)
            {
                if (d < 1e-5f) { dx = 1f; dz = 0f; d = 1f; }
                float pen = minD - d;
                pxOut = (dx / d) * pen; pzOut = (dz / d) * pen;
                return true;
            }
            return false;
        }
    }

    static readonly Vector2[] s_startPos = new Vector2[16];

    public static void ResolveAll(
        List<RiggedCatController> movableCats,
        List<RoomDefinitions.ObstacleDef> obstacles,
        RoomDefinitions.RectBounds bounds,
        int iterations = 6)
    {
        int n = Mathf.Min(movableCats.Count, s_startPos.Length);
        if (n == 0) return;

        for (int i = 0; i < n; i++)
        {
            var p = movableCats[i].transform.position;
            s_startPos[i] = new Vector2(p.x, p.z);
        }

        for (int it = 0; it < iterations; it++)
        {
            // 1) 猫 vs 猫（带任务 2 穿透死区防微抖动）
            for (int i = 0; i < n; i++)
            {
                for (int j = i + 1; j < n; j++)
                {
                    var c1 = movableCats[i];
                    var c2 = movableCats[j];
                    var cap1 = GetCapsule(c1);
                    var cap2 = GetCapsule(c2);
                    ClosestSegSeg(cap1.ax, cap1.az, cap1.bx, cap1.bz, cap2.ax, cap2.az, cap2.bx, cap2.bz, out float dx, out float dz, out float dist);
                    float pen = (cap1.r + cap2.r) - dist;
                    float avgSr = Mathf.Min(cap1.sr, cap2.sr);
                    float deadzone = 0.014f * avgSr;
                    if (pen > deadzone)
                    {
                        float nx, nz;
                        if (dist > 1e-5f) { nx = dx / dist; nz = dz / dist; }
                        else { nx = (i % 2 == 0) ? 1f : -1f; nz = 0f; }

                        bool m1 = c1.mode == RiggedCatController.CatMode.Walk;
                        bool m2 = c2.mode == RiggedCatController.CatMode.Walk;
                        float w1 = 0.5f, w2 = 0.5f;
                        if (m1 && !m2) { w1 = 0.92f; w2 = 0.08f; }
                        else if (!m1 && m2) { w1 = 0.08f; w2 = 0.92f; }

                        float effPen = pen - deadzone;
                        float slip = ((m1 || m2) && it == 0 && pen > 0.024f * avgSr) ? Mathf.Min(effPen * 0.65f, 0.055f) : 0f;
                        float tx = -nz, tz = nx;

                        var p1 = c1.transform.position;
                        var p2 = c2.transform.position;
                        p1.x += nx * effPen * w1 + tx * slip * w1;
                        p1.z += nz * effPen * w1 + tz * slip * w1;
                        p2.x -= nx * effPen * w2 + tx * slip * w2;
                        p2.z -= nz * effPen * w2 + tz * slip * w2;
                        c1.transform.position = p1;
                        c2.transform.position = p2;
                    }
                }
            }

            // 2) 猫 vs 静态/动态障碍物 + 墙体边界约束
            for (int i = 0; i < n; i++)
            {
                var cat = movableCats[i];
                var cap = GetCapsule(cat);
                var p = cat.transform.position;
                if (obstacles != null)
                {
                    for (int k = 0; k < obstacles.Count; k++)
                    {
                        if (ComputeObstaclePush(cap, obstacles[k], out float px, out float pz))
                        {
                            p.x += px; p.z += pz;
                            cat.transform.position = p;
                            cap = GetCapsule(cat);
                        }
                    }
                }
                float pad = cap.r + 0.22f * cap.sr;
                p.x = Mathf.Clamp(p.x, bounds.minX + pad, bounds.maxX - pad);
                p.z = Mathf.Clamp(p.z, bounds.minZ + pad, bounds.maxZ - pad);
                cat.transform.position = p;
            }
        }

        // 单帧最大推离限幅 <= 0.16 * sr，消除瞬移闪烁
        for (int i = 0; i < n; i++)
        {
            var cat = movableCats[i];
            float maxPush = 0.16f * cat.ScaleRatio;
            var p = cat.transform.position;
            float pdx = p.x - s_startPos[i].x, pdz = p.z - s_startPos[i].y;
            float pd = Mathf.Sqrt(pdx * pdx + pdz * pdz);
            if (pd > maxPush && pd > 1e-5f)
            {
                float sc = maxPush / pd;
                p.x = s_startPos[i].x + pdx * sc;
                p.z = s_startPos[i].y + pdz * sc;
                cat.transform.position = p;
            }
        }
    }
}
