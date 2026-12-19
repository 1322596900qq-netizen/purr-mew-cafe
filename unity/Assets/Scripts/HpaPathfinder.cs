using System.Collections.Generic;
using UnityEngine;

// 1:1 移植 web/js/hpa_pathfinder.js：0.35m 网格寻路 + 高度图 + 高台探测 + 动态家具避障（零 GC 复用缓冲）
public class HpaPathfinder : MonoBehaviour
{
    public static HpaPathfinder Instance { get; private set; }

    const float CellSize = 0.35f;
    const int MaxGrid = 128;

    int gridW, gridH;
    float originX, originZ;
    byte[] walkable; // 1 = walkable, 0 = blocked
    float[] heightGrid;

    // A* 复用缓冲（避免每次 FindPath GC）
    float[] gScore;
    int[] cameFrom;
    int[] closedStamp;
    int[] openStamp;
    int searchStamp;
    readonly List<int> openHeap = new List<int>(256);

    RoomDefinitions.RoomSpec currentSpec;
    readonly List<RoomDefinitions.ObstacleDef> allObstacles = new List<RoomDefinitions.ObstacleDef>(64);
    float catMargin = 0.38f;

    public int WalkableCells { get; private set; }
    public List<RoomDefinitions.ObstacleDef> ActiveObstacles => allObstacles;

    void Awake()
    {
        if (Instance != null && Instance != this) { Destroy(gameObject); return; }
        Instance = this;
        int maxCells = MaxGrid * MaxGrid;
        walkable = new byte[maxCells];
        heightGrid = new float[maxCells];
        gScore = new float[maxCells];
        cameFrom = new int[maxCells];
        closedStamp = new int[maxCells];
        openStamp = new int[maxCells];
    }

    public void BakeRoom(RoomDefinitions.RoomSpec spec, List<RoomDefinitions.ObstacleDef> dynamicObs = null)
    {
        currentSpec = spec;
        if (spec == null) return;

        catMargin = Mathf.Clamp(0.28f * (spec.bigCatScale / 1.25f), 0.28f, 0.62f);

        allObstacles.Clear();
        if (spec.staticObstacles != null) allObstacles.AddRange(spec.staticObstacles);
        if (dynamicObs != null) allObstacles.AddRange(dynamicObs);

        float pad = 0.35f;
        originX = spec.bounds.minX + pad;
        originZ = spec.bounds.minZ + pad;
        float spanX = Mathf.Max(1f, (spec.bounds.maxX - spec.bounds.minX) - pad * 2f);
        float spanZ = Mathf.Max(1f, (spec.bounds.maxZ - spec.bounds.minZ) - pad * 2f);
        gridW = Mathf.Clamp(Mathf.CeilToInt(spanX / CellSize) + 1, 4, MaxGrid);
        gridH = Mathf.Clamp(Mathf.CeilToInt(spanZ / CellSize) + 1, 4, MaxGrid);

        WalkableCells = 0;
        for (int gz = 0; gz < gridH; gz++)
        {
            float wz = originZ + gz * CellSize;
            for (int gx = 0; gx < gridW; gx++)
            {
                float wx = originX + gx * CellSize;
                int idx = gz * gridW + gx;
                bool blocked = IsBlockedByObstacle(wx, wz, catMargin);
                walkable[idx] = blocked ? (byte)0 : (byte)1;
                heightGrid[idx] = ComputeFloorHeight(wx, wz);
                if (!blocked) WalkableCells++;
            }
        }
    }

    bool IsBlockedByObstacle(float wx, float wz, float margin)
    {
        for (int i = 0; i < allObstacles.Count; i++)
        {
            var o = allObstacles[i];
            if (o.maxY < 0.10f) continue;
            if (o.isCircle)
            {
                float dx = wx - o.x, dz = wz - o.z;
                float lim = o.r + margin;
                if (dx * dx + dz * dz < lim * lim) return true;
            }
            else
            {
                if (wx >= o.minX - margin && wx <= o.maxX + margin &&
                    wz >= o.minZ - margin && wz <= o.maxZ + margin) return true;
            }
        }
        return false;
    }

    float ComputeFloorHeight(float wx, float wz)
    {
        float y = 0f;
        if (currentSpec != null && currentSpec.rugs != null)
        {
            for (int i = 0; i < currentSpec.rugs.Length; i++)
            {
                var rg = currentSpec.rugs[i];
                if (wx >= rg.minX && wx <= rg.maxX && wz >= rg.minZ && wz <= rg.maxZ)
                    if (rg.topY > y) y = rg.topY;
            }
        }
        if (Physics.Raycast(new Vector3(wx, 1.5f, wz), Vector3.down, out RaycastHit hit, 2.2f, 1 << 8))
        {
            if (hit.point.y >= -0.05f && hit.point.y <= 0.35f) y = Mathf.Max(y, hit.point.y);
        }
        return y;
    }

    public float SampleHeight(float wx, float wz)
    {
        if (gridW <= 0 || gridH <= 0) return 0f;
        int gx = Mathf.Clamp(Mathf.RoundToInt((wx - originX) / CellSize), 0, gridW - 1);
        int gz = Mathf.Clamp(Mathf.RoundToInt((wz - originZ) / CellSize), 0, gridH - 1);
        return heightGrid[gz * gridW + gx];
    }

    public bool IsPointInBounds(float wx, float wz, float pad = 0.35f)
    {
        if (currentSpec == null) return true;
        var b = currentSpec.bounds;
        return wx >= b.minX + pad && wx <= b.maxX - pad && wz >= b.minZ + pad && wz <= b.maxZ - pad;
    }

    public bool IsWalkable(float wx, float wz)
    {
        if (!IsPointInBounds(wx, wz, 0.30f) || gridW <= 0 || gridH <= 0) return false;
        int gx = Mathf.RoundToInt((wx - originX) / CellSize);
        int gz = Mathf.RoundToInt((wz - originZ) / CellSize);
        if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridH) return false;
        return walkable[gz * gridW + gx] == 1;
    }

    public bool FindNearestWalkable(float wx, float wz, int maxRings, out Vector2 result)
    {
        result = new Vector2(wx, wz);
        if (gridW <= 0 || gridH <= 0) return false;
        int cx = Mathf.Clamp(Mathf.RoundToInt((wx - originX) / CellSize), 0, gridW - 1);
        int cz = Mathf.Clamp(Mathf.RoundToInt((wz - originZ) / CellSize), 0, gridH - 1);
        if (walkable[cz * gridW + cx] == 1)
        {
            result = new Vector2(originX + cx * CellSize, originZ + cz * CellSize);
            return true;
        }
        float bestD = float.MaxValue;
        bool found = false;
        for (int r = 1; r <= maxRings; r++)
        {
            for (int dz = -r; dz <= r; dz++)
            {
                for (int dx = -r; dx <= r; dx++)
                {
                    if (Mathf.Abs(dx) != r && Mathf.Abs(dz) != r) continue;
                    int gx = cx + dx, gz = cz + dz;
                    if (gx < 0 || gx >= gridW || gz < 0 || gz >= gridH) continue;
                    if (walkable[gz * gridW + gx] != 1) continue;
                    float px = originX + gx * CellSize, pz = originZ + gz * CellSize;
                    float d = (px - wx) * (px - wx) + (pz - wz) * (pz - wz);
                    if (d < bestD) { bestD = d; result = new Vector2(px, pz); found = true; }
                }
            }
            if (found) return true;
        }
        return false;
    }

    public bool GetRandomWalkablePoint(float fromX, float fromZ, float minDist, out Vector2 result)
    {
        result = new Vector2(fromX, fromZ);
        if (WalkableCells <= 0) return false;
        for (int tries = 0; tries < 40; tries++)
        {
            int gx = Random.Range(0, gridW);
            int gz = Random.Range(0, gridH);
            if (walkable[gz * gridW + gx] != 1) continue;
            float px = originX + gx * CellSize, pz = originZ + gz * CellSize;
            float dx = px - fromX, dz = pz - fromZ;
            if (dx * dx + dz * dz >= minDist * minDist || tries > 28)
            {
                result = new Vector2(px, pz);
                return true;
            }
        }
        return FindNearestWalkable(fromX, fromZ, 12, out result);
    }

    public struct SupportSample
    {
        public float y;
        public bool onTop;
        public string name;
    }

    public SupportSample SampleSupportAt(float wx, float wz)
    {
        float floorY = SampleHeight(wx, wz);
        float bestY = floorY;
        bool onTop = false;
        string bestName = "";

        for (int i = 0; i < allObstacles.Count; i++)
        {
            var o = allObstacles[i];
            if (o.topY < 0.25f || o.topY > 6.5f) continue;
            bool inside = o.isCircle
                ? ((wx - o.x) * (wx - o.x) + (wz - o.z) * (wz - o.z) <= o.r * o.r)
                : (wx >= o.minX && wx <= o.maxX && wz >= o.minZ && wz <= o.maxZ);
            if (inside && o.topY > bestY + 0.08f)
            {
                bestY = o.topY;
                onTop = true;
                bestName = string.IsNullOrEmpty(o.name) ? "家具台面" : o.name;
            }
        }

        // Layer 9 (FurniturePerch) 真实三维家具/阁楼二层表面射线采样
        if (Physics.Raycast(new Vector3(wx, 8.0f, wz), Vector3.down, out RaycastHit hit, 8.5f, 1 << 9))
        {
            if (hit.point.y > bestY + 0.08f && hit.point.y <= 7.2f && hit.normal.y > 0.65f)
            {
                bestY = hit.point.y;
                onTop = true;
                bestName = hit.collider != null ? hit.collider.name : "高处台面";
            }
        }
        return new SupportSample { y = bestY, onTop = onTop, name = bestName };
    }

    public bool RaycastPerchSurface(Ray ray, out Vector3 perchPoint, out string meshName)
    {
        perchPoint = Vector3.zero;
        meshName = "";
        if (Physics.Raycast(ray, out RaycastHit hit, 140f, 1 << 9))
        {
            if (hit.normal.y > 0.62f && hit.point.y >= 0.24f && hit.point.y <= 7.5f && IsPointInBounds(hit.point.x, hit.point.z, 0.22f))
            {
                perchPoint = hit.point;
                meshName = hit.collider != null ? hit.collider.name : "家具台面";
                return true;
            }
        }
        return false;
    }

    public bool SamplePerchAt(float wx, float wz, out Vector3 perchPos)
    {
        perchPos = Vector3.zero;
        if (!IsPointInBounds(wx, wz, 0.30f)) return false;
        var sup = SampleSupportAt(wx, wz);
        if (sup.onTop && sup.y > 0.25f)
        {
            perchPos = new Vector3(wx, sup.y, wz);
            return true;
        }
        return false;
    }

    static readonly int[] Dx8 = { 1, -1, 0, 0, 1, 1, -1, -1 };
    static readonly int[] Dz8 = { 0, 0, 1, -1, 1, -1, 1, -1 };
    static readonly float[] Cost8 = { 1f, 1f, 1f, 1f, 1.4142f, 1.4142f, 1.4142f, 1.4142f };

    public bool FindPath(float sx, float sz, float gxWorld, float gzWorld, List<Vector2> outPath, int goalSnapRings = 4)
    {
        outPath.Clear();
        if (gridW <= 0 || gridH <= 0 || WalkableCells <= 0) return false;

        if (!FindNearestWalkable(sx, sz, 6, out Vector2 startPt)) return false;
        if (!FindNearestWalkable(gxWorld, gzWorld, goalSnapRings, out Vector2 goalPt)) return false;

        int sxI = Mathf.Clamp(Mathf.RoundToInt((startPt.x - originX) / CellSize), 0, gridW - 1);
        int szI = Mathf.Clamp(Mathf.RoundToInt((startPt.y - originZ) / CellSize), 0, gridH - 1);
        int gxI = Mathf.Clamp(Mathf.RoundToInt((goalPt.x - originX) / CellSize), 0, gridW - 1);
        int gzI = Mathf.Clamp(Mathf.RoundToInt((goalPt.y - originZ) / CellSize), 0, gridH - 1);

        int startIdx = szI * gridW + sxI;
        int goalIdx = gzI * gridW + gxI;
        if (startIdx == goalIdx)
        {
            outPath.Add(goalPt);
            return true;
        }

        searchStamp++;
        if (searchStamp > 1000000)
        {
            System.Array.Clear(closedStamp, 0, closedStamp.Length);
            System.Array.Clear(openStamp, 0, openStamp.Length);
            searchStamp = 1;
        }

        openHeap.Clear();
        gScore[startIdx] = 0f;
        cameFrom[startIdx] = -1;
        openStamp[startIdx] = searchStamp;
        openHeap.Add(startIdx);

        int expanded = 0;
        bool reached = false;
        while (openHeap.Count > 0 && expanded++ < 1800)
        {
            // 选取 f = g + h 最小节点
            int bestPos = 0;
            float bestF = float.MaxValue;
            for (int i = 0; i < openHeap.Count; i++)
            {
                int idx = openHeap[i];
                int cx = idx % gridW, cz = idx / gridW;
                float h = Mathf.Sqrt((cx - gxI) * (cx - gxI) + (cz - gzI) * (cz - gzI));
                float f = gScore[idx] + h;
                if (f < bestF) { bestF = f; bestPos = i; }
            }
            int cur = openHeap[bestPos];
            openHeap[bestPos] = openHeap[openHeap.Count - 1];
            openHeap.RemoveAt(openHeap.Count - 1);

            if (cur == goalIdx) { reached = true; break; }
            closedStamp[cur] = searchStamp;

            int curX = cur % gridW, curZ = cur / gridW;
            float curG = gScore[cur];

            for (int d = 0; d < 8; d++)
            {
                int nx = curX + Dx8[d], nz = curZ + Dz8[d];
                if (nx < 0 || nx >= gridW || nz < 0 || nz >= gridH) continue;
                int nIdx = nz * gridW + nx;
                if (walkable[nIdx] != 1 || closedStamp[nIdx] == searchStamp) continue;
                if (d >= 4)
                {
                    if (walkable[curZ * gridW + nx] != 1 || walkable[nz * gridW + curX] != 1) continue;
                }
                float ng = curG + Cost8[d];
                if (openStamp[nIdx] != searchStamp || ng < gScore[nIdx])
                {
                    cameFrom[nIdx] = cur;
                    gScore[nIdx] = ng;
                    if (openStamp[nIdx] != searchStamp)
                    {
                        openStamp[nIdx] = searchStamp;
                        openHeap.Add(nIdx);
                    }
                }
            }
        }

        if (!reached) return false;

        // 回溯并稀疏抽样（每 2 格取 1 航点 + 终点）
        var raw = new List<Vector2>(64);
        int trace = goalIdx;
        while (trace >= 0 && raw.Count < 512)
        {
            raw.Add(new Vector2(originX + (trace % gridW) * CellSize, originZ + (trace / gridW) * CellSize));
            trace = cameFrom[trace];
        }
        raw.Reverse();
        for (int i = 1; i < raw.Count - 1; i += 2) outPath.Add(raw[i]);
        outPath.Add(goalPt);
        return outPath.Count > 0;
    }
}
