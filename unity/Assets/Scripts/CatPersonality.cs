using UnityEngine;

// 对外分支：原四只猫（七七 / 奶油 / coco / 猫猫）档案已移除，只保留 1 只中性占位猫 cat01。
// 接入新猫：在 Profiles 里加一条即可（key 与 Cat_xxx.pmcat / SpawnCat 保持一致）。
public static class CatPersonality
{
    public struct Profile
    {
        public string key;
        public string name;
        public string mbti;
        public string trait;
        public Color accent;
        public string desc;
        public float idleScale;
        public float jumpMult;
        public float scratchMult;
        public float cozyGroomMult;
        public float clingyMult;
        public float initCraving, cravingRate;
        public float initToilet, toiletRate;
        public float initSleepy, sleepyRate;
        public float initPlay, playRate;
        public float ballInterest;
        public int ballPlayLimit;
    }

    public static readonly Profile[] Profiles =
    {
        new Profile
        {
            key = "cat01", name = "小胖", mbti = "ENFP", trait = "活泼好动",
            accent = new Color(0.85f, 0.63f, 0.40f),
            desc = "小胖：自带热闹气场的小猫，爱玩爱闹，看到玩具球就冲过去。",
            idleScale = 0.25f, jumpMult = 2.0f, scratchMult = 1.1f, cozyGroomMult = 0.72f, clingyMult = 1.1f,
            initCraving = 52f, cravingRate = 1.22f,
            initToilet = 38f, toiletRate = 1.15f,
            initSleepy = 26f, sleepyRate = 0.85f,
            initPlay = 64f, playRate = 1.35f,
            ballInterest = 0.95f, ballPlayLimit = 0
        },
        new Profile
        {
            key = "mashu", name = "麻薯", mbti = "ENTP", trait = "活泼好动",
            accent = new Color(0.85f, 0.60f, 0.42f),
            desc = "精力爆棚小马达，几乎停不下来（发呆极短），跳来跳去概率翻倍。",
            idleScale = 0.25f, jumpMult = 2.0f, scratchMult = 1.1f, cozyGroomMult = 0.72f, clingyMult = 1.1f,
            initCraving = 52f, cravingRate = 1.22f,
            initToilet = 38f, toiletRate = 1.15f,
            initSleepy = 26f, sleepyRate = 0.85f,
            initPlay = 64f, playRate = 1.35f,
            ballInterest = 0.95f, ballPlayLimit = 0
        }
    };

    public static Profile Get(string key)
    {
        for (int i = 0; i < Profiles.Length; i++)
            if (Profiles[i].key == key) return Profiles[i];
        return Profiles[0];
    }

    public static string CravingLabel(float v)
    {
        if (v >= 75f) return "🐟 超级馋·急着干饭";
        if (v >= 50f) return "🍽️ 很饿·停下手头去吃";
        if (v >= 40f) return "😋 有点嘴馋·想找粮";
        if (v >= 15f) return "🙂 肚子还行";
        return "✨ 吃得饱饱的";
    }

    public static string ToiletLabel(float v)
    {
        if (v >= 82f) return "🚨 憋不住·急着如厕";
        if (v >= 65f) return "🚽 想上厕所了";
        if (v >= 35f) return "💧 略有便意";
        return "✨ 轻松舒适";
    }

    public static string SleepyLabel(float v)
    {
        if (v >= 78f) return "😴 困极了·马上想睡";
        if (v >= 55f) return "🥱 困困的·想钻猫窝";
        if (v >= 35f) return "😪 有点犯困";
        return "✨ 精神饱满";
    }

    public static string GetMoodEmoji(float v)
    {
        if (v >= 80f) return "🥰";
        if (v >= 55f) return "😊";
        return "🥺";
    }

    public static string GetCravingEmoji(float v)
    {
        if (v >= 75f) return "🐟";
        if (v >= 50f) return "🥣";
        if (v >= 40f) return "😋";
        if (v >= 15f) return "😊";
        return "✨";
    }

    public static string GetToiletEmoji(float v)
    {
        if (v >= 82f) return "🚨";
        if (v >= 65f) return "🚽";
        if (v >= 35f) return "💧";
        return "✨";
    }

    public static string GetSleepyEmoji(float v)
    {
        if (v >= 78f) return "😴";
        if (v >= 55f) return "😴";
        if (v >= 35f) return "🌙";
        return "✨";
    }

    public static string GetPlayEmoji(float v)
    {
        if (v >= 78f) return "🧶";
        if (v >= 55f) return "🐾";
        if (v >= 35f) return "👀";
        return "✨";
    }

    public static string PlayLabel(float v)
    {
        if (v >= 78f) return "🧶 超想玩耍·精力满满";
        if (v >= 55f) return "🐾 手痒想玩球";
        if (v >= 35f) return "👀 有点无聊想玩";
        return "✨ 玩够啦很满足";
    }
}
