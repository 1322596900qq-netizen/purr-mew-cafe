using System;
using UnityEngine;

// 全部 11 套 3D 房间的完整参数定义（1:1 对齐 Web 版坐标并完成 RH glTF -> LH Unity X 轴转换）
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
        public float fillDayIntensity = 0.25f;
        public float fillNightIntensity = 0.85f;
        public Color fillNightColor = new Color(0.83f, 0.55f, 1.0f);
        public bool isChristmasMusic;
    }

    static Vector3 WebPos(float x, float y, float z) => new Vector3(-x, y, z);
    static Vector2 WebXZ(float x, float z) => new Vector2(-x, z);
    static Color Hex(string hex)
    {
        ColorUtility.TryParseHtmlString(hex, out Color c);
        return c;
    }

    static float FloorCoord(float v, float factor) => Mathf.Sign(v) * Mathf.Floor(Mathf.Abs(v) * factor * 10f) / 10f;

    public static readonly RoomSpec[] Catalog = BuildCatalog();

    public static RoomSpec Get(string roomId)
    {
        for (int i = 0; i < Catalog.Length; i++)
            if (Catalog[i].id == roomId) return Catalog[i];
        return Catalog[0];
    }

    static RoomSpec[] BuildCatalog()
    {
        // Top4 房间统一按 Web expandRoom15x 系数标定
        // bruno/at: F_XZ = 1.95 * 1.6 = 3.12; gpt6: F_XZ = 1.95 * 1.3 = 2.535; apt: F_XZ = 1.95
        const float F_BRUNO = 3.12f;
        const float F_AT = 3.12f;
        const float F_GPT6 = 2.535f;
        const float F_APT = 1.95f;

        return new[]
        {
            // 1. xmas_duplex（默认首房）
            new RoomSpec
            {
                id = "xmas_duplex", label = "🎅 圣诞双层小屋", shortLabel = "双层小屋",
                introTitle = "圣诞双层小屋",
                introSub = "欢迎回来，坤坤，2026 年圣诞快乐！这是送给你的圣诞礼物。",
                bounds = RectBounds.FromWeb(-5.4f, 5.4f, -5.4f, 5.0f),
                camPortrait = WebPos(12.8f, 9.6f, -13.0f),
                camLandscape = WebPos(11.2f, 8.4f, -11.4f),
                camTarget = WebPos(0.15f, 2.2f, 0.55f),
                bigCatScale = 1.70f, smallCatScale = 1.28f,
                spawns = new[] { WebXZ(1.6f, -1.8f), WebXZ(-1.2f, -2.2f), WebXZ(2.4f, 0.6f), WebXZ(-0.4f, -3.2f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 3.4f, -3.0f, 0.10f),
                    DecorPlacement.FromWeb("litter_box", 4.0f, -3.6f, -0.25f),
                    DecorPlacement.FromWeb("scratch_ball", 2.2f, -3.8f, 0.0f),
                    DecorPlacement.FromWeb("cat_bed", -2.2f, -3.4f, 0.25f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.BoxWeb("圣诞沙发", -4.4f, -2.2f, -0.2f, 3.2f, 1.15f, true),
                    ObstacleDef.BoxWeb("茶几", 0.5f, 2.8f, -3.2f, -1.5f, 0.72f, true),
                    ObstacleDef.CircleWeb("圣诞树", -3.4f, -3.4f, 0.85f, 2.8f)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#2a1c28"), bgNight = Hex("#0d0810"),
                sunDayIntensity = 0.90f, sunNightIntensity = 0.50f,
                fillDayIntensity = 0.22f, fillNightIntensity = 0.55f,
                fillNightColor = Hex("#ffbe82"),
                isChristmasMusic = true
            },

            // 2. christmas
            new RoomSpec
            {
                id = "christmas", label = "🎄 圣诞阁楼", shortLabel = "圣诞阁楼",
                introTitle = "圣诞阁楼",
                introSub = "壁炉噼啪作响，暖光里藏着整个冬天的温柔。",
                bounds = RectBounds.FromWeb(-3.4f, 3.4f, -3.4f, 3.4f),
                camPortrait = WebPos(-11.8f, 8.8f, 11.8f),
                camLandscape = WebPos(-9.2f, 7.2f, 9.2f),
                camTarget = WebPos(0f, 1.4f, 0f),
                bigCatScale = 1.65f, smallCatScale = 1.24f,
                spawns = new[] { WebXZ(-0.8f, 0.4f), WebXZ(1.2f, 0.8f), WebXZ(0.2f, -1.2f), WebXZ(-1.5f, -0.8f) },
                defaultDecor = new[]
                {
                    DecorPlacement.FromWeb("food_bowl", 1.8f, 1.8f, 0f),
                    DecorPlacement.FromWeb("litter_box", 2.4f, -1.8f, -0.4f),
                    DecorPlacement.FromWeb("scratch_ball", -1.4f, 2.0f, 0f),
                    DecorPlacement.FromWeb("cat_bed", -2.0f, -1.8f, 0.3f)
                },
                staticObstacles = new[]
                {
                    ObstacleDef.CircleWeb("大圣诞树", 2.2f, -2.2f, 0.55f, 2.4f),
                    ObstacleDef.BoxWeb("暖炉沙发", -2.4f, -0.6f, 0.2f, 2.2f, 1.0f, true),
                    ObstacleDef.CircleWeb("圆茶几", 0.2f, 0.8f, 0.52f, 0.55f, true)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#3a2438"), bgNight = Hex("#120918"),
                isChristmasMusic = true
            },

            // 3. bruno
            new RoomSpec
            {
                id = "bruno", label = "🔥 Bruno 暖光", shortLabel = "Bruno 暖光",
                introTitle = "Bruno 暖光房",
                introSub = "以前我总希望，我们两个买的小房子的客厅就是这个样子，可以一起打游戏。",
                bounds = RectBounds.FromWeb(-4.0f * F_BRUNO, 4.3f * F_BRUNO, -4.2f * F_BRUNO, 3.8f * F_BRUNO),
                camPortrait = WebPos(-20.5f * 2.5f, 15.2f * 2.5f, 20.5f * 2.5f),
                camLandscape = WebPos(-14.5f * 2.5f, 11.0f * 2.5f, 14.5f * 2.5f),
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
                fillDayIntensity = 0.40f, fillNightIntensity = 1.25f
            },

            // 4. at
            new RoomSpec
            {
                id = "at", label = "🛏️ AT 卧室", shortLabel = "AT 互动卧",
                introTitle = "AT 互动卧室",
                introSub = "这是我曾经幻想跟你一起住的房间。",
                bounds = RectBounds.FromWeb(-3.7f * F_AT, 3.7f * F_AT, -3.7f * F_AT, 4.4f * F_AT),
                camPortrait = WebPos(23.5f * 2.5f, 16.8f * 2.5f, 23.5f * 2.5f),
                camLandscape = WebPos(16.8f * 2.5f, 12.0f * 2.5f, 16.8f * 2.5f),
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
                bgDay = Hex("#2b1e38"), bgNight = Hex("#100a1a")
            },

            // 5. sakura
            new RoomSpec
            {
                id = "sakura", label = "🌸 樱花庭院", shortLabel = "樱花庭院",
                introTitle = "樱花庭院",
                introSub = "你一直说你想要一个退休后的小院子，所以我把它做了出来。",
                bounds = new RectBounds(-7.2f, 7.2f, -7.2f, 7.2f),
                camPortrait = new Vector3(-21.0f, 15.8f, 22.0f),
                camLandscape = new Vector3(-16.0f, 12.2f, 17.0f),
                camTarget = new Vector3(0f, 1.2f, 0f),
                bigCatScale = 1.68f, smallCatScale = 1.28f,
                spawns = new[] { new Vector2(-1.6f, 0.9f), new Vector2(1.4f, 0.7f), new Vector2(2.6f, -1.2f), new Vector2(-0.6f, 2.8f) },
                defaultDecor = new[]
                {
                    new DecorPlacement { type = "food_bowl", x = -2.2f, z = 2.4f, rotYDeg = 0f },
                    new DecorPlacement { type = "litter_box", x = 3.2f, z = 2.8f, rotYDeg = -25f },
                    new DecorPlacement { type = "cat_bed", x = -3.4f, z = -1.2f, rotYDeg = 15f },
                    new DecorPlacement { type = "scratch_ball", x = 1.8f, z = 2.2f, rotYDeg = 0f }
                },
                staticObstacles = new[]
                {
                    new ObstacleDef { name = "日式小屋", isCircle = false, minX = -5.4f, maxX = -1.8f, minZ = -5.6f, maxZ = -2.0f, x = -3.6f, z = -3.8f, maxY = 3.2f, topY = 1.2f },
                    new ObstacleDef { name = "锦鲤池塘", isCircle = true, x = 3.0f, z = -2.6f, r = 1.8f, maxY = 0.4f },
                    new ObstacleDef { name = "大樱花树", isCircle = true, x = 4.6f, z = 0.6f, r = 0.75f, maxY = 4.0f }
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#e9dce6"), bgNight = Hex("#120f24"),
                sunDayIntensity = 0.86f, sunNightIntensity = 0.25f
            },

            // 6. sooah
            new RoomSpec
            {
                id = "sooah", label = "💜 Sooah 紫房", shortLabel = "Sooah 紫房",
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
                    ObstacleDef.BoxWeb("紫房电脑桌", -6.5f, -4.2f, -3.8f, 1.8f, 1.85f, true, true),
                    ObstacleDef.BoxWeb("电钢琴", 0.8f, 5.0f, -6.8f, -4.8f, 1.55f, true),
                    ObstacleDef.CircleWeb("鱼缸圆凳", -1.8f, 4.15f, 0.85f, 1.20f)
                },
                rugs = Array.Empty<RugDef>(),
                bgDay = Hex("#201926"), bgNight = Hex("#09070f")
            },

            // 7. ivan
            new RoomSpec
            {
                id = "ivan", label = "🌌 08 紫夜卧", shortLabel = "08紫夜卧",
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
                bgDay = Hex("#2a223a"), bgNight = Hex("#0c0818")
            },

            // 8. apt_living
            new RoomSpec
            {
                id = "apt_living", label = "🛋️ 公寓客厅", shortLabel = "公寓客厅",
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
                sunDayIntensity = 1.05f, sunNightIntensity = 0.28f
            },

            // 9. gpt6
            new RoomSpec
            {
                id = "gpt6", label = "🧸 软陶书房", shortLabel = "软陶书房",
                introTitle = "软陶书房",
                introSub = "软陶书房很安静，很适合你学习。",
                bounds = RectBounds.FromWeb(-4.1f * F_GPT6, 4.4f * F_GPT6, -3.8f * F_GPT6, 4.4f * F_GPT6),
                camPortrait = WebPos(17.5f * 2.23f, 13.0f * 2.23f, 18.2f * 2.23f),
                camLandscape = WebPos(12.8f * 2.23f, 9.6f * 2.23f, 13.5f * 2.23f),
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
                bgDay = Hex("#201926"), bgNight = Hex("#09070f")
            },

            // 10. apt_kitchen
            new RoomSpec
            {
                id = "apt_kitchen", label = "🍳 公寓厨房", shortLabel = "公寓厨房",
                introTitle = "阳光公寓厨房",
                introSub = "空气里飘着淡淡的烘培香气，小猫们都在期待加餐。",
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
                sunDayIntensity = 1.05f, sunNightIntensity = 0.28f
            },

            // 11. anuj
            new RoomSpec
            {
                id = "anuj", label = "🍑 13 暖橘屋", shortLabel = "13暖橘屋",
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
                bgDay = Hex("#e8d8cc"), bgNight = Hex("#120e1c")
            }
        };
    }
}
