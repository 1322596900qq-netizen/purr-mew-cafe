using UnityEngine;

// 1:1 移植 web/js/cat_personality.js（完整保留四只猫的中文档案、MBTI、速率与评级文案）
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
            key = "qiqi", name = "七七", mbti = "INFJ", trait = "黏人争宠",
            accent = new Color(0.96f, 0.65f, 0.26f),
            desc = "温柔敏感爱贴贴，见你摸别的猫会吃醋跑来蹭蹭求关注。",
            idleScale = 0.95f, jumpMult = 1.0f, scratchMult = 0.9f, cozyGroomMult = 1.0f, clingyMult = 2.2f,
            initCraving = 34f, cravingRate = 0.95f,
            initToilet = 26f, toiletRate = 0.88f,
            initSleepy = 38f, sleepyRate = 1.00f,
            initPlay = 42f, playRate = 1.00f,
            ballInterest = 0.35f, ballPlayLimit = 2
        },
        new Profile
        {
            key = "naiyou", name = "奶油", mbti = "ISTP", trait = "到处抓抓",
            accent = new Color(0.94f, 0.83f, 0.69f),
            desc = "极度手痒磨爪狂魔，一半行为都在抓沙发、床、键盘和猫抓板！",
            idleScale = 0.80f, jumpMult = 1.0f, scratchMult = 2.0f, cozyGroomMult = 0.85f, clingyMult = 1.0f,
            initCraving = 44f, cravingRate = 1.02f,
            initToilet = 32f, toiletRate = 0.96f,
            initSleepy = 30f, sleepyRate = 0.90f,
            initPlay = 58f, playRate = 1.25f,
            ballInterest = 0.35f, ballPlayLimit = 2
        },
        new Profile
        {
            key = "coco", name = "coco", mbti = "ISFP", trait = "乖乖安静",
            accent = new Color(0.48f, 0.65f, 0.91f),
            desc = "温顺慢节奏，一半时间都在沙发、床、猫窝或桌上乖乖揣手手，偶尔安静舔毛打盹。",
            idleScale = 1.25f, jumpMult = 0.65f, scratchMult = 0.45f, cozyGroomMult = 2.35f, clingyMult = 0.9f,
            initCraving = 24f, cravingRate = 0.82f,
            initToilet = 22f, toiletRate = 0.80f,
            initSleepy = 54f, sleepyRate = 1.25f,
            initPlay = 28f, playRate = 0.72f,
            ballInterest = 0.0f, ballPlayLimit = 0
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
