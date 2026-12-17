using System.Collections.Generic;

// Catalog mirror of web/js/cat_outfits*.js (v1.4, 31 costumes + none).
// IDs/names/icons/desc stay in sync with the JS registerOutfit metadata.
public static class CatOutfitCatalog
{
    public struct Entry
    {
        public string id;
        public string name;
        public string icon;
        public string desc;
        public Entry(string id, string name, string icon, string desc)
        {
            this.id = id; this.name = name; this.icon = icon; this.desc = desc;
        }
    }

    public static readonly Entry[] All =
    {
        new Entry("none", "原装", "🐱", "毛茸茸原生态"),
        new Entry("bee", "小蜜蜂套装", "🐝", "触角兜帽 + 条纹背心 + 小翅膀"),
        new Entry("mcd", "麦当劳店员", "🍟", "红色 M 帽 + 娃娃领 + 红背带裤"),
        new Entry("alien", "三眼仔套装", "👽", "荧光绿三眼触角帽 + 青绿翻领短袖"),
        new Entry("star_wizard", "星星小法师", "⭐", "白蓝星星尖顶帽 + 鹅黄马甲白泡泡袖"),
        new Entry("minnie", "米妮波点套装", "🎀", "圆耳红白波点蝴蝶结 + 米奇黑红背心"),
        new Entry("tang", "新春唐装", "🧧", "红金毛边瓜皮帽 + 大红金纹盘扣马甲"),
        new Entry("chucky", "搞怪恰吉套装", "🔪", "红白条纹牛仔背带 + 炸毛假发 + 举刀假手臂"),
        new Entry("slytherin", "斯莱特林巫师", "🐍", "黑尖顶巫师帽 + 墨绿银条围巾 + 霍格沃茨斗篷"),
        new Entry("reindeer", "圣诞麋鹿套装", "🦌", "鹿角白毛边丝绒兜帽 + 红绿铃铛围巾"),
        new Entry("pope", "猫猫教皇套装", "⛪", "金麦穗猫爪法冠 + 双层红白圣袍 + 金边圣带"),
        new Entry("nun", "修女套装", "🕊️", "黑白修女长头巾 + 白色大十字胸领 + 黑长袍"),
        new Entry("floral_dress", "奶油碎花公主裙", "🌸", "荷叶花边领袖 + 粉蝴蝶结 + 三层蛋糕裙摆"),
        new Entry("french_black_dress", "法式小黑裙", "🖤", "倾斜黑贝雷帽 + 泡泡袖 + 多层百褶荷叶裙"),
        new Entry("dino_skeleton", "暴龙骨架套装", "🦴", "镂空暴龙骨头盔 + 尖牙 + 立体脊骨肋骨骨架"),
        new Entry("green_dino", "呆萌绿恐龙", "🦖", "牛油果绿绒毛连体衣 + 奶黄背刺 + 半睁呆萌大眼"),
        new Entry("fawn_cloak", "梅花鹿斗篷", "🦌", "斑点小鹿毛绒兜帽鹿角 + 焦糖丝带结 + 圣诞尾铃"),
        new Entry("xmas_collar", "圣诞花边铃铛", "🎄", "深绿雪白花边围领 + 大红蝴蝶结 + 大金铃 + 尾铃"),
        new Entry("xmas_plaid", "圣诞格纹贝雷帽", "🎀", "红绿格纹珍珠贝雷帽 + 双毛球围兜 + 丝绒结双铃 + 尾铃"),
        new Entry("santa", "圣诞老人套装", "🎅", "红丝绒白毛边大衣 + 金扣黑腰带 + 圣诞帽 + 尾铃"),
        // mushroom: replacement zip thickens plush legs/sleeves + larger booties (pack3)
        new Entry("mushroom", "软萌蘑菇精", "🍄", "超大栗棕香菇伞盖 + 胖嘟嘟奶白毛绒蘑菇身"),
        new Entry("thai_royal", "泰式金装公主", "👑", "泰式尖顶金皇冠 + 珠串项圈 + 金织锦斜肩礼服"),
        new Entry("purple_witch", "紫星小女巫", "🔮", "深紫银星尖顶巫师帽 + 银星紫丝绒斗篷"),
        new Entry("pumpkin_witch", "万圣南瓜巫师", "🎃", "金扣黑巫师帽 + 蝙蝠领 + 胸前立体笑脸大南瓜"),
        new Entry("star_moon_witch", "星月飞天巫师", "🌙", "弯尖南瓜扣魔法帽 + 橙边星月斗篷 + 小南瓜糖果桶"),
        new Entry("vampire", "德古拉吸血鬼", "🦇", "高耸红里黑面蝙蝠立领 + 双面丝缎披风 + 红领结"),
        new Entry("maid", "黑白蕾丝女仆装", "🎀", "双黑结白蕾丝发箍 + 蕾丝领黑领结 + 白围裙蓬蓬裙"),
        new Entry("royal_king", "皇家国王套装", "👑", "蓝宝石帝国金皇冠 + 白貂皮黑点披肩红绒袍 + 红宝石链"),
        new Entry("toothless", "无牙仔夜煞", "🐉", "纯黑大绿眼龙耳兜帽 + 侧耳鳍 + 扇动黑龙翼"),
        new Entry("light_fury", "光煞白龙", "🤍", "奶白大蓝眼龙耳兜帽 + 侧耳鳍 + 扇动白龙翼"),
        new Entry("bat_spider", "蜘蛛蝙蝠恶魔", "🦇", "顶蜘蛛南瓜黑帽 + 橙黑毛球铃铛项圈 + 宽大黑蝙蝠翅"),
        new Entry("xmas_tree_hoodie", "圣诞树鹿角卫衣", "🎄", "深棕鹿角白毛边红卫衣 + 背部立体圣诞树 + 圣诞尾铃"),
    };

    public static readonly Dictionary<string, int> IndexById = BuildIndex();

    static Dictionary<string, int> BuildIndex()
    {
        var d = new Dictionary<string, int>(All.Length);
        for (int i = 0; i < All.Length; i++) d[All[i].id] = i;
        return d;
    }

    public static Entry Find(string id)
    {
        if (string.IsNullOrEmpty(id)) return All[0];
        int idx;
        if (IndexById.TryGetValue(id, out idx)) return All[idx];
        return All[0];
    }
}
