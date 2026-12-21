using System;
using UnityEngine;

// 全部 11 套 3D 房间的完整参数定义（100% 1:1 对齐 Web 版坐标 + RH glTF -> LH Unity X 轴翻转 + 精确墙面照片墙标定）
public static class RoomDefinitions
{
    public struct RectBounds
    {
        public float minX, maxX, minZ, maxZ;
        public RectBounds(float minX, float maxX, float minZ, float maxZ)
        {
            this.minX = minX; this.maxX = maxX; this.minZ = minZ; this.maxZ = maxZ;
        }
        public static RectBounds FromWeb(float wMinX, float wMaxX, float wMinZ, float wMaxZ)
        {
            return new RectBounds(-wMaxX, -wMinX, wMinZ, wMaxZ);
        }
    }

    public struct ObstacleDef
    {
        public string name;
        public bool isCircle;
        public float x, z, r;
        public float minX, maxX, minZ, maxZ;
        public float minY, maxY;
        public bool isScratchable;
        public bool isDesk;
        public float topY;

        public static ObstacleDef BoxWeb(string name, float wMinX, float wMaxX, float wMinZ, float wMaxZ, float maxY, bool scratchable = false, bool desk = false)
        {
            float uMinX = -wMaxX, uMaxX = -wMinX;
            return new ObstacleDef
            {
                name = name, isCircle = false,
                minX = uMinX, maxX = uMaxX, minZ = wMinZ, maxZ = wMaxZ,
                x = (uMinX + uMaxX) * 0.5f, z = (wMinZ + wMaxZ) * 0.5f,
                minY = 0f, maxY = maxY, topY = maxY,
                isScratchable = scratchable, isDesk = desk
            };
        }

        public static ObstacleDef CircleWeb(string name, float wx, float wz, float r, float maxY, bool scratchable = false)
        {
            return new ObstacleDef
            {
                name = name, isCircle = true,
                x = -wx, z = wz, r = r,
                minX = -wx - r, maxX = -wx + r, minZ = wz - r, maxZ = wz + r,
                minY = 0f, maxY = maxY, topY = maxY,
                isScratchable = scratchable
            };
        }

        public static ObstacleDef BoxUnity(string name, float minX, float maxX, float minZ, float maxZ, float maxY, bool scratchable = false, bool desk = false)
        {
            return new ObstacleDef
            {
                name = name, isCircle = false,
                minX = minX, maxX = maxX, minZ = minZ, maxZ = maxZ,
                x = (minX + maxX) * 0.5f, z = (minZ + maxZ) * 0.5f,
                minY = 0f, maxY = maxY, topY = maxY,
                isScratchable = scratchable, isDesk = desk
            };
        }

        public static ObstacleDef CircleUnity(string name, float x, float z, float r, float maxY, bool scratchable = false)
        {
            return new ObstacleDef
            {
                name = name, isCircle = true,
                x = x, z = z, r = r,
                minX = x - r, maxX = x + r, minZ = z - r, maxZ = z + r,
                minY = 0f, maxY = maxY, topY = maxY,
                isScratchable = scratchable
            };
        }
    }

    public struct RugDef
    {
        public float minX, maxX, minZ, maxZ, topY;
        public static RugDef FromWeb(float wMinX, float wMaxX, float wMinZ, float wMaxZ, float topY)
        {
            return new RugDef { minX = -wMaxX, maxX = -wMinX, minZ = wMinZ, maxZ = wMaxZ, topY = topY };
        }
    }

    public struct DecorPlacement
    {
        public string type;
        public float x, z, rotYDeg;
        public static DecorPlacement FromWeb(string type, float wx, float wz, float wRotRad)
        {
            return new DecorPlacement { type = type, x = -wx, z = wz, rotYDeg = -wRotRad * Mathf.Rad2Deg };
        }

        public static DecorPlacement FromUnity(string type, float x, float z, float rotYDeg)
        {
            return new DecorPlacement { type = type, x = x, z = z, rotYDeg = rotYDeg };
        }
    }

    public class RoomSpec
    {
        public string id;
        public string label;
        public string shortLabel;
        public string introTitle;
        public string introSub;
        public RectBounds bounds;
        public Vector3 camPortrait;
        public Vector3 camLandscape;
        public Vector3 camTarget;
        public float bigCatScale;
        public float smallCatScale;
        public Vector2[] spawns;
        public DecorPlacement[] defaultDecor;
        public ObstacleDef[] staticObstacles;
        public RugDef[] rugs;
        public Color bgDay;
        public Color bgNight;
        public float sunDayIntensity = 0.90f;
        public float sunNightIntensity = 0.45f;
        public float hemiDayIntensity = 0.78f;
        public float hemiNightIntensity = 0.42f;
        public float fillDayIntensity = 0.25f;
        public float fillNightIntensity = 0.85f;
        public Color fillNightColor = new Color(0.83f, 0.55f, 1.0f);
        public bool isChristmasMusic;

        // 1:1 Web ROOM_WALL_SPECS 3D 挂墙相册精确参数（Unity LH 坐标）
        public bool hasPhotoWall = true;
        public Vector3 photoWallPos;
        public float photoWallRotYDeg;
        public float photoWallScale = 1.0f;
    }

    public static Vector3 WebPos(float x, float y, float z) => new Vector3(-x, y, z);
    public static Vector2 WebXZ(float x, float z) => new Vector2(-x, z);
    static Color Hex(string hex)
    {
        ColorUtility.TryParseHtmlString(hex, out Color c);
        return c;
    }

    public static readonly RoomSpec[] Catalog = BuildCatalog();

    public static RoomSpec Get(string roomId)
    {
        for (int i = 0; i < Catalog.Length; i++)
            if (Catalog[i].id == roomId) return Catalog[i];
        return Catalog[0];
    }

    static RoomSpec[] BuildCatalog()
    {
        // 与 Web rooms_top4.js expandRoom15x 完全一致的缩放系数
        const float F_BRUNO = 3.12f;      // 1.95 * 1.6
        const float CAM_BRUNO = 2.5116f;  // 1.95 * (1 + 0.6 * 0.48)
        const float F_AT = 3.12f;
        const float CAM_AT = 2.5116f;
        const float F_GPT6 = 2.535f;      // 1.95 * 1.3
        const float CAM_GPT6 = 2.2308f;   // 1.95 * (1 + 0.3 * 0.48)
        const float F_APT = 1.95f;

        return new[]
        {
            // 1. xmas_duplex（默认首房）
            new RoomSpec
            {
                id = "xmas_duplex", label = "圣诞双层小屋", shortLabel = "圣诞双层小屋",
                introTitle = "圣诞双层小屋",
                introSub = "欢迎回来，坤坤，2026 年圣诞快乐！这是送给你的圣诞礼物。",
                bounds = RectBounds.FromWeb(-5.6f, 5.6f, -5.6f, 5.2f),
                camPortrait = WebPos(12.8f, 9.6f, -13.0f),
                camLandscape = WebPos(11.2f, 8.4f, -11.4f),
                camTarget = WebPos(0.15f, 2.55f, 0.55f),
                bigCatScale = 1.70f, smallCatScale = 1.28f,
                spawns = new[] { WebXZ(1.6f, -1.8f), WebXZ(-1.2f, -2.2f), WebXZ(2.4f, 0.6f), WebXZ(-0.4f, -3.2f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 3.4f, -3.0f, 0.10f),
                    DecorPlacement.FromWeb("litter_box", 4.0f, -3.6f, -0.25f),
                    DecorPlacement.FromWeb("scratch_ball", 2.2f, -3.8f, 0.0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("圣诞沙发", -4.4f, -2.2f, -0.2f, 3.2f, 1.15f, true),
                    ObstacleDef.BoxWeb("茶几", 0.5f, 2.8f, -3.2f, -1.5f, 0.72f, true),
                    ObstacleDef.CircleWeb("圣诞树", -3.4f, -3.4f, 0.85f, 2.8f)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#2a1c28"), bgNight = Hex("#0d0810"),
                sunDayIntensity = 0.95f, sunNightIntensity = 0.55f,
                hemiDayIntensity = 1.05f, hemiNightIntensity = 0.72f,
                fillDayIntensity = 0.18f, fillNightIntensity = 0.46f,
                fillNightColor = Hex("#ffbe82"),
                isChristmasMusic = true,
                hasPhotoWall = true,
                photoWallPos = WebPos(2.40f, 5.50f, 3.20f),
                photoWallRotYDeg = 180f,
                photoWallScale = 0.75f
            },

            // 2. christmas（圣诞阁楼）—— 1:1 匹配 christmas_loft_room.js
            new RoomSpec
            {
                id = "christmas", label = "圣诞阁楼", shortLabel = "圣诞阁楼",
                introTitle = "圣诞阁楼",
                introSub = "壁炉噼啪作响，暖光里藏着整个冬天的温柔。",
                bounds = RectBounds.FromWeb(-3.8f, 3.8f, -3.8f, 3.8f),
                camPortrait = WebPos(-1.2f, 5.4f, 9.8f),
                camLandscape = WebPos(-0.6f, 4.6f, 8.2f),
                camTarget = WebPos(0.9f, 3.9f, -0.55f),
                bigCatScale = 1.65f, smallCatScale = 1.25f,
                spawns = new[] { WebXZ(-0.8f, 1.8f), WebXZ(0.4f, 2.2f), WebXZ(-2.0f, 1.2f), WebXZ(1.6f, 1.6f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", -2.6f, 2.4f, 0.15f),
                    DecorPlacement.FromWeb("litter_box", -2.8f, 2.9f, -0.20f),
                    DecorPlacement.FromWeb("scratch_ball", 0.2f, 2.6f, 0.0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.CircleWeb("大圣诞树", 2.2f, -2.2f, 0.55f, 2.4f),
                    ObstacleDef.BoxWeb("暖炉沙发", -2.4f, -0.6f, 0.2f, 2.2f, 1.0f, true),
                    ObstacleDef.CircleWeb("圆茶几", 0.2f, 0.8f, 0.52f, 0.55f, true)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#3a2438"), bgNight = Hex("#100814"),
                sunDayIntensity = 0.95f, sunNightIntensity = 0.52f,
                hemiDayIntensity = 1.02f, hemiNightIntensity = 0.62f,
                isChristmasMusic = true,
                hasPhotoWall = true,
                photoWallPos = WebPos(0.90f, 4.10f, -2.96f),
                photoWallRotYDeg = 0f,
                photoWallScale = 0.80f
            },

            // 3. bruno（Bruno 赛博暖光房）
            new RoomSpec
            {
                id = "bruno", label = "Bruno暖光", shortLabel = "Bruno暖光",
                introTitle = "Bruno 暖光房",
                introSub = "以前我总希望，我们两个买的小房子的客厅就是这个样子，可以一起打游戏。",
                bounds = RectBounds.FromWeb(-4.0f * F_BRUNO, 4.3f * F_BRUNO, -4.2f * F_BRUNO, 3.8f * F_BRUNO),
                camPortrait = WebPos(-20.5f * CAM_BRUNO, 15.2f * CAM_BRUNO, 20.5f * CAM_BRUNO),
                camLandscape = WebPos(-14.5f * CAM_BRUNO, 11.0f * CAM_BRUNO, 14.5f * CAM_BRUNO),
                camTarget = WebPos(0.3f * F_BRUNO, 1.8f * F_BRUNO, -0.3f * F_BRUNO),
                bigCatScale = 2.85f, smallCatScale = 2.18f,
                spawns = new[]
                {
                    WebXZ(-0.5f * F_BRUNO, -1.6f * F_BRUNO), WebXZ(2.4f * F_BRUNO, -1.8f * F_BRUNO),
                    WebXZ(2.5f * F_BRUNO, 2.5f * F_BRUNO), WebXZ(-0.2f * F_BRUNO, 2.8f * F_BRUNO)
                },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 2.4f * F_BRUNO, -0.6f * F_BRUNO, 0f),
                    DecorPlacement.FromWeb("litter_box", 2.9f * F_BRUNO, 2.4f * F_BRUNO, 0f),
                    DecorPlacement.FromWeb("cat_bed", 2.4f * F_BRUNO, -2.3f * F_BRUNO, 0f),
                    DecorPlacement.FromWeb("scratch_ball", -0.4f * F_BRUNO, 2.9f * F_BRUNO, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("电脑长书桌", -4.45f * F_BRUNO, 4.45f * F_BRUNO, -4.85f * F_BRUNO, -3.15f * F_BRUNO, 1.90f * F_BRUNO, true, true),
                    ObstacleDef.CircleWeb("电竞椅", 0.70f * F_BRUNO, -1.55f * F_BRUNO, 0.64f * F_BRUNO, 2.05f * F_BRUNO),
                    ObstacleDef.BoxWeb("大沙发", -3.90f * F_BRUNO, -1.85f * F_BRUNO, -1.35f * F_BRUNO, 4.20f * F_BRUNO, 1.75f * F_BRUNO, true),
                    ObstacleDef.BoxWeb("白色茶几", -0.70f * F_BRUNO, 1.35f * F_BRUNO, 0.25f * F_BRUNO, 2.95f * F_BRUNO, 1.00f * F_BRUNO, true),
                    ObstacleDef.BoxWeb("电视柜", 3.45f * F_BRUNO, 4.65f * F_BRUNO, -0.70f * F_BRUNO, 4.30f * F_BRUNO, 1.38f * F_BRUNO)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#201926"), bgNight = Hex("#09070f"),
                sunDayIntensity = 0.85f, sunNightIntensity = 0.40f,
                hemiDayIntensity = 0.72f, hemiNightIntensity = 0.42f,
                fillDayIntensity = 0.40f, fillNightIntensity = 1.35f,
                hasPhotoWall = true,
                photoWallPos = WebPos(14.64f, 16.16f, 5.20f),
                photoWallRotYDeg = 90f,
                photoWallScale = 2.12f
            },

            // 4. at（AT 暖木互动卧室）
            new RoomSpec
            {
                id = "at", label = "AT卧室", shortLabel = "AT卧室",
                introTitle = "AT 互动卧室",
                introSub = "这是我曾经幻想跟你一起住的房间。",
                bounds = RectBounds.FromWeb(-3.7f * F_AT, 3.7f * F_AT, -3.7f * F_AT, 4.4f * F_AT),
                camPortrait = WebPos(23.5f * CAM_AT, 16.8f * CAM_AT, 23.5f * CAM_AT),
                camLandscape = WebPos(16.8f * CAM_AT, 12.0f * CAM_AT, 16.8f * CAM_AT),
                camTarget = WebPos(0.3f * F_AT, 1.6f * F_AT, 0.2f * F_AT),
                bigCatScale = 2.35f, smallCatScale = 1.78f,
                spawns = new[]
                {
                    WebXZ(-0.6f * F_AT, 0.1f * F_AT), WebXZ(1.4f * F_AT, -0.4f * F_AT),
                    WebXZ(2.2f * F_AT, -1.4f * F_AT), WebXZ(0.3f * F_AT, -0.4f * F_AT)
                },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 2.3f * F_AT, -2.2f * F_AT, 0f),
                    DecorPlacement.FromWeb("litter_box", 2.5f * F_AT, -1.2f * F_AT, 0f),
                    DecorPlacement.FromWeb("cat_bed", 1.4f * F_AT, -0.5f * F_AT, 0f),
                    DecorPlacement.FromWeb("scratch_ball", -0.5f * F_AT, -0.4f * F_AT, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("单人床", -3.85f * F_AT, 1.05f * F_AT, -3.90f * F_AT, -1.50f * F_AT, 1.45f * F_AT, true),
                    ObstacleDef.BoxWeb("电脑书桌", -3.90f * F_AT, -2.45f * F_AT, -0.15f * F_AT, 3.95f * F_AT, 1.85f * F_AT, true, true),
                    ObstacleDef.CircleWeb("蓝色懒人沙发", -0.68f * F_AT, 4.28f * F_AT, 0.80f * F_AT, 1.05f * F_AT, true),
                    ObstacleDef.BoxWeb("象棋茶几", 0.58f * F_AT, 2.08f * F_AT, 0.88f * F_AT, 3.65f * F_AT, 0.96f * F_AT, true),
                    ObstacleDef.BoxWeb("电视柜", 3.05f * F_AT, 3.98f * F_AT, -0.05f * F_AT, 4.50f * F_AT, 1.28f * F_AT)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#2b1e38"), bgNight = Hex("#100a1a"),
                hasPhotoWall = true,
                photoWallPos = WebPos(6.02f, 8.40f, -16.46f),
                photoWallRotYDeg = 0f,
                photoWallScale = 2.65f
            },

            // 5. sakura（樱花庭院）—— 修复相机 X 轴正负号与天蓝背景，1:1 对齐 sakura_room.js
            new RoomSpec
            {
                id = "sakura", label = "樱花庭院", shortLabel = "樱花庭院",
                introTitle = "樱花庭院",
                introSub = "你一直说你想要一个退休后的小院子，所以我把它做了出来。",
                bounds = RectBounds.FromWeb(-8.2f, 8.2f, -8.2f, 8.2f),
                camPortrait = WebPos(-18.5f, 16.5f, 18.5f),
                camLandscape = WebPos(-14.0f, 12.5f, 14.0f),
                camTarget = WebPos(0.2f, 1.2f, 0.4f),
                bigCatScale = 1.82f, smallCatScale = 1.38f,
                spawns = new[] { WebXZ(1.2f, 1.6f), WebXZ(-1.0f, 2.2f), WebXZ(3.2f, -0.6f), WebXZ(-3.4f, 1.0f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 4.6f, 3.2f, 0.20f),
                    DecorPlacement.FromWeb("litter_box", 5.4f, 5.0f, -0.35f),
                    DecorPlacement.FromWeb("cat_tree", -5.2f, 4.6f, 0.55f),
                    DecorPlacement.FromWeb("cat_bed", 5.0f, -0.8f, -0.25f),
                    DecorPlacement.FromWeb("scratch_ball", 0.6f, 3.4f, 0.00f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("日式小屋", 1.8f, 5.4f, -5.6f, -2.0f, 3.2f),
                    ObstacleDef.CircleWeb("锦鲤池塘", -3.0f, -2.6f, 1.8f, 0.4f),
                    ObstacleDef.CircleWeb("大樱花树", -4.6f, 0.6f, 0.75f, 4.0f)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#cfe7ff"), bgNight = Hex("#0b1220"),
                sunDayIntensity = 1.05f, sunNightIntensity = 0.50f,
                hemiDayIntensity = 0.95f, hemiNightIntensity = 0.50f,
                hasPhotoWall = true,
                photoWallPos = WebPos(6.30f, 2.00f, 1.15f),
                photoWallRotYDeg = 0f,
                photoWallScale = 0.60f
            },

            // 6. sooah（Sooah 紫房）
            new RoomSpec
            {
                id = "sooah", label = "Sooah紫房", shortLabel = "Sooah紫房",
                introTitle = "Sooah 紫房",
                introSub = "我觉得紫色很适合你，比想象中还好看，所以把它做出来送给你。",
                bounds = RectBounds.FromWeb(-6.4f, 6.4f, -6.6f, 6.4f),
                camPortrait = WebPos(29.8f, 21.8f, 30.8f),
                camLandscape = WebPos(22.2f, 16.2f, 23.0f),
                camTarget = WebPos(0.0f, 1.5f, -0.3f),
                bigCatScale = 1.82f, smallCatScale = 1.38f,
                spawns = new[] { WebXZ(-1.1f, -0.7f), WebXZ(1.9f, -1.9f), WebXZ(2.0f, 1.8f), WebXZ(-0.7f, 2.7f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 1.0f, 4.6f, 0f),
                    DecorPlacement.FromWeb("litter_box", 5.2f, 4.8f, -0.45f),
                    DecorPlacement.FromWeb("cat_tree", 5.4f, -1.0f, -0.35f),
                    DecorPlacement.FromWeb("cat_bed", -0.7f, -4.9f, 0.15f),
                    DecorPlacement.FromWeb("scratch_ball", 2.9f, 2.8f, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("Sooah电脑书桌", -6.40f, -4.60f, -3.40f, 2.20f, 2.65f, true, true),
                    ObstacleDef.CircleWeb("粉紫电脑椅", -4.39f, -1.52f, 0.61f, 3.30f),
                    ObstacleDef.CircleWeb("圆凳鱼缸", -2.00f, 4.00f, 0.65f, 1.45f),
                    ObstacleDef.BoxWeb("粉紫电子琴", 1.50f, 4.50f, -7.40f, -6.20f, 5.20f, true),
                    ObstacleDef.CircleWeb("卡比公仔", 3.53f, -5.25f, 0.58f, 1.05f)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#201926"), bgNight = Hex("#09070f"),
                hasPhotoWall = true,
                photoWallPos = WebPos(-2.15f, 4.65f, -7.29f),
                photoWallRotYDeg = 0f,
                photoWallScale = 1.66f
            },

            // 7. ivan（08 紫夜卧）
            new RoomSpec
            {
                id = "ivan", label = "08紫夜卧", shortLabel = "08紫夜卧",
                introTitle = "08 紫夜卧",
                introSub = "欢迎来到我梦想中的电竞房。",
                bounds = RectBounds.FromWeb(-6.65f, 6.65f, -6.65f, 6.65f),
                camPortrait = WebPos(-25.0f, 18.8f, 25.5f),
                camLandscape = WebPos(-18.8f, 14.2f, 19.2f),
                camTarget = WebPos(0.0f, 2.2f, 0.0f),
                bigCatScale = 1.82f, smallCatScale = 1.38f,
                spawns = new[] { WebXZ(-3.4f, -1.2f), WebXZ(2.6f, -0.6f), WebXZ(-3.0f, 3.0f), WebXZ(-0.2f, 0.4f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", -4.8f, 1.6f, 0.20f),
                    DecorPlacement.FromWeb("litter_box", -5.2f, 5.2f, 0.35f),
                    DecorPlacement.FromWeb("cat_tree", 5.2f, -4.8f, -0.65f),
                    DecorPlacement.FromWeb("cat_bed", -4.8f, -2.2f, 0.45f),
                    DecorPlacement.FromWeb("scratch_ball", 2.4f, 0.8f, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("紫夜电脑书桌", -6.25f, 2.35f, -6.95f, -5.05f, 2.38f, true, true),
                    ObstacleDef.BoxWeb("紫夜电竞椅", -0.50f, 1.72f, -5.55f, -3.30f, 1.65f),
                    ObstacleDef.BoxWeb("紫夜单人床", 0.24f, 6.65f, 2.98f, 6.45f, 1.98f, true),
                    ObstacleDef.BoxWeb("双肩背包", -1.05f, 0.28f, 5.00f, 6.32f, 1.75f)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#2a223a"), bgNight = Hex("#0c0818"),
                hasPhotoWall = true,
                photoWallPos = WebPos(4.35f, 4.85f, -7.14f),
                photoWallRotYDeg = 0f,
                photoWallScale = 1.65f
            },

            // 8. apt_living（公寓客厅）
            new RoomSpec
            {
                id = "apt_living", label = "公寓客厅", shortLabel = "公寓客厅",
                introTitle = "阳光公寓客厅",
                introSub = "午后的阳光铺满整间客厅，四只小猫正懒洋洋地巡逻。",
                bounds = RectBounds.FromWeb(-4.2f * F_APT, 5.2f * F_APT, -4.8f * F_APT, 4.2f * F_APT),
                camPortrait = WebPos(21.5f * F_APT, 16.0f * F_APT, 21.8f * F_APT),
                camLandscape = WebPos(15.5f * F_APT, 11.8f * F_APT, 16.0f * F_APT),
                camTarget = WebPos(0.6f * F_APT, 1.1f * F_APT, -0.5f * F_APT),
                bigCatScale = 1.68f, smallCatScale = 1.28f,
                spawns = new[]
                {
                    WebXZ(-2.2f * F_APT, 2.6f * F_APT), WebXZ(2.6f * F_APT, 2.4f * F_APT),
                    WebXZ(3.6f * F_APT, -1.6f * F_APT), WebXZ(-0.4f * F_APT, 2.8f * F_APT)
                },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 2.2f * F_APT, 3.4f * F_APT, 0f),
                    DecorPlacement.FromWeb("litter_box", 4.2f * F_APT, 3.2f * F_APT, 0f),
                    DecorPlacement.FromWeb("cat_bed", 3.8f * F_APT, -3.2f * F_APT, 0f),
                    DecorPlacement.FromWeb("scratch_ball", -3.0f * F_APT, 3.2f * F_APT, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("后排沙发", 0.41f * F_APT, 3.38f * F_APT, -2.77f * F_APT, -1.85f * F_APT, 1.28f * F_APT, true),
                    ObstacleDef.BoxWeb("左侧沙发", -1.80f * F_APT, -0.77f * F_APT, -1.23f * F_APT, 1.28f * F_APT, 1.28f * F_APT, true),
                    ObstacleDef.BoxWeb("客厅茶几", -0.10f * F_APT, 1.74f * F_APT, -1.23f * F_APT, 0.26f * F_APT, 0.78f * F_APT, true),
                    ObstacleDef.BoxWeb("左侧边柜", -4.36f * F_APT, -3.33f * F_APT, -1.23f * F_APT, 1.28f * F_APT, 0.98f * F_APT),
                    ObstacleDef.BoxWeb("右侧矮柜", 3.90f * F_APT, 4.82f * F_APT, 0.82f * F_APT, 2.82f * F_APT, 1.00f * F_APT)
                },
                rugs = new[] { RugDef.FromWeb(-3.2f * F_APT, 3.4f * F_APT, -2.6f * F_APT, 2.8f * F_APT, 0.04f * F_APT) },
                bgDay = Hex("#201926"), bgNight = Hex("#09070f"),
                sunDayIntensity = 1.12f, sunNightIntensity = 0.28f,
                hemiDayIntensity = 0.96f, hemiNightIntensity = 0.34f,
                hasPhotoWall = true,
                photoWallPos = WebPos(-9.70f, 5.28f, 2.65f),
                photoWallRotYDeg = -90f,
                photoWallScale = 1.42f
            },

            // 9. gpt6（软陶书房）
            new RoomSpec
            {
                id = "gpt6", label = "软陶书房", shortLabel = "软陶书房",
                introTitle = "软陶书房",
                introSub = "软陶书房很安静，很适合你学习。",
                bounds = RectBounds.FromWeb(-4.1f * F_GPT6, 4.4f * F_GPT6, -3.8f * F_GPT6, 4.4f * F_GPT6),
                camPortrait = WebPos(17.5f * CAM_GPT6, 13.0f * CAM_GPT6, 18.2f * CAM_GPT6),
                camLandscape = WebPos(12.8f * CAM_GPT6, 9.6f * CAM_GPT6, 13.5f * CAM_GPT6),
                camTarget = WebPos(0.1f * F_GPT6, 1.3f * F_GPT6, 0.1f * F_GPT6),
                bigCatScale = 2.45f, smallCatScale = 1.86f,
                spawns = new[]
                {
                    WebXZ(1.4f * F_GPT6, 1.2f * F_GPT6), WebXZ(-1.8f * F_GPT6, 2.2f * F_GPT6),
                    WebXZ(2.6f * F_GPT6, -0.4f * F_GPT6), WebXZ(0.2f * F_GPT6, 2.6f * F_GPT6)
                },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 1.4f * F_GPT6, 3.4f * F_GPT6, 0f),
                    DecorPlacement.FromWeb("litter_box", 3.4f * F_GPT6, 3.3f * F_GPT6, 0f),
                    DecorPlacement.FromWeb("cat_tree", 3.5f * F_GPT6, -2.4f * F_GPT6, 0f),
                    DecorPlacement.FromWeb("cat_bed", -2.8f * F_GPT6, 2.8f * F_GPT6, 0f),
                    DecorPlacement.FromWeb("scratch_ball", -0.6f * F_GPT6, 3.2f * F_GPT6, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("软陶书桌", -2.38f * F_GPT6, 2.60f * F_GPT6, -3.27f * F_GPT6, -1.33f * F_GPT6, 2.60f * F_GPT6, true, true),
                    ObstacleDef.CircleWeb("软陶转椅", -1.67f * F_GPT6, 0.36f * F_GPT6, 0.64f * F_GPT6, 2.10f * F_GPT6)
                },
                rugs = new[] { RugDef.FromWeb(-0.4f * F_GPT6, 2.6f * F_GPT6, -1.6f * F_GPT6, 1.3f * F_GPT6, 0.048f * F_GPT6) },
                bgDay = Hex("#201926"), bgNight = Hex("#09070f"),
                hasPhotoWall = true,
                photoWallPos = WebPos(-10.29f, 6.65f, 6.45f),
                photoWallRotYDeg = -90f,
                photoWallScale = 2.15f
            },

            // 10. apt_kitchen（公寓厨房）
            new RoomSpec
            {
                id = "apt_kitchen", label = "公寓厨房", shortLabel = "公寓厨房",
                introTitle = "阳光公寓厨房",
                introSub = "你做饭很好吃，我也很爱吃，谢谢你",
                bounds = RectBounds.FromWeb(-2.8f * F_APT, 3.4f * F_APT, -1.4f * F_APT, 2.3f * F_APT),
                camPortrait = WebPos(14.5f * F_APT, 11.2f * F_APT, 14.8f * F_APT),
                camLandscape = WebPos(10.8f * F_APT, 8.4f * F_APT, 11.2f * F_APT),
                camTarget = WebPos(0.3f * F_APT, 1.1f * F_APT, 0f),
                bigCatScale = 1.78f, smallCatScale = 1.35f,
                spawns = new[]
                {
                    WebXZ(-1.8f * F_APT, 0.8f * F_APT), WebXZ(1.8f * F_APT, 0.8f * F_APT),
                    WebXZ(0.2f * F_APT, 1.8f * F_APT), WebXZ(-1.6f * F_APT, 1.9f * F_APT)
                },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 1.0f * F_APT, 1.8f * F_APT, 0f),
                    DecorPlacement.FromWeb("litter_box", 1.7f * F_APT, 1.5f * F_APT, 0f),
                    DecorPlacement.FromWeb("cat_bed", -1.1f * F_APT, 1.6f * F_APT, 0f),
                    DecorPlacement.FromWeb("scratch_ball", -0.6f * F_APT, 1.8f * F_APT, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("北侧厨房橱柜", -3.28f * F_APT, 2.30f * F_APT, -2.26f * F_APT, -1.74f * F_APT, 2.05f * F_APT),
                    ObstacleDef.BoxWeb("西侧厨房橱柜", -3.28f * F_APT, -2.36f * F_APT, -1.74f * F_APT, 1.80f * F_APT, 1.35f * F_APT),
                    ObstacleDef.BoxWeb("东侧矮柜", 2.36f * F_APT, 3.69f * F_APT, -0.21f * F_APT, 0.77f * F_APT, 0.55f * F_APT),
                    ObstacleDef.BoxWeb("角落餐桌", 2.36f * F_APT, 3.79f * F_APT, 1.85f * F_APT, 2.77f * F_APT, 1.00f * F_APT, true)
                },
                rugs = new[] { RugDef.FromWeb(-2.1f * F_APT, 1.2f * F_APT, -0.7f * F_APT, 1.3f * F_APT, 0.036f * F_APT) },
                bgDay = Hex("#201926"), bgNight = Hex("#09070f"),
                sunDayIntensity = 1.12f, sunNightIntensity = 0.28f,
                hemiDayIntensity = 0.96f, hemiNightIntensity = 0.34f,
                hasPhotoWall = false
            },

            // 11. anuj（13 暖橘屋）
            new RoomSpec
            {
                id = "anuj", label = "13暖橘屋", shortLabel = "13暖橘屋",
                introTitle = "13 暖橘屋",
                introSub = "橘色灯光裹着小小的房间，陪着四只小猫慢慢消磨夜晚。",
                bounds = RectBounds.FromWeb(-5.15f, 5.85f, -5.15f, 5.85f),
                camPortrait = WebPos(24.5f, 18.2f, 24.8f),
                camLandscape = WebPos(18.5f, 13.8f, 19.0f),
                camTarget = WebPos(0.0f, 2.2f, 0.0f),
                bigCatScale = 1.72f, smallCatScale = 1.32f,
                spawns = new[] { WebXZ(0.6f, 1.4f), WebXZ(2.8f, 3.2f), WebXZ(-1.2f, 3.4f), WebXZ(0.8f, -1.2f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", -0.5f, 4.9f, 0f),
                    DecorPlacement.FromWeb("litter_box", 5.2f, 4.9f, -0.45f),
                    DecorPlacement.FromWeb("cat_tree", -2.6f, 4.7f, 0.35f),
                    DecorPlacement.FromWeb("cat_bed", 5.0f, 1.1f, -0.30f),
                    DecorPlacement.FromWeb("scratch_ball", 1.3f, 1.0f, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("暖橘电脑书桌", -5.60f, -2.65f, -5.40f, 3.25f, 2.65f, true, true),
                    ObstacleDef.BoxWeb("暖橘电竞椅", -3.45f, -1.55f, -1.65f, 0.65f, 2.15f),
                    ObstacleDef.BoxWeb("展示玻璃柜", -5.55f, -3.45f, 3.80f, 6.05f, 5.55f),
                    ObstacleDef.BoxWeb("暖橘电视矮柜", -2.40f, 1.85f, -5.65f, -3.65f, 2.10f),
                    ObstacleDef.BoxWeb("暖橘单人床", 2.08f, 5.80f, -5.53f, 1.14f, 1.85f, true)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#e8d8cc"), bgNight = Hex("#120e1c"),
                hasPhotoWall = true,
                photoWallPos = WebPos(-5.62f, 5.75f, 2.78f),
                photoWallRotYDeg = -90f,
                photoWallScale = 0.90f
            },

            // 12. fuji_station（小小星球·富士山樱花电车站）
            new RoomSpec
            {
                id = "fuji_station", label = "富士山樱花站", shortLabel = "富士樱站",
                introTitle = "富士山樱花站",
                introSub = "开往春天的小火车停满樱花，四只小猫在站台边等下一班车。",
                bounds = new RectBounds { minX = -8.8f, maxX = 8.8f, minZ = -3.5f, maxZ = 4.1f },
                camPortrait = new Vector3(-13.41f, 14.02f, 26.84f),
                camLandscape = new Vector3(-10.14f, 9.77f, 20.15f),
                camTarget = new Vector3(-0.16f, 0.57f, -0.32f),
                bigCatScale = 1.62f, smallCatScale = 1.22f,
                spawns = new[] { new Vector2(-2.4f, 0.55f), new Vector2(0.4f, 0.55f), new Vector2(1.7f, 0.5f), new Vector2(-1.2f, 0.1f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromUnity("food_bowl", -0.8f, 0.55f, 0f),
                    DecorPlacement.FromUnity("litter_box", 1.6f, 0.55f, -15f),
                    DecorPlacement.FromUnity("cat_tree", -3.4f, 0.55f, 18f),
                    DecorPlacement.FromUnity("cat_bed", 0.4f, 0f, 8f),
                    DecorPlacement.FromUnity("scratch_ball", -2.0f, 0f, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxUnity("樱花电车站房", 2.65f, 5.8f, -0.4f, 2.46f, 1.6f, true),
                    ObstacleDef.BoxUnity("月台与轨道", -4.3f, 4.3f, 1.1f, 3.3f, 1.5f),
                    ObstacleDef.BoxUnity("神社鸟居", -6.25f, -4.45f, 1.3f, 1.6f, 1.3f),
                    ObstacleDef.BoxUnity("樱花小神社", -6.3f, -4.4f, -0.92f, 0.92f, 1.45f),
                    // trees
                    ObstacleDef.CircleUnity("樱花树01", 8.49f, -0.93f, 0.16f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树02", 7.06f, -0.96f, 0.16f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树03", 5.83f, -0.76f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树04", 3.01f, -1.03f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树05", 1.62f, -0.98f, 0.15f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树06", -0.05f, -0.90f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树07", -1.26f, -0.87f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树08", -2.75f, -0.73f, 0.15f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树09", -7.13f, -0.84f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树10", -8.64f, -1.04f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树11", 7.58f, -1.67f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树12", 5.94f, -1.57f, 0.16f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树13", 4.64f, -1.37f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树14", 2.10f, -1.62f, 0.18f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树15", 0.61f, -1.42f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树16", -0.74f, -1.48f, 0.15f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树17", -2.02f, -1.36f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树18", -3.34f, -1.53f, 0.17f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树19", -6.30f, -1.64f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树20", 3.49f, -2.03f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树21", 0.90f, -2.24f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树22", -0.65f, -2.24f, 0.15f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树23", -1.88f, -2.31f, 0.18f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树24", -3.19f, -2.37f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树25", -4.59f, -1.99f, 0.15f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树26", -7.53f, -1.88f, 0.17f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树27", 8.89f, -3.36f, 0.20f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树28", 7.41f, -3.16f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树29", 6.23f, -3.18f, 0.19f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树30", 4.81f, -3.31f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树31", 3.49f, -3.25f, 0.20f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树32", 1.90f, -3.03f, 0.18f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树33", 0.78f, -3.34f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树34", -0.78f, -3.41f, 0.19f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树35", -2.21f, -3.40f, 0.19f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树36", -3.60f, -3.13f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树37", -4.77f, -3.24f, 0.18f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树38", -6.06f, -3.10f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树39", -7.57f, -3.38f, 0.21f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树40", -8.75f, -3.30f, 0.18f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树41", 8.47f, 0.77f, 0.23f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树42", 7.70f, 2.63f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树43", -7.83f, 2.61f, 0.14f, 2.2f),
                    ObstacleDef.CircleUnity("樱花树44", -8.69f, 0.82f, 0.22f, 2.2f),
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#cfe7ff"), bgNight = Hex("#0b1220"),
                sunDayIntensity = 0.95f, sunNightIntensity = 0.50f,
                hemiDayIntensity = 0.48f, hemiNightIntensity = 0.50f,
                fillDayIntensity = 0.12f, fillNightIntensity = 0.85f,
                isChristmasMusic = false,
                hasPhotoWall = false
            },

            // 13. fuji_shrine（小小星球·樱花神社）
            new RoomSpec
            {
                id = "fuji_shrine", label = "樱花神社", shortLabel = "樱花神社",
                introTitle = "樱花神社",
                introSub = "穿过鸟居与石灯笼，替四只小猫在樱花树下许一个愿望。",
                bounds = new RectBounds { minX = -7.3f, maxX = 7.3f, minZ = -7.3f, maxZ = 7.4f },
                camPortrait = new Vector3(-6.42f, 14.12f, 24.52f),
                camLandscape = new Vector3(-4.96f, 10.23f, 19.03f),
                camTarget = new Vector3(0f, 0.92f, 0.54f),
                bigCatScale = 1.62f, smallCatScale = 1.22f,
                spawns = new[] { new Vector2(2.5f, 4.7f), new Vector2(-2.5f, 4.5f), new Vector2(2.3f, -1.5f), new Vector2(-2.3f, -1.5f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromUnity("food_bowl", 2.4f, 3.2f, 0f),
                    DecorPlacement.FromUnity("litter_box", -2.7f, 3.4f, -12f),
                    DecorPlacement.FromUnity("cat_bed", 3.1f, -0.9f, 10f),
                    DecorPlacement.FromUnity("scratch_ball", -2.8f, 2.0f, 0f),
                    DecorPlacement.FromUnity("cat_tree", -3.2f, -0.8f, 0f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxUnity("拜殿", -1.62f, 1.62f, -3.6f, -0.4f, 2.4f),
                    ObstacleDef.BoxUnity("本殿", -1.85f, 1.85f, -7.3f, -3.65f, 2.9f),
                    ObstacleDef.BoxUnity("神社东殿", 1.8f, 4.65f, -6.15f, -3.35f, 2.0f),
                    ObstacleDef.BoxUnity("神社西殿", -4.65f, -1.8f, -6.15f, -3.35f, 2.0f),
                    ObstacleDef.BoxUnity("手水舍", 1.45f, 2.75f, 0.3f, 1.85f, 1.3f),
                    ObstacleDef.CircleUnity("鸟居左柱", -1.08f, 6.32f, 0.22f, 1.83f),
                    ObstacleDef.CircleUnity("鸟居右柱", 1.08f, 6.32f, 0.22f, 1.83f),
                    ObstacleDef.CircleUnity("狛犬左", -0.78f, -0.30f, 0.26f, 0.67f),
                    ObstacleDef.CircleUnity("狛犬右", 0.78f, -0.30f, 0.26f, 0.67f),
                    ObstacleDef.CircleUnity("石灯笼01", -0.86f, 5.40f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼02", 0.86f, 5.40f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼03", -0.86f, 4.31f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼04", 0.86f, 4.31f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼05", -0.86f, 3.23f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼06", 0.86f, 3.23f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼07", -0.86f, 2.14f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼08", 0.86f, 2.14f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼09", -0.86f, 1.05f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("石灯笼10", 0.86f, 1.05f, 0.14f, 0.73f),
                    ObstacleDef.CircleUnity("神社樱花树01", 6.72f, 4.88f, 0.29f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树02", -6.61f, 5.14f, 0.24f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树03", 6.82f, 1.53f, 0.20f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树04", -6.87f, 1.71f, 0.23f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树05", 6.41f, -1.87f, 0.27f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树06", -6.45f, -2.01f, 0.21f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树07", 5.87f, -5.23f, 0.23f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树08", -6.02f, -5.38f, 0.22f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树09", 7.22f, -4.09f, 0.14f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树10", -7.16f, -4.13f, 0.18f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树11", 3.14f, -7.03f, 0.14f, 2.4f),
                    ObstacleDef.CircleUnity("神社樱花树12", -3.33f, -7.07f, 0.22f, 2.4f),
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#cfe7ff"), bgNight = Hex("#0b1220"),
                sunDayIntensity = 0.93f, sunNightIntensity = 0.50f,
                hemiDayIntensity = 0.48f, hemiNightIntensity = 0.50f,
                fillDayIntensity = 0.12f, fillNightIntensity = 0.85f,
                isChristmasMusic = false,
                hasPhotoWall = false
            }
        };
    }
}
