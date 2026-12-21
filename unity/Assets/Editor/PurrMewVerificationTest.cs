using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Profiling;
using Debug = UnityEngine.Debug;

// Tuanjie Batchmode 6 场景自动化与性能基线校验器
// Run: Tuanjie.exe -batchmode -quit -projectPath <proj> -executeMethod PurrMewVerificationTest.RunMatrix
public static class PurrMewVerificationTest
{
    [Serializable]
    class ScenarioResult
    {
        public string id;
        public string name;
        public bool passed;
        public float elapsedMs;
        public string details;
    }

    [Serializable]
    class VerifyReport
    {
        public string timestamp;
        public string unityVersion;
        public bool allPassed;
        public float managedMemBeforeMB;
        public float managedMemAfterMB;
        public float totalAllocBeforeMB;
        public float totalAllocPeakMB;
        public float totalAllocAfterMB;
        public int totalRoomPrefabs;
        public int totalMemoryFiles;
        public int totalAudioResources;
        public List<ScenarioResult> scenarios = new List<ScenarioResult>();
    }

    static void InvokeMethod(object obj, string name)
    {
        if (obj == null) return;
        var m = obj.GetType().GetMethod(name, BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public);
        if (m != null && m.GetParameters().Length == 0) m.Invoke(obj, null);
    }

    [MenuItem("PurrMew/Run 6-Scenario Verification Matrix")]
    public static void RunMatrix()
    {
        var report = new VerifyReport
        {
            timestamp = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"),
            unityVersion = Application.unityVersion,
            managedMemBeforeMB = GC.GetTotalMemory(false) / (1024f * 1024f),
            totalAllocBeforeMB = Profiler.GetTotalAllocatedMemoryLong() / (1024f * 1024f)
        };
        float peakAlloc = report.totalAllocBeforeMB;

        try
        {
            EditorSceneManager.OpenScene("Assets/Scenes/Sample.unity", OpenSceneMode.Single);

            // 启动核心管理器（EditMode Batchmode 下手动唤醒 Awake/Start）
            var gm = UnityEngine.Object.FindObjectOfType<GameManager>();
            if (gm == null)
            {
                var go = new GameObject("GameManager_Test");
                gm = go.AddComponent<GameManager>();
            }
            InvokeMethod(gm, "Awake");
            foreach (var mb in gm.GetComponents<MonoBehaviour>())
                if (mb != gm) InvokeMethod(mb, "Awake");

            var cats = UnityEngine.Object.FindObjectsOfType<RiggedCatController>(true);
            RiggedCatController.AllCats.Clear();
            foreach (var c in cats)
            {
                InvokeMethod(c, "OnEnable");
                InvokeMethod(c, "Awake");
            }
            InvokeMethod(gm, "Start");

            // ---------- Scenario A: 11 房资源 + 4 高模骨骼猫完整装配 ----------
            report.scenarios.Add(RunScenario("A", $"{RoomDefinitions.Catalog.Length} 房 Prefab + 4 高模骨骼猫与贴图校验", () =>
            {
                int okRooms = 0;
                int totalMeshes = 0;
                foreach (var spec in RoomDefinitions.Catalog)
                {
                    var pf = Resources.Load<GameObject>("Rooms/" + spec.id);
                    if (pf != null)
                    {
                        okRooms++;
                        totalMeshes += pf.GetComponentsInChildren<MeshFilter>(true).Length;
                    }
                }
                report.totalRoomPrefabs = okRooms;
                int okCats = 0;
                foreach (var c in RiggedCatController.AllCats)
                {
                    if (c != null && c.bodyRenderer != null && c.furRenderer != null && c.faceOpenTexture != null && c.faceClosedTexture != null)
                        okCats++;
                }
                bool pass = okRooms == RoomDefinitions.Catalog.Length && okCats == 4;
                return (pass, $"rooms={okRooms}/{RoomDefinitions.Catalog.Length} (meshes={totalMeshes}), riggedCats={okCats}/4");
            }));

            // ---------- Scenario B: 4 猫 AI + ToyBall 60s (1200 ticks) 稳定性模拟 ----------
            report.scenarios.Add(RunScenario("B", "4 猫 AI 调度与玩具球 60s 物理/寻路回归", () =>
            {
                gm.SwitchRoom("xmas_duplex", false);
                var ai = CatAiCoordinator.Instance;
                var catsList = RiggedCatController.AllCats;
                // 人为拉高部分需求触发吃喝拉撒睡玩完整闭环
                if (catsList.Count >= 4)
                {
                    catsList[0].craving = 85f;
                    catsList[1].toilet = 90f;
                    catsList[2].sleepy = 88f;
                    catsList[3].play = 88f;
                }
                ai.PourFoodAndCallCats();
                if (ToyBallSystem.Instance != null)
                    ToyBallSystem.Instance.GiveImpulse(new Vector3(3.2f, 1.2f, -2.1f));

                int nanCount = 0;
                for (int tick = 0; tick < 1200; tick++)
                {
                    ai.StepSimulation(0.05f);
                    if (tick == 400) ai.ScoopLitterAndReward();
                    if (tick == 700) ai.PourFoodAndCallCats();
                    for (int i = 0; i < catsList.Count; i++)
                    {
                        var p = catsList[i].transform.position;
                        if (float.IsNaN(p.x) || float.IsNaN(p.y) || float.IsNaN(p.z)) nanCount++;
                    }
                }
                int completed = ai.CompletedEat + ai.CompletedLitter + ai.CompletedSleep + ai.CompletedPlay;
                bool pass = nanCount == 0 && ai.InvalidPosAssertions == 0 && completed >= 1;
                return (pass, $"ticks=1200(60s), completed={completed} (eat={ai.CompletedEat},lit={ai.CompletedLitter},slp={ai.CompletedSleep},ply={ai.CompletedPlay}), oob={ai.InvalidPosAssertions}, nan={nanCount}, timeouts={ai.PendingTimeoutRecoveries}");
            }));

            // ---------- Scenario C: 11 房双轮高频切房 (22 次) 与 LRU 显存淘汰 ----------
            report.scenarios.Add(RunScenario("C", $"{RoomDefinitions.Catalog.Length} 房双轮连续切房 ({RoomDefinitions.Catalog.Length * 2} 次) + LRU 缓存上限", () =>
            {
                var rm = RoomManager.Instance;
                int maxAllowed = QualityManager.Instance != null ? QualityManager.Instance.MaxCachedRooms : 1;
                int maxObserved = 0;
                int switches = 0;
                for (int round = 0; round < 2; round++)
                {
                    foreach (var spec in RoomDefinitions.Catalog)
                    {
                        gm.SwitchRoom(spec.id, false);
                        switches++;
                        if (rm.CachedRoomCount > maxObserved) maxObserved = rm.CachedRoomCount;
                        float alloc = Profiler.GetTotalAllocatedMemoryLong() / (1024f * 1024f);
                        if (alloc > peakAlloc) peakAlloc = alloc;
                    }
                }
                bool pass = switches == RoomDefinitions.Catalog.Length * 2 && maxObserved <= maxAllowed;
                return (pass, $"switches={switches}, maxCached={maxObserved} (limit={maxAllowed}), active={rm.ActiveRoomId}");
            }));

            // ---------- Scenario D: 188 张回忆 + 157 条原样留言 + 20 次翻页 LRU ----------
            report.scenarios.Add(RunScenario("D", "188 回忆 + 157 留言原样保留 + 20 次翻页校验", () =>
            {
                var pad = PhotoAlbumData.Instance;
                var wall = PhotoWallSystem.Instance;
                int totalMem = pad.Manifest != null && pad.Manifest.entries != null ? pad.Manifest.entries.Length : 0;
                var first = pad.GetPhoto(0);
                bool firstNoteOk = first.note == "还记得吗？这是我们第一次吃烤肉呢";
                int emptyNotes = 0;
                int existingFiles = 0;
                string memRoot = Path.Combine(Application.streamingAssetsPath, "Memories");
                if (pad.Manifest != null && pad.Manifest.entries != null)
                {
                    foreach (var e in pad.Manifest.entries)
                    {
                        if (string.IsNullOrEmpty(e.note)) emptyNotes++;
                        if (File.Exists(Path.Combine(memRoot, e.file))) existingFiles++;
                    }
                }
                report.totalMemoryFiles = existingFiles;
                wall.EnterPhotoWallMode();
                for (int p = 0; p < 20; p++) wall.NextPage();
                wall.ExitPhotoWallMode();
                bool pass = totalMem == 188 && existingFiles == 188 && firstNoteOk && emptyNotes > 0 && pad.CachedTextureCount <= 16;
                return (pass, $"manifest={totalMem}/188, filesOnDisk={existingFiles}/188, firstNoteOk={firstNoteOk}, emptyPreserved={emptyNotes}, texLRU={pad.CachedTextureCount}/16");
            }));

            // ---------- Scenario E: 装修 9 件新绿植/家具 × 20 轮增删与单网格合批校验 ----------
            report.scenarios.Add(RunScenario("E", "装修 9 件新绿植/家具 × 20 轮增删 & 1-DC 静态合批", () =>
            {
                var dec = DecorSystem.Instance;
                gm.SwitchRoom("xmas_duplex", false);
                int baseCount = dec.Items.Count;
                string[] new9 =
                {
                    "plant_monstera", "plant_pothos", "plant_succulent",
                    "plant_osmanthus", "plant_narcissus", "plant_stand",
                    "sofa_cream", "coffee_walnut", "bookshelf_oak"
                };
                int maxMeshPerNewItem = 0;
                int ops = 0;
                for (int cycle = 0; cycle < 20; cycle++)
                {
                    var added = new List<DecorSystem.DecorItem>();
                    for (int i = 0; i < new9.Length; i++)
                    {
                        var it = dec.AddItem(new9[i], -2f + (i % 3) * 1.4f, -1.5f + (i / 3) * 1.2f, 0f, false);
                        int mfCount = it.root.GetComponentsInChildren<MeshFilter>(true).Length;
                        if (mfCount > maxMeshPerNewItem) maxMeshPerNewItem = mfCount;
                        added.Add(it);
                        ops++;
                    }
                    for (int i = 0; i < added.Count; i++)
                    {
                        dec.DeleteItem(added[i], false);
                        ops++;
                    }
                }
                bool pass = dec.Items.Count == baseCount && maxMeshPerNewItem == 1 && ops == 360;
                return (pass, $"ops={ops} (20x9 add+del), meshFiltersPerItem={maxMeshPerNewItem} (1 DC each), finalItems={dec.Items.Count}==base({baseCount})");
            }));

            // ---------- Scenario F: 音频资源 + 并发上限 + 31 套装 + 60 告别标签 ----------
            report.scenarios.Add(RunScenario("F", "音频资产/并发上限 + 31 换装 + 60 告别挽留标签", () =>
            {
                string[] meows = { "Audio/Meows/meow1", "Audio/Meows/meow2", "Audio/Meows/meow3", "Audio/Meows/meow4", "Audio/Meows/coco1" };
                string[] bgms =
                {
                    "Audio/Bgm/cat_cafe", "Audio/Bgm/sunlight_windowsill", "Audio/Bgm/yidiandian", "Audio/Bgm/cat_dance",
                    "Audio/Bgm/all_i_want_for_christmas", "Audio/Bgm/first_snow", "Audio/Bgm/last_christmas",
                    "Audio/Bgm/the_fact_you_left", "Audio/Bgm/however_far"
                };
                string[] covers =
                {
                    "Covers/cover_before_mashu_landscape", "Covers/cover_before_mashu_portrait",
                    "Covers/cover_after_no_mashu_landscape", "Covers/cover_after_no_mashu_portrait"
                };
                int audioOk = 0;
                foreach (var m in meows) if (Resources.Load<AudioClip>(m) != null) audioOk++;
                foreach (var b in bgms) if (Resources.Load<AudioClip>(b) != null) audioOk++;
                int coverOk = 0;
                foreach (var cv in covers) if (Resources.Load<Texture2D>(cv) != null) coverOk++;
                bool suitcaseOk = Resources.Load<Texture2D>("UI/farewell_suitcase") != null;
                report.totalAudioResources = audioOk;

                // 40 次高频触发猫叫验证不抛异常
                for (int i = 0; i < 40; i++)
                    CatAudioManager.Instance.PlayMeow(i % 4 == 0 ? "coco" : "qiqi");

                // 告别流 60 标签与渐亮进度验证
                var ff = FarewellFlow.Instance;
                ff.DebugReset();
                ff.StartFarewell();
                ff.GoStep(FarewellFlow.Step.Reason);
                ff.GoStep(FarewellFlow.Step.A1);
                ff.GoStep(FarewellFlow.Step.A2);
                for (int i = 0; i < FarewellFlow.A2Tags.Length; i++) ff.ClickA2Tag(i);
                bool a2Ok = ff.AreAllTagsClicked && Mathf.Approximately(ff.CancelGlowProgress, 1f);
                ff.CancelFarewell();
                ff.DebugReset();

                int outfits = CatOutfitCatalog.All.Length; // 含 "none" + 31 套 = 32
                bool pass = audioOk == 14 && coverOk == 4 && suitcaseOk && a2Ok && outfits >= 31;
                return (pass, $"audio={audioOk}/14 (5 meows+9 bgms), covers={coverOk}/4, suitcase={suitcaseOk}, farewellA2Tags={FarewellFlow.A2Tags.Length}, outfits={outfits} (none+31)");
            }));

            // 清理临时缓存并同步卸载未使用资源，采样真实回收后内存
            RoomManager.Instance?.ClearCacheForTest();
            PhotoAlbumData.Instance?.ClearTextureCache();
            GC.Collect();
            EditorUtility.UnloadUnusedAssetsImmediate();

            report.managedMemAfterMB = GC.GetTotalMemory(true) / (1024f * 1024f);
            report.totalAllocAfterMB = Profiler.GetTotalAllocatedMemoryLong() / (1024f * 1024f);
            report.totalAllocPeakMB = Mathf.Max(peakAlloc, report.totalAllocAfterMB);
            report.allPassed = true;
            foreach (var s in report.scenarios) if (!s.passed) report.allPassed = false;
        }
        catch (Exception ex)
        {
            report.allPassed = false;
            report.scenarios.Add(new ScenarioResult { id = "ERR", name = "Exception", passed = false, details = ex.ToString() });
            Debug.LogError("[PurrMewVerificationTest] Exception: " + ex);
        }

        string docsDir = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Docs"));
        Directory.CreateDirectory(docsDir);
        string outPath = Path.Combine(docsDir, "unity_verify_report.json");
        File.WriteAllText(outPath, JsonUtility.ToJson(report, true));
        Debug.Log($"[PurrMewVerificationTest] allPassed={report.allPassed} report={outPath}");
        foreach (var s in report.scenarios)
            Debug.Log($"  [{s.id}] {(s.passed ? "PASS" : "FAIL")} ({s.elapsedMs:F1}ms) {s.name}: {s.details}");

        if (Application.isBatchMode)
            EditorApplication.Exit(report.allPassed ? 0 : 1);
    }

    static ScenarioResult RunScenario(string id, string name, Func<(bool, string)> fn)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            var (ok, details) = fn();
            sw.Stop();
            return new ScenarioResult { id = id, name = name, passed = ok, elapsedMs = (float)sw.Elapsed.TotalMilliseconds, details = details };
        }
        catch (Exception ex)
        {
            sw.Stop();
            return new ScenarioResult { id = id, name = name, passed = false, elapsedMs = (float)sw.Elapsed.TotalMilliseconds, details = ex.Message };
        }
    }
}
