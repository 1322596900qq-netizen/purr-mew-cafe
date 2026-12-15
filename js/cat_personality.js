/**
 * 四只猫猫性格档案、MBTI、馋度/饱食度评级与行为权重配置（v10.4）
 * - 七七 (INFJ)：黏人争宠
 * - 奶油 (ISTP)：到处抓抓（抓沙发/键盘/床概率 2×）
 * - coco (ISFP)：乖乖安静（偏爱窝在猫窝/沙发/床上舔毛休息）
 * - 麻薯 (ENTP)：活泼好动（静止发呆减半 0.5×，跳来跳去概率翻倍 2×）
 */
window.CatPersonality = (function () {
  'use strict';

  const PROFILES = {
    qiqi: {
      key: 'qiqi',
      name: '七七',
      mbti: 'INFJ',
      trait: '黏人争宠',
      accent: '#f5a642',
      desc: '温柔敏感爱贴贴，见你摸别的猫会吃醋跑来蹭蹭求关注。',
      idleScale: 0.95,
      jumpMult: 1.0,
      scratchMult: 0.9,
      cozyGroomMult: 1.0,
      clingyMult: 2.2,
      initCraving: 34,
      cravingRate: 0.95,
      initToilet: 26,
      toiletRate: 0.88,
      initSleepy: 38,
      sleepyRate: 1.00,
      initPlay: 42,
      playRate: 1.00
    },
    naiyou: {
      key: 'naiyou',
      name: '奶油',
      mbti: 'ISTP',
      trait: '到处抓抓',
      accent: '#f0d3b0',
      desc: '极度手痒磨爪狂魔，一半行为都在抓沙发、床、键盘和猫抓板！',
      idleScale: 0.80,
      jumpMult: 1.0,
      scratchMult: 2.0,
      cozyGroomMult: 0.85,
      clingyMult: 1.0,
      initCraving: 44,
      cravingRate: 1.02,
      initToilet: 32,
      toiletRate: 0.96,
      initSleepy: 30,
      sleepyRate: 0.90,
      initPlay: 58,
      playRate: 1.25
    },
    coco: {
      key: 'coco',
      name: 'coco',
      mbti: 'ISFP',
      trait: '乖乖安静',
      accent: '#7aa7e8',
      desc: '温顺慢节奏，一半时间都在沙发、床、猫窝或桌上乖乖揣手手，偶尔安静舔毛打盹。',
      idleScale: 1.25,
      jumpMult: 0.65,
      scratchMult: 0.45,
      cozyGroomMult: 2.35,
      clingyMult: 0.9,
      initCraving: 24,
      cravingRate: 0.82,
      initToilet: 22,
      toiletRate: 0.80,
      initSleepy: 54,
      sleepyRate: 1.25,
      initPlay: 28,
      playRate: 0.72
    },
    mashu: {
      key: 'mashu',
      name: '麻薯',
      mbti: 'ENTP',
      trait: '活泼好动',
      accent: '#d89a6c',
      desc: '精力爆棚小马达，几乎停不下来（发呆极短），跳来跳去概率翻倍。',
      idleScale: 0.25,
      jumpMult: 2.0,
      scratchMult: 1.1,
      cozyGroomMult: 0.72,
      clingyMult: 1.1,
      initCraving: 52,
      cravingRate: 1.22,
      initToilet: 38,
      toiletRate: 1.15,
      initSleepy: 26,
      sleepyRate: 0.85,
      initPlay: 64,
      playRate: 1.35
    }
  };

  const NAME_TO_KEY = {
    '七七': 'qiqi',
    '奶油': 'naiyou',
    'coco': 'coco',
    '麻薯': 'mashu'
  };

  function resolveKey(keyOrCat) {
    if (!keyOrCat) return 'qiqi';
    if (typeof keyOrCat === 'string') {
      return PROFILES[keyOrCat] ? keyOrCat : (NAME_TO_KEY[keyOrCat] || 'qiqi');
    }
    if (keyOrCat.state && keyOrCat.state.catKey && PROFILES[keyOrCat.state.catKey]) {
      return keyOrCat.state.catKey;
    }
    if (keyOrCat.name && NAME_TO_KEY[keyOrCat.name]) {
      return NAME_TO_KEY[keyOrCat.name];
    }
    return 'qiqi';
  }

  function getProfile(keyOrCat) {
    const k = resolveKey(keyOrCat);
    const p = PROFILES[k] || PROFILES.qiqi;
    const avatar = (window.CAT_AVATARS && window.CAT_AVATARS[k]) || '';
    return Object.assign({ avatar }, p);
  }

  function getCravingInfo(cravingVal) {
    const v = Math.max(0, Math.min(100, Math.round(typeof cravingVal === 'number' ? cravingVal : 35)));
    const satiety = 100 - v;
    if (v >= 75) return { value: v, satiety, level: 'starving', emoji: '🐟', label: '超级馋·急着干饭', color: '#ff5e7e' };
    if (v >= 50) return { value: v, satiety, level: 'hungry',   emoji: '🍽️', label: '很饿·停下手头去吃', color: '#ff8a4c' };
    if (v >= 40) return { value: v, satiety, level: 'peckish',  emoji: '😋', label: '有点嘴馋·想找粮', color: '#ffc456' };
    if (v >= 15) return { value: v, satiety, level: 'normal',   emoji: '🙂', label: '肚子还行', color: '#7ee081' };
    return              { value: v, satiety, level: 'full',     emoji: '✨', label: '吃得饱饱的', color: '#58d8a8' };
  }

  function getToiletInfo(toiletVal) {
    const v = Math.max(0, Math.min(100, Math.round(typeof toiletVal === 'number' ? toiletVal : 25)));
    if (v >= 82) return { value: v, level: 'urgent',  emoji: '🚨', label: '憋不住·急着如厕', color: '#ff6b6b' };
    if (v >= 65) return { value: v, level: 'need',    emoji: '🚽', label: '想上厕所了', color: '#f59e0b' };
    if (v >= 35) return { value: v, level: 'mild',    emoji: '💧', label: '略有便意', color: '#38bdf8' };
    return              { value: v, level: 'relaxed', emoji: '✨', label: '轻松舒适', color: '#34d399' };
  }

  function getSleepyInfo(sleepyVal) {
    const v = Math.max(0, Math.min(100, Math.round(typeof sleepyVal === 'number' ? sleepyVal : 35)));
    if (v >= 78) return { value: v, level: 'exhausted', emoji: '😴', label: '困极了·马上想睡', color: '#818cf8' };
    if (v >= 55) return { value: v, level: 'sleepy',    emoji: '🥱', label: '困困的·想钻猫窝', color: '#a78bfa' };
    if (v >= 35) return { value: v, level: 'drowsy',    emoji: '😪', label: '有点犯困', color: '#c084fc' };
    return              { value: v, level: 'awake',     emoji: '✨', label: '精神饱满', color: '#60a5fa' };
  }

  function getPlayInfo(playVal) {
    const v = Math.max(0, Math.min(100, Math.round(typeof playVal === 'number' ? playVal : 40)));
    if (v >= 78) return { value: v, level: 'hyper',   emoji: '🧶', label: '超想玩耍·精力满满', color: '#f472b6' };
    if (v >= 55) return { value: v, level: 'playful', emoji: '🐾', label: '手痒想玩球', color: '#fb923c' };
    if (v >= 35) return { value: v, level: 'bored',   emoji: '👀', label: '有点无聊想玩', color: '#facc15' };
    return              { value: v, level: 'content', emoji: '✨', label: '玩够啦很满足', color: '#34d399' };
  }

  function getActivityLabel(cat, task, isPerched, isJumping, isHeld) {
    if (isHeld) return '😳 被提起来啦';
    if (isJumping) return '🦘 跳来跳去';
    if (task) {
      if (task.kind === 'eat') return task.phase === 'eating' ? '🍚 正在干饭' : '🐟 奔向猫粮盆';
      if (task.kind === 'litter') return task.phase === 'bury' ? '🐾 刨砂埋臭臭' : '🚽 上厕所中';
      if (task.kind === 'loaf') return task.phase === 'loafing' ? '🍞 乖乖揣手手' : '🐾 找地方揣手手';
      if (task.kind === 'sleep') return task.cozyLoaf ? '🍞 乖乖揣手手' : (task.cozyGroom ? '✨ 窝着舔毛' : '😴 窝着打盹');
      if (task.kind === 'play') return '🧶 玩猫玩具';
      if (task.kind === 'scratch_furniture') return '🐾 到处抓抓';
    }
    const mode = (cat && cat.state) ? cat.state.mode : 'idle';
    if (mode === 'eat') return '🍚 正在干饭';
    if (mode === 'pet') return '💕 蹭手手撸猫';
    if (mode === 'burp') return '🫧 吃饱打嗝';
    if (mode === 'loaf') return isPerched ? '🍞 高处揣手手' : '🍞 乖乖揣手手';
    if (mode === 'call') return '💕 跑来蹭蹭';
    if (mode === 'groom') return isPerched ? '✨ 高处舔毛' : '✨ 仔细舔毛';
    if (mode === 'sleep') return isPerched ? '😴 窝在高处睡' : '😴 蜷缩打盹';
    if (mode === 'scratch' || mode === 'scratch_post' || mode === 'scratch_flat') return '🐾 磨爪抓抓';
    if (mode === 'walk') return '🚶 悠闲巡逻';
    if (mode === 'stretch') return '🐱 伸个大懒腰';
    return isPerched ? '👀 高处发呆' : '🫧 静止发呆';
  }

  return {
    PROFILES,
    ORDER: ['qiqi', 'naiyou', 'coco', 'mashu'],
    resolveKey,
    getProfile,
    getCravingInfo,
    getToiletInfo,
    getSleepyInfo,
    getPlayInfo,
    getActivityLabel
  };
})();
